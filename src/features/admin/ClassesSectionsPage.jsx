import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, ArrowRightLeft, Layers } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function ClassesSectionsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedSectionId, setSelectedSectionId] = useState('all');

  // Class modal
  const [classModal, setClassModal] = useState({ open: false, item: null, name: '', department: 'Computer Science & Engineering', semester: 5, academic_year: '2026-27' });

  // Section modal
  const [secModal, setSecModal] = useState({ open: false, item: null, class_id: '', name: '', code: '', capacity: 75 });

  // Reassign modal
  const [reassignStu, setReassignStu] = useState(null);
  const [targetSectionId, setTargetSectionId] = useState('');

  // Delete section confirmation + reassignment modal
  const [deleteSecModal, setDeleteSecModal] = useState({
    open: false,
    section: null,
    affectedCount: 0,
    targetSectionId: '',
    loading: false,
  });

  const loadData = async () => {
    const [cs, stuList] = await Promise.all([api.getClassesAndSections(), api.getStudents()]);
    setClasses(cs.classes);
    setSections(cs.sections);
    setStudents(stuList);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveClass = async (e) => {
    e.preventDefault();
    try {
      const res = await api.saveClass(
        {
          ...(classModal.item ? { id: classModal.item.id } : {}),
          name: classModal.name.trim(),
          department: classModal.department.trim(),
          semester: Number(classModal.semester),
          academic_year: classModal.academic_year.trim(),
        },
        user
      );
      setClasses(res.classes);
      setSections(res.sections);
      setClassModal({ ...classModal, open: false });
      toast({ title: 'Class saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Error', description: err.message, variant: 'error' });
    }
  };

  const handleDeleteClass = async (id) => {
    try {
      const res = await api.deleteClass(id, user);
      setClasses(res.classes);
      setSections(res.sections);
      toast({ title: 'Class deleted', variant: 'info' });
    } catch (err) {
      toast({ title: 'Cannot delete class', description: err.message, variant: 'error' });
    }
  };

  const handleSaveSection = async (e) => {
    e.preventDefault();
    try {
      const res = await api.saveSection(
        {
          ...(secModal.item ? { id: secModal.item.id } : {}),
          class_id: secModal.class_id,
          name: secModal.name.trim(),
          code: secModal.code.trim().toUpperCase(),
          capacity: Number(secModal.capacity) || 75,
        },
        user
      );
      setClasses(res.classes);
      setSections(res.sections);
      setSecModal({ ...secModal, open: false });
      toast({ title: 'Section saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Error', description: err.message, variant: 'error' });
    }
  };

  const openDeleteSectionModal = (section) => {
    const affectedCount = students.filter((s) => s.section_id === section.id).length;
    const otherSections = sections.filter((s) => s.id !== section.id);
    setDeleteSecModal({
      open: true,
      section,
      affectedCount,
      targetSectionId: otherSections[0]?.id || '',
      loading: false,
    });
  };

  const handleConfirmDeleteSection = async () => {
    const { section, affectedCount, targetSectionId: destId } = deleteSecModal;
    if (!section) return;

    if (affectedCount > 0 && !destId) {
      toast({
        title: 'Target section required',
        description: 'Select an existing section to reassign affected students before deleting.',
        variant: 'warning',
      });
      return;
    }

    setDeleteSecModal((prev) => ({ ...prev, loading: true }));
    try {
      const res = await api.deleteSection(
        section.id,
        affectedCount > 0 ? destId : null,
        user
      );
      setClasses(res.classes);
      setSections(res.sections);
      if (res.students) {
        setStudents(res.students);
      }
      if (selectedSectionId === section.id) {
        setSelectedSectionId('all');
      }
      setDeleteSecModal({
        open: false,
        section: null,
        affectedCount: 0,
        targetSectionId: '',
        loading: false,
      });

      const reassignedCount = res.summary?.reassigned_count ?? affectedCount;
      const targetCode = res.summary?.target_section_code;
      toast({
        title: `Section ${section.code} deleted`,
        description:
          reassignedCount > 0
            ? `${reassignedCount} student(s) safely reassigned to ${targetCode}.`
            : 'The empty section was removed.',
        variant: 'success',
      });
    } catch (err) {
      setDeleteSecModal((prev) => ({ ...prev, loading: false }));
      toast({ title: 'Cannot delete section', description: err.message, variant: 'error' });
    }
  };

  const handleReassign = async () => {
    if (!reassignStu || !targetSectionId) return;
    const sec = sections.find((s) => s.id === targetSectionId);
    const updated = await api.saveStudent(
      { ...reassignStu, class_id: sec.class_id, section_id: sec.id },
      user
    );
    setStudents(updated);
    setReassignStu(null);
    toast({ title: 'Student reassigned', description: `Moved to ${sec.code}`, variant: 'success' });
  };

  const filteredStudents =
    selectedSectionId === 'all'
      ? students
      : students.filter((s) => s.section_id === selectedSectionId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Classes & Sections</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure academic cohorts (e.g. CSE 5A – 5D) and manage student section assignments
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setClassModal({
                open: true,
                item: null,
                name: '',
                department: 'Computer Science & Engineering',
                semester: 5,
                academic_year: '2026-27',
              })
            }
          >
            <Plus className="h-4 w-4" />
            Add Class
          </Button>
          <Button
            size="sm"
            onClick={() =>
              setSecModal({
                open: true,
                item: null,
                class_id: classes[0]?.id || '',
                name: '',
                code: '',
                capacity: 75,
              })
            }
          >
            <Plus className="h-4 w-4" />
            Add Section
          </Button>
        </div>
      </div>

      {/* Classes & Sections Cards */}
      <div className="grid gap-5">
        {classes.map((cls) => {
          const clsSections = sections.filter((s) => s.class_id === cls.id);
          return (
            <Card key={cls.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-navy-700 dark:text-navy-300" />
                    {cls.name}
                  </CardTitle>
                  <CardDescription>
                    {cls.department} • Semester {cls.semester} • AY {cls.academic_year}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setClassModal({
                        open: true,
                        item: cls,
                        name: cls.name,
                        department: cls.department,
                        semester: cls.semester,
                        academic_year: cls.academic_year,
                      })
                    }
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600"
                    onClick={() => handleDeleteClass(cls.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {clsSections.map((sec) => {
                    const count = students.filter((s) => s.section_id === sec.id).length;
                    const active = selectedSectionId === sec.id;
                    return (
                      <div
                        key={sec.id}
                        className={`rounded-xl border p-4 transition-colors ${
                          active
                            ? 'border-navy-700 bg-navy-50/70 dark:border-navy-400 dark:bg-navy-900/40'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-bold text-navy-900 dark:text-white">{sec.code}</p>
                            <p className="text-xs text-slate-500">Section {sec.name} • Cap {sec.capacity}</p>
                          </div>
                          <Badge variant="navy">{count} Students</Badge>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setSelectedSectionId(active ? 'all' : sec.id)}
                            className="text-xs font-semibold text-navy-700 hover:underline dark:text-navy-300"
                          >
                            {active ? 'Show All' : 'Filter Roster'}
                          </button>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setSecModal({
                                  open: true,
                                  item: sec,
                                  class_id: sec.class_id,
                                  name: sec.name,
                                  code: sec.code,
                                  capacity: sec.capacity,
                                })
                              }
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Edit section"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteSectionModal(sec)}
                              className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                              title="Delete section"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Section-wise Student Reassignment Table */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Section-wise Student Roster & Reassignment</CardTitle>
            <CardDescription>
              Showing {filteredStudents.length} student(s) {selectedSectionId === 'all' ? 'across all sections' : 'in selected section'}
            </CardDescription>
          </div>
          {selectedSectionId !== 'all' && (
            <Button variant="outline" size="sm" onClick={() => setSelectedSectionId('all')}>
              Clear Section Filter
            </Button>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">USN</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3 text-right">Reassign</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.slice(0, 25).map((stu) => (
                <tr key={stu.id}>
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold">{stu.usn}</td>
                  <td className="px-4 py-2.5 font-medium">{stu.full_name}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{stu.class_name}</td>
                  <td className="px-4 py-2.5"><Badge variant="navy">{stu.section_name}</Badge></td>
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReassignStu(stu);
                        setTargetSectionId(stu.section_id);
                      }}
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Reassign
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Class Modal */}
      <Modal
        open={classModal.open}
        onClose={() => setClassModal({ ...classModal, open: false })}
        title={classModal.item ? 'Edit Class' : 'Create New Class'}
      >
        <form onSubmit={handleSaveClass} className="space-y-4">
          <div>
            <Label>Class Name *</Label>
            <Input
              value={classModal.name}
              onChange={(e) => setClassModal({ ...classModal, name: e.target.value })}
              placeholder="e.g. CSE 5th Sem"
              required
            />
          </div>
          <div>
            <Label>Department *</Label>
            <Input
              value={classModal.department}
              onChange={(e) => setClassModal({ ...classModal, department: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Semester</Label>
              <Input
                type="number"
                min="1"
                max="10"
                value={classModal.semester}
                onChange={(e) => setClassModal({ ...classModal, semester: e.target.value })}
              />
            </div>
            <div>
              <Label>Academic Year</Label>
              <Input
                value={classModal.academic_year}
                onChange={(e) => setClassModal({ ...classModal, academic_year: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setClassModal({ ...classModal, open: false })}>Cancel</Button>
            <Button type="submit">Save Class</Button>
          </div>
        </form>
      </Modal>

      {/* Section Modal */}
      <Modal
        open={secModal.open}
        onClose={() => setSecModal({ ...secModal, open: false })}
        title={secModal.item ? 'Edit Section' : 'Create New Section'}
      >
        <form onSubmit={handleSaveSection} className="space-y-4">
          <div>
            <Label>Parent Class *</Label>
            <Select
              value={secModal.class_id}
              onChange={(e) => setSecModal({ ...secModal, class_id: e.target.value })}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Section Letter *</Label>
              <Input
                value={secModal.name}
                onChange={(e) => setSecModal({ ...secModal, name: e.target.value })}
                placeholder="e.g. E"
                required
              />
            </div>
            <div>
              <Label>Section Code *</Label>
              <Input
                value={secModal.code}
                onChange={(e) => setSecModal({ ...secModal, code: e.target.value })}
                placeholder="e.g. CSE 5E"
                required
              />
            </div>
          </div>
          <div>
            <Label>Capacity</Label>
            <Input
              type="number"
              min="1"
              value={secModal.capacity}
              onChange={(e) => setSecModal({ ...secModal, capacity: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSecModal({ ...secModal, open: false })}>Cancel</Button>
            <Button type="submit">Save Section</Button>
          </div>
        </form>
      </Modal>

      {/* Reassign Student Modal */}
      <Modal
        open={Boolean(reassignStu)}
        onClose={() => setReassignStu(null)}
        title="Reassign Student Section"
        footer={
          <>
            <Button variant="outline" onClick={() => setReassignStu(null)}>Cancel</Button>
            <Button onClick={handleReassign}>Confirm Reassignment</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm">
            Reassigning <strong>{reassignStu?.full_name}</strong> ({reassignStu?.usn})
          </p>
          <div>
            <Label>New Class & Section</Label>
            <Select value={targetSectionId} onChange={(e) => setTargetSectionId(e.target.value)}>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.code}</option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>

      {/* Safe Delete Section Modal (with Transactional Student Reassignment) */}
      <Modal
        open={deleteSecModal.open}
        onClose={() => !deleteSecModal.loading && setDeleteSecModal({ ...deleteSecModal, open: false })}
        title={`Delete Section ${deleteSecModal.section?.code || ''}`}
        subtitle={
          deleteSecModal.affectedCount > 0
            ? `${deleteSecModal.affectedCount} student(s) are currently assigned to this section`
            : 'No students are currently assigned to this section'
        }
        footer={
          <>
            <Button
              variant="outline"
              disabled={deleteSecModal.loading}
              onClick={() => setDeleteSecModal({ ...deleteSecModal, open: false })}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={
                deleteSecModal.loading ||
                (deleteSecModal.affectedCount > 0 && !deleteSecModal.targetSectionId)
              }
              onClick={handleConfirmDeleteSection}
            >
              {deleteSecModal.loading
                ? 'Processing...'
                : deleteSecModal.affectedCount > 0
                  ? 'Reassign & Delete Section'
                  : 'Delete Section'}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          {deleteSecModal.affectedCount > 0 ? (
            <>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <strong>{deleteSecModal.affectedCount} student(s)</strong> in{' '}
                <strong>{deleteSecModal.section?.code}</strong> will be safely reassigned in a single
                database transaction before the section is deleted.{' '}
                <strong>No student records, attempts, or results will be deleted.</strong>
              </div>

              {sections.filter((s) => s.id !== deleteSecModal.section?.id).length > 0 ? (
                <div>
                  <Label htmlFor="delete-sec-target">Reassign Students To *</Label>
                  <Select
                    id="delete-sec-target"
                    value={deleteSecModal.targetSectionId}
                    onChange={(e) =>
                      setDeleteSecModal((prev) => ({ ...prev, targetSectionId: e.target.value }))
                    }
                  >
                    <option value="">Select destination section...</option>
                    {sections
                      .filter((s) => s.id !== deleteSecModal.section?.id)
                      .map((s) => {
                        const cls = classes.find((c) => c.id === s.class_id);
                        return (
                          <option key={s.id} value={s.id}>
                            {s.code} {cls ? `(${cls.name})` : ''}
                          </option>
                        );
                      })}
                  </Select>
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    Note: Moving students to an &ldquo;Unassigned&rdquo; state is not available because the
                    database schema requires every student to belong to a valid section
                    (<code>students.section_id NOT NULL</code>).
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                  There are no other sections to reassign these students to. Please create another section
                  first before deleting <strong>{deleteSecModal.section?.code}</strong>.
                </div>
              )}
            </>
          ) : (
            <p className="text-slate-600 dark:text-slate-300">
              Section <strong>{deleteSecModal.section?.code}</strong> has <strong>0</strong> students
              assigned. Are you sure you want to delete it?
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
