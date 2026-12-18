import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Clock,
  ChevronLeft,
  ChevronRight,
  Flag,
  Eraser,
  Send,
  Wifi,
  WifiOff,
  CheckCircle2,
  AlertTriangle,
  PauseCircle,
} from 'lucide-react';
import { api } from '@/services/api';
import { useToast } from '@/contexts/ToastContext';
import { UniversityBrand } from '@/components/UniversityBrand';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { formatDurationSeconds } from '@/lib/utils';

export function ExamEnginePage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [payload, setPayload] = useState(() => {
    try {
      const raw = sessionStorage.getItem('sscd_active_exam_payload');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.attempt?.id === attemptId ? parsed : null;
    } catch {
      return null;
    }
  });

  // Map<questionId, { selected: string[], marked: boolean, visited: boolean, seq: number }>
  const [answerMap, setAnswerMap] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // Network & Save Confirmation State
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'queued'
  const [tabWarnings, setTabWarnings] = useState(0);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedSummary, setSubmittedSummary] = useState(null);

  const submittingRef = useRef(false);
  const localQueueKey = `sscd_exam_unsynced_${attemptId}`;

  // Order questions according to server-assigned question_order
  const orderedQuestions = useMemo(() => {
    if (!payload?.questions) return [];
    const order = payload.attempt?.question_order || [];
    if (!order.length) return payload.questions;
    const byId = new Map(payload.questions.map((q) => [q.id, q]));
    const sorted = order.map((id) => byId.get(id)).filter(Boolean);
    return sorted.length === payload.questions.length ? sorted : payload.questions;
  }, [payload]);

  // Initialize answerMap from server saved_answers + any unsynced local queue
  useEffect(() => {
    if (!payload) return;
    const init = {};
    for (const q of orderedQuestions) {
      init[q.id] = { selected: [], marked: false, visited: false, seq: 0 };
    }
    for (const sa of payload.saved_answers || []) {
      init[sa.question_id] = {
        selected: sa.selected_option_ids || [],
        marked: Boolean(sa.is_marked_for_review),
        visited: Boolean(sa.is_visited),
        seq: sa.client_seq || 1,
      };
    }
    try {
      const pendingRaw = localStorage.getItem(localQueueKey);
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        Object.entries(pending).forEach(([qId, item]) => {
          if (!init[qId] || item.seq >= (init[qId].seq || 0)) {
            init[qId] = item;
          }
        });
      }
    } catch {
      // ignore
    }
    if (orderedQuestions[0] && init[orderedQuestions[0].id]) {
      init[orderedQuestions[0].id].visited = true;
    }
    setAnswerMap(init);
    setTabWarnings(payload.attempt?.tab_switch_count || 0);
  }, [payload, orderedQuestions, localQueueKey]);

  const syncPendingQueue = useCallback(async () => {
    if (!payload) return;
    try {
      const raw = localStorage.getItem(localQueueKey);
      if (!raw) return;
      const pending = JSON.parse(raw);
      const entries = Object.entries(pending);
      if (!entries.length) return;

      setSaveState('saving');
      const remaining = { ...pending };
      for (const [qId, item] of entries) {
        const res = await api.studentSaveAnswer({
          attemptId: payload.attempt.id,
          sessionToken: payload.attempt.session_token,
          questionId: qId,
          selectedOptionIds: item.selected,
          isMarkedForReview: item.marked,
          clientSeq: item.seq,
        });
        if (res?.ok) {
          delete remaining[qId];
        }
      }
      if (Object.keys(remaining).length === 0) {
        localStorage.removeItem(localQueueKey);
        setSaveState('saved');
      } else {
        localStorage.setItem(localQueueKey, JSON.stringify(remaining));
        setSaveState('queued');
      }
    } catch {
      setSaveState('queued');
    }
  }, [payload, localQueueKey]);

  // Listen to online/offline events
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncPendingQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
      setSaveState('queued');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncPendingQueue]);

  // Idempotent submission handler
  const handleFinalizeSubmit = useCallback(
    async (isAuto = false) => {
      if (!payload || submittingRef.current || submittedSummary) return;
      submittingRef.current = true;
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      try {
        await syncPendingQueue();
        let res = null;
        let lastErr = null;
        // Retry with short jittered backoff if 500 students submit simultaneously
        for (let attemptIdx = 0; attemptIdx < 3; attemptIdx += 1) {
          try {
            res = await api.studentSubmitAttempt({
              attemptId: payload.attempt.id,
              sessionToken: payload.attempt.session_token,
              isAuto,
            });
            break;
          } catch (e) {
            lastErr = e;
            await new Promise((r) => setTimeout(r, 400 * (attemptIdx + 1) + Math.random() * 500));
          }
        }
        if (!res) throw lastErr || new Error('Submission failed after retries.');
        localStorage.removeItem(localQueueKey);
        sessionStorage.removeItem('sscd_active_exam_payload');
        setSubmittedSummary(res);
        toast({
          title: isAuto ? 'Time Expired — Auto-Submitted' : 'Examination Submitted',
          description: 'Your responses have been securely recorded.',
          variant: 'success',
        });
      } catch (err) {
        toast({ title: 'Submission Error', description: err.message, variant: 'error' });
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [payload, submittedSummary, syncPendingQueue, localQueueKey, toast]
  );

  // Server-controlled countdown timer + periodic pause/expiry state sync
  useEffect(() => {
    if (!payload || submittedSummary) return undefined;

    const updateTimer = () => {
      if (isPaused) return;
      const diffSec = Math.max(0, Math.floor((new Date(payload.attempt.expires_at).getTime() - Date.now()) / 1000));
      setRemainingSeconds(diffSec);
      if (diffSec <= 0 && !submittingRef.current) {
        // Stagger auto-submission by 0-2.5s so 500 simultaneous students don't spike at the exact same ms
        const jitterMs = Math.floor(Math.random() * 2500);
        setTimeout(() => handleFinalizeSubmit(true), jitterMs);
      }
    };

    updateTimer();
    const secInterval = setInterval(updateTimer, 1000);

    // Poll pause/expiry state every ~30s (+/- 5s jitter) to minimize DB load across 500 concurrent users
    const pollDelayMs = 25000 + Math.floor(Math.random() * 10000);
    const syncInterval = setInterval(async () => {
      try {
        const st = await api.studentCheckExamState({
          attemptId: payload.attempt.id,
          sessionToken: payload.attempt.session_token,
        });
        if (st?.ok) {
          setIsPaused(st.quiz_status === 'paused');
          if (st.expires_at && st.expires_at !== payload.attempt.expires_at) {
            setPayload((prev) => ({
              ...prev,
              attempt: { ...prev.attempt, expires_at: st.expires_at },
            }));
          }
          if (st.attempt_status === 'submitted' || st.attempt_status === 'auto_submitted') {
            setSubmittedSummary({ ok: true, status: st.attempt_status });
          }
        }
      } catch {
        // ignore transient network check failures
      }
    }, pollDelayMs);

    return () => {
      clearInterval(secInterval);
      clearInterval(syncInterval);
    };
  }, [payload, isPaused, submittedSummary, handleFinalizeSubmit]);

  // Tab-switch logging & beforeunload protection
  useEffect(() => {
    if (!payload || submittedSummary) return undefined;

    const onVisibility = async () => {
      if (document.hidden) {
        const res = await api.studentRecordTabSwitch({
          attemptId: payload.attempt.id,
          sessionToken: payload.attempt.session_token,
        });
        if (res?.ok) {
          setTabWarnings(res.tab_switch_count);
          toast({
            title: 'Tab Switch Recorded',
            description: `Switching tabs is logged (${res.tab_switch_count} event(s)).`,
            variant: 'warning',
          });
        }
      }
    };

    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [payload, submittedSummary, toast]);

  if (!payload) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center space-y-4">
        <Card>
          <CardContent className="p-8 space-y-4">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h2 className="text-lg font-bold">Examination Session Not Loaded</h2>
            <p className="text-xs text-slate-500">
              Please re-enter via the Student Portal using your USN and Quiz Access Code to resume your attempt.
            </p>
            <Button onClick={() => navigate('/student')}>Return to Student Portal</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submittedSummary) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <Card className="shadow-lg">
          <div className="bg-navy-900 p-6 text-white">
            <UniversityBrand dark />
          </div>
          <CardContent className="space-y-4 p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="text-2xl font-bold text-navy-900 dark:text-white">
              Examination Submitted Successfully
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <strong>{payload.student.full_name}</strong> ({payload.student.usn}) — {payload.quiz.title}
            </p>
            <div className="rounded-lg bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {submittedSummary.results_released
                ? 'Results are released! You can view your score card and download your PDF from the Student Portal.'
                : 'Your responses are safely stored. Your score card PDF will be available in the Student Portal once the teacher releases results.'}
            </div>
            <Button onClick={() => navigate('/student')}>Return to Student Portal</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentQ = orderedQuestions[currentIndex];
  const currentAns = answerMap[currentQ?.id] || { selected: [], marked: false, visited: true, seq: 0 };

  const persistAnswer = async (qId, nextEntry) => {
    setAnswerMap((prev) => ({ ...prev, [qId]: nextEntry }));

    // Save locally first so no data is lost on offline/refresh
    try {
      const existingRaw = localStorage.getItem(localQueueKey);
      const queue = existingRaw ? JSON.parse(existingRaw) : {};
      queue[qId] = nextEntry;
      localStorage.setItem(localQueueKey, JSON.stringify(queue));
    } catch {
      // ignore
    }

    if (!navigator.onLine) {
      setSaveState('queued');
      return;
    }

    setSaveState('saving');
    try {
      const res = await api.studentSaveAnswer({
        attemptId: payload.attempt.id,
        sessionToken: payload.attempt.session_token,
        questionId: qId,
        selectedOptionIds: nextEntry.selected,
        isMarkedForReview: nextEntry.marked,
        clientSeq: nextEntry.seq,
      });

      if (res?.ok) {
        try {
          const existingRaw = localStorage.getItem(localQueueKey);
          if (existingRaw) {
            const queue = JSON.parse(existingRaw);
            delete queue[qId];
            if (Object.keys(queue).length === 0) localStorage.removeItem(localQueueKey);
            else localStorage.setItem(localQueueKey, JSON.stringify(queue));
          }
        } catch {
          // ignore
        }
        setSaveState('saved');
      } else if (res?.paused) {
        setIsPaused(true);
        setSaveState('queued');
      } else if (res?.expired) {
        handleFinalizeSubmit(true);
      } else {
        setSaveState('queued');
      }
    } catch {
      setSaveState('queued');
    }
  };

  const handleSelectOption = (optionId) => {
    if (!currentQ || isPaused) return;
    let nextSelected;
    if (currentQ.question_type === 'multiple_mcq') {
      nextSelected = currentAns.selected.includes(optionId)
        ? currentAns.selected.filter((id) => id !== optionId)
        : [...currentAns.selected, optionId];
    } else {
      nextSelected = [optionId];
    }
    persistAnswer(currentQ.id, {
      ...currentAns,
      selected: nextSelected,
      visited: true,
      seq: (currentAns.seq || 0) + 1,
    });
  };

  const handleToggleMarkReview = () => {
    if (!currentQ || isPaused) return;
    persistAnswer(currentQ.id, {
      ...currentAns,
      marked: !currentAns.marked,
      visited: true,
      seq: (currentAns.seq || 0) + 1,
    });
  };

  const handleClearAnswer = () => {
    if (!currentQ || isPaused) return;
    persistAnswer(currentQ.id, {
      ...currentAns,
      selected: [],
      visited: true,
      seq: (currentAns.seq || 0) + 1,
    });
  };

  const goToQuestion = (targetIdx) => {
    if (targetIdx < 0 || targetIdx >= orderedQuestions.length) return;
    const targetQ = orderedQuestions[targetIdx];
    setAnswerMap((prev) => ({
      ...prev,
      [targetQ.id]: {
        ...(prev[targetQ.id] || { selected: [], marked: false, seq: 0 }),
        visited: true,
      },
    }));
    setCurrentIndex(targetIdx);
  };

  // Palette summary counts
  const counts = orderedQuestions.reduce(
    (acc, q) => {
      const a = answerMap[q.id];
      const hasAns = Boolean(a?.selected?.length);
      if (hasAns) acc.answered += 1;
      else acc.unanswered += 1;
      if (a?.marked) acc.marked += 1;
      return acc;
    },
    { answered: 0, unanswered: 0, marked: 0 }
  );

  const getPaletteStyle = (qId, isCurrent) => {
    const a = answerMap[qId];
    const hasAns = Boolean(a?.selected?.length);
    const marked = Boolean(a?.marked);
    const visited = Boolean(a?.visited);

    let base = 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'; // Not visited
    if (hasAns && marked) {
      base = 'bg-purple-600 text-white border-purple-700 ring-2 ring-emerald-400'; // Answered & marked
    } else if (marked) {
      base = 'bg-purple-600 text-white border-purple-700'; // Marked for review
    } else if (hasAns) {
      base = 'bg-emerald-600 text-white border-emerald-700'; // Answered
    } else if (visited) {
      base = 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-950 dark:text-amber-200'; // Visited unanswered
    }
    return `${base} ${isCurrent ? 'ring-2 ring-navy-700 ring-offset-2 dark:ring-white' : ''}`;
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950">
      {/* Top Examination Header */}
      <header className="sticky top-0 z-30 border-b border-navy-800 bg-navy-900 text-white shadow">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-4">
            <UniversityBrand compact dark />
            <div className="hidden border-l border-white/20 pl-4 md:block">
              <p className="text-xs font-bold text-gold-100">{payload.quiz.subject} • {payload.quiz.title}</p>
              <p className="text-[11px] text-navy-200">
                Candidate: <strong>{payload.student.full_name}</strong> ({payload.student.usn})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Save Status Indicator (only shows Saved after server confirmation) */}
            <Badge
              variant={
                !isOnline || saveState === 'queued'
                  ? 'warning'
                  : saveState === 'saved'
                    ? 'success'
                    : 'info'
              }
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'saved'
                  ? 'Saved to server'
                  : saveState === 'queued'
                    ? 'Queued offline'
                    : 'Synced'}
            </Badge>

            {/* Server-Controlled Countdown Timer */}
            <div
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-bold ${
                remainingSeconds <= 120
                  ? 'bg-red-600 text-white'
                  : 'bg-white/15 text-white'
              }`}
            >
              <Clock className="h-4 w-4" />
              {formatDurationSeconds(remainingSeconds)}
            </div>

            <Button size="sm" variant="success" onClick={() => setConfirmSubmitOpen(true)}>
              <Send className="h-3.5 w-3.5" />
              Submit Quiz
            </Button>
          </div>
        </div>
      </header>

      {/* Paused Overlay */}
      {isPaused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <Card className="max-w-md text-center">
            <CardContent className="p-8 space-y-3">
              <PauseCircle className="mx-auto h-12 w-12 text-amber-500" />
              <h3 className="text-xl font-bold">Examination Paused by Instructor</h3>
              <p className="text-xs text-slate-500">
                Your timer and saved answers are preserved. Please wait until the instructor resumes the examination.
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Question & Palette Grid */}
      <main className="mx-auto grid max-w-7xl gap-6 p-4 lg:grid-cols-12 lg:p-6">
        {/* Question Area */}
        <div className="space-y-4 lg:col-span-8">
          {tabWarnings > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Tab-switch events recorded: <strong>{tabWarnings}</strong>. Please remain on the examination screen.
            </div>
          )}

          {currentQ && (
            <Card>
              <CardContent className="space-y-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Badge variant="navy">
                      Question {currentIndex + 1} of {orderedQuestions.length}
                    </Badge>
                    <Badge>
                      {currentQ.question_type === 'multiple_mcq'
                        ? 'Multiple Choice (Select all that apply)'
                        : currentQ.question_type === 'true_false'
                          ? 'True / False'
                          : 'Single Choice'}
                    </Badge>
                  </div>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    +{currentQ.marks} Marks
                    {payload.quiz.negative_marking_enabled && currentQ.negative_marks > 0
                      ? ` / -${currentQ.negative_marks} Negative`
                      : ''}
                  </span>
                </div>

                <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900 dark:text-white">
                  {currentQ.question_text}
                </p>

                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const selected = currentAns.selected.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectOption(opt.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors ${
                          selected
                            ? 'border-navy-700 bg-navy-50 text-navy-950 ring-1 ring-navy-700 dark:border-navy-400 dark:bg-navy-900/60 dark:text-white'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                            selected
                              ? 'border-navy-800 bg-navy-800 text-white'
                              : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {opt.option_label}
                        </span>
                        <span className="flex-1">{opt.option_text}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 dark:border-slate-800">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentIndex === 0}
                      onClick={() => goToQuestion(currentIndex - 1)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <Button
                      variant={currentAns.marked ? 'warning' : 'outline'}
                      size="sm"
                      onClick={handleToggleMarkReview}
                    >
                      <Flag className="h-3.5 w-3.5" />
                      {currentAns.marked ? 'Marked for Review' : 'Mark for Review'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={handleClearAnswer}>
                      <Eraser className="h-3.5 w-3.5" />
                      Clear Answer
                    </Button>
                  </div>

                  {currentIndex < orderedQuestions.length - 1 ? (
                    <Button size="sm" onClick={() => goToQuestion(currentIndex + 1)}>
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button size="sm" variant="success" onClick={() => setConfirmSubmitOpen(true)}>
                      <Send className="h-3.5 w-3.5" />
                      Finish & Submit
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Question Navigation Palette */}
        <aside className="lg:col-span-4">
          <Card className="sticky top-20">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-navy-900 dark:text-white">Question Palette</h3>
                <span className="text-xs text-slate-500">
                  {counts.answered}/{orderedQuestions.length} Answered
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {orderedQuestions.map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goToQuestion(idx)}
                    className={`relative h-10 rounded-lg border text-xs font-bold transition-transform hover:scale-105 ${getPaletteStyle(
                      q.id,
                      idx === currentIndex
                    )}`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>

              {/* 5-state Legend */}
              <div className="grid grid-cols-2 gap-2 border-t pt-3 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-slate-200 border border-slate-400" /> Not Visited
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-amber-100 border border-amber-400" /> Visited Unanswered
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-emerald-600" /> Answered
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-purple-600" /> Marked for Review
                </div>
                <div className="col-span-2 flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-purple-600 ring-2 ring-emerald-400" /> Answered & Marked for Review
                </div>
              </div>
            </CardContent>
          </Card>
        </aside>
      </main>

      {/* Submit Confirmation Modal */}
      <Modal
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        title="Confirm Final Submission"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmSubmitOpen(false)}>Return to Exam</Button>
            <Button variant="success" disabled={submitting} onClick={() => handleFinalizeSubmit(false)}>
              {submitting ? 'Submitting...' : 'Confirm & Submit'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p>Are you sure you want to submit your examination? Once submitted, answers cannot be modified.</p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
              <p className="font-bold text-base">{counts.answered}</p>
              Answered
            </div>
            <div className="rounded-lg bg-amber-50 p-2.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <p className="font-bold text-base">{counts.unanswered}</p>
              Unanswered
            </div>
            <div className="rounded-lg bg-purple-50 p-2.5 text-purple-800 dark:bg-purple-950/50 dark:text-purple-200">
              <p className="font-bold text-base">{counts.marked}</p>
              Marked
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
