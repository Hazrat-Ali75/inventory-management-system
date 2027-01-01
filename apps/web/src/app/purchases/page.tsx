'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { usePreferences } from '@/components/preferences-provider';
import { PurchaseOrderFormModal } from '@/components/purchase-order-form';
import { ApiError } from '@/lib/api-client';
import { suppliersApi } from '@/lib/catalog-api';
import { formatBdt, formatShortDate } from '@/lib/format';
import { getPurchaseOrderStatusLabel } from '@/lib/i18n';
import {
  PURCHASE_ORDER_STATUS_META,
  purchasesApi,
  type CreatePurchaseOrderPayload,
} from '@/lib/purchases-api';
import type { PurchaseOrderStatus } from '@/lib/types';

const PAGE_LIMIT = 20;

const STAFF_STATUS_OPTIONS: Array<{
  value: PurchaseOrderStatus | '';
  label: string;
}> = [
  { value: '', label: 'Open to receive' },
  { value: 'ordered', label: 'Ordered' },
  { value: 'partly_received', label: 'Partly Received' },
  { value: 'received', label: 'Received' },
  { value: 'closed', label: 'Closed' },
];

const MANAGER_STATUS_OPTIONS: Array<{
  value: PurchaseOrderStatus | '';
  label: string;
}> = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'ordered', label: 'Ordered' },
  { value: 'partly_received', label: 'Partly Received' },
  { value: 'received', label: 'Received' },
  { value: 'closed', label: 'Closed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function PurchasesListContent() {
  const { user } = useAuth();
  const { locale, t, tx } = usePreferences();
  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const q = searchParams.get('q') ?? '';
  const statusFilter = (searchParams.get('status') ?? '') as
    | PurchaseOrderStatus
    | '';
  const supplierIdFilter = searchParams.get('supplierId') ?? '';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const shouldOpenNew = searchParams.get('new') === '1';

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (shouldOpenNew && canManage) {
      setCreateError(null);
      setCreateModalOpen(true);
    }
  }, [shouldOpenNew, canManage]);

  function updateQueryParams(
    updates: Record<string, string | number | null>,
    resetPage = true,
  ) {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('new');
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '') {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    if (resetPage) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `/purchases?${qs}` : '/purchases', { scroll: false });
  }

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'po-filter-options'],
    queryFn: () => suppliersApi.list({ page: 1, limit: 100 }),
    enabled: canManage,
  });

  const ordersQuery = useQuery({
    queryKey: [
      'purchase-orders',
      { q, statusFilter, supplierIdFilter, page, role: user?.role },
    ],
    queryFn: () =>
      purchasesApi.list({
        q,
        status: statusFilter,
        supplierId: canManage ? supplierIdFilter || undefined : undefined,
        page,
        limit: PAGE_LIMIT,
      }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePurchaseOrderPayload) =>
      purchasesApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setCreateModalOpen(false);
      setCreateError(null);
      router.push(`/purchases/${created.id}`);
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError
          ? err.message
          : 'Failed to create purchase order.',
      );
    },
  });

  const orders = ordersQuery.data?.data ?? [];
  const meta = ordersQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const hasFilters = Boolean(
    q || statusFilter || (canManage && supplierIdFilter),
  );

  const statusOptions = canManage
    ? MANAGER_STATUS_OPTIONS
    : STAFF_STATUS_OPTIONS;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.purchases.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {canManage
              ? tx(
                  'Draft supplier orders, track sent deliveries, and receive incoming stock.',
                  'সরবরাহকারীর অর্ডার খসড়া করুন, ডেলিভারি ট্র্যাক করুন এবং আগত পণ্য গ্রহণ করুন।',
                )
              : tx(
                  'Open purchase orders ready for goods receiving.',
                  'পণ্য গ্রহণের জন্য খোলা ক্রয় আদেশসমূহ।',
                )}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tx('New purchase order', 'নতুন ক্রয় আদেশ')}
          </button>
        )}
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

      {/* Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={q}
              onChange={(e) => updateQueryParams({ q: e.target.value })}
              placeholder={tx(
                'Search by PO number or supplier...',
                'পিও নম্বর বা সরবরাহকারী দিয়ে খুঁজুন...',
              )}
              aria-label={tx('Search purchase orders', 'ক্রয় আদেশ অনুসন্ধান')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label={tx('Filter by status', 'অবস্থা অনুযায়ী ফিল্টার')}
              value={statusFilter}
              onChange={(e) => updateQueryParams({ status: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {statusOptions.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.value === ''
                    ? canManage
                      ? tx('All statuses', 'সব অবস্থা')
                      : tx('Open to receive', 'গ্রহণের জন্য খোলা')
                    : getPurchaseOrderStatusLabel(locale, opt.value)}
                </option>
              ))}
            </select>

            {canManage && (
              <select
                aria-label={tx('Filter by supplier', 'সরবরাহকারী অনুযায়ী ফিল্টার')}
                value={supplierIdFilter}
                onChange={(e) =>
                  updateQueryParams({ supplierId: e.target.value })
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">{tx('All suppliers', 'সব সরবরাহকারী')}</option>
                {(suppliersQuery.data?.data ?? []).map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={() => router.replace('/purchases', { scroll: false })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                {tx('Clear', 'পরিষ্কার করুন')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Orders Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {ordersQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex justify-between py-3.5">
                <div className="space-y-2">
                  <div className="h-4 w-44 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-5 w-20 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : ordersQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              Could not load purchase orders
            </p>
            <button
              type="button"
              onClick={() => ordersQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <ClipboardList className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {hasFilters
                ? 'No purchase orders match your filters'
                : canManage
                  ? 'No purchase orders yet'
                  : 'No open purchase orders to receive'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {canManage
                ? 'Create a draft purchase order to restock inventory from a supplier.'
                : 'Orders sent by a Manager or Admin will appear here for receiving.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('Order Number', 'অর্ডার নম্বর')}</th>
                    <th className="px-5 py-3">{tx('Supplier', 'সরবরাহকারী')}</th>
                    <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                    <th className="px-5 py-3">{tx('Received', 'গৃহীত')}</th>
                    {canManage && (
                      <th className="px-5 py-3 text-right">{tx('Total Cost', 'মোট খরচ')}</th>
                    )}
                    <th className="px-5 py-3">{tx('Ordered', 'অর্ডারের তারিখ')}</th>
                    <th className="px-5 py-3 text-right">{tx('Action', 'কার্যক্রম')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const statusMeta = PURCHASE_ORDER_STATUS_META[order.status];
                    const canReceive =
                      order.status === 'ordered' ||
                      order.status === 'partly_received';
                    const pct =
                      order.totalQuantity > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (order.receivedQuantity / order.totalQuantity) *
                                100,
                            ),
                          )
                        : 0;

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/purchases/${order.id}`}
                            className="font-mono text-xs font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {order.number}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {order.itemCount}{' '}
                            {order.itemCount === 1 ? 'line' : 'lines'} ·{' '}
                            {formatShortDate(order.createdAt)}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          {canManage ? (
                            <Link
                              href={`/suppliers/${order.supplierId}`}
                              className="font-medium text-slate-900 hover:text-indigo-600"
                            >
                              {order.supplierName}
                            </Link>
                          ) : (
                            <span className="font-medium text-slate-900">
                              {order.supplierName}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
                          >
                            {getPurchaseOrderStatusLabel(locale, order.status)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-slate-700 tabular-nums">
                              {order.receivedQuantity} / {order.totalQuantity}
                            </span>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        {canManage && (
                          <td className="px-5 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                            {formatBdt(order.totalCost)}
                          </td>
                        )}
                        <td className="px-5 py-3.5 text-xs whitespace-nowrap text-slate-500">
                          {formatShortDate(order.orderedAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={`/purchases/${order.id}`}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                              canReceive
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 hover:bg-emerald-100'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {canReceive && (
                              <PackageCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                            {canReceive
                              ? tx('Receive', 'গ্রহণ করুন')
                              : tx('View', 'দেখুন')}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
              <span>
                {tx(
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} orders`,
                  `মোট ${meta.total}টি অর্ডারের মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} দেখানো হচ্ছে`,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() =>
                    updateQueryParams({ page: Math.max(1, page - 1) }, false)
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
                    updateQueryParams(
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

      {canManage && (
        <PurchaseOrderFormModal
          open={createModalOpen}
          mode="create"
          initialSupplierId={supplierIdFilter}
          isPending={createMutation.isPending}
          errorMessage={createError}
          onSubmit={(payload) => createMutation.mutate(payload)}
          onClose={() => {
            setCreateModalOpen(false);
            if (shouldOpenNew) {
              updateQueryParams({}, false);
            }
          }}
        />
      )}
    </div>
  );
}

export default function PurchasesPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading purchase orders...
          </div>
        }
      >
        <PurchasesListContent />
      </Suspense>
    </AppShell>
  );
}
