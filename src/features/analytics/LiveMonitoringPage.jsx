import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Pause, Play, Search, Activity } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime } from '@/lib/utils';

const statusBadge = {
  not_started: 'default',
  in_progress: 'info',
  submitted: 'success',
  auto_submitted: 'navy',
  absent: 'danger',
};

export function LiveMonitoringPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState(searchParams.get('quizId') || '');
  const [monitorData, setMonitorData] = useState(null);
  const [sections, setSections] = useState([]);

  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    Promise.all([api.getQuizzes(), api.getClassesAndSections()]).then(([qList, cs]) => {
      setQuizzes(qList);
      setSections(cs.sections);
      if (!selectedQuizId && qList.length > 0) {
        const activeFirst = qList.find((q) => q.status === 'active') || qList[0];
        setSelectedQuizId(activeFirst.id);
      }
    });
  }, []);

  const fetchMonitoring = useCallback(async () => {
    if (!selectedQuizId) return;
    const data = await api.getQuizMonitoring(selectedQuizId);
    setMonitorData(data);
  }, [selectedQuizId]);

  useEffect(() => {
    fetchMonitoring();
  }, [fetchMonitoring]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(fetchMonitoring, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchMonitoring]);

  const handleTogglePause = async () => {
    if (!monitorData?.quiz) return;
    const next = monitorData.quiz.status === 'paused' ? 'active' : 'paused';
    await api.updateQuizStatus(monitorData.quiz.id, next, user);
    await fetchMonitoring();
    toast({
      title: next === 'paused' ? 'Examination paused for all participants' : 'Examination resumed for all participants',
      variant: next === 'paused' ? 'warning' : 'success',
    });
  };

  const rows = monitorData?.rows || [];
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (sectionFilter !== 'all' && r.student.section_id !== sectionFilter) return false;
      if (statusFilter !== 'all' && r.participation_status !== statusFilter) return false;
      if (q) {
        return (
          r.student.full_name.toLowerCase().includes(q) ||
          r.student.usn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, search, sectionFilter, statusFilter]);

  const counts = useMemo(() => {
    const c = { not_started: 0, in_progress: 0, submitted: 0, auto_submitted: 0, absent: 0 };
    rows.forEach((r) => {
      c[r.participation_status] = (c[r.participation_status] || 0) + 1;
    });
    const participated = c.in_progress + c.submitted + c.auto_submitted;
    const pct = rows.length ? Math.round((participated / rows.length) * 100) : 0;
    return { ...c, participated, pct };
  }, [rows]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Live Examination Monitoring</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track real-time student participation, section-wise progress, and pause/resume controls
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedQuizId}
            onChange={(e) => {
              setSelectedQuizId(e.target.value);
              setSearchParams({ quizId: e.target.value });
            }}
            className="w-72"
          >
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                [{q.status.toUpperCase()}] {q.title}
              </option>
            ))}
          </Select>
          {monitorData?.quiz && (monitorData.quiz.status === 'active' || monitorData.quiz.status === 'paused') && (
            <Button
              size="sm"
              variant={monitorData.quiz.status === 'paused' ? 'success' : 'warning'}
              onClick={handleTogglePause}
            >
              {monitorData.quiz.status === 'paused' ? (
                <>
                  <Play className="h-4 w-4" /> Resume Exam
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4" /> Pause Exam
                </>
              )}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={fetchMonitoring}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Participation Summary */}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Participation Rate</p>
            <p className="text-2xl font-bold text-navy-900 dark:text-white">{counts.pct}%</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-emerald-600" style={{ width: `${counts.pct}%` }} />
            </div>
          </CardContent>
        </Card>
        {[
          ['In Progress', counts.in_progress, 'text-sky-600'],
          ['Submitted', counts.submitted, 'text-emerald-600'],
          ['Auto-Submitted', counts.auto_submitted, 'text-navy-700'],
          ['Not Started', counts.not_started, 'text-slate-600'],
          ['Absent', counts.absent, 'text-red-600'],
        ].map(([label, val, cls]) => (
          <Card key={label}>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">{label}</p>
              <p className={`text-2xl font-bold ${cls}`}>{val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search student name or USN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="all">All Sections</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
          </Select>
          <div className="flex items-center justify-between gap-2">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="in_progress">In Progress</option>
              <option value="submitted">Submitted</option>
              <option value="auto_submitted">Auto-Submitted</option>
              <option value="not_started">Not Started</option>
              <option value="absent">Absent</option>
            </Select>
            <label className="flex shrink-0 items-center gap-1 text-xs">
              <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
              Auto
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Monitoring Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">USN</th>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Start Time</th>
                <th className="px-4 py-3">Last Activity</th>
                <th className="px-4 py-3">Submission Time</th>
                <th className="px-4 py-3 text-right">Tab Switches</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRows.map(({ student, attempt, participation_status }) => (
                <tr key={student.id}>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{student.full_name}</td>
                  <td className="px-4 py-3 font-mono font-semibold">{student.usn}</td>
                  <td className="px-4 py-3"><Badge variant="navy">{student.section_name}</Badge></td>
                  <td className="px-4 py-3">
                    <Badge variant={statusBadge[participation_status] || 'default'}>
                      <Activity className="h-3 w-3" />
                      {participation_status.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(attempt?.started_at)}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(attempt?.last_activity_at)}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(attempt?.submitted_at)}</td>
                  <td className="px-4 py-3 text-right font-mono">
                    {attempt ? (
                      <Badge variant={attempt.tab_switch_count >= 3 ? 'danger' : 'default'}>
                        {attempt.tab_switch_count}
                      </Badge>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
