import axios, { AxiosError } from 'axios';
import { env } from '../config/env';
import { AppError } from './errors';

/** HTTP client for the Python shortage-prediction service. Failures surface as 503, never as invented predictions. */
const http = axios.create({ baseURL: env.ML_SERVICE_URL, timeout: env.ML_REQUEST_TIMEOUT_MS });

export interface MlHistoryDay {
  date: string;
  closing_stock: number;
  units_demanded: number;
  units_sold: number;
  restock_quantity: number;
  search_count: number;
  stockout: boolean;
}

export interface MlPredictRequest {
  key?: string;
  history: MlHistoryDay[];
  is_rare: boolean;
  requires_prescription: boolean;
  low_stock_threshold: number;
  current_stock?: number;
}

export interface MlFactor {
  feature: string;
  label: string;
  value: number;
  direction: 'increases' | 'decreases';
  weight: number;
  description: string;
}

export interface MlPrediction {
  key: string | null;
  probability: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  restockUrgency: 'NONE' | 'ROUTINE' | 'SOON' | 'IMMEDIATE';
  forecastWindowDays: number;
  contributingFactors: MlFactor[];
  baseline: { name: string; score: number; predictsShortage: boolean };
  features: Record<string, number>;
  modelName: string;
  modelVersion: string;
}

export interface MlNeighbour {
  pharmacyId: number;
  medicineId: number;
  windowEnd: string;
  meanDailyDemand: number;
  stockoutFollowed: boolean;
  distance: number;
}

export interface MlSimilar {
  neighbours: MlNeighbour[];
  stockoutShare: number | null;
  windowDays: number;
  lookbackDays: number;
}

function toAppError(error: unknown): AppError {
  if (error instanceof AxiosError && error.response) {
    const detail = (error.response.data as { detail?: unknown })?.detail;
    const message = typeof detail === 'string' ? detail : 'The prediction service rejected the request';
    if (error.response.status === 422) return new AppError(422, 'INSUFFICIENT_HISTORY', message);
    if (error.response.status === 503) return AppError.serviceUnavailable(`Prediction model unavailable: ${message}`);
  }
  return AppError.serviceUnavailable('The prediction service is not reachable. Start it (see README, "ML service") and try again.');
}

async function call<T>(fn: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await fn()).data;
  } catch (error) {
    throw toAppError(error);
  }
}

export const mlClient = {
  health: () => call(() => http.get<{ status: string; modelLoaded: boolean; modelVersion: string | null; forecastWindowDays: number; loadError: string | null }>('/health')),
  modelInfo: () => call(() => http.get<Record<string, unknown>>('/model/info')),
  predict: (body: MlPredictRequest) => call(() => http.post<MlPrediction>('/predict', body)),
  predictBatch: (items: MlPredictRequest[]) =>
    call(() => http.post<{ results: MlPrediction[]; errors: { key: string | null; error: string }[] }>('/predict/batch', { items }, { timeout: env.ML_REQUEST_TIMEOUT_MS * 4 })),
  similar: (demand: number[], k: number, exclude?: { pharmacyId: number; medicineId: number }) =>
    call(() =>
      http.post<MlSimilar>('/similar', { demand, k, exclude_pharmacy_id: exclude?.pharmacyId, exclude_medicine_id: exclude?.medicineId }),
    ),
};
