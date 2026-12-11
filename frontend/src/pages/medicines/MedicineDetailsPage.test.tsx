import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MedicineDetailsPage } from './MedicineDetailsPage';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../services/medicineService', () => ({
  medicineService: {
    get: vi.fn().mockResolvedValue({
      id: 3, name: 'Calpar 500 Tablet', genericName: 'Paracetamol', brandName: 'Calpar 500', dosageForm: 'TABLET', strength: '500 mg',
      manufacturer: 'Demo Labs', requiresPrescription: false, isRare: false, isActive: true, description: null, category: { id: 1, name: 'Analgesics' },
      availability: { pharmaciesListing: 5, IN_STOCK: 3, LOW_STOCK: 1, OUT_OF_STOCK: 0, UNVERIFIED_STALE: 1, priceRange: { min: 20, max: 30 }, lastVerifiedAt: new Date().toISOString() },
      sameGeneric: [{ id: 4, name: 'Feverex 650 Tablet', genericName: 'Paracetamol', brandName: 'Feverex 650', dosageForm: 'TABLET', strength: '650 mg', manufacturer: 'X', requiresPrescription: false, isRare: false, isActive: true, category: { id: 1, name: 'Analgesics' } }],
      sameGenericNotice: 'These products share the same generic name. They are listed for information only and are not a substitution recommendation.',
    }),
  },
}));

describe('MedicineDetailsPage', () => {
  it('shows availability and the same-generic list with the no-substitution notice', async () => {
    renderWithProviders(<MedicineDetailsPage />, { path: '/medicines/:id', initialEntries: ['/medicines/3'] });
    expect(await screen.findByRole('heading', { name: 'Calpar 500 Tablet' })).toBeInTheDocument();
    expect(screen.getByText('Feverex 650 Tablet')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/not a substitution recommendation/i);
    expect(screen.getByRole('link', { name: /see pharmacies/i })).toHaveAttribute('href', '/search?q=Calpar%20500%20Tablet&medicineId=3');
  });
});
