import { apiGet, apiGetPaged, apiPost, apiPut } from '../lib/api';
import { cleanParams } from './medicineService';
import type {
  BedCategory,
  BedHistoryItem,
  BedSearchMeta,
  BedSearchResult,
  BloodBankDetail,
  BloodGroup,
  BloodHistoryItem,
  BloodSearchMeta,
  BloodSearchResult,
  FacilityPayload,
  HospitalBedDetail,
  HospitalDetail,
  PaginationMeta,
  PublicBloodBank,
  PublicHospital,
} from '../types/api';

export interface BloodSearchParams {
  bloodGroup: BloodGroup;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  availableOnly?: boolean;
  sort?: 'relevance' | 'distance' | 'units' | 'freshness';
}

export interface BedSearchParams {
  categoryId?: number;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  emergencyOnly?: boolean;
  availableOnly?: boolean;
  sort?: 'relevance' | 'distance' | 'available' | 'freshness';
}

export const bloodService = {
  search: (params: BloodSearchParams) => apiGetPaged<BloodSearchResult, BloodSearchMeta>('/blood/search', cleanParams(params)),
  bank: (id: number) => apiGet<BloodBankDetail>(`/blood-banks/${id}`),
  setUnits: (bankId: number, bloodGroup: BloodGroup, units: number, note?: string) =>
    apiPut<{ id: number; units: number; status: string; previousUnits: number | null }>(`/blood-banks/${bankId}/inventory/${bloodGroup}`, note ? { units, note } : { units }),
  verify: (bankId: number) => apiPost<{ verifiedGroups: number }>(`/blood-banks/${bankId}/verify`, {}),
  history: (bankId: number, page = 1) => apiGetPaged<BloodHistoryItem, PaginationMeta>(`/blood-banks/${bankId}/history`, { page, pageSize: 10 }),
  register: (payload: FacilityPayload & { licenseNumber: string; is24x7: boolean; hospitalId?: number | null }) => apiPost<PublicBloodBank>('/blood-banks', payload),
  update: (id: number, payload: Partial<FacilityPayload & { is24x7: boolean }>) => apiPut<PublicBloodBank>(`/blood-banks/${id}`, payload),
};

export const bedService = {
  categories: () => apiGet<BedCategory[]>('/beds/categories'),
  search: (params: BedSearchParams) => apiGetPaged<BedSearchResult, BedSearchMeta>('/beds/search', cleanParams(params)),
  hospital: (id: number) => apiGet<HospitalDetail>(`/hospitals/${id}`),
  setBeds: (hospitalId: number, categoryId: number, totalBeds: number, occupiedBeds: number, note?: string) =>
    apiPut<HospitalBedDetail>(`/hospitals/${hospitalId}/beds/${categoryId}`, { totalBeds, occupiedBeds, ...(note ? { note } : {}) }),
  verify: (hospitalId: number) => apiPost<{ verifiedCategories: number }>(`/hospitals/${hospitalId}/verify`, {}),
  history: (hospitalId: number, page = 1) => apiGetPaged<BedHistoryItem, PaginationMeta>(`/hospitals/${hospitalId}/history`, { page, pageSize: 10 }),
  register: (payload: FacilityPayload & { registrationNumber: string; emergencyPhone?: string | null; hasEmergencyDept: boolean }) => apiPost<PublicHospital>('/hospitals', payload),
  update: (id: number, payload: Partial<FacilityPayload & { emergencyPhone: string | null; hasEmergencyDept: boolean }>) => apiPut<PublicHospital>(`/hospitals/${id}`, payload),
};
