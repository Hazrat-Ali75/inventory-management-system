import { apiFetch } from './api-client';
import type { User } from './types';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthUserResponse {
  user: User;
}

export const authApi = {
  login(payload: LoginPayload): Promise<AuthUserResponse> {
    return apiFetch<AuthUserResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAutoRefresh: true,
    });
  },

  me(): Promise<AuthUserResponse> {
    return apiFetch<AuthUserResponse>('/auth/me', {
      method: 'GET',
    });
  },

  refresh(): Promise<AuthUserResponse> {
    return apiFetch<AuthUserResponse>('/auth/refresh', {
      method: 'POST',
      skipAutoRefresh: true,
    });
  },

  logout(): Promise<{ success: true }> {
    return apiFetch<{ success: true }>('/auth/logout', {
      method: 'POST',
    });
  },
};
