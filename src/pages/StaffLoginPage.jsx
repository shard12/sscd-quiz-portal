import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Lock, Mail, ArrowLeft, ShieldCheck } from 'lucide-react';
import { UniversityBrand } from '@/components/UniversityBrand';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/services/api';

const loginSchema = z.object({
  email: z.string().email('Enter a valid university email address'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

export function StaffLoginPage() {
  const { loginStaff } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState(api.isSandbox ? 'teacher@sharnbasvauniversity.edu.in' : '');
  const [password, setPassword] = useState(api.isSandbox ? 'sscd2026' : '');
  const [roleTab, setRoleTab] = useState('teacher');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }

    setLoading(true);
    try {
      const profile = await loginStaff({ email, password, expectedRole: roleTab });
      toast({
        title: `Welcome, ${profile.full_name}`,
        description: `Signed in as ${profile.role.toUpperCase()}`,
        variant: 'success',
      });
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const applySandboxPreset = (role) => {
    setRoleTab(role);
    setError('');
    if (!api.isSandbox) return;
    if (role === 'admin') {
      setEmail('admin@sharnbasvauniversity.edu.in');
      setPassword('admin2026');
    } else {
      setEmail('teacher@sharnbasvauniversity.edu.in');
      setPassword('sscd2026');
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-100 px-4 py-10 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-navy-700 hover:underline dark:text-navy-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
          <Link
            to="/student"
            className="text-xs font-medium text-navy-700 hover:underline dark:text-navy-300"
          >
            Student Portal →
          </Link>
        </div>

        <Card className="overflow-hidden shadow-lg">
          <div className="bg-navy-900 px-6 py-5 text-white">
            <UniversityBrand dark />
          </div>

          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-navy-700 dark:text-navy-300" />
              Faculty & Administrator Sign In
            </CardTitle>
            <CardDescription>
              Role-protected portal for SSCD Quiz Activity management
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {['teacher', 'admin'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applySandboxPreset(r)}
                  className={`rounded-md py-1.5 text-xs font-semibold capitalize transition-colors ${
                    roleTab === r
                      ? 'bg-white text-navy-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {r} Portal
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="staff-email">University Email</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="staff-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    placeholder="name@sharnbasvauniversity.edu.in"
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="staff-password">Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="staff-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Signing in...' : `Sign In as ${roleTab === 'admin' ? 'Administrator' : 'Teacher'}`}
              </Button>
            </form>

            {api.isSandbox && (
              <div className="rounded-lg border border-navy-200 bg-navy-50/70 p-3 text-[11px] text-navy-900 dark:border-navy-800 dark:bg-navy-950/50 dark:text-navy-200">
                <p className="font-semibold">Local Sandbox Credentials Pre-filled</p>
                <p className="mt-1">
                  Teacher: <code>teacher@sharnbasvauniversity.edu.in</code>
                </p>
                <p>
                  Admin: <code>admin@sharnbasvauniversity.edu.in</code>
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
