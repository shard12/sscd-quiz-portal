import { describe, it, expect, beforeEach } from 'vitest';
import { api } from '@/services/api';

describe('Section Creation, Editing, Reassignment & Safe Deletion', () => {
  let admin;

  beforeEach(async () => {
    localStorage.clear();
    api.resetSandbox();
    admin = await api.loginStaff({
      email: 'admin@sharnbasvauniversity.edu.in',
      password: 'password123',
      expectedRole: 'admin',
    });
  });

  it('creates, edits, and deletes an empty section cleanly', async () => {
    const created = await api.saveSection(
      { class_id: 'cls_cse_5', name: 'E', code: 'CSE 5E', capacity: 60 },
      admin
    );
    const secE = created.sections.find((s) => s.code === 'CSE 5E');
    expect(secE).toBeDefined();

    const edited = await api.saveSection(
      { id: secE.id, class_id: 'cls_cse_5', name: 'E', code: 'CSE 5E-NEW', capacity: 70 },
      admin
    );
    const updatedSec = edited.sections.find((s) => s.id === secE.id);
    expect(updatedSec.code).toBe('CSE 5E-NEW');
    expect(updatedSec.capacity).toBe(70);

    const afterDelete = await api.deleteSection(secE.id, null, admin);
    expect(afterDelete.sections.find((s) => s.id === secE.id)).toBeUndefined();
    expect(afterDelete.summary.reassigned_count).toBe(0);
  });

  it('blocks deleting a non-empty section without targetSectionId or with self as target', async () => {
    await expect(api.deleteSection('sec_5b', null, admin)).rejects.toThrow(/still assigned/i);
    await expect(api.deleteSection('sec_5b', 'sec_5b', admin)).rejects.toThrow(/different from/i);
  });

  it('atomically reassigns all students to target section and deletes section without losing any students or results', async () => {
    const beforeStudents = await api.getStudents();
    const affectedBefore = beforeStudents.filter((s) => s.section_id === 'sec_5b');
    expect(affectedBefore.length).toBeGreaterThan(0);

    const beforeResults = await api.getQuizResultsAndAnalytics('quiz_sscd_m1');
    const totalResultsBefore = beforeResults.results.length;

    const res = await api.deleteSection('sec_5b', 'sec_5a', admin);
    expect(res.summary.ok).toBe(true);
    expect(res.summary.reassigned_count).toBe(affectedBefore.length);
    expect(res.summary.target_section_code).toBe('CSE 5A');

    // Section is deleted
    expect(res.sections.find((s) => s.id === 'sec_5b')).toBeUndefined();

    // ZERO students were deleted; all affected students now belong to sec_5a
    expect(res.students.length).toBe(beforeStudents.length);
    expect(res.students.filter((s) => s.section_id === 'sec_5b')).toHaveLength(0);
    for (const origStu of affectedBefore) {
      const moved = res.students.find((s) => s.id === origStu.id);
      expect(moved).toBeDefined();
      expect(moved.section_id).toBe('sec_5a');
      expect(moved.section_name).toBe('CSE 5A');
    }

    // Existing results are preserved intact
    const afterResults = await api.getQuizResultsAndAnalytics('quiz_sscd_m1');
    expect(afterResults.results.length).toBe(totalResultsBefore);
  });
});
