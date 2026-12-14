import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  buildSubscriptionAlertMessage,
  buildWhatsAppAlertUrl,
  daysUntil,
  formatDate,
  todayIso,
  urgencyLabel,
} from '../lib/format';
import type { AuthUser, Reminder, RenewalItem } from '../lib/types';

interface AlertsSummary {
  urgentRenewals: RenewalItem[];
  urgentRenewalsCount: number;
  oneWeekAlerts?: RenewalItem[];
  oneWeekAlertsCount?: number;
  openReminders: Reminder[];
  openRemindersCount: number;
}

interface Win2kShellProps {
  title: string;
  activeNav: 'dashboard' | 'clients' | 'renewals' | 'payments' | 'expenses' | 'import-export' | 'reports' | 'team';
  statusText: string;
  statusError?: boolean;
  alerts?: AlertsSummary;
  user: AuthUser;
  onLogout: () => void;
  onRefresh?: () => void;
  children: ReactNode;
}

export function Win2kShell({
  title,
  activeNav,
  statusText,
  statusError = false,
  alerts,
  user,
  onLogout,
  onRefresh,
  children,
}: Win2kShellProps) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [navOpen, setNavOpen] = useState(true);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);

  const oneWeekRenewals = alerts?.oneWeekAlerts ?? (alerts?.urgentRenewals ?? []).filter((r) => r.days_remaining <= 7);
  const oneWeekReminders = (alerts?.openReminders ?? []).filter((rem) => daysUntil(rem.due_date) <= 7);
  const alertCount = oneWeekRenewals.length + oneWeekReminders.length;
  const today = formatDate(todayIso());

  const isAllClients =
    location.pathname === '/clients' &&
    searchParams.get('dues') !== '1' &&
    searchParams.get('status') !== 'Active';
  const isActiveClients =
    location.pathname === '/clients' && searchParams.get('status') === 'Active';
  const isPendingDues =
    location.pathname === '/clients' && searchParams.get('dues') === '1';

  useEffect(() => {
    document.title = `${title} — DAVLABS SOLUTIONS ERP`;
  }, [title]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  // Global Win2K dialog keyboard navigation: Enter -> next field, Esc -> prev field / close, Ctrl+A -> Save
  useEffect(() => {
    let skipNextCancel = false;
    const onCancel = (e: Event) => {
      if (skipNextCancel) {
        e.preventDefault();
        skipNextCancel = false;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const form = target.closest('dialog form');
      if (!(form instanceof HTMLFormElement)) return;

      const getFields = () =>
        Array.from(
          form.querySelectorAll<HTMLElement>(
            'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
          )
        ).filter((el) => el.offsetParent !== null);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        form.requestSubmit();
        return;
      }

      if (e.key === 'Escape') {
        const fields = getFields();
        const idx = fields.indexOf(target);
        if (idx > 0) {
          e.preventDefault();
          skipNextCancel = true;
          const prev = fields[idx - 1];
          prev.focus();
          if (
            prev instanceof HTMLInputElement &&
            prev.type !== 'radio' &&
            prev.type !== 'checkbox' &&
            prev.type !== 'date'
          ) {
            prev.select?.();
          }
        }
        return;
      }

      if (e.key !== 'Enter') return;
      const tag = target.tagName.toLowerCase();
      if (tag === 'button') return;
      if (target instanceof HTMLInputElement && (target.type === 'submit' || target.type === 'button')) return;

      if (target instanceof HTMLTextAreaElement) {
        const val = target.value;
        const pos = target.selectionStart ?? val.length;
        const beforeCursor = val.slice(0, pos);
        const currentLine = beforeCursor.split('\n').pop() ?? '';
        const isAtEnd = pos === val.length;
        if (!(isAtEnd && (val.trim() === '' || currentLine.trim() === ''))) {
          return;
        }
      }

      e.preventDefault();
      const fields = getFields();
      const idx = fields.indexOf(target);
      if (idx >= 0 && idx < fields.length - 1) {
        const next = fields[idx + 1];
        next.focus();
        if (
          next instanceof HTMLInputElement &&
          next.type !== 'radio' &&
          next.type !== 'checkbox' &&
          next.type !== 'date'
        ) {
          next.select?.();
        }
      }
    };

    document.addEventListener('cancel', onCancel, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('cancel', onCancel, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#D4D0C8] p-0 m-0 flex">
      <div className="win-raised w-full min-h-screen p-[3px] flex flex-col gap-[2px]">
        {/* 1. Title Bar */}
        <div className="win-titlebar shrink-0">
          <div className="flex items-center gap-[4px] min-w-0">
            <span className="w-[12px] h-[12px] bg-[#FFFFFF] text-[#0A246A] font-bold text-[8px] flex items-center justify-center shrink-0">
              D
            </span>
            <span className="truncate">{user.company_name} — Client Management Suite</span>
          </div>
        </div>

        {/* 2. Toolbar */}
        <div className="h-[31px] px-[3px] py-[2px] flex items-center gap-[3px] shrink-0 overflow-x-auto">
          <Link to="/clients?new=1" className="win-toolbar-btn">New</Link>
          <Link to="/clients" className="win-toolbar-btn">Clients</Link>
          <Link to="/renewals" className="win-toolbar-btn">Renewals</Link>
          <Link to="/payments" className="win-toolbar-btn">Payments</Link>
          <Link to="/expenses" className="win-toolbar-btn">Expenses</Link>
          <Link to="/import-export" className="win-toolbar-btn">Import/Export</Link>
          <Link to="/reports" className="win-toolbar-btn">Reports</Link>
          <Link to="/team" className="win-toolbar-btn">Team</Link>
          <div className="win-sep-v h-[20px] mx-[2px]"></div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAlertsOpen((v) => !v);
            }}
            className="win-toolbar-btn relative"
          >
            Alerts ({alertCount})
          </button>
          <button
            type="button"
            onClick={() => (onRefresh ? onRefresh() : window.location.reload())}
            className="win-toolbar-btn"
          >
            Refresh
          </button>
          <div className="win-sep-v h-[20px] mx-[2px]"></div>
          <Link to="/" className="win-toolbar-btn">Home</Link>
        </div>

        <div className="win-sep-h shrink-0"></div>

        {/* Alerts Popup */}
        {alertsOpen && (
          <div ref={alertsRef} className="relative">
            <div className="absolute right-2 top-0 w-80 sm:w-96 win-raised p-[3px] z-50">
              <div className="win-titlebar">
                <span>Reminders &amp; Alerts ({alertCount})</span>
                <button type="button" onClick={() => setAlertsOpen(false)} className="win-title-btn" aria-label="Close alerts">x</button>
              </div>
              <div className="win-sunken p-[4px] mt-[2px] max-h-64 overflow-y-auto space-y-[2px]">
                {oneWeekRenewals.length === 0 && oneWeekReminders.length === 0 ? (
                  <div className="p-2 text-center">No alerts due within 7 days.</div>
                ) : (
                  <>
                    {oneWeekRenewals.slice(0, 6).map((r) => {
                      const u = urgencyLabel(r.days_remaining);
                      const msg = buildSubscriptionAlertMessage({
                        clientCompany: r.client_company,
                        itemTitle: r.title,
                        kindLabel: r.kind === 'domain' ? 'Domain/Hosting' : r.kind === 'amc' ? 'AMC' : 'Project',
                        dueDate: r.due_date,
                        daysRemaining: r.days_remaining,
                      });
                      return (
                        <div
                          key={`r-${r.kind}-${r.id}`}
                          className="px-[4px] py-[3px] border-b border-[#D4D0C8] flex items-center justify-between gap-2"
                        >
                          <Link
                            to={`/clients/${r.client_id}`}
                            onClick={() => setAlertsOpen(false)}
                            className="flex-1 min-w-0 hover:underline"
                          >
                            <div className="flex justify-between gap-2 font-bold">
                              <span className="truncate">{r.title}</span>
                              <span className="shrink-0">{u.text}</span>
                            </div>
                            <div className="truncate">{r.client_company} — {formatDate(r.due_date)}</div>
                          </Link>
                          <a
                            href={buildWhatsAppAlertUrl(msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="win-btn win-btn-sm shrink-0"
                            title="Send WhatsApp Alert to 7383149649"
                          >
                            WhatsApp
                          </a>
                        </div>
                      );
                    })}
                    {oneWeekReminders.slice(0, 4).map((rem) => {
                      const remDays = daysUntil(rem.due_date);
                      const u = urgencyLabel(remDays);
                      const msg = buildSubscriptionAlertMessage({
                        clientCompany: rem.client_company || 'General',
                        itemTitle: rem.title,
                        kindLabel: 'Reminder',
                        dueDate: rem.due_date,
                        daysRemaining: remDays,
                      });
                      return (
                        <div
                          key={`rem-${rem.id}`}
                          className="px-[4px] py-[3px] border-b border-[#D4D0C8] flex items-center justify-between gap-2"
                        >
                          <Link
                            to={rem.client_id ? `/clients/${rem.client_id}` : '/'}
                            onClick={() => setAlertsOpen(false)}
                            className="flex-1 min-w-0 hover:underline"
                          >
                            <div className="flex justify-between gap-2 font-bold">
                              <span className="truncate">{rem.title}</span>
                              <span className="shrink-0">{u.text}</span>
                            </div>
                            <div className="truncate">{rem.client_company || 'General Reminder'} — {formatDate(rem.due_date)}</div>
                          </Link>
                          <a
                            href={buildWhatsAppAlertUrl(msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="win-btn win-btn-sm shrink-0"
                            title="Send WhatsApp Alert to 7383149649"
                          >
                            WhatsApp
                          </a>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. Main Body: Navigator + MDI Workspace */}
        <div className="flex-1 flex flex-col md:flex-row gap-[2px] min-h-0">
          <aside className="win-raised w-full md:w-[220px] p-[3px] flex flex-col gap-[2px] shrink-0">
            <div className="win-titlebar" style={{ height: '20px' }}>
              <span>Navigator</span>
              <button type="button" onClick={() => setNavOpen((v) => !v)} className="win-title-btn" aria-label="Toggle Navigator">
                x
              </button>
            </div>
            {navOpen && (
              <div className="win-sunken flex-1 p-[5px_4px] space-y-[2px]">
                <div className="flex items-center gap-[5px] h-[22px] px-[2px] font-bold">
                  <span className="inline-flex items-center justify-center w-[10px] h-[10px] border border-[#808080] bg-white text-[9px] leading-none">-</span>
                  <span className="inline-block w-[14px] h-[11px] bg-[#F7D774] border border-[#7A6200]"></span>
                  <span>DAVLABS ERP</span>
                </div>

                <div className="pl-[20px] space-y-[2px]">
                  <Link
                    to="/"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'dashboard' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Overview</span>
                  </Link>
                  <Link
                    to="/clients"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      isAllClients ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Clients</span>
                  </Link>
                  <Link
                    to="/clients?status=Active"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      isActiveClients ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Active Clients</span>
                  </Link>
                  <Link
                    to="/clients?dues=1"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      isPendingDues ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Pending Dues</span>
                  </Link>
                  <Link
                    to="/renewals"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'renewals' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Renewals &amp; Deadlines</span>
                  </Link>
                  <Link
                    to="/payments"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'payments' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Payments &amp; Bills</span>
                  </Link>
                  <Link
                    to="/expenses"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'expenses' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Expenses</span>
                  </Link>
                  <Link
                    to="/import-export"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'import-export' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Import / Export</span>
                  </Link>
                  <Link
                    to="/reports"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'reports' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>P&amp;L Reports &amp; Backup</span>
                  </Link>
                  <Link
                    to="/team"
                    className={`flex items-center gap-[6px] h-[22px] px-[4px] ${
                      activeNav === 'team' ? 'bg-[#0A246A] text-white' : 'hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <span className="inline-block w-[10px] h-[12px] bg-white border border-[#404040] shrink-0"></span>
                    <span>Team &amp; Audit Log</span>
                  </Link>
                </div>
              </div>
            )}
          </aside>

          {/* MDI Workspace */}
          <div className="flex-1 bg-[#808080] win-sunken p-[8px] sm:p-[10px] min-w-0 flex flex-col">
            <div className="win-raised flex-1 p-[3px] flex flex-col gap-[2px] min-w-0">
              <div className="win-titlebar shrink-0">
                <div className="flex items-center gap-[4px] min-w-0">
                  <span className="w-[10px] h-[10px] bg-[#FFFFFF] border border-[#404040] shrink-0"></span>
                  <span className="truncate">{title}</span>
                </div>
              </div>

              <main className="flex-1 p-[8px] bg-[#D4D0C8] overflow-x-auto">
                {children}
              </main>
            </div>
          </div>
        </div>

        {/* 4. Status Bar */}
        <footer className="h-[24px] flex items-center gap-[2px] shrink-0">
          <div className={`win-status-panel flex-1 h-full px-[5px] flex items-center truncate ${statusError ? 'font-bold' : ''}`}>
            {statusText}
          </div>
          <div className="win-status-panel h-full px-[8px] flex items-center shrink-0 hidden sm:flex">
            User: {user.username}
          </div>
          <div className="win-status-panel h-full px-[8px] flex items-center shrink-0 hidden sm:flex">
            {user.company_name}
          </div>
          <div className="win-status-panel h-full px-[8px] flex items-center shrink-0 tabular-nums">
            {today}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="win-btn h-full px-[10px] flex items-center shrink-0"
            title="Sign out or switch company"
          >
            Logout
          </button>
        </footer>
      </div>
    </div>
  );
}

