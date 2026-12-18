import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileDown,
  FileSpreadsheet,
  Search,
  RefreshCw,
  CheckCircle2,
  Eye,
  EyeOff,
  Trophy,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { computeQuizAnalytics, selectBestResultsPerStudent } from '@/utils/evaluation';
import { exportResultsCSV, exportResultsExcel } from '@/utils/csvAndExcel';
import { generateConsolidatedReportPDF, generateStudentResultPDF } from '@/utils/pdfExport';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';

const PAGE_SIZE = 15;

export function ResultsDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const [quizzes, setQuizzes] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [selectedQuizId, setSelectedQuizId] = useState(searchParams.get('quizId') || '');
  const [bundle, setBundle] = useState(null);

  // Filters & Sorting
  const [viewMode, setViewMode] = useState('submitted'); // 'submitted' | 'absent'
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [passFilter, setPassFilter] = useState('all');
  const [archiveFilter, setArchiveFilter] = useState('active'); // 'active' | 'archived' | 'all'
  const [minMarks, setMinMarks] = useState('');
  const [maxMarks, setMaxMarks] = useState('');
  const [sortBy, setSortBy] = useState('rank_asc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    Promise.all([api.getQuizzes(), api.getClassesAndSections()]).then(([qList, cs]) => {
      setQuizzes(qList);
      setClasses(cs.classes);
      setSections(cs.sections);
      if (!selectedQuizId && qList.length > 0) {
        const comp = qList.find((q) => q.status === 'completed') || qList[0];
        setSelectedQuizId(comp.id);
      }
    });
  }, []);

  const loadBundle = useCallback(async () => {
    if (!selectedQuizId) return;
    const data = await api.getQuizResultsAndAnalytics(selectedQuizId);
    setBundle(data);
  }, [selectedQuizId]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  const filteredResults = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    const minM = minMarks !== '' ? Number(minMarks) : -Infinity;
    const maxM = maxMarks !== '' ? Number(maxMarks) : Infinity;

    const bestScoped = selectBestResultsPerStudent(
      bundle.results.filter((r) => {
        if (archiveFilter === 'active' && r.is_archived) return false;
        if (archiveFilter === 'archived' && !r.is_archived) return false;
        if (sectionFilter !== 'all' && r.section_id !== sectionFilter) return false;
        if (classFilter !== 'all') {
          const sec = sections.find((s) => s.id === r.section_id);
          if (sec && sec.class_id !== classFilter) return false;
        }
        return true;
      })
    );

    const list = bestScoped.filter((r) => {
      if (passFilter === 'pass' && !r.passed) return false;
      if (passFilter === 'fail' && r.passed) return false;
      if (Number(r.marks_obtained) < minM || Number(r.marks_obtained) > maxM) return false;
      if (q) {
        return r.student_name.toLowerCase().includes(q) || r.usn.toLowerCase().includes(q);
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'marks_desc':
          return b.marks_obtained - a.marks_obtained;
        case 'marks_asc':
          return a.marks_obtained - b.marks_obtained;
        case 'pct_desc':
          return b.percentage - a.percentage;
        case 'name_asc':
          return a.student_name.localeCompare(b.student_name);
        case 'rank_asc':
        default:
          return (a.rank || 9999) - (b.rank || 9999);
      }
    });
  }, [bundle, search, classFilter, sectionFilter, passFilter, archiveFilter, minMarks, maxMarks, sortBy, sections]);

  const filteredAbsent = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.absentStudents.filter((s) => {
      if (sectionFilter !== 'all' && s.section_id !== sectionFilter) return false;
      if (classFilter !== 'all' && s.class_id !== classFilter) return false;
      if (q) return s.full_name.toLowerCase().includes(q) || s.usn.toLowerCase().includes(q);
      return true;
    });
  }, [bundle, search, classFilter, sectionFilter]);

  const analytics = useMemo(() => {
    if (!bundle) return null;
    const scopedAssigned = bundle.assignedStudents.filter((s) => {
      if (archiveFilter === 'active' && s.archived_at) return false;
      if (archiveFilter === 'archived' && !s.archived_at) return false;
      if (sectionFilter !== 'all' && s.section_id !== sectionFilter) return false;
      if (classFilter !== 'all' && s.class_id !== classFilter) return false;
      return true;
    });
    return computeQuizAnalytics({
      results: filteredResults,
      assignedStudents: scopedAssigned,
      questions: bundle.questions,
      attempts: bundle.attempts,
      answers: bundle.answers,
    });
  }, [bundle, filteredResults, archiveFilter, classFilter, sectionFilter]);

  const handleReleaseUpdate = async ({ releaseResults, releaseAnswerKey, leaderboardVisible }) => {
    if (!bundle?.quiz) return;
    await api.reevaluateAndReleaseQuizResults(
      bundle.quiz.id,
      { releaseResults, releaseAnswerKey, leaderboardVisible },
      user
    );
    await loadBundle();
    toast({
      title: 'Evaluation & Release Settings Updated',
      description: releaseResults ? 'Results are now visible to students.' : 'Results are currently hidden.',
      variant: 'success',
    });
  };

  const handleExportConsolidatedPdf = async () => {
    if (!bundle || !analytics) return;
    const secObj = sections.find((s) => s.id === sectionFilter);
    const filterLabel = secObj ? `Section: ${secObj.code}` : 'All Assigned Sections';
    await generateConsolidatedReportPDF({
      quiz: bundle.quiz,
      results: filteredResults,
      absentStudents: filteredAbsent,
      analytics,
      filterLabel,
    });
    toast({ title: 'Consolidated Result PDF exported', variant: 'success' });
  };

  const handleExportSingleStudentPdf = async (row) => {
    const detail = await api.getStudentResultDetail({
      attemptId: row.attempt_id,
      usn: row.usn,
      fullName: row.student_name,
    }).catch(() => ({
      student: {
        full_name: row.student_name,
        usn: row.usn,
        class_name: row.class_name,
        section_name: row.section_name,
      },
      quiz: bundle.quiz,
      attempt: bundle.attempts.find((a) => a.id === row.attempt_id) || {},
      result: row,
      reviewQuestions: [],
    }));
    await generateStudentResultPDF(detail);
  };

  const activeList = viewMode === 'submitted' ? filteredResults : filteredAbsent;
  const totalPages = Math.max(1, Math.ceil(activeList.length / PAGE_SIZE));
  const pagedList = activeList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      {/* Header & Quiz Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Results & Academic Analytics</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Score distributions, question accuracy, re-evaluation, and official PDF/CSV/Excel exports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedQuizId}
            onChange={(e) => {
              setSelectedQuizId(e.target.value);
              setSearchParams({ quizId: e.target.value });
              setPage(1);
            }}
            className="w-72"
          >
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>{q.title}</option>
            ))}
          </Select>
          <Button size="sm" variant="outline" onClick={() => exportResultsCSV(filteredResults)}>
            <FileDown className="h-4 w-4" />
            CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              analytics &&
              exportResultsExcel({
                quiz: bundle.quiz,
                results: filteredResults,
                absentStudents: filteredAbsent,
                analytics,
              })
            }
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </Button>
          <Button size="sm" onClick={handleExportConsolidatedPdf}>
            <FileDown className="h-4 w-4" />
            Consolidated PDF
          </Button>
        </div>
      </div>

      {/* Teacher Release & Re-evaluation Control Bar */}
      {bundle?.quiz && (
        <Card className="border-navy-200 bg-navy-50/50 dark:border-navy-800 dark:bg-navy-950/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={bundle.quiz.results_released ? 'success' : 'warning'}>
                {bundle.quiz.results_released ? 'Results Released' : 'Results Hidden'}
              </Badge>
              <Badge variant={bundle.quiz.answer_key_visible ? 'info' : 'default'}>
                {bundle.quiz.answer_key_visible ? 'Answer Key Visible' : 'Answer Key Hidden'}
              </Badge>
              <Badge variant={bundle.quiz.leaderboard_visible ? 'navy' : 'default'}>
                {bundle.quiz.leaderboard_visible ? 'Leaderboard Enabled' : 'Leaderboard Hidden'}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  handleReleaseUpdate({
                    releaseResults: bundle.quiz.results_released,
                    releaseAnswerKey: !bundle.quiz.answer_key_visible,
                    leaderboardVisible: bundle.quiz.leaderboard_visible,
                  })
                }
              >
                {bundle.quiz.answer_key_visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {bundle.quiz.answer_key_visible ? 'Hide Answer Key' : 'Show Answer Key'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  handleReleaseUpdate({
                    releaseResults: bundle.quiz.results_released,
                    releaseAnswerKey: bundle.quiz.answer_key_visible,
                    leaderboardVisible: !bundle.quiz.leaderboard_visible,
                  })
                }
              >
                <Trophy className="h-3.5 w-3.5" />
                {bundle.quiz.leaderboard_visible ? 'Hide Leaderboard' : 'Show Leaderboard'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  handleReleaseUpdate({
                    releaseResults: bundle.quiz.results_released,
                    releaseAnswerKey: bundle.quiz.answer_key_visible,
                    leaderboardVisible: bundle.quiz.leaderboard_visible,
                  })
                }
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-evaluate All
              </Button>
              <Button
                size="sm"
                variant={bundle.quiz.results_released ? 'warning' : 'success'}
                onClick={() =>
                  handleReleaseUpdate({
                    releaseResults: !bundle.quiz.results_released,
                    releaseAnswerKey: bundle.quiz.answer_key_visible,
                    leaderboardVisible: bundle.quiz.leaderboard_visible,
                  })
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {bundle.quiz.results_released ? 'Unrelease Results' : 'Release Results to Students'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Summary Cards */}
      {analytics && (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-8">
          {[
            ['Registered', analytics.totalRegistered],
            ['Attempted', analytics.attemptedCount],
            ['Absent', analytics.absentCount],
            ['Highest Marks', analytics.highestMarks],
            ['Lowest Marks', analytics.lowestMarks],
            ['Average Marks', analytics.averageMarks],
            ['Median Marks', analytics.medianMarks],
            ['Pass %', `${analytics.passPercentage}%`],
          ].map(([label, val]) => (
            <Card key={label}>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-medium text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-navy-900 dark:text-white">{val}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Charts */}
      {analytics && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Section-wise Average Marks & Pass %</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.sectionStats}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="section" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="avgMarks" name="Avg Marks" fill="#1d3669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="passPct" name="Pass %" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Score Distribution (Percentage Buckets)</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.scoreDistribution}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="range" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Students" fill="#c99316" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Question-wise Accuracy & Most Difficult Questions */}
      {analytics && analytics.questionStats.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Question-wise Accuracy & Difficulty Breakdown
            </CardTitle>
            <CardDescription>Sorted from lowest accuracy (most difficult) to highest</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {analytics.hardestQuestions.map((qs) => (
              <div key={qs.questionId} className="rounded-lg border p-3 text-xs space-y-1.5 dark:border-slate-800">
                <div className="flex items-center justify-between font-semibold">
                  <span>Question {qs.number}</span>
                  <Badge variant={qs.accuracy < 50 ? 'danger' : 'success'}>
                    {qs.accuracy}% Accuracy ({qs.correct}/{qs.totalSubmissions})
                  </Badge>
                </div>
                <p className="line-clamp-2 text-slate-600 dark:text-slate-300">{qs.questionText}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Filter Controls & Submitted / Absent Switcher */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={viewMode === 'submitted' ? 'primary' : 'outline'}
                onClick={() => { setViewMode('submitted'); setPage(1); }}
              >
                Submitted Results ({filteredResults.length})
              </Button>
              <Button
                size="sm"
                variant={viewMode === 'absent' ? 'warning' : 'outline'}
                onClick={() => { setViewMode('absent'); setPage(1); }}
              >
                Absent Students ({filteredAbsent.length})
              </Button>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Roster Scope:</span>
              <Select
                value={archiveFilter}
                onChange={(e) => { setArchiveFilter(e.target.value); setPage(1); }}
                className="h-8 w-44 text-xs"
              >
                <option value="active">Active Students Only</option>
                <option value="all">Include Archived (Historical)</option>
                <option value="archived">Archived Students Only</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="Search name or USN..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <Select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPage(1); }}>
              <option value="all">All Classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }}>
              <option value="all">All Sections</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
            </Select>
            <Select value={passFilter} onChange={(e) => { setPassFilter(e.target.value); setPage(1); }}>
              <option value="all">Pass & Fail</option>
              <option value="pass">Pass Only</option>
              <option value="fail">Fail Only</option>
            </Select>
            <div className="flex gap-1.5">
              <Input
                type="number"
                placeholder="Min"
                value={minMarks}
                onChange={(e) => { setMinMarks(e.target.value); setPage(1); }}
              />
              <Input
                type="number"
                placeholder="Max"
                value={maxMarks}
                onChange={(e) => { setMaxMarks(e.target.value); setPage(1); }}
              />
            </div>
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="rank_asc">Sort: Rank</option>
              <option value="marks_desc">Sort: Marks (High–Low)</option>
              <option value="marks_asc">Sort: Marks (Low–High)</option>
              <option value="pct_desc">Sort: Percentage</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Results / Absent Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {viewMode === 'submitted' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">USN</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3">Marks</th>
                  <th className="px-4 py-3">%</th>
                  <th className="px-4 py-3">C / W / S</th>
                  <th className="px-4 py-3">Submission</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Score Card</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedList.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-bold text-navy-900 dark:text-white">#{r.rank}</td>
                    <td className="px-4 py-3 font-medium">{r.student_name}</td>
                    <td className="px-4 py-3 font-mono">{r.usn}</td>
                    <td className="px-4 py-3"><Badge variant="navy">{r.section_name}</Badge></td>
                    <td className="px-4 py-3 font-semibold">{r.marks_obtained} / {r.max_marks}</td>
                    <td className="px-4 py-3">{r.percentage}%</td>
                    <td className="px-4 py-3 font-mono">
                      <span className="text-emerald-600">{r.correct_count}</span> /{' '}
                      <span className="text-red-600">{r.incorrect_count}</span> /{' '}
                      <span className="text-slate-500">{r.unanswered_count}</span>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-500">{r.attempt_status}</td>
                    <td className="px-4 py-3">
                      <Badge variant={r.passed ? 'success' : 'danger'}>{r.passed ? 'PASS' : 'FAIL'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => handleExportSingleStudentPdf(r)}>
                        <FileDown className="h-3.5 w-3.5" />
                        PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">USN</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedList.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">{s.full_name}</td>
                    <td className="px-4 py-3 font-mono">{s.usn}</td>
                    <td className="px-4 py-3">{s.class_name}</td>
                    <td className="px-4 py-3"><Badge variant="navy">{s.section_name}</Badge></td>
                    <td className="px-4 py-3"><Badge variant="danger">ABSENT</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={activeList.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </Card>
    </div>
  );
}
