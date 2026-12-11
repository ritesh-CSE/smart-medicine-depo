import { useCallback, useSyncExternalStore } from 'react';

export interface UserLocation {
  latitude: number;
  longitude: number;
  /** 'device' when from the browser's geolocation API, 'manual' when typed by the user. Never invented. */
  source: 'device' | 'manual';
  accuracyMeters?: number;
}

type GeoState = { status: 'idle' | 'locating' | 'ready' | 'error'; location: UserLocation | null; error: string | null };

/**
 * Shared in-memory store so the location chosen on one page is reused on others during the visit.
 * It is deliberately not persisted (no localStorage, no URL) because a location is personal data.
 */
let state: GeoState = { status: 'idle', location: null, error: null };
const listeners = new Set<() => void>();
const setState = (next: GeoState) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Test helper. */
export function resetGeolocationStore() {
  state = { status: 'idle', location: null, error: null };
}

const messages: Record<number, string> = {
  1: 'Location permission was denied. You can enter coordinates manually instead.',
  2: 'Your location could not be determined. You can enter coordinates manually instead.',
  3: 'Getting your location timed out. Try again or enter coordinates manually.',
};

/** Browser geolocation with a manual fallback. Coordinates are only ever the user's own. */
export function useGeolocation() {
  const current = useSyncExternalStore(subscribe, () => state);

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState({ ...state, status: 'error', error: 'This browser does not support location. Enter coordinates manually.' });
      return;
    }
    setState({ ...state, status: 'locating', error: null });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setState({
          status: 'ready',
          error: null,
          location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracyMeters: pos.coords.accuracy, source: 'device' },
        }),
      (err) => setState({ ...state, status: 'error', error: messages[err.code] ?? 'Could not get your location.' }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }, []);

  const setManual = useCallback((latitude: number, longitude: number) => {
    setState({ status: 'ready', error: null, location: { latitude, longitude, source: 'manual' } });
  }, []);

  const clear = useCallback(() => setState({ status: 'idle', location: null, error: null }), []);

  return { ...current, locate, setManual, clear };
}

export function parseCoordinate(value: string, kind: 'lat' | 'lng'): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  const limit = kind === 'lat' ? 90 : 180;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}
