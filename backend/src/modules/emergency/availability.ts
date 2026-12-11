import { BloodGroup } from '@prisma/client';
import { env } from '../../config/env';

const HOUR_MS = 60 * 60 * 1000;

export type BloodStatus = 'AVAILABLE' | 'LOW' | 'NONE' | 'UNVERIFIED_STALE';
export type BedStatus = 'AVAILABLE' | 'FULL' | 'UNVERIFIED_STALE';

export interface BloodConfig {
  staleHours: number;
  lowUnits: number;
}
export interface BedConfig {
  staleHours: number;
}

export const bloodConfig = (): BloodConfig => ({ staleHours: env.BLOOD_STALE_HOURS, lowUnits: env.BLOOD_LOW_UNITS });
export const bedConfig = (): BedConfig => ({ staleHours: env.BEDS_STALE_HOURS });

export const isStale = (reportedAt: Date, now: Date, staleHours: number) => now.getTime() - reportedAt.getTime() > staleHours * HOUR_MS;

/** Stale reports are never shown as live units. */
export function classifyBlood(units: number, lastVerifiedAt: Date, now = new Date(), config = bloodConfig()): BloodStatus {
  if (isStale(lastVerifiedAt, now, config.staleHours)) return 'UNVERIFIED_STALE';
  if (units <= 0) return 'NONE';
  if (units <= config.lowUnits) return 'LOW';
  return 'AVAILABLE';
}

export function classifyBeds(availableBeds: number, lastUpdatedAt: Date, now = new Date(), config = bedConfig()): BedStatus {
  if (isStale(lastUpdatedAt, now, config.staleHours)) return 'UNVERIFIED_STALE';
  return availableBeds > 0 ? 'AVAILABLE' : 'FULL';
}

export const bloodStatusRank: Record<BloodStatus, number> = { AVAILABLE: 0, LOW: 1, UNVERIFIED_STALE: 2, NONE: 3 };
export const bedStatusRank: Record<BedStatus, number> = { AVAILABLE: 0, UNVERIFIED_STALE: 1, FULL: 2 };

export const BLOOD_GROUPS = Object.values(BloodGroup);

export const BLOOD_DISCLAIMER =
  'Units are reported by the blood bank and can change quickly. Availability does not guarantee issue: blood is released only against a ' +
  "doctor's requisition after cross-matching. Call the blood bank before travelling. No donor information is collected or shown.";

export const BLOOD_GROUP_NOTICE =
  'Results show only the blood group you selected. Whether another group can be used is a clinical decision for the treating doctor and transfusion team.';

export const BED_DISCLAIMER =
  'Bed counts are reported by the hospital and change minute to minute. Reported availability does not guarantee admission: ' +
  'admission depends on clinical assessment and the hospital. In an emergency, call your local emergency number or go to the nearest emergency department.';
