import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NearbyPage } from './NearbyPage';
import { renderWithProviders } from '../../test/renderWithProviders';

const nearby = vi.fn();
vi.mock('../../services/medicineService', () => ({ locatorService: { nearby: (...a: unknown[]) => nearby(...a) } }));

const facility = (type: string, id: number, name: string, distanceKm: number) => ({
  type, id, name, address: 'Demo address', city: 'Ahmedabad', phone: '+91-79-0000-1000', latitude: 23.03, longitude: 72.56,
  isDemo: true, locationVerified: false, distanceKm, hasEmergencyDept: type === 'hospital' ? true : undefined, emergencyPhone: null,
});

beforeEach(() => {
  nearby.mockReset();
  nearby.mockResolvedValue({
    items: [facility('pharmacy', 1, 'Demo CarePlus Pharmacy', 0.4), facility('hospital', 2, 'Demo City General Hospital', 1.2), facility('blood_bank', 3, 'Demo Blood Bank', 2.5)],
    meta: { origin: { latitude: 23.0365, longitude: 72.5611 }, radiusKm: 5, counts: { pharmacy: 1, hospital: 1, blood_bank: 1 }, total: 3, truncated: false, distanceNote: '' },
  });
});

function setManualLocation() {
  fireEvent.click(screen.getByRole('button', { name: /enter coordinates manually/i }));
  fireEvent.change(screen.getByLabelText(/^latitude/i), { target: { value: '23.0365' } });
  fireEvent.change(screen.getByLabelText(/^longitude/i), { target: { value: '72.5611' } });
  fireEvent.click(screen.getByRole('button', { name: /set location/i }));
}

describe('NearbyPage', () => {
  it('waits for a real location and never calls the API without one', () => {
    renderWithProviders(<NearbyPage />, { path: '/nearby' });
    expect(screen.getByText(/set your location to see what is nearby/i)).toBeInTheDocument();
    expect(nearby).not.toHaveBeenCalled();
  });

  it('queries with the entered coordinates and shows facilities on the map and list', async () => {
    renderWithProviders(<NearbyPage />, { path: '/nearby' });
    setManualLocation();
    expect((await screen.findAllByText('Demo City General Hospital')).length).toBe(2);
    expect(nearby).toHaveBeenCalledWith({ lat: 23.0365, lng: 72.5611, radiusKm: 5, types: 'pharmacy,hospital,blood_bank' });
    const map = screen.getByRole('region', { name: /map of nearby facilities/i });
    expect(within(map).getAllByTestId('map-pin')).toHaveLength(3);
    expect(within(map).getByTestId('map-user')).toHaveTextContent('23.0365,72.5611');
    expect(screen.getByText('Emergency dept.')).toBeInTheDocument();
  });

  it('refetches when a facility type is toggled off or the radius changes', async () => {
    renderWithProviders(<NearbyPage />, { path: '/nearby' });
    setManualLocation();
    await screen.findAllByText('Demo CarePlus Pharmacy');
    fireEvent.click(screen.getByRole('button', { name: /hospitals/i }));
    await waitFor(() => expect(nearby).toHaveBeenLastCalledWith(expect.objectContaining({ types: 'pharmacy,blood_bank' })));
    fireEvent.change(screen.getByLabelText(/radius/i), { target: { value: '25' } });
    await waitFor(() => expect(nearby).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: 25 })));
  });
});
