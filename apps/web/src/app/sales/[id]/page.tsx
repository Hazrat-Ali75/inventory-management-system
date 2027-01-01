'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Edit3,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePreferences } from '@/components/preferences-provider';
import { SalesOrderFormModal } from '@/components/sales-order-form';
import { ApiError } from '@/lib/api-client';
import { formatBdt, formatShortDate } from '@/lib/format';
import { getSalesOrderStatusLabel } from '@/lib/i18n';
import {
  SALES_ORDER_STATUS_META,
  salesApi,
  type SalesOrderItemPayload,
} from '@/lib/sales-api';

function SalesOrderDetailContent() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { locale, tx } = usePreferences();
  const canViewCost = user?.role === 'admin' || user?.role === 'manager';
  const canCancelConfirmed = user?.role === 'admin' || user?.role === 'manager';
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    'confirm' | 'cancel' | null
  >(null);

  const orderQuery = useQuery({
    queryKey: ['sales-orders', id],
    queryFn: () => salesApi.get(id),
    enabled: Boolean(id),
  });

  function invalidateAfterChange() {
    queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
  }

  const updateMutation = useMutation({
    mutationFn: (payload: {
      customerName: string;
      customerPhone: string | null;
      items: SalesOrderItemPayload[];
    }) => salesApi.update(id, payload),
    onSuccess: () => {
      invalidateAfterChange();
      setEditModalOpen(false);
      setEditError(null);
      setFeedback({ type: 'success', message: 'Draft sales order updated.' });
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiError ? err.message : 'Failed to update sales order.',
      );
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () => salesApi.confirm(id),
    onSuccess: (confirmed) => {
      invalidateAfterChange();
      setPendingAction(null);
      setFeedback({
        type: 'success',
        message: `Sales order confirmed as ${confirmed.invoiceNumber}. Stock has been deducted.`,
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Failed to confirm sales order.',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => salesApi.cancel(id),
    onSuccess: (cancelled) => {
      invalidateAfterChange();
      setPendingAction(null);
      setFeedback({
        type: 'success',
        message: cancelled.invoiceNumber
          ? `Invoice ${cancelled.invoiceNumber} has been marked VOID and stock was returned to inventory.`
          : 'Draft sales order discarded.',
      });
    },
    onError: (err) => {
      setPendingAction(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Failed to cancel sales order.',
      });
    },
  });

  if (orderQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-36 animate-pulse rounded bg-slate-200" />
        <div className="h-40 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
        <div className="h-60 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data) {
    const errMsg =
      orderQuery.error instanceof ApiError
        ? orderQuery.error.message
        : 'Could not load sales order.';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <AlertCircle
          className="mx-auto h-8 w-8 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-900">{errMsg}</p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href="/sales"
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to sales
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

  const order = orderQuery.data;
  const statusMeta = SALES_ORDER_STATUS_META[order.status];
  const isDraft = order.status === 'draft';
  const isConfirmed = order.status === 'confirmed';
  const hasInvoice = Boolean(order.invoiceNumber);
  const canCancel = isDraft || (isConfirmed && canCancelConfirmed);
  const showCostColumn = canViewCost && hasInvoice;

  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/sales"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('Back to sales', 'বিক্রয় আদেশে ফিরুন')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isDraft && (
            <>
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
              <button
                type="button"
                onClick={() => setPendingAction('confirm')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {tx('Confirm sale', 'বিক্রয় নিশ্চিত করুন')}
              </button>
            </>
          )}

          {hasInvoice && (
            <Link
              href={`/sales/${order.id}/invoice`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {order.status === 'cancelled'
                ? tx('View void invoice', 'বাতিল চালান দেখুন')
                : tx('Print invoice', 'চালান প্রিন্ট করুন')}
            </Link>
          )}

          {canCancel && (
            <button
              type="button"
              onClick={() => setPendingAction('cancel')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <Ban className="h-4 w-4" aria-hidden="true" />
              {isDraft
                ? tx('Discard draft', 'খসড়া বাতিল করুন')
                : tx('Cancel sale', 'বিক্রয় বাতিল করুন')}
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

      {/* Order Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold text-slate-900">
                {order.invoiceNumber ??
                  `DRAFT-${order.id.slice(0, 8).toUpperCase()}`}
              </h1>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
              >
                {getSalesOrderStatusLabel(locale, order.status)}
              </span>
              {order.status === 'cancelled' && hasInvoice && (
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-red-700">
                  {tx('VOID INVOICE', 'বাতিল চালান')}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-600">
              {tx('Customer', 'গ্রাহক')}:{' '}
              <span className="font-medium text-slate-900">
                {order.customerName}
              </span>
              {order.customerPhone ? ` · ${order.customerPhone}` : ''}
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 px-4 py-2.5 text-right">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {tx('Order Total', 'মোট মূল্য')}
            </p>
            <p className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
              {formatBdt(order.total)}
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">{tx('Created By', 'তৈরিকারী')}</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {order.createdByName ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">{tx('Created Date', 'তৈরির তারিখ')}</dt>
            <dd className="mt-0.5 text-slate-700">
              {formatShortDate(order.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {tx('Confirmed Date', 'নিশ্চিত তারিখ')}
            </dt>
            <dd className="mt-0.5 text-slate-700">
              {formatShortDate(order.confirmedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {order.cancelledAt
                ? tx('Cancelled Date', 'বাতিলের তারিখ')
                : tx('Total Units', 'মোট ইউনিট')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
              {order.cancelledAt
                ? formatShortDate(order.cancelledAt)
                : tx(
                    `${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'}`,
                    `${totalUnits} ইউনিট`,
                  )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Line Items */}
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
                <th className="px-6 py-3 text-right">{tx('Quantity', 'পরিমাণ')}</th>
                <th className="px-6 py-3 text-right">{tx('Unit Price', 'একক মূল্য')}</th>
                {showCostColumn && (
                  <th className="px-6 py-3 text-right">{tx('Unit Cost Snapshot', 'একক খরচ')}</th>
                )}
                <th className="px-6 py-3 text-right">{tx('Line Total', 'মোট')}</th>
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
                  <td className="px-6 py-3.5 text-right text-slate-700 tabular-nums">
                    {formatBdt(item.unitPrice)}
                  </td>
                  {showCostColumn && (
                    <td className="px-6 py-3.5 text-right text-slate-500 tabular-nums">
                      {formatBdt(item.unitCost)}
                    </td>
                  )}
                  <td className="px-6 py-3.5 text-right font-medium text-slate-900 tabular-nums">
                    {formatBdt(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50/70">
              <tr>
                <td
                  colSpan={showCostColumn ? 4 : 3}
                  className="px-6 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  {tx('Grand Total', 'সর্বমোট')}
                </td>
                <td className="px-6 py-3 text-right text-base font-semibold text-slate-900 tabular-nums">
                  {formatBdt(order.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Edit Draft Modal */}
      {isDraft && (
        <SalesOrderFormModal
          open={editModalOpen}
          mode="edit"
          initialCustomerName={order.customerName}
          initialCustomerPhone={order.customerPhone ?? ''}
          initialItems={order.items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          }))}
          isPending={updateMutation.isPending}
          errorMessage={editError}
          onSubmit={(payload) => updateMutation.mutate(payload)}
          onClose={() => setEditModalOpen(false)}
        />
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={pendingAction === 'confirm'}
        title={`Confirm sale for ${order.customerName}?`}
        description={`Confirming will atomically deduct ${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'} from inventory and issue an official invoice number. If any item lacks sufficient stock, nothing will change.`}
        confirmLabel="Confirm sale"
        variant="primary"
        isPending={confirmMutation.isPending}
        onConfirm={() => confirmMutation.mutate()}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction === 'cancel'}
        title={
          isDraft
            ? 'Discard this draft sales order?'
            : `Cancel confirmed sale ${order.invoiceNumber ?? ''}?`
        }
        description={
          isDraft
            ? 'This draft will be marked cancelled. No stock has been deducted.'
            : `Cancelling marks invoice ${order.invoiceNumber ?? ''} as VOID (never reused) and returns all sold units back to inventory at their recorded line cost.`
        }
        confirmLabel={isDraft ? 'Discard draft' : 'Cancel & reverse stock'}
        variant="danger"
        isPending={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

export default function SalesOrderDetailPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <SalesOrderDetailContent />
    </AppShell>
  );
}
