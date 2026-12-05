import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { WinDialog } from '../components/WinDialog';
import { apiRequest } from '../lib/api';
import { addMonthsToDateIso, addYearsToDateIso, formatCurrency, todayIso } from '../lib/format';
import type { AmcBillingCycle, ClientWithStats } from '../lib/types';

interface ClientsPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

export function ClientsPage({ onStatus, refreshKey }: ClientsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [allClients, setAllClients] = useState<ClientWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  const qParam = searchParams.get('q') ?? '';
  const statusParam = searchParams.get('status') ?? 'All';
  const amcParam = searchParams.get('amc') ?? 'All';
  const duesOnly = searchParams.get('dues') === '1';
  const openNew = searchParams.get('new') === '1';

  const [searchInput, setSearchInput] = useState(qParam);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string>('');
  const [company, setCompany] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'Active' | 'Onboarding' | 'On Hold' | 'Completed'>('Active');
  const [servicesSummary, setServicesSummary] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [initTotalCost, setInitTotalCost] = useState('0');
  const [initPaidAmt, setInitPaidAmt] = useState('0');
  const [initMethod, setInitMethod] = useState('UPI');
  const [initDomainName, setInitDomainName] = useState('');
  const [initDomainProvider, setInitDomainProvider] = useState('');
  const [initDomainStartDate, setInitDomainStartDate] = useState('');
  const [initDomainYears, setInitDomainYears] = useState('1');
  const [initDomainCost, setInitDomainCost] = useState('0');
  const [initDomainExpiry, setInitDomainExpiry] = useState('');
  const [initAmcEnabled, setInitAmcEnabled] = useState(false);
  const [initAmcPlanName, setInitAmcPlanName] = useState('');
  const [initAmcCycle, setInitAmcCycle] = useState<AmcBillingCycle>('Yearly');
  const [initAmcStatus, setInitAmcStatus] = useState<'Active' | 'Expired' | 'Not Subscribed'>('Active');
  const [initAmcStartDate, setInitAmcStartDate] = useState('');
  const [initAmcExpiryDate, setInitAmcExpiryDate] = useState('');
  const [initAmcFee, setInitAmcFee] = useState('0');
  const [initAmcCovered, setInitAmcCovered] = useState('');
  const [initAmcNotes, setInitAmcNotes] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await apiRequest<{ clients: ClientWithStats[] }>('/api/clients');
      setAllClients(data.clients);
    } catch (err) {
      onStatus((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    if (openNew) {
      openAddModal();
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [openNew]);

  function openAddModal() {
    setEditId('');
    setCompany('');
    setName('');
    setPhone('');
    setWhatsapp('');
    setEmail('');
    setStatus('Active');
    setServicesSummary('');
    setAddress('');
    setNotes('');
    setInitTotalCost('0');
    setInitPaidAmt('0');
    setInitMethod('UPI');
    const today = todayIso();
    setInitDomainName('');
    setInitDomainProvider('');
    setInitDomainStartDate(today);
    setInitDomainYears('1');
    setInitDomainCost('0');
    setInitDomainExpiry('');
    setInitAmcEnabled(false);
    setInitAmcPlanName('');
    setInitAmcCycle('Yearly');
    setInitAmcStatus('Active');
    setInitAmcStartDate(today);
    setInitAmcExpiryDate(addMonthsToDateIso(today, 12));
    setInitAmcFee('0');
    setInitAmcCovered('');
    setInitAmcNotes('');
    setModalOpen(true);
  }

  function openEditModal(c: ClientWithStats) {
    setEditId(String(c.id));
    setCompany(c.company || '');
    setName(c.name || '');
    setPhone(c.phone || '');
    setWhatsapp(c.whatsapp || '');
    setEmail(c.email || '');
    setStatus(c.status || 'Active');
    setServicesSummary(c.services_summary || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setModalOpen(true);
  }

  async function handleDelete(c: ClientWithStats) {
    if (!confirm(`Delete "${c.company}" and all its projects, payments, and records?`)) return;
    try {
      await apiRequest(`/api/clients/${c.id}`, 'DELETE');
      onStatus('Client deleted.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        company,
        name,
        phone,
        whatsapp,
        email,
        status,
        services_summary: servicesSummary,
        address,
        notes,
        initial_total_cost: Number(initTotalCost || 0),
        initial_paid_amount: Number(initPaidAmt || 0),
        initial_payment_method: initMethod,
        initial_domain_name: initDomainName,
        initial_domain_provider: initDomainProvider,
        initial_domain_start_date: initDomainStartDate,
        initial_domain_years: Number(initDomainYears || 1),
        initial_domain_cost: Number(initDomainCost || 0),
        initial_domain_expiry: initDomainExpiry,
        initial_amc_enabled: initAmcEnabled,
        initial_amc_plan_name: initAmcPlanName,
        initial_amc_billing_cycle: initAmcCycle,
        initial_amc_status: initAmcStatus,
        initial_amc_start_date: initAmcStartDate,
        initial_amc_expiry_date: initAmcExpiryDate,
        initial_amc_annual_fee: Number(initAmcFee || 0),
        initial_amc_covered_services: initAmcCovered,
        initial_amc_notes: initAmcNotes,
      };
      if (editId) {
        await apiRequest(`/api/clients/${editId}`, 'PATCH', payload);
        setModalOpen(false);
        onStatus('Client updated.');
        await load();
      } else {
        const res = await apiRequest<{ id: number }>('/api/clients', 'POST', payload);
        setModalOpen(false);
        onStatus('Client created.');
        if (res.id) navigate(`/clients/${res.id}`);
      }
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  const allCount = allClients.length;
  const activeCount = allClients.filter((c) => c.status === 'Active').length;
  const duesCount = allClients.filter((c) => c.pending_dues > 0).length;

  let filtered = allClients;
  if (qParam.trim()) {
    const term = qParam.trim().toLowerCase();
    filtered = filtered.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        c.company.toLowerCase().includes(term) ||
        c.email.toLowerCase().includes(term) ||
        c.phone.toLowerCase().includes(term) ||
        c.services_summary.toLowerCase().includes(term)
    );
  }
  if (statusParam !== 'All') filtered = filtered.filter((c) => c.status === statusParam);
  if (amcParam !== 'All') filtered = filtered.filter((c) => c.amc_status === amcParam);
  if (duesOnly) filtered = filtered.filter((c) => c.pending_dues > 0);

  const isActiveView = !duesOnly && statusParam === 'Active';
  const totalDuesSum = filtered.reduce((s, c) => s + c.pending_dues, 0);
  const totalActiveProjects = filtered.reduce((s, c) => s + c.active_projects_count, 0);
  const activeAmcCount = filtered.filter((c) => c.amc_status === 'Active').length;

  function setFilterParam(key: string, val: string) {
    const next = new URLSearchParams(searchParams);
    if (!val || val === 'All' || val === '0') next.delete(key);
    else next.set(key, val);
    setSearchParams(next);
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-[6px]">
        <div className="flex items-end gap-[2px] pl-[2px]">
          <Link
            to="/clients"
            className={`win-tab ${!duesOnly && statusParam === 'All' ? 'win-tab-active' : ''}`}
          >
            All Clients ({allCount})
          </Link>
          <Link
            to="/clients?status=Active"
            className={`win-tab ${!duesOnly && statusParam === 'Active' ? 'win-tab-active' : ''}`}
          >
            Active ({activeCount})
          </Link>
          <Link
            to="/clients?dues=1"
            className={`win-tab ${duesOnly ? 'win-tab-active' : ''}`}
          >
            Pending Dues ({duesCount})
          </Link>
        </div>

        <div className="flex items-center gap-[6px] pb-[4px]">
          {duesOnly && (
            <Link to="/payments" className="win-btn">Payments Ledger</Link>
          )}
          <button type="button" onClick={openAddModal} className="win-btn win-btn-default">
            New Client...
          </button>
        </div>
      </div>

      <div className="win-raised p-[8px] space-y-[8px]">
        {duesOnly && (
          <div className="flex flex-wrap items-center gap-[8px]">
            <div className="win-status-panel px-[8px] py-[3px]">
              Clients With Dues: <strong className="tabular-nums">{filtered.length}</strong>
            </div>
            <div className="win-status-panel px-[8px] py-[3px]">
              Total Pending Amount: <strong className="tabular-nums">{formatCurrency(totalDuesSum)}</strong>
            </div>
            <div className="win-status-panel px-[8px] py-[3px]">
              Total Billed: <strong className="tabular-nums">{formatCurrency(filtered.reduce((s, c) => s + c.total_project_cost, 0))}</strong>
            </div>
          </div>
        )}

        {isActiveView && (
          <div className="flex flex-wrap items-center gap-[8px]">
            <div className="win-status-panel px-[8px] py-[3px]">
              Active Clients: <strong className="tabular-nums">{filtered.length}</strong>
            </div>
            <div className="win-status-panel px-[8px] py-[3px]">
              Ongoing Projects: <strong className="tabular-nums">{totalActiveProjects}</strong>
            </div>
            <div className="win-status-panel px-[8px] py-[3px]">
              Active AMC Plans: <strong className="tabular-nums">{activeAmcCount}</strong>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilterParam('q', searchInput);
          }}
          className="win-groupbox flex flex-wrap items-center gap-[8px]"
        >
          <div className="flex items-center gap-[4px] flex-1 min-w-[200px]">
            <label htmlFor="cl-search">Find:</label>
            <input
              id="cl-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setFilterParam('q', e.target.value);
              }}
              placeholder="Client, company, phone, email, service..."
              className="win-input flex-1"
            />
          </div>

          <div className="flex items-center gap-[4px]">
            <label htmlFor="cl-status">Status:</label>
            <select
              id="cl-status"
              value={statusParam}
              onChange={(e) => setFilterParam('status', e.target.value)}
              className="win-input"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Onboarding">Onboarding</option>
              <option value="On Hold">On Hold</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="flex items-center gap-[4px]">
            <label htmlFor="cl-amc">AMC:</label>
            <select
              id="cl-amc"
              value={amcParam}
              onChange={(e) => setFilterParam('amc', e.target.value)}
              className="win-input"
            >
              <option value="All">All AMC Plans</option>
              <option value="Active">AMC Active</option>
              <option value="Expired">AMC Expired</option>
              <option value="Not Subscribed">No AMC</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-[4px] cursor-pointer">
            <input
              type="checkbox"
              checked={duesOnly}
              onChange={(e) => setFilterParam('dues', e.target.checked ? '1' : '0')}
            />
            <span>Pending dues only</span>
          </label>

          {(qParam || statusParam !== 'All' || amcParam !== 'All' || duesOnly) && (
            <Link to="/clients" className="win-btn win-btn-sm">Clear</Link>
          )}
        </form>

        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Company</th>
                <th>Contact Person</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Services</th>
                <th>Status</th>
                <th>Alerts</th>
                {duesOnly && <th className="text-right">Pending Dues</th>}
                <th className="text-right w-[1%]" style={{ padding: '2px 8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={duesOnly ? 9 : 8}>Loading clients...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={duesOnly ? 9 : 8}>No clients match your filters.</td></tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/clients/${c.id}`)}
                  >
                    <td className="font-bold">
                      <Link to={`/clients/${c.id}`} onClick={(e) => e.stopPropagation()}>{c.company}</Link>
                    </td>
                    <td>{c.name}</td>
                    <td className="tabular-nums whitespace-nowrap">{c.phone || '—'}</td>
                    <td>{c.email || '—'}</td>
                    <td>{c.services_summary || '—'}</td>
                    <td><StatusBadge label={c.status} /></td>
                    <td className="whitespace-nowrap">
                      {c.overdue_count > 0 || c.due_soon_count > 0 ? (
                        <div className="inline-flex items-center gap-[4px]">
                          {c.overdue_count > 0 && (
                            <StatusBadge label={`${c.overdue_count} Overdue`} tone="terracotta" />
                          )}
                          {c.due_soon_count > 0 && (
                            <StatusBadge label={`${c.due_soon_count} Due ≤7d`} tone="amber" />
                          )}
                        </div>
                      ) : (
                        <span className="text-[#505050]">—</span>
                      )}
                    </td>
                    {duesOnly && (
                      <td className="text-right tabular-nums whitespace-nowrap font-bold">
                        {c.pending_dues > 0 ? formatCurrency(c.pending_dues) : 'Settled'}
                      </td>
                    )}
                    <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                      <div className="inline-flex items-center justify-end gap-[6px]">
                        <Link
                          to={`/clients/${c.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="win-btn win-btn-sm"
                        >
                          Open
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(c);
                          }}
                          className="win-btn win-btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(c);
                          }}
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
      </div>

      <WinDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? 'Edit Client' : 'Add New Client'}
        maxWidth="max-w-[480px]"
      >
        <form onSubmit={handleSubmit} className="p-[8px] space-y-[5px] max-h-[82vh] overflow-y-auto">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-company" className="w-[92px] shrink-0">Company *:</label>
            <input id="client-company" type="text" required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Mehta Organic Foods" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-name" className="w-[92px] shrink-0">Contact *:</label>
            <input id="client-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rohan Mehta" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-phone" className="w-[92px] shrink-0">Phone:</label>
            <input id="client-phone" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98201 44120" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-whatsapp" className="w-[92px] shrink-0">WhatsApp:</label>
            <input id="client-whatsapp" type="text" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+91 98201 44120" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-email" className="w-[92px] shrink-0">Email:</label>
            <input id="client-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-status" className="w-[92px] shrink-0">Status:</label>
            <select id="client-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="win-input flex-1">
              <option value="Active">Active</option>
              <option value="Onboarding">Onboarding</option>
              <option value="On Hold">On Hold</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-services" className="w-[92px] shrink-0">Services:</label>
            <input id="client-services" type="text" value={servicesSummary} onChange={(e) => setServicesSummary(e.target.value)} placeholder="Website, SEO, Annual AMC" className="win-input flex-1" />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="client-address" className="w-[92px] shrink-0">Address:</label>
            <input id="client-address" type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Andheri West, Mumbai" className="win-input flex-1" />
          </div>

          {!editId && (
            <>
              <div className="win-groupbox space-y-[5px] mt-[4px]">
                <div className="font-bold">Payment Details (Optional)</div>
                <div className="grid grid-cols-3 gap-[6px]">
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-total">Total Cost (INR):</label>
                    <input id="client-init-total" type="number" min={0} step={100} value={initTotalCost} onChange={(e) => setInitTotalCost(e.target.value)} className="win-input text-right" />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-paid">Paid Now (INR):</label>
                    <input id="client-init-paid" type="number" min={0} step={100} value={initPaidAmt} onChange={(e) => setInitPaidAmt(e.target.value)} className="win-input text-right" />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-method">Method:</label>
                    <select id="client-init-method" value={initMethod} onChange={(e) => setInitMethod(e.target.value)} className="win-input">
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="win-groupbox space-y-[5px] mt-[4px]">
                <div className="font-bold">Domain Details (Optional)</div>
                <div className="grid grid-cols-2 gap-[6px]">
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-domain">Domain:</label>
                    <input
                      id="client-init-domain"
                      type="text"
                      value={initDomainName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInitDomainName(val);
                        if (val.trim() && !initDomainExpiry) {
                          setInitDomainExpiry(addYearsToDateIso(initDomainStartDate || todayIso(), Number(initDomainYears || 1)));
                        }
                      }}
                      placeholder="example.com"
                      className="win-input"
                    />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-provider">Provider:</label>
                    <input id="client-init-provider" type="text" value={initDomainProvider} onChange={(e) => setInitDomainProvider(e.target.value)} placeholder="GoDaddy, Namecheap..." className="win-input" />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-domain-start">Start Date:</label>
                    <input
                      id="client-init-domain-start"
                      type="date"
                      value={initDomainStartDate}
                      onChange={(e) => {
                        const s = e.target.value;
                        setInitDomainStartDate(s);
                        setInitDomainExpiry(addYearsToDateIso(s || todayIso(), Number(initDomainYears || 1)));
                      }}
                      className="win-input"
                    />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-domain-years">Years:</label>
                    <select
                      id="client-init-domain-years"
                      value={initDomainYears}
                      onChange={(e) => {
                        const yrs = e.target.value;
                        setInitDomainYears(yrs);
                        setInitDomainExpiry(addYearsToDateIso(initDomainStartDate || todayIso(), Number(yrs || 1)));
                      }}
                      className="win-input"
                    >
                      {[1, 2, 3, 4, 5, 10].map((y) => (
                        <option key={y} value={y}>{y} {y === 1 ? 'Year' : 'Years'}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-domain-cost">Domain Cost (INR):</label>
                    <input id="client-init-domain-cost" type="number" min={0} step={100} value={initDomainCost} onChange={(e) => setInitDomainCost(e.target.value)} className="win-input text-right" />
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <label htmlFor="client-init-domain-expiry">
                      Expiry Date{initDomainName.trim() ? ' *' : ''}:
                    </label>
                    <input
                      id="client-init-domain-expiry"
                      type="date"
                      required={Boolean(initDomainName.trim())}
                      value={initDomainExpiry}
                      onChange={(e) => setInitDomainExpiry(e.target.value)}
                      className="win-input"
                    />
                  </div>
                </div>
              </div>

              <div className="win-groupbox space-y-[5px] mt-[4px]">
                <div className="flex items-center justify-between gap-[8px]">
                  <span className="font-bold">AMC Plan</span>
                  <div className="flex items-center gap-[10px]">
                    <label className="inline-flex items-center gap-[4px] cursor-pointer">
                      <input
                        type="radio"
                        name="client-amc-toggle"
                        checked={!initAmcEnabled}
                        onChange={() => setInitAmcEnabled(false)}
                      />
                      <span>No</span>
                    </label>
                    <label className="inline-flex items-center gap-[4px] cursor-pointer">
                      <input
                        type="radio"
                        name="client-amc-toggle"
                        checked={initAmcEnabled}
                        onChange={() => setInitAmcEnabled(true)}
                      />
                      <span>Yes</span>
                    </label>
                  </div>
                </div>

                {initAmcEnabled && (
                  <div className="space-y-[5px] pt-[3px]">
                    <div className="grid grid-cols-2 gap-[6px]">
                      <div className="flex flex-col gap-[2px]">
                        <label htmlFor="client-init-amc-plan">Plan Name *:</label>
                        <input
                          id="client-init-amc-plan"
                          type="text"
                          required={initAmcEnabled}
                          value={initAmcPlanName}
                          onChange={(e) => setInitAmcPlanName(e.target.value)}
                          placeholder="e.g. Annual Website AMC"
                          className="win-input"
                        />
                      </div>
                      <div className="flex flex-col gap-[2px]">
                        <label htmlFor="client-init-amc-cycle">Billing Cycle:</label>
                        <select
                          id="client-init-amc-cycle"
                          value={initAmcCycle}
                          onChange={(e) => {
                            const cycle = e.target.value as AmcBillingCycle;
                            setInitAmcCycle(cycle);
                            const months = cycle === 'Monthly' ? 1 : cycle === 'Quarterly' ? 3 : 12;
                            setInitAmcExpiryDate(addMonthsToDateIso(initAmcStartDate || todayIso(), months));
                          }}
                          className="win-input"
                        >
                          <option value="Monthly">Monthly</option>
                          <option value="Quarterly">Quarterly</option>
                          <option value="Yearly">Yearly</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-[2px]">
                        <label htmlFor="client-init-amc-status">Status:</label>
                        <select
                          id="client-init-amc-status"
                          value={initAmcStatus}
                          onChange={(e) => setInitAmcStatus(e.target.value as 'Active' | 'Expired' | 'Not Subscribed')}
                          className="win-input"
                        >
                          <option value="Active">Active</option>
                          <option value="Expired">Expired</option>
                          <option value="Not Subscribed">Not Subscribed</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-[2px]">
                        <label htmlFor="client-init-amc-start">Start Date:</label>
                        <input
                          id="client-init-amc-start"
                          type="date"
                          value={initAmcStartDate}
                          onChange={(e) => {
                            const start = e.target.value;
                            setInitAmcStartDate(start);
                            const months = initAmcCycle === 'Monthly' ? 1 : initAmcCycle === 'Quarterly' ? 3 : 12;
                            setInitAmcExpiryDate(addMonthsToDateIso(start || todayIso(), months));
                          }}
                          className="win-input"
                        />
                      </div>
                      <div className="flex flex-col gap-[2px]">
                        <label htmlFor="client-init-amc-expiry">Expiry Date:</label>
                        <input
                          id="client-init-amc-expiry"
                          type="date"
                          value={initAmcExpiryDate}
                          onChange={(e) => setInitAmcExpiryDate(e.target.value)}
                          className="win-input"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-[2px]">
                      <label htmlFor="client-init-amc-fee">Cycle Fee (INR):</label>
                      <input
                        id="client-init-amc-fee"
                        type="number"
                        min={0}
                        step={100}
                        value={initAmcFee}
                        onChange={(e) => setInitAmcFee(e.target.value)}
                        className="win-input text-right"
                      />
                    </div>
                    <div className="flex flex-col gap-[2px]">
                      <label htmlFor="client-init-amc-covered">Covered Services:</label>
                      <textarea
                        id="client-init-amc-covered"
                        rows={2}
                        value={initAmcCovered}
                        onChange={(e) => setInitAmcCovered(e.target.value)}
                        placeholder="One service per line"
                        className="win-textarea"
                      ></textarea>
                    </div>
                    <div className="flex flex-col gap-[2px]">
                      <label htmlFor="client-init-amc-notes">AMC Notes:</label>
                      <input
                        id="client-init-amc-notes"
                        type="text"
                        value={initAmcNotes}
                        onChange={(e) => setInitAmcNotes(e.target.value)}
                        className="win-input"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="flex items-start gap-[6px]">
            <label htmlFor="client-notes" className="w-[92px] shrink-0 pt-[2px]">Notes:</label>
            <textarea id="client-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Important notes..." className="win-textarea flex-1"></textarea>
          </div>

          <div className="flex justify-end gap-[6px] pt-[8px]">
            <button type="submit" className="win-btn win-btn-default">OK</button>
            <button type="button" onClick={() => setModalOpen(false)} className="win-btn">Cancel</button>
          </div>
        </form>
      </WinDialog>
    </>
  );
}

