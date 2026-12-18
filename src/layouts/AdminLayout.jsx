import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserX,
  Layers,
  FileQuestion,
  BookOpenCheck,
  RotateCcw,
  Activity,
  BarChart3,
  Megaphone,
  ShieldCheck,
  Settings,
  UserCog,
  LogOut,
  Menu,
  X,
  Moon,
  Sun,
  GraduationCap,
} from 'lucide-react';
import { UniversityBrand } from '@/components/UniversityBrand';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { api } from '@/services/api';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

export function AdminLayout() {
  const { user, logoutStaff } = useAuth();
  const { darkMode, toggleDarkMode } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/students', label: 'Students', icon: Users },
    { to: '/admin/removed-students', label: 'Removed Students', icon: UserX },
    { to: '/admin/classes', label: 'Classes & Sections', icon: Layers },
    { to: '/admin/quizzes', label: 'Quizzes', icon: BookOpenCheck },
    { to: '/admin/retests', label: 'Retest Management', icon: RotateCcw },
    { to: '/admin/question-bank', label: 'Question Bank', icon: FileQuestion },
    { to: '/admin/monitoring', label: 'Live Monitoring', icon: Activity },
    { to: '/admin/results', label: 'Results & Reports', icon: BarChart3 },
    { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    ...(user?.role === 'admin'
      ? [
          { to: '/admin/teachers', label: 'Teacher Accounts', icon: UserCog },
          { to: '/admin/settings', label: 'Settings', icon: Settings },
        ]
      : []),
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: ShieldCheck },
  ];

  const handleLogout = async () => {
    await logoutStaff();
    navigate('/login');
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      <div className="border-b border-white/10 px-4 py-4">
        <UniversityBrand dark />
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary Sidebar">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-navy-100 hover:bg-white/10 hover:text-white'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2">
        <NavLink
          to="/student"
          className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-navy-100 hover:bg-white/20"
        >
          <GraduationCap className="h-4 w-4" />
          Open Student Portal
        </NavLink>
        <div className="rounded-lg bg-navy-950/60 p-3">
          <div className="flex items-center justify-between">
            <p className="truncate text-xs font-semibold text-white">{user?.full_name}</p>
            <Badge variant="warning" className="text-[10px] uppercase">{user?.role}</Badge>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-navy-200">{user?.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-white/15 py-1.5 text-xs font-medium text-navy-100 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-64">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-2 top-3 rounded-lg p-1 text-white/80 hover:bg-white/10"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-semibold uppercase tracking-wider text-navy-700 dark:text-navy-300">
                Sharnbasva University • SSCD Quiz Activity
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {api.isSandbox && (
              <Badge variant="info" className="hidden sm:inline-flex">
                Sandbox Mode (Local DB)
              </Badge>
            )}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
