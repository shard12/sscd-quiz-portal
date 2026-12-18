import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  KeyRound,
  Download,
  Award,
  Clock,
  Megaphone,
  Trophy,
  Eye,
  PlayCircle,
  UserCheck,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime, formatDurationSeconds } from '@/lib/utils';
import { generateStudentResultPDF, generateStudentCertificatePDF } from '@/utils/pdfExport';

const RETEST_REASONS = [
  'Technical issue',
  'Internet disconnection',
  'Missed examination',
  'Submission issue',
  'Other',
];

export function StudentPortalPage() {
  const { studentSession, saveStudentSession, clearStudentSession } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');

  // Roster-based Student Entry (Full Name, USN, Class, Section — NO email required)
  const [form, setForm] = useState({
    fullName: studentSession?.student?.full_name || (api.isSandbox ? 'Aarav Kulkarni' : ''),
    usn: studentSession?.student?.usn || (api.isSandbox ? '3SG24CS001' : ''),
    classId: studentSession?.student?.class_id || (api.isSandbox ? 'cls_cse_5' : ''),
    sectionId: studentSession?.student?.section_id || (api.isSandbox ? 'sec_5a' : ''),
  });
  const [accessCode, setAccessCode] = useState(api.isSandbox ? 'SSCD-LIVE5' : '');
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);

  const [portalData, setPortalData] = useState(studentSession || null);
  const [reviewDetail, setReviewDetail] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);

  // Retest Request Modal
  const [retestModal, setRetestModal] = useState({
    open: false,
    quizId: '',
    quizTitle: '',
    reasonCategory: 'Technical issue',
    explanation: '',
    additionalDetails: '',
    submitting: false,
  });
  const [myRetestRequests, setMyRetestRequests] = useState([]);

  const loadClassesAndSections = async () => {
    setOptionsLoading(true);
    setOptionsError('');
    try {
      const cs = await api.getClassesAndSections({ includeInactive: false });
      setClasses(cs.classes || []);
      setSections(cs.sections || []);
      setForm((prev) => {
        const classValid = prev.classId && (cs.classes || []).some((c) => c.id === prev.classId);
        const nextClassId = classValid ? prev.classId : (cs.classes?.[0]?.id || '');
        const matchingSecs = (cs.sections || []).filter((s) => s.class_id === nextClassId);
        const secValid = prev.sectionId && matchingSecs.some((s) => s.id === prev.sectionId);
        return {
          ...prev,
          classId: nextClassId,
          sectionId: secValid ? prev.sectionId : (matchingSecs[0]?.id || ''),
        };
      });
    } catch (err) {
      setOptionsError(err.message || 'Unable to load classes and sections.');
    } finally {
      setOptionsLoading(false);
    }
  };

  useEffect(() => {
    loadClassesAndSections();
  }, []);

  useEffect(() => {
    if (portalData?.student?.id) {
      api.getStudentRetestOverview(portalData.student.id).then((ov) => {
        setMyRetestRequests(ov.requests || []);
      });
    }
  }, [portalData?.student?.id]);

  const refreshPortal = async (credentials) => {
    const data = await api.studentCreateSession(credentials);
    setPortalData(data);
    saveStudentSession(data);
    const ov = await api.getStudentRetestOverview(data.student.id);
    setMyRetestRequests(ov.requests || []);
    return data;
  };

  const handleVerifyStudent = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await refreshPortal(form);
      const pendingCode = sessionStorage.getItem('sscd_pending_quiz_code');
      if (pendingCode) {
        sessionStorage.removeItem('sscd_pending_quiz_code');
        navigate(`/quiz/${pendingCode}`);
        return;
      }
      toast({
        title: `Welcome, ${data.student.full_name}`,
        description: `${data.student.usn} • ${data.student.section_name}`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Roster Verification Failed', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const startQuizByCode = async (code) => {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) {
      toast({ title: 'Enter the Quiz Access Code', variant: 'warning' });
      return;
    }
    setJoining(true);
    try {
      const stu = portalData?.student || {
        full_name: form.fullName,
        usn: form.usn,
        class_id: form.classId,
        section_id: form.sectionId,
      };
      const examPayload = await api.studentJoinQuiz({
        fullName: stu.full_name,
        usn: stu.usn,
        classId: stu.class_id,
        sectionId: stu.section_id,
        accessCode: cleanCode,
      });
      sessionStorage.setItem('sscd_active_exam_payload', JSON.stringify(examPayload));
      navigate(`/student/exam/${examPayload.attempt.id}`);
    } catch (err) {
      toast({ title: 'Cannot Enter Quiz', description: err.message, variant: 'error' });
    } finally {
      setJoining(false);
    }
  };

  const handleEnterQuiz = async (e) => {
    e.preventDefault();
    await startQuizByCode(accessCode);
  };

  const handleSubmitRetestRequest = async (e) => {
    e.preventDefault();
    if (!portalData?.session_token) {
      toast({ title: 'Session Expired', description: 'Please re-enter with your Name and USN.', variant: 'error' });
      return;
    }
    setRetestModal((prev) => ({ ...prev, submitting: true }));
    try {
      const req = await api.studentSubmitRetestRequest({
        sessionToken: portalData.session_token,
        quizId: retestModal.quizId,
        reasonCategory: retestModal.reasonCategory,
        explanation: retestModal.explanation,
        additionalDetails: retestModal.additionalDetails,
      });
      setMyRetestRequests((prev) => [req, ...prev]);
      toast({
        title: 'Retest request submitted',
        description: 'Your faculty coordinator will review your request shortly.',
        variant: 'success',
      });
      setRetestModal({
        open: false,
        quizId: '',
        quizTitle: '',
        reasonCategory: 'Technical issue',
        explanation: '',
        additionalDetails: '',
        submitting: false,
      });
    } catch (err) {
      setRetestModal((prev) => ({ ...prev, submitting: false }));
      toast({ title: 'Request Failed', description: err.message, variant: 'error' });
    }
  };

  const handleDownloadResultPdf = async (attemptId) => {
    try {
      const detail = await api.getStudentResultDetail({
        attemptId,
        usn: portalData.student.usn,
        fullName: portalData.student.full_name,
      });
      await generateStudentResultPDF(detail);
      toast({ title: 'Result PDF downloaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Download Failed', description: err.message, variant: 'error' });
    }
  };

  const handleDownloadCertificatePdf = async (attemptId) => {
    try {
      const detail = await api.getStudentResultDetail({
        attemptId,
        usn: portalData.student.usn,
        fullName: portalData.student.full_name,
      });
      await generateStudentCertificatePDF(detail);
      toast({ title: 'Certificate PDF downloaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Certificate Failed', description: err.message, variant: 'error' });
    }
  };

  const handleViewReview = async (attemptId) => {
    try {
      const detail = await api.getStudentResultDetail({
        attemptId,
        usn: portalData.student.usn,
        fullName: portalData.student.full_name,
      });
      setReviewDetail(detail);
    } catch (err) {
      toast({ title: 'Unable to load review', description: err.message, variant: 'error' });
    }
  };

  const handleOpenLeaderboard = async (quizId) => {
    try {
      const lb = await api.getQuizLeaderboard(quizId);
      setLeaderboard(lb);
    } catch (err) {
      toast({ title: 'Leaderboard unavailable', description: err.message, variant: 'error' });
    }
  };

  const availableSections = sections.filter((s) => s.class_id === form.classId);

  // Roster-based Student Entry Gate (No email or password required)
  if (!portalData) {
    return (
      <div className="mx-auto max-w-xl py-4">
        <Card className="shadow-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserCheck className="h-5 w-5 text-navy-700 dark:text-navy-300" />
              Student Examination Portal Entry
            </CardTitle>
            <CardDescription>
              Enter your registered Full Name, USN, Class, and Section to access your assigned SSCD quizzes and results. No email account is required.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {optionsError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {optionsError}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={loadClassesAndSections}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
              </div>
            )}

            <form onSubmit={handleVerifyStudent} className="space-y-4">
              <div>
                <Label htmlFor="stu-fullname">Full Name (exact match as per roster) *</Label>
                <Input
                  id="stu-fullname"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Enter your full name"
                  required
                />
              </div>

              <div>
                <Label htmlFor="stu-usn">University Seat Number (USN) *</Label>
                <Input
                  id="stu-usn"
                  value={form.usn}
                  onChange={(e) => setForm({ ...form, usn: e.target.value.toUpperCase() })}
                  placeholder="e.g. 3SG24CS001"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="stu-cls">Class *</Label>
                  <Select
                    id="stu-cls"
                    value={form.classId}
                    disabled={optionsLoading || classes.length === 0}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const firstSec = sections.find((s) => s.class_id === cid)?.id || '';
                      setForm({ ...form, classId: cid, sectionId: firstSec });
                    }}
                    required
                  >
                    {optionsLoading ? (
                      <option value="">Loading classes...</option>
                    ) : classes.length === 0 ? (
                      <option value="">No active classes available</option>
                    ) : (
                      classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)
                    )}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="stu-sec">Section *</Label>
                  <Select
                    id="stu-sec"
                    value={form.sectionId}
                    disabled={optionsLoading || availableSections.length === 0}
                    onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
                    required
                  >
                    {optionsLoading ? (
                      <option value="">Loading sections...</option>
                    ) : availableSections.length === 0 ? (
                      <option value="">No active sections for this class</option>
                    ) : (
                      availableSections.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)
                    )}
                  </Select>
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading || optionsLoading}>
                {loading ? 'Verifying Roster...' : 'Access Student Dashboard'}
              </Button>
            </form>

            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                <strong>Note:</strong> Access is verified server-side against your active roster record and issues a temporary 4-hour session. Because email/password login is disabled for students, please do not share your USN and personal details during examinations.
              </p>
            </div>

            {api.isSandbox && (
              <div className="rounded-lg border border-navy-200 bg-navy-50/70 p-3 text-xs text-navy-900 dark:border-navy-800 dark:bg-navy-950/50 dark:text-navy-200">
                <p className="font-semibold">Sandbox Demo Student Pre-filled:</p>
                <p className="mt-1">
                  <code>Aarav Kulkarni</code> • USN: <code>3SG24CS001</code> • <code>CSE 5A</code> • Active Quiz Code: <code>SSCD-LIVE5</code>
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const { student, quizzes = [], attempts = [], announcements = [] } = portalData;
  const activeQuizzes = quizzes.filter((q) => q.status === 'active' || q.status === 'paused');
  const upcomingQuizzes = quizzes.filter((q) => q.status === 'scheduled');
  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');

  return (
    <div className="space-y-6">
      {/* Student Profile & Join by Access Code */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="navy">{student.section_name}</Badge>
                <Badge variant="success">Verified Roster Student</Badge>
              </div>
              <h2 className="text-xl font-bold text-navy-900 dark:text-white">{student.full_name}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                USN: <strong className="font-mono">{student.usn}</strong> • {student.class_name}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  refreshPortal({
                    usn: student.usn,
                    fullName: student.full_name,
                    classId: student.class_id,
                    sectionId: student.section_id,
                  })
                }
              >
                Refresh
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  clearStudentSession();
                  setPortalData(null);
                }}
              >
                Switch Student
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-navy-200 bg-navy-900 text-white lg:col-span-5">
          <CardContent className="p-6">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gold-100">
              <KeyRound className="h-4 w-4" />
              Enter Examination with Access Code
            </h3>
            <form onSubmit={handleEnterQuiz} className="mt-3 flex gap-2">
              <Input
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="e.g. SSCD-LIVE5"
                className="border-white/20 bg-white/10 font-mono text-white placeholder:text-navy-200"
              />
              <Button
                type="submit"
                disabled={joining}
                className="shrink-0 bg-gold-500 text-navy-950 hover:bg-gold-400 font-semibold"
              >
                {joining ? 'Entering...' : 'Start Quiz'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Announcements */}
      {announcements.length > 0 && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Megaphone className="h-4 w-4 text-navy-700 dark:text-navy-300" />
              Department Announcements
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {announcements.map((ann) => (
              <div key={ann.id} className="flex flex-wrap items-start justify-between gap-2 px-6 py-3 text-xs">
                <div>
                  <span className="font-semibold text-navy-900 dark:text-white">{ann.title}: </span>
                  <span className="text-slate-600 dark:text-slate-300">{ann.message}</span>
                </div>
                <Badge variant={ann.priority === 'urgent' ? 'danger' : 'info'}>{ann.priority}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Available & Upcoming Quizzes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlayCircle className="h-5 w-5 text-emerald-600" />
              Active Quizzes ({activeQuizzes.length})
            </CardTitle>
            <CardDescription>Click Start Quiz directly on your assigned examination</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeQuizzes.length === 0 ? (
              <p className="text-xs text-slate-500">No active quizzes right now.</p>
            ) : (
              activeQuizzes.map((q) => (
                <div key={q.id} className="rounded-lg border p-4 space-y-1.5 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <Badge variant={q.status === 'active' ? 'success' : 'warning'}>{q.status}</Badge>
                    <span className="text-xs font-medium text-slate-500">{q.duration_minutes} Mins • {q.total_marks} Marks</span>
                  </div>
                  <h4 className="font-semibold text-navy-900 dark:text-white">{q.title}</h4>
                  <p className="text-xs text-slate-500">{q.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-slate-400">Closes: {formatDateTime(q.end_time)}</p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRetestModal({
                            open: true,
                            quizId: q.id,
                            quizTitle: q.title,
                            reasonCategory: 'Technical issue',
                            explanation: '',
                            additionalDetails: '',
                            submitting: false,
                          })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Request Retest
                      </Button>
                      {q.status === 'active' && q.access_code && (
                        <Button
                          size="sm"
                          variant="success"
                          disabled={joining}
                          onClick={() => startQuizByCode(q.access_code)}
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          Start Quiz
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-sky-600" />
              Upcoming & Completed Quizzes
            </CardTitle>
            <CardDescription>Scheduled assessments, past quizzes, and retest requests</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[...upcomingQuizzes, ...completedQuizzes].length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming or completed quizzes found.</p>
            ) : (
              [...upcomingQuizzes, ...completedQuizzes].map((q) => (
                <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3.5 dark:border-slate-800">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge variant={q.status === 'scheduled' ? 'info' : 'navy'}>{q.status}</Badge>
                      <span className="text-xs font-semibold text-navy-900 dark:text-white">{q.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTime(q.start_time)} • {q.duration_minutes} Mins • {q.total_marks} Marks
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {q.status === 'completed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRetestModal({
                            open: true,
                            quizId: q.id,
                            quizTitle: q.title,
                            reasonCategory: 'Missed examination',
                            explanation: '',
                            additionalDetails: '',
                            submitting: false,
                          })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Request Retest
                      </Button>
                    )}
                    {q.leaderboard_visible && q.results_released && (
                      <Button size="sm" variant="outline" onClick={() => handleOpenLeaderboard(q.id)}>
                        <Trophy className="h-3.5 w-3.5 text-gold-500" />
                        Leaderboard
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Retest Request Status Card */}
      {myRetestRequests.length > 0 && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <RotateCcw className="h-4 w-4 text-navy-700 dark:text-navy-300" />
              My Retest Requests ({myRetestRequests.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {myRetestRequests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                <div>
                  <span className="font-semibold text-navy-900 dark:text-white">{r.reason_category}</span>
                  <span className="text-slate-500"> — {r.explanation}</span>
                  {r.decision_note && (
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      Faculty Note: {r.decision_note}
                    </p>
                  )}
                </div>
                <Badge
                  variant={
                    r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'
                  }
                  className="uppercase"
                >
                  {r.status}
                  {r.status === 'approved' && r.granted_attempts ? ` (+${r.granted_attempts})` : ''}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Previous Attempts & Released Results */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-5 w-5 text-navy-700 dark:text-navy-300" />
            My Quiz History & Released Score Cards
          </CardTitle>
          <CardDescription>Download official Sharnbasva University Score Card PDFs and Certificates once released</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {attempts.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">You have not attempted any quizzes yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Quiz</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attempts.map((att) => (
                  <tr key={att.attempt_id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900 dark:text-white">{att.quiz_title}</p>
                      <p className="text-xs text-slate-500">{att.subject} • Attempt #{att.attempt_number}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {att.submitted_at ? formatDateTime(att.submitted_at) : 'In Progress'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatDurationSeconds(att.time_taken_seconds)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {att.result ? (
                        <span className="font-bold text-navy-900 dark:text-white">
                          {att.result.marks_obtained} / {att.result.max_marks} ({att.result.percentage}%)
                        </span>
                      ) : (
                        <span className="text-slate-400">Results Pending</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {att.result?.rank ? `#${att.result.rank}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {att.result ? (
                        <Badge variant={att.result.passed ? 'success' : 'danger'}>
                          {att.result.passed ? 'PASS' : 'FAIL'}
                        </Badge>
                      ) : (
                        <Badge variant="warning">{att.status}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {att.result ? (
                        <div className="inline-flex gap-1.5">
                          {att.result.answer_key_visible && (
                            <Button size="sm" variant="outline" onClick={() => handleViewReview(att.attempt_id)}>
                              <Eye className="h-3.5 w-3.5" />
                              Review
                            </Button>
                          )}
                          <Button size="sm" onClick={() => handleDownloadResultPdf(att.attempt_id)}>
                            <Download className="h-3.5 w-3.5" />
                            Result PDF
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleDownloadCertificatePdf(att.attempt_id)}>
                            <Award className="h-3.5 w-3.5 text-gold-600" />
                            Certificate
                          </Button>
                        </div>
                      ) : att.status === 'in_progress' ? (
                        <Button size="sm" variant="secondary" onClick={() => startQuizByCode(accessCode)}>
                          Resume
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">Awaiting Release</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Request Retest Modal */}
      <Modal
        open={retestModal.open}
        onClose={() => !retestModal.submitting && setRetestModal({ ...retestModal, open: false })}
        title="Request Retest / Extra Attempt"
        subtitle={retestModal.quizTitle}
        footer={
          <>
            <Button variant="outline" onClick={() => setRetestModal({ ...retestModal, open: false })}>
              Cancel
            </Button>
            <Button disabled={retestModal.submitting} onClick={handleSubmitRetestRequest}>
              {retestModal.submitting ? 'Submitting...' : 'Submit Request'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmitRetestRequest} className="space-y-4">
          <div>
            <Label htmlFor="retest-reason">Reason *</Label>
            <Select
              id="retest-reason"
              value={retestModal.reasonCategory}
              onChange={(e) => setRetestModal({ ...retestModal, reasonCategory: e.target.value })}
            >
              {RETEST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="retest-explanation">Explanation of the Issue *</Label>
            <Textarea
              id="retest-explanation"
              value={retestModal.explanation}
              onChange={(e) => setRetestModal({ ...retestModal, explanation: e.target.value })}
              placeholder="Briefly describe what happened during the quiz..."
              required
            />
          </div>
          <div>
            <Label htmlFor="retest-extra">Additional Details (Optional)</Label>
            <Input
              id="retest-extra"
              value={retestModal.additionalDetails}
              onChange={(e) => setRetestModal({ ...retestModal, additionalDetails: e.target.value })}
              placeholder="Any device/time details..."
            />
          </div>
        </form>
      </Modal>

      {/* Answer Key Review Modal */}
      <Modal
        open={Boolean(reviewDetail)}
        onClose={() => setReviewDetail(null)}
        title={`Answer Key & Review: ${reviewDetail?.quiz?.title || ''}`}
        subtitle={`Ref: ${reviewDetail?.result?.reference_number || ''}`}
        maxWidth="max-w-3xl"
      >
        {reviewDetail && (
          <div className="space-y-3">
            {reviewDetail.reviewQuestions.map((q, idx) => (
              <div key={q.id} className="rounded-lg border p-3.5 text-xs space-y-1.5 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Q{idx + 1}</span>
                  <Badge variant={q.is_correct ? 'success' : 'danger'}>
                    {q.is_correct ? 'Correct' : 'Incorrect / Skipped'}
                  </Badge>
                </div>
                <p className="text-sm font-medium">{q.question_text}</p>
                <p><strong>Your Answer:</strong> {q.selected_labels.join(', ') || 'Unanswered'}</p>
                <p className="text-emerald-700 dark:text-emerald-400">
                  <strong>Correct Answer:</strong> {q.correct_labels.join(', ')}
                </p>
                {q.explanation && <p className="text-slate-500">Note: {q.explanation}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Leaderboard Modal */}
      <Modal
        open={Boolean(leaderboard)}
        onClose={() => setLeaderboard(null)}
        title={`Leaderboard: ${leaderboard?.quizTitle || ''}`}
        maxWidth="max-w-2xl"
      >
        {leaderboard?.visible ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b font-semibold uppercase text-slate-500">
              <tr>
                <th className="py-2">Rank</th>
                <th className="py-2">Student</th>
                <th className="py-2">USN</th>
                <th className="py-2">Section</th>
                <th className="py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {leaderboard.entries.slice(0, 20).map((e, idx) => (
                <tr key={idx}>
                  <td className="py-2 font-bold">#{e.rank}</td>
                  <td className="py-2 font-medium">{e.student_name}</td>
                  <td className="py-2 font-mono">{e.usn}</td>
                  <td className="py-2">{e.section_name}</td>
                  <td className="py-2 text-right font-semibold">
                    {e.marks_obtained}/{e.max_marks} ({e.percentage}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">Leaderboard is currently hidden by the instructor.</p>
        )}
      </Modal>
    </div>
  );
}
