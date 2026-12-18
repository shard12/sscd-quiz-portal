-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 006: Complete System Upgrade (Non-Destructive)
--   1. Fix Student Portal Class & Section dropdown RLS (no 42501 for anon)
--   2. Soft-archive columns & RPCs for Removed/Archived Students
--   3. Student-specific quiz assignments (quiz_student_assignments)
--   4. Student Auth account linking RPC (roster <-> auth.users)
--   5. Public direct quiz summary lookup (without leaking questions/answers)
-- ============================================================================

-- 1. FIX CLASSES & SECTIONS RLS FOR ANON / STUDENT DROPDOWNS
-- Root cause: Calling public.is_teacher_or_admin() inside anon-accessible SELECT
-- policies failed with permission denied when anon lacked EXECUTE, and explicit
-- SELECT grants were missing. Split policies cleanly so anon never invokes it.
GRANT SELECT ON public.classes TO anon, authenticated;
GRANT SELECT ON public.sections TO anon, authenticated;

DROP POLICY IF EXISTS "Anyone can view active classes" ON public.classes;
DROP POLICY IF EXISTS "Teachers and admins manage classes" ON public.classes;
DROP POLICY IF EXISTS "Anyone can view active sections" ON public.sections;
DROP POLICY IF EXISTS "Teachers and admins manage sections" ON public.sections;

CREATE POLICY "Public can view active classes" ON public.classes
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "Staff can view all classes" ON public.classes
  FOR SELECT TO authenticated
  USING (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage classes" ON public.classes
  FOR ALL TO authenticated
  USING (public.is_teacher_or_admin())
  WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Public can view active sections" ON public.sections
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "Staff can view all sections" ON public.sections
  FOR SELECT TO authenticated
  USING (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage sections" ON public.sections
  FOR ALL TO authenticated
  USING (public.is_teacher_or_admin())
  WITH CHECK (public.is_teacher_or_admin());

-- 2. SOFT-ARCHIVE (REMOVED STUDENTS) COLUMNS — PRESERVES ALL HISTORY & FKs
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS archived_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS archived_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_students_archived_at ON public.students(archived_at);

-- Allow unique index checks to remain intact while filtering active roster quickly
CREATE INDEX IF NOT EXISTS idx_students_active_class_section
  ON public.students(class_id, section_id)
  WHERE archived_at IS NULL;

-- 3. INDIVIDUAL STUDENT QUIZ ASSIGNMENTS (class/section + selected students)
CREATE TABLE IF NOT EXISTS public.quiz_student_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (quiz_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_student_assignments_lookup
  ON public.quiz_student_assignments(quiz_id, student_id);

ALTER TABLE public.quiz_student_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Teachers and admins manage quiz student assignments" ON public.quiz_student_assignments;
CREATE POLICY "Teachers and admins manage quiz student assignments"
  ON public.quiz_student_assignments
  FOR ALL TO authenticated
  USING (public.is_teacher_or_admin())
  WITH CHECK (public.is_teacher_or_admin());

-- 4. SECURE RPC: ARCHIVE (SOFT-REMOVE) A STUDENT
CREATE OR REPLACE FUNCTION public.admin_archive_student(
  p_student_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_actor_name TEXT := 'Staff';
  v_actor_role TEXT := 'teacher';
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized: Staff privileges required.');
  END IF;

  SELECT full_name, role INTO v_actor_name, v_actor_role
  FROM public.profiles WHERE id = auth.uid();

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student not found.');
  END IF;

  IF v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student is already archived.');
  END IF;

  UPDATE public.students
  SET
    archived_at = NOW(),
    archived_reason = NULLIF(TRIM(COALESCE(p_reason, '')), ''),
    archived_by = auth.uid(),
    updated_at = NOW()
  WHERE id = p_student_id;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Staff'),
    COALESCE(v_actor_role, 'teacher'),
    'STUDENT_ARCHIVED',
    'student',
    p_student_id::TEXT,
    jsonb_build_object('usn', v_student.usn, 'full_name', v_student.full_name, 'reason', p_reason)
  );

  RETURN jsonb_build_object('ok', TRUE, 'student_id', p_student_id, 'usn', v_student.usn);
END;
$$;

-- 5. SECURE RPC: RESTORE AN ARCHIVED STUDENT
CREATE OR REPLACE FUNCTION public.admin_restore_student(
  p_student_id UUID,
  p_target_section_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_target_section RECORD;
  v_actor_name TEXT := 'Staff';
  v_actor_role TEXT := 'teacher';
  v_final_class_id UUID;
  v_final_section_id UUID;
BEGIN
  IF NOT public.is_teacher_or_admin() THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Unauthorized: Staff privileges required.');
  END IF;

  SELECT full_name, role INTO v_actor_name, v_actor_role
  FROM public.profiles WHERE id = auth.uid();

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student not found.');
  END IF;

  IF v_student.archived_at IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Student is already active.');
  END IF;

  v_final_section_id := COALESCE(p_target_section_id, v_student.section_id);
  SELECT id, class_id, code INTO v_target_section
  FROM public.sections WHERE id = v_final_section_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Target section no longer exists. Please select a valid section.');
  END IF;

  v_final_class_id := v_target_section.class_id;

  UPDATE public.students
  SET
    archived_at = NULL,
    archived_reason = NULL,
    archived_by = NULL,
    class_id = v_final_class_id,
    section_id = v_final_section_id,
    registration_status = 'registered',
    updated_at = NOW()
  WHERE id = p_student_id;

  INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Staff'),
    COALESCE(v_actor_role, 'teacher'),
    'STUDENT_RESTORED',
    'student',
    p_student_id::TEXT,
    jsonb_build_object('usn', v_student.usn, 'full_name', v_student.full_name, 'section_code', v_target_section.code)
  );

  RETURN jsonb_build_object('ok', TRUE, 'student_id', p_student_id, 'section_code', v_target_section.code);
END;
$$;

-- 6. STUDENT AUTH: LINK AUTHENTICATED USER TO ROSTER RECORD (FIRST-TIME ACTIVATION)
CREATE OR REPLACE FUNCTION public.student_link_auth_user(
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
  v_uid UUID := auth.uid();
  v_student RECORD;
  v_auth_email TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Authentication required to activate student account.');
  END IF;

  SELECT email INTO v_auth_email FROM auth.users WHERE id = v_uid;

  SELECT s.*, c.name AS class_name, COALESCE(sec.code, sec.name) AS section_name
  INTO v_student
  FROM public.students s
  JOIN public.classes c ON c.id = s.class_id
  JOIN public.sections sec ON sec.id = s.section_id
  WHERE UPPER(TRIM(s.usn)) = UPPER(TRIM(p_usn))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USN not found in the university student roster.');
  END IF;

  IF v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This student record has been removed from the active roster. Contact your coordinator.');
  END IF;

  IF LOWER(TRIM(v_student.full_name)) <> LOWER(TRIM(p_full_name)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Full name does not match the registered student record.');
  END IF;

  IF v_student.class_id <> p_class_id OR v_student.section_id <> p_section_id THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Class or section does not match the student roster record.');
  END IF;

  IF v_student.user_id IS NOT NULL AND v_student.user_id <> v_uid THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This USN is already linked to another student account.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.students WHERE user_id = v_uid AND id <> v_student.id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This email account is already linked to a different USN.');
  END IF;

  UPDATE public.students
  SET
    user_id = v_uid,
    email = COALESCE(NULLIF(TRIM(email), ''), v_auth_email),
    updated_at = NOW()
  WHERE id = v_student.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'usn', v_student.usn,
      'email', COALESCE(NULLIF(TRIM(v_student.email), ''), v_auth_email),
      'class_id', v_student.class_id,
      'class_name', v_student.class_name,
      'section_id', v_student.section_id,
      'section_name', v_student.section_name
    )
  );
END;
$$;

-- 7. SAFE PUBLIC SUMMARY FOR DIRECT QUIZ LINK (/quiz/:accessCode)
-- Returns ONLY non-sensitive metadata (no questions, no options, no answers)
CREATE OR REPLACE FUNCTION public.get_quiz_public_summary(p_access_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz RECORD;
  v_question_count INTEGER := 0;
BEGIN
  SELECT id, title, subject, activity_title, description, duration_minutes,
         total_marks, start_time, end_time, status, max_attempts
  INTO v_quiz
  FROM public.quizzes
  WHERE UPPER(TRIM(access_code)) = UPPER(TRIM(p_access_code));

  IF NOT FOUND OR v_quiz.status = 'draft' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Quiz not found or not yet published.');
  END IF;

  SELECT COUNT(*) INTO v_question_count FROM public.questions WHERE quiz_id = v_quiz.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'title', v_quiz.title,
      'subject', v_quiz.subject,
      'activity_title', v_quiz.activity_title,
      'description', v_quiz.description,
      'duration_minutes', v_quiz.duration_minutes,
      'total_marks', v_quiz.total_marks,
      'question_count', v_question_count,
      'start_time', v_quiz.start_time,
      'end_time', v_quiz.end_time,
      'status', v_quiz.status,
      'max_attempts', v_quiz.max_attempts
    )
  );
END;
$$;

-- 8. UPDATE get_student_portal_data TO CHECK ARCHIVED STATUS + DIRECT STUDENT ASSIGNMENTS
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

  IF v_student.archived_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This student account has been archived/removed from the active roster.');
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
    'access_code', q.access_code,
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
  WHERE q.status IN ('scheduled', 'active', 'paused', 'completed')
    AND (
      EXISTS (
        SELECT 1 FROM public.quiz_assignments qa
        WHERE qa.quiz_id = q.id AND qa.section_id = v_student.section_id
      )
      OR EXISTS (
        SELECT 1 FROM public.quiz_student_assignments qsa
        WHERE qsa.quiz_id = q.id AND qsa.student_id = v_student.id
      )
    );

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
      'section_name', v_student.section_code,
      'section_code', v_student.section_code,
      'email', v_student.email
    ),
    'quizzes', v_quizzes,
    'attempts', v_attempts,
    'announcements', v_announcements
  );
END;
$$;

-- 9. EXPLICIT FUNCTION GRANTS
REVOKE ALL ON FUNCTION public.admin_archive_student(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_archive_student(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_restore_student(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_student(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.student_link_auth_user(TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_link_auth_user(TEXT, TEXT, UUID, UUID) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_quiz_public_summary(TEXT) TO anon, authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
