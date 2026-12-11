import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { Role } from '../../types/api';
import { LoadingState } from '../ui/States';
import { ForbiddenPage } from '../../pages/ForbiddenPage';

interface ProtectedRouteProps {
  /** Roles allowed to view the page. Omit to allow any signed-in user. */
  roles?: Role[];
  children: ReactNode;
}

/**
 * Client-side route guard for navigation and UX only. The real security
 * boundary is the backend, which authorises every API call by role.
 */
export function ProtectedRoute({ roles, children }: ProtectedRouteProps) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) return <LoadingState label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <ForbiddenPage />;
  return <>{children}</>;
}

/** Sends signed-in users away from the login/register pages. */
export function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <LoadingState label="Checking your session…" />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
