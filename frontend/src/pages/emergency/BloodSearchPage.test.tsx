import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BloodSearchPage } from './BloodSearchPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const search = vi.fn();
vi.mock('../../services/emergencyService', () => ({ bloodService: { search: (...a: unknown[]) => search(...a) } }));

const bank = (id: number, name: string) => ({
  id, name, address: 'Demo address', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', latitude: 23.03, longitude: 72.56,
  phone: '+91-79-0000-2000', email: null, is24x7: true, status: 'APPROVED', isDemo: true, locationVerified: false,
});
const DISCLAIMER = 'Units are facility reported and do not guarantee issue. No donor information is collected or shown.';

beforeEach(() => {
  search.mockReset();
  search.mockResolvedValue({
    items: [
      { inventoryId: 10, bloodGroup: 'O_NEG', status: 'AVAILABLE', units: 12, unitsConfirmed: true, lastVerifiedAt: new Date().toISOString(), bloodBank: bank(1, 'Demo Red Cross Blood Bank'), distanceKm: null },
      { inventoryId: 11, bloodGroup: 'O_NEG', status: 'UNVERIFIED_STALE', units: null, unitsConfirmed: false, lastVerifiedAt: '2026-01-01T00:00:00.000Z', bloodBank: bank(2, 'Demo Stale Blood Bank'), distanceKm: null },
    ],
    meta: { total: 2, counts: { AVAILABLE: 1, LOW: 0, NONE: 0, UNVERIFIED_STALE: 1 }, config: { staleHours: 24, lowUnits: 5 }, generatedAt: new Date().toISOString(), disclaimer: DISCLAIMER, groupNotice: 'Results show only the blood group you selected.' },
  });
});

describe('BloodSearchPage', () => {
  it('asks for a blood group and does not search without one', () => {
    renderWithProviders(<BloodSearchPage />, { path: '/blood' });
    expect(screen.getByText('Choose a blood group')).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it('searches the chosen group, shows the disclaimer and hides stale unit counts', async () => {
    renderWithProviders(<BloodSearchPage />, { path: '/blood' });
    fireEvent.click(screen.getByRole('button', { name: 'O-' }));
    expect((await screen.findAllByText('Demo Red Cross Blood Bank')).length).toBeGreaterThan(0);
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ bloodGroup: 'O_NEG', availableOnly: false, sort: 'relevance' }));
    expect(screen.getByRole('note')).toHaveTextContent(/no donor information/i);
    expect(screen.getByText('Units not confirmed')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.queryByText(/donor name/i)).not.toBeInTheDocument();
  });

  it('passes the available-only filter to the API', async () => {
    renderWithProviders(<BloodSearchPage />, { path: '/blood', initialEntries: ['/blood?group=A_POS'] });
    await waitFor(() => expect(search).toHaveBeenCalled());
    fireEvent.click(screen.getByLabelText(/only banks reporting units/i));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ bloodGroup: 'A_POS', availableOnly: true })));
  });
});
