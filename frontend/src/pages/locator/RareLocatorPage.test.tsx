import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RareLocatorPage } from './RareLocatorPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const { row } = vi.hoisted(() => {
  const pharmacy = (id: number, name: string) => ({
  id, name, address: 'Demo address', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', latitude: 23.03, longitude: 72.56,
  phone: '+91-79-0000-1000', email: null, openingHours: null, is24x7: false, status: 'APPROVED', isDemo: true, locationVerified: false,
});
  const row = (id: number, status: string, quantity: number | null) => ({
  inventoryId: id, pharmacy: pharmacy(id, `Pharmacy ${id}`), price: 6826.65, quantity, quantityConfirmed: quantity !== null,
  status, freshness: quantity === null ? 'STALE' : 'FRESH', expired: false, expiringSoon: false,
  lastVerifiedAt: new Date().toISOString(), distanceKm: null,
});

  return { row };
});

vi.mock('../../services/medicineService', () => ({
  medicineService: { suggest: vi.fn().mockResolvedValue([]) },
  locatorService: {
    rareMedicines: vi.fn().mockResolvedValue([
      { id: 9, name: 'Amphoshield Liposomal 50 mg Injection', genericName: 'Amphotericin B (Liposomal)', strength: '50 mg', dosageForm: 'INJECTION', requiresPrescription: true, category: { id: 1, name: 'Antifungal' }, pharmaciesListing: 4, availableAt: 2, unverifiedAt: 1 },
      { id: 10, name: 'Raremed X', genericName: 'Xgeneric', strength: '1 mg', dosageForm: 'TABLET', requiresPrescription: true, category: { id: 1, name: 'Other' }, pharmaciesListing: 1, availableAt: 0, unverifiedAt: 0 },
    ]),
    rare: vi.fn().mockResolvedValue({
      medicine: { id: 9, name: 'Amphoshield Liposomal 50 mg Injection', genericName: 'Amphotericin B (Liposomal)', brandName: 'Amphoshield', strength: '50 mg', dosageForm: 'INJECTION', isRare: true, requiresPrescription: true, isActive: true, manufacturer: 'Demo', category: { id: 1, name: 'Antifungal' } },
      summary: { pharmaciesListing: 2, available: 1, unverified: 1, outOfStock: 0, nearestAvailable: null, bands: null },
      results: [row(1, 'IN_STOCK', 6), row(2, 'UNVERIFIED_STALE', null)],
      freshness: { freshHours: 24, staleHours: 72 },
      guidance: ['Carry your prescription; most rare and specialty medicines are dispensed only against one.'],
      substitutionPolicy: 'No substitutes are suggested. Results include only the exact medicine and strength you selected.',
    }),
  },
}));

describe('RareLocatorPage', () => {
  it('lists rare medicines with availability counts', async () => {
    renderWithProviders(<RareLocatorPage />, { path: '/rare' });
    expect(await screen.findByText('Amphoshield Liposomal 50 mg Injection')).toBeInTheDocument();
    expect(screen.getByText('Reported at 2 pharmacies')).toBeInTheDocument();
    expect(screen.getByText('No confirmed stock')).toBeInTheDocument();
  });

  it('shows where the exact medicine is reported, with the no-substitution policy and guidance', async () => {
    renderWithProviders(<RareLocatorPage />, { path: '/rare/:id', initialEntries: ['/rare/9'] });
    expect(await screen.findByRole('heading', { name: 'Amphoshield Liposomal 50 mg Injection' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/no substitutes are suggested/i);
    expect(screen.getByText(/carry your prescription/i)).toBeInTheDocument();
    expect(screen.getByText('6 unit(s) reported')).toBeInTheDocument();
    expect(screen.getByText('Quantity not confirmed')).toBeInTheDocument();
    expect(screen.getByText('Set your location')).toBeInTheDocument();
    const map = screen.getByRole('region', { name: /pharmacies listing/i });
    expect(within(map).getAllByTestId('map-pin')).toHaveLength(2);
  });
});
