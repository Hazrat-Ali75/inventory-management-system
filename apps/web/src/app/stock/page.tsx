'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import { productsApi } from '@/lib/catalog-api';
import { getMovementTypeLabel } from '@/lib/i18n';
import {
  stockApi,
  type CreateStockMovementPayload,
} from '@/lib/stock-api';
import type {
  ManualStockMovementType,
  StockMovementType,
} from '@/lib/types';

const PAGE_LIMIT = 25;

const MOVEMENT_TYPE_META: Record<
  StockMovementType,
  { label: string; className: string }
> = {
  manual_in: {
    label: 'Manual In',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  },
  manual_out: {
    label: 'Manual Out',
    className: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20',
  },
  adjustment: {
    label: 'Adjustment',
    className: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20',
  },
  purchase_receipt: {
    label: 'Purchase Receipt',
    className: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20',
  },
  sale: {
    label: 'Sale',
    className: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20',
  },
  sale_reversal: {
    label: 'Sale Reversal',
    className: 'bg-teal-50 text-teal-700 ring-1 ring-teal-600/20',
  },
};

const QUICK_REASONS: Record<ManualStockMovementType, string[]> = {
  manual_in: ['Opening balance', 'Found stock', 'Supplier bonus units'],
  manual_out: ['Damaged goods', 'Internal use', 'Expired stock write-off'],
  adjustment: [
    'Physical count correction',
    'Cycle count surplus',
    'Cycle count shortage',
  ],
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StockMovementsContent() {
  const { user } = useAuth();
  const { locale, t, tx } = usePreferences();
  const canAdjust = user?.role === 'admin' || user?.role === 'manager';
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const q = searchParams.get('q') ?? '';
  const typeFilter = (searchParams.get('type') ?? '') as
    | StockMovementType
    | '';
  const productIdFilter = searchParams.get('productId') ?? '';
  const fromDate = searchParams.get('from') ?? '';
  const toDate = searchParams.get('to') ?? '';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Movement modal state
  const [modalType, setModalType] = useState<ManualStockMovementType | null>(
    null,
  );
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantityInput, setQuantityInput] = useState('1');
  const [adjustDirection, setAdjustDirection] = useState<'add' | 'deduct'>(
    'add',
  );
  const [unitCostInput, setUnitCostInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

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
    router.replace(qs ? `/stock?${qs}` : '/stock', { scroll: false });
  }

  const productsQuery = useQuery({
    queryKey: ['products', 'stock-selector'],
    queryFn: () => productsApi.list({ page: 1, limit: 100, sort: 'name' }),
  });

  const movementsQuery = useQuery({
    queryKey: [
      'stock-movements',
      { q, typeFilter, productIdFilter, fromDate, toDate, page },
    ],
    queryFn: () =>
      stockApi.list({
        q,
        type: typeFilter,
        productId: productIdFilter || undefined,
        from: fromDate ? new Date(`${fromDate}T00:00:00.000Z`).toISOString() : undefined,
        to: toDate ? new Date(`${toDate}T23:59:59.999Z`).toISOString() : undefined,
        page,
        limit: PAGE_LIMIT,
      }),
  });

  const createMovementMutation = useMutation({
    mutationFn: (payload: CreateStockMovementPayload) =>
      stockApi.create(payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      setModalType(null);
      setQuantityInput('1');
      setUnitCostInput('');
      setReasonInput('');
      setModalError(null);
      const sign = res.movement.quantity > 0 ? `+${res.movement.quantity}` : `${res.movement.quantity}`;
      setFeedback({
        type: 'success',
        message: `Recorded ${MOVEMENT_TYPE_META[res.movement.type].label} (${sign}) for ${res.product.name}. New balance: ${res.product.quantityOnHand}.`,
      });
    },
    onError: (err) => {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Failed to record stock movement.',
      );
    },
  });

  const products = productsQuery.data?.data ?? [];
  const selectedProduct = products.find((p) => p.id === selectedProductId);

  function openMovementModal(type: ManualStockMovementType) {
    setModalType(type);
    setModalError(null);
    setQuantityInput('1');
    setAdjustDirection('add');
    setUnitCostInput('');
    setReasonInput(type === 'manual_in' ? '' : '');
    setSelectedProductId(
      productIdFilter || selectedProductId || products[0]?.id || '',
    );
  }

  const parsedQty = Number.parseInt(quantityInput, 10);
  const signedDelta =
    !Number.isInteger(parsedQty) || parsedQty <= 0
      ? 0
      : modalType === 'manual_in'
        ? parsedQty
        : modalType === 'manual_out'
          ? -parsedQty
          : adjustDirection === 'add'
            ? parsedQty
            : -parsedQty;

  const projectedBalance =
    selectedProduct !== undefined
      ? selectedProduct.quantityOnHand + signedDelta
      : null;

  function handleMovementSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalType) return;
    setModalError(null);

    if (!selectedProductId) {
      setModalError('Please select a product.');
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setModalError('Quantity must be a whole number greater than 0.');
      return;
    }
    if (reasonInput.trim().length < 2) {
      setModalError('Please provide a reason for this stock change.');
      return;
    }

    const payload: CreateStockMovementPayload = {
      productId: selectedProductId,
      type: modalType,
      quantity:
        modalType === 'adjustment'
          ? adjustDirection === 'add'
            ? parsedQty
            : -parsedQty
          : parsedQty,
      reason: reasonInput.trim(),
    };

    if (modalType === 'manual_in' && canAdjust && unitCostInput.trim() !== '') {
      const parsedCost = Number.parseFloat(unitCostInput);
      if (!Number.isFinite(parsedCost) || parsedCost < 0) {
        setModalError('Unit cost must be 0 or greater.');
        return;
      }
      payload.unitCost = parsedCost;
    }

    createMovementMutation.mutate(payload);
  }

  const movements = movementsQuery.data?.data ?? [];
  const meta = movementsQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const hasFilters = Boolean(
    q || typeFilter || productIdFilter || fromDate || toDate,
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.stock.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Immutable stock ledger. Every change updates quantity atomically and writes an audit record.',
              'অপরিবর্তনীয় স্টক লেজার। প্রতিটি পরিবর্তন স্বয়ংক্রিয়ভাবে পরিমাণ হালনাগাদ করে এবং অডিট রেকর্ড সংরক্ষণ করে।',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openMovementModal('manual_in')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700"
          >
            <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
            {tx('Stock in', 'স্টক ইন')}
          </button>
          <button
            type="button"
            onClick={() => openMovementModal('manual_out')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            {tx('Stock out', 'স্টক আউট')}
          </button>
          {canAdjust && (
            <button
              type="button"
              onClick={() => openMovementModal('adjustment')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {tx('Adjustment', 'সমন্বয়')}
            </button>
          )}
        </div>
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
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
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
                'Search by product name, SKU, or reason...',
                'পণ্যের নাম, SKU বা কারণ দিয়ে খুঁজুন...',
              )}
              aria-label={tx('Search stock movements', 'স্টক লেনদেন অনুসন্ধান')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label={tx('Filter by movement type', 'লেনদেনের ধরন অনুযায়ী ফিল্টার')}
              value={typeFilter}
              onChange={(e) => updateQueryParams({ type: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All types', 'সব ধরন')}</option>
              <option value="manual_in">{getMovementTypeLabel(locale, 'manual_in')}</option>
              <option value="manual_out">{getMovementTypeLabel(locale, 'manual_out')}</option>
              <option value="adjustment">{getMovementTypeLabel(locale, 'adjustment')}</option>
              <option value="purchase_receipt">{getMovementTypeLabel(locale, 'purchase_receipt')}</option>
              <option value="sale">{getMovementTypeLabel(locale, 'sale')}</option>
              <option value="sale_reversal">{getMovementTypeLabel(locale, 'sale_reversal')}</option>
            </select>

            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => updateQueryParams({ from: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            />

            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => updateQueryParams({ to: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            />

            {hasFilters && (
              <button
                type="button"
                onClick={() => router.replace('/stock', { scroll: false })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                {tx('Clear', 'পরিষ্কার করুন')}
              </button>
            )}
          </div>
        </div>

        {productIdFilter && (
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700">
              Filtered to product:{' '}
              {products.find((p) => p.id === productIdFilter)?.name ??
                productIdFilter}
            </span>
            <button
              type="button"
              onClick={() => updateQueryParams({ productId: null })}
              className="text-slate-500 hover:text-slate-800"
            >
              Remove
            </button>
          </div>
        )}
      </section>

      {/* Movements Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {movementsQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex justify-between py-3.5">
                <div className="space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-5 w-16 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : movementsQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              {tx('Could not load stock movements', 'স্টক লেনদেন লোড করা যায়নি')}
            </p>
            <button
              type="button"
              onClick={() => movementsQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('common.retry')}
            </button>
          </div>
        ) : movements.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <ArrowLeftRight className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {hasFilters
                ? tx('No movements match your filters', 'ফিল্টারে কোনো লেনদেন পাওয়া যায়নি')
                : tx('No stock movements recorded yet', 'এখনো কোনো স্টক লেনদেন রেকর্ড হয়নি')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {tx(
                'Use Stock In to record opening balances or Stock Out / Adjustment to track changes.',
                'প্রারম্ভিক ব্যালেন্স যোগ করতে স্টক ইন বা পরিবর্তনের জন্য স্টক আউট / সমন্বয় ব্যবহার করুন।',
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('Date', 'তারিখ')}</th>
                    <th className="px-5 py-3">{tx('Product', 'পণ্য')}</th>
                    <th className="px-5 py-3">{tx('Type', 'ধরন')}</th>
                    <th className="px-5 py-3 text-right">{tx('Change', 'পরিবর্তন')}</th>
                    <th className="px-5 py-3 text-right">{tx('Balance After', 'পরবর্তী ব্যালেন্স')}</th>
                    <th className="px-5 py-3">{tx('Reason', 'কারণ')}</th>
                    <th className="px-5 py-3">{tx('User', 'ব্যবহারকারী')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.map((m) => {
                    const typeMeta = MOVEMENT_TYPE_META[m.type];
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 text-xs whitespace-nowrap text-slate-500">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/products/${m.productId}`}
                            className="font-medium text-slate-900 hover:text-indigo-600"
                          >
                            {m.productName}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {m.productSku}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${typeMeta.className}`}
                          >
                            {getMovementTypeLabel(locale, m.type)}
                          </span>
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-semibold tabular-nums ${
                            m.quantity > 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-700">
                          {m.quantityAfter}{' '}
                          <span className="text-xs text-slate-400">
                            {m.productUnit}
                          </span>
                        </td>
                        <td className="max-w-xs px-5 py-3.5 text-slate-600">
                          {m.reason}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {m.userName ?? '—'}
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
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} movements`,
                  `মোট ${meta.total}টি লেনদেনের মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)}টি দেখানো হচ্ছে`,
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

      {/* Record Stock Movement Modal */}
      {modalType && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="stock-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {modalType === 'manual_in'
                    ? tx('Record Stock In', 'স্টক ইন রেকর্ড করুন')
                    : modalType === 'manual_out'
                      ? tx('Record Stock Out', 'স্টক আউট রেকর্ড করুন')
                      : tx('Record Stock Adjustment', 'স্টক সমন্বয় রেকর্ড করুন')}
                </h2>
                <p className="text-xs text-slate-500">
                  {modalType === 'manual_in'
                    ? tx(
                        'Adds stock to the selected product (e.g. opening balance).',
                        'নির্বাচিত পণ্যে স্টক যোগ করে (যেমন প্রারম্ভিক ব্যালেন্স)।',
                      )
                    : modalType === 'manual_out'
                      ? tx(
                          'Removes stock. Rejected automatically if quantity exceeds available stock.',
                          'স্টক কমায়। পরিমাণ মজুতের বেশি হলে স্বয়ংক্রিয়ভাবে বাতিল হয়।',
                        )
                      : tx(
                          'Corrects stock after a physical count (Admin and Manager only).',
                          'গণনার পর স্টক সংশোধন করে (শুধু অ্যাডমিন ও ম্যানেজার)।',
                        )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalType(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleMovementSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="stock-product"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Product
                </label>
                <select
                  id="stock-product"
                  required
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Select active product...</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.sku} — {prod.name} ({prod.quantityOnHand}{' '}
                      {prod.unit} on hand)
                    </option>
                  ))}
                </select>
              </div>

              {modalType === 'adjustment' && (
                <div>
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    Adjustment direction
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjustDirection('add')}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                        adjustDirection === 'add'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      + Increase stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustDirection('deduct')}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                        adjustDirection === 'deduct'
                          ? 'border-red-600 bg-red-50 text-red-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      − Decrease stock
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="stock-quantity"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Quantity ({selectedProduct?.unit ?? 'units'})
                  </label>
                  <input
                    id="stock-quantity"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {modalType === 'manual_in' && canAdjust && (
                  <div>
                    <label
                      htmlFor="stock-unit-cost"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Unit cost (BDT, optional)
                    </label>
                    <input
                      id="stock-unit-cost"
                      type="number"
                      min="0"
                      step="0.01"
                      value={unitCostInput}
                      onChange={(e) => setUnitCostInput(e.target.value)}
                      placeholder="Recalculates avg cost"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {selectedProduct && projectedBalance !== null && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    projectedBalance < 0
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  Balance preview:{' '}
                  <strong className="tabular-nums">
                    {selectedProduct.quantityOnHand}
                  </strong>{' '}
                  →{' '}
                  <strong className="tabular-nums">{projectedBalance}</strong>{' '}
                  {selectedProduct.unit}
                  {projectedBalance < 0 &&
                    ' (Insufficient stock — server will reject with 409 Conflict)'}
                </div>
              )}

              <div>
                <label
                  htmlFor="stock-reason"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Reason
                </label>
                <input
                  id="stock-reason"
                  type="text"
                  required
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="e.g. Opening balance"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {QUICK_REASONS[modalType].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReasonInput(preset)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {tx('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={createMovementMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {createMovementMutation.isPending
                    ? tx('Recording...', 'রেকর্ড হচ্ছে...')
                    : tx('Record movement', 'লেনদেন রেকর্ড করুন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StockPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading stock ledger...
          </div>
        }
      >
        <StockMovementsContent />
      </Suspense>
    </AppShell>
  );
}
