-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 007: Roster-Based Student Sessions, Retest Grants & Requests
-- ============================================================================
-- Non-destructive migration:
--   - Preserves all existing students, auth.users, quizzes, attempts & results
--   - Adds short-lived server-side student_sessions (4-hour TTL)
--   - Adds quiz_retest_grants & retest_requests tables
--   - Adds official_score_rule ('highest' | 'latest') on public.quizzes
--   - Updates student_join_quiz to honor extra attempts & extended deadlines
-- ============================================================================

-- 1. OFFICIAL SCORE RULE ON QUIZZES (latest vs highest attempt; all history preserved)
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS official_score_rule TEXT NOT NULL DEFAULT 'highest'
  CHECK (official_score_rule IN ('highest', 'latest'));

-- 2. SHORT-LIVED SERVER-SIDE STUDENT SESSIONS (Roster-verified, 4-hour expiry)
CREATE TABLE IF NOT EXISTS public.student_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '4 hours'),
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_sessions_token ON public.student_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_student_sessions_student ON public.student_sessions(student_id);

ALTER TABLE public.student_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view student sessions" ON public.student_sessions;
CREATE POLICY "Staff view student sessions" ON public.student_sessions
  FOR SELECT TO authenticated
  USING (public.is_teacher_or_admin());

-- 3. QUIZ RETEST GRANTS (Extra attempts & individual deadline extensions)
CREATE TABLE IF NOT EXISTS public.quiz_retest_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  extra_attempts INTEGER NOT NULL DEFAULT 1 CHECK (extra_attempts >= 1 AND extra_attempts <= 10),
  extended_deadline TIMESTAMPTZ NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'exhausted')),
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_by_name TEXT NOT NULL DEFAULT 'Faculty',
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retest_grants_lookup ON public.quiz_retest_grants(quiz_id, student_id, status);

ALTER TABLE public.quiz_retest_grants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage retest grants" ON public.quiz_retest_grants;
CREATE POLICY "Staff manage retest grants" ON public.quiz_retest_grants
  FOR ALL TO authenticated
  USING (public.is_teacher_or_admin())
  WITH CHECK (public.is_teacher_or_admin());

-- 4. STUDENT RETEST REQUESTS
CREATE TABLE IF NOT EXISTS public.retest_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  reason_category TEXT NOT NULL CHECK (
    reason_category IN ('Technical issue', 'Internet disconnection', 'Missed examination', 'Submission issue', 'Other')
  ),
  explanation TEXT NOT NULL,
  additional_details TEXT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  granted_attempts INTEGER NULL,
  new_deadline TIMESTAMPTZ NULL,
  decision_note TEXT NULL,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retest_requests_status ON public.retest_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_retest_requests_student ON public.retest_requests(student_id, quiz_id);

ALTER TABLE public.retest_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage retest requests" ON public.retest_requests;
CREATE POLICY "Staff manage retest requests" ON public.retest_requests
  FOR ALL TO authenticated
  USING (public.is_teacher_or_admin())
  WITH CHECK (public.is_teacher_or_admin());

-- 5. RPC: VERIFY ROSTER & ISSUE SHORT-LIVED STUDENT SESSION (NO EMAIL REQUIRED)
CREATE OR REPLACE FUNCTION public.student_create_session(
  p_full_name TEXT,
  p_usn TEXT,
  p_class_id UUID,
  p_section_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_session RECORD;
BEGIN
  IF p_full_name IS NULL OR LENGTH(TRIM(p_full_name)) = 0
     OR p_usn IS NULL OR LENGTH(TRIM(p_usn)) = 0
     OR p_class_id IS NULL OR p_section_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Full Name, USN, Class, and Section are all required.');
  END IF;

  SELECT s.*, c.name AS class_name, COALESCE(sec.code, sec.name) AS section_name
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USN not found in the university student roster.');
  END IF;

  IF v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This student record has been removed from the active roster.');
  END IF;

  IF v_student.registration_status <> 'registered' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student registration is currently ' || v_student.registration_status || '. Contact your coordinator.');
  END IF;

  IF LOWER(TRIM(v_student.full_name)) <> LOWER(TRIM(p_full_name)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Full Name does not match the registered student record for this USN.');
  END IF;

  IF v_student.class_id <> p_class_id OR v_student.section_id <> p_section_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Selected Class or Section does not match your registered record.');
  END IF;

  INSERT INTO public.student_sessions (student_id, expires_at)
  VALUES (v_student.id, NOW() + INTERVAL '4 hours')
  RETURNING * INTO v_session;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'session_token', v_session.session_token,
    'expires_at', v_session.expires_at,
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'usn', v_student.usn,
      'class_id', v_student.class_id,
      'class_name', v_student.class_name,
      'section_id', v_student.section_id,
      'section_name', v_student.section_name
    )
  );
END;
$$;

-- 6. RPC: SUBMIT STUDENT RETEST REQUEST (REQUIRES VALID SESSION TOKEN)
CREATE OR REPLACE FUNCTION public.student_submit_retest_request(
  p_session_token TEXT,
  p_quiz_id UUID,
  p_reason_category TEXT,
  p_explanation TEXT,
  p_additional_details TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session RECORD;
  v_student RECORD;
  v_req RECORD;
BEGIN
  SELECT * INTO v_session
  FROM public.student_sessions
  WHERE session_token = p_session_token
    AND revoked_at IS NULL
    AND expires_at > NOW();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Your student session has expired. Please re-enter with your Name and USN.');
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = v_session.student_id;
  IF NOT FOUND OR v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student account is not active.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.retest_requests
    WHERE student_id = v_student.id AND quiz_id = p_quiz_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'You already have a pending retest request for this quiz.');
  END IF;

  INSERT INTO public.retest_requests (
    quiz_id, student_id, reason_category, explanation, additional_details, status
  )
  VALUES (
    p_quiz_id, v_student.id, p_reason_category, TRIM(p_explanation), NULLIF(TRIM(COALESCE(p_additional_details, '')), ''), 'pending'
  )
  RETURNING * INTO v_req;

  RETURN jsonb_build_object('ok', TRUE, 'request', to_jsonb(v_req));
END;
$$;

-- 7. RPC: TEACHER/ADMIN GRANT EXTRA ATTEMPTS OR EXTEND DEADLINE
CREATE OR REPLACE FUNCTION public.staff_grant_retest(
  p_quiz_id UUID,
  p_student_id UUID,
  p_extra_attempts INTEGER,
  p_reason TEXT,
  p_extended_deadline TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor RECORD;
  v_grant RECORD;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized: Staff privileges required.');
  END IF;

  SELECT full_name, role INTO v_actor FROM public.profiles WHERE id = auth.uid();

  IF p_extra_attempts < 1 OR p_extra_attempts > 10 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Extra attempts must be between 1 and 10.');
  END IF;

  INSERT INTO public.quiz_retest_grants (
    quiz_id, student_id, extra_attempts, extended_deadline, reason, status, granted_by, granted_by_name
  )
  VALUES (
    p_quiz_id, p_student_id, p_extra_attempts, p_extended_deadline, TRIM(p_reason), 'active', auth.uid(), COALESCE(v_actor.full_name, 'Faculty')
  )
  RETURNING * INTO v_grant;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    COALESCE(v_actor.full_name, 'Faculty'),
    COALESCE(v_actor.role, 'teacher'),
    'RETEST_GRANTED',
    'quiz_retest_grant',
    v_grant.id::TEXT,
    jsonb_build_object('quiz_id', p_quiz_id, 'student_id', p_student_id, 'extra_attempts', p_extra_attempts, 'reason', p_reason, 'extended_deadline', p_extended_deadline)
  );

  RETURN jsonb_build_object('ok', TRUE, 'grant', to_jsonb(v_grant));
END;
$$;

-- 8. RPC: TEACHER/ADMIN APPROVE OR REJECT RETEST REQUEST
CREATE OR REPLACE FUNCTION public.staff_review_retest_request(
  p_request_id UUID,
  p_decision TEXT,
  p_extra_attempts INTEGER DEFAULT 1,
  p_new_deadline TIMESTAMPTZ DEFAULT NULL,
  p_decision_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor RECORD;
  v_req RECORD;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized: Staff privileges required.');
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid decision.');
  END IF;

  SELECT full_name, role INTO v_actor FROM public.profiles WHERE id = auth.uid();
  SELECT * INTO v_req FROM public.retest_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Retest request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This request has already been reviewed.');
  END IF;

  UPDATE public.retest_requests
  SET
    status = p_decision,
    granted_attempts = CASE WHEN p_decision = 'approved' THEN COALESCE(p_extra_attempts, 1) ELSE 0 END,
    new_deadline = CASE WHEN p_decision = 'approved' THEN p_new_deadline ELSE NULL END,
    decision_note = NULLIF(TRIM(COALESCE(p_decision_note, '')), ''),
    reviewed_by = auth.uid(),
    reviewed_by_name = COALESCE(v_actor.full_name, 'Faculty'),
    reviewed_at = NOW()
  WHERE id = p_request_id;

  IF p_decision = 'approved' THEN
    INSERT INTO public.quiz_retest_grants (
      quiz_id, student_id, extra_attempts, extended_deadline, reason, status, granted_by, granted_by_name
    )
    VALUES (
      v_req.quiz_id,
      v_req.student_id,
      GREATEST(1, COALESCE(p_extra_attempts, 1)),
      p_new_deadline,
      COALESCE(NULLIF(TRIM(COALESCE(p_decision_note, '')), ''), 'Approved retest request: ' || v_req.reason_category),
      'active',
      auth.uid(),
      COALESCE(v_actor.full_name, 'Faculty')
    );
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    COALESCE(v_actor.full_name, 'Faculty'),
    COALESCE(v_actor.role, 'teacher'),
    CASE WHEN p_decision = 'approved' THEN 'RETEST_REQUEST_APPROVED' ELSE 'RETEST_REQUEST_REJECTED' END,
    'retest_request',
    p_request_id::TEXT,
    jsonb_build_object('quiz_id', v_req.quiz_id, 'student_id', v_req.student_id, 'extra_attempts', p_extra_attempts, 'note', p_decision_note)
  );

  RETURN jsonb_build_object('ok', TRUE, 'status', p_decision);
END;
$$;

-- 9. RPC: REVOKE AN ACTIVE UNUSED RETEST GRANT
CREATE OR REPLACE FUNCTION public.staff_revoke_retest_grant(p_grant_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized.');
  END IF;

  UPDATE public.quiz_retest_grants
  SET status = 'revoked', revoked_at = NOW()
  WHERE id = p_grant_id AND status = 'active';

  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

-- 10. UPDATE student_join_quiz TO HONOR RETEST GRANTS, EXTENDED DEADLINES & ARCHIVE CHECK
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
  v_extra_attempts INTEGER := 0;
  v_extended_deadline TIMESTAMPTZ;
  v_effective_end TIMESTAMPTZ;
  v_question_order JSONB;
  v_questions JSONB;
  v_saved_answers JSONB;
BEGIN
  SELECT s.*, c.name AS class_name, COALESCE(sec.code, sec.name) AS section_name
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn));

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USN is not registered in the student roster.');
  END IF;

  IF v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This student record has been removed from the active roster.');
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

  IF NOT (
    EXISTS (SELECT 1 FROM public.quiz_assignments qa WHERE qa.quiz_id = v_quiz.id AND qa.section_id = v_student.section_id)
    OR EXISTS (SELECT 1 FROM public.quiz_student_assignments qsa WHERE qsa.quiz_id = v_quiz.id AND qsa.student_id = v_student.id)
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This quiz is not assigned to your section or student account.');
  END IF;

  SELECT COALESCE(SUM(extra_attempts), 0), MAX(extended_deadline)
  INTO v_extra_attempts, v_extended_deadline
  FROM public.quiz_retest_grants
  WHERE quiz_id = v_quiz.id AND student_id = v_student.id AND status = 'active';

  v_effective_end := GREATEST(v_quiz.end_time, COALESCE(v_extended_deadline, v_quiz.end_time));

  IF v_quiz.status = 'paused' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This examination is currently paused by the instructor.');
  END IF;

  IF v_quiz.status <> 'active' AND v_extra_attempts = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This quiz is not currently active (status: ' || v_quiz.status || ').');
  END IF;

  IF NOW() < v_quiz.start_time AND v_extra_attempts = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz has not started yet.');
  END IF;

  IF NOW() > v_effective_end THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz window has ended.');
  END IF;

  SELECT * INTO v_attempt
  FROM public.quiz_attempts
  WHERE quiz_id = v_quiz.id AND student_id = v_student.id AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT COUNT(*) INTO v_attempt_count
    FROM public.quiz_attempts
    WHERE quiz_id = v_quiz.id AND student_id = v_student.id;

    IF v_attempt_count >= (v_quiz.max_attempts + v_extra_attempts) THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'error', 'Maximum allowed attempts (' || (v_quiz.max_attempts + v_extra_attempts) || ') already completed. You may submit a Retest Request.'
      );
    END IF;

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
      LEAST(NOW() + (v_quiz.duration_minutes || ' minutes')::INTERVAL, v_effective_end),
      NOW(),
      v_question_order
    )
    RETURNING * INTO v_attempt;
  END IF;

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

-- 11. EXPLICIT FUNCTION GRANTS
GRANT EXECUTE ON FUNCTION public.student_create_session(TEXT, TEXT, UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_submit_retest_request(TEXT, UUID, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.staff_grant_retest(UUID, UUID, INTEGER, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_grant_retest(UUID, UUID, INTEGER, TEXT, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_review_retest_request(UUID, TEXT, INTEGER, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_review_retest_request(UUID, TEXT, INTEGER, TIMESTAMPTZ, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_revoke_retest_grant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_revoke_retest_grant(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
