import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Droplets, ExternalLink, Hospital, Phone, Pill } from 'lucide-react';
import { locatorService } from '../../services/medicineService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { LocationControl } from '../../components/medicine/LocationControl';
import { FacilityMap, MapLegend } from '../../components/map/FacilityMap';
import { facilityColors, type MapMarker } from '../../components/map/mapTypes';
import { Badge, DemoBadge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { directionsUrl } from '../../lib/format';
import type { FacilityType, NearbyFacility } from '../../types/api';

const typeMeta: Record<FacilityType, { label: string; plural: string; icon: typeof Pill }> = {
  pharmacy: { label: 'Pharmacy', plural: 'Pharmacies', icon: Pill },
  hospital: { label: 'Hospital', plural: 'Hospitals', icon: Hospital },
  blood_bank: { label: 'Blood bank', plural: 'Blood banks', icon: Droplets },
};
const ALL_TYPES: FacilityType[] = ['pharmacy', 'hospital', 'blood_bank'];

const detailPaths: Record<FacilityType, string> = { pharmacy: '/pharmacies', hospital: '/hospitals', blood_bank: '/blood-banks' };
const detailHref = (f: NearbyFacility) => `${detailPaths[f.type]}/${f.id}`;
const keyOf = (f: NearbyFacility) => `${f.type}-${f.id}`;

export function NearbyPage() {
  const geo = useGeolocation();
  const [radiusKm, setRadiusKm] = useState(5);
  const [types, setTypes] = useState<FacilityType[]>(ALL_TYPES);
  const [selected, setSelected] = useState<string | null>(null);
  const loc = geo.location;

  const nearby = useQuery({
    queryKey: ['nearby', loc?.latitude, loc?.longitude, radiusKm, types],
    queryFn: () => locatorService.nearby({ lat: loc!.latitude, lng: loc!.longitude, radiusKm, types: types.join(',') }),
    enabled: Boolean(loc) && types.length > 0,
    placeholderData: keepPreviousData,
  });

  const items = nearby.data?.items ?? [];
  const markers: MapMarker[] = useMemo(
    () =>
      items.map((f) => ({
        key: keyOf(f),
        latitude: f.latitude,
        longitude: f.longitude,
        title: f.name,
        subtitle: `${typeMeta[f.type].label} · ${f.distanceKm} km`,
        detail: f.address,
        color: facilityColors[f.type],
        href: detailHref(f),
        locationVerified: f.locationVerified,
      })),
    [items],
  );

  const toggleType = (t: FacilityType) => setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  return (
    <PageContainer>
      <PageHeader title="Nearby facilities" description="Approved pharmacies, hospitals and blood banks around you. Distances are straight-line, not road distance." />
      <div className="card space-y-4 p-5">
        <LocationControl location={loc} status={geo.status} error={geo.error} onLocate={geo.locate} onManual={geo.setManual} onClear={geo.clear} />
        <div className="flex flex-wrap items-end gap-4">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-xs font-medium text-slate-600">Show</legend>
            {ALL_TYPES.map((t) => {
              const on = types.includes(t);
              const Icon = typeMeta[t].icon;
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleType(t)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${on ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {typeMeta[t].plural}
                  {nearby.data && on && <span className="opacity-70">({nearby.data.meta.counts[t]})</span>}
                </button>
              );
            })}
          </fieldset>
          <label className="text-xs font-medium text-slate-600">
            Radius
            <select value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {[2, 5, 10, 25, 50].map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {!loc && (
        <div className="mt-6">
          <EmptyState title="Set your location to see what is nearby" description="Use your device location or type coordinates. Your location is used only for this visit and is not saved." />
        </div>
      )}
      {loc && types.length === 0 && <div className="mt-6"><EmptyState title="Choose at least one facility type" /></div>}
      {loc && types.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          <div className="space-y-2 lg:col-span-3">
            <FacilityMap label="Map of nearby facilities" markers={markers} userLocation={loc} radiusKm={radiusKm} selectedKey={selected} onSelect={setSelected} height={480} />
            <MapLegend items={ALL_TYPES.map((t) => ({ color: facilityColors[t], label: typeMeta[t].plural }))} />
            <p className="text-xs text-slate-500">Demo facility positions are approximate and unverified. Map data © OpenStreetMap contributors.</p>
          </div>
          <section className="lg:col-span-2" aria-live="polite">
            {nearby.isLoading && <LoadingState label="Finding facilities…" />}
            {nearby.isError && <ErrorState message={nearby.error.message} onRetry={() => void nearby.refetch()} />}
            {nearby.data && items.length === 0 && <EmptyState title={`Nothing within ${radiusKm} km`} description="Try a larger radius." />}
            {items.length > 0 && (
              <>
                <p className="mb-2 text-sm text-slate-600">
                  <strong className="text-navy-900">{nearby.data!.meta.total}</strong> within {radiusKm} km
                  {nearby.data!.meta.truncated && ` (showing nearest ${items.length})`}
                </p>
                <ul className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                  {items.map((f) => {
                    const Icon = typeMeta[f.type].icon;
                    const href = detailHref(f);
                    const isSel = selected === keyOf(f);
                    return (
                      <li key={keyOf(f)} className={`card p-4 ${isSel ? 'ring-2 ring-teal-400' : ''}`}>
                        <button type="button" onClick={() => setSelected(keyOf(f))} className="w-full text-left">
                          <span className="flex items-center gap-2">
                            <Icon className="h-4 w-4 shrink-0" style={{ color: facilityColors[f.type] }} aria-hidden />
                            <span className="font-medium text-navy-900">{f.name}</span>
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500">
                            {typeMeta[f.type].label} · {f.distanceKm} km · {f.address}
                          </span>
                        </button>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {f.is24x7 && <Badge tone="teal">24 hours</Badge>}
                          {f.type === 'hospital' && (f.hasEmergencyDept ? <Badge tone="red">Emergency dept.</Badge> : <Badge>No emergency dept.</Badge>)}
                          {f.isDemo && <DemoBadge />}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <a href={`tel:${(f.emergencyPhone ?? f.phone).replace(/\s/g, '')}`} className="btn-secondary px-2.5 py-1 text-xs">
                            <Phone className="h-3.5 w-3.5" aria-hidden /> {f.emergencyPhone ? `Emergency ${f.emergencyPhone}` : f.phone}
                          </a>
                          <a href={directionsUrl(f.latitude, f.longitude)} target="_blank" rel="noreferrer" className="btn-secondary px-2.5 py-1 text-xs">
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Directions
                          </a>
                          {href && (
                            <Link to={href} className="btn-secondary px-2.5 py-1 text-xs">
                              Details
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      )}
    </PageContainer>
  );
}
