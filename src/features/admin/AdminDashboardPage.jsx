import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Layers,
  BookOpenCheck,
  Activity,
  Award,
  CheckCircle2,
  UserX,
  TrendingUp,
  Plus,
  Upload,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { api } from '@/services/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime } from '@/lib/utils';

const PIE_COLORS = ['#1d3669', '#f59e0b'];

export function AdminDashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.getAdminDashboardStats().then((data) => {
      if (active) {
        setStats(data);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (loading || !stats) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    );
  }

  const kpis = [
    { label: 'Active Students', value: stats.totalStudents, icon: Users, tone: 'text-navy-700 bg-navy-50 dark:bg-navy-900/50 dark:text-navy-300' },
    { label: 'Archived Students', value: stats.totalArchivedStudents ?? 0, icon: UserX, tone: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300' },
    { label: 'Classes / Sections', value: `${stats.totalClasses} / ${stats.totalSections}`, icon: Layers, tone: 'text-sky-700 bg-sky-50 dark:bg-sky-900/40 dark:text-sky-300' },
    { label: 'Total Quizzes', value: stats.totalQuizzes, icon: BookOpenCheck, tone: 'text-indigo-700 bg-indigo-50 dark:bg-indigo-900/40 dark:text-indigo-300' },
    { label: 'Active Quizzes', value: stats.activeQuizzes, icon: Activity, tone: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/40 dark:text-emerald-300' },
    { label: 'Completed Attempts', value: stats.studentsAttempted, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/40 dark:text-emerald-300' },
    { label: 'Pending Attempts', value: stats.pendingAttempts ?? 0, icon: Activity, tone: 'text-amber-700 bg-amber-50 dark:bg-amber-900/40 dark:text-amber-300' },
    { label: 'Participation %', value: `${stats.participationPct ?? 0}%`, icon: TrendingUp, tone: 'text-blue-700 bg-blue-50 dark:bg-blue-900/40 dark:text-blue-300' },
    { label: 'Average Marks', value: stats.avgMarks, icon: TrendingUp, tone: 'text-blue-700 bg-blue-50 dark:bg-blue-900/40 dark:text-blue-300' },
    { label: 'Highest Marks', value: stats.highestMarks, icon: Award, tone: 'text-gold-600 bg-gold-50 dark:bg-gold-500/20 dark:text-gold-400' },
  ];

  const participationData = [
    { name: 'Attempted', value: stats.studentsAttempted },
    { name: 'Not Attempted / Absent', value: stats.studentsAbsent },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
            Examination Control Dashboard
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sharnbasva University • SSCD Quiz Activity Overview
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/students">
            <Button variant="outline" size="sm">
              <Upload className="h-4 w-4" />
              Import Students
            </Button>
          </Link>
          <Link to="/admin/quizzes/new">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Create Quiz
            </Button>
          </Link>
        </div>
      </div>

      {/* 10 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
                  <p className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{kpi.value}</p>
                </div>
                <div className={`rounded-xl p-2.5 ${kpi.tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Section-wise Enrollment & Average Score (%)</CardTitle>
            <CardDescription>Registered students and average quiz percentage across sections</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.sectionOverview}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="section" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="students" name="Registered Students" fill="#1d3669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="avgPct" name="Avg Score (%)" fill="#c99316" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Overall Participation Split</CardTitle>
            <CardDescription>Students who completed at least one quiz vs pending/absent</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={participationData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                >
                  {participationData.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent System Activity</CardTitle>
            <CardDescription>Latest faculty, administrator, and examination events</CardDescription>
          </div>
          <Link to="/admin/audit-logs" className="text-xs font-semibold text-navy-700 hover:underline dark:text-navy-300">
            View Full Audit Log →
          </Link>
        </CardHeader>
        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {stats.recentActivity.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No recent activity recorded.</p>
          ) : (
            stats.recentActivity.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <Badge variant="navy">{log.action}</Badge>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{log.actor_name}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    ({log.entity_type}{log.entity_id ? ` • ${log.entity_id}` : ''})
                  </span>
                </div>
                <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
