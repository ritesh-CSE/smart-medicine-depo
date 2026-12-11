import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Heart, List, Map as MapIcon, MapPin, Phone, RefreshCw } from 'lucide-react';
import { medicineService, searchService } from '../../services/medicineService';
import { userService } from '../../services/accountService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { useGeolocation } from '../../hooks/useGeolocation';
import { MedicineAutocomplete } from '../../components/medicine/MedicineAutocomplete';
import { LocationControl } from '../../components/medicine/LocationControl';
import { FreshnessNote, StockStatusBadge, dosageLabel, formatPrice, stockLabels } from '../../components/medicine/StockBadge';
import { Badge, DemoBadge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { directionsUrl, formatRelativeTime } from '../../lib/format';
import { FacilityMap, MapLegend } from '../../components/map/FacilityMap';
import { stockColors, type MapMarker } from '../../components/map/mapTypes';
import { statusOrder } from './searchMap';
import type { SearchParams, SearchResult, SearchSort, StockStatus } from '../../types/api';

const STATUSES: StockStatus[] = ['IN_STOCK', 'LOW_STOCK', 'UNVERIFIED_STALE', 'OUT_OF_STOCK'];
const sortOptions: { value: SearchSort; label: string; needsLocation?: boolean }[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'distance', label: 'Nearest first', needsLocation: true },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'freshness', label: 'Recently updated' },
];

/** One pin per pharmacy, coloured by the best status among the medicines it reports on this page. */
function toMarkers(rows: SearchResult[]): MapMarker[] {
  const byPharmacy = new Map<number, SearchResult[]>();
  for (const r of rows) byPharmacy.set(r.pharmacy.id, [...(byPharmacy.get(r.pharmacy.id) ?? []), r]);
  return [...byPharmacy.values()].map((group) => {
    const best = [...group].sort((a, b) => statusOrder[a.status] - statusOrder[b.status])[0];
    const p = best.pharmacy;
    return {
      key: String(p.id),
      latitude: p.latitude,
      longitude: p.longitude,
      title: p.name,
      subtitle: group.map((r) => `${r.medicine.name}: ${stockLabels[r.status]}`).join(' · '),
      detail: best.distanceKm !== null ? `${best.distanceKm} km away` : p.address,
      color: stockColors[best.status],
      href: `/pharmacies/${p.id}`,
      locationVerified: p.locationVerified,
    };
  });
}

const num = (v: string | null) => (v === null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

function ResultCard({ row, favorite, onToggleFavorite, canFavorite }: { row: SearchResult; favorite: boolean; canFavorite: boolean; onToggleFavorite: () => void }) {
  const { medicine, pharmacy } = row;
  return (
    <li className="card p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/medicines/${medicine.id}`} className="font-semibold text-navy-900 hover:underline">
              {medicine.name}
            </Link>
            <StockStatusBadge status={row.status} />
            {medicine.isRare && <Badge tone="navy">Rare</Badge>}
            {medicine.requiresPrescription && <Badge>Prescription</Badge>}
            {row.expiringSoon && <Badge tone="amber">Batch expires soon</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {medicine.genericName} · {medicine.strength} · {dosageLabel(medicine.dosageForm)} · {medicine.category.name}
            {row.matchedOn !== 'name' && <> · matched on {row.matchedOn} name</>}
          </p>
          <div className="mt-3">
            <Link to={`/pharmacies/${pharmacy.id}`} className="font-medium text-slate-800 hover:underline">
              {pharmacy.name}
            </Link>
            <p className="text-sm text-slate-600">
              {pharmacy.address}, {pharmacy.city}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {row.distanceKm !== null && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" aria-hidden />
                  {row.distanceKm} km away (straight line)
                </span>
              )}
              <span>{pharmacy.is24x7 ? 'Open 24 hours' : pharmacy.openingHours ?? 'Hours not listed'}</span>
              {pharmacy.isDemo && <DemoBadge />}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
          <span className="text-lg font-bold text-navy-900">{formatPrice(row.price)}</span>
          <span className="text-xs text-slate-600">
            {row.quantityConfirmed ? `${row.quantity} unit(s) reported` : 'Quantity not confirmed'}
          </span>
          <FreshnessNote lastVerifiedAt={row.lastVerifiedAt} freshness={row.freshness} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`tel:${pharmacy.phone.replace(/\s/g, '')}`} className="btn-secondary px-3 py-1.5 text-xs">
          <Phone className="h-3.5 w-3.5" aria-hidden /> Call {pharmacy.phone}
        </a>
        <a href={directionsUrl(pharmacy.latitude, pharmacy.longitude)} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Directions
        </a>
        {canFavorite && (
          <button type="button" onClick={onToggleFavorite} className="btn-secondary px-3 py-1.5 text-xs" aria-pressed={favorite}>
            <Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-rose-500 text-rose-500' : ''}`} aria-hidden />
            {favorite ? 'Saved' : 'Save pharmacy'}
          </button>
        )}
      </div>
    </li>
  );
}

export function MedicineSearchPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const geo = useGeolocation();

  const q = params.get('q') ?? '';
  const medicineId = num(params.get('medicineId'));
  const sortParam = (params.get('sort') as SearchSort | null) ?? 'relevance';
  const sort: SearchSort = sortParam === 'distance' && !geo.location ? 'relevance' : sortParam;
  const radiusKm = geo.location ? num(params.get('radiusKm')) : undefined;
  const statusFilter = (params.get('status') ?? '').split(',').filter(Boolean) as StockStatus[];

  const searchParams: SearchParams = {
    q: medicineId ? undefined : q || undefined,
    medicineId,
    categoryId: num(params.get('categoryId')),
    status: statusFilter.length ? statusFilter.join(',') : undefined,
    rareOnly: params.get('rareOnly') === 'true' || undefined,
    minPrice: num(params.get('minPrice')),
    maxPrice: num(params.get('maxPrice')),
    lat: geo.location?.latitude,
    lng: geo.location?.longitude,
    radiusKm,
    sort,
    page: num(params.get('page')) ?? 1,
    pageSize: 20,
  };
  const hasQuery = Boolean(medicineId) || q.trim().length >= 2;

  const update = (changes: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (resetPage) next.delete('page');
    setParams(next, { replace: false });
  };

  const results = useQuery({
    queryKey: ['search', searchParams],
    queryFn: () => searchService.search(searchParams),
    enabled: hasQuery,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000, // live availability: re-poll every 30 s
  });

  const categories = useQuery({ queryKey: ['categories'], queryFn: medicineService.categories, staleTime: 5 * 60_000 });
  const canFavorite = user?.role === 'USER';
  const favorites = useQuery({ queryKey: ['favorites'], queryFn: userService.favorites, enabled: canFavorite });
  const favoriteIds = useMemo(() => new Set(favorites.data?.map((f) => f.pharmacy.id)), [favorites.data]);

  const toggleFavorite = useMutation({
    mutationFn: async (pharmacyId: number): Promise<void> => {
      if (favoriteIds.has(pharmacyId)) await userService.removeFavorite(pharmacyId);
      else await userService.addFavorite(pharmacyId);
    },
    onSuccess: (_d, pharmacyId) => {
      toast.success(favoriteIds.has(pharmacyId) ? 'Removed from saved pharmacies' : 'Pharmacy saved. You will be notified in-app when its stock changes.');
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleStatus = (status: StockStatus) => {
    const set = new Set(statusFilter);
    if (set.has(status)) set.delete(status);
    else set.add(status);
    update({ status: [...set].join(',') || undefined });
  };

  const [view, setView] = useState<'list' | 'map'>('list');
  const markers = useMemo(() => toMarkers(results.data?.items ?? []), [results.data]);
  const meta = results.data?.meta;
  const page = searchParams.page ?? 1;

  return (
    <PageContainer>
      <PageHeader
        title="Find medicines"
        description="Search reported stock at approved pharmacies. Availability is reported by pharmacies and can change at any time: please call before visiting."
      />

      <div className="card space-y-4 p-5">
        <MedicineAutocomplete
          initialValue={q}
          rareOnly={params.get('rareOnly') === 'true'}
          onSearch={(text) => update({ q: text, medicineId: undefined })}
          onSelect={(m) => update({ q: m.name, medicineId: String(m.id) })}
        />
        <LocationControl location={geo.location} status={geo.status} error={geo.error} onLocate={geo.locate} onManual={geo.setManual} onClear={geo.clear} />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-medium text-slate-600">
            Category
            <select
              className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
              value={params.get('categoryId') ?? ''}
              onChange={(e) => update({ categoryId: e.target.value || undefined })}
            >
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Sort by
            <select className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" value={sort} onChange={(e) => update({ sort: e.target.value })}>
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value} disabled={o.needsLocation && !geo.location}>
                  {o.label}
                  {o.needsLocation && !geo.location ? ' (set location)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Within
            <select
              className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm disabled:bg-slate-50"
              disabled={!geo.location}
              value={radiusKm ?? ''}
              onChange={(e) => update({ radiusKm: e.target.value || undefined })}
            >
              <option value="">{geo.location ? 'Any distance' : 'Set location first'}</option>
              {[2, 5, 10, 25, 50].map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Min price (₹)
            <input
              type="number"
              min={0}
              defaultValue={params.get('minPrice') ?? ''}
              onBlur={(e) => update({ minPrice: e.target.value || undefined })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Max price (₹)
            <input
              type="number"
              min={0}
              defaultValue={params.get('maxPrice') ?? ''}
              onBlur={(e) => update({ maxPrice: e.target.value || undefined })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
            />
          </label>
        </div>

        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Stock status</legend>
          {STATUSES.map((s) => {
            const on = statusFilter.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => toggleStatus(s)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${on ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                {stockLabels[s]}
                {meta && <span className="ml-1 opacity-70">({meta.facets[s]})</span>}
              </button>
            );
          })}
          <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={params.get('rareOnly') === 'true'} onChange={(e) => update({ rareOnly: e.target.checked ? 'true' : undefined })} />
            Rare medicines only
          </label>
        </fieldset>
      </div>

      <section className="mt-6" aria-live="polite">
        {!hasQuery && (
          <EmptyState title="Start typing a medicine name" description="Search by brand, product or generic name, for example “paracetamol” or “insulin”." />
        )}
        {hasQuery && results.isLoading && <LoadingState label="Searching pharmacies…" />}
        {hasQuery && results.isError && <ErrorState message={results.error.message} onRetry={() => void results.refetch()} />}
        {hasQuery && results.data && (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
              <p>
                <strong className="text-navy-900">{meta!.total}</strong> result(s)
                {meta!.matchedMedicines > 1 && <> across {meta!.matchedMedicines} matching medicines</>}
              </p>
              <div className="inline-flex rounded-xl border border-slate-300 p-0.5" role="group" aria-label="Result view">
                <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${view === 'list' ? 'bg-navy-800 text-white' : 'text-slate-600'}`}>
                  <List className="h-3.5 w-3.5" aria-hidden /> List
                </button>
                <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${view === 'map' ? 'bg-navy-800 text-white' : 'text-slate-600'}`}>
                  <MapIcon className="h-3.5 w-3.5" aria-hidden /> Map
                </button>
              </div>
              <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                <RefreshCw className={`h-3 w-3 ${results.isFetching ? 'animate-spin' : ''}`} aria-hidden />
                Updated {formatRelativeTime(meta!.generatedAt)} · refreshes every 30 s · stock older than {meta!.freshness.staleHours} h is shown as unverified
              </p>
            </div>
            {view === 'map' && results.data.items.length > 0 && (
              <div className="mb-4 space-y-2">
                <FacilityMap label="Map of search results" markers={markers} userLocation={geo.location} radiusKm={radiusKm} height={420} />
                <MapLegend items={STATUSES.map((st) => ({ color: stockColors[st], label: stockLabels[st] }))} />
                <p className="text-xs text-slate-500">Showing pharmacies on this page of results. Demo positions are approximate and unverified.</p>
              </div>
            )}
            {results.data.items.length === 0 ? (
              <EmptyState
                title="No pharmacy reports this medicine with these filters"
                description="Try removing filters, widening the distance or checking the spelling. We never suggest substitutes; ask your doctor or pharmacist about alternatives."
              />
            ) : (
              <ul className="space-y-3">
                {results.data.items.map((row) => (
                  <ResultCard
                    key={row.inventoryId}
                    row={row}
                    canFavorite={canFavorite}
                    favorite={favoriteIds.has(row.pharmacy.id)}
                    onToggleFavorite={() => toggleFavorite.mutate(row.pharmacy.id)}
                  />
                ))}
              </ul>
            )}
            {meta!.totalPages > 1 && (
              <nav className="mt-4 flex items-center justify-center gap-3" aria-label="Pagination">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, false)}>
                  Previous
                </button>
                <span className="text-xs text-slate-600">
                  Page {page} of {meta!.totalPages}
                </span>
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={page >= meta!.totalPages} onClick={() => update({ page: String(page + 1) }, false)}>
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </PageContainer>
  );
}
