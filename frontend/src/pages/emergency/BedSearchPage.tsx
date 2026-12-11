import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ExternalLink, List, Map as MapIcon, Phone, Siren } from 'lucide-react';
import { bedService } from '../../services/emergencyService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { LocationControl } from '../../components/medicine/LocationControl';
import { FacilityMap, MapLegend } from '../../components/map/FacilityMap';
import type { MapMarker } from '../../components/map/mapTypes';
import { BedStatusBadge, SafetyNotice, bedStatusColors, bedStatusLabels } from '../../components/emergency/StatusBadges';
import { Badge, DemoBadge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { directionsUrl, formatRelativeTime } from '../../lib/format';
import type { BedSearchResult, BedStatus } from '../../types/api';

const STATUSES: BedStatus[] = ['AVAILABLE', 'UNVERIFIED_STALE', 'FULL'];

/** One pin per hospital, coloured by its best status in the current results. */
function toMarkers(rows: BedSearchResult[]): MapMarker[] {
  const rank: Record<BedStatus, number> = { AVAILABLE: 0, UNVERIFIED_STALE: 1, FULL: 2 };
  const byHospital = new Map<number, BedSearchResult[]>();
  for (const r of rows) byHospital.set(r.hospital.id, [...(byHospital.get(r.hospital.id) ?? []), r]);
  return [...byHospital.values()].map((group) => {
    const best = [...group].sort((a, b) => rank[a.status] - rank[b.status])[0];
    return {
      key: String(best.hospital.id),
      latitude: best.hospital.latitude,
      longitude: best.hospital.longitude,
      title: best.hospital.name,
      subtitle: group.map((r) => `${r.category.name}: ${r.countConfirmed ? r.availableBeds : '?'} free`).join(' · '),
      detail: best.distanceKm !== null ? `${best.distanceKm} km away` : best.hospital.address,
      color: bedStatusColors[best.status],
      href: `/hospitals/${best.hospital.id}`,
      locationVerified: best.hospital.locationVerified,
    };
  });
}

export function BedSearchPage() {
  const [params, setParams] = useSearchParams();
  const geo = useGeolocation();
  const [view, setView] = useState<'list' | 'map'>('list');
  const categoryId = params.get('categoryId') ? Number(params.get('categoryId')) : undefined;
  const emergencyOnly = params.get('emergencyOnly') === 'true';
  const availableOnly = params.get('availableOnly') === 'true';
  const radiusKm = geo.location && params.get('radiusKm') ? Number(params.get('radiusKm')) : undefined;
  const sort = geo.location && params.get('sort') === 'distance' ? 'distance' : 'relevance';

  const set = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next);
  };

  const categories = useQuery({ queryKey: ['bed-categories'], queryFn: bedService.categories, staleTime: 10 * 60_000 });
  const search = useQuery({
    queryKey: ['bed-search', categoryId, geo.location?.latitude, geo.location?.longitude, radiusKm, emergencyOnly, availableOnly, sort],
    queryFn: () => bedService.search({ categoryId, lat: geo.location?.latitude, lng: geo.location?.longitude, radiusKm, emergencyOnly, availableOnly, sort }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const items = search.data?.items ?? [];
  const meta = search.data?.meta;
  const markers = useMemo(() => toMarkers(items), [items]);

  return (
    <PageContainer>
      <PageHeader title="Emergency beds" description="Bed availability reported by approved hospitals, by ward type." />
      <p className="mb-4 flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-medium text-white" role="note">
        <Siren className="h-5 w-5 shrink-0" aria-hidden />
        In a life-threatening emergency, call your local emergency number (112 in India) or go to the nearest emergency department. Do not wait to check availability.
      </p>
      <div className="card space-y-4 p-5">
        <LocationControl location={geo.location} status={geo.status} error={geo.error} onLocate={geo.locate} onManual={geo.setManual} onClear={geo.clear} />
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs font-medium text-slate-600">
            Ward type
            <select value={categoryId ?? ''} onChange={(e) => set('categoryId', e.target.value || undefined)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All ward types</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Sort by
            <select value={sort} onChange={(e) => set('sort', e.target.value === 'relevance' ? undefined : e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="relevance">Availability first</option>
              <option value="distance" disabled={!geo.location}>
                Nearest first{geo.location ? '' : ' (set location)'}
              </option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Within
            <select disabled={!geo.location} value={radiusKm ?? ''} onChange={(e) => set('radiusKm', e.target.value || undefined)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50">
              <option value="">{geo.location ? 'Any distance' : 'Set location first'}</option>
              {[5, 10, 25, 50].map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 pb-2 text-sm text-slate-700">
            <input type="checkbox" checked={emergencyOnly} onChange={(e) => set('emergencyOnly', e.target.checked ? 'true' : undefined)} />
            Has emergency department
          </label>
          <label className="inline-flex items-center gap-2 pb-2 text-sm text-slate-700">
            <input type="checkbox" checked={availableOnly} onChange={(e) => set('availableOnly', e.target.checked ? 'true' : undefined)} />
            Only with free beds
          </label>
        </div>
      </div>

      <section className="mt-6 space-y-4" aria-live="polite">
        {search.isLoading && <LoadingState label="Checking hospitals…" />}
        {search.isError && <ErrorState message={search.error.message} onRetry={() => void search.refetch()} />}
        {meta && (
          <>
            <SafetyNotice>{meta.disclaimer}</SafetyNotice>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
              <p>
                <strong className="text-navy-900">{meta.total}</strong> ward report(s) · {STATUSES.map((s) => `${bedStatusLabels[s]} ${meta.counts[s]}`).join(' · ')} · counts older than {meta.config.staleHours} h are unverified
              </p>
              <div className="inline-flex rounded-xl border border-slate-300 p-0.5" role="group" aria-label="Result view">
                <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${view === 'list' ? 'bg-navy-800 text-white' : 'text-slate-600'}`}>
                  <List className="h-3.5 w-3.5" aria-hidden /> List
                </button>
                <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${view === 'map' ? 'bg-navy-800 text-white' : 'text-slate-600'}`}>
                  <MapIcon className="h-3.5 w-3.5" aria-hidden /> Map
                </button>
              </div>
            </div>
            {view === 'map' && items.length > 0 && (
              <div className="space-y-2">
                <FacilityMap label="Map of hospitals" markers={markers} userLocation={geo.location} radiusKm={radiusKm} height={400} />
                <MapLegend items={STATUSES.map((s) => ({ color: bedStatusColors[s], label: bedStatusLabels[s] }))} />
              </div>
            )}
            {items.length === 0 ? (
              <EmptyState title="No hospital reports beds with these filters" description="Try another ward type or a wider distance." />
            ) : (
              <ul className="space-y-3">
                {items.map((r) => (
                  <li key={r.bedId} className="card p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/hospitals/${r.hospital.id}`} className="font-semibold text-navy-900 hover:underline">
                            {r.hospital.name}
                          </Link>
                          <Badge tone="navy">{r.category.name}</Badge>
                          <BedStatusBadge status={r.status} />
                          {r.hospital.hasEmergencyDept && <Badge tone="red">Emergency dept.</Badge>}
                        </div>
                        <p className="text-sm text-slate-600">
                          {r.hospital.address}, {r.hospital.city}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {r.distanceKm !== null && <span>{r.distanceKm} km away (straight line)</span>}
                          {r.hospital.isDemo && <DemoBadge />}
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <span className="text-2xl font-bold text-navy-900">{r.countConfirmed ? r.availableBeds : '–'}</span>
                        <span className="ml-1 text-xs text-slate-500">{r.countConfirmed ? `of ${r.totalBeds} free` : 'Count not confirmed'}</span>
                        <p className={`text-xs ${r.countConfirmed ? 'text-slate-500' : 'text-rose-600'}`}>Updated {formatRelativeTime(r.lastUpdatedAt)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={`tel:${(r.hospital.emergencyPhone ?? r.hospital.phone).replace(/\s/g, '')}`} className="btn-secondary px-3 py-1.5 text-xs">
                        <Phone className="h-3.5 w-3.5" aria-hidden /> {r.hospital.emergencyPhone ? `Emergency ${r.hospital.emergencyPhone}` : `Call ${r.hospital.phone}`}
                      </a>
                      <a href={directionsUrl(r.hospital.latitude, r.hospital.longitude)} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs">
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Directions
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </PageContainer>
  );
}
