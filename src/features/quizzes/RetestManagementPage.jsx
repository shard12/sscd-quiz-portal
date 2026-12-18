import { useEffect, useState } from 'react';
import { RotateCcw, Plus, CheckCircle2, XCircle, Ban } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/Pagination';
import { formatDateTime } from '@/lib/utils';

export function RetestManagementPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState('requests'); // 'requests' | 'grants'
  const [data, setData] = useState({ students: [], quizzes: [], requests: [], grants: [] });
  const [loading, setLoading] = useState(true);

  // Direct Grant Modal
  const [grantModal, setGrantModal] = useState({
    open: false,
    quizId: '',
    studentId: '',
    extraAttempts: 1,
    extendedDeadline: '',
    reason: '',
    saving: false,
  });

  // Review Request Modal
  const [reviewModal, setReviewModal] = useState({
    open: false,
    request: null,
    decision: 'approved',
    extraAttempts: 1,
    newDeadline: '',
    decisionNote: '',
    saving: false,
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.getRetestManagementData();
      setData(res);
    } catch (err) {
      toast({ title: 'Failed to load retest data', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleGrantSubmit = async (e) => {
    e.preventDefault();
    setGrantModal((p) => ({ ...p, saving: true }));
    try {
      await api.staffGrantRetest(
        {
          quizId: grantModal.quizId,
          studentId: grantModal.studentId,
          extraAttempts: Number(grantModal.extraAttempts) || 1,
          extendedDeadline: grantModal.extendedDeadline || null,
          reason: grantModal.reason,
        },
        user
      );
      toast({ title: 'Extra attempt(s) granted', variant: 'success' });
      setGrantModal({ open: false, quizId: '', studentId: '', extraAttempts: 1, extendedDeadline: '', reason: '', saving: false });
      await loadData();
    } catch (err) {
      setGrantModal((p) => ({ ...p, saving: false }));
      toast({ title: 'Grant Failed', description: err.message, variant: 'error' });
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setReviewModal((p) => ({ ...p, saving: true }));
    try {
      await api.staffReviewRetestRequest(
        {
          requestId: reviewModal.request.id,
          decision: reviewModal.decision,
          extraAttempts: Number(reviewModal.extraAttempts) || 1,
          newDeadline: reviewModal.newDeadline || null,
          decisionNote: reviewModal.decisionNote,
        },
        user
      );
      toast({
        title: reviewModal.decision === 'approved' ? 'Retest request approved' : 'Retest request rejected',
        variant: reviewModal.decision === 'approved' ? 'success' : 'info',
      });
      setReviewModal({ open: false, request: null, decision: 'approved', extraAttempts: 1, newDeadline: '', decisionNote: '', saving: false });
      await loadData();
    } catch (err) {
      setReviewModal((p) => ({ ...p, saving: false }));
      toast({ title: 'Review Failed', description: err.message, variant: 'error' });
    }
  };

  const handleRevoke = async (grantId) => {
    try {
      await api.staffRevokeRetestGrant(grantId, user);
      toast({ title: 'Retest grant revoked', variant: 'info' });
      await loadData();
    } catch (err) {
      toast({ title: 'Revoke Failed', description: err.message, variant: 'error' });
    }
  };

  const pendingCount = data.requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Retest & Extra Attempt Management</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Approve or reject student retest requests, grant extra attempts, and extend individual quiz deadlines. Previous attempts are always preserved.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() =>
            setGrantModal({
              open: true,
              quizId: data.quizzes[0]?.id || '',
              studentId: data.students[0]?.id || '',
              extraAttempts: 1,
              extendedDeadline: '',
              reason: '',
              saving: false,
            })
          }
        >
          <Plus className="h-4 w-4" />
          Grant Extra Attempt
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={tab === 'requests' ? 'primary' : 'outline'}
          onClick={() => setTab('requests')}
        >
          Retest Requests ({data.requests.length})
          {pendingCount > 0 && <Badge variant="warning">{pendingCount} Pending</Badge>}
        </Button>
        <Button
          size="sm"
          variant={tab === 'grants' ? 'primary' : 'outline'}
          onClick={() => setTab('grants')}
        >
          Extra Attempt Grants ({data.grants.length})
        </Button>
      </div>

      {loading ? (
        <Card><CardContent className="p-6 text-sm text-slate-500">Loading retest records...</CardContent></Card>
      ) : tab === 'requests' ? (
        <Card className="overflow-hidden">
          {data.requests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={RotateCcw}
                title="No retest requests"
                description="When students submit a retest request from their dashboard, it will appear here for approval."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Quiz</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.requests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white">{r.student?.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{r.student?.usn} • {r.student?.section_name}</p>
                      </td>
                      <td className="px-4 py-3 font-medium">{r.quiz?.title}</td>
                      <td className="px-4 py-3 max-w-xs">
                        <Badge variant="navy">{r.reason_category}</Badge>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{r.explanation}</p>
                        {r.additional_details && (
                          <p className="text-[11px] text-slate-400">{r.additional_details}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTime(r.created_at)}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}
                          className="uppercase"
                        >
                          {r.status}
                        </Badge>
                        {r.reviewed_by_name && (
                          <p className="mt-0.5 text-[10px] text-slate-400">by {r.reviewed_by_name}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.status === 'pending' ? (
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="success"
                              onClick={() =>
                                setReviewModal({
                                  open: true,
                                  request: r,
                                  decision: 'approved',
                                  extraAttempts: 1,
                                  newDeadline: '',
                                  decisionNote: '',
                                  saving: false,
                                })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600"
                              onClick={() =>
                                setReviewModal({
                                  open: true,
                                  request: r,
                                  decision: 'rejected',
                                  extraAttempts: 0,
                                  newDeadline: '',
                                  decisionNote: '',
                                  saving: false,
                                })
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{r.decision_note || 'Reviewed'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {data.grants.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={RotateCcw}
                title="No extra attempt grants yet"
                description="Use Grant Extra Attempt to reopen a quiz or allow additional attempts for individual students."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Quiz</th>
                    <th className="px-4 py-3">Extra Attempts</th>
                    <th className="px-4 py-3">Extended Deadline</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Granted By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.grants.map((g) => (
                    <tr key={g.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white">{g.student?.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{g.student?.usn} • {g.student?.section_name}</p>
                      </td>
                      <td className="px-4 py-3 font-medium">{g.quiz?.title}</td>
                      <td className="px-4 py-3 font-bold">+{g.extra_attempts}</td>
                      <td className="px-4 py-3 text-slate-500">{g.extended_deadline ? formatDateTime(g.extended_deadline) : 'Default'}</td>
                      <td className="px-4 py-3 max-w-xs text-slate-600 dark:text-slate-300">{g.reason}</td>
                      <td className="px-4 py-3 text-slate-500">
                        <p>{g.granted_by_name}</p>
                        <p className="text-[10px]">{formatDateTime(g.created_at)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={g.status === 'active' ? 'success' : 'default'} className="uppercase">
                          {g.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {g.status === 'active' && (
                          <Button size="sm" variant="ghost" className="text-red-600" onClick={() => handleRevoke(g.id)}>
                            <Ban className="h-3.5 w-3.5" />
                            Revoke
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Grant Extra Attempt Modal */}
      <Modal
        open={grantModal.open}
        onClose={() => !grantModal.saving && setGrantModal({ ...grantModal, open: false })}
        title="Grant Extra Attempt / Retest"
        subtitle="Reopen a quiz or extend a deadline for an individual student"
      >
        <form onSubmit={handleGrantSubmit} className="space-y-4">
          <div>
            <Label htmlFor="grant-quiz">Quiz *</Label>
            <Select
              id="grant-quiz"
              value={grantModal.quizId}
              onChange={(e) => setGrantModal({ ...grantModal, quizId: e.target.value })}
              required
            >
              {data.quizzes.map((q) => (
                <option key={q.id} value={q.id}>{q.title} ({q.status})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="grant-student">Student *</Label>
            <Select
              id="grant-student"
              value={grantModal.studentId}
              onChange={(e) => setGrantModal({ ...grantModal, studentId: e.target.value })}
              required
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>{s.usn} — {s.full_name} ({s.section_name})</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="grant-attempts">Extra Attempts *</Label>
              <Input
                id="grant-attempts"
                type="number"
                min="1"
                max="10"
                value={grantModal.extraAttempts}
                onChange={(e) => setGrantModal({ ...grantModal, extraAttempts: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="grant-deadline">Extended Deadline (Optional)</Label>
              <Input
                id="grant-deadline"
                type="datetime-local"
                value={grantModal.extendedDeadline}
                onChange={(e) => setGrantModal({ ...grantModal, extendedDeadline: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="grant-reason">Administrative Reason *</Label>
            <Textarea
              id="grant-reason"
              value={grantModal.reason}
              onChange={(e) => setGrantModal({ ...grantModal, reason: e.target.value })}
              placeholder="e.g. Approved medical absence / internet outage during Exam 1"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGrantModal({ ...grantModal, open: false })}>Cancel</Button>
            <Button type="submit" disabled={grantModal.saving}>
              {grantModal.saving ? 'Granting...' : 'Grant Extra Attempt'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Approve / Reject Retest Request Modal */}
      <Modal
        open={reviewModal.open}
        onClose={() => !reviewModal.saving && setReviewModal({ ...reviewModal, open: false })}
        title={reviewModal.decision === 'approved' ? 'Approve Retest Request' : 'Reject Retest Request'}
        subtitle={`${reviewModal.request?.student?.full_name || ''} — ${reviewModal.request?.quiz?.title || ''}`}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          {reviewModal.decision === 'approved' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="rev-attempts">Extra Attempts to Grant</Label>
                <Input
                  id="rev-attempts"
                  type="number"
                  min="1"
                  max="10"
                  value={reviewModal.extraAttempts}
                  onChange={(e) => setReviewModal({ ...reviewModal, extraAttempts: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label htmlFor="rev-deadline">New Deadline (Optional)</Label>
                <Input
                  id="rev-deadline"
                  type="datetime-local"
                  value={reviewModal.newDeadline}
                  onChange={(e) => setReviewModal({ ...reviewModal, newDeadline: e.target.value })}
                />
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="rev-note">Decision Note / Reason</Label>
            <Textarea
              id="rev-note"
              value={reviewModal.decisionNote}
              onChange={(e) => setReviewModal({ ...reviewModal, decisionNote: e.target.value })}
              placeholder={
                reviewModal.decision === 'approved'
                  ? 'Optional message shown to student...'
                  : 'Reason for rejecting this retest request...'
              }
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewModal({ ...reviewModal, open: false })}>Cancel</Button>
            <Button
              type="submit"
              variant={reviewModal.decision === 'approved' ? 'success' : 'destructive'}
              disabled={reviewModal.saving}
            >
              {reviewModal.saving
                ? 'Saving...'
                : reviewModal.decision === 'approved'
                  ? 'Approve & Grant Attempt'
                  : 'Reject Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
