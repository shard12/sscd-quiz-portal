import { useEffect, useMemo, useState } from 'react';
import { ArchiveRestore, Search, UserX } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/Pagination';
import { formatDateTime } from '@/lib/utils';

export function RemovedStudentsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [archived, setArchived] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [restoreTarget, setRestoreTarget] = useState(null);
  const [targetSectionId, setTargetSectionId] = useState('');
  const [restoring, setRestoring] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [list, cs] = await Promise.all([
        api.getStudents({ onlyArchived: true }),
        api.getClassesAndSections({ includeInactive: true }),
      ]);
      setArchived(list);
      setSections(cs.sections);
    } catch (err) {
      toast({ title: 'Failed to load archived students', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return archived;
    return archived.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.usn.toLowerCase().includes(q) ||
        (s.archived_reason || '').toLowerCase().includes(q)
    );
  }, [archived, search]);

  const openRestore = (stu) => {
    const originalExists = sections.some((sec) => sec.id === stu.section_id);
    setRestoreTarget(stu);
    setTargetSectionId(originalExists ? stu.section_id : sections[0]?.id || '');
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || !targetSectionId) return;
    setRestoring(true);
    try {
      const updated = await api.restoreStudent(restoreTarget.id, targetSectionId, user);
      setArchived(updated);
      const sec = sections.find((s) => s.id === targetSectionId);
      toast({
        title: 'Student restored to active roster',
        description: `${restoreTarget.full_name} (${restoreTarget.usn}) → ${sec?.code || 'section'}`,
        variant: 'success',
      });
      setRestoreTarget(null);
    } catch (err) {
      toast({ title: 'Restore failed', description: err.message, variant: 'error' });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Removed Students</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Archived students are excluded from active rosters, dashboards, and default reports, while all historical attempts and marks remain preserved.
          </p>
        </div>
        <Badge variant="warning">{archived.length} Archived</Badge>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search by name, USN, or removal reason..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading removed students...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={UserX}
              title="No removed students"
              description="Students removed from the active roster will appear here with their full academic history intact."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">USN</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Original Class</th>
                  <th className="px-4 py-3">Original Section</th>
                  <th className="px-4 py-3">Removed On</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((stu) => (
                  <tr key={stu.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-navy-800 dark:text-navy-200">
                      {stu.usn}
                    </td>
                    <td className="px-4 py-3 font-medium">{stu.full_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{stu.class_name}</td>
                    <td className="px-4 py-3"><Badge>{stu.section_name}</Badge></td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(stu.archived_at)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {stu.archived_reason || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => openRestore(stu)}>
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        Restore
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(restoreTarget)}
        onClose={() => !restoring && setRestoreTarget(null)}
        title="Restore Student to Active Roster"
        subtitle={`${restoreTarget?.full_name || ''} (${restoreTarget?.usn || ''})`}
        footer={
          <>
            <Button variant="outline" disabled={restoring} onClick={() => setRestoreTarget(null)}>
              Cancel
            </Button>
            <Button variant="success" disabled={restoring || !targetSectionId} onClick={handleConfirmRestore}>
              {restoring ? 'Restoring...' : 'Confirm Restore'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Select the section to restore this student into. Their previous quiz attempts and results will remain preserved.
          </p>
          <div>
            <Label htmlFor="restore-target-sec">Destination Section *</Label>
            <Select
              id="restore-target-sec"
              value={targetSectionId}
              onChange={(e) => setTargetSectionId(e.target.value)}
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.code}</option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
