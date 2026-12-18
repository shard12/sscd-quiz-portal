import { Link, Outlet } from 'react-router-dom';
import { Moon, Sun, Shield, LogOut } from 'lucide-react';
import { UniversityBrand } from '@/components/UniversityBrand';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/Badge';

export function StudentLayout() {
  const { darkMode, toggleDarkMode } = useTheme();
  const { studentSession, clearStudentSession } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-navy-800/20 bg-navy-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="min-w-0">
            <UniversityBrand dark />
          </Link>

          <div className="flex items-center gap-2.5">
            {studentSession?.student && (
              <div className="hidden items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs sm:flex">
                <span className="font-semibold">{studentSession.student.full_name}</span>
                <Badge variant="navy" className="border-white/20 bg-white/15 text-white">
                  {studentSession.student.usn}
                </Badge>
                <button
                  type="button"
                  onClick={clearStudentSession}
                  className="ml-1 rounded p-1 text-navy-200 hover:bg-white/15 hover:text-white"
                  title="Switch Student"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <Link
              to="/login"
              className="hidden items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-navy-100 hover:bg-white/10 md:inline-flex"
            >
              <Shield className="h-3.5 w-3.5" />
              Faculty / Admin
            </Link>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              className="rounded-lg border border-white/20 p-2 text-navy-100 hover:bg-white/10"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Sharnbasva University • SSCD Quiz Portal • Department of Computer Science & Engineering
      </footer>
    </div>
  );
}
