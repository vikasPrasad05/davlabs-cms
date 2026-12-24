import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { formatCurrency, todayIso } from '../lib/format';
import type { AuthUser } from '../lib/types';

interface MonthPnl {
  ym: string;
  monthIndex: number;
  income: number;
  expense: number;
  net: number;
}

interface ClientProfitRow {
  id: number;
  company: string;
  name: string;
  billed: number;
  received: number;
  expenses: number;
  net_profit: number;
  pending_dues: number;
}

interface PnlResponse {
  year: string;
  months: MonthPnl[];
  clients: ClientProfitRow[];
}

interface BackupSettingsState {
  backup_email: string;
  auto_monthly_enabled: boolean;
  has_api_key: boolean;
  has_custom_api_key: boolean;
  from_email: string;
  last_backup_month: string;
  last_backup_status: string;
  last_backup_at: string;
}

interface ReportsPageProps {
  user: AuthUser;
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ReportsPage({ user, onStatus, refreshKey }: ReportsPageProps) {
  const currentYear = String(new Date().getFullYear());
  const [year, setYear] = useState(currentYear);
  const [pnl, setPnl] = useState<PnlResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);

  const [backupSettings, setBackupSettings] = useState<BackupSettingsState | null>(null);
  const [backupEmail, setBackupEmail] = useState('');
  const [autoMonthlyEnabled, setAutoMonthlyEnabled] = useState(true);
  const [resendApiKey, setResendApiKey] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [savingEmailCfg, setSavingEmailCfg] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  async function loadBackupSettings() {
    try {
      const cfg = await apiRequest<BackupSettingsState>('/api/backup/settings');
      setBackupSettings(cfg);
      setBackupEmail(cfg.backup_email);
      setAutoMonthlyEnabled(cfg.auto_monthly_enabled);
      setFromEmail(cfg.from_email);
    } catch {
      // ignore if settings unavailable
    }
  }

  async function load(targetYear = year) {
    setLoading(true);
    try {
      const data = await apiRequest<PnlResponse>(`/api/reports/pnl?year=${encodeURIComponent(targetYear)}`);
      setPnl(data);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to load P&L report', true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(year);
    loadBackupSettings();
  }, [year, refreshKey]);

  async function handleSaveBackupSettings() {
    setSavingEmailCfg(true);
    try {
      await apiRequest('/api/backup/settings', 'PATCH', {
        backup_email: backupEmail.trim(),
        auto_monthly_enabled: autoMonthlyEnabled,
        resend_api_key: resendApiKey.trim() || undefined,
        from_email: fromEmail.trim(),
      });
      setResendApiKey('');
      await loadBackupSettings();
      onStatus('Automatic monthly backup email settings saved.');
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to save backup settings', true);
    } finally {
      setSavingEmailCfg(false);
    }
  }

  async function handleSendBackupEmailNow() {
    setSendingTestEmail(true);
    try {
      await apiRequest('/api/backup/send-now', 'POST', {});
      await loadBackupSettings();
      onStatus(`Backup email sent to ${backupEmail || 'configured email'}.`);
    } catch (err) {
      await loadBackupSettings();
      onStatus(err instanceof Error ? err.message : 'Failed to send backup email', true);
    } finally {
      setSendingTestEmail(false);
    }
  }

  async function handleDownloadBackup() {
    setBackingUp(true);
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DAVLABS-Backup-${todayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onStatus(`Backup downloaded (${a.download}).`);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Backup failed', true);
    } finally {
      setBackingUp(false);
    }
  }

  async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      !confirm(
        `Restore backup from "${file.name}"? This will replace all current company records with the backup file.`
      )
    ) {
      return;
    }
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { data?: unknown };
      const res = await apiRequest<{ restored_clients: number }>('/api/restore', 'POST', parsed);
      onStatus(`Backup restored successfully (${res.restored_clients} clients).`);
      await load(year);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Restore failed', true);
    } finally {
      setRestoring(false);
    }
  }

  const totalIncome = pnl ? pnl.months.reduce((s, m) => s + m.income, 0) : 0;
  const totalExpense = pnl ? pnl.months.reduce((s, m) => s + m.expense, 0) : 0;
  const totalNet = totalIncome - totalExpense;
  const maxBar = pnl
    ? Math.max(1, ...pnl.months.map((m) => Math.max(m.income, m.expense)))
    : 1;

  const yearOptions = [
    String(Number(currentYear) - 2),
    String(Number(currentYear) - 1),
    currentYear,
    String(Number(currentYear) + 1),
  ];

  return (
    <div className="space-y-[10px]">
      {/* Backup & Restore Bar */}
      <section className="win-raised p-[8px] flex flex-wrap items-center justify-between gap-[8px]">
        <div>
          <div className="font-bold text-[#0A246A]">1-Click Database Backup &amp; Restore</div>
          <div className="text-[11px] text-[#404040]">
            Download complete JSON backup of all clients, projects, AMCs, payments, quotes &amp; vault credentials.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-[6px]">
          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={backingUp}
            className="win-btn win-btn-default"
          >
            {backingUp ? 'Preparing...' : 'Download Full Backup (.json)'}
          </button>
          {user.role === 'Admin' && (
            <>
              <input
                ref={restoreRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => restoreRef.current?.click()}
                disabled={restoring}
                className="win-btn"
              >
                {restoring ? 'Restoring...' : 'Restore Backup...'}
              </button>
            </>
          )}
        </div>
      </section>

      {/* Automatic Monthly Email Backup */}
      <section className="win-raised p-[8px] space-y-[6px]">
        <div className="flex flex-wrap items-center justify-between gap-[6px] border-b border-[#808080] pb-[4px]">
          <div>
            <span className="font-bold text-[#0A246A]">Automatic Monthly Email Backup (Online + Desktop)</span>
            <span className="text-[11px] text-[#404040] ml-[8px]">
              Sends monthly .json backup automatically on the 1st of every month (and on Desktop startup if due).
            </span>
          </div>
          {backupSettings?.last_backup_status && (
            <span className="text-[11px] font-bold text-[#000000]">
              Last ({backupSettings.last_backup_month || '—'}): {backupSettings.last_backup_status}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[6px] items-end">
          <div>
            <label htmlFor="auto-backup-email" className="block font-bold mb-[2px]">
              Backup Email Address
            </label>
            <input
              id="auto-backup-email"
              type="email"
              value={backupEmail}
              onChange={(e) => setBackupEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={user.role !== 'Admin'}
              className="win-input w-full"
            />
          </div>
          <div>
            <label htmlFor="auto-backup-key" className="block font-bold mb-[2px]">
              Resend API Key {backupSettings?.has_api_key ? '(Configured)' : '(Required)'}
            </label>
            <input
              id="auto-backup-key"
              type="password"
              value={resendApiKey}
              onChange={(e) => setResendApiKey(e.target.value)}
              placeholder={backupSettings?.has_api_key ? 'Leave blank to keep existing key' : 're_xxxxxxxxx'}
              disabled={user.role !== 'Admin'}
              className="win-input w-full"
            />
          </div>
          <div>
            <label htmlFor="auto-backup-from" className="block font-bold mb-[2px]">
              Sender From Email (Optional)
            </label>
            <input
              id="auto-backup-from"
              type="text"
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="DAVLABS Backup <onboarding@resend.dev>"
              disabled={user.role !== 'Admin'}
              className="win-input w-full"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-[6px] pt-[2px]">
          <label className="flex items-center gap-[5px] cursor-pointer">
            <input
              type="checkbox"
              checked={autoMonthlyEnabled}
              onChange={(e) => setAutoMonthlyEnabled(e.target.checked)}
              disabled={user.role !== 'Admin'}
            />
            <span>Enable automatic monthly email backup</span>
          </label>
          {user.role === 'Admin' && (
            <div className="flex flex-wrap items-center gap-[6px]">
              <button
                type="button"
                onClick={handleSaveBackupSettings}
                disabled={savingEmailCfg}
                className="win-btn win-btn-default"
              >
                {savingEmailCfg ? 'Saving...' : 'Save Email Settings'}
              </button>
              <button
                type="button"
                onClick={handleSendBackupEmailNow}
                disabled={sendingTestEmail || !backupSettings?.backup_email}
                className="win-btn"
              >
                {sendingTestEmail ? 'Sending...' : 'Send Backup Email Now'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* P&L Section */}
      <section className="win-raised p-[8px] space-y-[8px]">
        <div className="flex flex-wrap items-center justify-between gap-[8px] border-b border-[#808080] pb-[4px]">
          <span className="font-bold text-[#0A246A]">Monthly Profit &amp; Loss Report</span>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="pnl-year" className="font-bold">Year:</label>
            <select
              id="pnl-year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="win-select"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[8px]">
          <div className="win-sunken bg-white p-[8px]">
            <div className="text-[11px] text-[#404040]">Yearly Income ({year})</div>
            <div className="text-[16px] font-bold text-[#008000] tabular-nums">
              {loading ? '...' : formatCurrency(totalIncome)}
            </div>
          </div>
          <div className="win-sunken bg-white p-[8px]">
            <div className="text-[11px] text-[#404040]">Yearly Expenses ({year})</div>
            <div className="text-[16px] font-bold text-[#800000] tabular-nums">
              {loading ? '...' : formatCurrency(totalExpense)}
            </div>
          </div>
          <div className="win-sunken bg-white p-[8px]">
            <div className="text-[11px] text-[#404040]">Net Profit ({year})</div>
            <div className={`text-[16px] font-bold tabular-nums ${totalNet >= 0 ? 'text-[#008000]' : 'text-[#800000]'}`}>
              {loading ? '...' : formatCurrency(totalNet)}
            </div>
          </div>
        </div>

        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Month</th>
                <th className="text-right">Income (Received)</th>
                <th className="text-right">Expenses</th>
                <th className="text-right">Net Profit</th>
                <th className="w-[180px]">Income vs Expense</th>
              </tr>
            </thead>
            <tbody>
              {!pnl ? (
                <tr><td colSpan={5}>Loading report...</td></tr>
              ) : (
                pnl.months.map((m) => {
                  const incPct = Math.round((m.income / maxBar) * 100);
                  const expPct = Math.round((m.expense / maxBar) * 100);
                  return (
                    <tr key={m.ym}>
                      <td className="font-bold">{MONTH_NAMES[m.monthIndex - 1]} {year}</td>
                      <td className="text-right tabular-nums text-[#008000] font-bold">{formatCurrency(m.income)}</td>
                      <td className="text-right tabular-nums text-[#800000]">{formatCurrency(m.expense)}</td>
                      <td className={`text-right tabular-nums font-bold ${m.net >= 0 ? 'text-[#008000]' : 'text-[#800000]'}`}>
                        {formatCurrency(m.net)}
                      </td>
                      <td>
                        <div className="space-y-[2px]">
                          <div className="h-[6px] bg-[#E5E7EB]">
                            <div className="h-full bg-[#16A34A]" style={{ width: `${incPct}%` }} />
                          </div>
                          <div className="h-[6px] bg-[#E5E7EB]">
                            <div className="h-full bg-[#DC2626]" style={{ width: `${expPct}%` }} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Client-wise Profitability */}
      <section className="win-raised p-[8px] space-y-[6px]">
        <div className="font-bold text-[#0A246A]">Client-wise Profitability</div>
        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Client / Company</th>
                <th className="text-right">Billed</th>
                <th className="text-right">Received</th>
                <th className="text-right">Expenses</th>
                <th className="text-right">Pending Dues</th>
                <th className="text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody>
              {!pnl || pnl.clients.length === 0 ? (
                <tr><td colSpan={6}>No client data available.</td></tr>
              ) : (
                pnl.clients.map((cl) => (
                  <tr key={cl.id}>
                    <td>
                      <Link to={`/clients/${cl.id}`} className="font-bold text-[#0A246A] hover:underline">
                        {cl.company}
                      </Link>
                      <span className="text-[11px] text-[#404040] ml-[6px]">({cl.name})</span>
                    </td>
                    <td className="text-right tabular-nums">{formatCurrency(cl.billed)}</td>
                    <td className="text-right tabular-nums text-[#008000]">{formatCurrency(cl.received)}</td>
                    <td className="text-right tabular-nums text-[#800000]">{formatCurrency(cl.expenses)}</td>
                    <td className="text-right tabular-nums">{formatCurrency(cl.pending_dues)}</td>
                    <td className={`text-right tabular-nums font-bold ${cl.net_profit >= 0 ? 'text-[#008000]' : 'text-[#800000]'}`}>
                      {formatCurrency(cl.net_profit)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

