import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClientPicker } from '../components/ClientPicker';
import { StatusBadge } from '../components/StatusBadge';
import { WinDialog } from '../components/WinDialog';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate, todayIso } from '../lib/format';
import type { AmcContract, ClientWithStats, Payment } from '../lib/types';

type DueAmc = AmcContract & { client_name: string; client_company: string };

interface PaymentsPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

export function PaymentsPage({ onStatus, refreshKey }: PaymentsPageProps) {
  const navigate = useNavigate();
  const today = todayIso();

  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [pending, setPending] = useState<Payment[]>([]);
  const [dueAmcs, setDueAmcs] = useState<DueAmc[]>([]);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [netProfit, setNetProfit] = useState(0);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string>('');
  const [payStatus, setPayStatus] = useState<'Received' | 'Pending'>('Received');
  const [clientId, setClientId] = useState('');
  const [totalCost, setTotalCost] = useState('0');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(today);
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [origAmt, setOrigAmt] = useState(0);

  async function load() {
    setLoading(true);
    try {
      const data = await apiRequest<{
        clients: ClientWithStats[];
        payments: Payment[];
        pending: Payment[];
        dueAmcs: DueAmc[];
        totalExpenses: number;
        netProfit: number;
      }>('/api/payments');
      setClients(data.clients);
      setPayments(data.payments);
      setPending(data.pending);
      setDueAmcs(data.dueAmcs.filter((a) => a.status === 'Expired'));
      setTotalExpenses(Number(data.totalExpenses ?? 0));
      setNetProfit(Number(data.netProfit ?? 0));
    } catch (err) {
      onStatus((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  const pendingBillEntries = pending.filter((p) => !p.reference.startsWith('AMC-'));
  const pendingAmcEntries = pending.filter((p) => p.reference.startsWith('AMC-'));
  const clientsWithBillDue = clients.filter((c) => c.bill_outstanding > 0);
  const clientsWithAnyDue = clients.filter((c) => c.bill_outstanding > 0 || c.amc_outstanding > 0);

  const totalCostSum = clients.reduce((s, c) => s + c.total_project_cost, 0);
  const totalReceivedSum = payments.filter((p) => p.status === 'Received').reduce((s, p) => s + p.amount, 0);
  const totalBillOutstanding = clients.reduce((s, c) => s + c.bill_outstanding, 0);
  const totalAmcOutstanding = clients.reduce((s, c) => s + c.amc_outstanding, 0);
  const totalPending = totalBillOutstanding + totalAmcOutstanding;

  const selectedClient = clients.find((c) => String(c.id) === String(clientId));
  const priorReceived = selectedClient ? selectedClient.amount_received : 0;
  const baseReceived = editId ? Math.max(0, priorReceived - origAmt) : priorReceived;
  const livePending = Math.max(0, Number(totalCost || 0) - (baseReceived + Number(amount || 0)));

  function openNew() {
    setEditId('');
    setPayStatus('Received');
    setClientId('');
    setTotalCost('0');
    setAmount('');
    setOrigAmt(0);
    setPaymentDate(today);
    setMethod('UPI');
    setReference('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(p: Payment) {
    const cl = clients.find((c) => c.id === p.client_id);
    setEditId(String(p.id));
    setPayStatus(p.status || 'Received');
    setClientId(String(p.client_id));
    setTotalCost(String(cl ? cl.total_project_cost : 0));
    setAmount(String(p.amount || 0));
    setOrigAmt(p.status === 'Received' ? Number(p.amount || 0) : 0);
    setPaymentDate(p.payment_date || p.due_date || today);
    setMethod(p.method || 'UPI');
    setReference(p.reference || '');
    setNotes(p.notes || '');
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        client_id: clientId,
        status: payStatus,
        total_cost: Number(totalCost || 0),
        amount: Number(amount || 0),
        payment_date: paymentDate,
        method,
        reference,
        notes,
      };
      await apiRequest(editId ? `/api/payments/${editId}` : '/api/payments', editId ? 'PATCH' : 'POST', payload);
      setModalOpen(false);
      onStatus(editId ? 'Payment updated.' : 'Payment recorded.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function markPaid(id: number, company?: string) {
    if (!confirm(`Mark pending payment from "${company || 'client'}" as Paid today?`)) return;
    try {
      await apiRequest(`/api/payments/${id}`, 'PATCH', {
        mark_paid: true,
        payment_date: today,
        method: 'UPI',
      });
      onStatus('Marked as paid.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  async function deletePayment(id: number) {
    if (!confirm('Delete this payment record?')) return;
    try {
      await apiRequest(`/api/payments/${id}`, 'DELETE');
      onStatus('Payment deleted.');
      await load();
    } catch (err) {
      onStatus((err as Error).message, true);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-[8px] mb-[8px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <div className="win-status-panel px-[8px] py-[3px]">
            Total Billed: <strong className="tabular-nums">{formatCurrency(totalCostSum)}</strong>
          </div>
          <div className="win-status-panel px-[8px] py-[3px]">
            Received: <strong className="tabular-nums text-[#008000]">+{formatCurrency(totalReceivedSum)}</strong>
          </div>
          <div className="win-status-panel px-[8px] py-[3px]">
            Bill Outstanding: <strong className="tabular-nums">{formatCurrency(totalBillOutstanding)}</strong>
          </div>
          <div className="win-status-panel px-[8px] py-[3px]">
            AMC Due: <strong className="tabular-nums">{formatCurrency(totalAmcOutstanding)}</strong>
          </div>
          <Link to="/expenses" className="win-status-panel px-[8px] py-[3px] hover:underline">
            Expenses: <strong className="tabular-nums text-[#800000]">-{formatCurrency(totalExpenses)}</strong>
          </Link>
          <div className="win-status-panel px-[8px] py-[3px]">
            Net Profit:{' '}
            <strong className={`tabular-nums ${netProfit >= 0 ? 'text-[#008000]' : 'text-[#800000]'}`}>
              {formatCurrency(netProfit)}
            </strong>
          </div>
        </div>

        <button type="button" onClick={openNew} className="win-btn win-btn-default">
          Record Payment...
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[8px] mb-[8px]">
        <section className="win-groupbox space-y-[6px]">
          <div className="flex items-center justify-between">
            <span className="font-bold">Bill Outstanding (Website / Software / Projects)</span>
            <span className="font-bold tabular-nums">{formatCurrency(totalBillOutstanding)}</span>
          </div>
          <div className="win-grid-wrap">
            <table className="win-grid">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Services</th>
                  <th className="text-right">Due</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {clientsWithBillDue.length === 0 && pendingBillEntries.length === 0 ? (
                  <tr><td colSpan={4}>No pending website or software bills.</td></tr>
                ) : (
                  clientsWithBillDue.map((c) => {
                    const pendingEntry = pendingBillEntries.find((p) => p.client_id === c.id);
                    return (
                      <tr key={c.id}>
                        <td className="font-bold">
                          <Link to={`/clients/${c.id}#payments`}>{c.company}</Link>
                        </td>
                        <td>{c.services_summary || c.name}</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(c.bill_outstanding)}</td>
                        <td className="text-right">
                          {pendingEntry ? (
                            <button
                              type="button"
                              onClick={() => markPaid(pendingEntry.id, c.company)}
                              className="win-btn win-btn-sm"
                            >
                              Mark Paid
                            </button>
                          ) : (
                            <Link to={`/clients/${c.id}#payments`} className="win-btn win-btn-sm">Open</Link>
                          )}
                        </td>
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
            <span className="font-bold">AMC / Running Services Outstanding (Expired / Due Cycles)</span>
            <span className="font-bold tabular-nums">{formatCurrency(totalAmcOutstanding)}</span>
          </div>
          <div className="win-grid-wrap">
            <table className="win-grid">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Plan / Cycle</th>
                  <th>Due Date</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingAmcEntries.length === 0 && dueAmcs.length === 0 ? (
                  <tr><td colSpan={5}>No pending or expired AMC dues right now.</td></tr>
                ) : (
                  <>
                    {pendingAmcEntries.map((p) => (
                      <tr key={`amc-p-${p.id}`}>
                        <td className="font-bold">
                          <Link to={`/clients/${p.client_id}#amc`}>{p.client_company}</Link>
                        </td>
                        <td>{p.notes || 'AMC Cycle Due'}</td>
                        <td className="tabular-nums">{formatDate(p.due_date)}</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(p.amount)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => markPaid(p.id, p.client_company)}
                            className="win-btn win-btn-sm"
                          >
                            Mark Paid
                          </button>
                        </td>
                      </tr>
                    ))}
                    {dueAmcs.map((a) => (
                      <tr key={`amc-e-${a.id}`}>
                        <td className="font-bold">
                          <Link to={`/clients/${a.client_id}#amc`}>{a.client_company}</Link>
                        </td>
                        <td>{a.plan_name}</td>
                        <td className="tabular-nums">{formatDate(a.expiry_date)}</td>
                        <td className="text-right tabular-nums font-bold">{formatCurrency(a.annual_fee)}</td>
                        <td className="text-right">
                          <Link to={`/clients/${a.client_id}#amc`} className="win-btn win-btn-sm">Open</Link>
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="win-groupbox space-y-[6px] mb-[8px]">
        <div className="flex items-center justify-between">
          <span className="font-bold">Client-Wise Total Outstanding (Website / Project + AMC)</span>
          <span className="font-bold tabular-nums">Grand Total: {formatCurrency(totalPending)}</span>
        </div>
        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Client</th>
                <th>Contact</th>
                <th>Status</th>
                <th className="text-right">Website / Project Due</th>
                <th className="text-right">AMC Due</th>
                <th className="text-right">Total Outstanding</th>
                <th className="text-right">Profile</th>
              </tr>
            </thead>
            <tbody>
              {clientsWithAnyDue.length === 0 ? (
                <tr><td colSpan={7}>All clients are settled.</td></tr>
              ) : (
                clientsWithAnyDue.map((c) => (
                  <tr
                    key={c.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/clients/${c.id}#payments`)}
                  >
                    <td className="font-bold">{c.company}</td>
                    <td>{c.name}</td>
                    <td><StatusBadge label={c.status} /></td>
                    <td className="text-right tabular-nums">{formatCurrency(c.bill_outstanding)}</td>
                    <td className="text-right tabular-nums">{formatCurrency(c.amc_outstanding)}</td>
                    <td className="text-right tabular-nums font-bold">{formatCurrency(c.bill_outstanding + c.amc_outstanding)}</td>
                    <td className="text-right">
                      <Link
                        to={`/clients/${c.id}#payments`}
                        onClick={(e) => e.stopPropagation()}
                        className="win-btn win-btn-sm"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="win-groupbox space-y-[6px]">
        <div className="font-bold">All Payment Records</div>
        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Date / Due Date</th>
                <th>Client</th>
                <th>Status</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Notes</th>
                <th className="text-right">Amount</th>
                <th className="text-right w-[1%]" style={{ padding: '2px 8px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8}>Loading payments...</td></tr>
              ) : payments.length === 0 ? (
                <tr><td colSpan={8}>No payments recorded yet.</td></tr>
              ) : (
                payments.map((p) => {
                  const isPending = p.status === 'Pending';
                  return (
                    <tr key={p.id}>
                      <td className="tabular-nums">
                        {isPending ? (p.due_date ? `Due ${formatDate(p.due_date)}` : 'Pending') : formatDate(p.payment_date)}
                      </td>
                      <td className="font-bold">
                        <Link to={`/clients/${p.client_id}#payments`}>{p.client_company}</Link>
                      </td>
                      <td><StatusBadge label={p.status} tone={isPending ? 'amber' : 'green'} /></td>
                      <td>{isPending ? '—' : p.method}</td>
                      <td>{p.reference || '—'}</td>
                      <td>{p.notes || '—'}</td>
                      <td className={`text-right tabular-nums font-bold ${isPending ? 'text-[#800000]' : 'text-[#008000]'}`}>
                        {isPending ? `-${formatCurrency(p.amount)}` : `+${formatCurrency(p.amount)}`}
                      </td>
                      <td className="text-right whitespace-nowrap" style={{ padding: '4px 8px' }}>
                        <div className="inline-flex items-center justify-end gap-[6px]">
                          {isPending && (
                            <button
                              type="button"
                              onClick={() => markPaid(p.id, p.client_company)}
                              className="win-btn win-btn-sm"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button type="button" onClick={() => openEdit(p)} className="win-btn win-btn-sm">
                            Edit
                          </button>
                          <button type="button" onClick={() => deletePayment(p.id)} className="win-btn win-btn-sm">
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

      <WinDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? 'Edit Payment' : 'Record Client Payment'}
        maxWidth="max-w-[420px]"
      >
        <form onSubmit={handleSubmit} className="p-[8px] space-y-[5px]">
          <div className="flex items-center gap-[6px]">
            <label htmlFor="pay-cp-input" className="w-[106px] shrink-0">Client *:</label>
            <ClientPicker
              clients={clients}
              value={clientId}
              onChange={(cid) => {
                setClientId(cid);
                const found = clients.find((c) => String(c.id) === String(cid));
                if (found && !editId) setTotalCost(String(found.total_project_cost));
              }}
              required={true}
              showDues={true}
              placeholder="Type client name..."
              id="pay-cp-input"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-total" className="w-[106px] shrink-0">Total Cost (INR):</label>
            <input
              id="gp-total"
              type="number"
              min={0}
              step={1}
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
              className="win-input flex-1 text-right"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-amount" className="w-[106px] shrink-0">Received (INR) *:</label>
            <input
              id="gp-amount"
              type="number"
              min={0}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="win-input flex-1 text-right"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <span className="w-[106px] shrink-0">Pending (Auto):</span>
            <div className="win-status-panel flex-1 px-[5px] py-[2px] text-right font-bold tabular-nums">
              {formatCurrency(livePending)}
            </div>
          </div>
          <div className="win-sep-h my-[3px]"></div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-pdate" className="w-[106px] shrink-0">Payment Date:</label>
            <input
              id="gp-pdate"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="win-input flex-1"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-method" className="w-[106px] shrink-0">Method:</label>
            <select
              id="gp-method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="win-input flex-1"
            >
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-ref" className="w-[106px] shrink-0">Reference #:</label>
            <input
              id="gp-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="UPI / NEFT / Inv #"
              className="win-input flex-1"
            />
          </div>
          <div className="flex items-center gap-[6px]">
            <label htmlFor="gp-notes" className="w-[106px] shrink-0">Notes:</label>
            <input
              id="gp-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Website balance, AMC fee..."
              className="win-input flex-1"
            />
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

