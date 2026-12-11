import { apiGet, apiPost, apiPut } from '../lib/api';
import type { AuthResponse, RegisterPayload, User } from '../types/api';

export const authService = {
  login: (email: string, password: string) => apiPost<AuthResponse>('/auth/login', { email, password }),
  register: (payload: RegisterPayload) => apiPost<AuthResponse>('/auth/register', payload),
  me: () => apiGet<User>('/auth/me'),
  updateProfile: (payload: { name?: string; phone?: string | null }) => apiPut<User>('/auth/me', payload),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiPut<{ message: string }>('/auth/password', { currentPassword, newPassword }),
};
