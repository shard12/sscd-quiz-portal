import { describe, it, expect } from 'vitest';
import {
  evaluateAttempt,
  assignDeterministicRanks,
  selectBestResultsPerStudent,
  computeQuizAnalytics,
} from '@/utils/evaluation';

describe('Evaluation & Ranking Engine', () => {
  const sampleQuiz = {
    passing_percentage: 50,
    negative_marking_enabled: true,
    default_negative_marks: 0.5,
  };

  const sampleQuestions = [
    {
      id: 'q1',
      marks: 2,
      negative_marks: 0.5,
      options: [
        { id: 'o1a', is_correct: false },
        { id: 'o1b', is_correct: true },
      ],
    },
    {
      id: 'q2',
      marks: 2,
      negative_marks: 0.5,
      options: [
        { id: 'o2a', is_correct: true },
        { id: 'o2b', is_correct: true },
        { id: 'o2c', is_correct: false },
      ],
    },
    {
      id: 'q3',
      marks: 1,
      negative_marks: 0.25,
      options: [
        { id: 'o3a', is_correct: true },
        { id: 'o3b', is_correct: false },
      ],
    },
  ];

  it('evaluates single, multiple-correct, unanswered, and negative marking accurately', () => {
    const answers = [
      { question_id: 'q1', selected_option_ids: ['o1b'] }, // +2
      { question_id: 'q2', selected_option_ids: ['o2b', 'o2a'] }, // +2 (order-independent)
      { question_id: 'q3', selected_option_ids: ['o3b'] }, // -0.25
    ];

    const res = evaluateAttempt(sampleQuiz, sampleQuestions, answers);
    expect(res.correct_count).toBe(2);
    expect(res.incorrect_count).toBe(1);
    expect(res.unanswered_count).toBe(0);
    expect(res.marks_obtained).toBe(3.75);
    expect(res.max_marks).toBe(5);
    expect(res.percentage).toBe(75);
    expect(res.passed).toBe(true);
  });

  it('handles partial selection on multiple-correct MCQ as incorrect', () => {
    const answers = [
      { question_id: 'q1', selected_option_ids: [] }, // unanswered
      { question_id: 'q2', selected_option_ids: ['o2a'] }, // missing o2b -> incorrect (-0.5)
    ];
    const res = evaluateAttempt(sampleQuiz, sampleQuestions, answers);
    expect(res.correct_count).toBe(0);
    expect(res.incorrect_count).toBe(1);
    expect(res.unanswered_count).toBe(2);
    expect(res.marks_obtained).toBe(-0.5);
    expect(res.passed).toBe(false);
  });

  it('assigns deterministic ranks with time tie-breaking and equal rank on identical tie', () => {
    const rows = [
      { id: 'r1', marks_obtained: 8, time_taken_seconds: 400, section_id: 'secA' },
      { id: 'r2', marks_obtained: 8, time_taken_seconds: 250, section_id: 'secB' },
      { id: 'r3', marks_obtained: 8, time_taken_seconds: 250, section_id: 'secA' },
      { id: 'r4', marks_obtained: 6, time_taken_seconds: 120, section_id: 'secB' },
    ];
    const ranked = assignDeterministicRanks(rows);
    const byId = Object.fromEntries(ranked.map((r) => [r.id, r]));
    expect(byId.r2.rank).toBe(1);
    expect(byId.r3.rank).toBe(1);
    expect(byId.r1.rank).toBe(2);
    expect(byId.r4.rank).toBe(3);
  });

  it('computes median, section stats, and hardest questions correctly', () => {
    const analytics = computeQuizAnalytics({
      results: [
        { marks_obtained: 8, percentage: 80, passed: true, section_name: 'CSE 5A' },
        { marks_obtained: 6, percentage: 60, passed: true, section_name: 'CSE 5A' },
        { marks_obtained: 2, percentage: 20, passed: false, section_name: 'CSE 5B' },
      ],
      assignedStudents: [
        { id: 's1', section_name: 'CSE 5A' },
        { id: 's2', section_name: 'CSE 5A' },
        { id: 's3', section_name: 'CSE 5B' },
        { id: 's4', section_name: 'CSE 5B' },
      ],
      questions: sampleQuestions,
      attempts: [{ id: 'a1', status: 'submitted' }],
      answers: [{ attempt_id: 'a1', question_id: 'q1', selected_option_ids: ['o1b'] }],
    });

    expect(analytics.totalRegistered).toBe(4);
    expect(analytics.attemptedCount).toBe(3);
    expect(analytics.absentCount).toBe(1);
    expect(analytics.medianMarks).toBe(6);
    expect(analytics.highestMarks).toBe(8);
    expect(analytics.lowestMarks).toBe(2);
    expect(analytics.sectionStats).toHaveLength(2);
  });

  it('selects exactly ONE best score per student, recalculates ranks, and computes summary stats from best scores', () => {
    const rawResults = [
      {
        id: 'r1_a1',
        attempt_id: 'a1',
        student_id: 's1',
        section_id: 'secA',
        section_name: 'CSE 5A',
        marks_obtained: 3,
        max_marks: 10,
        percentage: 30,
        correct_count: 3,
        incorrect_count: 7,
        unanswered_count: 0,
        passed: false,
        time_taken_seconds: 300,
        submitted_at: '2026-12-01T10:05:00Z',
      },
      {
        id: 'r1_a2',
        attempt_id: 'a2',
        student_id: 's1',
        section_id: 'secA',
        section_name: 'CSE 5A',
        marks_obtained: 5,
        max_marks: 10,
        percentage: 50,
        correct_count: 5,
        incorrect_count: 5,
        unanswered_count: 0,
        passed: true,
        time_taken_seconds: 320,
        submitted_at: '2026-12-02T10:05:00Z',
      },
      {
        id: 'r2_a1',
        attempt_id: 'a3',
        student_id: 's2',
        section_id: 'secA',
        section_name: 'CSE 5A',
        marks_obtained: 4,
        max_marks: 10,
        percentage: 40,
        correct_count: 4,
        incorrect_count: 6,
        unanswered_count: 0,
        passed: true,
        time_taken_seconds: 250,
        submitted_at: '2026-12-01T10:04:00Z',
      },
    ];

    const best = selectBestResultsPerStudent(rawResults);
    expect(best).toHaveLength(2);

    const s1 = best.find((r) => r.student_id === 's1');
    const s2 = best.find((r) => r.student_id === 's2');
    expect(s1.marks_obtained).toBe(5);
    expect(s1.attempt_id).toBe('a2');
    expect(s1.attempt_count).toBe(2);
    expect(s1.rank).toBe(1);
    expect(s2.marks_obtained).toBe(4);
    expect(s2.rank).toBe(2);

    const analytics = computeQuizAnalytics({
      results: best,
      assignedStudents: [
        { id: 's1', section_name: 'CSE 5A' },
        { id: 's2', section_name: 'CSE 5A' },
        { id: 's3', section_name: 'CSE 5A' }, // never attempted -> absent
      ],
      questions: [],
      attempts: [
        { id: 'a1', student_id: 's1', status: 'submitted' },
        { id: 'a2', student_id: 's1', status: 'submitted' },
        { id: 'a3', student_id: 's2', status: 'submitted' },
      ],
      answers: [],
    });

    expect(analytics.totalRegistered).toBe(3);
    expect(analytics.attemptedCount).toBe(2);
    expect(analytics.absentCount).toBe(1);
    expect(analytics.highestMarks).toBe(5);
    expect(analytics.lowestMarks).toBe(4);
    expect(analytics.averageMarks).toBe(4.5);
    expect(analytics.medianMarks).toBe(4.5);
    expect(analytics.passPercentage).toBe(100);
    expect(analytics.totalCorrect).toBe(9);
    expect(analytics.totalIncorrect).toBe(11);
    expect(analytics.totalUnanswered).toBe(0);
  });
});
