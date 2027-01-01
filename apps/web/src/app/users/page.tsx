'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import { getRoleLabel } from '@/lib/i18n';
import type { User, UserRole } from '@/lib/types';
import {
  usersApi,
  type CreateUserPayload,
  type UpdateUserPayload,
} from '@/lib/users-api';

const PAGE_LIMIT = 15;

const ROLE_STYLES: Record<UserRole, string> = {
  admin: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20',
  manager: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
  staff: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function UsersManagementContent() {
  const { user: currentUser } = useAuth();
  const { locale, t, tx } = usePreferences();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserPayload>({
    name: '',
    email: '',
    password: '',
    role: 'staff',
  });
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Deactivate / reactivate confirmation dialog state
  const [toggleTarget, setToggleTarget] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', { page, q: searchInput, role: roleFilter, isActive: statusFilter }],
    queryFn: () =>
      usersApi.list({
        page,
        limit: PAGE_LIMIT,
        q: searchInput,
        role: roleFilter,
        isActive: statusFilter,
      }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateUserPayload) => usersApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setCreateOpen(false);
      setCreateForm({ name: '', email: '', password: '', role: 'staff' });
      setCreateError(null);
      setFeedback({
        type: 'success',
        message: `Created user ${created.name} (${created.role}).`,
      });
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError ? err.message : 'Failed to create user.',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserPayload }) =>
      usersApi.update(id, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditingUser(null);
      setToggleTarget(null);
      setEditError(null);
      setFeedback({
        type: 'success',
        message: `Updated ${updated.name}.`,
      });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError ? err.message : 'Failed to update user.';
      if (editingUser) {
        setEditError(msg);
      } else {
        setToggleTarget(null);
        setFeedback({ type: 'error', message: msg });
      }
    },
  });

  function openEditModal(target: User) {
    setEditingUser(target);
    setEditName(target.name);
    setEditRole(target.role);
    setEditPassword('');
    setEditError(null);
  }

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    if (createForm.name.trim().length < 2) {
      setCreateError('Name must be at least 2 characters.');
      return;
    }
    if (createForm.password.length < 8) {
      setCreateError('Password must be at least 8 characters.');
      return;
    }

    createMutation.mutate({
      ...createForm,
      name: createForm.name.trim(),
      email: createForm.email.trim().toLowerCase(),
    });
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const payload: UpdateUserPayload = {};
    if (editName.trim() !== editingUser.name) {
      payload.name = editName.trim();
    }
    if (editRole !== editingUser.role) {
      payload.role = editRole;
    }
    if (editPassword.length > 0) {
      if (editPassword.length < 8) {
        setEditError('New password must be at least 8 characters.');
        return;
      }
      payload.password = editPassword;
    }

    if (Object.keys(payload).length === 0) {
      setEditError('Make at least one change before saving.');
      return;
    }

    updateMutation.mutate({ id: editingUser.id, payload });
  }

  function handleConfirmStatusToggle() {
    if (!toggleTarget) return;
    updateMutation.mutate({
      id: toggleTarget.id,
      payload: { isActive: !toggleTarget.isActive },
    });
  }

  const users = usersQuery.data?.data ?? [];
  const meta = usersQuery.data?.meta ?? { page: 1, limit: PAGE_LIMIT, total: 0 };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const hasFilters = Boolean(searchInput.trim() || roleFilter || statusFilter);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.users.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Create staff accounts, assign roles, and deactivate access. Every change is written to the immutable audit log.',
              'স্টাফ অ্যাকাউন্ট তৈরি করুন, ভূমিকা নির্ধারণ করুন এবং অ্যাক্সেস নিষ্ক্রিয় করুন। প্রতিটি পরিবর্তন অপরিবর্তনীয় অডিট লগে সংরক্ষিত হয়।',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>{tx('New user', 'নতুন ব্যবহারকারী')}</span>
        </button>
      </header>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder={tx(
                'Search by name or email...',
                'নাম বা ইমেইল দিয়ে খুঁজুন...',
              )}
              aria-label={tx('Search users', 'ব্যবহারকারী অনুসন্ধান')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label={tx('Filter by role', 'ভূমিকা অনুযায়ী ফিল্টার')}
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as UserRole | '');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All roles', 'সব ভূমিকা')}</option>
              <option value="admin">{getRoleLabel(locale, 'admin')}</option>
              <option value="manager">{getRoleLabel(locale, 'manager')}</option>
              <option value="staff">{getRoleLabel(locale, 'staff')}</option>
            </select>

            <select
              aria-label={tx('Filter by status', 'অবস্থা অনুযায়ী ফিল্টার')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | 'true' | 'false');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All statuses', 'সব অবস্থা')}</option>
              <option value="true">{tx('Active', 'সক্রিয়')}</option>
              <option value="false">{tx('Deactivated', 'নিষ্ক্রিয়')}</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setRoleFilter('');
                  setStatusFilter('');
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                {tx('Clear', 'পরিষ্কার করুন')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Users table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {usersQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3.5"
              >
                <div className="space-y-2">
                  <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-56 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-6 w-20 animate-pulse rounded-full bg-slate-100" />
              </div>
            ))}
          </div>
        ) : usersQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              Could not load users
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {usersQuery.error instanceof Error
                ? usersQuery.error.message
                : 'An unexpected error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => usersQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No users match your filters
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters
                ? 'Try clearing your search or role filters.'
                : 'Create your first team member using the New user button.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('User', 'ব্যবহারকারী')}</th>
                    <th className="px-5 py-3">{tx('Role', 'ভূমিকা')}</th>
                    <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                    <th className="px-5 py-3">{tx('Created', 'তৈরির তারিখ')}</th>
                    <th className="px-5 py-3 text-right">{tx('Actions', 'কার্যক্রম')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((item) => {
                    const isSelf = item.id === currentUser?.id;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">
                              {item.name}
                            </span>
                            {isSelf && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                {tx('You', 'আপনি')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">{item.email}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_STYLES[item.role]}`}
                          >
                            {getRoleLabel(locale, item.role)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          {item.isActive ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              {tx('Active', 'সক্রিয়')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                              {tx('Deactivated', 'নিষ্ক্রিয়')}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {formatDate(item.createdAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              {tx('Edit', 'সম্পাদনা')}
                            </button>

                            <button
                              type="button"
                              disabled={isSelf}
                              title={
                                isSelf
                                  ? tx(
                                      'You cannot deactivate your own account',
                                      'আপনি নিজের অ্যাকাউন্ট নিষ্ক্রিয় করতে পারবেন না',
                                    )
                                  : undefined
                              }
                              onClick={() => setToggleTarget(item)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                item.isActive
                                  ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                                  : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {item.isActive ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                  {tx('Deactivate', 'নিষ্ক্রিয়')}
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  {tx('Reactivate', 'পুনরায় সক্রিয়')}
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
              <span>
                {tx(
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} users`,
                  `মোট ${meta.total} জন ব্যবহারকারীর মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} দেখানো হচ্ছে`,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {tx('Previous', 'পূর্ববর্তী')}
                </button>
                <span className="px-1 font-medium text-slate-700">
                  {tx(`Page ${meta.page} of ${totalPages}`, `পৃষ্ঠা ${meta.page} / ${totalPages}`)}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {tx('Next', 'পরবর্তী')}
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {/* Create User Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2
                id="create-user-title"
                className="text-base font-semibold text-slate-900"
              >
                Create User
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="create-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Full name
                </label>
                <input
                  id="create-name"
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Ayesha Rahman"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="create-email"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Email address
                </label>
                <input
                  id="create-email"
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="ayesha@inventory.local"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="create-password"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Initial password
                </label>
                <input
                  id="create-password"
                  type="password"
                  required
                  minLength={8}
                  value={createForm.password}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      password: e.target.value,
                    }))
                  }
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="create-role"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="create-role"
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      role: e.target.value as UserRole,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="staff">Staff</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create user'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="edit-user-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Edit User
                </h2>
                <p className="text-xs text-slate-500">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
              >
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Full name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-role"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="edit-role"
                  disabled={editingUser.id === currentUser?.id}
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="staff">Staff</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
                {editingUser.id === currentUser?.id && (
                  <p className="mt-1 text-xs text-slate-500">
                    You cannot change your own admin role.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-password"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Reset password (optional)
                </label>
                <input
                  id="edit-password"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Leave blank to keep current password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate / Reactivate Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.isActive
            ? `Deactivate ${toggleTarget.name}?`
            : `Reactivate ${toggleTarget?.name ?? 'user'}?`
        }
        description={
          toggleTarget?.isActive
            ? 'Deactivating this account immediately revokes all active sessions and prevents sign-in. Historical stock and audit records remain intact.'
            : 'Reactivating this account allows the user to sign in again with their assigned role.'
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate user' : 'Reactivate user'}
        variant={toggleTarget?.isActive ? 'danger' : 'primary'}
        isPending={updateMutation.isPending}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}

export default function UsersPage() {
  return (
    <AppShell allowedRoles={['admin']}>
      <UsersManagementContent />
    </AppShell>
  );
}
