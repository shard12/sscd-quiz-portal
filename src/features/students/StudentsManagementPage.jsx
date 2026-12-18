import { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Upload,
  Download,
  Search,
  Edit2,
  Trash2,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination, EmptyState } from '@/components/ui/Pagination';
import {
  downloadStudentCSVTemplate,
  exportStudentsCSV,
  parseAndValidateStudentCSV,
} from '@/utils/csvAndExcel';

const PAGE_SIZE = 12;

export function StudentsManagementPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Add/Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formState, setFormState] = useState({
    full_name: '',
    usn: '',
    class_id: '',
    section_id: '',
    email: '',
    registration_status: 'registered',
  });
  const [formError, setFormError] = useState('');

  // Bulk CSV modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvPreview, setCsvPreview] = useState(null);

  // Remove (soft-archive) confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [removeReason, setRemoveReason] = useState('');

  const loadAll = async () => {
    setLoading(true);
    const [stuList, cs] = await Promise.all([api.getStudents(), api.getClassesAndSections()]);
    setStudents(stuList);
    setClasses(cs.classes);
    setSections(cs.sections);
    setLoading(false);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'all' && s.class_id !== classFilter) return false;
      if (sectionFilter !== 'all' && s.section_id !== sectionFilter) return false;
      if (q) {
        const matchesName = s.full_name.toLowerCase().includes(q);
        const matchesUsn = s.usn.toLowerCase().includes(q);
        if (!matchesName && !matchesUsn) return false;
      }
      return true;
    });
  }, [students, search, classFilter, sectionFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAddModal = () => {
    const defaultClass = classes[0]?.id || '';
    const defaultSection = sections.find((s) => s.class_id === defaultClass)?.id || '';
    setEditing(null);
    setFormError('');
    setFormState({
      full_name: '',
      usn: '',
      class_id: defaultClass,
      section_id: defaultSection,
      email: '',
      registration_status: 'registered',
    });
    setFormOpen(true);
  };

  const openEditModal = (stu) => {
    setEditing(stu);
    setFormError('');
    setFormState({
      full_name: stu.full_name,
      usn: stu.usn,
      class_id: stu.class_id,
      section_id: stu.section_id,
      email: stu.email || '',
      registration_status: stu.registration_status || 'registered',
    });
    setFormOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!formState.full_name.trim() || !formState.usn.trim() || !formState.class_id || !formState.section_id) {
      setFormError('Full name, USN, Class, and Section are required.');
      return;
    }
    try {
      const updated = await api.saveStudent(
        editing ? { ...formState, id: editing.id } : formState,
        user
      );
      setStudents(updated);
      setFormOpen(false);
      toast({
        title: editing ? 'Student updated' : 'Student added',
        description: `${formState.full_name} (${formState.usn.toUpperCase()})`,
        variant: 'success',
      });
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const updated = await api.archiveStudent(deleteTarget.id, removeReason, user);
      setStudents(updated);
      toast({
        title: 'Student moved to Removed Students',
        description: `${deleteTarget.full_name} (${deleteTarget.usn}) archived. Historical quiz attempts and results are preserved.`,
        variant: 'info',
      });
      setDeleteTarget(null);
      setRemoveReason('');
    } catch (err) {
      toast({ title: 'Could not remove student', description: err.message, variant: 'error' });
    }
  };

  const handleCsvFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await parseAndValidateStudentCSV(file, {
        existingStudents: students,
        classes,
        sections,
      });
      setCsvPreview(result);
    } catch (err) {
      toast({ title: 'CSV parse failed', description: err.message, variant: 'error' });
    }
  };

  const handleCommitCsv = async () => {
    if (!csvPreview?.validRecords?.length) return;
    const updated = await api.bulkImportStudents(csvPreview.validRecords, user);
    setStudents(updated);
    toast({
      title: 'Students imported',
      description: `${csvPreview.validRecords.length} valid student record(s) added.`,
      variant: 'success',
    });
    setCsvOpen(false);
    setCsvPreview(null);
  };

  const availableSectionsForForm = sections.filter((s) => s.class_id === formState.class_id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Student Roster Management</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage registered candidates, bulk CSV imports, duplicate USN checks, and exports
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => exportStudentsCSV(filteredStudents)}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCsvPreview(null);
              setCsvOpen(true);
            }}
          >
            <Upload className="h-4 w-4" />
            Bulk Import CSV
          </Button>
          <Button size="sm" onClick={openAddModal}>
            <UserPlus className="h-4 w-4" />
            Add Student
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by full name or USN (e.g. 3SG24CS001)..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setSectionFilter('all');
              setPage(1);
            }}
          >
            <option value="all">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Select
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Sections</option>
            {sections
              .filter((s) => classFilter === 'all' || s.class_id === classFilter)
              .map((s) => (
                <option key={s.id} value={s.id}>{s.code}</option>
              ))}
          </Select>
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading students...</div>
        ) : pagedStudents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No matching students found"
              description="Try clearing search filters or add/import students into the roster."
              action={<Button size="sm" onClick={openAddModal}>Add Student</Button>}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">USN</th>
                    <th className="px-4 py-3">Full Name</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Section</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedStudents.map((stu) => (
                    <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-navy-800 dark:text-navy-200">
                        {stu.usn}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{stu.full_name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{stu.class_name}</td>
                      <td className="px-4 py-3">
                        <Badge variant="navy">{stu.section_name}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{stu.email || '—'}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            stu.registration_status === 'registered'
                              ? 'success'
                              : stu.registration_status === 'pending'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {stu.registration_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEditModal(stu)} title="Edit student">
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTarget(stu)}
                            title="Delete student"
                            className="text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              totalItems={filteredStudents.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Add/Edit Student Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Student Record' : 'Register New Student'}
        subtitle="USN must be unique across the university roster"
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {formError}
            </div>
          )}
          <div>
            <Label htmlFor="stu-name">Full Name *</Label>
            <Input
              id="stu-name"
              value={formState.full_name}
              onChange={(e) => setFormState({ ...formState, full_name: e.target.value })}
              placeholder="e.g. Aarav Kulkarni"
              required
            />
          </div>
          <div>
            <Label htmlFor="stu-usn">USN (University Seat Number) *</Label>
            <Input
              id="stu-usn"
              value={formState.usn}
              onChange={(e) => setFormState({ ...formState, usn: e.target.value.toUpperCase() })}
              placeholder="e.g. 3SG24CS001"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="stu-class">Class *</Label>
              <Select
                id="stu-class"
                value={formState.class_id}
                onChange={(e) => {
                  const cid = e.target.value;
                  const firstSec = sections.find((s) => s.class_id === cid)?.id || '';
                  setFormState({ ...formState, class_id: cid, section_id: firstSec });
                }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="stu-sec">Section *</Label>
              <Select
                id="stu-sec"
                value={formState.section_id}
                onChange={(e) => setFormState({ ...formState, section_id: e.target.value })}
              >
                {availableSectionsForForm.map((s) => (
                  <option key={s.id} value={s.id}>{s.code}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="stu-email">Email (Optional)</Label>
              <Input
                id="stu-email"
                type="email"
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                placeholder="student@sharnbasvauniversity.edu.in"
              />
            </div>
            <div>
              <Label htmlFor="stu-status">Registration Status</Label>
              <Select
                id="stu-status"
                value={formState.registration_status}
                onChange={(e) => setFormState({ ...formState, registration_status: e.target.value })}
              >
                <option value="registered">Registered</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Update Student' : 'Save Student'}</Button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Bulk Student CSV Import"
        subtitle="Validate duplicate USNs and class/section mapping before importing"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center gap-3 text-xs">
              <FileSpreadsheet className="h-6 w-6 text-navy-700 dark:text-navy-300" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Need the CSV format?</p>
                <p className="text-slate-500">Columns: full_name, usn, class_name, section_name, email, registration_status</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={downloadStudentCSVTemplate}>
              <Download className="h-4 w-4" />
              Download Template
            </Button>
          </div>

          <div>
            <Label htmlFor="csv-upload">Select Student CSV File</Label>
            <Input id="csv-upload" type="file" accept=".csv" onChange={handleCsvFile} />
          </div>

          {csvPreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">Total Rows</p>
                  <p className="text-xl font-bold">{csvPreview.totalRows}</p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">Valid Records</p>
                  <p className="text-xl font-bold text-emerald-800 dark:text-emerald-200">{csvPreview.validRecords.length}</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/40">
                  <p className="text-xs text-red-700 dark:text-red-300">Invalid / Duplicates</p>
                  <p className="text-xl font-bold text-red-800 dark:text-red-200">{csvPreview.invalidRecords.length}</p>
                </div>
              </div>

              {csvPreview.invalidRecords.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50/60 p-3 dark:border-red-900 dark:bg-red-950/30">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                    <AlertCircle className="h-4 w-4" />
                    Invalid Records (Will Not Be Imported)
                  </p>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                    {csvPreview.invalidRecords.map((rec) => (
                      <div key={rec.rowNumber} className="rounded bg-white px-2.5 py-1.5 text-red-800 dark:bg-slate-900 dark:text-red-300">
                        <strong>Row {rec.rowNumber}:</strong> {rec.full_name || '—'} ({rec.usn || 'No USN'}) — {rec.errors.join('; ')}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {csvPreview.validRecords.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Preview of Valid Records ({csvPreview.validRecords.length})
                  </p>
                  <div className="max-h-40 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b">
                          <th className="py-1">USN</th>
                          <th className="py-1">Name</th>
                          <th className="py-1">Section</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreview.validRecords.slice(0, 20).map((r) => (
                          <tr key={r.rowNumber} className="border-b border-emerald-100 dark:border-emerald-900/50">
                            <td className="py-1 font-mono">{r.usn}</td>
                            <td className="py-1">{r.full_name}</td>
                            <td className="py-1">{r.section_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setCsvOpen(false)}>Close</Button>
          <Button disabled={!csvPreview?.validRecords?.length} onClick={handleCommitCsv}>
            Import {csvPreview?.validRecords?.length || 0} Valid Student(s)
          </Button>
        </div>
      </Modal>

      {/* Remove Student (Soft-Archive) Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setRemoveReason('');
        }}
        title="Remove Student from Active Roster"
        subtitle="Preserves student record, quiz attempts, and historical results"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteTarget(null);
                setRemoveReason('');
              }}
            >
              Cancel
            </Button>
            <Button variant="warning" onClick={handleDelete}>Remove Student</Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Are you sure you want to remove <strong>{deleteTarget?.full_name}</strong> ({deleteTarget?.usn})
            from the active roster? They will be moved to <strong>Removed Students</strong> and can be
            restored anytime.
          </p>
          <div>
            <Label htmlFor="remove-reason">Removal Reason (Optional)</Label>
            <Input
              id="remove-reason"
              value={removeReason}
              onChange={(e) => setRemoveReason(e.target.value)}
              placeholder="e.g. Transferred section, dropped course, graduated..."
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
