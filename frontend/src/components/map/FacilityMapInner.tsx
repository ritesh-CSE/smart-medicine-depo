import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapMarker, MapPoint } from './mapTypes';

export interface FacilityMapProps {
  markers: MapMarker[];
  userLocation?: MapPoint | null;
  radiusKm?: number;
  height?: number | string;
  selectedKey?: string | null;
  onSelect?: (key: string) => void;
  /** Accessible description of what the map shows. */
  label: string;
}

/** Neutral country-level view used only when there is nothing to show yet. */
const FALLBACK_CENTER: [number, number] = [22.5, 79];

function FitToContent({ markers, userLocation, radiusKm }: Pick<FacilityMapProps, 'markers' | 'userLocation' | 'radiusKm'>) {
  const map = useMap();
  const signature = markers.map((m) => m.key).join('|') + `|${userLocation?.latitude},${userLocation?.longitude},${radiusKm}`;
  useEffect(() => {
    const points: [number, number][] = markers.map((m) => [m.latitude, m.longitude]);
    if (userLocation) points.push([userLocation.latitude, userLocation.longitude]);
    if (points.length === 0) return;
    if (userLocation && radiusKm) {
      // Show the whole search circle.
      const lat = radiusKm / 111.195;
      const lng = lat / Math.cos((userLocation.latitude * Math.PI) / 180);
      points.push([userLocation.latitude - lat, userLocation.longitude - lng], [userLocation.latitude + lat, userLocation.longitude + lng]);
    }
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(latLngBounds(points), { padding: [24, 24], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, map]);
  return null;
}

function FlyToSelected({ markers, selectedKey }: { markers: MapMarker[]; selectedKey?: string | null }) {
  const map = useMap();
  useEffect(() => {
    const m = markers.find((x) => x.key === selectedKey);
    if (m) map.flyTo([m.latitude, m.longitude], Math.max(map.getZoom(), 14), { duration: 0.5 });
  }, [selectedKey, markers, map]);
  return null;
}

export default function FacilityMapInner({ markers, userLocation, radiusKm, height = 420, selectedKey, onSelect, label }: FacilityMapProps) {
  return (
    <div role="region" aria-label={label} className="overflow-hidden rounded-2xl border border-slate-200" style={{ height }}>
      <MapContainer center={FALLBACK_CENTER} zoom={4} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <FitToContent markers={markers} userLocation={userLocation} radiusKm={radiusKm} />
        <FlyToSelected markers={markers} selectedKey={selectedKey} />
        {userLocation && radiusKm ? (
          <Circle center={[userLocation.latitude, userLocation.longitude]} radius={radiusKm * 1000} pathOptions={{ color: '#1e3a8a', weight: 1, fillOpacity: 0.04 }} />
        ) : null}
        {userLocation && (
          <CircleMarker center={[userLocation.latitude, userLocation.longitude]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}>
            <Tooltip>Your location</Tooltip>
          </CircleMarker>
        )}
        {markers.map((m) => (
          <CircleMarker
            key={m.key}
            center={[m.latitude, m.longitude]}
            radius={m.key === selectedKey ? 11 : 8}
            pathOptions={{ color: '#fff', weight: 2, fillColor: m.color, fillOpacity: 0.95 }}
            eventHandlers={onSelect ? { click: () => onSelect(m.key) } : undefined}
          >
            <Popup>
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-navy-900">{m.title}</p>
                {m.subtitle && <p className="text-xs text-slate-600">{m.subtitle}</p>}
                {m.detail && <p className="text-xs text-slate-600">{m.detail}</p>}
                {m.locationVerified === false && <p className="text-[11px] text-amber-700">Map position not verified</p>}
                {m.href && (
                  <Link to={m.href} className="text-xs font-medium text-teal-700 hover:underline">
                    View details
                  </Link>
                )}
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
