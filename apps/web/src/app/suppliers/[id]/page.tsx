'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Link2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import {
  productsApi,
  suppliersApi,
  type UpdateSupplierPayload,
} from '@/lib/catalog-api';
import { formatBdt, formatShortDate } from '@/lib/format';
import { getPurchaseOrderStatusLabel } from '@/lib/i18n';

function SupplierDetailContent() {
  const { id } = useParams<{ id: string }>();
  const { locale, tx } = usePreferences();
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
  });
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  // Link product modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkProductId, setLinkProductId] = useState('');
  const [linkCost, setLinkCost] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const supplierQuery = useQuery({
    queryKey: ['suppliers', id],
    queryFn: () => suppliersApi.get(id),
    enabled: Boolean(id),
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'link-options'],
    queryFn: () => productsApi.list({ page: 1, limit: 100, sort: 'name' }),
  });

  useEffect(() => {
    const sup = supplierQuery.data;
    if (!sup) return;
    setForm({
      name: sup.name,
      contactPerson: sup.contactPerson ?? '',
      phone: sup.phone ?? '',
      email: sup.email ?? '',
      address: sup.address ?? '',
    });
  }, [supplierQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateSupplierPayload) =>
      suppliersApi.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setFeedback({ type: 'success', message: 'Supplier profile updated.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to update supplier.',
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => suppliersApi.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setArchiveConfirmOpen(false);
      setFeedback({ type: 'success', message: 'Supplier archived.' });
    },
    onError: (err) => {
      setArchiveConfirmOpen(false);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to archive supplier.',
      });
    },
  });

  const linkProductMutation = useMutation({
    mutationFn: ({
      productId,
      lastUnitCost,
    }: {
      productId: string;
      lastUnitCost: number | null;
    }) => suppliersApi.linkProduct(id, productId, lastUnitCost),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers', id] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setLinkOpen(false);
      setLinkProductId('');
      setLinkCost('');
      setLinkError(null);
      setFeedback({
        type: 'success',
        message: 'Product linked to supplier.',
      });
    },
    onError: (err) => {
      setLinkError(
        err instanceof ApiError ? err.message : 'Failed to link product.',
      );
    },
  });

  const unlinkProductMutation = useMutation({
    mutationFn: (productId: string) => suppliersApi.unlinkProduct(id, productId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers', id] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setFeedback({
        type: 'success',
        message: 'Product unlinked from supplier.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to unlink product.',
      });
    },
  });

  function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateMutation.mutate({
      name: form.name.trim(),
      contactPerson: form.contactPerson.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      address: form.address.trim() || null,
    });
  }

  if (supplierQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
        <div className="h-44 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
        <div className="h-56 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
      </div>
    );
  }

  if (supplierQuery.isError || !supplierQuery.data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <AlertCircle
          className="mx-auto h-8 w-8 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-900">
          Could not load supplier
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/suppliers"
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to suppliers
          </Link>
          <button
            type="button"
            onClick={() => supplierQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const supplier = supplierQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/suppliers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('Back to suppliers', 'সরবরাহকারী তালিকায় ফিরুন')}
        </Link>

        {!supplier.archivedAt && (
          <button
            type="button"
            onClick={() => setArchiveConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <Archive className="h-4 w-4" aria-hidden="true" />
            {tx('Archive supplier', 'সরবরাহকারী আর্কাইভ করুন')}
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

      {/* Profile form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-slate-900">
            {supplier.name}
          </h1>
          {supplier.archivedAt && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              Archived
            </span>
          )}
        </div>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sup-edit-name"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Supplier name
              </label>
              <input
                id="sup-edit-name"
                type="text"
                required
                value={form.name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, name: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sup-edit-contact"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Contact person
              </label>
              <input
                id="sup-edit-contact"
                type="text"
                value={form.contactPerson}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contactPerson: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sup-edit-phone"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Phone
              </label>
              <input
                id="sup-edit-phone"
                type="text"
                value={form.phone}
                onChange={(e) =>
                  setForm((p) => ({ ...p, phone: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sup-edit-email"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="sup-edit-email"
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((p) => ({ ...p, email: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sup-edit-address"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Address
            </label>
            <textarea
              id="sup-edit-address"
              rows={2}
              value={form.address}
              onChange={(e) =>
                setForm((p) => ({ ...p, address: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {updateMutation.isPending
                ? tx('Saving...', 'সংরক্ষণ হচ্ছে...')
                : tx('Save profile', 'প্রোফাইল সংরক্ষণ করুন')}
            </button>
          </div>
        </form>
      </section>

      {/* Supplied Products */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx(
              `Products Supplied (${supplier.products.length})`,
              `সরবরাহকৃত পণ্য (${supplier.products.length})`,
            )}
          </h2>
          {!supplier.archivedAt && (
            <button
              type="button"
              onClick={() => {
                setLinkError(null);
                setLinkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              {tx('Link product', 'পণ্য যুক্ত করুন')}
            </button>
          )}
        </div>

        {supplier.products.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            {tx(
              'No products linked to this supplier yet.',
              'এই সরবরাহকারীর সাথে এখনো কোনো পণ্য যুক্ত নেই।',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">{tx('Product', 'পণ্য')}</th>
                  <th className="px-6 py-3 text-right">{tx('Stock', 'স্টক')}</th>
                  <th className="px-6 py-3 text-right">{tx('Last Unit Cost', 'সর্বশেষ ক্রয়মূল্য')}</th>
                  <th className="px-6 py-3 text-right">{tx('Selling Price', 'বিক্রয় মূল্য')}</th>
                  <th className="px-6 py-3 text-right">{tx('Action', 'কার্যক্রম')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supplier.products.map((item) => (
                  <tr key={item.productId} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3">
                      <Link
                        href={`/products/${item.productId}`}
                        className="font-medium text-slate-900 hover:text-indigo-600"
                      >
                        {item.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {item.sku} · {item.unit}
                      </p>
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-slate-700">
                      {item.quantityOnHand}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-slate-700">
                      {formatBdt(item.lastUnitCost)}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-slate-900">
                      {formatBdt(item.sellingPrice)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          unlinkProductMutation.mutate(item.productId)
                        }
                        disabled={unlinkProductMutation.isPending}
                        aria-label={`Unlink ${item.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Unlink
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Past Purchase Orders */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx(
              `Purchase Orders (${supplier.purchaseOrders.length})`,
              `ক্রয় আদেশ (${supplier.purchaseOrders.length})`,
            )}
          </h2>
          {!supplier.archivedAt && (
            <Link
              href={`/purchases?new=1&supplierId=${supplier.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {tx('New purchase order', 'নতুন ক্রয় আদেশ')}
            </Link>
          )}
        </div>

        {supplier.purchaseOrders.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            {tx(
              'No purchase orders for this supplier yet.',
              'এই সরবরাহকারীর জন্য এখনো কোনো ক্রয় আদেশ নেই।',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">{tx('Order Number', 'অর্ডার নম্বর')}</th>
                  <th className="px-6 py-3">{tx('Status', 'অবস্থা')}</th>
                  <th className="px-6 py-3">{tx('Ordered Date', 'অর্ডারের তারিখ')}</th>
                  <th className="px-6 py-3">{tx('Created', 'তৈরির তারিখ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supplier.purchaseOrders.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900">
                      <Link
                        href={`/purchases/${po.id}`}
                        className="hover:text-indigo-600"
                      >
                        {po.number}
                      </Link>
                    </td>
                    <td className="px-6 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {getPurchaseOrderStatusLabel(locale, po.status)}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-500">
                      {formatShortDate(po.orderedAt)}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-500">
                      {formatShortDate(po.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Link Product Modal */}
      {linkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-product-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2
                id="link-product-title"
                className="text-base font-semibold text-slate-900"
              >
                Link Product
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
                if (!linkProductId) {
                  setLinkError('Select a product.');
                  return;
                }
                const cost =
                  linkCost.trim() === '' ? null : Number.parseFloat(linkCost);
                if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
                  setLinkError('Unit cost must be 0 or greater.');
                  return;
                }
                linkProductMutation.mutate({
                  productId: linkProductId,
                  lastUnitCost: cost,
                });
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="link-product-select"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Product
                </label>
                <select
                  id="link-product-select"
                  required
                  value={linkProductId}
                  onChange={(e) => setLinkProductId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Select product...</option>
                  {(productsQuery.data?.data ?? []).map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.sku} — {prod.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="link-product-cost"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Last unit cost (BDT, optional)
                </label>
                <input
                  id="link-product-cost"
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
                  disabled={linkProductMutation.isPending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {linkProductMutation.isPending ? 'Linking...' : 'Link product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive ${supplier.name}?`}
        description="Archiving hides this supplier from active lists while keeping past purchase orders intact."
        confirmLabel="Archive supplier"
        variant="danger"
        isPending={archiveMutation.isPending}
        onConfirm={() => archiveMutation.mutate()}
        onCancel={() => setArchiveConfirmOpen(false)}
      />
    </div>
  );
}

export default function SupplierDetailPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager']}>
      <SupplierDetailContent />
    </AppShell>
  );
}
