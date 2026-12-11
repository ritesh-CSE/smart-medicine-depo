import { apiGet, apiGetPaged, apiPost } from '../lib/api';
import { cleanParams } from './medicineService';
import type { ModelStatus, PharmacyRunResult, PredictionListMeta, PredictionOverview, RiskLevel, ShortagePrediction } from '../types/api';

export const predictionService = {
  model: () => apiGet<ModelStatus>('/predictions/model'),
  list: (params: { pharmacyId?: number; riskLevel?: RiskLevel; page?: number; pageSize?: number }) =>
    apiGetPaged<ShortagePrediction, PredictionListMeta>('/predictions', cleanParams(params)),
  get: (id: number) => apiGet<ShortagePrediction>(`/predictions/${id}`),
  runPharmacy: (pharmacyId: number) => apiPost<PharmacyRunResult>(`/predictions/pharmacies/${pharmacyId}/run`),
  runOne: (pharmacyId: number, medicineId: number) => apiPost<ShortagePrediction>('/predictions/run', { pharmacyId, medicineId }),
  runAll: () => apiPost<{ pharmacies: number; created: number } & Record<RiskLevel, number>>('/predictions/run-all'),
  overview: () => apiGet<PredictionOverview>('/predictions/overview'),
};
