import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MedicineSearchPage } from './MedicineSearchPage';
import { renderWithProviders } from '../../test/renderWithProviders';
import type { SearchResult } from '../../types/api';

const search = vi.fn();
vi.mock('../../services/medicineService', async (orig) => ({
  ...(await orig<typeof import('../../services/medicineService')>()),
  searchService: { search: (...args: unknown[]) => search(...args) },
  medicineService: {
    categories: vi.fn().mockResolvedValue([{ id: 1, name: 'Analgesics', description: null, medicineCount: 3 }]),
    suggest: vi.fn().mockResolvedValue([]),
  },
}));

const pharmacy = {
  id: 7, name: 'Demo CarePlus Pharmacy', address: '1 Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009',
  latitude: 23.03, longitude: 72.56, phone: '+91 79 1111 2222', email: null, openingHours: null, is24x7: true,
  status: 'APPROVED' as const, isDemo: true, locationVerified: false,
};
const medicine = { id: 3, name: 'Calpar 500 Tablet', genericName: 'Paracetamol', brandName: 'Calpar 500', strength: '500 mg', dosageForm: 'TABLET' as const, isRare: false, requiresPrescription: false, category: { id: 1, name: 'Analgesics' } };

function row(overrides: Partial<SearchResult>): SearchResult {
  return {
    inventoryId: 1, medicine, pharmacy, price: 25, quantity: 40, lastReportedQuantity: 40, quantityConfirmed: true,
    status: 'IN_STOCK', freshness: 'FRESH', expired: false, expiringSoon: false,
    lastVerifiedAt: new Date().toISOString(), expiryDate: null, distanceKm: null, matchedOn: 'generic', ...overrides,
  };
}

const meta = (total: number) => ({
  page: 1, pageSize: 20, total, totalPages: 1, matchedMedicines: 1,
  facets: { IN_STOCK: 1, LOW_STOCK: 0, OUT_OF_STOCK: 0, UNVERIFIED_STALE: 1 },
  freshness: { freshHours: 24, staleHours: 72 }, generatedAt: new Date().toISOString(),
});

beforeEach(() => search.mockReset());

describe('MedicineSearchPage', () => {
  it('asks for a search term and does not call the API without one', () => {
    renderWithProviders(<MedicineSearchPage />, { path: '/search' });
    expect(screen.getByText(/start typing a medicine name/i)).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it('renders API results with status, demo label and unconfirmed stale quantity', async () => {
    search.mockResolvedValue({
      items: [row({}), row({ inventoryId: 2, status: 'UNVERIFIED_STALE', freshness: 'STALE', quantity: null, quantityConfirmed: false, lastVerifiedAt: new Date(Date.now() - 100 * 3600_000).toISOString() })],
      meta: meta(2),
    });
    renderWithProviders(<MedicineSearchPage />, { path: '/search', initialEntries: ['/search?q=paracetamol'] });
    expect(await screen.findByText('40 unit(s) reported')).toBeInTheDocument();
    expect(screen.getByText('Quantity not confirmed')).toBeInTheDocument();
    expect(screen.getAllByText('Demo data · location unverified')).toHaveLength(2);
    expect(screen.getByText(/not confirmed, call the pharmacy/i)).toBeInTheDocument();
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ q: 'paracetamol', sort: 'relevance', page: 1 }));
  });

  it('sends status filters to the API', async () => {
    search.mockResolvedValue({ items: [row({})], meta: meta(1) });
    renderWithProviders(<MedicineSearchPage />, { path: '/search', initialEntries: ['/search?q=paracetamol'] });
    await screen.findByText('40 unit(s) reported');
    fireEvent.click(screen.getByRole('button', { name: /^in stock/i }));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'IN_STOCK' })));
  });

  it('shows an empty state without suggesting substitutes', async () => {
    search.mockResolvedValue({ items: [], meta: meta(0) });
    renderWithProviders(<MedicineSearchPage />, { path: '/search', initialEntries: ['/search?q=unknownmed'] });
    expect(await screen.findByText(/no pharmacy reports this medicine/i)).toBeInTheDocument();
    expect(screen.getByText(/we never suggest substitutes/i)).toBeInTheDocument();
  });

  it('disables distance options until a location is set', async () => {
    search.mockResolvedValue({ items: [], meta: meta(0) });
    renderWithProviders(<MedicineSearchPage />, { path: '/search', initialEntries: ['/search?q=para'] });
    expect(screen.getByRole('option', { name: /nearest first/i })).toBeDisabled();
    expect(screen.getByLabelText(/within/i)).toBeDisabled();
  });
});
