-- ============================================================================
-- SSCD QUIZ PORTAL — SHARNBASVA UNIVERSITY
-- Migration 005: Transactional Safe Section Deletion with Student Reassignment
-- ============================================================================
-- Preserves all foreign key constraints (students_section_id_fkey stays
-- ON DELETE RESTRICT and students.section_id remains NOT NULL).
-- Never deletes student records when a section is deleted.
-- Reassignment and section deletion execute atomically in one transaction.

CREATE OR REPLACE FUNCTION public.admin_delete_section_with_reassignment(
  p_section_id UUID,
  p_target_section_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source_section RECORD;
  v_target_section RECORD;
  v_student_count INTEGER := 0;
  v_actor_name TEXT := 'Staff';
  v_actor_role TEXT := 'teacher';
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error', 'Unauthorized: Only active administrators can delete sections.'
    );
  END IF;

  SELECT full_name, role INTO v_actor_name, v_actor_role
  FROM public.profiles
  WHERE id = auth.uid();

  -- Lock source section row to prevent concurrent modifications
  SELECT id, class_id, name, code INTO v_source_section
  FROM public.sections
  WHERE id = p_section_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Section not found.');
  END IF;

  SELECT COUNT(*) INTO v_student_count
  FROM public.students
  WHERE section_id = p_section_id;

  IF v_student_count > 0 THEN
    IF p_target_section_id IS NULL THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'error', format('Cannot delete section %s: %s student(s) are still assigned. Please select a target section to reassign them first.', v_source_section.code, v_student_count)
      );
    END IF;

    IF p_target_section_id = p_section_id THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'error', 'Target section must be different from the section being deleted.'
      );
    END IF;

    SELECT id, class_id, name, code INTO v_target_section
    FROM public.sections
    WHERE id = p_target_section_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'error', 'Selected target section does not exist.'
      );
    END IF;

    -- Atomically reassign all students (updates both section_id and class_id)
    UPDATE public.students
    SET
      section_id = v_target_section.id,
      class_id = v_target_section.class_id,
      updated_at = NOW()
    WHERE section_id = p_section_id;
  END IF;

  -- Delete the section now that zero students reference it
  DELETE FROM public.sections
  WHERE id = p_section_id;

  -- Record audit log
  INSERT INTO public.audit_logs (
    actor_id, actor_name, actor_role, action, entity_type, entity_id, details
  )
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Staff'),
    COALESCE(v_actor_role, 'teacher'),
    CASE WHEN v_student_count > 0 THEN 'SECTION_DELETED_WITH_REASSIGNMENT' ELSE 'SECTION_DELETED' END,
    'section',
    p_section_id::TEXT,
    jsonb_build_object(
      'deleted_section_code', v_source_section.code,
      'reassigned_student_count', v_student_count,
      'target_section_code', v_target_section.code
    )
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'deleted_section_id', p_section_id,
    'deleted_section_code', v_source_section.code,
    'reassigned_count', v_student_count,
    'target_section_code', v_target_section.code
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_section_with_reassignment(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_section_with_reassignment(UUID, UUID) TO authenticated;

-- Reload PostgREST schema cache so the new RPC is immediately callable via API
NOTIFY pgrst, 'reload schema';
