-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 008: Employee ID-Based Staff Accounts (No Email Dependency)
-- ============================================================================
-- Non-destructive migration:
--   - Preserves all existing admin/teacher profiles and auth.users
--   - Makes profiles.email nullable so new staff accounts do not need emails
--   - Adds unique case-insensitive index on profiles.employee_id
--   - Adds RPC resolve_staff_login_email(p_identifier) so staff can sign in
--     using their Employee ID (or existing email for legacy admin accounts)
-- ============================================================================

-- 1. Allow NULL email on profiles (existing emails remain untouched)
ALTER TABLE public.profiles
  ALTER COLUMN email DROP NOT NULL;

-- 2. Enforce unique Employee ID (case-insensitive, trimmed)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_employee_id_upper
  ON public.profiles (UPPER(TRIM(employee_id)))
  WHERE employee_id IS NOT NULL AND LENGTH(TRIM(employee_id)) > 0;

-- 3. Resolve login identifier (Employee ID or existing email) to internal auth email
CREATE OR REPLACE FUNCTION public.resolve_staff_login_email(p_identifier TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := TRIM(COALESCE(p_identifier, ''));
  v_profile RECORD;
  v_auth_email TEXT;
BEGIN
  IF LENGTH(v_clean) = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Employee ID is required.');
  END IF;

  -- Lookup by Employee ID first (case-insensitive)
  SELECT id, email, role, is_active, employee_id
  INTO v_profile
  FROM public.profiles
  WHERE employee_id IS NOT NULL AND UPPER(TRIM(employee_id)) = UPPER(v_clean)
  LIMIT 1;

  -- Fallback: allow existing legacy email accounts to sign in
  IF NOT FOUND AND POSITION('@' IN v_clean) > 0 THEN
    SELECT id, email, role, is_active, employee_id
    INTO v_profile
    FROM public.profiles
    WHERE email IS NOT NULL AND LOWER(TRIM(email)) = LOWER(v_clean)
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Staff account not found for this Employee ID.');
  END IF;

  IF NOT v_profile.is_active THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'This staff account is deactivated. Contact the administrator.');
  END IF;

  SELECT email INTO v_auth_email FROM auth.users WHERE id = v_profile.id;

  IF v_auth_email IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Authentication record missing for this account.');
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'auth_email', v_auth_email);
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_staff_login_email(TEXT) TO anon, authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
