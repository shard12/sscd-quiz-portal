-- ============================================================================
-- Migration 010: Best Score Per Student for Official Results & Rankings
-- Non-destructive: Preserves ALL historical attempts and result rows.
-- ============================================================================

-- 1. Update teacher_evaluate_and_release_results to compute ranks strictly on
--    each student's single BEST attempt per quiz (highest marks_obtained,
--    tie-broken by shortest time_taken_seconds then earliest submitted_at).
CREATE OR REPLACE FUNCTION public.teacher_evaluate_and_release_results(
  p_quiz_id UUID,
  p_release_results BOOLEAN,
  p_release_answer_key BOOLEAN DEFAULT FALSE,
  p_leaderboard_visible BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized.');
  END IF;

  FOR v_attempt IN
    SELECT id FROM public.quiz_attempts WHERE quiz_id = p_quiz_id AND status IN ('submitted', 'auto_submitted')
  LOOP
    PERFORM public.evaluate_attempt_internal(v_attempt.id, FALSE);
    v_count := v_count + 1;
  END LOOP;

  -- Clear ranks on non-best attempts (never delete or alter marks/answers/attempts)
  UPDATE public.results
  SET rank = NULL, section_rank = NULL
  WHERE quiz_id = p_quiz_id;

  -- Pick exactly ONE best result per student, then assign deterministic dense ranks
  WITH best_per_student AS (
    SELECT
      r.id,
      r.student_id,
      s.section_id,
      r.marks_obtained,
      COALESCE(a.time_taken_seconds, 999999) AS time_taken_seconds,
      a.submitted_at,
      ROW_NUMBER() OVER (
        PARTITION BY r.student_id
        ORDER BY r.marks_obtained DESC, COALESCE(a.time_taken_seconds, 999999) ASC, a.submitted_at ASC
      ) AS rn
    FROM public.results r
    JOIN public.quiz_attempts a ON a.id = r.attempt_id
    JOIN public.students s ON s.id = r.student_id
    WHERE r.quiz_id = p_quiz_id
      AND s.archived_at IS NULL
  ),
  ranked AS (
    SELECT
      id,
      DENSE_RANK() OVER (
        ORDER BY marks_obtained DESC, time_taken_seconds ASC, submitted_at ASC
      ) AS overall_rank,
      DENSE_RANK() OVER (
        PARTITION BY section_id
        ORDER BY marks_obtained DESC, time_taken_seconds ASC, submitted_at ASC
      ) AS sec_rank
    FROM best_per_student
    WHERE rn = 1
  )
  UPDATE public.results res
  SET rank = ranked.overall_rank, section_rank = ranked.sec_rank
  FROM ranked
  WHERE res.id = ranked.id;

  UPDATE public.quizzes
  SET
    results_released = p_release_results,
    answer_key_visible = p_release_answer_key,
    leaderboard_visible = COALESCE(p_leaderboard_visible, leaderboard_visible)
  WHERE id = p_quiz_id;

  UPDATE public.results
  SET is_released = p_release_results
  WHERE quiz_id = p_quiz_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    public.current_user_role(),
    'RESULTS_REEVALUATED_AND_UPDATED',
    'quiz',
    p_quiz_id::TEXT,
    jsonb_build_object(
      'attempts_evaluated', v_count,
      'released', p_release_results,
      'answer_key', p_release_answer_key,
      'ranking_mode', 'best_score_per_student'
    )
  );

  RETURN jsonb_build_object('ok', TRUE, 'evaluated_count', v_count);
END;
$$;

-- 2. Update get_quiz_leaderboard to return exactly ONE row per student
--    using each active student's best released score.
CREATE OR REPLACE FUNCTION public.get_quiz_leaderboard(p_quiz_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz RECORD;
  v_entries JSONB;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('visible', FALSE, 'entries', '[]'::jsonb);
  END IF;

  IF NOT (v_quiz.leaderboard_visible AND v_quiz.results_released) THEN
    RETURN jsonb_build_object('visible', FALSE, 'entries', '[]'::jsonb);
  END IF;

  WITH best_per_student AS (
    SELECT DISTINCT ON (r.student_id)
      r.student_id,
      s.full_name,
      s.usn,
      s.section_id,
      COALESCE(sec.code, sec.name) AS section_name,
      r.marks_obtained,
      r.max_marks,
      r.percentage,
      COALESCE(a.time_taken_seconds, 0) AS time_taken_seconds,
      COALESCE(a.time_taken_seconds, 999999) AS sort_time,
      a.submitted_at
    FROM public.results r
    JOIN public.students s ON s.id = r.student_id
    JOIN public.sections sec ON sec.id = s.section_id
    JOIN public.quiz_attempts a ON a.id = r.attempt_id
    WHERE r.quiz_id = p_quiz_id
      AND r.is_released = TRUE
      AND s.archived_at IS NULL
    ORDER BY
      r.student_id,
      r.marks_obtained DESC,
      COALESCE(a.time_taken_seconds, 999999) ASC,
      a.submitted_at ASC
  ),
  attempt_counts AS (
    SELECT student_id, COUNT(*)::INTEGER AS attempt_count
    FROM public.results
    WHERE quiz_id = p_quiz_id AND is_released = TRUE
    GROUP BY student_id
  ),
  ranked AS (
    SELECT
      b.*,
      COALESCE(ac.attempt_count, 1) AS attempt_count,
      DENSE_RANK() OVER (
        ORDER BY b.marks_obtained DESC, b.sort_time ASC, b.submitted_at ASC
      ) AS rank,
      DENSE_RANK() OVER (
        PARTITION BY b.section_id
        ORDER BY b.marks_obtained DESC, b.sort_time ASC, b.submitted_at ASC
      ) AS section_rank
    FROM best_per_student b
    LEFT JOIN attempt_counts ac ON ac.student_id = b.student_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'rank', rank,
      'section_rank', section_rank,
      'student_name', full_name,
      'usn', usn,
      'section_name', section_name,
      'marks_obtained', marks_obtained,
      'max_marks', max_marks,
      'percentage', percentage,
      'time_taken_seconds', time_taken_seconds,
      'attempt_count', attempt_count
    ) ORDER BY rank ASC, sort_time ASC
  ), '[]'::jsonb)
  INTO v_entries
  FROM ranked;

  RETURN jsonb_build_object(
    'visible', TRUE,
    'quizTitle', v_quiz.title,
    'entries', v_entries
  );
END;
$$;

REVOKE ALL ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.get_quiz_leaderboard(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_quiz_leaderboard(UUID) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
