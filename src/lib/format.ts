export function formatCurrency(amount: number | null | undefined): string {
  const value = Number(amount ?? 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntil(dateStr: string | null | undefined): number {
  if (!dateStr) return 9999;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return 9999;
  const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function urgencyLabel(days: number): {
  text: string;
  tone: 'terracotta' | 'amber' | 'green' | 'stone';
} {
  if (days < 0) {
    return { text: `${Math.abs(days)}d overdue`, tone: 'terracotta' };
  }
  if (days === 0) {
    return { text: 'Due today', tone: 'terracotta' };
  }
  if (days <= 7) {
    return { text: `In ${days}d`, tone: 'terracotta' };
  }
  if (days <= 30) {
    return { text: `In ${days}d`, tone: 'amber' };
  }
  return { text: `In ${days}d`, tone: 'green' };
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addMonthsToDateIso(baseDateStr: string, months: number): string {
  const base = baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr) ? baseDateStr : todayIso();
  const [y, m, d] = base.split('-').map(Number);
  const target = new Date(y, m - 1 + months, d);
  if (target.getMonth() !== ((m - 1 + months) % 12 + 12) % 12) {
    target.setDate(0);
  }
  const yy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function addYearsToDateIso(baseDateStr: string, years: number): string {
  return addMonthsToDateIso(baseDateStr, years * 12);
}

export const ALERT_WHATSAPP_NUMBER = '917383149649';

export function buildSubscriptionAlertMessage(params: {
  clientCompany: string;
  itemTitle: string;
  kindLabel: string;
  dueDate: string;
  daysRemaining: number;
}): string {
  const statusText =
    params.daysRemaining < 0
      ? `${Math.abs(params.daysRemaining)} din OVERDUE ho chuka hai`
      : params.daysRemaining === 0
        ? 'AAJ expire ho raha hai'
        : `${params.daysRemaining} din me expire hone wala hai`;
  return `Alert: ${params.clientCompany} ka ${params.kindLabel} "${params.itemTitle}" (${formatDate(params.dueDate)}) ${statusText}.`;
}

export function buildWhatsAppAlertUrl(message: string, phone = ALERT_WHATSAPP_NUMBER): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

