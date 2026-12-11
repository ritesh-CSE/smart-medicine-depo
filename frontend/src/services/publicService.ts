import { apiGet } from '../lib/api';
import type { HealthStatus, PlatformStats } from '../types/api';

export const publicService = {
  getStats: () => apiGet<PlatformStats>('/public/stats'),
  getHealth: () => apiGet<HealthStatus>('/health'),
};
