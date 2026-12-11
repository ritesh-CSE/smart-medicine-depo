export interface MapMarker {
  key: string;
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  detail?: string;
  /** Fill colour of the circle marker. */
  color: string;
  href?: string;
  /** Shown in the popup so nobody mistakes a demo pin for a verified address. */
  locationVerified?: boolean;
}

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export const facilityColors = {
  pharmacy: '#139f98',
  hospital: '#e11d48',
  blood_bank: '#7c3aed',
} as const;

export const stockColors = {
  IN_STOCK: '#059669',
  LOW_STOCK: '#d97706',
  OUT_OF_STOCK: '#e11d48',
  UNVERIFIED_STALE: '#94a3b8',
} as const;
