import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Copy,
  Edit2,
  Trash2,
  Play,
  Pause,
  Eye,
  Activity,
  BarChart3,
  CheckCircle2,
  Files,
  Link2,
  Share2,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/utils';

const statusBadgeVariant = {
  draft: 'default',
  scheduled: 'info',
  active: 'success',
  paused: 'warning',
  completed: 'navy',
  archived: 'default',
};

export function QuizzesListPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [quizzes, setQuizzes] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [previewData, setPreviewData] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadQuizzes = async () => {
    const list = await api.getQuizzes();
    setQuizzes(list);
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  const handleStatusChange = async (quizId, nextStatus) => {
    try {
      await api.updateQuizStatus(quizId, nextStatus, user);
      await loadQuizzes();
      toast({ title: `Quiz status updated to ${nextStatus}`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Validation Failed', description: err.message, variant: 'error' });
    }
  };

  const handleDuplicate = async (quizId) => {
    const copy = await api.duplicateQuiz(quizId, user);
    await loadQuizzes();
    toast({ title: 'Quiz duplicated', description: `Created draft "${copy.title}"`, variant: 'success' });
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await api.deleteQuiz(deleteTarget.id, user);
    setDeleteTarget(null);
    await loadQuizzes();
    toast({ title: 'Quiz deleted', variant: 'info' });
  };

  const handlePreview = async (quizId) => {
    const full = await api.getQuizFull(quizId);
    setPreviewData(full);
  };

  const copyCode = (code) => {
    navigator.clipboard?.writeText(code);
    toast({ title: 'Access code copied', description: code, variant: 'info' });
  };

  const getQuizUrl = (code) => `${window.location.origin}/quiz/${code}`;

  const copyQuizLink = (code) => {
    const url = getQuizUrl(code);
    navigator.clipboard?.writeText(url);
    toast({ title: 'Quiz link copied!', description: url, variant: 'success' });
  };

  const shareQuiz = async (quiz) => {
    const url = getQuizUrl(quiz.access_code);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${quiz.subject} — ${quiz.title}`,
          text: `Open this link to attempt ${quiz.title} (Sharnbasva University SSCD Quiz Portal).`,
          url,
        });
        return;
      } catch {
        // user cancelled share dialog or unsupported
      }
    }
    copyQuizLink(quiz.access_code);
  };

  const filtered = quizzes.filter((q) => statusFilter === 'all' || q.status === statusFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Quiz Management</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create, import from PDF/OCR, publish, pause, duplicate, and monitor SSCD quizzes
          </p>
        </div>
        <Link to="/admin/quizzes/new">
          <Button size="sm">
            <Plus className="h-4 w-4" />
            Create New Quiz
          </Button>
        </Link>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {['all', 'active', 'scheduled', 'paused', 'draft', 'completed', 'archived'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
              statusFilter === st
                ? 'bg-navy-800 text-white dark:bg-navy-500'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="grid gap-4">
        {filtered.map((q) => (
          <Card key={q.id}>
            <CardContent className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={statusBadgeVariant[q.status] || 'default'} className="uppercase">
                      {q.status}
                    </Badge>
                    <Badge variant="navy">{q.subject}</Badge>
                    <button
                      type="button"
                      onClick={() => copyCode(q.access_code)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-navy-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-navy-200"
                      title="Copy Access Code"
                    >
                      Code: {q.access_code}
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                  <h3 className="text-lg font-bold text-navy-900 dark:text-white">{q.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {q.question_count} Questions • {q.total_marks} Marks • {q.duration_minutes} Mins •{' '}
                    Window: {formatDateTime(q.start_time)} – {formatDateTime(q.end_time)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Attempts: <strong>{q.attempt_count}</strong> ({q.submitted_count} submitted) •{' '}
                    Results: <strong>{q.results_released ? 'Released' : 'Hidden'}</strong>
                  </p>
                  {q.status !== 'draft' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <code className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-navy-800 dark:bg-slate-800 dark:text-navy-200">
                        {getQuizUrl(q.access_code)}
                      </code>
                      <Button variant="outline" size="sm" onClick={() => copyQuizLink(q.access_code)}>
                        <Link2 className="h-3.5 w-3.5" />
                        Copy Quiz Link
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => shareQuiz(q)}>
                        <Share2 className="h-3.5 w-3.5" />
                        Share Quiz
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => handlePreview(q.id)}>
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => navigate(`/admin/quizzes/${q.id}/edit`)}>
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </Button>

                  {q.status === 'draft' || q.status === 'scheduled' ? (
                    <Button size="sm" variant="success" onClick={() => handleStatusChange(q.id, 'active')}>
                      <Play className="h-3.5 w-3.5" />
                      Publish Now
                    </Button>
                  ) : null}

                  {q.status === 'active' && (
                    <Button size="sm" variant="warning" onClick={() => handleStatusChange(q.id, 'paused')}>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </Button>
                  )}

                  {q.status === 'paused' && (
                    <Button size="sm" variant="success" onClick={() => handleStatusChange(q.id, 'active')}>
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </Button>
                  )}

                  {(q.status === 'active' || q.status === 'paused') && (
                    <Button size="sm" variant="outline" onClick={() => handleStatusChange(q.id, 'completed')}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      End Quiz
                    </Button>
                  )}

                  <Link to={`/admin/monitoring?quizId=${q.id}`}>
                    <Button variant="outline" size="sm">
                      <Activity className="h-3.5 w-3.5" />
                      Monitor
                    </Button>
                  </Link>

                  <Link to={`/admin/results?quizId=${q.id}`}>
                    <Button variant="outline" size="sm">
                      <BarChart3 className="h-3.5 w-3.5" />
                      Results
                    </Button>
                  </Link>

                  <Button variant="ghost" size="icon" onClick={() => handleDuplicate(q.id)} title="Duplicate quiz">
                    <Files className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-red-600"
                    onClick={() => setDeleteTarget(q)}
                    title="Delete quiz"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Preview Quiz Modal */}
      <Modal
        open={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        title={`Quiz Preview: ${previewData?.quiz?.title || ''}`}
        subtitle={`${previewData?.questions?.length || 0} questions • ${previewData?.quiz?.total_marks || 0} total marks`}
        maxWidth="max-w-3xl"
      >
        {previewData && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <p className="font-semibold">Instructions:</p>
              <p className="mt-1 whitespace-pre-line text-slate-600 dark:text-slate-300">
                {previewData.quiz.instructions}
              </p>
            </div>
            {previewData.questions.map((q, idx) => (
              <div key={q.id} className="rounded-lg border p-4 space-y-2 dark:border-slate-800">
                <div className="flex justify-between text-xs font-semibold text-navy-700 dark:text-navy-300">
                  <span>Question {idx + 1} ({q.question_type})</span>
                  <span>{q.marks} Mark(s)</span>
                </div>
                <p className="text-sm font-medium">{q.question_text}</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt) => (
                    <div
                      key={opt.id}
                      className={`rounded border px-3 py-1.5 text-xs ${
                        opt.is_correct
                          ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {opt.option_label}) {opt.option_text}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Quiz"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete}>Delete Quiz</Button>
          </>
        }
      >
        <p className="text-sm">
          Are you sure you want to delete <strong>{deleteTarget?.title}</strong> and all associated attempts and results?
        </p>
      </Modal>
    </div>
  );
}
