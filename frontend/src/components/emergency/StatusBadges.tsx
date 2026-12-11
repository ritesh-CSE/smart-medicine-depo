import { CheckCircle2, AlertTriangle, HelpCircle, XCircle } from 'lucide-react';
import { Badge } from '../ui/Badge';
import type { BedStatus, BloodStatus } from '../../types/api';

export const bloodStatusLabels: Record<BloodStatus, string> = {
  AVAILABLE: 'Available',
  LOW: 'Low',
  NONE: 'None reported',
  UNVERIFIED_STALE: 'Unverified / stale',
};
export const bedStatusLabels: Record<BedStatus, string> = { AVAILABLE: 'Beds available', FULL: 'Full', UNVERIFIED_STALE: 'Unverified / stale' };

export const bloodStatusColors: Record<BloodStatus, string> = { AVAILABLE: '#059669', LOW: '#d97706', NONE: '#e11d48', UNVERIFIED_STALE: '#94a3b8' };
export const bedStatusColors: Record<BedStatus, string> = { AVAILABLE: '#059669', FULL: '#e11d48', UNVERIFIED_STALE: '#94a3b8' };

const bloodTone = { AVAILABLE: 'green', LOW: 'amber', NONE: 'red', UNVERIFIED_STALE: 'slate' } as const;
const bloodIcon = { AVAILABLE: CheckCircle2, LOW: AlertTriangle, NONE: XCircle, UNVERIFIED_STALE: HelpCircle };
const bedTone = { AVAILABLE: 'green', FULL: 'red', UNVERIFIED_STALE: 'slate' } as const;
const bedIcon = { AVAILABLE: CheckCircle2, FULL: XCircle, UNVERIFIED_STALE: HelpCircle };

export function BloodStatusBadge({ status }: { status: BloodStatus }) {
  const Icon = bloodIcon[status];
  return (
    <Badge tone={bloodTone[status]}>
      <Icon className="h-3 w-3" aria-hidden />
      {bloodStatusLabels[status]}
    </Badge>
  );
}

export function BedStatusBadge({ status }: { status: BedStatus }) {
  const Icon = bedIcon[status];
  return (
    <Badge tone={bedTone[status]}>
      <Icon className="h-3 w-3" aria-hidden />
      {bedStatusLabels[status]}
    </Badge>
  );
}

/** Prominent, non-dismissable notice used on every blood and bed page. */
export function SafetyNotice({ children }: { children: string }) {
  return (
    <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
