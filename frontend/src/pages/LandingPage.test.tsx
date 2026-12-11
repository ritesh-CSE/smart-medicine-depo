import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { LandingPage } from './LandingPage';
import { publicService } from '../services/publicService';
import { ApiError } from '../lib/api';
import { AuthTestProvider } from '../context/AuthContext';

vi.mock('../services/publicService', () => ({
  publicService: { getStats: vi.fn(), getHealth: vi.fn() },
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthTestProvider value={{}}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <LandingPage />
      </MemoryRouter>
      </AuthTestProvider>
    </QueryClientProvider>,
  );
}

describe('LandingPage', () => {
  beforeEach(() => vi.resetAllMocks());

  it('states the platform purpose and the not-medical-advice disclaimer', () => {
    vi.mocked(publicService.getStats).mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/find medicines, blood and emergency beds/i);
    expect(screen.getByText(/not medical advice/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/loading live platform figures/i);
  });

  it('renders the counts returned by the API', async () => {
    vi.mocked(publicService.getStats).mockResolvedValue({
      medicines: 31,
      approvedPharmacies: 11,
      approvedHospitals: 5,
      approvedBloodBanks: 5,
      availableEmergencyBeds: 17,
      generatedAt: new Date().toISOString(),
    });
    renderPage();
    expect(await screen.findByText('31')).toBeInTheDocument();
    expect(screen.getByText('Approved pharmacies').previousSibling).toHaveTextContent('11');
    expect(screen.getByText('17')).toBeInTheDocument();
  });

  it('shows an error state with retry when the API is unreachable', async () => {
    vi.mocked(publicService.getStats).mockRejectedValue(
      new ApiError('Cannot reach the server. Check that the API is running and try again.', null, 'NETWORK_ERROR'),
    );
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
