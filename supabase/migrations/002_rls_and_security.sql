-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 002: Row Level Security (RLS) & Role Authorization
-- ============================================================================

-- Helper functions to determine caller role from profiles
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = TRUE
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_teacher_or_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'teacher') AND is_active = TRUE
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- PROFILES (Self-read policy does not call is_admin() to prevent RLS recursion)
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_or_admin() TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());

CREATE POLICY "Admins view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE POLICY "Admins manage all profiles" ON public.profiles
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- CLASSES & SECTIONS (Public read for student entry dropdowns; teacher/admin write)
CREATE POLICY "Anyone can view active classes" ON public.classes
  FOR SELECT USING (is_active = TRUE OR public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage classes" ON public.classes
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Anyone can view active sections" ON public.sections
  FOR SELECT USING (is_active = TRUE OR public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage sections" ON public.sections
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- STUDENTS (Only teachers/admins can browse the full roster; students access own via RPC)
CREATE POLICY "Teachers and admins manage students" ON public.students
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Authenticated student reads own record" ON public.students
  FOR SELECT USING (user_id = auth.uid());

-- QUIZZES (Teachers/admins only; students receive sanitized quiz metadata via SECURITY DEFINER RPC without access_code)
CREATE POLICY "Teachers and admins manage quizzes" ON public.quizzes
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- QUESTIONS & QUESTION_OPTIONS
-- CRITICAL SECURITY RULE: Never expose question_options.is_correct to students directly!
-- Teachers/admins have full access; students MUST fetch sanitized questions via RPC.
CREATE POLICY "Teachers and admins manage questions" ON public.questions
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage question options" ON public.question_options
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- QUESTION BANK
CREATE POLICY "Teachers and admins manage question bank" ON public.question_bank
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- QUIZ ASSIGNMENTS (Restricted to teachers/admins; student portal checks assignments server-side via RPC)
CREATE POLICY "Teachers and admins manage quiz assignments" ON public.quiz_assignments
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- QUIZ ATTEMPTS & STUDENT ANSWERS
-- Teachers/admins can view and monitor attempts; students mutate via SECURITY DEFINER RPCs
CREATE POLICY "Teachers and admins view all attempts" ON public.quiz_attempts
  FOR SELECT USING (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage attempts" ON public.quiz_attempts
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins view student answers" ON public.student_answers
  FOR SELECT USING (public.is_teacher_or_admin());

-- RESULTS (Students cannot query unreleased results directly; use RPC for own released results)
CREATE POLICY "Teachers and admins manage results" ON public.results
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- ANNOUNCEMENTS & NOTIFICATIONS
CREATE POLICY "Anyone can read published announcements" ON public.announcements
  FOR SELECT USING (is_published = TRUE OR public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage announcements" ON public.announcements
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins manage notifications" ON public.notifications
  FOR ALL USING (public.is_teacher_or_admin()) WITH CHECK (public.is_teacher_or_admin());

-- AUDIT LOGS (Read by admin/teacher, insert by teacher/admin or RPC)
CREATE POLICY "Admins and teachers view audit logs" ON public.audit_logs
  FOR SELECT USING (public.is_teacher_or_admin());

CREATE POLICY "Teachers and admins insert audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_teacher_or_admin());

-- APP SETTINGS
CREATE POLICY "Public read non-sensitive settings" ON public.app_settings
  FOR SELECT USING (TRUE);

CREATE POLICY "Admins manage app settings" ON public.app_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
