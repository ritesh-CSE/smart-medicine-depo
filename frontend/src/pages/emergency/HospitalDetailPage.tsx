import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Phone, Settings } from 'lucide-react';
import { bedService } from '../../services/emergencyService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { FacilityMap } from '../../components/map/FacilityMap';
import { facilityColors } from '../../components/map/mapTypes';
import { BedStatusBadge, SafetyNotice } from '../../components/emergency/StatusBadges';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer } from '../../components/ui/States';
import { formatRelativeTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

export function HospitalDetailPage() {
  const id = Number(useParams().id);
  const geo = useGeolocation();
  const { user } = useAuth();
  // Admins can see full counts but manage stock only through the facility's operator.
  const isOperator = user?.role === 'HOSPITAL_OPERATOR' || user?.role === 'BLOOD_BANK_OPERATOR';
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['hospital', id],
    queryFn: () => bedService.hospital(id),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 30_000,
  });

  return (
    <PageContainer>
      {isLoading && <LoadingState label="Loading hospital…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-5">
            <section className="card p-6 lg:col-span-3">
              <FacilityInfo {...data} extra={data.hasEmergencyDept ? <Badge tone="red">Emergency department</Badge> : <Badge>No emergency department</Badge>} />
              <div className="mt-4 flex flex-wrap gap-2">
                {data.emergencyPhone && (
                  <a href={`tel:${data.emergencyPhone.replace(/\s/g, '')}`} className="btn-primary bg-rose-600 px-3 py-1.5 text-xs hover:bg-rose-700">
                    <Phone className="h-3.5 w-3.5" aria-hidden /> Emergency {data.emergencyPhone}
                  </a>
                )}
                {data.canManage && isOperator && (
                  <Link to={`/operator/beds?hospital=${data.id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    <Settings className="h-3.5 w-3.5" aria-hidden /> Manage beds
                  </Link>
                )}
              </div>
              {data.bloodBanks.length > 0 && (
                <p className="mt-3 text-sm text-slate-600">
                  Blood bank:{' '}
                  {data.bloodBanks.map((b) => (
                    <Link key={b.id} to={`/blood-banks/${b.id}`} className="mr-2 font-medium text-teal-700 hover:underline">
                      {b.name}
                    </Link>
                  ))}
                </p>
              )}
            </section>
            <div className="lg:col-span-2">
              <FacilityMap
                label={`Map showing ${data.name}`}
                height={240}
                userLocation={geo.location}
                markers={[{ key: String(data.id), latitude: data.latitude, longitude: data.longitude, title: data.name, subtitle: data.address, color: facilityColors.hospital, locationVerified: data.locationVerified }]}
              />
            </div>
          </div>
          <section className="card space-y-4 p-6">
            <h2 className="font-semibold text-navy-900">Reported bed availability</h2>
            <SafetyNotice>{data.disclaimer}</SafetyNotice>
            {data.beds.length === 0 ? (
              <EmptyState title="This hospital has not reported bed availability" description="Call the hospital directly." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Ward</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4 text-right">Free</th>
                      <th className="py-2 pr-4 text-right">Total</th>
                      <th className="py-2 text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.beds.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 pr-4 font-medium text-slate-800">{b.category.name}</td>
                        <td className="py-2 pr-4">
                          <BedStatusBadge status={b.status} />
                        </td>
                        <td className="py-2 pr-4 text-right font-semibold">{b.availableBeds ?? <span className="text-xs font-normal text-slate-500">Not confirmed</span>}</td>
                        <td className="py-2 pr-4 text-right">{b.totalBeds}</td>
                        <td className="py-2 text-right text-xs text-slate-500">{formatRelativeTime(b.lastUpdatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-500">Counts older than {data.config.staleHours} hours are shown as unverified.</p>
          </section>
        </div>
      )}
    </PageContainer>
  );
}
