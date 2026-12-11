import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProtectedRoute } from './ProtectedRoute';
import { LocationProbe, makeUser, renderWithProviders } from '../../test/renderWithProviders';

const guarded = (
  <ProtectedRoute roles={['ADMIN']}>
    <p>Secret admin content</p>
  </ProtectedRoute>
);

describe('ProtectedRoute', () => {
  it('redirects anonymous visitors to the login page', () => {
    renderWithProviders(guarded, { path: '/admin', extraRoutes: [{ path: '/login', element: <LocationProbe /> }] });
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
    expect(screen.queryByText('Secret admin content')).not.toBeInTheDocument();
  });

  it('shows access denied for a signed-in user with the wrong role', () => {
    renderWithProviders(guarded, { path: '/admin', auth: { user: makeUser('USER') } });
    expect(screen.getByRole('heading', { name: /access denied/i })).toBeInTheDocument();
    expect(screen.queryByText('Secret admin content')).not.toBeInTheDocument();
  });

  it('renders the page for an allowed role', () => {
    renderWithProviders(guarded, { path: '/admin', auth: { user: makeUser('ADMIN') } });
    expect(screen.getByText('Secret admin content')).toBeInTheDocument();
  });

  it('waits while the stored session is being checked', () => {
    renderWithProviders(guarded, { path: '/admin', auth: { initializing: true } });
    expect(screen.getByRole('status')).toHaveTextContent(/checking your session/i);
  });
});
