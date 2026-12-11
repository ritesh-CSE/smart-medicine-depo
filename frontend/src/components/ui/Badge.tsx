import type { ReactNode } from 'react';
import type { ApprovalStatus } from '../../types/api';

type Tone = 'green' | 'amber' | 'red' | 'slate' | 'navy' | 'teal';

const tones: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  navy: 'bg-navy-50 text-navy-700 ring-navy-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${tones[tone]}`}>
      {children}
    </span>
  );
}

const approvalTone: Record<ApprovalStatus, Tone> = { APPROVED: 'green', PENDING: 'amber', REJECTED: 'red', SUSPENDED: 'slate' };
const approvalLabel: Record<ApprovalStatus, string> = {
  APPROVED: 'Approved',
  PENDING: 'Pending approval',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
};

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  return <Badge tone={approvalTone[status]}>{approvalLabel[status]}</Badge>;
}

/** Shown on every demo record so it is never mistaken for verified real-world data. */
export function DemoBadge() {
  return <Badge tone="navy">Demo data · location unverified</Badge>;
}
