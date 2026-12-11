import { useState, type FormEvent } from 'react';
import { Crosshair, MapPin, X } from 'lucide-react';
import { parseCoordinate, type UserLocation } from '../../hooks/useGeolocation';

interface Props {
  location: UserLocation | null;
  status: 'idle' | 'locating' | 'ready' | 'error';
  error: string | null;
  onLocate: () => void;
  onManual: (lat: number, lng: number) => void;
  onClear: () => void;
}

/** "Use my location" with a manual latitude/longitude fallback. */
export function LocationControl({ location, status, error, onLocate, onManual, onClear }: Props) {
  const [manualOpen, setManualOpen] = useState(false);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const la = parseCoordinate(lat, 'lat');
    const ln = parseCoordinate(lng, 'lng');
    if (la === null || ln === null) {
      setFormError('Latitude must be between -90 and 90 and longitude between -180 and 180.');
      return;
    }
    setFormError(null);
    setManualOpen(false);
    onManual(la, ln);
  };

  return (
    <div className="space-y-2 text-sm">
      {location ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            <MapPin className="h-3 w-3" aria-hidden />
            {location.source === 'device' ? 'Using your device location' : 'Using the coordinates you entered'} ({location.latitude.toFixed(4)}, {location.longitude.toFixed(4)})
          </span>
          <button type="button" onClick={onClear} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            <X className="h-3 w-3" aria-hidden /> Clear location
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onLocate} disabled={status === 'locating'} className="btn-secondary px-3 py-1.5 text-xs">
            <Crosshair className="h-3.5 w-3.5" aria-hidden />
            {status === 'locating' ? 'Locating…' : 'Use my location'}
          </button>
          <button type="button" onClick={() => setManualOpen((o) => !o)} className="text-xs font-medium text-teal-700 hover:underline" aria-expanded={manualOpen}>
            Enter coordinates manually
          </button>
        </div>
      )}
      {error && !location && <p className="text-xs text-amber-700" role="alert">{error}</p>}
      {manualOpen && !location && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2" aria-label="Manual location">
          <label className="text-xs text-slate-600">
            Latitude
            <input value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" placeholder="23.0225" className="mt-1 block w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="text-xs text-slate-600">
            Longitude
            <input value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" placeholder="72.5714" className="mt-1 block w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <button type="submit" className="btn-primary px-3 py-1.5 text-xs">Set location</button>
          {formError && <p className="w-full text-xs text-rose-600" role="alert">{formError}</p>}
        </form>
      )}
    </div>
  );
}
