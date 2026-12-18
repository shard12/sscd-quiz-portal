import { useEffect, useState } from 'react';
import { Megaphone, Trash2, Plus } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/utils';

export function AnnouncementsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [announcements, setAnnouncements] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    message: '',
    priority: 'normal',
    target_class_id: '',
    target_section_id: '',
  });

  useEffect(() => {
    Promise.all([api.getAnnouncements(), api.getClassesAndSections()]).then(([anns, cs]) => {
      setAnnouncements(anns);
      setClasses(cs.classes);
      setSections(cs.sections);
    });
  }, []);

  const handlePublish = async (e) => {
    e.preventDefault();
    const updated = await api.createAnnouncement(form, user);
    setAnnouncements(updated);
    setOpen(false);
    setForm({ title: '', message: '', priority: 'normal', target_class_id: '', target_section_id: '' });
    toast({ title: 'Announcement published', variant: 'success' });
  };

  const handleDelete = async (id) => {
    const updated = await api.deleteAnnouncement(id, user);
    setAnnouncements(updated);
    toast({ title: 'Announcement removed', variant: 'info' });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Quiz Announcements</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Broadcast schedules, access instructions, and result release notices to students
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Publish Announcement
        </Button>
      </div>

      <div className="grid gap-4">
        {announcements.map((ann) => (
          <Card key={ann.id}>
            <CardContent className="flex items-start justify-between gap-4 p-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Megaphone className="h-4 w-4 text-navy-700 dark:text-navy-300" />
                  <h3 className="font-semibold text-navy-900 dark:text-white">{ann.title}</h3>
                  <Badge variant={ann.priority === 'urgent' ? 'danger' : ann.priority === 'important' ? 'warning' : 'navy'}>
                    {ann.priority}
                  </Badge>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">{ann.message}</p>
                <p className="text-xs text-slate-400">Published {formatDateTime(ann.created_at)}</p>
              </div>
              <Button variant="ghost" size="icon" className="text-red-600" onClick={() => handleDelete(ann.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Publish Student Announcement">
        <form onSubmit={handlePublish} className="space-y-4">
          <div>
            <Label>Title *</Label>
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="e.g. SSCD Quiz 2 Schedule Update" />
          </div>
          <div>
            <Label>Message *</Label>
            <Textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required placeholder="Enter notice details..." />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <div>
              <Label>Target Class</Label>
              <Select value={form.target_class_id} onChange={(e) => setForm({ ...form, target_class_id: e.target.value })}>
                <option value="">All Classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div>
              <Label>Target Section</Label>
              <Select value={form.target_section_id} onChange={(e) => setForm({ ...form, target_section_id: e.target.value })}>
                <option value="">All Sections</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Publish Notice</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
