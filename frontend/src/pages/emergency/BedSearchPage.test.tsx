import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BedSearchPage } from './BedSearchPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const search = vi.fn();
const categories = vi.fn();
vi.mock('../../services/emergencyService', () => ({
  bedService: { search: (...a: unknown[]) => search(...a), categories: () => categories() },
}));

const hospital = (id: number, name: string) => ({
  id, name, address: 'Demo address', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', latitude: 23.03, longitude: 72.56,
  phone: '+91-79-0000-3000', emergencyPhone: '+91-79-0000-3999', email: null, hasEmergencyDept: true, status: 'APPROVED', isDemo: true, locationVerified: false,
});

beforeEach(() => {
  search.mockReset();
  categories.mockResolvedValue([{ id: 1, name: 'ICU', description: null }, { id: 2, name: 'General ward', description: null }]);
  search.mockResolvedValue({
    items: [
      { bedId: 1, category: { id: 1, name: 'ICU' }, status: 'AVAILABLE', availableBeds: 4, totalBeds: 20, countConfirmed: true, lastUpdatedAt: new Date().toISOString(), hospital: hospital(1, 'Demo City General Hospital'), distanceKm: null },
      { bedId: 2, category: { id: 1, name: 'ICU' }, status: 'UNVERIFIED_STALE', availableBeds: null, totalBeds: 10, countConfirmed: false, lastUpdatedAt: '2026-01-01T00:00:00.000Z', hospital: hospital(2, 'Demo Old Data Hospital'), distanceKm: null },
    ],
    meta: { total: 2, counts: { AVAILABLE: 1, FULL: 0, UNVERIFIED_STALE: 1 }, config: { staleHours: 12 }, generatedAt: new Date().toISOString(), disclaimer: 'Reported availability does not guarantee admission.' },
  });
});

describe('BedSearchPage', () => {
  it('shows the emergency banner and the admission disclaimer', async () => {
    renderWithProviders(<BedSearchPage />, { path: '/beds' });
    expect(screen.getByText(/112 in India/)).toBeInTheDocument();
    expect((await screen.findAllByText('Demo City General Hospital')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('note').some((n) => /does not guarantee admission/i.test(n.textContent ?? ''))).toBe(true);
  });

  it('shows confirmed counts and hides counts from stale reports', async () => {
    renderWithProviders(<BedSearchPage />, { path: '/beds' });
    await screen.findAllByText('Demo Old Data Hospital');
    expect(screen.getByText('of 20 free')).toBeInTheDocument();
    expect(screen.getByText('Count not confirmed')).toBeInTheDocument();
  });
});
