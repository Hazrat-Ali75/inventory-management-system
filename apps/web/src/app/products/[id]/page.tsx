'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Link2,
  Package,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import {
  categoriesApi,
  productsApi,
  suppliersApi,
  type UpdateProductPayload,
} from '@/lib/catalog-api';
import {
  formatBdt,
  formatShortDate,
  getStockBadgeState,
  resolveAssetUrl,
} from '@/lib/format';
import { getMovementTypeLabel, getStockStatusLabel } from '@/lib/i18n';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function ProductDetailContent() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { locale, tx } = usePreferences();
  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [editForm, setEditForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    unit: '',
    averageCost: '',
    sellingPrice: '',
    minStockLevel: '0',
  });
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  // Link supplier modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkSupplierId, setLinkSupplierId] = useState('');
  const [linkCost, setLinkCost] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const productQuery = useQuery({
    queryKey: ['products', id],
    queryFn: () => productsApi.get(id),
    enabled: Boolean(id),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
    enabled: canManage,
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'link-options'],
    queryFn: () => suppliersApi.list({ page: 1, limit: 100 }),
    enabled: canManage,
  });

  useEffect(() => {
    const prod = productQuery.data;
    if (!prod) return;
    setEditForm({
      sku: prod.sku,
      name: prod.name,
      categoryId: prod.categoryId,
      unit: prod.unit,
      averageCost: prod.averageCost ?? '0',
      sellingPrice: prod.sellingPrice,
      minStockLevel: String(prod.minStockLevel),
    });
  }, [productQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateProductPayload) =>
      productsApi.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setFeedback({ type: 'success', message: 'Product details updated.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to update product.',
      });
    },
  });

  const uploadImageMutation = useMutation({
    mutationFn: (file: File) => productsApi.uploadImage(id, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setFeedback({ type: 'success', message: 'Product photo updated.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to upload photo.',
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => productsApi.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setArchiveConfirmOpen(false);
      setFeedback({
        type: 'success',
        message: 'Product archived. Historical movements are preserved.',
      });
    },
    onError: (err) => {
      setArchiveConfirmOpen(false);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Could not archive product.',
      });
    },
  });

  const linkSupplierMutation = useMutation({
    mutationFn: ({
      supplierId,
      lastUnitCost,
    }: {
      supplierId: string;
      lastUnitCost: number | null;
    }) => suppliersApi.linkProduct(supplierId, id, lastUnitCost),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', id] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setLinkOpen(false);
      setLinkSupplierId('');
      setLinkCost('');
      setLinkError(null);
      setFeedback({ type: 'success', message: 'Supplier linked to product.' });
    },
    onError: (err) => {
      setLinkError(
        err instanceof ApiError ? err.message : 'Failed to link supplier.',
      );
    },
  });

  function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({
        type: 'error',
        message: 'Only PNG, JPEG, WebP, or GIF images are allowed.',
      });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFeedback({
        type: 'error',
        message: 'Image file must be 2 MB or smaller.',
      });
      return;
    }
    uploadImageMutation.mutate(file);
  }

  function handleSaveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sellingPrice = Number.parseFloat(editForm.sellingPrice);
    const averageCost = Number.parseFloat(editForm.averageCost);
    const minStockLevel = Number.parseInt(editForm.minStockLevel, 10);

    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      setFeedback({
        type: 'error',
        message: 'Selling price must be 0 or greater.',
      });
      return;
    }

    updateMutation.mutate({
      sku: editForm.sku.trim(),
      name: editForm.name.trim(),
      categoryId: editForm.categoryId,
      unit: editForm.unit.trim(),
      ...(Number.isFinite(averageCost) ? { averageCost } : {}),
      sellingPrice,
      minStockLevel: Number.isInteger(minStockLevel) ? minStockLevel : 0,
    });
  }

  if (productQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
        <div className="h-36 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
        <div className="h-64 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
      </div>
    );
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <AlertCircle
          className="mx-auto h-8 w-8 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-900">
          Could not load product
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {productQuery.error instanceof Error
            ? productQuery.error.message
            : 'Product not found.'}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/products"
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to products
          </Link>
          <button
            type="button"
            onClick={() => productQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const product = productQuery.data;
  const imgSrc = resolveAssetUrl(product.imageUrl);
  const stockState = getStockBadgeState(
    product.quantityOnHand,
    product.minStockLevel,
  );
  const stockValue =
    canManage && product.averageCost !== undefined
      ? product.quantityOnHand * Number.parseFloat(product.averageCost)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('Back to products', 'পণ্য তালিকায় ফিরুন')}
        </Link>

        {canManage && !product.archivedAt && (
          <button
            type="button"
            onClick={() => setArchiveConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50"
          >
            <Archive className="h-4 w-4" aria-hidden="true" />
            {tx('Archive product', 'পণ্য আর্কাইভ করুন')}
          </button>
        )}
      </div>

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

      {/* Header card with photo */}
      <section className="flex flex-col gap-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={product.name}
              className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 object-cover"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Package className="h-8 w-8" aria-hidden="true" />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-900">
                {product.name}
              </h1>
              {product.archivedAt && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {tx('Archived', 'আর্কাইভকৃত')}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  stockState === 'out'
                    ? 'bg-red-50 text-red-700'
                    : stockState === 'low'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {getStockStatusLabel(locale, stockState)}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              SKU: <span className="font-mono text-slate-700">{product.sku}</span>{' '}
              · {product.categoryName} · {tx('Unit', 'একক')}: {product.unit}
            </p>
          </div>
        </div>

        {canManage && (
          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>
              {uploadImageMutation.isPending
                ? tx('Uploading...', 'আপলোড হচ্ছে...')
                : tx('Upload photo', 'ছবি আপলোড')}
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleImageSelect}
              disabled={uploadImageMutation.isPending}
              className="sr-only"
            />
          </label>
        )}
      </section>

      {/* Metrics */}
      <div
        className={`grid gap-4 sm:grid-cols-2 ${canManage ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}
      >
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {tx('Stock on Hand', 'হাতে থাকা স্টক')}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {product.quantityOnHand}{' '}
            <span className="text-sm font-normal text-slate-500">
              {product.unit}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tx('Min level', 'ন্যূনতম স্তর')}: {product.minStockLevel}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {tx('Selling Price', 'বিক্রয় মূল্য')}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {formatBdt(product.sellingPrice)}
          </p>
        </div>

        {canManage && (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {tx('Weighted Avg Cost', 'ভারিত গড় খরচ')}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {formatBdt(product.averageCost)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {tx('Stock Value', 'স্টক মূল্য')}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {formatBdt(stockValue)}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Edit product form (Admin & Manager only) */}
      {canManage && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            {tx('Edit Product Fields', 'পণ্যের তথ্য সম্পাদনা')}
          </h2>
          <form onSubmit={handleSaveDetails} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label
                  htmlFor="edit-sku"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  SKU
                </label>
                <input
                  id="edit-sku"
                  type="text"
                  required
                  value={editForm.sku}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, sku: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-category"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Category
                </label>
                <select
                  id="edit-category"
                  value={editForm.categoryId}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, categoryId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  {(categoriesQuery.data?.data ?? []).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-unit"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Unit
                </label>
                <input
                  id="edit-unit"
                  type="text"
                  required
                  value={editForm.unit}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, unit: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-min"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Min stock level
                </label>
                <input
                  id="edit-min"
                  type="number"
                  min="0"
                  step="1"
                  value={editForm.minStockLevel}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      minStockLevel: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-price"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Selling price (BDT)
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editForm.sellingPrice}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      sellingPrice: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-cost"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Average cost (BDT)
                </label>
                <input
                  id="edit-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.averageCost}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      averageCost: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {updateMutation.isPending
                  ? tx('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : tx('Save changes', 'পরিবর্তন সংরক্ষণ করুন')}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Linked Suppliers */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx('Suppliers', 'সরবরাহকারী')}
          </h2>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setLinkError(null);
                setLinkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              {tx('Link supplier', 'সরবরাহকারী যুক্ত করুন')}
            </button>
          )}
        </div>

        {product.suppliers.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            {tx(
              'No suppliers linked to this product yet.',
              'এই পণ্যের সাথে এখনো কোনো সরবরাহকারী যুক্ত নেই।',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">{tx('Supplier', 'সরবরাহকারী')}</th>
                  <th className="px-6 py-3">{tx('Contact', 'যোগাযোগ')}</th>
                  {canManage && (
                    <th className="px-6 py-3 text-right">
                      {tx('Last Unit Cost', 'সর্বশেষ ক্রয়মূল্য')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {product.suppliers.map((sup) => (
                  <tr key={sup.supplierId} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {canManage ? (
                        <Link
                          href={`/suppliers/${sup.supplierId}`}
                          className="hover:text-indigo-600"
                        >
                          {sup.supplierName}
                        </Link>
                      ) : (
                        sup.supplierName
                      )}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-500">
                      {[sup.contactPerson, sup.phone, sup.email]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    {canManage && (
                      <td className="px-6 py-3 text-right tabular-nums text-slate-700">
                        {formatBdt(sup.lastUnitCost)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Movement History */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx('Stock Movement History', 'স্টক লেনদেনের ইতিহাস')}
          </h2>
          {!product.archivedAt && (
            <Link
              href={`/stock?productId=${product.id}`}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {tx('Record movement', 'লেনদেন রেকর্ড করুন')}
            </Link>
          )}
        </div>

        {product.recentMovements.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            {tx(
              'No stock movements recorded yet. Use "Record movement" to enter opening balance or stock changes.',
              'এখনো কোনো স্টক লেনদেন রেকর্ড হয়নি। প্রারম্ভিক স্টক বা পরিবর্তন যোগ করতে "লেনদেন রেকর্ড করুন" ব্যবহার করুন।',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">{tx('Date', 'তারিখ')}</th>
                  <th className="px-6 py-3">{tx('Type', 'ধরন')}</th>
                  <th className="px-6 py-3 text-right">{tx('Change', 'পরিবর্তন')}</th>
                  <th className="px-6 py-3 text-right">{tx('Balance After', 'পরবর্তী ব্যালেন্স')}</th>
                  <th className="px-6 py-3">{tx('Reason', 'কারণ')}</th>
                  <th className="px-6 py-3">{tx('Recorded By', 'রেকর্ডকারী')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {product.recentMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-6 py-3 text-xs text-slate-500">
                      {formatShortDate(m.createdAt)}
                    </td>
                    <td className="px-6 py-3 text-xs font-medium text-slate-700">
                      {getMovementTypeLabel(locale, m.type)}
                    </td>
                    <td
                      className={`px-6 py-3 text-right font-semibold tabular-nums ${
                        m.quantity > 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-slate-700">
                      {m.quantityAfter}
                    </td>
                    <td className="px-6 py-3 text-slate-600">{m.reason}</td>
                    <td className="px-6 py-3 text-xs text-slate-500">
                      {m.userName ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Link Supplier Modal */}
      {linkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-supplier-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2
                id="link-supplier-title"
                className="text-base font-semibold text-slate-900"
              >
                Link Supplier
              </h2>
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {linkError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {linkError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!linkSupplierId) {
                  setLinkError('Select a supplier.');
                  return;
                }
                const cost =
                  linkCost.trim() === '' ? null : Number.parseFloat(linkCost);
                if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
                  setLinkError('Unit cost must be 0 or greater.');
                  return;
                }
                linkSupplierMutation.mutate({
                  supplierId: linkSupplierId,
                  lastUnitCost: cost,
                });
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="link-supplier-select"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Supplier
                </label>
                <select
                  id="link-supplier-select"
                  required
                  value={linkSupplierId}
                  onChange={(e) => setLinkSupplierId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Select supplier...</option>
                  {(suppliersQuery.data?.data ?? []).map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="link-supplier-cost"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Last unit cost (BDT, optional)
                </label>
                <input
                  id="link-supplier-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={linkCost}
                  onChange={(e) => setLinkCost(e.target.value)}
                  placeholder="1200.00"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={linkSupplierMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {linkSupplierMutation.isPending ? 'Saving...' : 'Link supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive ${product.name}?`}
        description="Archived products cannot be added to new purchase or sales orders, but all stock movement and order history stays intact. Products on an open purchase order cannot be archived."
        confirmLabel="Archive product"
        variant="danger"
        isPending={archiveMutation.isPending}
        onConfirm={() => archiveMutation.mutate()}
        onCancel={() => setArchiveConfirmOpen(false)}
      />
    </div>
  );
}

export default function ProductDetailPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <ProductDetailContent />
    </AppShell>
  );
}
