import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerPredictionsPage } from './OwnerPredictionsPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const svc = vi.hoisted(() => ({ model: vi.fn(), list: vi.fn(), runPharmacy: vi.fn(), runOne: vi.fn() }));
vi.mock('../../services/predictionService', () => ({ predictionService: svc }));
vi.mock('../../services/accountService', () => ({
  facilityService: { myPharmacies: async () => [{ id: 7, name: 'Demo Test Pharmacy', status: 'APPROVED' }] },
}));
vi.mock('recharts', async (orig) => ({ ...(await orig<object>()), ResponsiveContainer: () => null }));

const metrics = (rocAuc: number) => ({ rocAuc, prAuc: 0.4, precision: 0.4, recall: 0.5, f1: 0.45, brier: 0.1, threshold: 0.5, confusion: { tn: 1, fp: 1, fn: 1, tp: 1 } });
const prediction = {
  id: 1, riskLevel: 'HIGH', probability: 0.81, forecastWindowDays: 7, restockUrgency: 'IMMEDIATE',
  contributingFactors: [{ feature: 'days_of_cover', label: 'Days of stock cover', value: 0.5, direction: 'increases', weight: 0.2, description: 'Current stock covers about 0.5 days of recent demand.' }],
  inputFeatures: { features: {}, baseline: { name: 'Days-of-cover reorder rule', score: 0.9, predictsShortage: true }, similar: null },
  modelName: 'RandomForestClassifier', modelVersion: 'rf-test', createdAt: new Date().toISOString(),
  medicine: { id: 3, name: 'Calpar 500 Tablet', genericName: 'Paracetamol', strength: '500 mg', isRare: false }, pharmacy: { id: 7, name: 'Demo Test Pharmacy', city: 'Ahmedabad' },
};

beforeEach(() => {
  Object.values(svc).forEach((f) => f.mockReset());
  svc.model.mockResolvedValue({
    available: true,
    disclaimer: 'Shortage risk is a statistical estimate, not a guarantee. The demo model is trained on synthetic data.',
    health: { modelLoaded: true, modelVersion: 'rf-test', forecastWindowDays: 7 },
    info: {
      modelName: 'RandomForestClassifier', modelVersion: 'rf-test', trainedAt: new Date().toISOString(), forecastWindowDays: 7,
      dataset: { rows: 1000, series: 20, trainRows: 700, testRows: 200, testFrom: '2026-11-01', positiveRateTrain: 0.1, positiveRateTest: 0.1, syntheticShare: 1 },
      randomForest: metrics(0.85), baseline: { name: 'Days-of-cover reorder rule', ...metrics(0.8) }, featureImportances: [{ feature: 'days_of_cover', importance: 0.2 }], riskThresholds: { medium: 0.35, high: 0.65 },
    },
  });
  svc.list.mockResolvedValue({ items: [prediction], meta: { page: 1, pageSize: 20, total: 1, totalPages: 1, counts: { LOW: 0, MEDIUM: 0, HIGH: 1 }, lastRunAt: new Date().toISOString(), disclaimer: '' } });
  svc.runPharmacy.mockResolvedValue({ pharmacyId: 7, created: 1, counts: { LOW: 0, MEDIUM: 0, HIGH: 1 }, skipped: [], errors: [] });
});

describe('OwnerPredictionsPage', () => {
  it('shows the synthetic-data disclaimer and model metrics beside the baseline', async () => {
    renderWithProviders(<OwnerPredictionsPage />, { path: '/owner/predictions' });
    expect(await screen.findByText(/trained on synthetic data/)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /hold-out metrics/i });
    expect(within(table).getByText('0.850')).toBeInTheDocument();
    expect(within(table).getByText('0.800')).toBeInTheDocument();
  });

  it('lists estimates for the selected pharmacy and runs the model on request', async () => {
    renderWithProviders(<OwnerPredictionsPage />, { path: '/owner/predictions' });
    expect(await screen.findByText('Calpar 500 Tablet')).toBeInTheDocument();
    expect(svc.list).toHaveBeenCalledWith(expect.objectContaining({ pharmacyId: 7 }));
    expect(screen.getByText('81%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /estimate all medicines/i }));
    await waitFor(() => expect(svc.runPharmacy).toHaveBeenCalledWith(7));
  });

  it('opens the explanation for an estimate', async () => {
    renderWithProviders(<OwnerPredictionsPage />, { path: '/owner/predictions' });
    fireEvent.click(await screen.findByRole('button', { name: /details for calpar/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/covers about 0.5 days/)).toBeInTheDocument();
    expect(within(dialog).getByText(/not a causal analysis/)).toBeInTheDocument();
  });

  it('disables running when the model is unavailable', async () => {
    svc.model.mockResolvedValue({ available: false, message: 'The prediction service is not reachable.', disclaimer: 'x' });
    renderWithProviders(<OwnerPredictionsPage />, { path: '/owner/predictions' });
    expect(await screen.findByText(/not reachable/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /estimate all medicines/i })).toBeDisabled();
  });
});
