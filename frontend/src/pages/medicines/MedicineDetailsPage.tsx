import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Info, Search } from 'lucide-react';
import { medicineService } from '../../services/medicineService';
import { ErrorState, LoadingState, PageContainer } from '../../components/ui/States';
import { Badge } from '../../components/ui/Badge';
import { dosageLabel, formatPrice, stockLabels } from '../../components/medicine/StockBadge';
import { formatRelativeTime } from '../../lib/format';
import type { StockStatus } from '../../types/api';

const order: StockStatus[] = ['IN_STOCK', 'LOW_STOCK', 'UNVERIFIED_STALE', 'OUT_OF_STOCK'];

export function MedicineDetailsPage() {
  const id = Number(useParams().id);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['medicine', id],
    queryFn: () => medicineService.get(id),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: 60_000,
  });

  if (!Number.isInteger(id) || id <= 0) return <PageContainer><ErrorState message="Invalid medicine link." /></PageContainer>;

  return (
    <PageContainer>
      {isLoading && <LoadingState label="Loading medicine…" />}
      {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
      {data && (
        <div className="grid gap-6 lg:grid-cols-3">
          <section className="card p-6 lg:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-navy-900">{data.name}</h1>
              {data.isRare && <Badge tone="navy">Rare medicine</Badge>}
              {data.requiresPrescription && <Badge>Prescription required</Badge>}
              {!data.isActive && <Badge tone="red">Inactive</Badge>}
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              {[
                ['Generic name', data.genericName],
                ['Brand', data.brandName],
                ['Strength', data.strength],
                ['Form', dosageLabel(data.dosageForm)],
                ['Manufacturer', data.manufacturer],
                ['Category', data.category.name],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="font-medium text-slate-800">{v}</dd>
                </div>
              ))}
            </dl>
            {data.description && <p className="mt-4 text-sm leading-relaxed text-slate-600">{data.description}</p>}
            <p className="mt-4 text-xs text-slate-500">General product information only. It is not medical advice; follow your prescriber's instructions.</p>
          </section>

          <aside className="card p-6">
            <h2 className="font-semibold text-navy-900">Reported availability</h2>
            <p className="text-xs text-slate-500">Across {data.availability.pharmaciesListing} approved pharmacies that list it.</p>
            <ul className="mt-3 space-y-1 text-sm">
              {order.map((s) => (
                <li key={s} className="flex justify-between">
                  <span className="text-slate-600">{stockLabels[s]}</span>
                  <span className="font-semibold text-navy-900">{data.availability[s]}</span>
                </li>
              ))}
            </ul>
            {data.availability.priceRange && (
              <p className="mt-3 text-sm text-slate-700">
                Price {formatPrice(data.availability.priceRange.min)}
                {data.availability.priceRange.max !== data.availability.priceRange.min && <> – {formatPrice(data.availability.priceRange.max)}</>}
                <span className="block text-xs text-slate-500">From pharmacies with confirmed stock</span>
              </p>
            )}
            {data.availability.lastVerifiedAt && <p className="mt-2 text-xs text-slate-500">Latest report {formatRelativeTime(data.availability.lastVerifiedAt)}</p>}
            <Link to={`/search?q=${encodeURIComponent(data.name)}&medicineId=${data.id}`} className="btn-primary mt-4 w-full">
              <Search className="h-4 w-4" aria-hidden /> See pharmacies
            </Link>
          </aside>

          {data.sameGeneric.length > 0 && (
            <section className="card p-6 lg:col-span-3">
              <h2 className="font-semibold text-navy-900">Other products with the same generic name</h2>
              <p className="mt-2 flex gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900" role="note">
                <Info className="h-4 w-4 shrink-0" aria-hidden />
                {data.sameGenericNotice}
              </p>
              <ul className="mt-3 divide-y divide-slate-100">
                {data.sameGeneric.map((m) => (
                  <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                    <Link to={`/medicines/${m.id}`} className="font-medium text-navy-900 hover:underline">
                      {m.name}
                    </Link>
                    <span className="text-xs text-slate-500">
                      {m.strength} · {dosageLabel(m.dosageForm)} · {m.manufacturer}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </PageContainer>
  );
}
