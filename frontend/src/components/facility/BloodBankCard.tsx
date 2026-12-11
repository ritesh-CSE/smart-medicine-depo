import { Link } from 'react-router-dom';
import { Droplets, Pencil } from 'lucide-react';
import type { OwnedBloodBank } from '../../types/api';
import { bloodGroupLabels } from '../../lib/roles';
import { formatRelativeTime } from '../../lib/format';
import { FacilityInfo } from './FacilityInfo';
import { Badge } from '../ui/Badge';

export function BloodBankCard({ bank }: { bank: OwnedBloodBank }) {
  return (
    <article className="card p-5">
      <FacilityInfo {...bank} extra={bank.is24x7 ? <Badge tone="teal">24 hours</Badge> : undefined} />
      {bank.status === 'PENDING' && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Awaiting administrator approval.</p>
      )}
      {bank.inventory.length > 0 ? (
        <>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">{bank.totalUnits} units reported</span>
            {bank.staleGroups > 0 && <Badge tone="amber">{bank.staleGroups} groups need re-verification</Badge>}
          </div>
          <ul className="mt-3 grid grid-cols-4 gap-2">
            {bank.inventory.map((row) => (
              <li
                key={row.id}
                className={`rounded-xl border p-2 text-center ${row.isStale ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}
                title={`Last verified ${formatRelativeTime(row.lastVerifiedAt)}`}
              >
                <p className="text-xs font-semibold text-slate-500">{bloodGroupLabels[row.bloodGroup]}</p>
                <p className={`text-lg font-bold ${row.units === 0 ? 'text-rose-600' : 'text-navy-900'}`}>{row.units}</p>
                <p className="text-[10px] text-slate-500">{row.isStale ? 'stale' : formatRelativeTime(row.lastVerifiedAt)}</p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No blood stock recorded yet.</p>
      )}
      {bank.status === 'REJECTED' && bank.rejectionReason && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">Rejected: {bank.rejectionReason}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/operator/blood?bank=${bank.id}`} className="btn-secondary px-3 py-1.5 text-xs">
          <Droplets className="h-3.5 w-3.5" aria-hidden /> Update units
        </Link>
        <Link to={`/operator/blood-banks/${bank.id}/edit`} className="btn-secondary px-3 py-1.5 text-xs">
          <Pencil className="h-3.5 w-3.5" aria-hidden /> {bank.status === 'REJECTED' ? 'Fix and resubmit' : 'Edit details'}
        </Link>
      </div>
    </article>
  );
}
