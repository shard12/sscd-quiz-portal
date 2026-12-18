import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';

describe('Roster-Based Student Sessions & Retest Management Workflow', () => {
  let teacher;
  let admin;

  beforeEach(async () => {
    localStorage.clear();
    api.resetSandbox();
    teacher = await api.loginStaff({
      email: 'teacher@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'teacher',
    });
    admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });
  });

  it('creates a short-lived student session for valid roster info and rejects invalid name/USN/class/section', async () => {
    // Valid roster entry
    const sess = await api.studentCreateSession({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });
    expect(sess.ok).toBe(true);
    expect(sess.session_token).toBeTruthy();
    expect(sess.session_expires_at).toBeTruthy();
    expect(sess.student.usn).toBe('3SG24CS001');

    // Wrong full name
    await expect(
      api.studentCreateSession({
        fullName: 'Wrong Name',
        usn: '3SG24CS001',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
      })
    ).rejects.toThrow(/Full name does not match/i);

    // Wrong USN
    await expect(
      api.studentCreateSession({
        fullName: 'Aarav Kulkarni',
        usn: '3SG24CS999',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
      })
    ).rejects.toThrow(/USN not found/i);

    // Wrong section
    await expect(
      api.studentCreateSession({
        fullName: 'Aarav Kulkarni',
        usn: '3SG24CS001',
        classId: 'cls_cse_5',
        sectionId: 'sec_5b',
      })
    ).rejects.toThrow(/section does not match/i);
  });

  it('blocks archived students from entering and allows them back after restoration', async () => {
    await api.archiveStudent('stu_01', 'Temporary leave', admin);

    await expect(
      api.studentCreateSession({
        fullName: 'Aarav Kulkarni',
        usn: '3SG24CS001',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
      })
    ).rejects.toThrow(/archived|removed/i);

    await api.restoreStudent('stu_01', 'sec_5a', admin);

    const restoredSess = await api.studentCreateSession({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });
    expect(restoredSess.ok).toBe(true);
  });

  it('supports student retest request, teacher rejection, teacher approval, additional attempt, and preserves previous attempt history', async () => {
    // Student enters and completes attempt 1
    const sess = await api.studentCreateSession({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });

    const att1 = await api.studentJoinQuiz({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
      accessCode: 'SSCD-LIVE5',
    });
    await api.studentSubmitAttempt({
      attemptId: att1.attempt.id,
      sessionToken: att1.attempt.session_token,
      isAuto: false,
    });

    // Cannot start 2nd attempt without a retest grant
    await expect(
      api.studentJoinQuiz({
        fullName: 'Aarav Kulkarni',
        usn: '3SG24CS001',
        classId: 'cls_cse_5',
        sectionId: 'sec_5a',
        accessCode: 'SSCD-LIVE5',
      })
    ).rejects.toThrow(/Maximum allowed attempts/i);

    // Student submits retest request
    const req1 = await api.studentSubmitRetestRequest({
      sessionToken: sess.session_token,
      quizId: 'quiz_sscd_live',
      reasonCategory: 'Internet disconnection',
      explanation: 'Wi-Fi dropped on question 3.',
      additionalDetails: 'Lab 2 PC 14',
    });
    expect(req1.status).toBe('pending');

    // Duplicate pending request blocked
    await expect(
      api.studentSubmitRetestRequest({
        sessionToken: sess.session_token,
        quizId: 'quiz_sscd_live',
        reasonCategory: 'Technical issue',
        explanation: 'Duplicate try',
      })
    ).rejects.toThrow(/already have a pending/i);

    // Teacher rejects first request
    await api.staffReviewRetestRequest(
      {
        requestId: req1.id,
        decision: 'rejected',
        decisionNote: 'Insufficient evidence.',
      },
      teacher
    );
    const mgmtAfterReject = await api.getRetestManagementData();
    expect(mgmtAfterReject.requests.find((r) => r.id === req1.id).status).toBe('rejected');

    // Student submits a second request and teacher approves with +1 extra attempt
    const req2 = await api.studentSubmitRetestRequest({
      sessionToken: sess.session_token,
      quizId: 'quiz_sscd_live',
      reasonCategory: 'Technical issue',
      explanation: 'Verified by lab assistant.',
    });
    await api.staffReviewRetestRequest(
      {
        requestId: req2.id,
        decision: 'approved',
        extraAttempts: 1,
        newDeadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        decisionNote: 'Approved for 1 retest.',
      },
      teacher
    );

    // Student completes attempt 2
    const att2 = await api.studentJoinQuiz({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
      accessCode: 'SSCD-LIVE5',
    });
    expect(att2.attempt.attempt_number).toBe(2);
    await api.studentSubmitAttempt({
      attemptId: att2.attempt.id,
      sessionToken: att2.attempt.session_token,
      isAuto: false,
    });

    // BOTH attempt 1 and attempt 2 remain intact in history
    const portalAfter = await api.getStudentPortalData({
      fullName: 'Aarav Kulkarni',
      usn: '3SG24CS001',
      classId: 'cls_cse_5',
      sectionId: 'sec_5a',
    });
    const quizAttempts = portalAfter.attempts.filter((a) => a.quiz_id === 'quiz_sscd_live');
    expect(quizAttempts).toHaveLength(2);
    expect(quizAttempts.map((a) => a.attempt_number).sort()).toEqual([1, 2]);
  });

  it('allows teacher to grant and revoke an extra attempt directly', async () => {
    const grant = await api.staffGrantRetest(
      {
        quizId: 'quiz_sscd_live',
        studentId: 'stu_02',
        extraAttempts: 2,
        reason: 'Medical leave approved',
      },
      teacher
    );
    expect(grant.status).toBe('active');
    expect(grant.extra_attempts).toBe(2);

    await api.staffRevokeRetestGrant(grant.id, teacher);
    const mgmt = await api.getRetestManagementData();
    const updatedGrant = mgmt.grants.find((g) => g.id === grant.id);
    expect(updatedGrant.status).toBe('revoked');
  });
});
