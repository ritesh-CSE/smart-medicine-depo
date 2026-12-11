import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetGeolocationStore } from '../hooks/useGeolocation';

// Leaflet needs a real layout engine; in jsdom the map is replaced by a list of its pins.
vi.mock('../components/map/FacilityMap', () => ({
  FacilityMap: ({ label, markers, userLocation }: { label: string; markers: { key: string; title: string; color: string }[]; userLocation?: { latitude: number; longitude: number } | null }) => (
    <div role="region" aria-label={label} data-testid="map">
      {userLocation && <span data-testid="map-user">{`${userLocation.latitude},${userLocation.longitude}`}</span>}
      <ul>
        {markers.map((m) => (
          <li key={m.key} data-testid="map-pin" data-color={m.color}>
            {m.title}
          </li>
        ))}
      </ul>
    </div>
  ),
  MapLegend: () => null,
}));

afterEach(() => {
  cleanup();
  resetGeolocationStore();
});
