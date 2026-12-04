import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ClientPicker } from '../components/ClientPicker';
import { WinDialog } from '../components/WinDialog';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate, todayIso } from '../lib/format';
import type { ClientWithStats, Expense, ExpenseCategory } from '../lib/types';

interface ExpensesPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

interface ExpensesResponse {
  expenses: Expense[];
  clients: ClientWithStats[];
  summary: {
    totalExpenses: number;
    totalReceived: number;
    netProfit: number;
  };
}

const CATEGORIES: ExpenseCategory[] = ['Domain', 'Hosting', 'Project Cost', 'Tools/License', 'Other'];

export function ExpensesPage({ onStatus, refreshKey }: ExpensesPageProps) {
  const [data, setData] = useState<ExpensesResponse | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'All' | ExpenseCategory>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    id: '',
    client_id: '',
    category: 'Domain' as ExpenseCategory,
    title: '',
    amount: '',
    expense_date: todayIso(),
    notes: '',
  });

  const load = useCallback(() => {
    apiRequest<ExpensesResponse>('/api/expenses')
      .then(setData)
      .catch((err) => onStatus(err instanceof Error ? err.message : 'Failed to load expenses', true));
  }, [onStatus]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  function openNewModal(prefillClientId = '') {
    setForm({
      id: '',
      client_id: prefillClientId,
      category: 'Domain',
      title: '',
      amount: '',
      expense_date: todayIso(),
      notes: '',
    });
    setModalOpen(true);
  }

  function openEditModal(exp: Expense) {
    setForm({
      id: String(exp.id),
      client_id: exp.client_id ? String(exp.client_id) : '',
      category: exp.category,
      title: exp.title,
      amount: String(exp.amount),
      expense_date: exp.expense_date || todayIso(),
      notes: exp.notes || '',
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        client_id: form.client_id ? Number(form.client_id) : null,
        project_id: null,
        category: form.category,
        title: form.title.trim(),
        amount: Number(form.amount),
        expense_date: form.expense_date || todayIso(),
        notes: form.notes.trim(),
      };
      if (form.id) {
        await apiRequest(`/api/expenses/${form.id}`, 'PATCH', payload);
        onStatus('Expense updated');
      } else {
        await apiRequest('/api/expenses', 'POST', payload);
        onStatus('Expense recorded');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Failed to save expense', true);
    }
  }

  async function handleDelete(exp: Expense) {
    if (!window.confirm(`Delete expense "${exp.title}" (${formatCurrency(exp.amount)})?`)) return;
    try {
      await apiRequest(`/api/expenses/${exp.id}`, 'DELETE');
      onStatus('Expense deleted');
      load();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Delete failed', true);
    }
  }

  const clientBreakdown = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      number,
      {
        client: ClientWithStats;
        domain: number;
        hosting: number;
        other: number;
      }
    >();
    for (const c of data.clients) {
      map.set(c.id, { client: c, domain: 0, hosting: 0, other: 0 });
    }
    for (const e of data.expenses) {
      if (!e.client_id) continue;
      const entry = map.get(e.client_id);
      if (!entry) continue;
      if (e.category === 'Domain') entry.domain += e.amount;
      else if (e.category === 'Hosting') entry.hosting += e.amount;
      else entry.other += e.amount;
    }
    return Array.from(map.values())
      .filter((row) => row.client.total_expenses > 0 || row.client.amount_received > 0)
      .sort((a, b) => b.client.total_expenses - a.client.total_expenses);
  }, [data]);

  const filteredExpenses = useMemo(() => {
    if (!data) return [];
    return data.expenses.filter((e) => {
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${e.title} ${e.category} ${e.client_company || ''} ${e.client_name || ''} ${e.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, categoryFilter, search]);

  if (!data) return <div className="p-2">Loading expenses...</div>;

  const { totalReceived, totalExpenses, netProfit } = data.summary;

  return (
    <div className="space-y-[10px]">
      {/* Summary KPI Bar */}
      <div className="win-raised p-[6px] flex flex-wrap items-center justify-between gap-[10px]">
        <div className="flex flex-wrap items-center gap-[16px]">
          <div>
            <div className="text-[11px] text-[#404040]">Total Received</div>
            <div className="font-bold text-[14px] tabular-nums text-[#008000]">{formatCurrency(totalReceived)}</div>
          </div>
          <div className="win-sep-v h-[24px]"></div>
          <div>
            <div className="text-[11px] text-[#404040]">Total Expenses</div>
            <div className="font-bold text-[14px] tabular-nums text-[#800000]">{formatCurrency(totalExpenses)}</div>
          </div>
          <div className="win-sep-v h-[24px]"></div>
          <div>
            <div className="text-[11px] text-[#404040]">Actual Net Profit (Received − Expenses)</div>
            <div
              className={`font-bold text-[14px] tabular-nums ${
                netProfit >= 0 ? 'text-[#008000]' : 'text-[#800000]'
              }`}
            >
              {formatCurrency(netProfit)}
            </div>
          </div>
        </div>
        <button type="button" onClick={() => openNewModal()} className="win-btn win-btn-default">
          + Record Expense...
        </button>
      </div>

      {/* Client-Wise Expense & Net Profit Breakdown */}
      <section className="space-y-[4px]">
        <div className="font-bold">Client-Wise Expense &amp; Net Profit Summary</div>
        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Company / Client</th>
                <th className="text-right">Domain</th>
                <th className="text-right">Hosting</th>
                <th className="text-right">Project / Other</th>
                <th className="text-right">Total Expenses</th>
                <th className="text-right">Received</th>
                <th className="text-right">Net Profit</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {clientBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={8}>No client expense or payment data recorded yet.</td>
                </tr>
              ) : (
                clientBreakdown.map(({ client, domain, hosting, other }) => (
                  <tr key={client.id}>
                    <td>
                      <Link to={`/clients/${client.id}`} className="font-bold text-[#0A246A] hover:underline">
                        {client.company}
                      </Link>
                      <div className="text-[11px] text-[#404040]">{client.name}</div>
                    </td>
                    <td className="text-right tabular-nums">{formatCurrency(domain)}</td>
                    <td className="text-right tabular-nums">{formatCurrency(hosting)}</td>
                    <td className="text-right tabular-nums">{formatCurrency(other)}</td>
                    <td className="text-right tabular-nums font-bold text-[#800000]">
                      {formatCurrency(client.total_expenses)}
                    </td>
                    <td className="text-right tabular-nums text-[#008000]">
                      {formatCurrency(client.amount_received)}
                    </td>
                    <td
                      className={`text-right tabular-nums font-bold ${
                        client.net_profit >= 0 ? 'text-[#008000]' : 'text-[#800000]'
                      }`}
                    >
                      {formatCurrency(client.net_profit)}
                    </td>
                    <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                      <div className="inline-flex items-center justify-end gap-[6px]">
                        <button
                          type="button"
                          onClick={() => openNewModal(String(client.id))}
                          className="win-btn win-btn-sm"
                        >
                          + Expense
                        </button>
                        <Link to={`/clients/${client.id}`} className="win-btn win-btn-sm">
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* All Expense Entries */}
      <section className="space-y-[4px]">
        <div className="flex flex-wrap items-center justify-between gap-[6px]">
          <span className="font-bold">All Expense Entries ({filteredExpenses.length})</span>
          <div className="flex flex-wrap items-center gap-[6px]">
            <input
              type="text"
              className="win-input w-[180px]"
              placeholder="Search expense or client..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="win-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | ExpenseCategory)}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Date</th>
                <th>Client</th>
                <th>Category</th>
                <th>Expense Title</th>
                <th className="text-right">Amount</th>
                <th>Notes</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7}>No expense entries match the current filter.</td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id}>
                    <td className="tabular-nums">{formatDate(exp.expense_date)}</td>
                    <td>
                      {exp.client_id ? (
                        <Link to={`/clients/${exp.client_id}`} className="font-bold text-[#0A246A] hover:underline">
                          {exp.client_company || exp.client_name}
                        </Link>
                      ) : (
                        <span className="text-[#404040]">General / Overhead</span>
                      )}
                    </td>
                    <td>{exp.category}</td>
                    <td className="font-bold">{exp.title}</td>
                    <td className="text-right tabular-nums font-bold text-[#800000]">
                      {formatCurrency(exp.amount)}
                    </td>
                    <td>{exp.notes || '—'}</td>
                    <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                      <div className="inline-flex items-center justify-end gap-[6px]">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="win-btn win-btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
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

      {/* Record / Edit Expense Dialog */}
      <WinDialog
        open={modalOpen}
        title={form.id ? 'Edit Expense' : 'Record Expense'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-[460px]"
      >
        <form onSubmit={handleSubmit} className="p-[8px] space-y-[6px]">
          <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
            <label className="font-bold">Client:</label>
            <ClientPicker
              clients={data.clients}
              value={form.client_id}
              onChange={(val) => setForm((f) => ({ ...f, client_id: val }))}
              emptyLabel="General / Overhead (No Client)"
            />
          </div>

          <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
            <label className="font-bold">Category *:</label>
            <select
              className="win-select w-full"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as ExpenseCategory }))}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
            <label className="font-bold">Title *:</label>
            <input
              type="text"
              required
              className="win-input w-full"
              placeholder="e.g. .com Domain Registration (GoDaddy)"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
            <label className="font-bold">Amount (INR) *:</label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              className="win-input w-full text-right"
              placeholder="e.g. 1200"
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
            <label className="font-bold">Date:</label>
            <input
              type="date"
              className="win-input w-full"
              value={form.expense_date}
              onChange={(e) => setForm((f) => ({ ...f, expense_date: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-[110px_1fr] items-start gap-[6px]">
            <label className="font-bold pt-[2px]">Notes:</label>
            <textarea
              rows={2}
              className="win-input w-full"
              placeholder="Invoice #, provider, or remarks..."
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>

          <div className="pt-[6px] flex justify-end gap-[6px] border-t border-[#ACA899]">
            <button type="submit" className="win-btn win-btn-default">
              OK
            </button>
            <button type="button" className="win-btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      </WinDialog>
    </div>
  );
}
