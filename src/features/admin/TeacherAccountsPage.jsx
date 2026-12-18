import { useEffect, useState } from 'react';
import { UserPlus, Trash2, Edit2, Shield } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function TeacherAccountsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [profiles, setProfiles] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ id: null, full_name: '', email: '', role: 'teacher', department: 'Computer Science & Engineering', employee_id: '', is_active: true });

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
    try {
      const updated = await api.upsertStaffProfile(form, user);
      setProfiles(updated);
      setModalOpen(false);
      toast({ title: 'Faculty account saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Error', description: err.message, variant: 'error' });
    }
  };

  const handleDelete = async (id) => {
    try {
      const updated = await api.deleteStaffProfile(id, user);
      setProfiles(updated);
      toast({ title: 'Account deleted', variant: 'info' });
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
            Manage faculty coordinators and role permissions
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setForm({ id: null, full_name: '', email: '', role: 'teacher', department: 'Computer Science & Engineering', employee_id: '', is_active: true });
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
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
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
                  <td className="px-4 py-3 font-medium">{p.full_name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{p.email}</td>
                  <td className="px-4 py-3 font-mono text-xs">{p.employee_id || '—'}</td>
                  <td className="px-4 py-3 text-xs">{p.department}</td>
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
                        onClick={() => {
                          setForm({ ...p });
                          setModalOpen(true);
                        }}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form.id ? 'Edit Staff Account' : 'Create Teacher Account'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label>Full Name *</Label>
            <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
          </div>
          <div>
            <Label>University Email *</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Role</Label>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="teacher">Teacher</option>
                <option value="admin">Administrator</option>
              </Select>
            </div>
            <div>
              <Label>Employee ID</Label>
              <Input value={form.employee_id || ''} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} placeholder="SU-CSE-120" />
            </div>
          </div>
          <div>
            <Label>Department</Label>
            <Input value={form.department || ''} onChange={(e) => setForm({ ...form, department: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={Boolean(form.is_active)}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            Account Active
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Save Account</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
