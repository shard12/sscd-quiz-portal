import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';
import { computeQuizAnalytics } from '@/utils/evaluation';

const STORAGE_KEY = 'sscd_quiz_portal_sandbox_v1';

describe('Best Score Integration (API, Leaderboard, Analytics, History)', () => {
  beforeEach(() => {
    localStorage.clear();
    api.resetSandbox();
  });

  it('deduplicates retest attempts to best score per student while preserving full attempt history', async () => {
    const store = JSON.parse(localStorage.getItem(STORAGE_KEY));

    const cls = { id: 'cls_best', name: 'CSE 5th Sem', code: 'CSE5' };
    const sec = { id: 'sec_best', class_id: 'cls_best', name: 'CSE 5A', code: 'CSE 5A' };
    store.classes = [cls];
    store.sections = [sec];

    store.students = [
      { id: 'stu_1', full_name: 'Student One', usn: '1SU22CS001', class_id: cls.id, section_id: sec.id, archived_at: null },
      { id: 'stu_2', full_name: 'Student Two', usn: '1SU22CS002', class_id: cls.id, section_id: sec.id, archived_at: null },
      { id: 'stu_3', full_name: 'Student Three', usn: '1SU22CS003', class_id: cls.id, section_id: sec.id, archived_at: null },
    ];

    const quiz = {
      id: 'quiz_best',
      title: 'SSCD Retest Best Score Quiz',
      subject: 'SSCD',
      status: 'completed',
      total_marks: 10,
      passing_percentage: 40,
      results_released: true,
      leaderboard_visible: true,
      answer_key_visible: false,
      start_time: '2026-12-01T09:00:00Z',
      end_time: '2026-12-05T18:00:00Z',
    };
    store.quizzes = [quiz];
    store.quiz_assignments = [{ quiz_id: quiz.id, section_id: sec.id }];
    store.questions = [];
    store.student_answers = [];

    // Student One: Attempt 1 = 3/10, Retest Attempt 2 = 5/10
    // Student Two: Attempt 1 = 4/10
    // Student Three: Never attempted (ABSENT)
    store.quiz_attempts = [
      { id: 'att_1', quiz_id: quiz.id, student_id: 'stu_1', attempt_number: 1, status: 'submitted', time_taken_seconds: 300, submitted_at: '2026-12-01T10:05:00Z' },
      { id: 'att_2', quiz_id: quiz.id, student_id: 'stu_1', attempt_number: 2, status: 'submitted', time_taken_seconds: 310, submitted_at: '2026-12-02T10:05:00Z' },
      { id: 'att_3', quiz_id: quiz.id, student_id: 'stu_2', attempt_number: 1, status: 'submitted', time_taken_seconds: 260, submitted_at: '2026-12-01T10:04:00Z' },
    ];

    store.results = [
      { id: 'res_1', attempt_id: 'att_1', quiz_id: quiz.id, student_id: 'stu_1', marks_obtained: 3, max_marks: 10, percentage: 30, correct_count: 3, incorrect_count: 7, unanswered_count: 0, passed: false, is_released: true, evaluated_at: '2026-12-01T10:05:00Z' },
      { id: 'res_2', attempt_id: 'att_2', quiz_id: quiz.id, student_id: 'stu_1', marks_obtained: 5, max_marks: 10, percentage: 50, correct_count: 5, incorrect_count: 5, unanswered_count: 0, passed: true, is_released: true, evaluated_at: '2026-12-02T10:05:00Z' },
      { id: 'res_3', attempt_id: 'att_3', quiz_id: quiz.id, student_id: 'stu_2', marks_obtained: 4, max_marks: 10, percentage: 40, correct_count: 4, incorrect_count: 6, unanswered_count: 0, passed: true, is_released: true, evaluated_at: '2026-12-01T10:04:00Z' },
    ];

    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));

    // 1. Consolidated results & analytics
    const bundle = await api.getQuizResultsAndAnalytics(quiz.id);
    expect(bundle.results).toHaveLength(2); // Exactly ONE row per attempted student
    expect(bundle.attempts).toHaveLength(3); // Original attempt history fully preserved!

    const s1Row = bundle.results.find((r) => r.student_id === 'stu_1');
    const s2Row = bundle.results.find((r) => r.student_id === 'stu_2');
    expect(s1Row.marks_obtained).toBe(5);
    expect(s1Row.rank).toBe(1);
    expect(s1Row.attempt_count).toBe(2);
    expect(s2Row.marks_obtained).toBe(4);
    expect(s2Row.rank).toBe(2);

    // Absent list contains ONLY Student Three
    expect(bundle.absentStudents.map((s) => s.id)).toEqual(['stu_3']);

    // Analytics summary uses best scores
    const analytics = computeQuizAnalytics({
      results: bundle.results,
      assignedStudents: bundle.assignedStudents,
      questions: bundle.questions,
      attempts: bundle.attempts,
      answers: bundle.answers,
    });
    expect(analytics.totalRegistered).toBe(3);
    expect(analytics.attemptedCount).toBe(2);
    expect(analytics.absentCount).toBe(1);
    expect(analytics.highestMarks).toBe(5);
    expect(analytics.lowestMarks).toBe(4);
    expect(analytics.averageMarks).toBe(4.5);
    expect(analytics.medianMarks).toBe(4.5);
    expect(analytics.passPercentage).toBe(100);

    // 2. Leaderboard also shows ONE row per student with best score
    const lb = await api.getQuizLeaderboard(quiz.id);
    expect(lb.visible).toBe(true);
    expect(lb.entries).toHaveLength(2);
    expect(lb.entries[0].usn).toBe('1SU22CS001');
    expect(lb.entries[0].marks_obtained).toBe(5);
    expect(lb.entries[0].rank).toBe(1);

    // 3. Admin Dashboard stats also use best score per (quiz, student)
    const dash = await api.getAdminDashboardStats();
    expect(dash.totalStudents).toBe(3);
    expect(dash.studentsAttempted).toBe(2);
    expect(dash.studentsAbsent).toBe(1);
    expect(dash.avgMarks).toBe(4.5);
    expect(dash.highestMarks).toBe(5);

    // 4. Verify raw store still retains all 3 result records & 3 attempts untouched
    const afterStore = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(afterStore.quiz_attempts).toHaveLength(3);
    expect(afterStore.results).toHaveLength(3);
  });
});
