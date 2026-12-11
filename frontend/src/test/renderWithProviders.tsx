import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthTestProvider } from '../context/AuthContext';
import { ToastProvider } from '../components/ui/Toast';
import type { Role, User } from '../types/api';

export function makeUser(role: Role, overrides: Partial<User> = {}): User {
  return {
    id: 1,
    name: 'Test Person',
    email: 'test@example.test',
    phone: null,
    role,
    isActive: true,
    lastLoginAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Renders the current path so tests can assert on redirects. */
export function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

interface Options {
  auth?: Parameters<typeof AuthTestProvider>[0]['value'];
  path?: string;
  initialEntries?: string[];
  extraRoutes?: { path: string; element: ReactElement }[];
}

export function renderWithProviders(ui: ReactElement, { auth = {}, path = '/', initialEntries = [path], extraRoutes = [] }: Options = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthTestProvider value={auth}>
        <ToastProvider>
          <MemoryRouter initialEntries={initialEntries} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path={path} element={ui} />
              {extraRoutes.map((route) => (
                <Route key={route.path} path={route.path} element={route.element} />
              ))}
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthTestProvider>
    </QueryClientProvider>,
  );
}
