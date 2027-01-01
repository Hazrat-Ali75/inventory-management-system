'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import {
  categoriesApi,
  productsApi,
  suppliersApi,
  type CreateProductPayload,
} from '@/lib/catalog-api';
import { formatBdt, getStockBadgeState, resolveAssetUrl } from '@/lib/format';
import { getStockStatusLabel } from '@/lib/i18n';
import type { ProductSortOption, ProductStockStatus } from '@/lib/types';

const PAGE_LIMIT = 20;

const STOCK_BADGE_STYLES: Record<
  ProductStockStatus,
  { label: string; className: string }
> = {
  in: {
    label: 'In stock',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  },
  low: {
    label: 'Low stock',
    className: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20',
  },
  out: {
    label: 'Out of stock',
    className: 'bg-red-50 text-red-700 ring-1 ring-red-600/20',
  },
};

function ProductsCatalogContent() {
  const { user } = useAuth();
  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { locale, t, tx } = usePreferences();

  // Read filters from URL so combined filters survive a page reload (FR8)
  const q = searchParams.get('q') ?? '';
  const categoryId = searchParams.get('categoryId') ?? '';
  const supplierId = searchParams.get('supplierId') ?? '';
  const stockStatus = (searchParams.get('stockStatus') ?? '') as
    | ProductStockStatus
    | '';
  const includeArchived = searchParams.get('includeArchived') === 'true';
  const sort = (searchParams.get('sort') ?? '-createdAt') as ProductSortOption;
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Create Product modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    unit: 'piece',
    averageCost: '0',
    sellingPrice: '',
    minStockLevel: '5',
  });
  const [createError, setCreateError] = useState<string | null>(null);

  // Categories modal state
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [deletingCategory, setDeletingCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  function updateQueryParams(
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
    if (resetPage) {
      next.delete('page');
    }
    const qs = next.toString();
    router.replace(qs ? `/products?${qs}` : '/products', { scroll: false });
  }

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'filter-options'],
    queryFn: () => suppliersApi.list({ page: 1, limit: 100 }),
    enabled: canManage,
  });

  const productsQuery = useQuery({
    queryKey: [
      'products',
      { q, categoryId, supplierId, stockStatus, includeArchived, sort, page },
    ],
    queryFn: () =>
      productsApi.list({
        q,
        categoryId,
        supplierId: canManage ? supplierId : '',
        stockStatus,
        includeArchived,
        sort,
        page,
        limit: PAGE_LIMIT,
      }),
  });

  const createProductMutation = useMutation({
    mutationFn: (payload: CreateProductPayload) => productsApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setCreateOpen(false);
      setCreateForm({
        sku: '',
        name: '',
        categoryId: '',
        unit: 'piece',
        averageCost: '0',
        sellingPrice: '',
        minStockLevel: '5',
      });
      setCreateError(null);
      setFeedback({
        type: 'success',
        message: `Created product ${created.name} (${created.sku}) at quantity 0.`,
      });
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiError ? err.message : 'Failed to create product.',
      );
    },
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name: string) => categoriesApi.create(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      setCategoryError(null);
    },
    onError: (err) => {
      setCategoryError(
        err instanceof ApiError ? err.message : 'Failed to create category.',
      );
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      categoriesApi.update(id, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditingCatId(null);
      setEditingCatName('');
      setCategoryError(null);
    },
    onError: (err) => {
      setCategoryError(
        err instanceof ApiError ? err.message : 'Failed to update category.',
      );
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => categoriesApi.remove(id),
    onSuccess: (_data, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      if (categoryId === deletedId) {
        updateQueryParams({ categoryId: null });
      }
      setCreateForm((prev) =>
        prev.categoryId === deletedId ? { ...prev, categoryId: '' } : prev,
      );
      if (editingCatId === deletedId) {
        setEditingCatId(null);
        setEditingCatName('');
      }
      setDeletingCategory(null);
      setCategoryError(null);
    },
    onError: (err) => {
      setDeletingCategory(null);
      setCategoryError(
        err instanceof ApiError
          ? err.message
          : tx('Failed to delete category.', 'ক্যাটাগরি মুছে ফেলা যায়নি।'),
      );
    },
  });

  const categories = categoriesQuery.data?.data ?? [];
  const suppliers = suppliersQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];
  const meta = productsQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const hasFilters = Boolean(
    q || categoryId || supplierId || stockStatus || includeArchived,
  );

  function handleCreateProductSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    const selectedCategory =
      createForm.categoryId || categories[0]?.id || '';
    if (!selectedCategory) {
      setCreateError('Please create or select a category first.');
      return;
    }

    const sellingPrice = Number.parseFloat(createForm.sellingPrice);
    const averageCost = Number.parseFloat(createForm.averageCost || '0');
    const minStockLevel = Number.parseInt(createForm.minStockLevel || '0', 10);

    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setCreateError('Selling price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(averageCost) || averageCost < 0) {
      setCreateError('Initial cost must be 0 or greater.');
      return;
    }

    createProductMutation.mutate({
      sku: createForm.sku.trim(),
      name: createForm.name.trim(),
      categoryId: selectedCategory,
      unit: createForm.unit.trim(),
      averageCost,
      sellingPrice,
      minStockLevel: Number.isInteger(minStockLevel) ? minStockLevel : 0,
    });
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.products.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Search, filter, and inspect inventory items. Combined filters are saved in the URL.',
              'পণ্যের তালিকা অনুসন্ধান, ফিল্টার এবং পর্যালোচনা করুন। ফিল্টারগুলো URL-এ সংরক্ষিত থাকে।',
            )}
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCategoryError(null);
                setCategoriesOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Tag className="h-4 w-4" aria-hidden="true" />
              {tx('Categories', 'ক্যাটাগরি')}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreateForm((prev) => ({
                  ...prev,
                  categoryId: prev.categoryId || categories[0]?.id || '',
                }));
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tx('New product', 'নতুন পণ্য')}
            </button>
          </div>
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

      {/* Search & combined filters */}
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
                'Search by product name or SKU...',
                'পণ্যের নাম বা SKU দিয়ে খুঁজুন...',
              )}
              aria-label={tx('Search products', 'পণ্য অনুসন্ধান করুন')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label={tx('Filter by category', 'ক্যাটাগরি অনুযায়ী ফিল্টার')}
              value={categoryId}
              onChange={(e) => updateQueryParams({ categoryId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All categories', 'সব ক্যাটাগরি')}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            {canManage && (
              <select
                aria-label={tx('Filter by supplier', 'সরবরাহকারী অনুযায়ী ফিল্টার')}
                value={supplierId}
                onChange={(e) =>
                  updateQueryParams({ supplierId: e.target.value })
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">{tx('All suppliers', 'সব সরবরাহকারী')}</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label={tx('Filter by stock status', 'স্টক অবস্থা অনুযায়ী ফিল্টার')}
              value={stockStatus}
              onChange={(e) =>
                updateQueryParams({ stockStatus: e.target.value })
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All stock levels', 'সব স্টক অবস্থা')}</option>
              <option value="in">{tx('In stock', 'স্টকে আছে')}</option>
              <option value="low">{tx('Low stock', 'লো-স্টক')}</option>
              <option value="out">{tx('Out of stock', 'স্টক শেষ')}</option>
            </select>

            <select
              aria-label={tx('Sort products', 'পণ্য সাজান')}
              value={sort}
              onChange={(e) => updateQueryParams({ sort: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="-createdAt">{tx('Newest first', 'নতুন আগে')}</option>
              <option value="name">{tx('Name (A–Z)', 'নাম (A–Z)')}</option>
              <option value="-name">{tx('Name (Z–A)', 'নাম (Z–A)')}</option>
              <option value="sku">{tx('SKU (A–Z)', 'SKU (A–Z)')}</option>
              <option value="-quantity">{tx('Stock (High–Low)', 'স্টক (বেশি–কম)')}</option>
              <option value="quantity">{tx('Stock (Low–High)', 'স্টক (কম–বেশি)')}</option>
              <option value="-price">{tx('Price (High–Low)', 'দাম (বেশি–কম)')}</option>
              <option value="price">{tx('Price (Low–High)', 'দাম (কম–বেশি)')}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) =>
                updateQueryParams({ includeArchived: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>{tx('Show archived products', 'আর্কাইভ করা পণ্য দেখুন')}</span>
          </label>

          {hasFilters && (
            <button
              type="button"
              onClick={() => router.replace('/products', { scroll: false })}
              className="font-medium text-indigo-600 hover:text-indigo-800"
            >
              {tx('Reset all filters', 'সব ফিল্টার রিসেট করুন')}
            </button>
          )}
        </div>
      </section>

      {/* Product table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {productsQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3.5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 animate-pulse rounded-lg bg-slate-100" />
                  <div className="space-y-2">
                    <div className="h-4 w-44 animate-pulse rounded bg-slate-200" />
                    <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
                  </div>
                </div>
                <div className="h-5 w-20 animate-pulse rounded-full bg-slate-100" />
              </div>
            ))}
          </div>
        ) : productsQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              {tx('Could not load products', 'পণ্যসমূহ লোড করা যায়নি')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {productsQuery.error instanceof Error
                ? productsQuery.error.message
                : tx('An unexpected error occurred.', 'একটি অপ্রত্যাশিত ত্রুটি ঘটেছে।')}
            </p>
            <button
              type="button"
              onClick={() => productsQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('common.retry')}
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <Package className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {hasFilters
                ? tx('No products match these filters', 'এই ফিল্টারে কোনো পণ্য পাওয়া যায়নি')
                : tx('No products yet', 'এখনো কোনো পণ্য যোগ করা হয়নি')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters
                ? tx(
                    'Try adjusting or resetting your active filters.',
                    'ফিল্টার পরিবর্তন বা রিসেট করে আবার চেষ্টা করুন।',
                  )
                : canManage
                  ? tx(
                      'Add your first product to start tracking inventory.',
                      'ইনভেন্টরি ট্র্যাকিং শুরু করতে আপনার প্রথম পণ্য যোগ করুন।',
                    )
                  : tx(
                      'Products added by an Admin or Manager will appear here.',
                      'অ্যাডমিন বা ম্যানেজার পণ্য যোগ করলে তা এখানে দেখা যাবে।',
                    )}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{tx('Product', 'পণ্য')}</th>
                    <th className="px-5 py-3">{tx('Category', 'ক্যাটাগরি')}</th>
                    <th className="px-5 py-3 text-right">{tx('Stock', 'স্টক')}</th>
                    <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                    {canManage && (
                      <th className="px-5 py-3 text-right">{tx('Avg Cost', 'গড় খরচ')}</th>
                    )}
                    <th className="px-5 py-3 text-right">{tx('Selling Price', 'বিক্রয় মূল্য')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((product) => {
                    const statusKey = getStockBadgeState(
                      product.quantityOnHand,
                      product.minStockLevel,
                    );
                    const badge = STOCK_BADGE_STYLES[statusKey];
                    const imgSrc = resolveAssetUrl(product.imageUrl);

                    return (
                      <tr key={product.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/products/${product.id}`}
                            className="group flex items-center gap-3"
                          >
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={product.name}
                                className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                <Package className="h-4 w-4" aria-hidden="true" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900 group-hover:text-indigo-600">
                                {product.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {product.sku} · {product.unit}
                              </p>
                            </div>
                          </Link>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {product.categoryName}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {product.quantityOnHand}
                          </span>
                          <span className="block text-[11px] text-slate-400">
                            {tx('Min', 'ন্যূনতম')} {product.minStockLevel}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                            >
                              {getStockStatusLabel(locale, statusKey)}
                            </span>
                            {product.archivedAt && (
                              <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                                {tx('Archived', 'আর্কাইভকৃত')}
                              </span>
                            )}
                          </div>
                        </td>
                        {canManage && (
                          <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">
                            {formatBdt(product.averageCost)}
                          </td>
                        )}
                        <td className="px-5 py-3.5 text-right font-medium tabular-nums text-slate-900">
                          {formatBdt(product.sellingPrice)}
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
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} products`,
                  `মোট ${meta.total}টি পণ্যের মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)}টি দেখানো হচ্ছে`,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() =>
                    updateQueryParams({ page: Math.max(1, page - 1) }, false)
                  }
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
                  onClick={() =>
                    updateQueryParams(
                      { page: Math.min(totalPages, page + 1) },
                      false,
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {tx('Next', 'পরবর্তী')}
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {/* Create Product Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-product-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="create-product-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {tx('New Product', 'নতুন পণ্য')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tx(
                    'New products start at quantity 0. Enter opening stock via a stock-in movement.',
                    'নতুন পণ্যের প্রাথমিক পরিমাণ ০ থেকে শুরু হয়। স্টক-ইন লেনদেনের মাধ্যমে প্রারম্ভিক স্টক যোগ করুন।',
                  )}
                </p>
              </div>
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

            <form
              onSubmit={handleCreateProductSubmit}
              className="mt-4 space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prod-sku"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    SKU
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    required
                    value={createForm.sku}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, sku: e.target.value }))
                    }
                    placeholder="ELEC-001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prod-unit"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    {tx('Unit', 'একক')}
                  </label>
                  <input
                    id="prod-unit"
                    type="text"
                    required
                    value={createForm.unit}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, unit: e.target.value }))
                    }
                    placeholder="piece, box, pack"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="prod-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  {tx('Product name', 'পণ্যের নাম')}
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="USB-C Hub 7-in-1"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-category"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  {tx('Category', 'ক্যাটাগরি')}
                </label>
                <select
                  id="prod-category"
                  required
                  value={createForm.categoryId}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, categoryId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="" disabled>
                    {tx('Select a category', 'ক্যাটাগরি নির্বাচন করুন')}
                  </option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="prod-cost"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    {tx('Avg cost (BDT)', 'গড় খরচ (BDT)')}
                  </label>
                  <input
                    id="prod-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    value={createForm.averageCost}
                    onChange={(e) =>
                      setCreateForm((p) => ({
                        ...p,
                        averageCost: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prod-price"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    {tx('Selling price', 'বিক্রয় মূল্য')}
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={createForm.sellingPrice}
                    onChange={(e) =>
                      setCreateForm((p) => ({
                        ...p,
                        sellingPrice: e.target.value,
                      }))
                    }
                    placeholder="1850.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prod-min"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    {tx('Min stock', 'ন্যূনতম স্টক')}
                  </label>
                  <input
                    id="prod-min"
                    type="number"
                    min="0"
                    step="1"
                    value={createForm.minStockLevel}
                    onChange={(e) =>
                      setCreateForm((p) => ({
                        ...p,
                        minStockLevel: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {tx('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={createProductMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {createProductMutation.isPending
                    ? tx('Creating...', 'তৈরি হচ্ছে...')
                    : tx('Create product', 'পণ্য তৈরি করুন')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {categoriesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-categories-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2
                id="manage-categories-title"
                className="text-base font-semibold text-slate-900"
              >
                {tx('Manage Categories', 'ক্যাটাগরি পরিচালনা')}
              </h2>
              <button
                type="button"
                onClick={() => setCategoriesOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {categoryError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {categoryError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newCategoryName.trim().length < 2) return;
                createCategoryMutation.mutate(newCategoryName.trim());
              }}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={tx('New category name', 'নতুন ক্যাটাগরির নাম')}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  createCategoryMutation.isPending ||
                  newCategoryName.trim().length < 2
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                {tx('Add', 'যোগ করুন')}
              </button>
            </form>

            <ul className="mt-4 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {categories.length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-slate-500">
                  {tx('No categories yet.', 'এখনো কোনো ক্যাটাগরি নেই।')}
                </li>
              ) : (
                categories.map((cat) => {
                  const assignedCount = cat.productCount ?? 0;

                  return (
                    <li
                      key={cat.id}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      {editingCatId === cat.id ? (
                        <form
                          className="flex flex-1 items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingCatName.trim().length < 2) return;
                            updateCategoryMutation.mutate({
                              id: cat.id,
                              name: editingCatName.trim(),
                            });
                          }}
                        >
                          <input
                            type="text"
                            value={editingCatName}
                            onChange={(e) => setEditingCatName(e.target.value)}
                            className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            disabled={updateCategoryMutation.isPending}
                            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            {tx('Save', 'সংরক্ষণ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600"
                          >
                            {tx('Cancel', 'বাতিল')}
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-slate-800">
                              {cat.name}
                            </span>
                            {cat.productCount !== undefined && (
                              <span className="text-xs text-slate-500">
                                {assignedCount === 1
                                  ? tx('1 product', '১টি পণ্য')
                                  : tx(
                                      `${assignedCount} products`,
                                      `${assignedCount}টি পণ্য`,
                                    )}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryError(null);
                                setEditingCatId(cat.id);
                                setEditingCatName(cat.name);
                              }}
                              aria-label={`Rename ${cat.name}`}
                              className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (assignedCount > 0) {
                                  setCategoryError(
                                    assignedCount === 1
                                      ? tx(
                                          `Cannot delete "${cat.name}" because 1 product is assigned to it. Reassign that product to another category first.`,
                                          `"${cat.name}" মুছে ফেলা যাবে না কারণ এতে ১টি পণ্য যুক্ত আছে। আগে পণ্যটি অন্য ক্যাটাগরিতে সরান।`,
                                        )
                                      : tx(
                                          `Cannot delete "${cat.name}" because ${assignedCount} products are assigned to it. Reassign those products to another category first.`,
                                          `"${cat.name}" মুছে ফেলা যাবে না কারণ এতে ${assignedCount}টি পণ্য যুক্ত আছে। আগে পণ্যগুলো অন্য ক্যাটাগরিতে সরান।`,
                                        ),
                                  );
                                  return;
                                }
                                setCategoryError(null);
                                setDeletingCategory({
                                  id: cat.id,
                                  name: cat.name,
                                });
                              }}
                              aria-label={`Delete ${cat.name}`}
                              title={
                                assignedCount > 0
                                  ? tx(
                                      'Reassign products before deleting this category',
                                      'এই ক্যাটাগরি মোছার আগে পণ্যগুলো অন্য ক্যাটাগরিতে সরান',
                                    )
                                  : tx('Delete category', 'ক্যাটাগরি মুছুন')
                              }
                              className="rounded p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        title={tx(
          `Delete "${deletingCategory?.name ?? ''}"?`,
          `"${deletingCategory?.name ?? ''}" মুছে ফেলবেন?`,
        )}
        description={tx(
          'This permanently deletes the category. This action cannot be undone.',
          'এই ক্যাটাগরিটি স্থায়ীভাবে মুছে ফেলা হবে। এটি আর ফিরিয়ে আনা যাবে না।',
        )}
        confirmLabel={tx('Delete category', 'ক্যাটাগরি মুছুন')}
        variant="danger"
        isPending={deleteCategoryMutation.isPending}
        onConfirm={() => {
          if (deletingCategory) {
            deleteCategoryMutation.mutate(deletingCategory.id);
          }
        }}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading catalog...
          </div>
        }
      >
        <ProductsCatalogContent />
      </Suspense>
    </AppShell>
  );
}
