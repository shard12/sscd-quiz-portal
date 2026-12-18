import { Link } from 'react-router-dom';
import {
  GraduationCap,
  ShieldCheck,
  BookOpenCheck,
  FileText,
  Clock,
  Award,
  ArrowRight,
  Moon,
  Sun,
} from 'lucide-react';
import { UniversityBrand } from '@/components/UniversityBrand';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { useTheme } from '@/contexts/ThemeContext';

export function PortalHomePage() {
  const { darkMode, toggleDarkMode } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Top University Bar */}
      <header className="border-b border-white/10 bg-navy-900 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <UniversityBrand dark />
          <div className="flex items-center gap-2.5">
            <Link to="/student">
              <Button variant="secondary" size="sm">
                Student Portal
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="outline" size="sm" className="border-white/25 bg-transparent text-white hover:bg-white/10">
                Faculty / Admin Login
              </Button>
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

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-700 py-14 text-white sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Badge className="mb-4 border-gold-500/40 bg-gold-500/15 text-gold-100">
                Official Academic Assessment Platform
              </Badge>
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                Sharnbasva University
              </h2>
              <p className="mt-2 text-lg font-semibold text-gold-100 sm:text-xl">
                SSCD Quiz Portal — SSCD Quiz Activity
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-navy-100 sm:text-base">
                Unified examination and evaluation platform for System Software and Compiler Design (SSCD)
                and future university subjects. Supports PDF/OCR question paper import, timed examinations,
                live invigilation monitoring, automated scoring, and official score card PDFs.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/student">
                  <Button size="lg" className="bg-gold-500 text-navy-950 hover:bg-gold-400 font-semibold">
                    <GraduationCap className="h-5 w-5" />
                    Enter Student Portal
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/login">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                  >
                    <ShieldCheck className="h-5 w-5" />
                    Teacher / Admin Sign In
                  </Button>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card className="border-white/15 bg-white/10 text-white backdrop-blur">
                <CardContent className="space-y-4 p-6">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-gold-100">
                    Quick Access Guide
                  </h3>
                  <div className="space-y-3 text-xs text-navy-100">
                    <div className="rounded-lg bg-navy-950/60 p-3">
                      <p className="font-semibold text-white">Students (CSE 5A – 5D)</p>
                      <p className="mt-1">
                        Enter your Name, USN (e.g. <code className="text-gold-100">3SG24CS001</code>), Class, Section,
                        and Quiz Access Code (<code className="text-gold-100">SSCD-LIVE5</code>) to begin.
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/60 p-3">
                      <p className="font-semibold text-white">Teachers & Faculty</p>
                      <p className="mt-1">
                        Upload PDF or image question papers, configure timed quizzes, monitor live attempts,
                        and publish score cards.
                      </p>
                    </div>
                    <div className="rounded-lg bg-navy-950/60 p-3">
                      <p className="font-semibold text-white">Administrators</p>
                      <p className="mt-1">
                        Manage faculty accounts, classes & sections, student rosters, application settings,
                        and system audit trails.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: FileText,
              title: 'PDF & Image OCR Import',
              desc: 'Extract MCQs from PDF.js and Tesseract.js OCR with full teacher review before publishing.',
            },
            {
              icon: Clock,
              title: 'Server-Timed Exam Engine',
              desc: 'Auto-saving answers, question palette, refresh recovery, and automatic expiry submission.',
            },
            {
              icon: BookOpenCheck,
              title: 'Live Exam Monitoring',
              desc: 'Track section-wise participation, active attempts, pause/resume controls, and absent lists.',
            },
            {
              icon: Award,
              title: 'Official PDF Score Cards',
              desc: 'Automated evaluation with negative marking, deterministic ranks, and university PDF reports.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title}>
                <CardContent className="p-5">
                  <div className="mb-3 inline-flex rounded-lg bg-navy-50 p-2.5 text-navy-800 dark:bg-navy-900/60 dark:text-navy-200">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-navy-900 dark:text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{item.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
