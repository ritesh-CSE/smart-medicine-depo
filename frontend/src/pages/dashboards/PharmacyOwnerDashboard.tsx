import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Boxes, Pencil, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { facilityService } from '../../services/accountService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { Badge } from '../../components/ui/Badge';
import type { InventorySummary, OwnedPharmacy } from '../../types/api';

const statusMeta: { key: keyof Omit<InventorySummary, 'totalItems'>; label: string; color: string; tone: 'green' | 'amber' | 'red' | 'slate' }[] = [
  { key: 'IN_STOCK', label: 'In stock', color: '#139f98', tone: 'green' },
  { key: 'LOW_STOCK', label: 'Low stock', color: '#f59e0b', tone: 'amber' },
  { key: 'OUT_OF_STOCK', label: 'Out of stock', color: '#e11d48', tone: 'red' },
  { key: 'UNVERIFIED_STALE', label: 'Unverified / stale', color: '#94a3b8', tone: 'slate' },
];

function StockChart({ pharmacies }: { pharmacies: OwnedPharmacy[] }) {
  const data = pharmacies
    .filter((p) => p.status === 'APPROVED')
    .map((p) => ({ name: p.name.replace(/^Demo\s+/, '').split(' - ').pop() ?? p.name, ...p.inventorySummary }));
  if (!data.length) return null;
  return (
    <div className="card p-5">
      <h2 className="font-semibold text-navy-900">Stock status by pharmacy</h2>
      <p className="text-xs text-slate-500">Items whose stock was not verified recently are counted as unverified, not as live stock.</p>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {statusMeta.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} stackId="stock" fill={s.color} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function PharmacyOwnerDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-pharmacies'],
    queryFn: facilityService.myPharmacies,
    refetchInterval: 60_000,
  });

  return (
    <PageContainer>
      <PageHeader
        title="Pharmacy dashboard"
        description="Your registered pharmacies, approval status and current stock health."
        actions={
          <Link to="/owner/pharmacies/new" className="btn-primary">
            <Plus className="h-4 w-4" aria-hidden /> Register pharmacy
          </Link>
        }
      />
      {isLoading && <LoadingState label="Loading your pharmacies…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && data.length === 0 && (
        <EmptyState
          title="No pharmacies registered"
          description="Register your pharmacy to start listing stock. New pharmacies need administrator approval before they appear in search."
          action={<Link to="/owner/pharmacies/new" className="btn-primary mt-2">Register pharmacy</Link>}
        />
      )}
      {data && data.length > 0 && (
        <div className="space-y-6">
          <StockChart pharmacies={data} />
          <ul className="grid gap-4 md:grid-cols-2">
            {data.map((pharmacy) => (
              <li key={pharmacy.id} className="card p-5">
                <FacilityInfo {...pharmacy} extra={pharmacy.is24x7 ? <Badge tone="teal">24 hours</Badge> : undefined} />
                <p className="mt-2 text-xs text-slate-500">Licence {pharmacy.licenseNumber}</p>
                {pharmacy.status === 'PENDING' && (
                  <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Awaiting administrator approval. It will not appear in public search until approved.
                  </p>
                )}
                {pharmacy.status === 'REJECTED' && pharmacy.rejectionReason && (
                  <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">Rejected: {pharmacy.rejectionReason}</p>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {statusMeta.map((s) => (
                    <div key={s.key} className="rounded-xl bg-slate-50 p-2 text-center">
                      <dt className="text-[11px] text-slate-500">{s.label}</dt>
                      <dd className="text-lg font-bold text-navy-900">{pharmacy.inventorySummary[s.key]}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-xs text-slate-500">{pharmacy.inventorySummary.totalItems} medicines listed</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to={`/owner/inventory?pharmacy=${pharmacy.id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    <Boxes className="h-3.5 w-3.5" aria-hidden /> Manage inventory
                  </Link>
                  <Link to={`/owner/pharmacies/${pharmacy.id}/edit`} className="btn-secondary px-3 py-1.5 text-xs">
                    <Pencil className="h-3.5 w-3.5" aria-hidden /> {pharmacy.status === 'REJECTED' ? 'Fix and resubmit' : 'Edit details'}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageContainer>
  );
}
