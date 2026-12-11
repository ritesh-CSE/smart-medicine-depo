import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { pharmacyService } from '../../services/medicineService';
import { userService } from '../../services/accountService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, LoadingState, PageContainer } from '../../components/ui/States';
import { FacilityInfo } from '../../components/facility/FacilityInfo';
import { FacilityMap } from '../../components/map/FacilityMap';
import { facilityColors } from '../../components/map/mapTypes';
import { useGeolocation } from '../../hooks/useGeolocation';
import { Badge } from '../../components/ui/Badge';
import { FreshnessNote, StockStatusBadge, dosageLabel, formatPrice } from '../../components/medicine/StockBadge';

export function PharmacyDetailPage() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const geo = useGeolocation();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['pharmacy', id],
    queryFn: () => pharmacyService.get(id),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 30_000,
  });

  const favorite = useMutation({
    mutationFn: async (save: boolean) => {
      if (save) await userService.addFavorite(id);
      else await userService.removeFavorite(id);
    },
    onSuccess: (_d, save) => {
      toast.success(save ? 'Pharmacy saved' : 'Removed from saved pharmacies');
      void queryClient.invalidateQueries({ queryKey: ['pharmacy', id] });
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = data?.inventory.filter((r) => `${r.medicine.name} ${r.medicine.genericName}`.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];

  return (
    <PageContainer>
      {isLoading && <LoadingState label="Loading pharmacy…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-5">
          <section className="card p-6 lg:col-span-3">
            <FacilityInfo {...data} extra={data.is24x7 ? <Badge tone="teal">24 hours</Badge> : data.openingHours ? <Badge>{data.openingHours}</Badge> : undefined} />
            <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
              {user?.role === 'USER' && (
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" aria-pressed={data.isFavorite} disabled={favorite.isPending} onClick={() => favorite.mutate(!data.isFavorite)}>
                  <Heart className={`h-3.5 w-3.5 ${data.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} aria-hidden />
                  {data.isFavorite ? 'Saved' : 'Save pharmacy'}
                </button>
              )}
            </div>
          </section>
          <div className="lg:col-span-2">
            <FacilityMap
              label={`Map showing ${data.name}`}
              height={260}
              userLocation={geo.location}
              markers={[{ key: String(data.id), latitude: data.latitude, longitude: data.longitude, title: data.name, subtitle: data.address, color: facilityColors.pharmacy, locationVerified: data.locationVerified }]}
            />
            {!data.locationVerified && <p className="mt-1 text-xs text-amber-700">Map position has not been verified. Confirm the address by phone.</p>}
          </div>
          </div>

          <section className="card p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-semibold text-navy-900">Medicines listed</h2>
                <p className="text-xs text-slate-500">
                  Reported by the pharmacy. Entries not confirmed within {data.freshness.staleHours} hours are shown as unverified.
                </p>
              </div>
              <label className="text-xs text-slate-600">
                <span className="sr-only">Filter medicines</span>
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter medicines" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            {rows.length === 0 ? (
              <div className="mt-4">
                <EmptyState title={data.inventory.length ? 'No medicines match the filter' : 'This pharmacy has not listed any medicines yet'} />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Medicine</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Quantity</th>
                      <th className="py-2 pr-4">Price</th>
                      <th className="py-2">Last report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-4">
                          <Link to={`/medicines/${r.medicine.id}`} className="font-medium text-navy-900 hover:underline">
                            {r.medicine.name}
                          </Link>
                          <span className="block text-xs text-slate-500">
                            {r.medicine.genericName} · {r.medicine.strength} · {dosageLabel(r.medicine.dosageForm)}
                          </span>
                        </td>
                        <td className="py-2 pr-4">
                          <StockStatusBadge status={r.status} />
                        </td>
                        <td className="py-2 pr-4">{r.quantityConfirmed ? r.quantity : <span className="text-xs text-slate-500">Not confirmed</span>}</td>
                        <td className="py-2 pr-4">{formatPrice(r.price)}</td>
                        <td className="py-2">
                          <FreshnessNote lastVerifiedAt={r.lastVerifiedAt} freshness={r.freshness} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </PageContainer>
  );
}
