import { lazy, Suspense } from 'react';
import { LoadingState } from '../ui/States';
import type { FacilityMapProps } from './FacilityMapInner';

const Inner = lazy(() => import('./FacilityMapInner'));

/** Lazy-loaded so Leaflet (and its CSS) only download on pages that show a map. */
export function FacilityMap(props: FacilityMapProps) {
  return (
    <Suspense fallback={<div style={{ height: props.height ?? 420 }} className="rounded-2xl border border-slate-200 bg-slate-50"><LoadingState label="Loading map…" /></div>}>
      <Inner {...props} />
    </Suspense>
  );
}

export function MapLegend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-3 text-xs text-slate-600" aria-label="Map legend">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded-full ring-2 ring-white" style={{ backgroundColor: i.color }} />
          {i.label}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-3 w-3 rounded-full bg-blue-600 ring-2 ring-white" />
        You
      </li>
    </ul>
  );
}
