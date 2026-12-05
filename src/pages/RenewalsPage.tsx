import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { apiRequest } from '../lib/api';
import { buildSubscriptionAlertMessage, buildWhatsAppAlertUrl, formatCurrency, formatDate, urgencyLabel } from '../lib/format';
import type { RenewalItem } from '../lib/types';

interface RenewalsPageProps {
  onStatus: (msg: string, isErr?: boolean) => void;
  refreshKey: number;
}

export function RenewalsPage({ onStatus, refreshKey }: RenewalsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [allItems, setAllItems] = useState<RenewalItem[]>([]);
  const [loading, setLoading] = useState(true);

  const kind = searchParams.get('kind') ?? 'all';
  const windowFilter = searchParams.get('window') ?? 'all';

  useEffect(() => {
    setLoading(true);
    apiRequest<{ items: RenewalItem[] }>('/api/renewals')
      .then((res) => setAllItems(res.items))
      .catch((err) => onStatus((err as Error).message, true))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const allCount = allItems.length;
  const domainCount = allItems.filter((i) => i.kind === 'domain').length;
  const amcCount = allItems.filter((i) => i.kind === 'amc').length;
  const projectCount = allItems.filter((i) => i.kind === 'project').length;

  let items = allItems;
  if (kind !== 'all') items = items.filter((i) => i.kind === kind);
  if (windowFilter === 'urgent') items = items.filter((i) => i.days_remaining <= 7);
  else if (windowFilter === '30days') items = items.filter((i) => i.days_remaining <= 30);

  function setParam(key: string, val: string) {
    const next = new URLSearchParams(searchParams);
    if (val === 'all') next.delete(key);
    else next.set(key, val);
    setSearchParams(next);
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-[6px]">
        <div className="flex items-end gap-[2px] pl-[2px]">
          <button
            type="button"
            onClick={() => setParam('kind', 'all')}
            className={`win-tab ${kind === 'all' ? 'win-tab-active' : ''}`}
          >
            All ({allCount})
          </button>
          <button
            type="button"
            onClick={() => setParam('kind', 'domain')}
            className={`win-tab ${kind === 'domain' ? 'win-tab-active' : ''}`}
          >
            Domains &amp; Hosting ({domainCount})
          </button>
          <button
            type="button"
            onClick={() => setParam('kind', 'amc')}
            className={`win-tab ${kind === 'amc' ? 'win-tab-active' : ''}`}
          >
            AMC Plans ({amcCount})
          </button>
          <button
            type="button"
            onClick={() => setParam('kind', 'project')}
            className={`win-tab ${kind === 'project' ? 'win-tab-active' : ''}`}
          >
            Project Deadlines ({projectCount})
          </button>
        </div>

        <div className="flex items-center gap-[6px] pb-[4px]">
          <label htmlFor="ren-window">Window:</label>
          <select
            id="ren-window"
            value={windowFilter}
            onChange={(e) => setParam('window', e.target.value)}
            className="win-input"
          >
            <option value="all">All Upcoming Dates</option>
            <option value="urgent">Overdue &amp; Next 7 Days</option>
            <option value="30days">Within 30 Days</option>
          </select>
        </div>
      </div>

      <div className="win-raised p-[8px]">
        <div className="win-grid-wrap">
          <table className="win-grid">
            <thead>
              <tr>
                <th>Item</th>
                <th>Details</th>
                <th>Client</th>
                <th>Client Status</th>
                <th>Category</th>
                <th>Due Date</th>
                <th>Urgency</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9}>Loading renewals...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={9}>No renewals or deadlines match your filter.</td></tr>
              ) : (
                items.map((item) => {
                  const u = urgencyLabel(item.days_remaining);
                  const kindLabel =
                    item.kind === 'domain'
                      ? 'Domain / Hosting'
                      : item.kind === 'amc'
                        ? 'AMC Plan'
                        : 'Project Deadline';
                  const hash = item.kind === 'domain' ? 'domains' : item.kind === 'amc' ? 'amc' : 'projects';
                  return (
                    <tr
                      key={`${item.kind}-${item.id}`}
                      className="cursor-pointer"
                      onClick={() => navigate(`/clients/${item.client_id}#${hash}`)}
                    >
                      <td className="font-bold">{item.title}</td>
                      <td>{item.subtitle}</td>
                      <td>{item.client_company} ({item.client_name})</td>
                      <td><StatusBadge label={item.client_status} /></td>
                      <td>{kindLabel}</td>
                      <td className="tabular-nums">{formatDate(item.due_date)}</td>
                      <td><StatusBadge label={u.text} tone={u.tone} /></td>
                      <td className="text-right tabular-nums">{item.cost > 0 ? formatCurrency(item.cost) : '—'}</td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-[4px]">
                          {item.days_remaining <= 7 && (
                            <a
                              href={buildWhatsAppAlertUrl(
                                buildSubscriptionAlertMessage({
                                  clientCompany: item.client_company,
                                  itemTitle: item.title,
                                  kindLabel: kindLabel,
                                  dueDate: item.due_date,
                                  daysRemaining: item.days_remaining,
                                })
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="win-btn win-btn-sm"
                            >
                              WhatsApp
                            </a>
                          )}
                          <Link
                            to={`/clients/${item.client_id}#${hash}`}
                            onClick={(e) => e.stopPropagation()}
                            className="win-btn win-btn-sm"
                          >
                            Open
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

