import { apiGet, apiGetPaged, apiPost, apiPut } from '../lib/api';
import type {
  InventoryHistoryItem,
  InventoryPayload,
  MedicineCategory,
  NearbyFacility,
  NearbyMeta,
  RareLocatorResponse,
  RareMedicineListItem,
  MedicineDetail,
  MedicinePayload,
  MedicineSuggestion,
  MedicineSummary,
  OwnerInventoryItem,
  OwnerInventoryMeta,
  PaginationMeta,
  PharmacyAnalytics,
  PharmacyDetail,
  PharmacyPayload,
  PublicPharmacy,
  SearchMeta,
  SearchParams,
  SearchResult,
} from '../types/api';

/** Drops empty values so the URL only carries filters that are set. */
export function cleanParams<T extends object>(params: T): Partial<T> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null && v !== false)) as Partial<T>;
}

export const medicineService = {
  categories: () => apiGet<MedicineCategory[]>('/medicines/categories'),
  suggest: (q: string, rareOnly = false) => apiGet<MedicineSuggestion[]>('/medicines/suggest', cleanParams({ q, rareOnly })),
  list: (params: { page?: number; pageSize?: number; q?: string; categoryId?: number; isRare?: boolean; includeInactive?: boolean }) =>
    apiGetPaged<MedicineSummary>('/medicines', cleanParams(params)),
  get: (id: number) => apiGet<MedicineDetail>(`/medicines/${id}`),
  create: (payload: MedicinePayload) => apiPost<MedicineSummary>('/medicines', payload),
  update: (id: number, payload: Partial<MedicinePayload>) => apiPut<MedicineSummary>(`/medicines/${id}`, payload),
};

export const searchService = {
  search: (params: SearchParams) => apiGetPaged<SearchResult, SearchMeta>('/inventory/search', cleanParams(params)),
};

export const pharmacyService = {
  list: (params: { page?: number; pageSize?: number; q?: string; city?: string; lat?: number; lng?: number }) =>
    apiGetPaged<PublicPharmacy>('/pharmacies', cleanParams(params)),
  get: (id: number) => apiGet<PharmacyDetail>(`/pharmacies/${id}`),
  register: (payload: PharmacyPayload) => apiPost<PublicPharmacy>('/pharmacies', payload),
  update: (id: number, payload: Partial<PharmacyPayload>) => apiPut<PublicPharmacy>(`/pharmacies/${id}`, payload),
};

export const inventoryService = {
  mine: (pharmacyId: number) => apiGetPaged<OwnerInventoryItem, OwnerInventoryMeta>('/inventory/mine', { pharmacyId }),
  create: (payload: InventoryPayload & { pharmacyId: number; medicineId: number }) => apiPost<OwnerInventoryItem>('/inventory', payload),
  update: (id: number, payload: Partial<InventoryPayload>) => apiPut<OwnerInventoryItem & { changeType: string }>(`/inventory/${id}`, payload),
  verify: (id: number) => apiPost<OwnerInventoryItem>(`/inventory/${id}/verify`, {}),
  history: (params: { pharmacyId: number; inventoryId?: number; page?: number; pageSize?: number }) =>
    apiGetPaged<InventoryHistoryItem, PaginationMeta>('/inventory/history', cleanParams(params)),
  analytics: (pharmacyId: number, days = 30) => apiGet<PharmacyAnalytics>('/inventory/analytics', { pharmacyId, days }),
};

export const locatorService = {
  nearby: (params: { lat: number; lng: number; radiusKm: number; types: string }) =>
    apiGetPaged<NearbyFacility, NearbyMeta>('/locator/nearby', params),
  rareMedicines: () => apiGet<RareMedicineListItem[]>('/locator/rare/medicines'),
  rare: (id: number, location?: { lat: number; lng: number }) => apiGet<RareLocatorResponse>(`/locator/rare/${id}`, location),
};
