'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import {
  suppliersApi,
  type CreateSupplierPayload,
} from '@/lib/catalog-api';
import { formatShortDate } from '@/lib/format';
import type { Supplier } from '@/lib/types';

const PAGE_LIMIT = 20;

function SuppliersListContent() {
  const { t, tx } = usePreferences();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const q = searchParams.get('q') ?? '';
  const includeArchived = searchParams.get('includeArchived') === 'true';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateSupplierPayload>({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Supplier | null>(null);

  function updateParams(
    updates: Record<string, string | boolean | number | null>,
    resetPage = true,
  ) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '' || val === false) {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    if (resetPage) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `/suppliers?${qs}` : '/suppliers', { scroll: false });
  }

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', { q, includeArchived, page }],
    queryFn: () =>
      suppliersApi.list({ q, includeArchived, page, limit: PAGE_LIMIT }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSupplierPayload) => suppliersApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setCreateOpen(false);
      setCreateForm({
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
      });
      setCreateError(null);
      setFeedback({
        type: 'success',
        message: `Added supplier ${created.name}.`,
      });
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError ? err.message : 'Failed to create supplier.',
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => suppliersApi.archive(id),
    onSuccess: (archived) => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setArchiveTarget(null);
      setFeedback({
        type: 'success',
        message: `Archived supplier ${archived.name}.`,
      });
    },
    onError: (err) => {
      setArchiveTarget(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to archive supplier.',
      });
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    if (createForm.name.trim().length < 2) {
      setCreateError('Supplier name must be at least 2 characters.');
      return;
    }

    createMutation.mutate({
      name: createForm.name.trim(),
      contactPerson: createForm.contactPerson?.trim() || undefined,
      phone: createForm.phone?.trim() || undefined,
      email: createForm.email?.trim() || undefined,
      address: createForm.address?.trim() || undefined,
    });
  }

  const suppliers = suppliersQuery.data?.data ?? [];
  const meta = suppliersQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.suppliers.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Manage vendor profiles, linked products, and purchase order history.',
              'সরবরাহকারীদের প্রোফাইল, সংযুক্ত পণ্য এবং ক্রয় আদেশের ইতিহাস পরিচালনা করুন।',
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
          <Plus className="h-4 w-4" aria-hidden="true" />
          {tx('New supplier', 'নতুন সরবরাহকারী')}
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

      {/* Search toolbar */}
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => updateParams({ q: e.target.value })}
            placeholder={tx(
              'Search by supplier name, contact, phone, or email...',
              'সরবরাহকারীর নাম, যোগাযোগ, ফোন বা ইমেইল দিয়ে খুঁজুন...',
            )}
            aria-label={tx('Search suppliers', 'সরবরাহকারী অনুসন্ধান')}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) =>
              updateParams({ includeArchived: e.target.checked })
            }
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>{tx('Show archived', 'আর্কাইভকৃত দেখুন')}</span>
        </label>
      </section>

      {/* Suppliers table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {suppliersQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex justify-between py-3.5">
                <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
                <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : suppliersQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              {tx('Could not load suppliers', 'সরবরাহকারী লোড করা যায়নি')}
            </p>
            <button
              type="button"
              onClick={() => suppliersQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('common.retry')}
            </button>
          </div>
        ) : suppliers.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <Truck className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {q
                ? tx('No suppliers match your search', 'অনুসন্ধানে কোনো সরবরাহকারী পাওয়া যায়নি')
                : tx('No suppliers yet', 'এখনো কোনো সরবরাহকারী নেই')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {tx(
                'Add suppliers to link products and track purchase orders.',
                'পণ্য সংযুক্ত করতে এবং ক্রয় আদেশ ট্র্যাক করতে সরবরাহকারী যোগ করুন।',
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('Supplier', 'সরবরাহকারী')}</th>
                    <th className="px-5 py-3">{tx('Contact Person', 'যোগাযোগকারী')}</th>
                    <th className="px-5 py-3">{tx('Phone / Email', 'ফোন / ইমেইল')}</th>
                    <th className="px-5 py-3">{tx('Added', 'যোগের তারিখ')}</th>
                    <th className="px-5 py-3 text-right">{tx('Actions', 'কার্যক্রম')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((sup) => (
                    <tr key={sup.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/suppliers/${sup.id}`}
                          className="font-medium text-slate-900 hover:text-indigo-600"
                        >
                          {sup.name}
                        </Link>
                        {sup.archivedAt && (
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Archived
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {sup.contactPerson ?? '—'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">
                        <div>{sup.phone ?? '—'}</div>
                        <div>{sup.email ?? ''}</div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">
                        {formatShortDate(sup.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/suppliers/${sup.id}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {tx('View', 'দেখুন')}
                          </Link>
                          {!sup.archivedAt && (
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(sup)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              {tx('Archive', 'আর্কাইভ')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
              <span>
                {tx(
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} suppliers`,
                  `মোট ${meta.total} জন সরবরাহকারীর মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} দেখানো হচ্ছে`,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() =>
                    updateParams({ page: Math.max(1, page - 1) }, false)
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {tx('Previous', 'পূর্ববর্তী')}
                </button>
                <span className="px-1 font-medium text-slate-700">
                  {tx(`Page ${meta.page} of ${totalPages}`, `পৃষ্ঠা ${meta.page} / ${totalPages}`)}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    updateParams(
                      { page: Math.min(totalPages, page + 1) },
                      false,
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {tx('Next', 'পরবর্তী')}
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {/* Create Supplier Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-supplier-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2
                id="create-supplier-title"
                className="text-base font-semibold text-slate-900"
              >
                {tx('New Supplier', 'নতুন সরবরাহকারী')}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="sup-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Supplier name
                </label>
                <input
                  id="sup-name"
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Dhaka Tech Distributors"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sup-contact"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Contact person
                </label>
                <input
                  id="sup-contact"
                  type="text"
                  value={createForm.contactPerson}
                  onChange={(e) =>
                    setCreateForm((p) => ({
                      ...p,
                      contactPerson: e.target.value,
                    }))
                  }
                  placeholder="Kamrul Hasan"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sup-phone"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Phone
                  </label>
                  <input
                    id="sup-phone"
                    type="text"
                    value={createForm.phone}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="+8801711000000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sup-email"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Email
                  </label>
                  <input
                    id="sup-email"
                    type="email"
                    value={createForm.email}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, email: e.target.value }))
                    }
                    placeholder="sales@supplier.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sup-address"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Address
                </label>
                <textarea
                  id="sup-address"
                  rows={2}
                  value={createForm.address}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, address: e.target.value }))
                  }
                  placeholder="42 Motijheel C/A, Dhaka"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {tx('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {createMutation.isPending
                    ? tx('Saving...', 'সংরক্ষণ হচ্ছে...')
                    : tx('Create supplier', 'সরবরাহকারী তৈরি করুন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive ${archiveTarget?.name ?? 'supplier'}?`}
        description="Archived suppliers are hidden from active lists, while past purchase orders and product links remain preserved for audit."
        confirmLabel="Archive supplier"
        variant="danger"
        isPending={archiveMutation.isPending}
        onConfirm={() => {
          if (archiveTarget) archiveMutation.mutate(archiveTarget.id);
        }}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}

export default function SuppliersPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading suppliers...
          </div>
        }
      >
        <SuppliersListContent />
      </Suspense>
    </AppShell>
  );
}
