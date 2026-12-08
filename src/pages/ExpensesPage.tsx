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

const CATEGORIES: ExpenseCategory[] = [
  'Domain',
  'Hosting',
  'Project Cost',
  'Tools/License',
  'Office / Rent',
  'Salary / Staff',
  'Marketing / Ads',
  'Other',
];

export function ExpensesPage({ onStatus, refreshKey }: ExpensesPageProps) {
  const [data, setData] = useState<ExpensesResponse | null>(null);
  const [scopeFilter, setScopeFilter] = useState<'All' | 'Client' | 'Company'>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ExpenseCategory>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    id: '',
    expenseType: 'client' as 'client' | 'company',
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

  function openNewModal(expenseType: 'client' | 'company' = 'client') {
    setForm({
      id: '',
      expenseType,
      client_id: '',
      category: expenseType === 'company' ? 'Office / Rent' : 'Domain',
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
      expenseType: exp.client_id ? 'client' : 'company',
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
    if (form.expenseType === 'client' && !form.client_id) {
      onStatus('Please select a client or switch to Company Expense', true);
      return;
    }
    try {
      const payload = {
        client_id: form.expenseType === 'company' ? null : form.client_id ? Number(form.client_id) : null,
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

  const filteredExpenses = useMemo(() => {
    if (!data) return [];
    return data.expenses.filter((e) => {
      if (scopeFilter === 'Client' && !e.client_id) return false;
      if (scopeFilter === 'Company' && e.client_id) return false;
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${e.title} ${e.category} ${e.client_company || 'Company Expense'} ${e.client_name || ''} ${e.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, scopeFilter, categoryFilter, search]);

  const { clientExpensesSum, companyExpensesSum } = useMemo(() => {
    if (!data) return { clientExpensesSum: 0, companyExpensesSum: 0 };
    let clientSum = 0;
    let companySum = 0;
    for (const e of data.expenses) {
      if (e.client_id) clientSum += e.amount;
      else companySum += e.amount;
    }
    return { clientExpensesSum: clientSum, companyExpensesSum: companySum };
  }, [data]);

  if (!data) return <div className="p-2">Loading expenses...</div>;

  const { totalReceived, totalExpenses, netProfit } = data.summary;

  return (
    <div className="space-y-[10px]">
      {/* Summary KPI Bar */}
      <div className="win-raised p-[6px] flex flex-wrap items-center justify-between gap-[10px]">
        <div className="flex flex-wrap items-center gap-[16px]">
          <div>
            <div className="text-[11px] text-[#404040]">Total Received</div>
            <div className="font-bold text-[14px] tabular-nums text-[#008000]">+{formatCurrency(totalReceived)}</div>
          </div>
          <div className="win-sep-v h-[24px]"></div>
          <div>
            <div className="text-[11px] text-[#404040]">Client Expenses</div>
            <div className="font-bold text-[14px] tabular-nums text-[#800000]">-{formatCurrency(clientExpensesSum)}</div>
          </div>
          <div className="win-sep-v h-[24px]"></div>
          <div>
            <div className="text-[11px] text-[#404040]">Company Expenses</div>
            <div className="font-bold text-[14px] tabular-nums text-[#800000]">-{formatCurrency(companyExpensesSum)}</div>
          </div>
          <div className="win-sep-v h-[24px]"></div>
          <div>
            <div className="text-[11px] text-[#404040]">Total Expenses</div>
            <div className="font-bold text-[14px] tabular-nums text-[#800000]">-{formatCurrency(totalExpenses)}</div>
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
        <div className="flex flex-wrap items-center gap-[6px]">
          <button type="button" onClick={() => openNewModal('client')} className="win-btn">
            + Client Expense...
          </button>
          <button type="button" onClick={() => openNewModal('company')} className="win-btn win-btn-default">
            + Company Expense...
          </button>
        </div>
      </div>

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
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'All' | 'Client' | 'Company')}
            >
              <option value="All">All (Client + Company)</option>
              <option value="Client">Client Expenses Only</option>
              <option value="Company">Company Expenses Only</option>
            </select>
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
                        <span className="font-bold text-[#0A246A]">Company Expense (Own)</span>
                      )}
                    </td>
                    <td>{exp.category}</td>
                    <td className="font-bold">{exp.title}</td>
                    <td className="text-right tabular-nums font-bold text-[#800000]">
                      -{formatCurrency(exp.amount)}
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
            <label className="font-bold">Expense Type:</label>
            <div className="flex items-center gap-[12px]">
              <label className="inline-flex items-center gap-[4px] cursor-pointer">
                <input
                  type="radio"
                  name="expenseType"
                  checked={form.expenseType === 'client'}
                  onChange={() => setForm((f) => ({ ...f, expenseType: 'client', category: 'Domain' }))}
                />
                <span>Client Expense</span>
              </label>
              <label className="inline-flex items-center gap-[4px] cursor-pointer">
                <input
                  type="radio"
                  name="expenseType"
                  checked={form.expenseType === 'company'}
                  onChange={() =>
                    setForm((f) => ({ ...f, expenseType: 'company', client_id: '', category: 'Office / Rent' }))
                  }
                />
                <span>Company Expense (Own)</span>
              </label>
            </div>
          </div>

          {form.expenseType === 'client' && (
            <div className="grid grid-cols-[110px_1fr] items-center gap-[6px]">
              <label className="font-bold">Client *:</label>
              <ClientPicker
                clients={data.clients}
                value={form.client_id}
                onChange={(val) => setForm((f) => ({ ...f, client_id: val }))}
                placeholder="Search & pick client..."
              />
            </div>
          )}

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
