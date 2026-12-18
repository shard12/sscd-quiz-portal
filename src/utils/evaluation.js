/**
 * Deterministic Evaluation, Ranking & Analytics Engine
 * Used by local sandbox backend & unit tests; mirrors PostgreSQL RPC logic.
 */

export function arraysEqualSorted(a = [], b = []) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((val, idx) => val === sb[idx]);
}

/**
 * Evaluate one student attempt against quiz questions.
 * @param {object} quiz
 * @param {Array} questions - Each with options[{id, is_correct}]
 * @param {Array} answers - Each with { question_id, selected_option_ids }
 */
export function evaluateAttempt(quiz, questions, answers) {
  const answerMap = new Map(
    (answers || []).map((a) => [a.question_id, a.selected_option_ids || []])
  );

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let marksObtained = 0;
  let maxMarks = 0;

  for (const q of questions || []) {
    const qMarks = Number(q.marks) || 1;
    maxMarks += qMarks;

    const selected = answerMap.get(q.id) || [];
    const correctIds = (q.options || [])
      .filter((o) => o.is_correct)
      .map((o) => o.id);

    if (!selected.length) {
      unansweredCount += 1;
    } else if (arraysEqualSorted(selected, correctIds)) {
      correctCount += 1;
      marksObtained += qMarks;
    } else {
      incorrectCount += 1;
      if (quiz?.negative_marking_enabled) {
        const neg = Number(q.negative_marks) > 0
          ? Number(q.negative_marks)
          : Number(quiz.default_negative_marks || 0);
        marksObtained -= neg;
      }
    }
  }

  marksObtained = Math.round(marksObtained * 100) / 100;
  maxMarks = Math.round(maxMarks * 100) / 100;
  const percentage = maxMarks > 0 ? Math.round((marksObtained / maxMarks) * 10000) / 100 : 0;
  const passingPct = Number(quiz?.passing_percentage ?? 40);
  const passed = percentage >= passingPct;

  return {
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    unanswered_count: unansweredCount,
    marks_obtained: marksObtained,
    max_marks: maxMarks,
    percentage,
    passed,
  };
}

/**
 * Deterministic ranking with tie handling:
 * Primary: marks_obtained DESC
 * Tie-breaker 1: time_taken_seconds ASC
 * Tie-breaker 2: submitted_at ASC
 * Equal marks & time receive identical rank (dense competition ranking).
 */
export function assignDeterministicRanks(resultRows) {
  const sorted = [...resultRows].sort((a, b) => {
    if (b.marks_obtained !== a.marks_obtained) return b.marks_obtained - a.marks_obtained;
    const timeA = a.time_taken_seconds ?? 999999;
    const timeB = b.time_taken_seconds ?? 999999;
    if (timeA !== timeB) return timeA - timeB;
    return String(a.submitted_at || '').localeCompare(String(b.submitted_at || ''));
  });

  let currentRank = 0;
  let prevKey = null;
  const sectionCounters = new Map();

  return sorted.map((row) => {
    const key = `${row.marks_obtained}|${row.time_taken_seconds ?? 999999}`;
    if (key !== prevKey) {
      currentRank += 1;
      prevKey = key;
    }

    const secId = row.section_id || 'default';
    const secState = sectionCounters.get(secId) || { rank: 0, prevKey: null };
    if (key !== secState.prevKey) {
      secState.rank += 1;
      secState.prevKey = key;
      sectionCounters.set(secId, secState);
    }

    return {
      ...row,
      rank: currentRank,
      section_rank: secState.rank,
    };
  });
}

/**
 * Compute comprehensive quiz analytics for teacher dashboard & consolidated PDF.
 */
export function computeQuizAnalytics({
  results = [],
  assignedStudents = [],
  questions = [],
  attempts = [],
  answers = [],
}) {
  const submittedResults = results;
  const totalRegistered = assignedStudents.length;
  const attemptedCount = submittedResults.length;
  const absentCount = Math.max(0, totalRegistered - attemptedCount);

  const marksList = submittedResults.map((r) => Number(r.marks_obtained)).sort((a, b) => a - b);
  const highestMarks = marksList.length ? marksList[marksList.length - 1] : 0;
  const lowestMarks = marksList.length ? marksList[0] : 0;
  const averageMarks = marksList.length
    ? Math.round((marksList.reduce((acc, v) => acc + v, 0) / marksList.length) * 100) / 100
    : 0;

  let medianMarks = 0;
  if (marksList.length) {
    const mid = Math.floor(marksList.length / 2);
    medianMarks =
      marksList.length % 2 === 0
        ? Math.round(((marksList[mid - 1] + marksList[mid]) / 2) * 100) / 100
        : marksList[mid];
  }

  const passedCount = submittedResults.filter((r) => r.passed).length;
  const passPercentage = attemptedCount > 0 ? Math.round((passedCount / attemptedCount) * 10000) / 100 : 0;

  // Section-wise statistics
  const sectionMap = new Map();
  for (const stu of assignedStudents) {
    const secKey = stu.section_name || stu.section_code || 'Unassigned';
    if (!sectionMap.has(secKey)) {
      sectionMap.set(secKey, {
        section: secKey,
        registered: 0,
        attempted: 0,
        absent: 0,
        passed: 0,
        totalMarks: 0,
        highestMarks: null,
        avgMarks: 0,
        passPct: 0,
      });
    }
    sectionMap.get(secKey).registered += 1;
  }

  for (const res of submittedResults) {
    const secKey = res.section_name || 'Unassigned';
    if (!sectionMap.has(secKey)) {
      sectionMap.set(secKey, {
        section: secKey,
        registered: 0,
        attempted: 0,
        absent: 0,
        passed: 0,
        totalMarks: 0,
        highestMarks: null,
        avgMarks: 0,
        passPct: 0,
      });
    }
    const sec = sectionMap.get(secKey);
    sec.attempted += 1;
    sec.totalMarks += Number(res.marks_obtained);
    if (res.passed) sec.passed += 1;
    if (sec.highestMarks === null || Number(res.marks_obtained) > sec.highestMarks) {
      sec.highestMarks = Number(res.marks_obtained);
    }
  }

  const sectionStats = [...sectionMap.values()].map((s) => ({
    ...s,
    absent: Math.max(0, s.registered - s.attempted),
    avgMarks: s.attempted > 0 ? Math.round((s.totalMarks / s.attempted) * 100) / 100 : 0,
    highestMarks: s.highestMarks ?? 0,
    passPct: s.attempted > 0 ? Math.round((s.passed / s.attempted) * 10000) / 100 : 0,
  }));

  // Score distribution buckets by percentage
  const buckets = [
    { range: '0-20%', min: -Infinity, max: 20, count: 0 },
    { range: '21-40%', min: 20.001, max: 40, count: 0 },
    { range: '41-60%', min: 40.001, max: 60, count: 0 },
    { range: '61-80%', min: 60.001, max: 80, count: 0 },
    { range: '81-100%', min: 80.001, max: Infinity, count: 0 },
  ];
  for (const r of submittedResults) {
    const p = Number(r.percentage);
    const b = buckets.find((x) => p >= x.min && p <= x.max);
    if (b) b.count += 1;
  }

  // Question-wise accuracy
  const submittedAttemptIds = new Set(
    attempts.filter((a) => a.status === 'submitted' || a.status === 'auto_submitted').map((a) => a.id)
  );
  const questionStats = questions.map((q, idx) => {
    const correctIds = (q.options || []).filter((o) => o.is_correct).map((o) => o.id);
    const qAnswers = answers.filter(
      (a) => a.question_id === q.id && submittedAttemptIds.has(a.attempt_id)
    );
    let correct = 0;
    let attempted = 0;
    for (const ans of qAnswers) {
      if (ans.selected_option_ids && ans.selected_option_ids.length > 0) {
        attempted += 1;
        if (arraysEqualSorted(ans.selected_option_ids, correctIds)) {
          correct += 1;
        }
      }
    }
    const accuracy = submittedAttemptIds.size > 0
      ? Math.round((correct / submittedAttemptIds.size) * 10000) / 100
      : 0;
    return {
      questionId: q.id,
      number: idx + 1,
      questionText: q.question_text,
      attempted,
      correct,
      totalSubmissions: submittedAttemptIds.size,
      accuracy,
    };
  });

  const hardestQuestions = [...questionStats]
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 5);

  return {
    totalRegistered,
    attemptedCount,
    absentCount,
    passedCount,
    failedCount: Math.max(0, attemptedCount - passedCount),
    highestMarks,
    lowestMarks,
    averageMarks,
    medianMarks,
    passPercentage,
    sectionStats,
    scoreDistribution: buckets.map(({ range, count }) => ({ range, count })),
    questionStats,
    hardestQuestions,
  };
}
