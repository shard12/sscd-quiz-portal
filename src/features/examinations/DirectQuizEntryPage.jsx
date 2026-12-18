import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Clock, BookOpen, Award, PlayCircle, AlertCircle, LogIn } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { UniversityBrand } from '@/components/UniversityBrand';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime } from '@/lib/utils';

export function DirectQuizEntryPage() {
  const { accessCode } = useParams();
  const navigate = useNavigate();
  const { studentSession } = useAuth();
  const { toast } = useToast();

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getQuizPublicSummary(accessCode)
      .then((q) => {
        if (active) setQuiz(q);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Quiz link is invalid or not published.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessCode]);

  const handleStartQuiz = async () => {
    if (!studentSession?.student) {
      sessionStorage.setItem('sscd_pending_quiz_code', String(accessCode || '').toUpperCase());
      navigate('/student');
      return;
    }

    setStarting(true);
    try {
      const stu = studentSession.student;
      const examPayload = await api.studentJoinQuiz({
        fullName: stu.full_name,
        usn: stu.usn,
        classId: stu.class_id,
        sectionId: stu.section_id,
        accessCode: String(accessCode || '').trim().toUpperCase(),
      });
      sessionStorage.setItem('sscd_active_exam_payload', JSON.stringify(examPayload));
      navigate(`/student/exam/${examPayload.attempt.id}`);
    } catch (err) {
      toast({ title: 'Cannot Start Quiz', description: err.message, variant: 'error' });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex justify-center">
          <UniversityBrand />
        </div>

        <Card className="shadow-lg">
          {loading ? (
            <CardContent className="p-8 text-center text-sm text-slate-500">
              Loading quiz details...
            </CardContent>
          ) : error ? (
            <CardContent className="space-y-4 p-8 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
              <h2 className="text-lg font-bold text-navy-900 dark:text-white">Quiz Unavailable</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
              <Link to="/student">
                <Button>Go to Student Portal</Button>
              </Link>
            </CardContent>
          ) : (
            <>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={quiz.status === 'active' ? 'success' : 'warning'} className="uppercase">
                    {quiz.status}
                  </Badge>
                  <Badge variant="navy">{quiz.subject}</Badge>
                </div>
                <CardTitle className="mt-2 text-xl">{quiz.title}</CardTitle>
                <CardDescription>{quiz.description || quiz.activity_title}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid grid-cols-3 gap-3 text-center text-xs">
                  <div className="rounded-lg border p-3 dark:border-slate-800">
                    <Clock className="mx-auto mb-1 h-4 w-4 text-navy-700" />
                    <p className="font-bold">{quiz.duration_minutes} Mins</p>
                    <p className="text-slate-500">Duration</p>
                  </div>
                  <div className="rounded-lg border p-3 dark:border-slate-800">
                    <BookOpen className="mx-auto mb-1 h-4 w-4 text-navy-700" />
                    <p className="font-bold">{quiz.question_count}</p>
                    <p className="text-slate-500">Questions</p>
                  </div>
                  <div className="rounded-lg border p-3 dark:border-slate-800">
                    <Award className="mx-auto mb-1 h-4 w-4 text-navy-700" />
                    <p className="font-bold">{quiz.total_marks}</p>
                    <p className="text-slate-500">Total Marks</p>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                  <p><strong>Opens:</strong> {formatDateTime(quiz.start_time)}</p>
                  <p className="mt-1"><strong>Closes:</strong> {formatDateTime(quiz.end_time)}</p>
                  <p className="mt-1"><strong>Attempts Allowed:</strong> {quiz.max_attempts}</p>
                </div>

                {studentSession?.student ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                      Signed in as <strong>{studentSession.student.full_name}</strong> ({studentSession.student.usn} • {studentSession.student.section_name})
                    </div>
                    <Button
                      className="w-full"
                      size="lg"
                      disabled={starting || quiz.status !== 'active'}
                      onClick={handleStartQuiz}
                    >
                      <PlayCircle className="h-5 w-5" />
                      {starting
                        ? 'Starting Examination...'
                        : quiz.status === 'active'
                          ? 'Start Quiz Now'
                          : `Quiz is ${quiz.status}`}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Please sign in to your Student Portal account to verify eligibility and start this quiz.
                    </p>
                    <Button className="w-full" size="lg" onClick={handleStartQuiz}>
                      <LogIn className="h-5 w-5" />
                      Sign In & Continue to Quiz
                    </Button>
                  </div>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
