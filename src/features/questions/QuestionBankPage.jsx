import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Edit2, BookMarked, CheckCircle2 } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

export function QuestionBankPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(null);

  useEffect(() => {
    api.getQuestionBank().then(setItems);
  }, []);

  const modules = useMemo(() => [...new Set(items.map((i) => i.module).filter(Boolean))], [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (moduleFilter !== 'all' && item.module !== moduleFilter) return false;
      if (difficultyFilter !== 'all' && item.difficulty !== difficultyFilter) return false;
      if (q) {
        return (
          item.question_text.toLowerCase().includes(q) ||
          (item.topic || '').toLowerCase().includes(q) ||
          (item.subject || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, moduleFilter, difficultyFilter]);

  const openNew = () => {
    setForm({
      id: null,
      subject: 'SSCD',
      module: 'Module 1',
      topic: '',
      difficulty: 'medium',
      question_type: 'single_mcq',
      question_text: '',
      explanation: '',
      marks: 2,
      negative_marks: 0,
      options: [
        { option_label: 'A', option_text: '', is_correct: true },
        { option_label: 'B', option_text: '', is_correct: false },
        { option_label: 'C', option_text: '', is_correct: false },
        { option_label: 'D', option_text: '', is_correct: false },
      ],
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.options.some((o) => o.is_correct)) {
      toast({ title: 'Select at least one correct option', variant: 'warning' });
      return;
    }
    const updated = await api.saveBankQuestion(form, user);
    setItems(updated);
    setModalOpen(false);
    toast({ title: 'Saved to Question Bank', variant: 'success' });
  };

  const handleDelete = async (id) => {
    const updated = await api.deleteBankQuestion(id, user);
    setItems(updated);
    toast({ title: 'Question removed from bank', variant: 'info' });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Reusable Question Bank</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Organize SSCD questions by module, topic, and difficulty for reuse across quizzes
          </p>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add Bank Question
        </Button>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search question or topic..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
            <option value="all">All Modules</option>
            {modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <Select value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)}>
            <option value="all">All Difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {filtered.map((q) => (
          <Card key={q.id}>
            <CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="navy"><BookMarked className="h-3 w-3" /> {q.subject} • {q.module}</Badge>
                  {q.topic && <Badge>{q.topic}</Badge>}
                  <Badge variant={q.difficulty === 'hard' ? 'danger' : q.difficulty === 'easy' ? 'success' : 'warning'}>
                    {q.difficulty}
                  </Badge>
                  <Badge>{q.marks} Marks</Badge>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => { setForm({ ...q }); setModalOpen(true); }}>
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="text-red-600" onClick={() => handleDelete(q.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">{q.question_text}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                      opt.is_correct
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="font-bold">{opt.option_label}.</span>
                    <span className="flex-1">{opt.option_text}</span>
                    {opt.is_correct && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form?.id ? 'Edit Bank Question' : 'Add Question to Bank'} maxWidth="max-w-2xl">
        {form && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <Label>Subject</Label>
                <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </div>
              <div>
                <Label>Module</Label>
                <Input value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })} />
              </div>
              <div>
                <Label>Topic</Label>
                <Input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
              </div>
              <div>
                <Label>Difficulty</Label>
                <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </Select>
              </div>
            </div>
            <div>
              <Label>Question Text *</Label>
              <Textarea value={form.question_text} onChange={(e) => setForm({ ...form, question_text: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label>Options (check correct answer)</Label>
              {form.options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={opt.is_correct}
                    onChange={(e) => {
                      const next = form.options.map((o, i) =>
                        i === idx ? { ...o, is_correct: e.target.checked } : o
                      );
                      setForm({ ...form, options: next });
                    }}
                  />
                  <span className="w-6 text-xs font-bold">{opt.option_label}.</span>
                  <Input
                    value={opt.option_text}
                    onChange={(e) => {
                      const next = form.options.map((o, i) =>
                        i === idx ? { ...o, option_text: e.target.value } : o
                      );
                      setForm({ ...form, options: next });
                    }}
                    required
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Marks</Label>
                <Input type="number" min="0.5" step="0.5" value={form.marks} onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })} />
              </div>
              <div>
                <Label>Explanation (optional)</Label>
                <Input value={form.explanation || ''} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit">Save Question</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
