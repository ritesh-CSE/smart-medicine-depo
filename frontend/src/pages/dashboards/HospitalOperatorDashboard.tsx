import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, Pencil, Plus } from 'lucide-react';
import { facilityService } from '../../services/accountService';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { BloodBankCard } from '../../components/facility/BloodBankCard';
import { Badge } from '../../components/ui/Badge';
import { formatRelativeTime } from '../../lib/format';
import type { OwnedHospital } from '../../types/api';

function HospitalCard({ hospital }: { hospital: OwnedHospital }) {
  const { totals } = hospital;
  const occupancy = totals.totalBeds ? Math.round((totals.occupiedBeds / totals.totalBeds) * 100) : 0;
  return (
    <article className="card p-5">
      <FacilityInfo
        {...hospital}
        extra={hospital.hasEmergencyDept ? <Badge tone="red">Emergency department</Badge> : <Badge>No emergency department</Badge>}
      />
      {hospital.status === 'PENDING' && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Awaiting administrator approval.</p>
      )}
      {hospital.beds.length > 0 ? (
        <>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Total beds</p>
              <p className="text-xl font-bold text-navy-900">{totals.totalBeds}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Occupied</p>
              <p className="text-xl font-bold text-navy-900">{totals.occupiedBeds}</p>
            </div>
            <div className="rounded-xl bg-teal-50 p-3">
              <p className="text-xs text-teal-700">Available</p>
              <p className="text-xl font-bold text-teal-700">{totals.availableBeds}</p>
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${occupancy}% of beds occupied`}>
            <div className="h-full bg-navy-700" style={{ width: `${occupancy}%` }} />
          </div>
          <table className="mt-4 w-full text-sm">
            <caption className="sr-only">Beds by category</caption>
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 font-medium">Category</th>
                <th className="py-1 text-right font-medium">Total</th>
                <th className="py-1 text-right font-medium">Occupied</th>
                <th className="py-1 text-right font-medium">Available</th>
                <th className="py-1 text-right font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hospital.beds.map((bed) => (
                <tr key={bed.id}>
                  <td className="py-2 font-medium text-slate-700">{bed.category.name}</td>
                  <td className="py-2 text-right">{bed.totalBeds}</td>
                  <td className="py-2 text-right">{bed.occupiedBeds}</td>
                  <td className={`py-2 text-right font-semibold ${bed.availableBeds === 0 ? 'text-rose-600' : 'text-teal-700'}`}>{bed.availableBeds}</td>
                  <td className="py-2 text-right text-xs">
                    {bed.isStale ? <Badge tone="amber">Stale</Badge> : <span className="text-slate-500">{formatRelativeTime(bed.lastUpdatedAt)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No bed categories recorded yet.</p>
      )}
      {hospital.status === 'REJECTED' && hospital.rejectionReason && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">Rejected: {hospital.rejectionReason}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/operator/beds?hospital=${hospital.id}`} className="btn-secondary px-3 py-1.5 text-xs">
          <BedDouble className="h-3.5 w-3.5" aria-hidden /> Update beds
        </Link>
        <Link to={`/operator/hospitals/${hospital.id}/edit`} className="btn-secondary px-3 py-1.5 text-xs">
          <Pencil className="h-3.5 w-3.5" aria-hidden /> {hospital.status === 'REJECTED' ? 'Fix and resubmit' : 'Edit details'}
        </Link>
      </div>
    </article>
  );
}

export function HospitalOperatorDashboard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-hospitals'],
    queryFn: facilityService.myHospitals,
    refetchInterval: 60_000,
  });

  return (
    <PageContainer>
      <PageHeader
        title="Hospital dashboard"
        description="Bed availability you have reported, and blood banks you operate."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/operator/hospitals/new" className="btn-primary">
              <Plus className="h-4 w-4" aria-hidden /> Register hospital
            </Link>
            <Link to="/operator/blood-banks/new" className="btn-secondary">
              <Plus className="h-4 w-4" aria-hidden /> Register blood bank
            </Link>
          </div>
        }
      />
      {isLoading && <LoadingState label="Loading your hospitals…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-8">
          <section aria-labelledby="hospitals-heading">
            <h2 id="hospitals-heading" className="mb-3 font-semibold text-navy-900">
              Hospitals
            </h2>
            {data.hospitals.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {data.hospitals.map((hospital) => (
                  <HospitalCard key={hospital.id} hospital={hospital} />
                ))}
              </div>
            ) : (
              <EmptyState title="No hospitals registered" description="Hospitals you register need administrator approval." />
            )}
          </section>
          {data.bloodBanks.length > 0 && (
            <section aria-labelledby="banks-heading">
              <h2 id="banks-heading" className="mb-3 font-semibold text-navy-900">
                Blood banks you operate
              </h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {data.bloodBanks.map((bank) => (
                  <BloodBankCard key={bank.id} bank={bank} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </PageContainer>
  );
}
