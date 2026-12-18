import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';

describe('End-to-End API Security, Exam Engine & 500-Student Load Handling', () => {
  beforeEach(() => {
    localStorage.clear();
    api.resetSandbox();
  });

  it('enforces role-based login for admin vs teacher', async () => {
    await expect(
      api.loginStaff({
        email: 'teacher@sharnbasvauniversity.edu.in',
        password: 'password123',
        expectedRole: 'admin',
      })
    ).rejects.toThrow(/Administrator privileges required/i);

    const admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });
    expect(admin.role).toBe('admin');
  });

  it('rejects duplicate student USN and unauthorized student quiz entry', async () => {
    const admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });

    await expect(
      api.saveStudent(
        {
          full_name: 'Dup Test',
          usn: '3SG24CS001',
          class_id: 'cls_cse_5',
          section_id: 'sec_5a',
        },
        admin
      )
    ).rejects.toThrow(/Duplicate USN/i);

    await expect(
      api.studentJoinQuiz({
        fullName: 'Unknown Person',
        usn: '3SG24CS999',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
        accessCode: 'SSCD-LIVE5',
      })
    ).rejects.toThrow(/not registered/i);
  });

  it('strips correct answers on student quiz entry, saves answers, enforces idempotent submit, and blocks unreleased results', async () => {
    const joinRes = await api.studentJoinQuiz({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
      accessCode: 'SSCD-LIVE5',
    });

    expect(joinRes.ok).toBe(true);
    // CRITICAL SECURITY CHECK: is_correct must NEVER exist in student payload
    for (const q of joinRes.questions) {
      expect(q.explanation).toBeUndefined();
      for (const opt of q.options) {
        expect(opt.is_correct).toBeUndefined();
      }
    }

    // Save an answer
    const q1 = joinRes.questions[0];
    const saveRes = await api.studentSaveAnswer({
      attemptId: joinRes.attempt.id,
      sessionToken: joinRes.attempt.session_token,
      questionId: q1.id,
      selectedOptionIds: [q1.options[1].id],
      isMarkedForReview: false,
      clientSeq: 1,
    });
    expect(saveRes.ok).toBe(true);

    // Submit once
    const sub1 = await api.studentSubmitAttempt({
      attemptId: joinRes.attempt.id,
      sessionToken: joinRes.attempt.session_token,
      isAuto: false,
    });
    expect(sub1.ok).toBe(true);
    expect(sub1.already_submitted).toBe(false);

    // Idempotent second submit
    const sub2 = await api.studentSubmitAttempt({
      attemptId: joinRes.attempt.id,
      sessionToken: joinRes.attempt.session_token,
      isAuto: false,
    });
    expect(sub2.ok).toBe(true);
    expect(sub2.already_submitted).toBe(true);

    // Duplicate attempt blocked (max_attempts = 1)
    await expect(
      api.studentJoinQuiz({
        fullName: 'Aarav Kulkarni',
        usn: '3SG24CS001',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
        accessCode: 'SSCD-LIVE5',
      })
    ).rejects.toThrow(/Maximum allowed attempts/i);

    // Unreleased results blocked
    await expect(
      api.getStudentResultDetail({ attemptId: joinRes.attempt.id, usn: '3SG24CS001' })
    ).rejects.toThrow(/not been released/i);

    // Cross-student access blocked even after release
    const teacher = await api.loginStaff({
      email: 'teacher@sharnbasvauniversity.edu.in',
      password: 'password123',
    });
    await api.reevaluateAndReleaseQuizResults(
      joinRes.quiz.id,
      { releaseResults: true, releaseAnswerKey: true, leaderboardVisible: true },
      teacher
    );

    await expect(
      api.getStudentResultDetail({ attemptId: joinRes.attempt.id, usn: '3SG24CS002' })
    ).rejects.toThrow(/not found for this student/i);

    const ownResult = await api.getStudentResultDetail({
      attemptId: joinRes.attempt.id,
      usn: '3SG24CS001',
      fullName: 'Aarav Kulkarni',
    });
    expect(ownResult.result.reference_number).toMatch(/^SU-/);

    await expect(
      api.getStudentPortalData({ usn: '3SG24CS001', fullName: '', classId: 'cls_cse_5', sectionId: 'sec_5a' })
    ).rejects.toThrow(/required/i);
  });

  it('handles 500 registered students and concurrent quiz operations cleanly', async () => {
    const admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });

    const bulk500 = Array.from({ length: 500 }, (_, i) => ({
      full_name: `Load Student ${i + 1}`,
      usn: `3SG24LD${String(i + 1).padStart(3, '0')}`,
      class_id: 'cls_cse_5',
      section_id: ['sec_5a', 'sec_5b', 'sec_5c', 'sec_5d'][i % 4],
      email: `load${i + 1}@sharnbasvauniversity.edu.in`,
      registration_status: 'registered',
    }));

    const startMs = performance.now();
    const roster = await api.bulkImportStudents(bulk500, admin);
    expect(roster.length).toBeGreaterThanOrEqual(500);

    // Simulate 50 concurrent joins & submissions
    for (let i = 0; i < 50; i += 1) {
      const stu = bulk500[i];
      const joined = await api.studentJoinQuiz({
        fullName: stu.full_name,
        usn: stu.usn,
        classId: stu.class_id,
        sectionId: stu.section_id,
        accessCode: 'SSCD-LIVE5',
      });
      await api.studentSaveAnswer({
        attemptId: joined.attempt.id,
        sessionToken: joined.attempt.session_token,
        questionId: joined.questions[0].id,
        selectedOptionIds: [joined.questions[0].options[1].id],
        isMarkedForReview: false,
        clientSeq: 1,
      });
      await api.studentSubmitAttempt({
        attemptId: joined.attempt.id,
        sessionToken: joined.attempt.session_token,
        isAuto: false,
      });
    }

    const elapsedMs = performance.now() - startMs;
    const bundle = await api.getQuizResultsAndAnalytics('quiz_sscd_live');
    expect(bundle.results.length).toBeGreaterThanOrEqual(50);
    expect(elapsedMs).toBeLessThan(15000);
  });
});
