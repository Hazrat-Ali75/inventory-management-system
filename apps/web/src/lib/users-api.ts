import { apiFetch } from './api-client';
import type { PaginatedResponse, User, UserRole } from './types';

export interface ListUsersParams {
  page?: number;
  limit?: number;
  q?: string;
  role?: UserRole | '';
  isActive?: '' | 'true' | 'false';
}

export interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface UpdateUserPayload {
  name?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
}

export const usersApi = {
  list(params: ListUsersParams = {}): Promise<PaginatedResponse<User>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.role) search.set('role', params.role);
    if (params.isActive === 'true' || params.isActive === 'false') {
      search.set('isActive', params.isActive);
    }

    const qs = search.toString();
    return apiFetch<PaginatedResponse<User>>(qs ? `/users?${qs}` : '/users', {
      method: 'GET',
    });
  },

  create(payload: CreateUserPayload): Promise<User> {
    return apiFetch<User>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(id: string, payload: UpdateUserPayload): Promise<User> {
    return apiFetch<User>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};
