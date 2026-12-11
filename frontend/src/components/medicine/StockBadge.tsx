import { AlertTriangle, CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { formatRelativeTime } from '../../lib/format';
import type { Freshness, StockStatus } from '../../types/api';

export const stockLabels: Record<StockStatus, string> = {
  IN_STOCK: 'In stock',
  LOW_STOCK: 'Low stock',
  OUT_OF_STOCK: 'Out of stock',
  UNVERIFIED_STALE: 'Unverified / stale',
};

const tone = { IN_STOCK: 'green', LOW_STOCK: 'amber', OUT_OF_STOCK: 'red', UNVERIFIED_STALE: 'slate' } as const;
const icon = { IN_STOCK: CheckCircle2, LOW_STOCK: AlertTriangle, OUT_OF_STOCK: XCircle, UNVERIFIED_STALE: HelpCircle };

export function StockStatusBadge({ status }: { status: StockStatus }) {
  const Icon = icon[status];
  return (
    <Badge tone={tone[status]}>
      <Icon className="h-3 w-3" aria-hidden />
      {stockLabels[status]}
    </Badge>
  );
}

/** "Verified 3 hours ago" with a hint when the data is ageing or stale. */
export function FreshnessNote({ lastVerifiedAt, freshness }: { lastVerifiedAt: string; freshness: Freshness }) {
  const text = `Reported ${formatRelativeTime(lastVerifiedAt)}`;
  if (freshness === 'FRESH') return <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" aria-hidden />{text}</span>;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${freshness === 'STALE' ? 'text-rose-600' : 'text-amber-700'}`}>
      <Clock className="h-3 w-3" aria-hidden />
      {text}
      {freshness === 'AGING' ? ' · call to confirm' : ' · not confirmed, call the pharmacy'}
    </span>
  );
}

export function formatPrice(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value);
}

export const dosageLabel = (form: string) => form.charAt(0) + form.slice(1).toLowerCase();
