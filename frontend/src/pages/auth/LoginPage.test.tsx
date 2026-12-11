import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';
import { LocationProbe, makeUser, renderWithProviders } from '../../test/renderWithProviders';
import { ApiError } from '../../lib/api';

function setup(login = vi.fn()) {
  renderWithProviders(<LoginPage />, {
    path: '/login',
    auth: { login },
    extraRoutes: [
      { path: '/dashboard/pharmacy', element: <LocationProbe /> },
      { path: '/admin', element: <LocationProbe /> },
    ],
  });
  return login;
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('LoginPage', () => {
  it('validates fields before calling the API', async () => {
    const login = setup();
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveAttribute('aria-invalid', 'true');
    expect(login).not.toHaveBeenCalled();
  });

  it('logs in and redirects to the dashboard for the user role', async () => {
    const login = setup(vi.fn().mockResolvedValue(makeUser('PHARMACY_OWNER')));
    fill(/email/i, 'pharmacy@demo.local');
    fill(/password/i, 'Demo@12345');
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/pharmacy'));
    expect(login).toHaveBeenCalledWith('pharmacy@demo.local', 'Demo@12345');
  });

  it('shows the server error for invalid credentials', async () => {
    setup(vi.fn().mockRejectedValue(new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS')));
    fill(/email/i, 'user@demo.local');
    fill(/password/i, 'wrong');
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
