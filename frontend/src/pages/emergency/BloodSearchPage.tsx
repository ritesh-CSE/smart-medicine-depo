import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ExternalLink, List, Map as MapIcon, Phone } from 'lucide-react';
import { bloodService } from '../../services/emergencyService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { LocationControl } from '../../components/medicine/LocationControl';
import { FacilityMap, MapLegend } from '../../components/map/FacilityMap';
import type { MapMarker } from '../../components/map/mapTypes';
import { BloodStatusBadge, SafetyNotice, bloodStatusColors, bloodStatusLabels } from '../../components/emergency/StatusBadges';
import { Badge, DemoBadge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { bloodGroupLabels } from '../../lib/roles';
import { directionsUrl, formatRelativeTime } from '../../lib/format';
import type { BloodGroup, BloodStatus } from '../../types/api';

const GROUPS = Object.keys(bloodGroupLabels) as BloodGroup[];
const STATUSES: BloodStatus[] = ['AVAILABLE', 'LOW', 'UNVERIFIED_STALE', 'NONE'];

export function BloodSearchPage() {
  const [params, setParams] = useSearchParams();
  const geo = useGeolocation();
  const [view, setView] = useState<'list' | 'map'>('list');
  const group = params.get('group') as BloodGroup | null;
  const validGroup = group && GROUPS.includes(group) ? group : null;
  const availableOnly = params.get('availableOnly') === 'true';
  const radiusKm = geo.location && params.get('radiusKm') ? Number(params.get('radiusKm')) : undefined;
  const sort = geo.location && params.get('sort') === 'distance' ? 'distance' : 'relevance';

  const set = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next);
  };

  const search = useQuery({
    queryKey: ['blood-search', validGroup, geo.location?.latitude, geo.location?.longitude, radiusKm, availableOnly, sort],
    queryFn: () =>
      bloodService.search({ bloodGroup: validGroup!, lat: geo.location?.latitude, lng: geo.location?.longitude, radiusKm, availableOnly, sort }),
    enabled: Boolean(validGroup),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const items = search.data?.items ?? [];
  const meta = search.data?.meta;

  const markers: MapMarker[] = useMemo(
    () =>
      items.map((r) => ({
        key: String(r.inventoryId),
        latitude: r.bloodBank.latitude,
        longitude: r.bloodBank.longitude,
        title: r.bloodBank.name,
        subtitle: `${bloodGroupLabels[r.bloodGroup]}: ${bloodStatusLabels[r.status]}${r.units !== null ? ` (${r.units} units)` : ''}`,
        detail: r.distanceKm !== null ? `${r.distanceKm} km away` : r.bloodBank.address,
        color: bloodStatusColors[r.status],
        href: `/blood-banks/${r.bloodBank.id}`,
        locationVerified: r.bloodBank.locationVerified,
      })),
    [items],
  );

  return (
    <PageContainer>
      <PageHeader title="Blood availability" description="Units reported by approved blood banks. Choose the blood group you need." />
      <div className="card space-y-4 p-5">
        <fieldset>
          <legend className="mb-2 text-xs font-medium text-slate-600">Blood group</legend>
          <div className="flex flex-wrap gap-2">
            {GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={validGroup === g}
                onClick={() => set('group', g)}
                className={`min-w-[3.5rem] rounded-xl border px-3 py-2 text-sm font-bold ${validGroup === g ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white text-navy-900 hover:bg-slate-50'}`}
              >
                {bloodGroupLabels[g]}
              </button>
            ))}
          </div>
        </fieldset>
        <LocationControl location={geo.location} status={geo.status} error={geo.error} onLocate={geo.locate} onManual={geo.setManual} onClear={geo.clear} />
        <div className="flex flex-wrap items-end gap-4">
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
            <input type="checkbox" checked={availableOnly} onChange={(e) => set('availableOnly', e.target.checked ? 'true' : undefined)} />
            Only banks reporting units
          </label>
        </div>
      </div>

      <section className="mt-6 space-y-4" aria-live="polite">
        {!validGroup && <EmptyState title="Choose a blood group" description="Results show only the exact group you select." />}
        {validGroup && search.isLoading && <LoadingState label="Checking blood banks…" />}
        {validGroup && search.isError && <ErrorState message={search.error.message} onRetry={() => void search.refetch()} />}
        {validGroup && meta && (
          <>
            <SafetyNotice>{meta.disclaimer}</SafetyNotice>
            <p className="text-xs text-slate-500">{meta.groupNotice}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
              <p>
                <strong className="text-navy-900">{meta.total}</strong> blood bank(s) for {bloodGroupLabels[validGroup]} ·{' '}
                {STATUSES.map((s) => `${bloodStatusLabels[s]} ${meta.counts[s]}`).join(' · ')}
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
                <FacilityMap label="Map of blood banks" markers={markers} userLocation={geo.location} radiusKm={radiusKm} height={400} />
                <MapLegend items={STATUSES.map((s) => ({ color: bloodStatusColors[s], label: bloodStatusLabels[s] }))} />
              </div>
            )}
            {items.length === 0 ? (
              <EmptyState title="No blood bank reports this group with these filters" description="Try removing filters or widening the distance, and contact your hospital's blood bank directly." />
            ) : (
              <ul className="space-y-3">
                {items.map((r) => (
                  <li key={r.inventoryId} className="card p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/blood-banks/${r.bloodBank.id}`} className="font-semibold text-navy-900 hover:underline">
                            {r.bloodBank.name}
                          </Link>
                          <BloodStatusBadge status={r.status} />
                          {r.bloodBank.is24x7 && <Badge tone="teal">24 hours</Badge>}
                        </div>
                        <p className="text-sm text-slate-600">
                          {r.bloodBank.address}, {r.bloodBank.city}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {r.distanceKm !== null && <span>{r.distanceKm} km away (straight line)</span>}
                          {r.bloodBank.hospital && <span>At {r.bloodBank.hospital.name}</span>}
                          {r.bloodBank.isDemo && <DemoBadge />}
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <span className="text-2xl font-bold text-navy-900">{r.unitsConfirmed ? r.units : '–'}</span>
                        <span className="ml-1 text-xs text-slate-500">{r.unitsConfirmed ? `unit(s) of ${bloodGroupLabels[r.bloodGroup]} reported` : 'Units not confirmed'}</span>
                        <p className={`text-xs ${r.unitsConfirmed ? 'text-slate-500' : 'text-rose-600'}`}>Reported {formatRelativeTime(r.lastVerifiedAt)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={`tel:${r.bloodBank.phone.replace(/\s/g, '')}`} className="btn-secondary px-3 py-1.5 text-xs">
                        <Phone className="h-3.5 w-3.5" aria-hidden /> Call {r.bloodBank.phone}
                      </a>
                      <a href={directionsUrl(r.bloodBank.latitude, r.bloodBank.longitude)} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs">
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
