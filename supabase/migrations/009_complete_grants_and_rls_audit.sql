-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 009: Complete Non-Destructive Grants, RLS & RPC Permission Audit
-- ============================================================================
-- SAFE & IDEMPOTENT:
--   - Does NOT drop or recreate any tables
--   - Does NOT delete or alter any existing student, teacher, quiz, or result data
--   - Does NOT disable RLS on any table
--   - Fixes ALL "permission denied for table ..." (42501) errors across:
--       * service_role (Edge Functions: bulk-create-teacher, student-exam-api)
--       * authenticated (Admins & Teachers via strict RLS policies)
--       * anon (ONLY public classes/sections dropdowns, announcements, settings)
-- ============================================================================

-- 1. SCHEMA USAGE
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. SERVICE_ROLE FULL ACCESS (Server-side Edge Functions ONLY; key never in frontend)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON FUNCTIONS TO service_role;

-- 3. LOCK DOWN ANON ROLE (Revoke all direct access to private tables first)
REVOKE ALL PRIVILEGES ON TABLE
  public.profiles,
  public.students,
  public.quizzes,
  public.questions,
  public.question_options,
  public.question_bank,
  public.quiz_assignments,
  public.quiz_student_assignments,
  public.quiz_attempts,
  public.student_answers,
  public.results,
  public.notifications,
  public.audit_logs,
  public.student_sessions,
  public.quiz_retest_grants,
  public.retest_requests
FROM anon;

-- Grant anon ONLY read access to non-sensitive public tables (RLS still enforced)
GRANT SELECT ON TABLE
  public.classes,
  public.sections,
  public.announcements,
  public.app_settings
TO anon;

-- 4. AUTHENTICATED ROLE TABLE GRANTS (Every query is strictly gated by RLS policies)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.classes,
  public.sections,
  public.students,
  public.quizzes,
  public.questions,
  public.question_options,
  public.question_bank,
  public.quiz_assignments,
  public.quiz_student_assignments,
  public.quiz_attempts,
  public.student_answers,
  public.results,
  public.announcements,
  public.notifications,
  public.audit_logs,
  public.app_settings,
  public.student_sessions,
  public.quiz_retest_grants,
  public.retest_requests
TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 5. ENSURE RLS IS ENABLED ON EVERY SINGLE PUBLIC TABLE
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_student_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_retest_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retest_requests ENABLE ROW LEVEL SECURITY;

-- 6. ENSURE NON-RECURSIVE, CLEAN PROFILES & CLASSES/SECTIONS POLICIES
-- (Other table policies already restrict writes/reads to is_teacher_or_admin() / is_admin())
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins manage all profiles" ON public.profiles;

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY "Admins view all profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins manage all profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Anyone can view active classes" ON public.classes;
DROP POLICY IF EXISTS "Public can view active classes" ON public.classes;
DROP POLICY IF EXISTS "Staff can view all classes" ON public.classes;
DROP POLICY IF EXISTS "Teachers and admins manage classes" ON public.classes;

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

DROP POLICY IF EXISTS "Anyone can view active sections" ON public.sections;
DROP POLICY IF EXISTS "Public can view active sections" ON public.sections;
DROP POLICY IF EXISTS "Staff can view all sections" ON public.sections;
DROP POLICY IF EXISTS "Teachers and admins manage sections" ON public.sections;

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

-- 7. AUDIT & LOCK DOWN ALL RPC FUNCTION EXECUTE GRANTS
-- Helper / internal functions
REVOKE ALL ON FUNCTION public.evaluate_attempt_internal(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_or_admin() TO authenticated;

-- Admin / Teacher-only RPCs (authenticated only; each RPC verifies role internally)
REVOKE ALL ON FUNCTION public.admin_delete_section_with_reassignment(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_section_with_reassignment(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_archive_student(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_archive_student(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_restore_student(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_student(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.teacher_toggle_quiz_pause(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_toggle_quiz_pause(UUID, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teacher_evaluate_and_release_results(UUID, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_grant_retest(UUID, UUID, INTEGER, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_grant_retest(UUID, UUID, INTEGER, TEXT, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_review_retest_request(UUID, TEXT, INTEGER, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_review_retest_request(UUID, TEXT, INTEGER, TIMESTAMPTZ, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_revoke_retest_grant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_revoke_retest_grant(UUID) TO authenticated;

-- Public / Student-facing RPCs (strictly scoped via roster matching & session tokens)
GRANT EXECUTE ON FUNCTION public.resolve_staff_login_email(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_quiz_public_summary(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_create_session(TEXT, TEXT, UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_submit_retest_request(TEXT, UUID, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_portal_data(TEXT, TEXT, UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_join_quiz(TEXT, TEXT, UUID, UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_save_answer(UUID, TEXT, UUID, UUID[], BOOLEAN, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_record_tab_switch(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_check_exam_state(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_submit_attempt(UUID, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_get_result_detail(UUID, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_quiz_leaderboard(UUID) TO anon, authenticated;

-- 8. RELOAD POSTGREST SCHEMA CACHE
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- VERIFICATION QUERY (Run separately after migration to confirm 100% healthy)
-- ============================================================================
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public'
-- ORDER BY tablename;
