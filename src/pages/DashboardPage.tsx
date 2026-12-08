import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClientPicker } from '../components/ClientPicker';
import { StatusBadge } from '../components/StatusBadge';
import { WinDialog } from '../components/WinDialog';
import { apiRequest } from '../lib/api';
import {
  buildSubscriptionAlertMessage,
  buildWhatsAppAlertUrl,
  formatCurrency,
  formatDate,
  todayIso,
  urgencyLabel,
} from '../lib/format';
import type { ClientWithStats, Payment, Reminder, RenewalItem } from '../lib/types';

interface DashboardSummary {
  totalClients: number;
  activeClients: number;
  activeProjects: number;
  totalProjectCost: number;
  totalReceived: number;
  totalExpenses: number;
  netProfit: number;
  totalPendingDues: number;
  urgentRenewals: RenewalItem[];
  urgentRenewalsCount: number;
  oneWeekAlerts?: RenewalItem[];
  oneWeekAlertsCount?: number;
  overdueCount?: number;
  clientsWithAlerts?: ClientWithStats[];
  openReminders: Reminder[];
  openRemindersCount: number;
  recentPayments: Payment[];
  clientsWithDues: ClientWithStats[];
}

interface DashboardPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  onAlerts: (alerts: DashboardSummary) => void;
  refreshKey: number;
}

export function DashboardPage({ onStatus, onAlerts, refreshKey }: DashboardPageProps) {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [remOpen, setRemOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remDue, setRemDue] = useState(todayIso());
  const [remPrio, setRemPrio] = useState('Normal');
  const [remClientId, setRemClientId] = useState('');

  async function load() {
    try {
      const data = await apiRequest<{ summary: DashboardSummary; clients: ClientWithStats[] }>('/api/dashboard');
      setSummary(data.summary);
      setClients(data.clients);
      onAlerts(data.summary);
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  async function toggleReminder(id: number, checked: boolean) {
    try {
      await apiRequest(`/api/reminders/${id}`, 'PATCH', { is_done: checked ? 1 : 0 });
      onStatus('Reminder completed.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitReminder(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/reminders', 'POST', {
        title: remTitle,
        due_date: remDue,
        priority: remPrio,
        client_id: remClientId || null,
      });
      setRemOpen(false);
      setRemTitle('');
      setRemClientId('');
      onStatus('Reminder saved.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  if (!summary) {
    return <div className="win-groupbox">Loading overview...</div>;
  }

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-[8px] mb-[8px]">
        <Link to="/clients" className="win-groupbox block">
          <div className="font-bold">Total Clients</div>
          <div className="mt-[3px] flex items-baseline justify-between">
            <span className="font-bold tabular-nums">{summary.totalClients}</span>
            <span>{summary.activeClients} Active</span>
          </div>
        </Link>

        <Link to="/clients" className="win-groupbox block">
          <div className="font-bold">Active Projects</div>
          <div className="mt-[3px] flex items-baseline justify-between">
            <span className="font-bold tabular-nums">{summary.activeProjects}</span>
            <span className="tabular-nums">Total: {formatCurrency(summary.totalProjectCost)}</span>
          </div>
        </Link>

        <Link to="/payments" className="win-groupbox block">
          <div className="font-bold">Pending Dues</div>
          <div className="mt-[3px] flex items-baseline justify-between">
            <span className="font-bold tabular-nums">{formatCurrency(summary.totalPendingDues)}</span>
            <span className="tabular-nums text-[#008000]">Rec: +{formatCurrency(summary.totalReceived)}</span>
          </div>
        </Link>

        <Link to="/expenses" className="win-groupbox block">
          <div className="font-bold">Net Profit</div>
          <div className="mt-[3px] flex items-baseline justify-between">
            <span
              className={`font-bold tabular-nums ${
                summary.netProfit >= 0 ? 'text-[#008000]' : 'text-[#800000]'
              }`}
            >
              {formatCurrency(summary.netProfit)}
            </span>
            <span className="tabular-nums text-[#800000]">Exp: -{formatCurrency(summary.totalExpenses)}</span>
          </div>
        </Link>

        <Link to="/renewals?window=urgent" className="win-groupbox block">
          <div className="font-bold">Alerts (≤7d &amp; Overdue)</div>
          <div className="mt-[3px] flex items-baseline justify-between">
            <span className="font-bold tabular-nums text-[#800000]">
              {summary.oneWeekAlertsCount ?? summary.urgentRenewalsCount}
            </span>
            <span>{summary.overdueCount ?? 0} Overdue • {summary.urgentRenewalsCount} (30d)</span>
          </div>
        </Link>
      </div>

      {((summary.clientsWithAlerts && summary.clientsWithAlerts.length > 0) ||
        (summary.oneWeekAlerts && summary.oneWeekAlerts.length > 0)) && (
        <section className="win-groupbox space-y-[6px] mb-[8px] border-[#800000] bg-[#fff5f5]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#800000]">
              1-Week Expiry &amp; Overdue Alerts (Per Client)
            </span>
            <Link to="/renewals?window=urgent" className="win-btn win-btn-sm">View Urgent</Link>
          </div>
          {summary.clientsWithAlerts && summary.clientsWithAlerts.length > 0 && (
            <div className="flex flex-wrap gap-[6px]">
              {summary.clientsWithAlerts.map((c) => (
                <Link
                  key={c.id}
                  to={`/clients/${c.id}`}
                  className="win-raised px-[8px] py-[4px] inline-flex items-center gap-[6px]"
                >
                  <span className="font-bold">{c.company}</span>
                  {c.overdue_count > 0 && (
                    <StatusBadge label={`${c.overdue_count} Overdue`} tone="terracotta" />
                  )}
                  {c.due_soon_count > 0 && (
                    <StatusBadge label={`${c.due_soon_count} Due ≤7d`} tone="amber" />
                  )}
                </Link>
              ))}
            </div>
          )}
          {summary.oneWeekAlerts && summary.oneWeekAlerts.length > 0 && (
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Item</th>
                    <th>Details</th>
                    <th>Due Date</th>
                    <th className="text-right">Alert</th>
                    <th className="text-right">Notify</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.oneWeekAlerts.map((item) => {
                    const u = urgencyLabel(item.days_remaining);
                    const msg = buildSubscriptionAlertMessage({
                      clientCompany: item.client_company,
                      itemTitle: item.title,
                      kindLabel: item.kind === 'domain' ? 'Domain/Hosting' : item.kind === 'amc' ? 'AMC' : 'Project',
                      dueDate: item.due_date,
                      daysRemaining: item.days_remaining,
                    });
                    return (
                      <tr
                        key={`alert-${item.kind}-${item.id}`}
                        className="cursor-pointer"
                        onClick={() => navigate(`/clients/${item.client_id}`)}
                      >
                        <td className="font-bold">{item.client_company}</td>
                        <td>{item.title}</td>
                        <td>{item.subtitle}</td>
                        <td className="tabular-nums">{formatDate(item.due_date)}</td>
                        <td className="text-right"><StatusBadge label={u.text} tone={u.tone} /></td>
                        <td className="text-right whitespace-nowrap">
                          <a
                            href={buildWhatsAppAlertUrl(msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="win-btn win-btn-sm"
                          >
                            WhatsApp
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-[8px]">
        <div className="lg:col-span-2 space-y-[8px]">
          <section className="win-groupbox space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Upcoming Renewals &amp; Deadlines (Next 30 Days)</span>
              <Link to="/renewals" className="win-btn win-btn-sm">View All</Link>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Type</th>
                    <th>Client</th>
                    <th>Due Date</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.urgentRenewals.length === 0 ? (
                    <tr><td colSpan={5}>No renewals or deadlines due in the next 30 days.</td></tr>
                  ) : (
                    summary.urgentRenewals.map((item) => {
                      const u = urgencyLabel(item.days_remaining);
                      return (
                        <tr
                          key={`${item.kind}-${item.id}`}
                          className="cursor-pointer"
                          onClick={() => navigate(`/clients/${item.client_id}`)}
                        >
                          <td className="font-bold">{item.title}</td>
                          <td>{item.kind}</td>
                          <td>{item.client_company}</td>
                          <td className="tabular-nums">{formatDate(item.due_date)}</td>
                          <td className="text-right"><StatusBadge label={u.text} tone={u.tone} /></td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="win-groupbox space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Pending Payments</span>
              <Link to="/payments" className="win-btn win-btn-sm">Payment Ledger</Link>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Contact</th>
                    <th className="text-right">Total Cost</th>
                    <th className="text-right">Received</th>
                    <th className="text-right">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.clientsWithDues.length === 0 ? (
                    <tr><td colSpan={5}>All client balances are settled.</td></tr>
                  ) : (
                    summary.clientsWithDues.map((c) => (
                      <tr
                        key={c.id}
                        className="cursor-pointer"
                        onClick={() => navigate(`/clients/${c.id}`)}
                      >
                        <td className="font-bold">{c.company}</td>
                        <td>{c.name}</td>
                        <td className="text-right tabular-nums">{formatCurrency(c.total_project_cost)}</td>
                        <td className="text-right tabular-nums text-[#008000] font-bold">+{formatCurrency(c.amount_received)}</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(c.pending_dues)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-[8px]">
          <section className="win-groupbox space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Reminders</span>
              <button type="button" onClick={() => setRemOpen(true)} className="win-btn win-btn-sm">New...</button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th style={{ width: '22px' }}>Done</th>
                    <th>Task</th>
                    <th>Due</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.openReminders.length === 0 ? (
                    <tr><td colSpan={3}>No open reminders.</td></tr>
                  ) : (
                    summary.openReminders.map((rem) => (
                      <tr key={rem.id}>
                        <td>
                          <input
                            type="checkbox"
                            className="cursor-pointer"
                            onChange={(e) => toggleReminder(rem.id, e.target.checked)}
                            aria-label={`Mark "${rem.title}" as done`}
                          />
                        </td>
                        <td>
                          <div className={rem.priority === 'High' ? 'font-bold' : ''}>{rem.title}</div>
                          <div>{rem.client_company || 'General'}</div>
                        </td>
                        <td className="tabular-nums whitespace-nowrap">{formatDate(rem.due_date)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="win-groupbox space-y-[6px]">
            <div className="font-bold">Recent Payments</div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Date</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recentPayments.length === 0 ? (
                    <tr><td colSpan={3}>No payments recorded yet.</td></tr>
                  ) : (
                    summary.recentPayments.map((p) => (
                      <tr
                        key={p.id}
                        className="cursor-pointer"
                        onClick={() => navigate(`/clients/${p.client_id}`)}
                      >
                        <td className="font-bold">{p.client_company}</td>
                        <td className="tabular-nums">{formatDate(p.payment_date)}</td>
                        <td className="text-right tabular-nums font-bold text-[#008000]">+{formatCurrency(p.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      <WinDialog open={remOpen} onClose={() => setRemOpen(false)} title="New Reminder" maxWidth="max-w-[380px]">
        <form onSubmit={submitReminder} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="rem-title" className="w-[92px] shrink-0">Title:</label>
            <input
              id="rem-title"
              type="text"
              required
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Call client about renewal"
              className="win-input flex-1"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="rem-due" className="w-[92px] shrink-0">Due Date:</label>
            <input
              id="rem-due"
              type="date"
              required
              value={remDue}
              onChange={(e) => setRemDue(e.target.value)}
              className="win-input flex-1"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="rem-prio" className="w-[92px] shrink-0">Priority:</label>
            <select
              id="rem-prio"
              value={remPrio}
              onChange={(e) => setRemPrio(e.target.value)}
              className="win-input flex-1"
            >
              <option value="Normal">Normal</option>
              <option value="High">High</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="dash-rem-cp-input" className="w-[92px] shrink-0">Client:</label>
            <ClientPicker
              clients={clients}
              value={remClientId}
              onChange={setRemClientId}
              emptyLabel="General Reminder (No specific client)"
              placeholder="Type client name..."
              id="dash-rem-cp-input"
            />
          </div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setRemOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>
    </>
  );
}

