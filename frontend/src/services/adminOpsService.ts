import { apiGet, apiGetPaged, apiPatch, apiPost } from '../lib/api';
import { cleanParams } from './medicineService';
import type { AdminFacility, AdminFacilityMeta, ApprovalStatus, AuditFacets, AuditLogEntry, FacilityKind, Role } from '../types/api';

export interface AuditFilters {
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

export const adminOpsService = {
  facilities: (params: { type: FacilityKind; status?: ApprovalStatus; search?: string; page?: number; pageSize?: number }) =>
    apiGetPaged<AdminFacility, AdminFacilityMeta>('/admin/facilities', cleanParams(params)),
  facility: (type: FacilityKind, id: number) => apiGet<AdminFacility>(`/admin/facilities/${type}/${id}`),
  setStatus: (type: FacilityKind, id: number, status: Exclude<ApprovalStatus, 'PENDING'>, reason?: string) =>
    apiPatch<AdminFacility>(`/admin/facilities/${type}/${id}/status`, reason ? { status, reason } : { status }),
  setLocationVerified: (type: FacilityKind, id: number, verified: boolean) => apiPatch<AdminFacility>(`/admin/facilities/${type}/${id}/location`, { verified }),
  auditLogs: (filters: AuditFilters) => apiGetPaged<AuditLogEntry>('/admin/audit-logs', cleanParams(filters)),
  auditFacets: () => apiGet<AuditFacets>('/admin/audit-logs/facets'),
  broadcast: (payload: { title: string; message: string; roles?: Role[]; link?: string }) =>
    apiPost<{ recipients: number; channel: 'in-app' }>('/admin/notifications/broadcast', payload),
};
