import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setUnauthorizedHandler, tokenStorage } from '../lib/api';
import { authService } from '../services/authService';
import type { RegisterPayload, User } from '../types/api';

interface AuthContextValue {
  user: User | null;
  /** True while the stored token is being validated on first load. */
  initializing: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => void;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(() => Boolean(tokenStorage.get()));

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    queryClient.clear(); // drop every cached response that belonged to this session
  }, [queryClient]);

  // Validate a stored token against the API on load.
  useEffect(() => {
    if (!tokenStorage.get()) return;
    let cancelled = false;
    authService
      .me()
      .then((profile) => !cancelled && setUser(profile))
      .catch(() => !cancelled && tokenStorage.clear())
      .finally(() => !cancelled && setInitializing(false));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await authService.login(email, password);
    tokenStorage.set(result.token);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const result = await authService.register(payload);
    tokenStorage.set(result.token);
    setUser(result.user);
    return result.user;
  }, []);

  const value = useMemo(
    () => ({ user, initializing, login, register, logout, setUser }),
    [user, initializing, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}

/** For tests: provide a fixed auth state without hitting the API. */
export function AuthTestProvider({ value, children }: { value: Partial<AuthContextValue>; children: ReactNode }) {
  const fallback: AuthContextValue = {
    user: null,
    initializing: false,
    login: async () => {
      throw new Error('not implemented');
    },
    register: async () => {
      throw new Error('not implemented');
    },
    logout: () => {},
    setUser: () => {},
  };
  return <AuthContext.Provider value={{ ...fallback, ...value }}>{children}</AuthContext.Provider>;
}
