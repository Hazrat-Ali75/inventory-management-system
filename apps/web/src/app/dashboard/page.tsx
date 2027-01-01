'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Database,
  FileCode2,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { DashboardCharts } from '@/components/dashboard-charts';
import { usePreferences } from '@/components/preferences-provider';
import { getApiOrigin } from '@/lib/api-client';
import { formatBdt } from '@/lib/format';
import { getMovementTypeLabel, type Locale } from '@/lib/i18n';
import { reportsApi } from '@/lib/reports-api';

interface HealthResponse {
  status: string;
  database: string;
  timestamp: string;
}

async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${getApiOrigin()}/health`);
  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }
  return (await response.json()) as HealthResponse;
}

function formatDateTime(iso: string, locale: Locale): string {
  return new Date(iso).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function DashboardContent() {
  const { user } = useAuth();
  const { locale, t } = usePreferences();
  const apiOrigin = getApiOrigin();

  const dashboardQuery = useQuery({
    queryKey: ['reports', 'dashboard'],
    queryFn: () => reportsApi.getDashboard(),
  });

  const healthQuery = useQuery({
    queryKey: ['api-health'],
    queryFn: fetchHealth,
  });

  const data = dashboardQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('dashboard.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('dashboard.subtitle', { name: user?.name ?? '' })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/reports"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            {t('dashboard.reportsCsv')}
          </Link>
          <a
            href={`${apiOrigin}/api/docs`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            {t('dashboard.apiDocs')}
          </a>
        </div>
      </header>

      {dashboardQuery.isLoading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" />
          </div>
        </div>
      ) : dashboardQuery.isError || !data ? (
        <section className="rounded-xl border border-red-200 bg-white p-8 text-center shadow-xs dark:border-red-500/30 dark:bg-slate-900">
          <AlertCircle
            className="mx-auto h-8 w-8 text-red-500"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
            {t('dashboard.loadError')}
          </p>
          <button
            type="button"
            onClick={() => dashboardQuery.refetch()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('common.retry')}
          </button>
        </section>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('dashboard.kpi.stockValue')}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                  <Boxes className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {formatBdt(data.kpis.totalStockValue)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {t('dashboard.kpi.stockValueSub', {
                  units: data.kpis.totalUnitsOnHand.toLocaleString(),
                  products: data.kpis.totalProducts.toLocaleString(),
                })}
              </p>
            </section>

            <section
              className={`rounded-xl border p-5 shadow-xs ${
                data.kpis.lowStockCount > 0
                  ? 'border-amber-200 bg-amber-50/40 dark:border-amber-500/35 dark:bg-amber-500/10'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('dashboard.kpi.lowStock')}
                </span>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    data.kpis.lowStockCount > 0
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300'
                  }`}
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {data.kpis.lowStockCount}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                {t('dashboard.kpi.outOfStockSub', {
                  count: data.kpis.outOfStockCount,
                })}{' '}
                ·{' '}
                <Link
                  href="/products?stockStatus=low"
                  className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {t('common.viewList')}
                </Link>
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('dashboard.kpi.sales30d')}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {formatBdt(data.kpis.salesLast30Days.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {t('dashboard.kpi.sales30dSub', {
                  count: data.kpis.salesLast30Days.orderCount,
                  profit: formatBdt(data.kpis.salesLast30Days.grossProfit),
                })}
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('dashboard.kpi.purchases30d')}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {formatBdt(data.kpis.purchasesLast30Days.totalOrderedCost)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {t('dashboard.kpi.purchases30dSub', {
                  count: data.kpis.openPurchaseOrdersCount,
                  received: formatBdt(
                    data.kpis.purchasesLast30Days.totalReceivedCost,
                  ),
                })}
              </p>
            </section>
          </div>

          {/* Analytics Charts & Graphs */}
          {data.charts && <DashboardCharts charts={data.charts} />}

          {/* Main Dashboard Panels */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Low-Stock Items */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('dashboard.lowStockPanel.title')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('dashboard.lowStockPanel.subtitle')}
                  </p>
                </div>
                <Link
                  href="/reports?tab=low-stock"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  {t('common.fullReport')}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {data.lowStockItems.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t('dashboard.lowStockPanel.empty')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.lowStockItems.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/products/${item.productId}`}
                          className="block truncate text-sm font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {item.name}
                        </Link>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.sku} · {item.categoryName}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            item.status === 'out'
                              ? 'bg-red-50 text-red-700 ring-1 ring-red-600/20 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30'
                          }`}
                        >
                          {item.quantityOnHand} /{' '}
                          {t('dashboard.lowStockPanel.minPrefix')}{' '}
                          {item.minStockLevel}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Stock Movements */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('dashboard.movementsPanel.title')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('dashboard.movementsPanel.subtitle')}
                  </p>
                </div>
                <Link
                  href="/stock"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  {t('common.viewLedger')}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {data.recentMovements.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t('dashboard.movementsPanel.empty')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentMovements.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/products/${m.productId}`}
                          className="block truncate text-sm font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {m.productName}
                        </Link>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {getMovementTypeLabel(locale, m.type)} · {m.reason} ·{' '}
                          {formatDateTime(m.createdAt, locale)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-sm font-semibold tabular-nums ${
                            m.quantity > 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-red-700 dark:text-red-300'
                          }`}
                        >
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {t('dashboard.movementsPanel.balancePrefix')}{' '}
                          {m.quantityAfter}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* System Status & Quick Links */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <Database className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
            {t('dashboard.systemStatus')}
          </span>
          {healthQuery.isLoading ? (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t('dashboard.checking')}
            </span>
          ) : healthQuery.isError ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/15 dark:text-red-300">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('dashboard.unavailable')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('dashboard.healthy', { db: healthQuery.data?.database ?? 'up' })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs font-medium">
          <Link
            href="/purchases"
            className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
          >
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            {t('dashboard.purchaseOrders')}
          </Link>
          <Link
            href="/sales"
            className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
          >
            <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            {t('dashboard.salesOrders')}
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell allowedRoles={['admin', 'manager']}>
      <DashboardContent />
    </AppShell>
  );
}
