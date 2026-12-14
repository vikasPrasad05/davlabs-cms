import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { QuoteDialog } from '../components/QuoteDialog';
import { StatusBadge } from '../components/StatusBadge';
import { WinDialog } from '../components/WinDialog';
import { apiRequest } from '../lib/api';
import {
  addMonthsToDateIso,
  addYearsToDateIso,
  buildSubscriptionAlertMessage,
  buildWhatsAppAlertUrl,
  daysUntil,
  formatCurrency,
  formatDate,
  todayIso,
  urgencyLabel,
} from '../lib/format';
import type {
  AmcBillingCycle,
  AmcContract,
  ClientCredential,
  ClientWithStats,
  CredentialCategory,
  DomainHosting,
  Expense,
  ExpenseCategory,
  Payment,
  Project,
  QuoteBillRecord,
  Reminder,
  ServiceRecord,
} from '../lib/types';

interface ProfileData {
  client: ClientWithStats;
  projects: Project[];
  services: ServiceRecord[];
  amcs: AmcContract[];
  domains: DomainHosting[];
  payments: Payment[];
  reminders: Reminder[];
  expenses: Expense[];
  quotesBills: QuoteBillRecord[];
  credentials: ClientCredential[];
}

type TabKey = 'projects' | 'services' | 'amc' | 'domains' | 'payments' | 'expenses' | 'reminders' | 'quotes' | 'credentials';

interface ClientProfilePageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  onTitleChange: (title: string) => void;
  refreshKey: number;
}

export function ClientProfilePage({ onStatus, onTitleChange, refreshKey }: ClientProfilePageProps) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const today = todayIso();

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('projects');

  // Dialog states
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [cForm, setCForm] = useState({ company: '', name: '', phone: '', whatsapp: '', email: '', status: 'Active', services_summary: '', address: '', notes: '' });

  const [projOpen, setProjOpen] = useState(false);
  const [projForm, setProjForm] = useState({ id: '', name: '', description: '', status: 'In Progress', progress: '0', cost: '0', start_date: '', deadline: '' });
  const [quoteProject, setQuoteProject] = useState<Project | null>(null);

  const [svcOpen, setSvcOpen] = useState(false);
  const [svcForm, setSvcForm] = useState({ id: '', service_name: '', category: 'Development', service_date: today, status: 'Completed', notes: '' });

  const [amcOpen, setAmcOpen] = useState(false);
  const [amcForm, setAmcForm] = useState({ id: '', plan_name: '', billing_cycle: 'Yearly' as AmcBillingCycle, status: 'Active', start_date: '', expiry_date: '', annual_fee: '0', covered_services: '', notes: '' });
  const [billAmc, setBillAmc] = useState<AmcContract | null>(null);

  const [domOpen, setDomOpen] = useState(false);
  const [domForm, setDomForm] = useState({ id: '', type: 'Domain', domain_name: '', provider: '', plan_details: '', start_date: '', duration_years: '1', expiry_date: '', renewal_cost: '0', auto_renew: false });

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ id: '', status: 'Received', total_cost: '0', amount: '', payment_date: today, method: 'UPI', project_id: '', reference: '', notes: '' });
  const [editingPayOrigAmt, setEditingPayOrigAmt] = useState(0);

  const [remOpen, setRemOpen] = useState(false);
  const [remForm, setRemForm] = useState({ title: '', due_date: today, priority: 'Normal', notes: '' });

  const [expOpen, setExpOpen] = useState(false);
  const [expForm, setExpForm] = useState({ id: '', category: 'Domain' as ExpenseCategory, title: '', amount: '', expense_date: today, notes: '' });

  const [credOpen, setCredOpen] = useState(false);
  const [credForm, setCredForm] = useState({
    id: '',
    label: '',
    category: 'Hosting' as CredentialCategory,
    url: '',
    username: '',
    password: '',
    notes: '',
  });
  const [revealedCredIds, setRevealedCredIds] = useState<Record<number, boolean>>({});

  async function load() {
    if (!id) return;
    try {
      const data = await apiRequest<ProfileData>(`/api/clients/${id}`);
      setProfile(data);
      onTitleChange(`${data.client.company} — Client Profile`);
    } catch {
      navigate('/clients');
    }
  }

  useEffect(() => {
    load();
  }, [id, refreshKey]);

  useEffect(() => {
    const h = location.hash.replace('#', '') as TabKey;
    if (['projects', 'services', 'amc', 'domains', 'payments', 'expenses', 'reminders'].includes(h)) {
      setActiveTab(h);
    }
  }, [location.hash]);

  function switchTab(tab: TabKey) {
    setActiveTab(tab);
    window.history.replaceState(null, '', `#${tab}`);
  }

  if (!profile) {
    return <div className="win-groupbox">Loading client profile...</div>;
  }

  const { client, projects, services, amcs, domains, payments, reminders, expenses, quotesBills = [], credentials = [] } = profile;
  const baseReceived = payForm.id ? Math.max(0, client.amount_received - editingPayOrigAmt) : client.amount_received;
  const livePending = Math.max(0, Number(payForm.total_cost || 0) - (baseReceived + Number(payForm.amount || 0)));

  async function deleteItem(url: string, label: string) {
    if (!confirm(`Delete "${label}"?`)) return;
    try {
      await apiRequest(url, 'DELETE');
      onStatus('Deleted.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitEditClient(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest(`/api/clients/${client.id}`, 'PATCH', cForm);
      setEditClientOpen(false);
      onStatus('Client updated.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function deleteClient() {
    if (!confirm(`Delete "${client.company}" and ALL its projects, payments, and records?`)) return;
    try {
      await apiRequest(`/api/clients/${client.id}`, 'DELETE');
      navigate('/clients');
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitProject(e: FormEvent) {
    e.preventDefault();
    try {
      const url = projForm.id ? `/api/projects/${projForm.id}` : '/api/projects';
      await apiRequest(url, projForm.id ? 'PATCH' : 'POST', { ...projForm, client_id: client.id });
      setProjOpen(false);
      onStatus(projForm.id ? 'Project updated.' : 'Project added.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitService(e: FormEvent) {
    e.preventDefault();
    try {
      const url = svcForm.id ? `/api/services/${svcForm.id}` : '/api/services';
      await apiRequest(url, svcForm.id ? 'PATCH' : 'POST', { ...svcForm, client_id: client.id });
      setSvcOpen(false);
      onStatus(svcForm.id ? 'Service updated.' : 'Service logged.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitAmc(e: FormEvent) {
    e.preventDefault();
    try {
      const url = amcForm.id ? `/api/amc/${amcForm.id}` : '/api/amc';
      await apiRequest(url, amcForm.id ? 'PATCH' : 'POST', { ...amcForm, client_id: client.id });
      setAmcOpen(false);
      onStatus(amcForm.id ? 'AMC updated.' : 'AMC added.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitDomain(e: FormEvent) {
    e.preventDefault();
    try {
      const url = domForm.id ? `/api/domains/${domForm.id}` : '/api/domains';
      await apiRequest(url, domForm.id ? 'PATCH' : 'POST', {
        ...domForm,
        auto_renew: domForm.auto_renew ? 1 : 0,
        client_id: client.id,
      });
      setDomOpen(false);
      onStatus(domForm.id ? 'Record updated.' : 'Record added.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault();
    try {
      const url = payForm.id ? `/api/payments/${payForm.id}` : '/api/payments';
      await apiRequest(url, payForm.id ? 'PATCH' : 'POST', { ...payForm, client_id: client.id });
      setPayOpen(false);
      onStatus(payForm.id ? 'Payment updated.' : 'Payment recorded.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function markPaid(payId: number) {
    if (!confirm('Mark this pending payment as Paid today?')) return;
    try {
      await apiRequest(`/api/payments/${payId}`, 'PATCH', { mark_paid: true, payment_date: today, method: 'UPI' });
      onStatus('Marked as paid.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitReminder(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/reminders', 'POST', { ...remForm, client_id: client.id });
      setRemOpen(false);
      setRemForm({ title: '', due_date: today, priority: 'Normal', notes: '' });
      onStatus('Reminder added.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function submitExpense(e: FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        client_id: client.id,
        project_id: null,
        category: expForm.category,
        title: expForm.title.trim(),
        amount: Number(expForm.amount),
        expense_date: expForm.expense_date || today,
        notes: expForm.notes.trim(),
      };
      if (expForm.id) {
        await apiRequest(`/api/expenses/${expForm.id}`, 'PATCH', payload);
        onStatus('Expense updated.');
      } else {
        await apiRequest('/api/expenses', 'POST', payload);
        onStatus('Expense recorded.');
      }
      setExpOpen(false);
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function toggleReminder(remId: number, checked: boolean) {
    try {
      await apiRequest(`/api/reminders/${remId}`, 'PATCH', { is_done: checked ? 1 : 0 });
      onStatus('Reminder updated.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  function openAddPayment() {
    setEditingPayOrigAmt(0);
    setPayForm({
      id: '',
      status: 'Received',
      total_cost: String(client.total_project_cost),
      amount: '',
      payment_date: today,
      method: 'UPI',
      project_id: '',
      reference: '',
      notes: '',
    });
    setPayOpen(true);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-[6px] mb-[8px]">
        <Link to="/clients" className="win-btn">&lt; Back to Clients</Link>
        <div className="flex items-center gap-[6px]">
          <button
            type="button"
            onClick={() => {
              setCForm({
                company: client.company,
                name: client.name,
                phone: client.phone,
                whatsapp: client.whatsapp,
                email: client.email,
                status: client.status,
                services_summary: client.services_summary,
                address: client.address,
                notes: client.notes,
              });
              setEditClientOpen(true);
            }}
            className="win-btn"
          >
            Edit Client...
          </button>
          <button type="button" onClick={deleteClient} className="win-btn">Delete Client</button>
        </div>
      </div>

      {(client.overdue_count > 0 || client.due_soon_count > 0) && (() => {
        const urgentDom = domains.find((d) => daysUntil(d.expiry_date) <= 7);
        const urgentAmc = amcs.find((a) => a.status === 'Expired' || (a.expiry_date && daysUntil(a.expiry_date) <= 7));
        const alertMsg = urgentDom
          ? buildSubscriptionAlertMessage({
              clientCompany: client.company,
              itemTitle: urgentDom.domain_name,
              kindLabel: urgentDom.type,
              dueDate: urgentDom.expiry_date,
              daysRemaining: daysUntil(urgentDom.expiry_date),
            })
          : urgentAmc
            ? buildSubscriptionAlertMessage({
                clientCompany: client.company,
                itemTitle: urgentAmc.plan_name,
                kindLabel: 'AMC',
                dueDate: urgentAmc.expiry_date,
                daysRemaining: urgentAmc.expiry_date ? daysUntil(urgentAmc.expiry_date) : -1,
              })
            : `Alert: ${client.company} ke ${client.overdue_count} overdue aur ${client.due_soon_count} upcoming (≤7d) renewals hain.`;

        return (
          <div className="win-groupbox mb-[8px] border-[#800000] bg-[#fff5f5]">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <div className="flex flex-wrap items-center gap-[6px]">
                <span className="font-bold text-[#800000]">Renewal / Overdue Alert:</span>
                {client.overdue_count > 0 && (
                  <StatusBadge label={`${client.overdue_count} Overdue`} tone="terracotta" />
                )}
                {client.due_soon_count > 0 && (
                  <StatusBadge label={`${client.due_soon_count} Expiring within 7 days`} tone="amber" />
                )}
                <span className="text-[11px]">{alertMsg}</span>
              </div>
              <a
                href={buildWhatsAppAlertUrl(alertMsg)}
                target="_blank"
                rel="noopener noreferrer"
                className="win-btn win-btn-sm"
              >
                WhatsApp Alert (7383149649)
              </a>
            </div>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-[8px] mb-[8px]">
        <div className="lg:col-span-2 win-groupbox space-y-[4px]">
          <div className="font-bold border-b border-[#808080] pb-[3px] flex items-center justify-between">
            <span>{client.company}</span>
            <span>Status: <StatusBadge label={client.status} /> | AMC: {client.amc_status}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-[18px] gap-y-[3px] pt-[2px]">
            <div className="flex gap-[6px]"><span className="w-[84px] shrink-0">Contact:</span><strong>{client.name}</strong></div>
            <div className="flex gap-[6px]"><span className="w-[84px] shrink-0">Phone:</span><span className="tabular-nums">{client.phone || '—'}</span></div>
            <div className="flex gap-[6px]"><span className="w-[84px] shrink-0">WhatsApp:</span><span className="tabular-nums">{client.whatsapp || '—'}</span></div>
            <div className="flex gap-[6px]"><span className="w-[84px] shrink-0">Email:</span><span>{client.email || '—'}</span></div>
            <div className="flex gap-[6px] sm:col-span-2"><span className="w-[84px] shrink-0">Address:</span><span>{client.address || '—'}</span></div>
            <div className="flex gap-[6px] sm:col-span-2"><span className="w-[84px] shrink-0">Services:</span><span>{client.services_summary || '—'}</span></div>
            {client.notes && (
              <div className="flex gap-[6px] sm:col-span-2"><span className="w-[84px] shrink-0">Notes:</span><span>{client.notes}</span></div>
            )}
          </div>
        </div>

        <div className="win-groupbox flex flex-col justify-between gap-[6px]">
          <div className="space-y-[3px]">
            <div className="font-bold border-b border-[#808080] pb-[3px]">Financial Summary</div>
            <div className="flex justify-between pt-[2px]">
              <span>Total Project Cost:</span>
              <span className="tabular-nums font-bold">{formatCurrency(client.total_project_cost)}</span>
            </div>
            <div className="flex justify-between">
              <span>Amount Received:</span>
              <span className="tabular-nums font-bold text-[#008000]">+{formatCurrency(client.amount_received)}</span>
            </div>
            {client.amc_outstanding > 0 && (
              <div className="flex justify-between">
                <span>AMC Due (Expired):</span>
                <span className="tabular-nums font-bold">+{formatCurrency(client.amc_outstanding)}</span>
              </div>
            )}
            <div className="win-sep-h my-[3px]"></div>
            <div className="flex justify-between font-bold">
              <span>Pending Dues:</span>
              <span className="tabular-nums">{client.pending_dues > 0 ? formatCurrency(client.pending_dues) : 'Settled'}</span>
            </div>
            <div className="flex justify-between">
              <span>Total Expenses:</span>
              <span className="tabular-nums font-bold text-[#800000]">-{formatCurrency(client.total_expenses)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Net Profit:</span>
              <span className={`tabular-nums ${client.net_profit >= 0 ? 'text-[#008000]' : 'text-[#800000]'}`}>
                {formatCurrency(client.net_profit)}
              </span>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={openAddPayment} className="win-btn win-btn-default">
              Record Payment...
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-end gap-[2px] pl-[2px]">
        <button type="button" onClick={() => switchTab('projects')} className={`win-tab ${activeTab === 'projects' ? 'win-tab-active' : ''}`}>
          Projects ({projects.length})
        </button>
        <button type="button" onClick={() => switchTab('services')} className={`win-tab ${activeTab === 'services' ? 'win-tab-active' : ''}`}>
          Service History ({services.length})
        </button>
        <button type="button" onClick={() => switchTab('amc')} className={`win-tab ${activeTab === 'amc' ? 'win-tab-active' : ''}`}>
          AMC Plan ({amcs.length})
        </button>
        <button type="button" onClick={() => switchTab('domains')} className={`win-tab ${activeTab === 'domains' ? 'win-tab-active' : ''}`}>
          Domains &amp; Hosting ({domains.length})
        </button>
        <button type="button" onClick={() => switchTab('payments')} className={`win-tab ${activeTab === 'payments' ? 'win-tab-active' : ''}`}>
          Payments ({payments.length})
        </button>
        <button type="button" onClick={() => switchTab('expenses')} className={`win-tab ${activeTab === 'expenses' ? 'win-tab-active' : ''}`}>
          Expenses ({expenses.length})
        </button>
        <button type="button" onClick={() => switchTab('reminders')} className={`win-tab ${activeTab === 'reminders' ? 'win-tab-active' : ''}`}>
          Reminders ({reminders.filter((r) => !r.is_done).length})
        </button>
        <button type="button" onClick={() => switchTab('quotes')} className={`win-tab ${activeTab === 'quotes' ? 'win-tab-active' : ''}`}>
          Quotes &amp; Bills ({quotesBills.length})
        </button>
        <button type="button" onClick={() => switchTab('credentials')} className={`win-tab ${activeTab === 'credentials' ? 'win-tab-active' : ''}`}>
          Credentials Vault ({credentials.length})
        </button>
      </div>

      <div className="win-raised p-[8px]">
        {activeTab === 'projects' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Projects &amp; Progress</span>
              <button
                type="button"
                onClick={() => {
                  setProjForm({ id: '', name: '', description: '', status: 'In Progress', progress: '0', cost: '0', start_date: '', deadline: '' });
                  setProjOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                New Project...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Project Name</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th className="text-right">Progress</th>
                    <th className="text-right">Cost</th>
                    <th>Start</th>
                    <th>Deadline</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.length === 0 ? (
                    <tr><td colSpan={8}>No projects added yet.</td></tr>
                  ) : (
                    projects.map((p) => (
                      <tr key={p.id}>
                        <td className="font-bold">{p.name}</td>
                        <td>{p.description || '—'}</td>
                        <td><StatusBadge label={p.status} /></td>
                        <td className="text-right tabular-nums">{p.progress}%</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(p.cost)}</td>
                        <td className="tabular-nums">{formatDate(p.start_date)}</td>
                        <td className="tabular-nums">{formatDate(p.deadline)}</td>
                        <td className="w-[1%] whitespace-nowrap" style={{ padding: '4px 6px' }}>
                          <div className="inline-flex items-center gap-[4px]">
                            <button
                              type="button"
                              onClick={() => setQuoteProject(p)}
                              className="win-btn win-btn-sm"
                            >
                              Gen-Quote
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProjForm({
                                  id: String(p.id),
                                  name: p.name,
                                  description: p.description,
                                  status: p.status,
                                  progress: String(p.progress),
                                  cost: String(p.cost),
                                  start_date: p.start_date,
                                  deadline: p.deadline,
                                });
                                setProjOpen(true);
                              }}
                              className="win-btn win-btn-sm"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => deleteItem(`/api/projects/${p.id}`, p.name)} className="win-btn win-btn-sm">Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'services' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Complete Service History</span>
              <button
                type="button"
                onClick={() => {
                  setSvcForm({ id: '', service_name: '', category: 'Development', service_date: today, status: 'Completed', notes: '' });
                  setSvcOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                Log Service...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Service</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {services.length === 0 ? (
                    <tr><td colSpan={6}>No service history logged yet.</td></tr>
                  ) : (
                    services.map((s) => (
                      <tr key={s.id}>
                        <td className="tabular-nums">{formatDate(s.service_date)}</td>
                        <td className="font-bold">{s.service_name}</td>
                        <td>{s.category}</td>
                        <td><StatusBadge label={s.status} /></td>
                        <td>{s.notes || '—'}</td>
                        <td className="w-[1%] whitespace-nowrap" style={{ padding: '4px 6px' }}>
                          <div className="inline-flex items-center gap-[4px]">
                            <button
                              type="button"
                              onClick={() => {
                                setSvcForm({
                                  id: String(s.id),
                                  service_name: s.service_name,
                                  category: s.category,
                                  service_date: s.service_date,
                                  status: s.status,
                                  notes: s.notes,
                                });
                                setSvcOpen(true);
                              }}
                              className="win-btn win-btn-sm"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => deleteItem(`/api/services/${s.id}`, s.service_name)} className="win-btn win-btn-sm">Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'amc' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Annual Maintenance Contracts (AMC)</span>
              <button
                type="button"
                onClick={() => {
                  setAmcForm({
                    id: '',
                    plan_name: '',
                    billing_cycle: 'Yearly',
                    status: 'Active',
                    start_date: today,
                    expiry_date: addMonthsToDateIso(today, 12),
                    annual_fee: '0',
                    covered_services: '',
                    notes: '',
                  });
                  setAmcOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                New AMC...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Plan Name</th>
                    <th>Cycle</th>
                    <th>Status</th>
                    <th>Start Date</th>
                    <th>Expiry / Next Cycle</th>
                    <th className="text-right">Fee</th>
                    <th>Covered Services</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {amcs.length === 0 ? (
                    <tr><td colSpan={8}>No AMC contract on file.</td></tr>
                  ) : (
                    amcs.map((a) => {
                      const days = a.expiry_date ? daysUntil(a.expiry_date) : null;
                      const u = days !== null ? urgencyLabel(days) : null;
                      return (
                        <tr key={a.id}>
                          <td className="font-bold">{a.plan_name}</td>
                          <td>{a.billing_cycle || 'Yearly'}</td>
                          <td><StatusBadge label={a.status} /></td>
                          <td className="tabular-nums">{formatDate(a.start_date)}</td>
                          <td className="tabular-nums">{formatDate(a.expiry_date)} {u ? `(${u.text})` : ''}</td>
                          <td className="text-right tabular-nums font-bold">{formatCurrency(a.annual_fee)}</td>
                          <td>{a.covered_services.replaceAll('\n', ', ') || '—'}</td>
                          <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                            <div className="inline-flex items-center justify-end gap-[6px]">
                              <button
                                type="button"
                                onClick={() => setBillAmc(a)}
                                className="win-btn win-btn-sm"
                              >
                                Gen-bill
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAmcForm({
                                    id: String(a.id),
                                    plan_name: a.plan_name,
                                    billing_cycle: (a.billing_cycle || 'Yearly') as AmcBillingCycle,
                                    status: a.status,
                                    start_date: a.start_date,
                                    expiry_date: a.expiry_date,
                                    annual_fee: String(a.annual_fee),
                                    covered_services: a.covered_services,
                                    notes: a.notes,
                                  });
                                  setAmcOpen(true);
                                }}
                                className="win-btn win-btn-sm"
                              >
                                Edit
                              </button>
                              <button type="button" onClick={() => deleteItem(`/api/amc/${a.id}`, a.plan_name)} className="win-btn win-btn-sm">Delete</button>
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
        )}

        {activeTab === 'domains' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Domains &amp; Hosting</span>
              <button
                type="button"
                onClick={() => {
                  setDomForm({
                    id: '',
                    type: 'Domain',
                    domain_name: '',
                    provider: '',
                    plan_details: '',
                    start_date: today,
                    duration_years: '1',
                    expiry_date: addYearsToDateIso(today, 1),
                    renewal_cost: '0',
                    auto_renew: false,
                  });
                  setDomOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                New Domain / Hosting...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Domain / Asset</th>
                    <th>Type</th>
                    <th>Provider</th>
                    <th>Start Date</th>
                    <th>Years</th>
                    <th>Expiry Date</th>
                    <th>Status</th>
                    <th className="text-right">Cost</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {domains.length === 0 ? (
                    <tr><td colSpan={9}>No domains or hosting records added yet.</td></tr>
                  ) : (
                    domains.map((d) => {
                      const u = urgencyLabel(daysUntil(d.expiry_date));
                      const yrs = d.duration_years || 1;
                      return (
                        <tr key={d.id}>
                          <td className="font-bold">{d.domain_name}</td>
                          <td>{d.type}</td>
                          <td>{d.provider || '—'}</td>
                          <td className="tabular-nums">{formatDate(d.start_date)}</td>
                          <td className="tabular-nums">{yrs} {yrs === 1 ? 'Yr' : 'Yrs'}</td>
                          <td className="tabular-nums">{formatDate(d.expiry_date)}</td>
                          <td><StatusBadge label={u.text} tone={u.tone} /></td>
                          <td className="text-right tabular-nums font-bold">{formatCurrency(d.renewal_cost)}</td>
                          <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                            <div className="inline-flex items-center justify-end gap-[6px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setDomForm({
                                    id: String(d.id),
                                    type: d.type,
                                    domain_name: d.domain_name,
                                    provider: d.provider,
                                    plan_details: d.plan_details,
                                    start_date: d.start_date || '',
                                    duration_years: String(d.duration_years || 1),
                                    expiry_date: d.expiry_date,
                                    renewal_cost: String(d.renewal_cost),
                                    auto_renew: Boolean(d.auto_renew),
                                  });
                                  setDomOpen(true);
                                }}
                                className="win-btn win-btn-sm"
                              >
                                Edit
                              </button>
                              <button type="button" onClick={() => deleteItem(`/api/domains/${d.id}`, d.domain_name)} className="win-btn win-btn-sm">Delete</button>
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
        )}

        {activeTab === 'payments' && (
          <section className="space-y-[6px]">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <span className="font-bold">Payment History &amp; Pending Dues</span>
              <button type="button" onClick={openAddPayment} className="win-btn win-btn-sm">Record Payment...</button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Date / Due Date</th>
                    <th>Project</th>
                    <th>Status</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Notes</th>
                    <th className="text-right">Amount</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr><td colSpan={8}>No payments recorded yet.</td></tr>
                  ) : (
                    payments.map((pay) => {
                      const isPending = pay.status === 'Pending';
                      return (
                        <tr key={pay.id}>
                          <td className="tabular-nums">
                            {isPending ? (pay.due_date ? `Due ${formatDate(pay.due_date)}` : 'Pending') : formatDate(pay.payment_date)}
                          </td>
                          <td>{pay.project_name || 'General / Account'}</td>
                          <td><StatusBadge label={pay.status || 'Received'} tone={isPending ? 'amber' : 'green'} /></td>
                          <td>{isPending ? '—' : pay.method}</td>
                          <td>{pay.reference || '—'}</td>
                          <td>{pay.notes || '—'}</td>
                          <td className={`text-right tabular-nums font-bold ${isPending ? 'text-[#800000]' : 'text-[#008000]'}`}>
                            {isPending ? `-${formatCurrency(pay.amount)}` : `+${formatCurrency(pay.amount)}`}
                          </td>
                          <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                            <div className="inline-flex items-center justify-end gap-[6px]">
                              {isPending && (
                                <button type="button" onClick={() => markPaid(pay.id)} className="win-btn win-btn-sm">Mark Paid</button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPayOrigAmt(pay.status === 'Received' ? Number(pay.amount || 0) : 0);
                                  setPayForm({
                                    id: String(pay.id),
                                    status: pay.status || 'Received',
                                    total_cost: String(client.total_project_cost),
                                    amount: String(pay.amount || 0),
                                    payment_date: pay.payment_date || pay.due_date || today,
                                    method: pay.method || 'UPI',
                                    project_id: pay.project_id ? String(pay.project_id) : '',
                                    reference: pay.reference || '',
                                    notes: pay.notes || '',
                                  });
                                  setPayOpen(true);
                                }}
                                className="win-btn win-btn-sm"
                              >
                                Edit
                              </button>
                              <button type="button" onClick={() => deleteItem(`/api/payments/${pay.id}`, `payment of ${formatCurrency(pay.amount)}`)} className="win-btn win-btn-sm">Delete</button>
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
        )}

        {activeTab === 'reminders' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Client Reminders</span>
              <button type="button" onClick={() => setRemOpen(true)} className="win-btn win-btn-sm">New Reminder...</button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th style={{ width: '30px' }}>Done</th>
                    <th>Title</th>
                    <th>Due Date</th>
                    <th>Priority</th>
                    <th>Notes</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reminders.length === 0 ? (
                    <tr><td colSpan={6}>No reminders for this client.</td></tr>
                  ) : (
                    reminders.map((rem) => (
                      <tr key={rem.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(rem.is_done)}
                            onChange={(e) => toggleReminder(rem.id, e.target.checked)}
                            className="cursor-pointer"
                          />
                        </td>
                        <td className={rem.is_done ? 'line-through' : 'font-bold'}>{rem.title}</td>
                        <td className="tabular-nums">{formatDate(rem.due_date)}</td>
                        <td><StatusBadge label={rem.priority} /></td>
                        <td>{rem.notes || '—'}</td>
                        <td className="text-right">
                          <button type="button" onClick={() => deleteItem(`/api/reminders/${rem.id}`, rem.title)} className="win-btn win-btn-sm">Delete</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'expenses' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">
                Client Expenses (<span className="text-[#800000]">-{formatCurrency(client.total_expenses)}</span>) • Net Profit:{' '}
                <span className={client.net_profit >= 0 ? 'text-[#008000]' : 'text-[#800000]'}>
                  {formatCurrency(client.net_profit)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setExpForm({ id: '', category: 'Domain', title: '', amount: '', expense_date: today, notes: '' });
                  setExpOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                Add Expense...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Title</th>
                    <th className="text-right">Amount</th>
                    <th>Notes</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.length === 0 ? (
                    <tr><td colSpan={6}>No expenses recorded for this client yet.</td></tr>
                  ) : (
                    expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="tabular-nums">{formatDate(exp.expense_date)}</td>
                        <td>{exp.category}</td>
                        <td className="font-bold">{exp.title}</td>
                        <td className="text-right tabular-nums font-bold text-[#800000]">-{formatCurrency(exp.amount)}</td>
                        <td>{exp.notes || '—'}</td>
                        <td className="w-[1%] whitespace-nowrap" style={{ padding: '4px 6px' }}>
                          <div className="inline-flex items-center gap-[4px]">
                            <button
                              type="button"
                              onClick={() => {
                                setExpForm({
                                  id: String(exp.id),
                                  category: exp.category,
                                  title: exp.title,
                                  amount: String(exp.amount),
                                  expense_date: exp.expense_date || today,
                                  notes: exp.notes || '',
                                });
                                setExpOpen(true);
                              }}
                              className="win-btn win-btn-sm"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => deleteItem(`/api/expenses/${exp.id}`, exp.title)} className="win-btn win-btn-sm">
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'quotes' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Saved Quotations &amp; Bills History</span>
              <span className="text-[11px] text-[#404040]">
                Use &quot;Save to History&quot; inside Gen-Quote or Gen-bill to track here.
              </span>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Doc #</th>
                    <th>Type</th>
                    <th>Date</th>
                    <th>Valid / Due</th>
                    <th>Subject</th>
                    <th className="text-right">Total</th>
                    <th>Status</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {quotesBills.length === 0 ? (
                    <tr><td colSpan={8}>No saved quotations or bills yet.</td></tr>
                  ) : (
                    quotesBills.map((qb) => (
                      <tr key={qb.id}>
                        <td className="font-bold tabular-nums">{qb.doc_no}</td>
                        <td>{qb.doc_type === 'amc-bill' ? 'AMC Bill' : 'Quotation'}</td>
                        <td className="tabular-nums">{formatDate(qb.doc_date)}</td>
                        <td className="tabular-nums">{formatDate(qb.due_date)}</td>
                        <td>{qb.subject || '—'}</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(qb.grand_total)}</td>
                        <td>
                          <select
                            value={qb.status}
                            onChange={async (e) => {
                              try {
                                await apiRequest(`/api/quotes/${qb.id}`, 'PATCH', { status: e.target.value });
                                onStatus(`Updated ${qb.doc_no} status to ${e.target.value}.`);
                                await load();
                              } catch (err) {
                                onStatus((err as Error).message, true);
                              }
                            }}
                            className="win-select"
                          >
                            <option value="Draft">Draft</option>
                            <option value="Sent">Sent</option>
                            <option value="Accepted">Accepted</option>
                            <option value="Paid">Paid</option>
                          </select>
                        </td>
                        <td className="w-[1%] whitespace-nowrap" style={{ padding: '4px 6px' }}>
                          <div className="inline-flex items-center gap-[4px]">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`Convert ${qb.doc_no} into ${qb.doc_type === 'quote' ? 'a Project & Pending Payment' : 'a Pending Payment'}?`)) return;
                                try {
                                  await apiRequest(`/api/quotes/${qb.id}/convert`, 'POST');
                                  onStatus(`Converted ${qb.doc_no} successfully.`);
                                  await load();
                                } catch (err) {
                                  onStatus((err as Error).message, true);
                                }
                              }}
                              className="win-btn win-btn-sm"
                              title="Create Project / Pending Payment from this document"
                            >
                              Convert
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const raw = (client.whatsapp || client.phone || '').replace(/[^0-9]/g, '');
                                if (!raw) {
                                  onStatus('Client WhatsApp / Phone missing.', true);
                                  return;
                                }
                                const ph = raw.length === 10 ? `91${raw}` : raw;
                                const msg = `Hello ${client.name || client.company},\nDocument: ${qb.doc_no} (${qb.doc_type === 'amc-bill' ? 'AMC Bill' : 'Quotation'})\nSubject: ${qb.subject}\nAmount: ${formatCurrency(qb.grand_total)}\nDue / Valid: ${formatDate(qb.due_date)}\nThank you!`;
                                window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                              }}
                              className="win-btn win-btn-sm"
                            >
                              WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteItem(`/api/quotes/${qb.id}`, qb.doc_no)}
                              className="win-btn win-btn-sm"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'credentials' && (
          <section className="space-y-[6px]">
            <div className="flex items-center justify-between">
              <span className="font-bold">Client Credentials &amp; Assets Vault</span>
              <button
                type="button"
                onClick={() => {
                  setCredForm({
                    id: '',
                    label: '',
                    category: 'Hosting',
                    url: '',
                    username: '',
                    password: '',
                    notes: '',
                  });
                  setCredOpen(true);
                }}
                className="win-btn win-btn-sm"
              >
                + Add Credential...
              </button>
            </div>
            <div className="win-grid-wrap">
              <table className="win-grid">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>Category</th>
                    <th>Login URL</th>
                    <th>Username</th>
                    <th>Password</th>
                    <th>Notes</th>
                    <th className="text-center w-[1%] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {credentials.length === 0 ? (
                    <tr><td colSpan={7}>No credentials stored for this client yet.</td></tr>
                  ) : (
                    credentials.map((cr) => {
                      const revealed = Boolean(revealedCredIds[cr.id]);
                      return (
                        <tr key={cr.id}>
                          <td className="font-bold">{cr.label}</td>
                          <td>{cr.category}</td>
                          <td>
                            {cr.url ? (
                              <a
                                href={cr.url.startsWith('http') ? cr.url : `https://${cr.url}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#0A246A] underline"
                              >
                                {cr.url}
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <div className="inline-flex items-center gap-[4px]">
                              <span>{cr.username || '—'}</span>
                              {cr.username && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(cr.username);
                                    onStatus('Username copied.');
                                  }}
                                  className="win-btn win-btn-sm"
                                >
                                  Copy
                                </button>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="inline-flex items-center gap-[4px]">
                              <span className="font-mono">
                                {cr.password ? (revealed ? cr.password : '••••••••') : '—'}
                              </span>
                              {cr.password && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedCredIds((prev) => ({ ...prev, [cr.id]: !prev[cr.id] }))
                                    }
                                    className="win-btn win-btn-sm"
                                  >
                                    {revealed ? 'Hide' : 'Show'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(cr.password);
                                      onStatus('Password copied.');
                                    }}
                                    className="win-btn win-btn-sm"
                                  >
                                    Copy
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                          <td>{cr.notes || '—'}</td>
                          <td className="w-[1%] whitespace-nowrap" style={{ padding: '4px 6px' }}>
                            <div className="inline-flex items-center gap-[4px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setCredForm({
                                    id: String(cr.id),
                                    label: cr.label,
                                    category: cr.category,
                                    url: cr.url,
                                    username: cr.username,
                                    password: cr.password,
                                    notes: cr.notes,
                                  });
                                  setCredOpen(true);
                                }}
                                className="win-btn win-btn-sm"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteItem(`/api/credentials/${cr.id}`, cr.label)}
                                className="win-btn win-btn-sm"
                              >
                                Delete
                              </button>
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
        )}
      </div>

      {/* Dialogs */}
      <WinDialog open={editClientOpen} onClose={() => setEditClientOpen(false)} title="Edit Client Info" maxWidth="max-w-[460px]">
        <form onSubmit={submitEditClient} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-comp" className="w-[92px] shrink-0">Company *:</label><input id="ec-comp" type="text" required value={cForm.company} onChange={(e) => setCForm({ ...cForm, company: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-name" className="w-[92px] shrink-0">Contact *:</label><input id="ec-name" type="text" required value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-phone" className="w-[92px] shrink-0">Phone:</label><input id="ec-phone" type="text" value={cForm.phone} onChange={(e) => setCForm({ ...cForm, phone: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-wa" className="w-[92px] shrink-0">WhatsApp:</label><input id="ec-wa" type="text" value={cForm.whatsapp} onChange={(e) => setCForm({ ...cForm, whatsapp: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-email" className="w-[92px] shrink-0">Email:</label><input id="ec-email" type="email" value={cForm.email} onChange={(e) => setCForm({ ...cForm, email: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="ec-status" className="w-[92px] shrink-0">Status:</label>
            <select id="ec-status" value={cForm.status} onChange={(e) => setCForm({ ...cForm, status: e.target.value })} className="win-input flex-1">
              <option value="Active">Active</option><option value="Onboarding">Onboarding</option><option value="On Hold">On Hold</option><option value="Completed">Completed</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-svc" className="w-[92px] shrink-0">Services:</label><input id="ec-svc" type="text" value={cForm.services_summary} onChange={(e) => setCForm({ ...cForm, services_summary: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ec-addr" className="w-[92px] shrink-0">Address:</label><input id="ec-addr" type="text" value={cForm.address} onChange={(e) => setCForm({ ...cForm, address: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-start gap-[6px]"><label htmlFor="ec-notes" className="w-[92px] shrink-0 pt-[2px]">Notes:</label><textarea id="ec-notes" rows={2} value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} className="win-textarea flex-1"></textarea></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setEditClientOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={projOpen} onClose={() => setProjOpen(false)} title={projForm.id ? 'Edit Project' : 'Add Project'}>
        <form onSubmit={submitProject} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="proj-name" className="w-[92px] shrink-0">Project *:</label><input id="proj-name" type="text" required value={projForm.name} onChange={(e) => setProjForm({ ...projForm, name: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-start gap-[6px]"><label htmlFor="proj-desc" className="w-[92px] shrink-0 pt-[2px]">Description:</label><textarea id="proj-desc" rows={2} value={projForm.description} onChange={(e) => setProjForm({ ...projForm, description: e.target.value })} className="win-textarea flex-1"></textarea></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="proj-status" className="w-[92px] shrink-0">Status:</label>
            <select id="proj-status" value={projForm.status} onChange={(e) => setProjForm({ ...projForm, status: e.target.value })} className="win-input flex-1">
              <option value="Planning">Planning</option><option value="In Progress">In Progress</option><option value="Review">Review</option><option value="Completed">Completed</option><option value="On Hold">On Hold</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="proj-progress" className="w-[92px] shrink-0">Progress (%):</label><input id="proj-progress" type="number" min={0} max={100} value={projForm.progress} onChange={(e) => setProjForm({ ...projForm, progress: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="proj-cost" className="w-[92px] shrink-0">Cost (INR):</label><input id="proj-cost" type="number" min={0} step={100} value={projForm.cost} onChange={(e) => setProjForm({ ...projForm, cost: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="proj-start" className="w-[92px] shrink-0">Start Date:</label><input id="proj-start" type="date" value={projForm.start_date} onChange={(e) => setProjForm({ ...projForm, start_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="proj-deadline" className="w-[92px] shrink-0">Deadline:</label><input id="proj-deadline" type="date" value={projForm.deadline} onChange={(e) => setProjForm({ ...projForm, deadline: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setProjOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={svcOpen} onClose={() => setSvcOpen(false)} title={svcForm.id ? 'Edit Service Record' : 'Log Service'} maxWidth="max-w-[420px]">
        <form onSubmit={submitService} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="svc-name" className="w-[92px] shrink-0">Service *:</label><input id="svc-name" type="text" required value={svcForm.service_name} onChange={(e) => setSvcForm({ ...svcForm, service_name: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="svc-category" className="w-[92px] shrink-0">Category:</label>
            <select id="svc-category" value={svcForm.category} onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value })} className="win-input flex-1">
              <option value="Development">Development</option><option value="Design">Design</option><option value="Maintenance">Maintenance</option><option value="SEO & Marketing">SEO &amp; Marketing</option><option value="Hosting & Domain">Hosting &amp; Domain</option><option value="Support">Support</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="svc-date" className="w-[92px] shrink-0">Date *:</label><input id="svc-date" type="date" required value={svcForm.service_date} onChange={(e) => setSvcForm({ ...svcForm, service_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="svc-status" className="w-[92px] shrink-0">Status:</label>
            <select id="svc-status" value={svcForm.status} onChange={(e) => setSvcForm({ ...svcForm, status: e.target.value })} className="win-input flex-1">
              <option value="Completed">Completed</option><option value="In Progress">In Progress</option><option value="Scheduled">Scheduled</option>
            </select>
          </div>
          <div className="flex items-start gap-[6px]"><label htmlFor="svc-notes" className="w-[92px] shrink-0 pt-[2px]">Notes:</label><textarea id="svc-notes" rows={2} value={svcForm.notes} onChange={(e) => setSvcForm({ ...svcForm, notes: e.target.value })} className="win-textarea flex-1"></textarea></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setSvcOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={amcOpen} onClose={() => setAmcOpen(false)} title={amcForm.id ? 'Edit AMC Plan' : 'Add AMC Plan'}>
        <form onSubmit={submitAmc} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="amc-plan" className="w-[92px] shrink-0">Plan Name *:</label><input id="amc-plan" type="text" required value={amcForm.plan_name} onChange={(e) => setAmcForm({ ...amcForm, plan_name: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="amc-cycle" className="w-[92px] shrink-0">Billing Cycle:</label>
            <select
              id="amc-cycle"
              value={amcForm.billing_cycle}
              onChange={(e) => {
                const cycle = e.target.value as AmcBillingCycle;
                const months = cycle === 'Monthly' ? 1 : cycle === 'Quarterly' ? 3 : 12;
                const nextExp = !amcForm.id ? addMonthsToDateIso(amcForm.start_date || today, months) : amcForm.expiry_date;
                setAmcForm({ ...amcForm, billing_cycle: cycle, expiry_date: nextExp });
              }}
              className="win-input flex-1"
            >
              <option value="Monthly">Monthly</option><option value="Quarterly">Quarterly</option><option value="Yearly">Yearly</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="amc-status" className="w-[92px] shrink-0">Status:</label>
            <select id="amc-status" value={amcForm.status} onChange={(e) => setAmcForm({ ...amcForm, status: e.target.value })} className="win-input flex-1">
              <option value="Active">Active</option><option value="Expired">Expired</option><option value="Not Subscribed">Not Subscribed</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="amc-start" className="w-[92px] shrink-0">Start Date:</label><input id="amc-start" type="date" value={amcForm.start_date} onChange={(e) => {
            const start = e.target.value;
            const months = amcForm.billing_cycle === 'Monthly' ? 1 : amcForm.billing_cycle === 'Quarterly' ? 3 : 12;
            const nextExp = !amcForm.id ? addMonthsToDateIso(start || today, months) : amcForm.expiry_date;
            setAmcForm({ ...amcForm, start_date: start, expiry_date: nextExp });
          }} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="amc-expiry" className="w-[92px] shrink-0">Expiry Date:</label><input id="amc-expiry" type="date" value={amcForm.expiry_date} onChange={(e) => setAmcForm({ ...amcForm, expiry_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="amc-fee" className="w-[92px] shrink-0">Cycle Fee (INR):</label><input id="amc-fee" type="number" min={0} value={amcForm.annual_fee} onChange={(e) => setAmcForm({ ...amcForm, annual_fee: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-start gap-[6px]"><label htmlFor="amc-covered" className="w-[92px] shrink-0 pt-[2px]">Covered:</label><textarea id="amc-covered" rows={3} value={amcForm.covered_services} onChange={(e) => setAmcForm({ ...amcForm, covered_services: e.target.value })} placeholder="One service per line" className="win-textarea flex-1"></textarea></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="amc-notes" className="w-[92px] shrink-0">Notes:</label><input id="amc-notes" type="text" value={amcForm.notes} onChange={(e) => setAmcForm({ ...amcForm, notes: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setAmcOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={domOpen} onClose={() => setDomOpen(false)} title={domForm.id ? 'Edit Domain / Hosting' : 'Add Domain / Hosting'}>
        <form onSubmit={submitDomain} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="dom-type" className="w-[92px] shrink-0">Type:</label>
            <select id="dom-type" value={domForm.type} onChange={(e) => setDomForm({ ...domForm, type: e.target.value })} className="win-input flex-1">
              <option value="Domain">Domain</option><option value="Hosting">Hosting</option><option value="Domain & Hosting">Domain &amp; Hosting</option><option value="SSL / Email">SSL / Email</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="dom-name" className="w-[92px] shrink-0">Domain *:</label><input id="dom-name" type="text" required value={domForm.domain_name} onChange={(e) => setDomForm({ ...domForm, domain_name: e.target.value })} placeholder="example.in" className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="dom-provider" className="w-[92px] shrink-0">Provider:</label><input id="dom-provider" type="text" value={domForm.provider} onChange={(e) => setDomForm({ ...domForm, provider: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="dom-start" className="w-[92px] shrink-0">Start Date:</label>
            <input
              id="dom-start"
              type="date"
              value={domForm.start_date}
              onChange={(e) => {
                const start = e.target.value;
                const nextExp = !domForm.id ? addYearsToDateIso(start || today, Number(domForm.duration_years || 1)) : domForm.expiry_date;
                setDomForm({ ...domForm, start_date: start, expiry_date: nextExp });
              }}
              className="win-input flex-1"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="dom-years" className="w-[92px] shrink-0">Years:</label>
            <select
              id="dom-years"
              value={domForm.duration_years}
              onChange={(e) => {
                const yrs = e.target.value;
                const nextExp = !domForm.id ? addYearsToDateIso(domForm.start_date || today, Number(yrs || 1)) : domForm.expiry_date;
                setDomForm({ ...domForm, duration_years: yrs, expiry_date: nextExp });
              }}
              className="win-input flex-1"
            >
              {[1, 2, 3, 4, 5, 10].map((y) => (
                <option key={y} value={y}>{y} {y === 1 ? 'Year' : 'Years'}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="dom-expiry" className="w-[92px] shrink-0">Expiry Date *:</label><input id="dom-expiry" type="date" required value={domForm.expiry_date} onChange={(e) => setDomForm({ ...domForm, expiry_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="dom-cost" className="w-[92px] shrink-0">Cost (INR):</label><input id="dom-cost" type="number" min={0} value={domForm.renewal_cost} onChange={(e) => setDomForm({ ...domForm, renewal_cost: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]">
            <span className="w-[92px] shrink-0"></span>
            <label className="inline-flex items-center gap-[4px] cursor-pointer">
              <input type="checkbox" checked={domForm.auto_renew} onChange={(e) => setDomForm({ ...domForm, auto_renew: e.target.checked })} />
              <span>Auto-renew enabled</span>
            </label>
          </div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setDomOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={payOpen} onClose={() => setPayOpen(false)} title={payForm.id ? 'Edit Payment' : 'Record Payment'} maxWidth="max-w-[420px]">
        <form onSubmit={submitPayment} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="pp-total" className="w-[106px] shrink-0">Total Cost (INR):</label><input id="pp-total" type="number" min={0} step={1} value={payForm.total_cost} onChange={(e) => setPayForm({ ...payForm, total_cost: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="pp-amt" className="w-[106px] shrink-0">Received (INR) *:</label><input id="pp-amt" type="number" min={0} step={1} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder="0" className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]">
            <span className="w-[106px] shrink-0">Pending (Auto):</span>
            <div className="win-status-panel flex-1 px-[5px] py-[2px] text-right font-bold tabular-nums">{formatCurrency(livePending)}</div>
          </div>
          <div className="win-sep-h my-[3px]"></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="pp-pdate" className="w-[106px] shrink-0">Payment Date:</label><input id="pp-pdate" type="date" value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="pp-method" className="w-[106px] shrink-0">Method:</label>
            <select id="pp-method" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="win-input flex-1">
              <option value="UPI">UPI</option><option value="Bank Transfer">Bank Transfer</option><option value="Card">Card</option><option value="Cash">Cash</option><option value="Cheque">Cheque</option><option value="Other">Other</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="pp-proj" className="w-[106px] shrink-0">Project:</label>
            <select id="pp-proj" value={payForm.project_id} onChange={(e) => setPayForm({ ...payForm, project_id: e.target.value })} className="win-input flex-1">
              <option value="">General Account</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="pp-ref" className="w-[106px] shrink-0">Reference #:</label><input id="pp-ref" type="text" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="pp-notes" className="w-[106px] shrink-0">Notes:</label><input id="pp-notes" type="text" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setPayOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={remOpen} onClose={() => setRemOpen(false)} title="Add Reminder" maxWidth="max-w-[380px]">
        <form onSubmit={submitReminder} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]"><label htmlFor="cr-title" className="w-[92px] shrink-0">Title *:</label><input id="cr-title" type="text" required value={remForm.title} onChange={(e) => setRemForm({ ...remForm, title: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="cr-due" className="w-[92px] shrink-0">Due Date *:</label><input id="cr-due" type="date" required value={remForm.due_date} onChange={(e) => setRemForm({ ...remForm, due_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-prio" className="w-[92px] shrink-0">Priority:</label>
            <select id="cr-prio" value={remForm.priority} onChange={(e) => setRemForm({ ...remForm, priority: e.target.value })} className="win-input flex-1">
              <option value="Normal">Normal</option><option value="High">High</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="cr-notes" className="w-[92px] shrink-0">Notes:</label><input id="cr-notes" type="text" value={remForm.notes} onChange={(e) => setRemForm({ ...remForm, notes: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setRemOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>

      <WinDialog open={expOpen} onClose={() => setExpOpen(false)} title={expForm.id ? 'Edit Client Expense' : 'Add Client Expense'} maxWidth="max-w-[420px]">
        <form onSubmit={submitExpense} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="ce-cat" className="w-[96px] shrink-0">Category *:</label>
            <select id="ce-cat" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as ExpenseCategory })} className="win-input flex-1">
              <option value="Domain">Domain</option>
              <option value="Hosting">Hosting</option>
              <option value="Project Cost">Project Cost</option>
              <option value="Tools/License">Tools/License</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ce-title" className="w-[96px] shrink-0">Title *:</label><input id="ce-title" type="text" required value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} className="win-input flex-1" placeholder="e.g. Hostinger Renewal" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ce-amt" className="w-[96px] shrink-0">Amount (INR) *:</label><input id="ce-amt" type="number" min="1" step="0.01" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="win-input flex-1 text-right" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ce-date" className="w-[96px] shrink-0">Date:</label><input id="ce-date" type="date" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex items-center gap-[6px]"><label htmlFor="ce-notes" className="w-[96px] shrink-0">Notes:</label><input id="ce-notes" type="text" value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} className="win-input flex-1" /></div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setExpOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>
      <WinDialog
        open={credOpen}
        onClose={() => setCredOpen(false)}
        title={credForm.id ? 'Edit Credential' : 'Add Credential'}
        maxWidth="max-w-[440px]"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const url = credForm.id ? `/api/credentials/${credForm.id}` : '/api/credentials';
              await apiRequest(url, credForm.id ? 'PATCH' : 'POST', {
                ...credForm,
                client_id: client.id,
              });
              setCredOpen(false);
              onStatus('Credential saved.');
              await load();
            } catch (err) {
              onStatus((err as Error).message, true);
            }
          }}
          className="p-[8px] space-y-[5px]"
        >
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-lbl" className="w-[92px] shrink-0">Label *:</label>
            <input id="cr-lbl" type="text" required value={credForm.label} onChange={(e) => setCredForm({ ...credForm, label: e.target.value })} placeholder="e.g. Hostinger cPanel" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-cat" className="w-[92px] shrink-0">Category:</label>
            <select id="cr-cat" value={credForm.category} onChange={(e) => setCredForm({ ...credForm, category: e.target.value as CredentialCategory })} className="win-select flex-1">
              <option value="Hosting">Hosting</option>
              <option value="Domain">Domain</option>
              <option value="cPanel">cPanel</option>
              <option value="WordPress">WordPress</option>
              <option value="FTP">FTP</option>
              <option value="Database">Database</option>
              <option value="Email">Email</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-url" className="w-[92px] shrink-0">Login URL:</label>
            <input id="cr-url" type="text" value={credForm.url} onChange={(e) => setCredForm({ ...credForm, url: e.target.value })} placeholder="https://..." className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-usr" className="w-[92px] shrink-0">Username:</label>
            <input id="cr-usr" type="text" value={credForm.username} onChange={(e) => setCredForm({ ...credForm, username: e.target.value })} className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-pwd" className="w-[92px] shrink-0">Password:</label>
            <input id="cr-pwd" type="text" value={credForm.password} onChange={(e) => setCredForm({ ...credForm, password: e.target.value })} className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="cr-notes" className="w-[92px] shrink-0">Notes:</label>
            <input id="cr-notes" type="text" value={credForm.notes} onChange={(e) => setCredForm({ ...credForm, notes: e.target.value })} className="win-input flex-1" />
          </div>
          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setCredOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>
      <QuoteDialog
        open={quoteProject !== null}
        onClose={() => setQuoteProject(null)}
        client={client}
        project={quoteProject}
        onStatus={onStatus}
        onSaved={load}
      />
      <QuoteDialog
        open={billAmc !== null}
        onClose={() => setBillAmc(null)}
        client={client}
        amc={billAmc}
        mode="amc-bill"
        onStatus={onStatus}
        onSaved={load}
      />
    </>
  );
}

