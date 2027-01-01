'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Edit3,
  Lock,
  PackageCheck,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { PurchaseOrderFormModal } from '@/components/purchase-order-form';
import { ApiError } from '@/lib/api-client';
import { formatBdt, formatShortDate } from '@/lib/format';
import { getPurchaseOrderStatusLabel } from '@/lib/i18n';
import {
  createReceiptIdempotencyKey,
  PURCHASE_ORDER_STATUS_META,
  purchasesApi,
  type PurchaseOrderItemPayload,
} from '@/lib/purchases-api';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PurchaseOrderDetailContent() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { locale, tx } = usePreferences();
  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<
    'order' | 'cancel' | 'close' | 'receive' | null
  >(null);

  // Receiving form state: map of productId -> quantity string
  const [receiveQtyByProduct, setReceiveQtyByProduct] = useState<
    Record<string, string>
  >({});
  const [receiveError, setReceiveError] = useState<string | null>(null);
  // Stable idempotency key per receipt attempt so retries / double-clicks never double-add stock
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createReceiptIdempotencyKey(),
  );

  const orderQuery = useQuery({
    queryKey: ['purchase-orders', id],
    queryFn: () => purchasesApi.get(id),
    enabled: Boolean(id),
  });

  const order = orderQuery.data;

  // Initialize receive inputs when order loads or changes
  useEffect(() => {
    if (!order) return;
    const initial: Record<string, string> = {};
    for (const item of order.items) {
      if (item.remainingQuantity > 0) {
        initial[item.productId] = String(item.remainingQuantity);
      }
    }
    setReceiveQtyByProduct(initial);
  }, [order]);

  function invalidateAfterChange() {
    queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
    queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
  }

  const updateMutation = useMutation({
    mutationFn: (payload: {
      supplierId: string;
      items: PurchaseOrderItemPayload[];
    }) => purchasesApi.update(id, payload),
    onSuccess: () => {
      invalidateAfterChange();
      setEditModalOpen(false);
      setEditError(null);
      setFeedback({ type: 'success', message: 'Draft purchase order updated.' });
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiError
          ? err.message
          : 'Failed to update purchase order.',
      );
    },
  });

  const sendMutation = useMutation({
    mutationFn: () => purchasesApi.order(id),
    onSuccess: (updated) => {
      invalidateAfterChange();
      setPendingAction(null);
      setFeedback({
        type: 'success',
        message: `Purchase order ${updated.number} has been sent and is ready for receiving.`,
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Failed to send purchase order.',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => purchasesApi.cancel(id),
    onSuccess: (updated) => {
      invalidateAfterChange();
      setPendingAction(null);
      setFeedback({
        type: 'success',
        message: `Purchase order ${updated.number} has been cancelled.`,
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Failed to cancel purchase order.',
      });
    },
  });

  const closeMutation = useMutation({
    mutationFn: () => purchasesApi.close(id),
    onSuccess: (updated) => {
      invalidateAfterChange();
      setPendingAction(null);
      setFeedback({
        type: 'success',
        message: `Purchase order ${updated.number} has been closed.`,
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Failed to close purchase order.',
      });
    },
  });

  const receiveMutation = useMutation({
    mutationFn: (payload: {
      idempotencyKey: string;
      items: Array<{ productId: string; quantity: number }>;
    }) => purchasesApi.receive(id, payload),
    onSuccess: (res) => {
      invalidateAfterChange();
      setPendingAction(null);
      setReceiveError(null);
      // Rotate idempotency key ONLY after a confirmed success so a fresh batch gets a new key
      setIdempotencyKey(createReceiptIdempotencyKey());
      setFeedback({
        type: 'success',
        message: res.idempotentReplay
          ? 'This receipt was already processed earlier (duplicate prevented).'
          : `Goods received for ${res.order.number}. Order status is now ${PURCHASE_ORDER_STATUS_META[res.order.status].label}.`,
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setReceiveError(
        err instanceof ApiError
          ? err.message
          : 'Failed to record goods receipt.',
      );
    },
  });

  const openItems = useMemo(
    () => (order?.items ?? []).filter((item) => item.remainingQuantity > 0),
    [order],
  );

  const parsedReceiveItems = useMemo(() => {
    const items: Array<{ productId: string; quantity: number }> = [];
    for (const item of openItems) {
      const raw = (receiveQtyByProduct[item.productId] ?? '').trim();
      if (raw === '' || raw === '0') continue;
      const qty = Number.parseInt(raw, 10);
      if (Number.isInteger(qty) && qty > 0) {
        items.push({ productId: item.productId, quantity: qty });
      }
    }
    return items;
  }, [openItems, receiveQtyByProduct]);

  const totalUnitsToReceive = parsedReceiveItems.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );

  function handleReceiveQtyChange(productId: string, value: string) {
    setReceiveError(null);
    setReceiveQtyByProduct((prev) => ({ ...prev, [productId]: value }));
    // Rotating key on user edit ensures a modified payload doesn't collide with an abandoned key
    setIdempotencyKey(createReceiptIdempotencyKey());
  }

  function handleFillAllRemaining() {
    setReceiveError(null);
    const filled: Record<string, string> = {};
    for (const item of openItems) {
      filled[item.productId] = String(item.remainingQuantity);
    }
    setReceiveQtyByProduct(filled);
    setIdempotencyKey(createReceiptIdempotencyKey());
  }

  function handleReceiveFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReceiveError(null);

    if (openItems.length === 0) {
      setReceiveError('All items on this purchase order have already been received.');
      return;
    }

    for (const item of openItems) {
      const raw = (receiveQtyByProduct[item.productId] ?? '').trim();
      if (raw === '' || raw === '0') continue;
      const qty = Number.parseInt(raw, 10);
      if (!Number.isInteger(qty) || qty < 0) {
        setReceiveError(`Enter a valid whole number for ${item.productName}.`);
        return;
      }
      if (qty > item.remainingQuantity) {
        setReceiveError(
          `${item.productName}: cannot receive ${qty}; only ${item.remainingQuantity} remaining.`,
        );
        return;
      }
    }

    if (parsedReceiveItems.length === 0) {
      setReceiveError('Enter a quantity greater than 0 for at least one line item.');
      return;
    }

    setPendingAction('receive');
  }

  if (orderQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-36 animate-pulse rounded bg-slate-200" />
        <div className="h-40 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
        <div className="h-60 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
      </div>
    );
  }

  if (orderQuery.isError || !order) {
    const errMsg =
      orderQuery.error instanceof ApiError
        ? orderQuery.error.message
        : 'Could not load purchase order.';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <AlertCircle
          className="mx-auto h-8 w-8 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-900">{errMsg}</p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/purchases"
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to purchases
          </Link>
          <button
            type="button"
            onClick={() => orderQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const statusMeta = PURCHASE_ORDER_STATUS_META[order.status];
  const canEdit = canManage && order.status === 'draft';
  const canSend = canManage && order.status === 'draft';
  const canCancel =
    canManage && (order.status === 'draft' || order.status === 'ordered');
  const canClose = canManage && order.status === 'partly_received';
  const canReceive =
    order.status === 'ordered' || order.status === 'partly_received';

  const totalOrdered = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const totalReceived = order.items.reduce(
    (sum, i) => sum + i.receivedQuantity,
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/purchases"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('Back to purchases', 'ক্রয় আদেশে ফিরুন')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setEditError(null);
                setEditModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              {tx('Edit draft', 'খসড়া সম্পাদনা')}
            </button>
          )}
          {canSend && (
            <button
              type="button"
              onClick={() => setPendingAction('order')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {tx('Send order', 'অর্ডার পাঠান')}
            </button>
          )}
          {canClose && (
            <button
              type="button"
              onClick={() => setPendingAction('close')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {tx('Close order', 'অর্ডার বন্ধ করুন')}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => setPendingAction('cancel')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <Ban className="h-4 w-4" aria-hidden="true" />
              {tx('Cancel order', 'অর্ডার বাতিল')}
            </button>
          )}
        </div>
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

      {/* Header Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold text-slate-900">
                {order.number}
              </h1>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
              >
                {getPurchaseOrderStatusLabel(locale, order.status)}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-slate-600">
              {tx('Supplier', 'সরবরাহকারী')}:{' '}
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
              {order.supplierPhone ? ` · ${order.supplierPhone}` : ''}
            </p>
          </div>

          {canManage && order.totalCost !== undefined && (
            <div className="rounded-lg bg-slate-50 px-4 py-2.5 text-right">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {tx('Total Order Cost', 'মোট অর্ডার খরচ')}
              </p>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
                {formatBdt(order.totalCost)}
              </p>
            </div>
          )}
        </div>

        <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {tx('Created By', 'তৈরিকারী')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {order.createdByName ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {tx('Created Date', 'তৈরির তারিখ')}
            </dt>
            <dd className="mt-0.5 text-slate-700">
              {formatShortDate(order.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {tx('Ordered Date', 'অর্ডারের তারিখ')}
            </dt>
            <dd className="mt-0.5 text-slate-700">
              {formatShortDate(order.orderedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {tx('Receipt Progress', 'গ্রহণের অগ্রগতি')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
              {tx(
                `${totalReceived} / ${totalOrdered} units`,
                `${totalReceived} / ${totalOrdered} ইউনিট`,
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Order Line Items */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx(
              `Order Line Items (${order.items.length})`,
              `অর্ডার আইটেমসমূহ (${order.items.length})`,
            )}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-6 py-3">{tx('Product', 'পণ্য')}</th>
                <th className="px-6 py-3 text-right">{tx('Ordered', 'অর্ডারকৃত')}</th>
                <th className="px-6 py-3 text-right">{tx('Received', 'গৃহীত')}</th>
                <th className="px-6 py-3 text-right">{tx('Remaining', 'অবশিষ্ট')}</th>
                {canManage && (
                  <>
                    <th className="px-6 py-3 text-right">{tx('Unit Cost', 'একক খরচ')}</th>
                    <th className="px-6 py-3 text-right">{tx('Line Total', 'মোট')}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5">
                    <Link
                      href={`/products/${item.productId}`}
                      className="font-medium text-slate-900 hover:text-indigo-600"
                    >
                      {item.productName}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {item.productSku} · {item.productUnit}
                    </p>
                  </td>
                  <td className="px-6 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-6 py-3.5 text-right text-emerald-700 tabular-nums">
                    {item.receivedQuantity}
                  </td>
                  <td className="px-6 py-3.5 text-right tabular-nums">
                    <span
                      className={
                        item.remainingQuantity > 0
                          ? 'font-semibold text-amber-700'
                          : 'text-slate-400'
                      }
                    >
                      {item.remainingQuantity}
                    </span>
                  </td>
                  {canManage && (
                    <>
                      <td className="px-6 py-3.5 text-right text-slate-700 tabular-nums">
                        {formatBdt(item.unitCost)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                        {formatBdt(item.lineTotal)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Goods Receiving Panel */}
      {canReceive && openItems.length > 0 && (
        <section className="rounded-xl border border-emerald-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <PackageCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {tx('Receive Purchased Goods', 'ক্রয়কৃত পণ্য গ্রহণ করুন')}
                </h2>
                <p className="text-xs text-slate-500">
                  {tx(
                    'Enter quantities received in this delivery. Protected with an idempotency key so retries never double-count stock.',
                    'এই ডেলিভারিতে গৃহীত পরিমাণ লিখুন। আইডেমপোটেন্সি কী দ্বারা সুরক্ষিত যাতে দুবার স্টক যোগ না হয়।',
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleFillAllRemaining}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {tx('Fill all remaining', 'সব অবশিষ্ট পূরণ করুন')}
            </button>
          </div>

          {receiveError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {receiveError}
            </div>
          )}

          <form onSubmit={handleReceiveFormSubmit} className="mt-4 space-y-4">
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {openItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {item.productName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.productSku} · Ordered {item.quantity}, received{' '}
                      {item.receivedQuantity},{' '}
                      <strong className="text-slate-700">
                        {item.remainingQuantity} {item.productUnit} remaining
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`receive-qty-${item.productId}`}
                      className="text-xs font-medium text-slate-600"
                    >
                      Receive now:
                    </label>
                    <input
                      id={`receive-qty-${item.productId}`}
                      type="number"
                      min="0"
                      max={item.remainingQuantity}
                      step="1"
                      value={receiveQtyByProduct[item.productId] ?? ''}
                      onChange={(e) =>
                        handleReceiveQtyChange(item.productId, e.target.value)
                      }
                      className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-right text-sm font-medium text-slate-900 tabular-nums focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="font-mono text-[11px] text-slate-400">
                Receipt key: {idempotencyKey}
              </p>
              <button
                type="submit"
                disabled={
                  receiveMutation.isPending || parsedReceiveItems.length === 0
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
                {receiveMutation.isPending
                  ? tx('Receiving...', 'গ্রহণ হচ্ছে...')
                  : tx(
                      `Receive ${totalUnitsToReceive} ${totalUnitsToReceive === 1 ? 'unit' : 'units'}`,
                      `${totalUnitsToReceive} ইউনিট গ্রহণ করুন`,
                    )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Goods Receipts History */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {tx(
              `Goods Receipts (${order.receipts.length})`,
              `পণ্য গ্রহণের রসিদ (${order.receipts.length})`,
            )}
          </h2>
        </div>

        {order.receipts.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            {tx(
              'No goods have been received for this purchase order yet.',
              'এই ক্রয় আদেশের জন্য এখনো কোনো পণ্য গ্রহণ করা হয়নি।',
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">{tx('Received At', 'গ্রহণের সময়')}</th>
                  <th className="px-6 py-3">{tx('Received By', 'গ্রহণকারী')}</th>
                  <th className="px-6 py-3">{tx('Idempotency Key', 'রসিদ কী')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.receipts.map((rcpt) => (
                  <tr key={rcpt.id}>
                    <td className="px-6 py-3 text-xs whitespace-nowrap text-slate-600">
                      {formatDateTime(rcpt.createdAt)}
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {rcpt.receivedByName ?? '—'}
                    </td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-500">
                      {rcpt.idempotencyKey}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Draft Modal */}
      {canEdit && (
        <PurchaseOrderFormModal
          open={editModalOpen}
          mode="edit"
          initialSupplierId={order.supplierId}
          initialItems={order.items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            unitCost: i.unitCost ?? '0.0000',
          }))}
          isPending={updateMutation.isPending}
          errorMessage={editError}
          onSubmit={(payload) => updateMutation.mutate(payload)}
          onClose={() => setEditModalOpen(false)}
        />
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={pendingAction === 'order'}
        title={`Send ${order.number} to supplier?`}
        description="Once sent, line items and costs are locked and staff can begin receiving goods against this purchase order."
        confirmLabel="Send order"
        variant="primary"
        isPending={sendMutation.isPending}
        onConfirm={() => sendMutation.mutate()}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction === 'cancel'}
        title={`Cancel ${order.number}?`}
        description="This purchase order will be marked cancelled and can no longer be sent or received."
        confirmLabel="Cancel order"
        variant="danger"
        isPending={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction === 'close'}
        title={`Close ${order.number}?`}
        description="Closing stops waiting for any remaining undelivered items. Already received stock remains in inventory."
        confirmLabel="Close order"
        variant="primary"
        isPending={closeMutation.isPending}
        onConfirm={() => closeMutation.mutate()}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction === 'receive'}
        title={`Confirm receipt of ${totalUnitsToReceive} ${totalUnitsToReceive === 1 ? 'unit' : 'units'}?`}
        description={`This will add stock across ${parsedReceiveItems.length} ${parsedReceiveItems.length === 1 ? 'product' : 'products'} and record immutable purchase receipt movements for ${order.number}.`}
        confirmLabel="Confirm receipt"
        variant="primary"
        isPending={receiveMutation.isPending}
        onConfirm={() =>
          receiveMutation.mutate({
            idempotencyKey,
            items: parsedReceiveItems,
          })
        }
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

export default function PurchaseOrderDetailPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <PurchaseOrderDetailContent />
    </AppShell>
  );
}
