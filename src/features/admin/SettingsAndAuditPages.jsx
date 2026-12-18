import { useEffect, useState } from 'react';
import { Save, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime } from '@/lib/utils';

export function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    api.getAppSettings().then(setSettings);
  }, []);

  if (!settings) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    const updated = await api.updateAppSettings(settings, user);
    setSettings(updated);
    toast({ title: 'Application settings saved', variant: 'success' });
  };

  const handleResetSandbox = () => {
    api.resetSandbox();
    toast({ title: 'Sandbox reset complete', description: 'Sample Sharnbasva University data restored.', variant: 'info' });
    window.location.reload();
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-navy-900 dark:text-white">Application Settings</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure institution branding defaults and examination security rules
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Institution & Subject Configuration</CardTitle>
          <CardDescription>Platform-wide defaults reusable across subjects and activities</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Institution Name</Label>
                <Input value={settings.institutionName} onChange={(e) => setSettings({ ...settings, institutionName: e.target.value })} />
              </div>
              <div>
                <Label>Department</Label>
                <Input value={settings.department} onChange={(e) => setSettings({ ...settings, department: e.target.value })} />
              </div>
              <div>
                <Label>Default Subject</Label>
                <Input value={settings.defaultSubject} onChange={(e) => setSettings({ ...settings, defaultSubject: e.target.value })} />
              </div>
              <div>
                <Label>Activity Title</Label>
                <Input value={settings.activityTitle} onChange={(e) => setSettings({ ...settings, activityTitle: e.target.value })} />
              </div>
              <div>
                <Label>Default Passing %</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={settings.defaultPassingPercentage}
                  onChange={(e) => setSettings({ ...settings, defaultPassingPercentage: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Tab-Switch Warning Threshold</Label>
                <Input
                  type="number"
                  min="1"
                  max="20"
                  value={settings.tabSwitchWarningThreshold}
                  onChange={(e) => setSettings({ ...settings, tabSwitchWarningThreshold: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {api.isSandbox && (
                <Button type="button" variant="outline" onClick={handleResetSandbox}>
                  <RotateCcw className="h-4 w-4" />
                  Reset Local Sandbox Data
                </Button>
              )}
              <Button type="submit">
                <Save className="h-4 w-4" />
                Save Settings
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api.getAuditLogs().then(setLogs);
  }, []);

  const filtered = logs.filter((l) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      l.action.toLowerCase().includes(q) ||
      l.actor_name.toLowerCase().includes(q) ||
      l.entity_type.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">System Audit Logs</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Immutable trail of teacher & administrator actions, quiz changes, and re-evaluations
          </p>
        </div>
        <Input
          className="max-w-xs"
          placeholder="Filter by action, actor, or entity..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50 font-semibold uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateTime(log.created_at)}</td>
                  <td className="px-4 py-3 font-medium">{log.actor_name}</td>
                  <td className="px-4 py-3"><Badge>{log.actor_role}</Badge></td>
                  <td className="px-4 py-3">
                    <Badge variant="navy">
                      <ShieldCheck className="h-3 w-3" />
                      {log.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono">{log.entity_type} {log.entity_id ? `(${log.entity_id})` : ''}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{JSON.stringify(log.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
