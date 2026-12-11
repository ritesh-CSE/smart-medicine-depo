import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { bloodService } from '../../services/emergencyService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { FacilityMap } from '../../components/map/FacilityMap';
import { facilityColors } from '../../components/map/mapTypes';
import { BloodStatusBadge, SafetyNotice } from '../../components/emergency/StatusBadges';
import { Badge } from '../../components/ui/Badge';
import { ErrorState, LoadingState, PageContainer } from '../../components/ui/States';
import { bloodGroupLabels } from '../../lib/roles';
import { formatRelativeTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';

export function BloodBankDetailPage() {
  const id = Number(useParams().id);
  const geo = useGeolocation();
  const { user } = useAuth();
  // Admins can see full counts but manage stock only through the facility's operator.
  const isOperator = user?.role === 'HOSPITAL_OPERATOR' || user?.role === 'BLOOD_BANK_OPERATOR';
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['blood-bank', id],
    queryFn: () => bloodService.bank(id),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 30_000,
  });

  return (
    <PageContainer>
      {isLoading && <LoadingState label="Loading blood bank…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-5">
            <section className="card p-6 lg:col-span-3">
              <FacilityInfo {...data} extra={data.is24x7 ? <Badge tone="teal">24 hours</Badge> : undefined} />
              {data.hospital && (
                <p className="mt-2 text-sm text-slate-600">
                  Part of{' '}
                  <Link to={`/hospitals/${data.hospital.id}`} className="font-medium text-teal-700 hover:underline">
                    {data.hospital.name}
                  </Link>
                </p>
              )}
              {data.canManage && isOperator && (
                <Link to={`/operator/blood?bank=${data.id}`} className="btn-secondary mt-4 px-3 py-1.5 text-xs">
                  <Settings className="h-3.5 w-3.5" aria-hidden /> Manage blood stock
                </Link>
              )}
            </section>
            <div className="lg:col-span-2">
              <FacilityMap
                label={`Map showing ${data.name}`}
                height={240}
                userLocation={geo.location}
                markers={[{ key: String(data.id), latitude: data.latitude, longitude: data.longitude, title: data.name, subtitle: data.address, color: facilityColors.blood_bank, locationVerified: data.locationVerified }]}
              />
            </div>
          </div>
          <section className="card space-y-4 p-6">
            <h2 className="font-semibold text-navy-900">Reported units by blood group</h2>
            <SafetyNotice>{data.disclaimer}</SafetyNotice>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {data.inventory.map((g) => (
                <li key={g.bloodGroup} className="rounded-xl border border-slate-200 p-3 text-center">
                  <p className="text-lg font-bold text-rose-700">{bloodGroupLabels[g.bloodGroup]}</p>
                  {g.reported ? (
                    <>
                      <p className="text-2xl font-bold text-navy-900">{g.units ?? '–'}</p>
                      <p className="text-[11px] text-slate-500">{g.units === null ? 'not confirmed' : 'unit(s)'}</p>
                      <div className="mt-1 flex justify-center">
                        <BloodStatusBadge status={g.status} />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">Reported {formatRelativeTime(g.lastVerifiedAt)}</p>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Not reported</p>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">
              “Low” means {data.config.lowUnits} or fewer units. Reports older than {data.config.staleHours} hours are shown as unverified.
            </p>
          </section>
        </div>
      )}
    </PageContainer>
  );
}
