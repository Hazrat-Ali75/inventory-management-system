'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { usePreferences } from '@/components/preferences-provider';
import { ApiError } from '@/lib/api-client';
import { categoriesApi, suppliersApi } from '@/lib/catalog-api';
import { formatBdt, formatShortDate } from '@/lib/format';
import {
  getPurchaseOrderStatusLabel,
  getSalesOrderStatusLabel,
  getStockStatusLabel,
} from '@/lib/i18n';
import { PURCHASE_ORDER_STATUS_META } from '@/lib/purchases-api';
import { reportsApi } from '@/lib/reports-api';
import { SALES_ORDER_STATUS_META } from '@/lib/sales-api';
import type { PurchaseOrderStatus, SalesOrderStatus } from '@/lib/types';

type ReportTab = 'stock-value' | 'sales' | 'purchases' | 'low-stock';

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'stock-value', label: 'Stock Valuation' },
  { id: 'sales', label: 'Sales' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'low-stock', label: 'Low Stock' },
];

function toStartOfDayIso(dateStr: string): string | undefined {
  return dateStr ? new Date(`${dateStr}T00:00:00.000Z`).toISOString() : undefined;
}

function toEndOfDayIso(dateStr: string): string | undefined {
  return dateStr ? new Date(`${dateStr}T23:59:59.999Z`).toISOString() : undefined;
}

function ReportsContent() {
  const { locale, t, tx } = usePreferences();
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawTab = searchParams.get('tab') as ReportTab | null;
  const activeTab: ReportTab = TABS.some((t) => t.id === rawTab)
    ? (rawTab as ReportTab)
    : 'stock-value';

  const q = searchParams.get('q') ?? '';
  const categoryId = searchParams.get('categoryId') ?? '';
  const supplierId = searchParams.get('supplierId') ?? '';
  const fromDate = searchParams.get('from') ?? '';
  const toDate = searchParams.get('to') ?? '';
  const salesStatus = (searchParams.get('salesStatus') ?? 'confirmed') as
    | SalesOrderStatus
    | '';
  const purchaseStatus = (searchParams.get('purchaseStatus') ?? '') as
    | PurchaseOrderStatus
    | '';

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '') {
        next.delete(key);
      } else {
        next.set(key, val);
      }
    }
    const qs = next.toString();
    router.replace(qs ? `/reports?${qs}` : '/reports', { scroll: false });
  }

  function applyDatePreset(days: number | null) {
    if (days === null) {
      updateParams({ from: null, to: null });
      return;
    }
    const end = new Date();
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    updateParams({
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    });
  }

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.list(),
    enabled: activeTab === 'stock-value',
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', 'reports-filter'],
    queryFn: () => suppliersApi.list({ page: 1, limit: 100 }),
    enabled: activeTab === 'purchases',
  });

  const stockValueQuery = useQuery({
    queryKey: ['reports', 'stock-value', { q, categoryId }],
    queryFn: () =>
      reportsApi.getStockValue({
        q: q || undefined,
        categoryId: categoryId || undefined,
      }),
    enabled: activeTab === 'stock-value',
  });

  const salesQuery = useQuery({
    queryKey: ['reports', 'sales', { fromDate, toDate, salesStatus }],
    queryFn: () =>
      reportsApi.getSales({
        from: toStartOfDayIso(fromDate),
        to: toEndOfDayIso(toDate),
        status: salesStatus || 'confirmed',
      }),
    enabled: activeTab === 'sales',
  });

  const purchasesQuery = useQuery({
    queryKey: [
      'reports',
      'purchases',
      { fromDate, toDate, purchaseStatus, supplierId },
    ],
    queryFn: () =>
      reportsApi.getPurchases({
        from: toStartOfDayIso(fromDate),
        to: toEndOfDayIso(toDate),
        status: purchaseStatus || undefined,
        supplierId: supplierId || undefined,
      }),
    enabled: activeTab === 'purchases',
  });

  const lowStockQuery = useQuery({
    queryKey: ['reports', 'low-stock'],
    queryFn: () => reportsApi.getLowStock(),
    enabled: activeTab === 'low-stock',
  });

  async function handleExportCsv() {
    setExportError(null);
    setExporting(true);
    try {
      if (activeTab === 'stock-value') {
        await reportsApi.downloadCsv(
          '/reports/stock-value',
          { q: q || undefined, categoryId: categoryId || undefined },
          'stock-value-report.csv',
        );
      } else if (activeTab === 'sales') {
        await reportsApi.downloadCsv(
          '/reports/sales',
          {
            from: toStartOfDayIso(fromDate),
            to: toEndOfDayIso(toDate),
            status: salesStatus || 'confirmed',
          },
          'sales-report.csv',
        );
      } else if (activeTab === 'purchases') {
        await reportsApi.downloadCsv(
          '/reports/purchases',
          {
            from: toStartOfDayIso(fromDate),
            to: toEndOfDayIso(toDate),
            status: purchaseStatus || undefined,
            supplierId: supplierId || undefined,
          },
          'purchases-report.csv',
        );
      } else {
        await reportsApi.downloadCsv(
          '/reports/low-stock',
          {},
          'low-stock-report.csv',
        );
      }
    } catch (err) {
      setExportError(
        err instanceof ApiError ? err.message : 'Failed to export CSV.',
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.reports.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Valuation, sales, purchase, and low-stock reports with formula-safe CSV downloads matching on-screen totals.',
              'স্টক মূল্যায়ন, বিক্রয়, ক্রয় এবং লো-স্টক রিপোর্ট—নিরাপদ CSV ডাউনলোডসহ যা পর্দার মোট হিসাবের সাথে হুবহু মিলে।',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {exporting
            ? tx('Exporting...', 'এক্সপোর্ট হচ্ছে...')
            : tx('Download CSV', 'CSV ডাউনলোড করুন')}
        </button>
      </header>

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {exportError}
        </div>
      )}

      {/* Tabs */}
      <nav
        aria-label="Report sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          const tabLabel =
            tab.id === 'stock-value'
              ? tx('Stock Valuation', 'স্টক মূল্যায়ন')
              : tab.id === 'sales'
                ? tx('Sales', 'বিক্রয়')
                : tab.id === 'purchases'
                  ? tx('Purchases', 'ক্রয়')
                  : tx('Low Stock', 'লো-স্টক');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => updateParams({ tab: tab.id })}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                selected
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {tabLabel}
            </button>
          );
        })}
      </nav>

      {/* STOCK VALUATION TAB */}
      {activeTab === 'stock-value' && (
        <div className="space-y-5">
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
                  'Filter by product name or SKU...',
                  'পণ্যের নাম বা SKU দিয়ে ফিল্টার করুন...',
                )}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              aria-label={tx('Filter by category', 'ক্যাটাগরি অনুযায়ী ফিল্টার')}
              value={categoryId}
              onChange={(e) => updateParams({ categoryId: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">{tx('All categories', 'সব ক্যাটাগরি')}</option>
              {(categoriesQuery.data?.data ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </section>

          {stockValueQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
          ) : stockValueQuery.isError || !stockValueQuery.data ? (
            <ReportErrorCard onRetry={() => stockValueQuery.refetch()} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard
                  label={tx('Total Stock Value', 'মোট স্টক মূল্য')}
                  value={formatBdt(stockValueQuery.data.summary.totalStockValue)}
                />
                <SummaryCard
                  label={tx('Potential Revenue', 'সম্ভাব্য বিক্রয় আয়')}
                  value={formatBdt(
                    stockValueQuery.data.summary.totalPotentialRevenue,
                  )}
                />
                <SummaryCard
                  label={tx('Total Units On Hand', 'মোট মজুত ইউনিট')}
                  value={stockValueQuery.data.summary.totalUnits.toLocaleString()}
                />
                <SummaryCard
                  label={tx('Active Products', 'সক্রিয় পণ্য')}
                  value={stockValueQuery.data.summary.productCount.toLocaleString()}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                {stockValueQuery.data.data.length === 0 ? (
                  <p className="px-6 py-12 text-center text-sm text-slate-500">
                    {tx(
                      'No active products match your filter.',
                      'আপনার ফিল্টারে কোনো সক্রিয় পণ্য পাওয়া যায়নি।',
                    )}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{tx('Product', 'পণ্য')}</th>
                          <th className="px-5 py-3">{tx('Category', 'ক্যাটাগরি')}</th>
                          <th className="px-5 py-3 text-right">{tx('Qty', 'পরিমাণ')}</th>
                          <th className="px-5 py-3 text-right">{tx('Avg Cost', 'গড় খরচ')}</th>
                          <th className="px-5 py-3 text-right">{tx('Stock Value', 'স্টক মূল্য')}</th>
                          <th className="px-5 py-3 text-right">{tx('Selling Price', 'বিক্রয় মূল্য')}</th>
                          <th className="px-5 py-3 text-right">
                            {tx('Potential Rev.', 'সম্ভাব্য আয়')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stockValueQuery.data.data.map((row) => (
                          <tr
                            key={row.productId}
                            className="hover:bg-slate-50/70"
                          >
                            <td className="px-5 py-3">
                              <Link
                                href={`/products/${row.productId}`}
                                className="font-medium text-slate-900 hover:text-indigo-600"
                              >
                                {row.name}
                              </Link>
                              <p className="text-xs text-slate-500">
                                {row.sku} · {row.unit}
                              </p>
                            </td>
                            <td className="px-5 py-3 text-slate-600">
                              {row.categoryName}
                            </td>
                            <td className="px-5 py-3 text-right font-medium text-slate-900 tabular-nums">
                              {row.quantityOnHand}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                              {formatBdt(row.averageCost)}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                              {formatBdt(row.stockValue)}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                              {formatBdt(row.sellingPrice)}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                              {formatBdt(row.potentialRevenue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* SALES REPORT TAB */}
      {activeTab === 'sales' && (
        <div className="space-y-5">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => updateParams({ from: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => updateParams({ to: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
              <select
                aria-label="Sales status"
                value={salesStatus}
                onChange={(e) => updateParams({ salesStatus: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="confirmed">Confirmed sales</option>
                <option value="cancelled">Cancelled / void</option>
                <option value="draft">Drafts</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyDatePreset(7)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                7d
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(30)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                30d
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(null)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                All time
              </button>
            </div>
          </section>

          {salesQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
          ) : salesQuery.isError || !salesQuery.data ? (
            <ReportErrorCard onRetry={() => salesQuery.refetch()} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard
                  label={tx('Total Revenue', 'মোট বিক্রয় আয়')}
                  value={formatBdt(salesQuery.data.summary.totalRevenue)}
                />
                <SummaryCard
                  label={tx('Cost of Goods', 'পণ্যের খরচ')}
                  value={formatBdt(salesQuery.data.summary.totalCost)}
                />
                <SummaryCard
                  label={tx('Gross Profit', 'মোট মুনাফা')}
                  value={formatBdt(salesQuery.data.summary.grossProfit)}
                />
                <SummaryCard
                  label={tx('Orders / Units', 'অর্ডার / ইউনিট')}
                  value={tx(
                    `${salesQuery.data.summary.orderCount} · ${salesQuery.data.summary.totalUnits} units`,
                    `${salesQuery.data.summary.orderCount}টি · ${salesQuery.data.summary.totalUnits} ইউনিট`,
                  )}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                {salesQuery.data.data.length === 0 ? (
                  <p className="px-6 py-12 text-center text-sm text-slate-500">
                    {tx(
                      'No sales orders found for the selected period.',
                      'নির্বাচিত সময়ে কোনো বিক্রয় আদেশ পাওয়া যায়নি।',
                    )}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{tx('Invoice', 'চালান')}</th>
                          <th className="px-5 py-3">{tx('Date', 'তারিখ')}</th>
                          <th className="px-5 py-3">{tx('Customer', 'গ্রাহক')}</th>
                          <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                          <th className="px-5 py-3 text-right">{tx('Units', 'ইউনিট')}</th>
                          <th className="px-5 py-3 text-right">{tx('Revenue', 'আয়')}</th>
                          <th className="px-5 py-3 text-right">{tx('Cost', 'খরচ')}</th>
                          <th className="px-5 py-3 text-right">{tx('Gross Profit', 'মোট মুনাফা')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {salesQuery.data.data.map((row) => {
                          const meta = SALES_ORDER_STATUS_META[row.status];
                          return (
                            <tr
                              key={row.salesOrderId}
                              className="hover:bg-slate-50/70"
                            >
                              <td className="px-5 py-3 font-mono text-xs font-semibold">
                                <Link
                                  href={`/sales/${row.salesOrderId}`}
                                  className="text-slate-900 hover:text-indigo-600"
                                >
                                  {row.invoiceNumber ??
                                    `DRAFT-${row.salesOrderId.slice(0, 8).toUpperCase()}`}
                                </Link>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                {formatShortDate(row.confirmedAt)}
                              </td>
                              <td className="px-5 py-3 font-medium text-slate-900">
                                {row.customerName}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${meta.className}`}
                                >
                                  {getSalesOrderStatusLabel(locale, row.status)}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                                {row.totalUnits}
                              </td>
                              <td className="px-5 py-3 text-right font-medium text-slate-900 tabular-nums">
                                {formatBdt(row.totalRevenue)}
                              </td>
                              <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                                {formatBdt(row.totalCost)}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                                {formatBdt(row.grossProfit)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* PURCHASES REPORT TAB */}
      {activeTab === 'purchases' && (
        <div className="space-y-5">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => updateParams({ from: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => updateParams({ to: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
              <select
                aria-label="Filter by supplier"
                value={supplierId}
                onChange={(e) => updateParams({ supplierId: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All suppliers</option>
                {(suppliersQuery.data?.data ?? []).map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Purchase status"
                value={purchaseStatus}
                onChange={(e) =>
                  updateParams({ purchaseStatus: e.target.value })
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All active POs</option>
                <option value="ordered">Ordered</option>
                <option value="partly_received">Partly Received</option>
                <option value="received">Received</option>
                <option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option>
                <option value="draft">Draft</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyDatePreset(7)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                7d
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(30)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                30d
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset(null)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                All time
              </button>
            </div>
          </section>

          {purchasesQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
          ) : purchasesQuery.isError || !purchasesQuery.data ? (
            <ReportErrorCard onRetry={() => purchasesQuery.refetch()} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard
                  label={tx('Ordered Cost', 'অর্ডারকৃত খরচ')}
                  value={formatBdt(purchasesQuery.data.summary.totalOrderedCost)}
                />
                <SummaryCard
                  label={tx('Received Cost', 'গৃহীত খরচ')}
                  value={formatBdt(
                    purchasesQuery.data.summary.totalReceivedCost,
                  )}
                />
                <SummaryCard
                  label={tx('Units Received / Ordered', 'গৃহীত / অর্ডারকৃত ইউনিট')}
                  value={`${purchasesQuery.data.summary.totalReceivedUnits} / ${purchasesQuery.data.summary.totalOrderedUnits}`}
                />
                <SummaryCard
                  label={tx('Purchase Orders', 'ক্রয় আদেশ')}
                  value={purchasesQuery.data.summary.orderCount.toLocaleString()}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                {purchasesQuery.data.data.length === 0 ? (
                  <p className="px-6 py-12 text-center text-sm text-slate-500">
                    {tx(
                      'No purchase orders found for the selected filters.',
                      'নির্বাচিত ফিল্টারে কোনো ক্রয় আদেশ পাওয়া যায়নি।',
                    )}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{tx('PO Number', 'পিও নম্বর')}</th>
                          <th className="px-5 py-3">{tx('Ordered Date', 'অর্ডারের তারিখ')}</th>
                          <th className="px-5 py-3">{tx('Supplier', 'সরবরাহকারী')}</th>
                          <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                          <th className="px-5 py-3 text-right">
                            {tx('Received / Ordered', 'গৃহীত / অর্ডারকৃত')}
                          </th>
                          <th className="px-5 py-3 text-right">{tx('Ordered Cost', 'অর্ডারকৃত খরচ')}</th>
                          <th className="px-5 py-3 text-right">{tx('Received Cost', 'গৃহীত খরচ')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {purchasesQuery.data.data.map((row) => {
                          const meta = PURCHASE_ORDER_STATUS_META[row.status];
                          return (
                            <tr
                              key={row.purchaseOrderId}
                              className="hover:bg-slate-50/70"
                            >
                              <td className="px-5 py-3 font-mono text-xs font-semibold">
                                <Link
                                  href={`/purchases/${row.purchaseOrderId}`}
                                  className="text-slate-900 hover:text-indigo-600"
                                >
                                  {row.number}
                                </Link>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                {formatShortDate(row.orderedAt ?? row.createdAt)}
                              </td>
                              <td className="px-5 py-3 font-medium text-slate-900">
                                {row.supplierName}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${meta.className}`}
                                >
                                  {getPurchaseOrderStatusLabel(locale, row.status)}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                                {row.totalReceivedUnits} /{' '}
                                {row.totalOrderedUnits}
                              </td>
                              <td className="px-5 py-3 text-right font-medium text-slate-900 tabular-nums">
                                {formatBdt(row.orderedCost)}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                                {formatBdt(row.receivedCost)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* LOW STOCK TAB */}
      {activeTab === 'low-stock' && (
        <div className="space-y-5">
          {lowStockQuery.isLoading ? (
            <div className="h-64 animate-pulse rounded-xl bg-white p-6 shadow-xs" />
          ) : lowStockQuery.isError || !lowStockQuery.data ? (
            <ReportErrorCard onRetry={() => lowStockQuery.refetch()} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <SummaryCard
                  label={tx('Total Alerts', 'মোট সতর্কতা')}
                  value={lowStockQuery.data.meta.total.toLocaleString()}
                />
                <SummaryCard
                  label={tx('Out of Stock', 'স্টক শেষ')}
                  value={lowStockQuery.data.meta.outOfStockCount.toLocaleString()}
                />
                <SummaryCard
                  label={tx('At or Below Minimum', 'ন্যূনতম সীমার নিচে বা সমান')}
                  value={lowStockQuery.data.meta.lowStockCount.toLocaleString()}
                />
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                {lowStockQuery.data.data.length === 0 ? (
                  <p className="px-6 py-12 text-center text-sm text-slate-500">
                    {tx(
                      'All active products are well stocked above their minimum levels.',
                      'সকল সক্রিয় পণ্য তাদের ন্যূনতম সীমার উপরে মজুত রয়েছে।',
                    )}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{tx('Product', 'পণ্য')}</th>
                          <th className="px-5 py-3">{tx('Category', 'ক্যাটাগরি')}</th>
                          <th className="px-5 py-3">{tx('Status', 'অবস্থা')}</th>
                          <th className="px-5 py-3 text-right">{tx('On Hand', 'মজুত')}</th>
                          <th className="px-5 py-3 text-right">{tx('Min Level', 'ন্যূনতম স্তর')}</th>
                          <th className="px-5 py-3 text-right">{tx('Deficit', 'ঘাটতি')}</th>
                          <th className="px-5 py-3 text-right">{tx('Avg Cost', 'গড় খরচ')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {lowStockQuery.data.data.map((row) => (
                          <tr
                            key={row.productId}
                            className="hover:bg-slate-50/70"
                          >
                            <td className="px-5 py-3">
                              <Link
                                href={`/products/${row.productId}`}
                                className="font-medium text-slate-900 hover:text-indigo-600"
                              >
                                {row.name}
                              </Link>
                              <p className="text-xs text-slate-500">
                                {row.sku} · {row.unit}
                              </p>
                            </td>
                            <td className="px-5 py-3 text-slate-600">
                              {row.categoryName}
                            </td>
                            <td className="px-5 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                  row.status === 'out'
                                    ? 'bg-red-50 text-red-700 ring-1 ring-red-600/20'
                                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20'
                                }`}
                              >
                                {getStockStatusLabel(locale, row.status)}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                              {row.quantityOnHand}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                              {row.minStockLevel}
                            </td>
                            <td className="px-5 py-3 text-right font-medium text-red-700 tabular-nums">
                              {row.deficit > 0 ? `-${row.deficit}` : '0'}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-700 tabular-nums">
                              {formatBdt(row.averageCost)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums">
        {value}
      </p>
    </div>
  );
}

function ReportErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
      <AlertCircle
        className="mx-auto h-8 w-8 text-red-500"
        aria-hidden="true"
      />
      <p className="mt-3 text-sm font-medium text-slate-900">
        Could not load report data
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading reports...
          </div>
        }
      >
        <ReportsContent />
      </Suspense>
    </AppShell>
  );
}
