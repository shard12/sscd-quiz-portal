import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { isConfigMissing } from '@/lib/supabase';
import { AdminLayout } from '@/layouts/AdminLayout';
import { StudentLayout } from '@/layouts/StudentLayout';
import { PortalHomePage } from '@/pages/PortalHomePage';
import { StaffLoginPage } from '@/pages/StaffLoginPage';
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage';
import { StudentsManagementPage } from '@/features/students/StudentsManagementPage';
import { RemovedStudentsPage } from '@/features/students/RemovedStudentsPage';
import { ClassesSectionsPage } from '@/features/admin/ClassesSectionsPage';
import { TeacherAccountsPage } from '@/features/admin/TeacherAccountsPage';
import { AnnouncementsPage } from '@/features/admin/AnnouncementsPage';
import { SettingsPage, AuditLogsPage } from '@/features/admin/SettingsAndAuditPages';
import { QuestionBankPage } from '@/features/questions/QuestionBankPage';
import { QuizzesListPage } from '@/features/quizzes/QuizzesListPage';
import { QuizWizardPage } from '@/features/quizzes/QuizWizardPage';
import { RetestManagementPage } from '@/features/quizzes/RetestManagementPage';
import { LiveMonitoringPage } from '@/features/analytics/LiveMonitoringPage';
import { ResultsDashboardPage } from '@/features/results/ResultsDashboardPage';
import { StudentPortalPage } from '@/features/examinations/StudentPortalPage';
import { DirectQuizEntryPage } from '@/features/examinations/DirectQuizEntryPage';
import { ExamEnginePage } from '@/features/examinations/ExamEnginePage';

function RequireStaff({ children }) {
  const { user, authLoading } = useAuth();
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950">
        Verifying university credentials...
      </div>
    );
  }
  if (!user || (user.role !== 'admin' && user.role !== 'teacher')) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export function App() {
  if (isConfigMissing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-center dark:bg-slate-950">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-8 shadow-lg dark:border-red-900 dark:bg-slate-900">
          <h1 className="text-lg font-bold text-navy-900 dark:text-white">
            Production Backend Configuration Required
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Supabase environment variables (<code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>) are not configured for this production build.
            Sandbox fallback is disabled in production for security.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<PortalHomePage />} />
              <Route path="/login" element={<StaffLoginPage />} />

              {/* Student Portal & Direct Quiz Link */}
              <Route path="/student" element={<StudentLayout />}>
                <Route index element={<StudentPortalPage />} />
              </Route>
              <Route path="/quiz/:accessCode" element={<DirectQuizEntryPage />} />
              <Route path="/student/exam/:attemptId" element={<ExamEnginePage />} />

              {/* Admin & Teacher Portal */}
              <Route
                path="/admin"
                element={
                  <RequireStaff>
                    <AdminLayout />
                  </RequireStaff>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="students" element={<StudentsManagementPage />} />
                <Route path="removed-students" element={<RemovedStudentsPage />} />
                <Route path="classes" element={<ClassesSectionsPage />} />
                <Route path="quizzes" element={<QuizzesListPage />} />
                <Route path="quizzes/new" element={<QuizWizardPage />} />
                <Route path="quizzes/:quizId/edit" element={<QuizWizardPage />} />
                <Route path="retests" element={<RetestManagementPage />} />
                <Route path="question-bank" element={<QuestionBankPage />} />
                <Route path="monitoring" element={<LiveMonitoringPage />} />
                <Route path="results" element={<ResultsDashboardPage />} />
                <Route path="announcements" element={<AnnouncementsPage />} />
                <Route path="teachers" element={<TeacherAccountsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
