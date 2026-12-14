import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Win2kShell } from './components/Win2kShell';
import { apiRequest } from './lib/api';
import type { AuthUser, Reminder, RenewalItem } from './lib/types';
import { ClientProfilePage } from './pages/ClientProfilePage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ImportExportPage } from './pages/ImportExportPage';
import { LoginPage } from './pages/LoginPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { RenewalsPage } from './pages/RenewalsPage';
import { ReportsPage } from './pages/ReportsPage';
import { TeamPage } from './pages/TeamPage';

interface AlertsState {
  urgentRenewals: RenewalItem[];
  urgentRenewalsCount: number;
  oneWeekAlerts?: RenewalItem[];
  oneWeekAlertsCount?: number;
  openReminders: Reminder[];
  openRemindersCount: number;
}

export function App() {
  const location = useLocation();
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [statusText, setStatusText] = useState('Ready');
  const [statusError, setStatusError] = useState(false);
  const [alerts, setAlerts] = useState<AlertsState | undefined>(undefined);
  const [profileTitle, setProfileTitle] = useState('Client Profile');
  const [refreshKey, setRefreshKey] = useState(0);

  function setStatus(msg: string, isErr = false) {
    setStatusText((isErr ? 'Error: ' : '') + msg);
    setStatusError(isErr);
  }

  useEffect(() => {
    apiRequest<{ user: AuthUser | null }>('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ summary: AlertsState }>('/api/dashboard')
      .then((d) => setAlerts(d.summary))
      .catch(() => {});
  }, [refreshKey, user]);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', 'POST');
    } catch {
      // ignore network errors on logout
    }
    setUser(null);
    setAlerts(undefined);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen w-full bg-[#3A6EA5] flex items-center justify-center">
        <div className="win-raised px-[18px] py-[10px] font-bold text-[12px]">
          Loading DAVLABS ERP...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSuccess={(u) => {
          setUser(u);
          setRefreshKey((k) => k + 1);
        }}
      />
    );
  }

  const activeNav: 'dashboard' | 'clients' | 'renewals' | 'payments' | 'expenses' | 'import-export' | 'reports' | 'team' =
    location.pathname.startsWith('/clients')
      ? 'clients'
      : location.pathname.startsWith('/renewals')
        ? 'renewals'
        : location.pathname.startsWith('/payments')
          ? 'payments'
          : location.pathname.startsWith('/expenses')
            ? 'expenses'
            : location.pathname.startsWith('/import-export')
              ? 'import-export'
              : location.pathname.startsWith('/reports')
                ? 'reports'
                : location.pathname.startsWith('/team')
                  ? 'team'
                  : 'dashboard';

  const pageTitle =
    activeNav === 'dashboard'
      ? 'Overview'
      : activeNav === 'renewals'
        ? 'Renewals & Deadlines'
        : activeNav === 'payments'
          ? 'Payments & Outstanding'
          : activeNav === 'expenses'
            ? 'Expenses & Net Profit'
            : activeNav === 'import-export'
              ? 'Import / Export (Excel & PDF)'
              : activeNav === 'reports'
                ? 'P&L Reports & Backup'
                : activeNav === 'team'
                  ? 'Team, Roles & Audit Log'
                  : /^\/clients\/\d+/.test(location.pathname)
                    ? profileTitle
                    : 'Clients';

  return (
    <Win2kShell
      title={pageTitle}
      activeNav={activeNav}
      statusText={statusText}
      statusError={statusError}
      alerts={alerts}
      user={user}
      onLogout={handleLogout}
      onRefresh={() => setRefreshKey((k) => k + 1)}
    >
      <Routes>
        <Route
          path="/"
          element={
            <DashboardPage
              onStatus={setStatus}
              onAlerts={setAlerts}
              refreshKey={refreshKey}
            />
          }
        />
        <Route
          path="/clients"
          element={<ClientsPage onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/clients/:id"
          element={
            <ClientProfilePage
              onStatus={setStatus}
              onTitleChange={setProfileTitle}
              refreshKey={refreshKey}
            />
          }
        />
        <Route
          path="/renewals"
          element={<RenewalsPage onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/payments"
          element={<PaymentsPage onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/expenses"
          element={<ExpensesPage onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/import-export"
          element={<ImportExportPage onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/reports"
          element={<ReportsPage user={user} onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route
          path="/team"
          element={<TeamPage user={user} onStatus={setStatus} refreshKey={refreshKey} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Win2kShell>
  );
}

