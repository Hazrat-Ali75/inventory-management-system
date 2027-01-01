'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Printer, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import { formatBdt, formatShortDate } from '@/lib/format';
import { salesApi } from '@/lib/sales-api';

function PrintableInvoiceContent() {
  const { id } = useParams<{ id: string }>();
  const { tx } = usePreferences();

  const invoiceQuery = useQuery({
    queryKey: ['sales-orders', id, 'invoice'],
    queryFn: () => salesApi.getInvoice(id),
    enabled: Boolean(id),
  });

  if (invoiceQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-36 animate-pulse rounded bg-slate-200" />
        <div className="h-96 animate-pulse rounded-xl bg-white p-8 shadow-xs" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoiceQuery.data) {
    const errMsg =
      invoiceQuery.error instanceof ApiError
        ? invoiceQuery.error.message
        : 'Could not load invoice.';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <AlertCircle
          className="mx-auto h-8 w-8 text-red-500"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm font-medium text-slate-900">{errMsg}</p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Link
            href={`/sales/${id}`}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to sales order
          </Link>
          <button
            type="button"
            onClick={() => invoiceQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const invoice = invoiceQuery.data;

  return (
    <div className="space-y-6">
      {/* Screen-only toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/sales/${id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {tx('Back to sales order', 'বিক্রয় আদেশে ফিরুন')}
        </Link>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          {tx('Print invoice', 'চালান প্রিন্ট করুন')}
        </button>
      </div>

      {/* Printable Invoice Sheet */}
      <article className="relative mx-auto max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white p-8 shadow-xs sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        {invoice.isVoid && (
          <div className="mb-6 rounded-lg border-2 border-red-300 bg-red-50 px-4 py-3 text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-red-700">
              VOID INVOICE — CANCELLED ON {formatShortDate(invoice.cancelledAt)}
            </p>
            <p className="mt-0.5 text-xs text-red-600">
              This invoice has been cancelled and its number is permanently
              retired.
            </p>
          </div>
        )}

        <header className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-6 sm:flex-row">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              Inventory MS
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {tx('SALES INVOICE', 'বিক্রয় চালান')}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {tx('Currency', 'মুদ্রা')}: {invoice.currency}
            </p>
          </div>

          <div className="sm:text-right">
            <p className="font-mono text-lg font-bold text-slate-900">
              {invoice.invoiceNumber}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {tx('Issued', 'ইস্যু তারিখ')}: {formatShortDate(invoice.confirmedAt)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {tx('Prepared by', 'প্রস্তুতকারী')}: {invoice.createdByName ?? '—'}
            </p>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {tx('Bill To', 'গ্রাহকের তথ্য')}
            </p>
            <p className="mt-1 text-base font-semibold text-slate-900">
              {invoice.customerName}
            </p>
            {invoice.customerPhone && (
              <p className="mt-0.5 text-sm text-slate-600">
                {tx('Phone', 'ফোন')}: {invoice.customerPhone}
              </p>
            )}
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {tx('Status', 'অবস্থা')}
            </p>
            <p
              className={`mt-1 text-sm font-semibold uppercase ${
                invoice.isVoid ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {invoice.isVoid
                ? tx('VOID (Cancelled)', 'বাতিল (VOID)')
                : tx('Confirmed', 'নিশ্চিত')}
            </p>
          </div>
        </section>

        <section className="mt-8 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr className="border-y border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-4 pl-2">#</th>
                <th className="px-4 py-3">{tx('Item', 'পণ্য')}</th>
                <th className="px-4 py-3 text-right">{tx('Qty', 'পরিমাণ')}</th>
                <th className="px-4 py-3 text-right">{tx('Unit Price', 'একক মূল্য')}</th>
                <th className="py-3 pr-2 pl-4 text-right">{tx('Amount', 'মোট')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item, idx) => (
                <tr key={item.id}>
                  <td className="py-3 pr-4 pl-2 text-xs text-slate-500 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">
                      {item.productName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.productSku} · {item.productUnit}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-800 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                    {formatBdt(item.unitPrice)}
                  </td>
                  <td className="py-3 pr-2 pl-4 text-right font-medium text-slate-900 tabular-nums">
                    {formatBdt(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-6 flex justify-end border-t border-slate-200 pt-5">
          <div className="w-full max-w-xs space-y-2">
            <div className="flex items-center justify-between text-base font-bold text-slate-900">
              <span>{tx('Total', 'সর্বমোট')}</span>
              <span className="tabular-nums">{formatBdt(invoice.total)}</span>
            </div>
          </div>
        </section>

        <footer className="mt-10 border-t border-slate-100 pt-5 text-center text-xs text-slate-400">
          Thank you for your business. Generated by Inventory MS.
        </footer>
      </article>
    </div>
  );
}

export default function SalesInvoicePage() {
  return (
    <AppShell allowedRoles={['admin', 'manager', 'staff']}>
      <PrintableInvoiceContent />
    </AppShell>
  );
}
