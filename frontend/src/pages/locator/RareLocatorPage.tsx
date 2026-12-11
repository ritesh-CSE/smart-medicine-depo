import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Info, Phone, ShieldAlert } from 'lucide-react';
import { locatorService } from '../../services/medicineService';
import { useGeolocation } from '../../hooks/useGeolocation';
import { MedicineAutocomplete } from '../../components/medicine/MedicineAutocomplete';
import { LocationControl } from '../../components/medicine/LocationControl';
import { FreshnessNote, StockStatusBadge, dosageLabel, formatPrice, stockLabels } from '../../components/medicine/StockBadge';
import { FacilityMap, MapLegend } from '../../components/map/FacilityMap';
import { stockColors, type MapMarker } from '../../components/map/mapTypes';
import { Badge, DemoBadge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, LoadingState, PageContainer, PageHeader } from '../../components/ui/States';
import { directionsUrl } from '../../lib/format';
import type { RareLocatorResponse } from '../../types/api';

function RareMedicineBrowser() {
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['rare-medicines'], queryFn: locatorService.rareMedicines, refetchInterval: 60_000 });
  if (isLoading) return <LoadingState label="Loading rare medicines…" />;
  if (isError) return <ErrorState message={error.message} />;
  if (!data?.length) return <EmptyState title="No rare medicines in the catalogue" />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.map((m) => (
        <li key={m.id}>
          <Link to={`/rare/${m.id}`} className="card block h-full p-4 transition hover:ring-2 hover:ring-teal-300">
            <span className="font-medium text-navy-900">{m.name}</span>
            <span className="block text-xs text-slate-500">
              {m.genericName} · {m.strength} · {dosageLabel(m.dosageForm)}
            </span>
            <span className="mt-2 flex flex-wrap gap-1">
              {m.availableAt > 0 ? <Badge tone="green">Reported at {m.availableAt} pharmac{m.availableAt === 1 ? 'y' : 'ies'}</Badge> : <Badge tone="red">No confirmed stock</Badge>}
              {m.unverifiedAt > 0 && <Badge>{m.unverifiedAt} unverified</Badge>}
              {m.requiresPrescription && <Badge>Prescription</Badge>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Guidance({ data }: { data: RareLocatorResponse }) {
  return (
    <aside className="card space-y-3 p-5" aria-label="Before you go">
      <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900" role="note">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden />
        {data.substitutionPolicy}
      </p>
      <h2 className="font-semibold text-navy-900">Before you go</h2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
        {data.guidance.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
    </aside>
  );
}

function RareResults({ id }: { id: number }) {
  const geo = useGeolocation();
  const loc = geo.location;
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['rare', id, loc?.latitude, loc?.longitude],
    queryFn: () => locatorService.rare(id, loc ? { lat: loc.latitude, lng: loc.longitude } : undefined),
    refetchInterval: 30_000,
  });
  const data = query.data;

  const markers: MapMarker[] = useMemo(
    () =>
      (data?.results ?? []).map((r) => ({
        key: String(r.inventoryId),
        latitude: r.pharmacy.latitude,
        longitude: r.pharmacy.longitude,
        title: r.pharmacy.name,
        subtitle: `${stockLabels[r.status]}${r.distanceKm !== null ? ` · ${r.distanceKm} km` : ''}`,
        detail: r.pharmacy.phone,
        color: stockColors[r.status],
        href: `/pharmacies/${r.pharmacy.id}`,
        locationVerified: r.pharmacy.locationVerified,
      })),
    [data],
  );

  if (query.isLoading) return <LoadingState label="Locating this medicine…" />;
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!data) return null;
  const { medicine, summary } = data;

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-bold text-navy-900">{medicine.name}</h2>
          {medicine.isRare && <Badge tone="navy">Rare medicine</Badge>}
          {medicine.requiresPrescription && <Badge>Prescription required</Badge>}
        </div>
        <p className="text-sm text-slate-600">
          {medicine.genericName} · {medicine.strength} · {dosageLabel(medicine.dosageForm)} · {medicine.manufacturer}
        </p>
        <div className="mt-4">
          <LocationControl location={loc} status={geo.status} error={geo.error} onLocate={geo.locate} onManual={geo.setManual} onClear={geo.clear} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-emerald-50 p-3">
            <dt className="text-xs text-emerald-800">Reported available</dt>
            <dd className="text-2xl font-bold text-emerald-900">{summary.available}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Unverified / stale</dt>
            <dd className="text-2xl font-bold text-navy-900">{summary.unverified}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Out of stock</dt>
            <dd className="text-2xl font-bold text-navy-900">{summary.outOfStock}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Nearest available</dt>
            <dd className="text-sm font-semibold text-navy-900">
              {summary.nearestAvailable ? `${summary.nearestAvailable.distanceKm} km · ${summary.nearestAvailable.name}` : loc ? 'None reported' : 'Set your location'}
            </dd>
          </div>
        </dl>
        {summary.bands && (
          <p className="mt-3 text-xs text-slate-600" aria-label="Availability by distance">
            Available within:{' '}
            {summary.bands.map((b) => `${b.withinKm === null ? 'any distance' : `${b.withinKm} km`}: ${b.available}`).join(' · ')}
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {data.results.length === 0 ? (
            <EmptyState
              title="No approved pharmacy lists this medicine"
              description="Ask your prescribing doctor or a hospital pharmacy about sourcing it. We do not suggest substitutes."
            />
          ) : (
            <>
              <FacilityMap label={`Pharmacies listing ${medicine.name}`} markers={markers} userLocation={loc} selectedKey={selected} onSelect={setSelected} height={360} />
              <MapLegend items={(['IN_STOCK', 'LOW_STOCK', 'UNVERIFIED_STALE', 'OUT_OF_STOCK'] as const).map((s) => ({ color: stockColors[s], label: stockLabels[s] }))} />
              <ul className="space-y-2">
                {data.results.map((r) => (
                  <li key={r.inventoryId} className={`card p-4 ${selected === String(r.inventoryId) ? 'ring-2 ring-teal-400' : ''}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <button type="button" className="text-left" onClick={() => setSelected(String(r.inventoryId))}>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-navy-900">{r.pharmacy.name}</span>
                          <StockStatusBadge status={r.status} />
                        </span>
                        <span className="block text-xs text-slate-500">
                          {r.distanceKm !== null && `${r.distanceKm} km · `}
                          {r.pharmacy.address}, {r.pharmacy.city}
                        </span>
                      </button>
                      <div className="text-right">
                        <span className="font-semibold text-navy-900">{formatPrice(r.price)}</span>
                        <span className="block text-xs text-slate-600">{r.quantityConfirmed ? `${r.quantity} unit(s) reported` : 'Quantity not confirmed'}</span>
                        <FreshnessNote lastVerifiedAt={r.lastVerifiedAt} freshness={r.freshness} />
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <a href={`tel:${r.pharmacy.phone.replace(/\s/g, '')}`} className="btn-secondary px-2.5 py-1 text-xs">
                        <Phone className="h-3.5 w-3.5" aria-hidden /> Call to reserve
                      </a>
                      <a href={directionsUrl(r.pharmacy.latitude, r.pharmacy.longitude)} target="_blank" rel="noreferrer" className="btn-secondary px-2.5 py-1 text-xs">
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Directions
                      </a>
                      {r.pharmacy.isDemo && <DemoBadge />}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <Guidance data={data} />
      </div>
    </div>
  );
}

export function RareLocatorPage() {
  const params = useParams();
  const id = params.id ? Number(params.id) : null;
  const navigate = useNavigate();

  return (
    <PageContainer>
      <PageHeader
        title="Rare medicine locator"
        description="Find which pharmacies report a specific rare or specialty medicine, nearest available first. Only the exact product you choose is searched."
        actions={id ? <Link to="/rare" className="btn-secondary">All rare medicines</Link> : undefined}
      />
      <div className="card mb-6 p-5">
        <MedicineAutocomplete
          rareOnly
          placeholder="Search rare medicines by name or generic"
          onSelect={(m) => navigate(`/rare/${m.id}`)}
          onSearch={(q) => navigate(`/search?q=${encodeURIComponent(q)}&rareOnly=true`)}
        />
        <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
          <Info className="h-3.5 w-3.5" aria-hidden /> Pick a medicine from the suggestions to locate it.
        </p>
      </div>
      {id && Number.isInteger(id) && id > 0 ? <RareResults id={id} /> : <RareMedicineBrowser />}
    </PageContainer>
  );
}
