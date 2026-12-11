import { apiDelete, apiGet, apiGetPaged, apiPatch, apiPost } from '../lib/api';
import type {
  AdminDashboard,
  AppNotification,
  FavoritePharmacy,
  MyHospitalsResponse,
  NotificationMeta,
  OwnedBloodBank,
  OwnedPharmacy,
  Role,
  SearchHistoryItem,
  User,
} from '../types/api';

export const userService = {
  favorites: () => apiGet<FavoritePharmacy[]>('/users/me/favorites'),
  addFavorite: (pharmacyId: number) => apiPost<FavoritePharmacy>('/users/me/favorites', { pharmacyId }),
  removeFavorite: (pharmacyId: number) => apiDelete<{ removed: boolean }>(`/users/me/favorites/${pharmacyId}`),
  recentSearches: (limit = 10) => apiGet<SearchHistoryItem[]>('/users/me/searches', { limit }),
};

export const notificationService = {
  list: (params: { page?: number; pageSize?: number; unreadOnly?: boolean } = {}) =>
    apiGetPaged<AppNotification, NotificationMeta>('/notifications', params),
  markRead: (id: number) => apiPatch<{ id: number }>(`/notifications/${id}/read`),
  markAllRead: () => apiPatch<{ updated: number }>('/notifications/read-all'),
};

export const facilityService = {
  myPharmacies: () => apiGet<OwnedPharmacy[]>('/pharmacies/mine'),
  myHospitals: () => apiGet<MyHospitalsResponse>('/hospitals/mine'),
  myBloodBanks: () => apiGet<OwnedBloodBank[]>('/blood-banks/mine'),
};

export interface AdminUserFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  role?: Role | '';
  status?: 'active' | 'inactive' | '';
}

export const adminService = {
  dashboard: () => apiGet<AdminDashboard>('/admin/dashboard'),
  users: (filters: AdminUserFilters) => {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value !== undefined));
    return apiGetPaged<User>('/admin/users', params);
  },
  setUserStatus: (id: number, isActive: boolean, reason?: string) =>
    apiPatch<User>(`/admin/users/${id}/status`, reason ? { isActive, reason } : { isActive }),
};
