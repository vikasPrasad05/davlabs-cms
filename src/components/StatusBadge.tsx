interface StatusBadgeProps {
  label: string;
  tone?: 'green' | 'amber' | 'terracotta' | 'stone' | 'blue';
}

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const isBold =
    tone === 'terracotta' ||
    ['expired', 'overdue', 'high'].includes(label.toLowerCase());

  return <span className={isBold ? 'font-bold' : ''}>{label}</span>;
}

