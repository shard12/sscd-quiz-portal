import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';

describe('Complete System Upgrade Tests', () => {
  let admin;

  beforeEach(async () => {
    localStorage.clear();
    api.resetSandbox();
    admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });
  });

  it('soft-archives a student, excludes them from active counts, preserves historical results, and restores them', async () => {
    const beforeStats = await api.getAdminDashboardStats();
    const beforeResults = await api.getQuizResultsAndAnalytics('quiz_sscd_m1');
    const targetStu = beforeResults.results[0];

    await api.archiveStudent(targetStu.student_id, 'Transferred section', admin);

    // Excluded from active roster & active dashboard count
    const activeRoster = await api.getStudents();
    expect(activeRoster.find((s) => s.id === targetStu.student_id)).toBeUndefined();

    const archivedRoster = await api.getStudents({ onlyArchived: true });
    expect(archivedRoster.find((s) => s.id === targetStu.student_id)).toBeDefined();
    expect(archivedRoster.find((s) => s.id === targetStu.student_id).archived_reason).toBe('Transferred section');

    const afterStats = await api.getAdminDashboardStats();
    expect(afterStats.totalStudents).toBe(beforeStats.totalStudents - 1);
    expect(afterStats.totalArchivedStudents).toBe(beforeStats.totalArchivedStudents + 1);

    // Historical result preserved and flagged is_archived
    const afterResults = await api.getQuizResultsAndAnalytics('quiz_sscd_m1');
    const archivedResult = afterResults.results.find((r) => r.student_id === targetStu.student_id);
    expect(archivedResult).toBeDefined();
    expect(archivedResult.marks_obtained).toBe(targetStu.marks_obtained);
    expect(archivedResult.is_archived).toBe(true);

    // Restore student
    await api.restoreStudent(targetStu.student_id, null, admin);
    const restoredRoster = await api.getStudents();
    expect(restoredRoster.find((s) => s.id === targetStu.student_id)).toBeDefined();
    const restoredStats = await api.getAdminDashboardStats();
    expect(restoredStats.totalStudents).toBe(beforeStats.totalStudents);
    expect(restoredStats.totalArchivedStudents).toBe(beforeStats.totalArchivedStudents);
  });

  it('activates a student account, logs in with email/password, and blocks archived students', async () => {
    const activated = await api.activateStudentAccount({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
      email: 'aarav.auth@sharnbasvauniversity.edu.in',
      password: 'Password123!',
    });
    expect(activated.ok).toBe(true);
    expect(activated.student.usn).toBe('3SG24CS001');

    const signedIn = await api.loginStudentAccount({
      email: 'aarav.auth@sharnbasvauniversity.edu.in',
      password: 'Password123!',
    });
    expect(signedIn.student.full_name).toBe('Aarav Kulkarni');

    await expect(
      api.loginStudentAccount({
        email: 'aarav.auth@sharnbasvauniversity.edu.in',
        password: 'WrongPassword',
      })
    ).rejects.toThrow(/Invalid email or password/i);

    await api.archiveStudent(signedIn.student.id, 'Graduated', admin);
    await expect(
      api.loginStudentAccount({
        email: 'aarav.auth@sharnbasvauniversity.edu.in',
        password: 'Password123!',
      })
    ).rejects.toThrow(/removed from the active roster/i);
  });

  it('returns public quiz summary without leaking questions/answers and supports individual student assignments', async () => {
    const summary = await api.getQuizPublicSummary('SSCD-LIVE5');
    expect(summary.title).toContain('SSCD Quiz 2');
    expect(summary.questions).toBeUndefined();

    // Assign a quiz specifically to one student in a quiz with no section assignments
    const saved = await api.saveQuiz(
      {
        quizData: {
          title: 'Special Makeup Quiz',
          subject: 'SSCD',
          access_code: 'SSCD-SPEC1',
          duration_minutes: 15,
          start_time: new Date(Date.now() - 3600000).toISOString(),
          end_time: new Date(Date.now() + 3600000).toISOString(),
          status: 'active',
        },
        questionsData: [
          {
            question_type: 'true_false',
            question_text: 'Is a two-pass assembler useful for forward references?',
            marks: 2,
            options: [
              { option_label: 'A', option_text: 'True', is_correct: true },
              { option_label: 'B', option_text: 'False', is_correct: false },
            ],
          },
        ],
        sectionIds: [],
        studentIds: ['stu_01'],
      },
      admin
    );

    const eligible = await api.getStudentPortalData({
      usn: '3SG24CS001',
      fullName: 'Aarav Kulkarni',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });
    expect(eligible.quizzes.some((q) => q.id === saved.id)).toBe(true);

    const ineligible = await api.getStudentPortalData({
      usn: '3SG24CS002',
      fullName: 'Bhavana Patil',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });
    expect(ineligible.quizzes.some((q) => q.id === saved.id)).toBe(false);
  });
});
