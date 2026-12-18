import { useEffect, useState } from 'react';
import { UserPlus, Trash2, Edit2, Shield, KeyRound } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

const EMPTY_FORM = {
  id: null,
  full_name: '',
  employee_id: '',
  role: 'teacher',
  department: 'Computer Science & Engineering',
  password: '',
  is_active: true,
};

export function TeacherAccountsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [profiles, setProfiles] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    api.getStaffProfiles().then(setProfiles);
  }, []);

  if (user?.role !== 'admin') {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-red-600">
          Administrator privileges are required to manage faculty accounts.
        </CardContent>
      </Card>
    );
  }

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.upsertStaffProfile(form, user);
      setProfiles(updated);
      setModalOpen(false);
      toast({
        title: form.id ? 'Staff account updated' : 'Teacher account created',
        description: `${form.full_name} (${form.employee_id.toUpperCase()})`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Account Error', description: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      const updated = await api.deleteStaffProfile(id, user);
      setProfiles(updated);
      toast({ title: 'Account deactivated', variant: 'info' });
    } catch (err) {
      toast({ title: 'Action blocked', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Teacher & Admin Accounts</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create and manage faculty accounts using Employee ID (no official college email required)
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setForm(EMPTY_FORM);
            setModalOpen(true);
          }}
        >
          <UserPlus className="h-4 w-4" />
          Add Teacher Account
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Full Name</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-medium text-navy-900 dark:text-white">{p.full_name}</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{p.employee_id || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{p.department}</td>
                  <td className="px-4 py-3">
                    <Badge variant={p.role === 'admin' ? 'warning' : 'navy'}>
                      <Shield className="h-3 w-3" />
                      {p.role}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={p.is_active ? 'success' : 'danger'}>
                      {p.is_active ? 'Active' : 'Suspended'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Edit account"
                        onClick={() => {
                          setForm({
                            id: p.id,
                            full_name: p.full_name || '',
                            employee_id: p.employee_id || '',
                            role: p.role || 'teacher',
                            department: p.department || 'Computer Science & Engineering',
                            password: '',
                            is_active: Boolean(p.is_active),
                          });
                          setModalOpen(true);
                        }}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Deactivate account"
                        className="text-red-600"
                        onClick={() => handleDelete(p.id)}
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
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={form.id ? 'Edit Staff Account' : 'Create Teacher Account'}
        subtitle="Employee ID is the unique login identifier — no email required"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label htmlFor="staff-fullname">Full Name *</Label>
            <Input
              id="staff-fullname"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g. Prof. Ananya Deshmukh"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="staff-empid">Employee ID *</Label>
              <Input
                id="staff-empid"
                value={form.employee_id}
                onChange={(e) => setForm({ ...form, employee_id: e.target.value.toUpperCase() })}
                placeholder="SU-CSE-120"
                className="font-mono"
                required
              />
            </div>
            <div>
              <Label htmlFor="staff-role">Role *</Label>
              <Select
                id="staff-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="teacher">Teacher</option>
                <option value="admin">Administrator</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="staff-dept">Department *</Label>
            <Input
              id="staff-dept"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              required
            />
          </div>

          {!form.id && (
            <div>
              <Label htmlFor="staff-init-pass">Initial Password (min 6 chars) *</Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="staff-init-pass"
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Provision initial password"
                  className="pl-9"
                  minLength={6}
                  required
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Share the Employee ID and initial password securely with the faculty member.
              </p>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={Boolean(form.is_active)}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            Account Active
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Account'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
