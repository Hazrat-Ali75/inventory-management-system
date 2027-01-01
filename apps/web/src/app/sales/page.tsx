'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { usePreferences } from '@/components/preferences-provider';
import { SalesOrderFormModal } from '@/components/sales-order-form';
import { ApiError } from '@/lib/api-client';
import { formatBdt, formatShortDate } from '@/lib/format';
import { getSalesOrderStatusLabel } from '@/lib/i18n';
import {
  SALES_ORDER_STATUS_META,
  salesApi,
  type CreateSalesOrderPayload,
} from '@/lib/sales-api';
import type { SalesOrderStatus } from '@/lib/types';

const PAGE_LIMIT = 20;

function SalesListContent() {
  const { locale, t, tx } = usePreferences();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const q = searchParams.get('q') ?? '';
  const statusFilter = (searchParams.get('status') ?? '') as
    | SalesOrderStatus
    | '';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  function updateQueryParams(
    updates: Record<string, string | number | null>,
    resetPage = true,
  ) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '') {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    if (resetPage) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `/sales?${qs}` : '/sales', { scroll: false });
  }

  const ordersQuery = useQuery({
    queryKey: ['sales-orders', { q, statusFilter, page }],
    queryFn: () =>
      salesApi.list({
        q,
        status: statusFilter,
        page,
        limit: PAGE_LIMIT,
      }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSalesOrderPayload) => salesApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      setCreateModalOpen(false);
      setCreateError(null);
      router.push(`/sales/${created.id}`);
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError ? err.message : 'Failed to create sales order.',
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
  const hasFilters = Boolean(q || statusFilter);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.sales.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Create customer orders, confirm stock-backed sales, and print numbered invoices.',
              'গ্রাহকের অর্ডার তৈরি করুন, স্টক নিশ্চিত করে বিক্রয় সম্পন্ন করুন এবং নম্বরযুক্ত চালান প্রিন্ট করুন।',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {tx('New sales order', 'নতুন বিক্রয় আদেশ')}
        </button>
      </header>

      {/* Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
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
                'Search by invoice number, customer name, or phone...',
                'চালান নম্বর, গ্রাহকের নাম বা ফোন দিয়ে খুঁজুন...',
              )}
              aria-label={tx('Search sales orders', 'বিক্রয় আদেশ অনুসন্ধান')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <select
              aria-label={tx('Filter by status', 'অবস্থা অনুযায়ী ফিল্টার')}
              value={statusFilter}
              onChange={(e) => updateQueryParams({ status: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All statuses', 'সব অবস্থা')}</option>
              <option value="draft">{getSalesOrderStatusLabel(locale, 'draft')}</option>
              <option value="confirmed">{getSalesOrderStatusLabel(locale, 'confirmed')}</option>
              <option value="cancelled">{getSalesOrderStatusLabel(locale, 'cancelled')}</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => router.replace('/sales', { scroll: false })}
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
              Could not load sales orders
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
              <ShoppingCart className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {hasFilters
                ? 'No sales orders match your filters'
                : 'No sales orders yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Create a draft sales order and confirm it to deduct stock and
              generate an invoice.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('Invoice / Ref', 'চালান / রেফারেন্স')}</th>
                    <th className="px-5 py-3">{tx('Customer', 'গ্রাহক')}</th>
                    <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                    <th className="px-5 py-3 text-right">{tx('Items', 'আইটেম')}</th>
                    <th className="px-5 py-3 text-right">{tx('Total', 'মোট')}</th>
                    <th className="px-5 py-3">{tx('Confirmed', 'নিশ্চিত তারিখ')}</th>
                    <th className="px-5 py-3 text-right">{tx('Action', 'কার্যক্রম')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const statusMeta = SALES_ORDER_STATUS_META[order.status];
                    const hasInvoice = Boolean(order.invoiceNumber);

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/sales/${order.id}`}
                            className="font-mono text-xs font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {order.invoiceNumber ??
                              `DRAFT-${order.id.slice(0, 8).toUpperCase()}`}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {formatShortDate(order.createdAt)}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900">
                            {order.customerName}
                          </p>
                          {order.customerPhone && (
                            <p className="text-xs text-slate-500">
                              {order.customerPhone}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
                            >
                              {getSalesOrderStatusLabel(locale, order.status)}
                            </span>
                            {order.status === 'cancelled' && hasInvoice && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                                VOID
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs text-slate-700 tabular-nums">
                          {order.itemCount}{' '}
                          {order.itemCount === 1 ? 'line' : 'lines'} ·{' '}
                          {order.totalQuantity} units
                        </td>
                        <td className="px-5 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                          {formatBdt(order.total)}
                        </td>
                        <td className="px-5 py-3.5 text-xs whitespace-nowrap text-slate-500">
                          {formatShortDate(order.confirmedAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {hasInvoice && (
                              <Link
                                href={`/sales/${order.id}/invoice`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <FileText
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                {tx('Invoice', 'চালান')}
                              </Link>
                            )}
                            <Link
                              href={`/sales/${order.id}`}
                              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {tx('View', 'দেখুন')}
                            </Link>
                          </div>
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

      <SalesOrderFormModal
        open={createModalOpen}
        mode="create"
        isPending={createMutation.isPending}
        errorMessage={createError}
        onSubmit={(payload) =>
          createMutation.mutate({
            customerName: payload.customerName,
            customerPhone: payload.customerPhone ?? undefined,
            items: payload.items,
          })
        }
        onClose={() => setCreateModalOpen(false)}
      />
    </div>
  );
}

export default function SalesPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading sales orders...
          </div>
        }
      >
        <SalesListContent />
      </Suspense>
    </AppShell>
  );
}
