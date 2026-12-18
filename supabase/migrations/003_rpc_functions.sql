-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 003: Server-Side RPC Functions (Exam Engine, Evaluation, Security)
-- ============================================================================

-- 1. Student Portal Lookup / Validation
CREATE OR REPLACE FUNCTION public.get_student_portal_data(
  p_usn TEXT,
  p_full_name TEXT DEFAULT NULL,
  p_class_id UUID DEFAULT NULL,
  p_section_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_quizzes JSONB;
  v_attempts JSONB;
  v_announcements JSONB;
BEGIN
  SELECT s.*, c.name AS class_name, sec.name AS section_name, sec.code AS section_code
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USN not found in the university student roster.');
  END IF;

  IF v_student.registration_status <> 'registered' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student registration is currently ' || v_student.registration_status || '. Contact your coordinator.');
  END IF;

  IF p_class_id IS NULL OR v_student.class_id <> p_class_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Selected class does not match student roster record.');
  END IF;

  IF p_section_id IS NULL OR v_student.section_id <> p_section_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Selected section does not match student roster record.');
  END IF;

  IF p_full_name IS NULL OR LENGTH(TRIM(p_full_name)) = 0 OR LOWER(TRIM(v_student.full_name)) <> LOWER(TRIM(p_full_name)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Full name does not match the registered student record for this USN.');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'title', q.title,
    'subject', q.subject,
    'activity_title', q.activity_title,
    'description', q.description,
    'instructions', q.instructions,
    'duration_minutes', q.duration_minutes,
    'total_marks', q.total_marks,
    'passing_percentage', q.passing_percentage,
    'start_time', q.start_time,
    'end_time', q.end_time,
    'status', q.status,
    'max_attempts', q.max_attempts,
    'results_released', q.results_released,
    'answer_key_visible', q.answer_key_visible,
    'leaderboard_visible', q.leaderboard_visible,
    'negative_marking_enabled', q.negative_marking_enabled
  ) ORDER BY q.start_time DESC), '[]'::jsonb)
  INTO v_quizzes
  FROM public.quizzes q
  JOIN public.quiz_assignments qa ON qa.quiz_id = q.id
  WHERE qa.section_id = v_student.section_id
    AND q.status IN ('scheduled', 'active', 'paused', 'completed');

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'attempt_id', a.id,
    'quiz_id', a.quiz_id,
    'quiz_title', q.title,
    'subject', q.subject,
    'attempt_number', a.attempt_number,
    'status', a.status,
    'started_at', a.started_at,
    'submitted_at', a.submitted_at,
    'time_taken_seconds', a.time_taken_seconds,
    'result', CASE
      WHEN r.id IS NOT NULL AND (r.is_released = TRUE OR q.results_released = TRUE) THEN jsonb_build_object(
        'id', r.id,
        'reference_number', r.reference_number,
        'correct_count', r.correct_count,
        'incorrect_count', r.incorrect_count,
        'unanswered_count', r.unanswered_count,
        'marks_obtained', r.marks_obtained,
        'max_marks', r.max_marks,
        'percentage', r.percentage,
        'passed', r.passed,
        'rank', r.rank,
        'section_rank', r.section_rank,
        'evaluated_at', r.evaluated_at,
        'answer_key_visible', q.answer_key_visible
      )
      ELSE NULL
    END
  ) ORDER BY a.started_at DESC), '[]'::jsonb)
  INTO v_attempts
  FROM public.quiz_attempts a
  JOIN public.quizzes q ON q.id = a.quiz_id
  LEFT JOIN public.results r ON r.attempt_id = a.id
  WHERE a.student_id = v_student.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ann.id,
    'title', ann.title,
    'message', ann.message,
    'priority', ann.priority,
    'created_at', ann.created_at
  ) ORDER BY ann.created_at DESC), '[]'::jsonb)
  INTO v_announcements
  FROM public.announcements ann
  WHERE ann.is_published = TRUE
    AND (ann.target_class_id IS NULL OR ann.target_class_id = v_student.class_id)
    AND (ann.target_section_id IS NULL OR ann.target_section_id = v_student.section_id);

  RETURN jsonb_build_object(
    'ok', TRUE,
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'usn', v_student.usn,
      'class_id', v_student.class_id,
      'class_name', v_student.class_name,
      'section_id', v_student.section_id,
      'section_name', v_student.section_name,
      'section_code', v_student.section_code,
      'email', v_student.email
    ),
    'quizzes', v_quizzes,
    'attempts', v_attempts,
    'announcements', v_announcements
  );
END;
$$;

-- 2. Join / Resume Quiz Attempt (Sanitized Questions WITHOUT is_correct)
CREATE OR REPLACE FUNCTION public.student_join_quiz(
  p_full_name TEXT,
  p_usn TEXT,
  p_class_id UUID,
  p_section_id UUID,
  p_access_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_quiz RECORD;
  v_attempt RECORD;
  v_attempt_count INTEGER;
  v_question_order JSONB;
  v_questions JSONB;
  v_saved_answers JSONB;
BEGIN
  SELECT s.*, c.name AS class_name, sec.name AS section_name
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USN is not registered in the student roster.');
  END IF;

  IF LOWER(TRIM(v_student.full_name)) <> LOWER(TRIM(p_full_name)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Full name does not match the registered name for this USN.');
  END IF;

  IF v_student.class_id <> p_class_id OR v_student.section_id <> p_section_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Class or section does not match your registered profile.');
  END IF;

  IF v_student.registration_status <> 'registered' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student account is not active.');
  END IF;

  SELECT * INTO v_quiz
  FROM public.quizzes
  WHERE UPPER(TRIM(access_code)) = UPPER(TRIM(p_access_code));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid quiz access code.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.quiz_assignments qa
    WHERE qa.quiz_id = v_quiz.id AND qa.section_id = v_student.section_id
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This quiz is not assigned to your section.');
  END IF;

  IF v_quiz.status = 'paused' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This examination is currently paused by the instructor.');
  END IF;

  IF v_quiz.status <> 'active' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This quiz is not currently active (status: ' || v_quiz.status || ').');
  END IF;

  IF NOW() < v_quiz.start_time THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz has not started yet.');
  END IF;

  IF NOW() > v_quiz.end_time THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz window has ended.');
  END IF;

  -- Check if there is an existing in_progress attempt to resume
  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE quiz_id = v_quiz.id AND student_id = v_student.id AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT COUNT(*) INTO v_attempt_count
    FROM public.quiz_attempts
    WHERE quiz_id = v_quiz.id AND student_id = v_student.id;

    IF v_attempt_count >= v_quiz.max_attempts THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Maximum allowed attempts (' || v_quiz.max_attempts || ') already completed.');
    END IF;

    -- Build deterministic or randomized question order
    IF v_quiz.randomize_questions THEN
      SELECT COALESCE(jsonb_agg(id ORDER BY random()), '[]'::jsonb)
      INTO v_question_order
      FROM public.questions WHERE quiz_id = v_quiz.id;
    ELSE
      SELECT COALESCE(jsonb_agg(id ORDER BY order_index ASC), '[]'::jsonb)
      INTO v_question_order
      FROM public.questions WHERE quiz_id = v_quiz.id;
    END IF;

    INSERT INTO public.quiz_attempts (
      quiz_id, student_id, attempt_number, started_at,
      expires_at, last_activity_at, question_order
    )
    VALUES (
      v_quiz.id,
      v_student.id,
      v_attempt_count + 1,
      NOW(),
      LEAST(NOW() + (v_quiz.duration_minutes || ' minutes')::INTERVAL, v_quiz.end_time),
      NOW(),
      v_question_order
    )
    RETURNING * INTO v_attempt;
  END IF;

  -- Fetch sanitized questions WITHOUT is_correct
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'question_type', q.question_type,
    'question_text', q.question_text,
    'marks', q.marks,
    'negative_marks', q.negative_marks,
    'order_index', q.order_index,
    'options', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', opt.id,
        'option_label', opt.option_label,
        'option_text', opt.option_text,
        'order_index', opt.order_index
      ) ORDER BY CASE WHEN v_quiz.randomize_options THEN random() ELSE opt.order_index END), '[]'::jsonb)
      FROM public.question_options opt
      WHERE opt.question_id = q.id
    )
  )), '[]'::jsonb)
  INTO v_questions
  FROM public.questions q
  WHERE q.quiz_id = v_quiz.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'question_id', sa.question_id,
    'selected_option_ids', sa.selected_option_ids,
    'is_marked_for_review', sa.is_marked_for_review,
    'is_visited', sa.is_visited
  )), '[]'::jsonb)
  INTO v_saved_answers
  FROM public.student_answers sa
  WHERE sa.attempt_id = v_attempt.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'server_time', NOW(),
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'usn', v_student.usn,
      'class_name', v_student.class_name,
      'section_name', v_student.section_name
    ),
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'title', v_quiz.title,
      'subject', v_quiz.subject,
      'activity_title', v_quiz.activity_title,
      'instructions', v_quiz.instructions,
      'duration_minutes', v_quiz.duration_minutes,
      'total_marks', v_quiz.total_marks,
      'negative_marking_enabled', v_quiz.negative_marking_enabled,
      'status', v_quiz.status
    ),
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'session_token', v_attempt.session_token,
      'attempt_number', v_attempt.attempt_number,
      'started_at', v_attempt.started_at,
      'expires_at', v_attempt.expires_at,
      'question_order', v_attempt.question_order,
      'tab_switch_count', v_attempt.tab_switch_count
    ),
    'questions', v_questions,
    'saved_answers', v_saved_answers
  );
END;
$$;

-- 3. Save Single Answer (Server-confirmed)
CREATE OR REPLACE FUNCTION public.student_save_answer(
  p_attempt_id UUID,
  p_session_token TEXT,
  p_question_id UUID,
  p_selected_option_ids UUID[],
  p_is_marked_for_review BOOLEAN DEFAULT FALSE,
  p_client_seq INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_quiz RECORD;
BEGIN
  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE id = p_attempt_id AND session_token = p_session_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid attempt session.');
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Attempt already finalized.', 'status', v_attempt.status);
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;

  IF v_quiz.status = 'paused' THEN
    RETURN jsonb_build_object('ok', FALSE, 'paused', TRUE, 'error', 'Examination is paused by instructor.');
  END IF;

  -- Allow 15s grace for network latency on auto-submit
  IF NOW() > v_attempt.expires_at + INTERVAL '15 seconds' THEN
    RETURN jsonb_build_object('ok', FALSE, 'expired', TRUE, 'error', 'Examination timer expired.');
  END IF;

  INSERT INTO public.student_answers (
    attempt_id, question_id, selected_option_ids, is_marked_for_review, is_visited, client_seq, answered_at
  )
  VALUES (
    p_attempt_id, p_question_id, COALESCE(p_selected_option_ids, '{}'), p_is_marked_for_review, TRUE, p_client_seq, NOW()
  )
  ON CONFLICT (attempt_id, question_id)
  DO UPDATE SET
    selected_option_ids = CASE
      WHEN EXCLUDED.client_seq >= public.student_answers.client_seq THEN EXCLUDED.selected_option_ids
      ELSE public.student_answers.selected_option_ids
    END,
    is_marked_for_review = EXCLUDED.is_marked_for_review,
    is_visited = TRUE,
    client_seq = GREATEST(public.student_answers.client_seq, EXCLUDED.client_seq),
    answered_at = NOW();

  UPDATE public.quiz_attempts SET last_activity_at = NOW() WHERE id = p_attempt_id;

  RETURN jsonb_build_object('ok', TRUE, 'saved_at', NOW(), 'quiz_status', v_quiz.status, 'expires_at', v_attempt.expires_at);
END;
$$;

-- 4. Record Tab Switch Event
CREATE OR REPLACE FUNCTION public.student_record_tab_switch(
  p_attempt_id UUID,
  p_session_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE public.quiz_attempts
  SET tab_switch_count = tab_switch_count + 1, last_activity_at = NOW()
  WHERE id = p_attempt_id AND session_token = p_session_token AND status = 'in_progress'
  RETURNING tab_switch_count INTO v_count;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE);
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'tab_switch_count', v_count);
END;
$$;

-- 5. Helper: Evaluate a single attempt (without locking other students' rows)
CREATE OR REPLACE FUNCTION public.evaluate_attempt_internal(
  p_attempt_id UUID,
  p_recompute_ranks BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_quiz RECORD;
  v_q RECORD;
  v_selected UUID[];
  v_correct_ids UUID[];
  v_correct_count INTEGER := 0;
  v_incorrect_count INTEGER := 0;
  v_unanswered_count INTEGER := 0;
  v_marks NUMERIC(8,2) := 0;
  v_max_marks NUMERIC(8,2) := 0;
  v_pct NUMERIC(6,2) := 0;
  v_passed BOOLEAN := FALSE;
  v_ref TEXT;
  v_result_id UUID;
BEGIN
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id = p_attempt_id;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;

  FOR v_q IN SELECT * FROM public.questions WHERE quiz_id = v_quiz.id ORDER BY order_index LOOP
    v_max_marks := v_max_marks + v_q.marks;

    SELECT sa.selected_option_ids INTO v_selected
    FROM public.student_answers sa
    WHERE sa.attempt_id = p_attempt_id AND sa.question_id = v_q.id;

    SELECT ARRAY_AGG(opt.id ORDER BY opt.id) INTO v_correct_ids
    FROM public.question_options opt
    WHERE opt.question_id = v_q.id AND opt.is_correct = TRUE;

    IF v_selected IS NULL OR ARRAY_LENGTH(v_selected, 1) IS NULL OR ARRAY_LENGTH(v_selected, 1) = 0 THEN
      v_unanswered_count := v_unanswered_count + 1;
    ELSE
      -- Exact set equality after sorting
      IF (SELECT ARRAY_AGG(x ORDER BY x) FROM UNNEST(v_selected) x) = v_correct_ids THEN
        v_correct_count := v_correct_count + 1;
        v_marks := v_marks + v_q.marks;
      ELSE
        v_incorrect_count := v_incorrect_count + 1;
        IF v_quiz.negative_marking_enabled THEN
          v_marks := v_marks - COALESCE(NULLIF(v_q.negative_marks, 0), v_quiz.default_negative_marks);
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF v_max_marks > 0 THEN
    v_pct := ROUND((v_marks / v_max_marks) * 100.0, 2);
  END IF;

  v_passed := v_pct >= v_quiz.passing_percentage;
  v_ref := 'SU-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(p_attempt_id::TEXT, '-', ''), 1, 8));

  INSERT INTO public.results (
    attempt_id, quiz_id, student_id, reference_number,
    correct_count, incorrect_count, unanswered_count,
    marks_obtained, max_marks, percentage, passed,
    is_released, evaluated_at
  )
  VALUES (
    p_attempt_id, v_quiz.id, v_attempt.student_id, v_ref,
    v_correct_count, v_incorrect_count, v_unanswered_count,
    v_marks, v_max_marks, v_pct, v_passed,
    v_quiz.results_released, NOW()
  )
  ON CONFLICT (attempt_id)
  DO UPDATE SET
    correct_count = EXCLUDED.correct_count,
    incorrect_count = EXCLUDED.incorrect_count,
    unanswered_count = EXCLUDED.unanswered_count,
    marks_obtained = EXCLUDED.marks_obtained,
    max_marks = EXCLUDED.max_marks,
    percentage = EXCLUDED.percentage,
    passed = EXCLUDED.passed,
    re_evaluated_at = NOW(),
    evaluation_version = public.results.evaluation_version + 1
  RETURNING id INTO v_result_id;

  IF p_recompute_ranks THEN
    -- Deterministic ranking: marks_obtained DESC, time_taken_seconds ASC, submitted_at ASC
    WITH ranked AS (
      SELECT
        r.id,
        DENSE_RANK() OVER (
          ORDER BY r.marks_obtained DESC, COALESCE(a.time_taken_seconds, 999999) ASC, a.submitted_at ASC
        ) AS overall_rank,
        DENSE_RANK() OVER (
          PARTITION BY s.section_id
          ORDER BY r.marks_obtained DESC, COALESCE(a.time_taken_seconds, 999999) ASC, a.submitted_at ASC
        ) AS sec_rank
      FROM public.results r
      JOIN public.quiz_attempts a ON a.id = r.attempt_id
      JOIN public.students s ON s.id = r.student_id
      WHERE r.quiz_id = v_quiz.id
    )
    UPDATE public.results res
    SET rank = ranked.overall_rank, section_rank = ranked.sec_rank
    FROM ranked
    WHERE res.id = ranked.id;
  END IF;

  RETURN v_result_id;
END;
$$;

-- 6. Idempotent Attempt Submission
CREATE OR REPLACE FUNCTION public.student_submit_attempt(
  p_attempt_id UUID,
  p_session_token TEXT,
  p_is_auto BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_quiz RECORD;
  v_result RECORD;
  v_result_id UUID;
BEGIN
  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE id = p_attempt_id AND session_token = p_session_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid attempt session.');
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;

  -- Idempotency: if already submitted, return cleanly
  IF v_attempt.status IN ('submitted', 'auto_submitted') THEN
    SELECT * INTO v_result FROM public.results WHERE attempt_id = p_attempt_id;
    RETURN jsonb_build_object(
      'ok', TRUE,
      'already_submitted', TRUE,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'results_released', COALESCE(v_result.is_released, v_quiz.results_released)
    );
  END IF;

  UPDATE public.quiz_attempts
  SET
    status = CASE WHEN p_is_auto THEN 'auto_submitted' ELSE 'submitted' END,
    submitted_at = NOW(),
    last_activity_at = NOW(),
    time_taken_seconds = GREATEST(1, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)
  WHERE id = p_attempt_id;

  v_result_id := public.evaluate_attempt_internal(p_attempt_id, FALSE);

  RETURN jsonb_build_object(
    'ok', TRUE,
    'already_submitted', FALSE,
    'status', CASE WHEN p_is_auto THEN 'auto_submitted' ELSE 'submitted' END,
    'submitted_at', NOW(),
    'results_released', v_quiz.results_released
  );
END;
$$;

-- 7. Teacher: Pause / Resume Quiz Consistently Across All Participants
CREATE OR REPLACE FUNCTION public.teacher_toggle_quiz_pause(
  p_quiz_id UUID,
  p_pause BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz RECORD;
  v_paused_seconds INTEGER;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized.');
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz not found.');
  END IF;

  IF p_pause AND v_quiz.status = 'active' THEN
    UPDATE public.quizzes SET status = 'paused', paused_at = NOW() WHERE id = p_quiz_id;
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, details)
    VALUES (auth.uid(), public.current_user_role(), 'QUIZ_PAUSED', 'quiz', p_quiz_id::TEXT, jsonb_build_object('title', v_quiz.title));
  ELSIF (NOT p_pause) AND v_quiz.status = 'paused' THEN
    v_paused_seconds := COALESCE(EXTRACT(EPOCH FROM (NOW() - v_quiz.paused_at))::INTEGER, 0);
    UPDATE public.quizzes
    SET
      status = 'active',
      paused_at = NULL,
      total_paused_seconds = total_paused_seconds + v_paused_seconds,
      end_time = end_time + (v_paused_seconds || ' seconds')::INTERVAL
    WHERE id = p_quiz_id;

    UPDATE public.quiz_attempts
    SET expires_at = expires_at + (v_paused_seconds || ' seconds')::INTERVAL
    WHERE quiz_id = p_quiz_id AND status = 'in_progress';

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, details)
    VALUES (auth.uid(), public.current_user_role(), 'QUIZ_RESUMED', 'quiz', p_quiz_id::TEXT, jsonb_build_object('paused_seconds', v_paused_seconds));
  END IF;

  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

-- 8. Teacher: Re-evaluate & Release Results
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

  -- Compute deterministic ranks once in bulk for the whole quiz (no lock contention)
  WITH ranked AS (
    SELECT
      r.id,
      DENSE_RANK() OVER (
        ORDER BY r.marks_obtained DESC, COALESCE(a.time_taken_seconds, 999999) ASC, a.submitted_at ASC
      ) AS overall_rank,
      DENSE_RANK() OVER (
        PARTITION BY s.section_id
        ORDER BY r.marks_obtained DESC, COALESCE(a.time_taken_seconds, 999999) ASC, a.submitted_at ASC
      ) AS sec_rank
    FROM public.results r
    JOIN public.quiz_attempts a ON a.id = r.attempt_id
    JOIN public.students s ON s.id = r.student_id
    WHERE r.quiz_id = p_quiz_id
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
    jsonb_build_object('attempts_evaluated', v_count, 'released', p_release_results, 'answer_key', p_release_answer_key)
  );

  RETURN jsonb_build_object('ok', TRUE, 'evaluated_count', v_count);
END;
$$;

-- 9. Student: Check Live Exam State (Pause / Expiry Sync)
CREATE OR REPLACE FUNCTION public.student_check_exam_state(
  p_attempt_id UUID,
  p_session_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_quiz RECORD;
BEGIN
  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE id = p_attempt_id AND session_token = p_session_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE);
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'server_time', NOW(),
    'expires_at', v_attempt.expires_at,
    'quiz_status', v_quiz.status,
    'attempt_status', v_attempt.status
  );
END;
$$;

-- 10. Student: Fetch Own Released Result Detail (Score Card, Certificate, Optional Answer Key)
CREATE OR REPLACE FUNCTION public.student_get_result_detail(
  p_attempt_id UUID,
  p_usn TEXT,
  p_full_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_attempt RECORD;
  v_quiz RECORD;
  v_result RECORD;
  v_review JSONB := '[]'::jsonb;
BEGIN
  SELECT s.*, c.name AS class_name, COALESCE(sec.code, sec.name) AS section_name
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized student access.');
  END IF;

  IF p_full_name IS NULL OR LOWER(TRIM(v_student.full_name)) <> LOWER(TRIM(p_full_name)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student identity verification failed.');
  END IF;

  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE id = p_attempt_id AND student_id = v_student.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Attempt record not found for this student.');
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;
  SELECT * INTO v_result FROM public.results WHERE attempt_id = p_attempt_id;

  IF NOT FOUND OR (v_result.is_released = FALSE AND v_quiz.results_released = FALSE) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Results for this examination have not been released yet.');
  END IF;

  IF v_quiz.answer_key_visible THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'question_text', q.question_text,
        'explanation', q.explanation,
        'marks', q.marks,
        'selected_labels', COALESCE((
          SELECT jsonb_agg(opt.option_label || ') ' || opt.option_text ORDER BY opt.order_index)
          FROM public.question_options opt
          WHERE opt.question_id = q.id AND opt.id = ANY(COALESCE(sa.selected_option_ids, '{}'))
        ), '[]'::jsonb),
        'correct_labels', COALESCE((
          SELECT jsonb_agg(opt.option_label || ') ' || opt.option_text ORDER BY opt.order_index)
          FROM public.question_options opt
          WHERE opt.question_id = q.id AND opt.is_correct = TRUE
        ), '[]'::jsonb),
        'is_correct', (
          sa.selected_option_ids IS NOT NULL
          AND ARRAY_LENGTH(sa.selected_option_ids, 1) > 0
          AND (SELECT ARRAY_AGG(x ORDER BY x) FROM UNNEST(sa.selected_option_ids) x) =
              (SELECT ARRAY_AGG(opt.id ORDER BY opt.id) FROM public.question_options opt WHERE opt.question_id = q.id AND opt.is_correct = TRUE)
        )
      ) ORDER BY q.order_index
    ), '[]'::jsonb)
    INTO v_review
    FROM public.questions q
    LEFT JOIN public.student_answers sa ON sa.question_id = q.id AND sa.attempt_id = p_attempt_id
    WHERE q.quiz_id = v_quiz.id;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'usn', v_student.usn,
      'class_name', v_student.class_name,
      'section_name', v_student.section_name
    ),
    'quiz', to_jsonb(v_quiz),
    'attempt', to_jsonb(v_attempt),
    'result', to_jsonb(v_result),
    'reviewQuestions', v_review
  );
END;
$$;

-- 11. Public/Student: Quiz Leaderboard (Only when visible & released)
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

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'section_rank', r.section_rank,
      'student_name', s.full_name,
      'usn', s.usn,
      'section_name', COALESCE(sec.code, sec.name),
      'marks_obtained', r.marks_obtained,
      'max_marks', r.max_marks,
      'percentage', r.percentage,
      'time_taken_seconds', COALESCE(a.time_taken_seconds, 0)
    ) ORDER BY r.rank ASC, COALESCE(a.time_taken_seconds, 999999) ASC
  ), '[]'::jsonb)
  INTO v_entries
  FROM public.results r
  JOIN public.students s ON s.id = r.student_id
  JOIN public.sections sec ON sec.id = s.section_id
  JOIN public.quiz_attempts a ON a.id = r.attempt_id
  WHERE r.quiz_id = p_quiz_id AND r.is_released = TRUE;

  RETURN jsonb_build_object(
    'visible', TRUE,
    'quizTitle', v_quiz.title,
    'entries', v_entries
  );
END;
$$;

-- Strict Function Execution Grants
REVOKE ALL ON FUNCTION public.evaluate_attempt_internal(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.teacher_toggle_quiz_pause(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_toggle_quiz_pause(UUID, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
