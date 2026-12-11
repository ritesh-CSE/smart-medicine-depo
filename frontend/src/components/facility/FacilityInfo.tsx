import type { ReactNode } from 'react';
import { MapPin, Navigation, Phone } from 'lucide-react';
import type { ApprovalStatus } from '../../types/api';
import { ApprovalBadge, DemoBadge } from '../ui/Badge';
import { directionsUrl } from '../../lib/format';

interface FacilityInfoProps {
  name: string;
  address: string;
  city: string;
  phone: string;
  latitude: number;
  longitude: number;
  status?: ApprovalStatus;
  isDemo?: boolean;
  locationVerified?: boolean;
  extra?: ReactNode;
}

export function FacilityInfo({ name, address, city, phone, latitude, longitude, status, isDemo, locationVerified, extra }: FacilityInfoProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-navy-900">{name}</h3>
        {status && <ApprovalBadge status={status} />}
        {isDemo && <DemoBadge />}
        {!isDemo && locationVerified === false && <span className="text-xs text-slate-500">Location not verified</span>}
        {extra}
      </div>
      <p className="flex items-center gap-1.5 text-sm text-slate-600">
        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {address}, {city}
      </p>
      <div className="flex flex-wrap gap-4 text-sm">
        <a href={`tel:${phone.replace(/[^+\d]/g, '')}`} className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline">
          <Phone className="h-3.5 w-3.5" aria-hidden />
          {phone}
        </a>
        <a
          href={directionsUrl(latitude, longitude)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline"
        >
          <Navigation className="h-3.5 w-3.5" aria-hidden />
          Directions
        </a>
      </div>
    </div>
  );
}
