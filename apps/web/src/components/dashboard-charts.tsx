'use client';

import { BarChart2, LineChart, PieChart, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { usePreferences } from '@/components/preferences-provider';
import { formatBdt } from '@/lib/format';
import { formatCompactBdt, formatShortChartDate } from '@/lib/i18n';
import type {
  DashboardChartsData,
  DashboardDailyActivityPoint,
  DashboardTopProductPoint,
  DashboardTopSellingProductPoint,
} from '@/lib/types';

interface DashboardChartsProps {
  charts: DashboardChartsData;
}

function TradingTrendChart({ data }: { data: DashboardDailyActivityPoint[] }) {
  const { locale, t } = usePreferences();
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasActivity = useMemo(
    () =>
      data.some(
        (d) => d.salesRevenue > 0 || d.purchasesCost > 0 || d.grossProfit > 0,
      ),
    [data],
  );

  const maxValue = useMemo(() => {
    const peak = Math.max(
      1,
      ...data.flatMap((d) => [d.salesRevenue, d.purchasesCost, d.grossProfit]),
    );
    // Round up cleanly for readable Y-axis ticks
    const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
    return Math.ceil(peak / magnitude) * magnitude;
  }, [data]);

  const width = 640;
  const height = 240;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const stepX = data.length > 0 ? plotW / data.length : plotW;

  const toY = (val: number) =>
    padTop + plotH - Math.max(0, Math.min(1, val / maxValue)) * plotH;

  const buildPolyline = (getter: (d: DashboardDailyActivityPoint) => number) =>
    data
      .map((d, i) => {
        const cx = padLeft + i * stepX + stepX / 2;
        return `${cx.toFixed(1)},${toY(getter(d)).toFixed(1)}`;
      })
      .join(' ');

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <section
      data-testid="chart-trading-trend"
      className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp
              className="h-4 w-4 text-indigo-500"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('charts.trend.title')}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('charts.trend.subtitle')}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              chartType === 'bar'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('charts.trend.barView')}
          </button>
          <button
            type="button"
            onClick={() => setChartType('line')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              chartType === 'line'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <LineChart className="h-3.5 w-3.5" aria-hidden="true" />
            {t('charts.trend.lineView')}
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          {t('charts.trend.salesRevenue')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
          {t('charts.trend.purchasesCost')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
          {t('charts.trend.grossProfit')}
        </span>
      </div>

      {!hasActivity ? (
        <div className="flex flex-1 items-center justify-center py-14 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('charts.trend.empty')}
        </div>
      ) : (
        <div className="relative mt-3 flex-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={t('charts.trend.title')}
            className="h-60 w-full overflow-visible"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Horizontal grid lines & Y labels */}
            {yTicks.map((ratio) => {
              const value = maxValue * ratio;
              const y = padTop + plotH * (1 - ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] tabular-nums dark:fill-slate-500"
                  >
                    {formatCompactBdt(value, locale)}
                  </text>
                </g>
              );
            })}

            {/* Hover vertical band */}
            {hoveredIdx !== null && (
              <rect
                x={padLeft + hoveredIdx * stepX}
                y={padTop}
                width={stepX}
                height={plotH}
                className="fill-indigo-500/8 dark:fill-indigo-400/12"
                rx="4"
              />
            )}

            {chartType === 'bar' ? (
              data.map((d, i) => {
                const groupX = padLeft + i * stepX;
                const barW = Math.max(4, Math.min(11, stepX * 0.28));
                const gap = 2;
                const startX = groupX + (stepX - (barW * 2 + gap)) / 2;
                const salesY = toY(d.salesRevenue);
                const salesH = Math.max(0, padTop + plotH - salesY);
                const purchY = toY(d.purchasesCost);
                const purchH = Math.max(0, padTop + plotH - purchY);
                const profitY = toY(d.grossProfit);

                return (
                  <g key={d.date}>
                    {salesH > 0 && (
                      <rect
                        x={startX}
                        y={salesY}
                        width={barW}
                        height={salesH}
                        rx="2"
                        className="fill-emerald-500 transition-opacity"
                        opacity={
                          hoveredIdx === null || hoveredIdx === i ? 0.92 : 0.45
                        }
                      />
                    )}
                    {purchH > 0 && (
                      <rect
                        x={startX + barW + gap}
                        y={purchY}
                        width={barW}
                        height={purchH}
                        rx="2"
                        className="fill-sky-500 transition-opacity"
                        opacity={
                          hoveredIdx === null || hoveredIdx === i ? 0.92 : 0.45
                        }
                      />
                    )}
                    {d.grossProfit > 0 && (
                      <circle
                        cx={groupX + stepX / 2}
                        cy={profitY}
                        r={hoveredIdx === i ? 4.5 : 3}
                        className="fill-indigo-500 stroke-white dark:stroke-slate-900"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                );
              })
            ) : (
              <g>
                <polyline
                  fill="none"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-emerald-500"
                  points={buildPolyline((d) => d.salesRevenue)}
                />
                <polyline
                  fill="none"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-sky-500"
                  points={buildPolyline((d) => d.purchasesCost)}
                />
                <polyline
                  fill="none"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-indigo-500"
                  points={buildPolyline((d) => d.grossProfit)}
                />
                {data.map((d, i) => {
                  const cx = padLeft + i * stepX + stepX / 2;
                  return (
                    <g key={d.date}>
                      <circle
                        cx={cx}
                        cy={toY(d.salesRevenue)}
                        r={hoveredIdx === i ? 4.5 : 2.5}
                        className="fill-emerald-500"
                      />
                      <circle
                        cx={cx}
                        cy={toY(d.purchasesCost)}
                        r={hoveredIdx === i ? 4.5 : 2.5}
                        className="fill-sky-500"
                      />
                      <circle
                        cx={cx}
                        cy={toY(d.grossProfit)}
                        r={hoveredIdx === i ? 4 : 2}
                        className="fill-indigo-500"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* X-axis labels (every 2nd day for clarity) + invisible hit zones */}
            {data.map((d, i) => {
              const cx = padLeft + i * stepX + stepX / 2;
              const showLabel = i % 2 === 0 || i === data.length - 1;
              return (
                <g key={`hit-${d.date}`}>
                  {showLabel && (
                    <text
                      x={cx}
                      y={height - 10}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] dark:fill-slate-500"
                    >
                      {formatShortChartDate(d.date, locale)}
                    </text>
                  )}
                  <rect
                    x={padLeft + i * stepX}
                    y={padTop}
                    width={stepX}
                    height={plotH + padBottom}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(i)}
                  />
                </g>
              );
            })}
          </svg>

          {/* Interactive hover detail bar */}
          <div className="mt-2 flex min-h-8 flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800/70">
            {hovered ? (
              <>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {formatShortChartDate(hovered.date, locale)}
                </span>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-300">
                    {t('charts.trend.salesRevenue')}:{' '}
                    <strong>{formatBdt(hovered.salesRevenue)}</strong>
                  </span>
                  <span className="text-sky-700 dark:text-sky-300">
                    {t('charts.trend.purchasesCost')}:{' '}
                    <strong>{formatBdt(hovered.purchasesCost)}</strong>
                  </span>
                  <span className="text-indigo-700 dark:text-indigo-300">
                    {t('charts.trend.grossProfit')}:{' '}
                    <strong>{formatBdt(hovered.grossProfit)}</strong>
                  </span>
                </div>
              </>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                {locale === 'bn'
                  ? 'দৈনিক বিস্তারিত দেখতে চার্টের ওপর মাউস রাখুন'
                  : 'Hover any day on the chart to inspect exact totals'}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function InventoryHealthDonut({
  health,
}: {
  health: DashboardChartsData['stockHealth'];
}) {
  const { t } = usePreferences();
  const [activeKey, setActiveKey] = useState<'healthy' | 'low' | 'out' | null>(
    null,
  );

  const total = health.healthy + health.low + health.out;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  const segments: Array<{
    key: 'healthy' | 'low' | 'out';
    label: string;
    count: number;
    pct: number;
    strokeClass: string;
    dotClass: string;
    href: string;
  }> = [
    {
      key: 'healthy',
      label: t('charts.health.inStock'),
      count: health.healthy,
      pct: total > 0 ? Math.round((health.healthy / total) * 100) : 0,
      strokeClass: 'stroke-emerald-500',
      dotClass: 'bg-emerald-500',
      href: '/products?stockStatus=in',
    },
    {
      key: 'low',
      label: t('charts.health.lowStock'),
      count: health.low,
      pct: total > 0 ? Math.round((health.low / total) * 100) : 0,
      strokeClass: 'stroke-amber-500',
      dotClass: 'bg-amber-500',
      href: '/products?stockStatus=low',
    },
    {
      key: 'out',
      label: t('charts.health.outOfStock'),
      count: health.out,
      pct: total > 0 ? Math.round((health.out / total) * 100) : 0,
      strokeClass: 'stroke-rose-500',
      dotClass: 'bg-rose-500',
      href: '/products?stockStatus=out',
    },
  ];

  let cumulativeOffset = 0;

  return (
    <section
      data-testid="chart-inventory-health"
      className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center gap-2">
        <PieChart className="h-4 w-4 text-emerald-500" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('charts.health.title')}
        </h2>
      </div>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        {t('charts.health.subtitle')}
      </p>

      <div className="my-4 flex flex-1 flex-col items-center justify-center">
        <div className="relative flex items-center justify-center">
          <svg
            viewBox="0 0 156 156"
            role="img"
            aria-label={t('charts.health.title')}
            className="h-40 w-40 -rotate-90"
          >
            <circle
              cx="78"
              cy="78"
              r={radius}
              fill="none"
              strokeWidth="16"
              className="stroke-slate-100 dark:stroke-slate-800"
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.count === 0) return null;
                const arcLen = (seg.count / total) * circumference;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += arcLen;
                const isDimmed = activeKey !== null && activeKey !== seg.key;

                return (
                  <circle
                    key={seg.key}
                    cx="78"
                    cy="78"
                    r={radius}
                    fill="none"
                    strokeWidth={activeKey === seg.key ? 19 : 16}
                    strokeDasharray={`${arcLen} ${circumference - arcLen}`}
                    strokeDashoffset={dashOffset}
                    className={`${seg.strokeClass} cursor-pointer transition-all duration-200`}
                    opacity={isDimmed ? 0.35 : 1}
                    onMouseEnter={() => setActiveKey(seg.key)}
                    onMouseLeave={() => setActiveKey(null)}
                  />
                );
              })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-50">
              {total}
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('charts.health.activeProducts')}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        {segments.map((seg) => (
          <Link
            key={seg.key}
            href={seg.href}
            onMouseEnter={() => setActiveKey(seg.key)}
            onMouseLeave={() => setActiveKey(null)}
            className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
              <span className={`h-2.5 w-2.5 rounded-full ${seg.dotClass}`} />
              {seg.label}
            </span>
            <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {seg.count}{' '}
              <span className="font-normal text-slate-400">({seg.pct}%)</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function TopSellingProductsChart({
  products,
}: {
  products: DashboardTopSellingProductPoint[];
}) {
  const { t } = usePreferences();
  const maxUnits = Math.max(1, ...products.map((p) => p.unitsSold));

  return (
    <section
      data-testid="chart-top-selling-products"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('charts.topSelling.title')}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t('charts.topSelling.subtitle')}
        </p>
      </div>

      {products.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('charts.topSelling.empty')}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {products.slice(0, 6).map((prod, idx) => {
            const widthPct = Math.max(4, (prod.unitsSold / maxUnits) * 100);
            const marginPct =
              prod.revenue > 0
                ? Math.round((prod.grossProfit / prod.revenue) * 100)
                : 0;
            const soldSummary =
              prod.orderCount === 1
                ? t('charts.topSelling.soldOrdersSingular', {
                    units: prod.unitsSold,
                    unit: prod.unit,
                  })
                : t('charts.topSelling.soldOrders', {
                    units: prod.unitsSold,
                    unit: prod.unit,
                    orders: prod.orderCount,
                  });

            return (
              <Link
                key={prod.productId}
                href={`/products/${prod.productId}`}
                className="group -mx-1.5 block space-y-1.5 rounded-lg p-1.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {idx + 1}
                    </span>
                    <span className="truncate font-medium text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                      {prod.name}
                    </span>
                    <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 sm:inline">
                      {prod.sku}
                    </span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBdt(prod.revenue)}
                    </span>
                    {marginPct > 0 && (
                      <span
                        title={`${t('charts.topSelling.grossProfit')}: ${formatBdt(prod.grossProfit)}`}
                        className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        +{marginPct}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="shrink-0 text-right text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {soldSummary}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function TopProductsChart({
  products,
}: {
  products: DashboardTopProductPoint[];
}) {
  const { t } = usePreferences();
  const stocked = products.filter((p) => p.stockValue > 0);
  const maxVal = Math.max(1, ...stocked.map((p) => p.stockValue));

  return (
    <section
      data-testid="chart-top-products"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('charts.topProducts.title')}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t('charts.topProducts.subtitle')}
        </p>
      </div>

      {stocked.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('charts.topProducts.empty')}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {stocked.map((prod, idx) => {
            const widthPct = Math.max(4, (prod.stockValue / maxVal) * 100);
            return (
              <Link
                key={prod.productId}
                href={`/products/${prod.productId}`}
                className="group block space-y-1.5 rounded-lg p-1.5 -mx-1.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {idx + 1}
                    </span>
                    <span className="truncate font-medium text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                      {prod.name}
                    </span>
                    <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 sm:inline">
                      {prod.sku}
                    </span>
                  </div>
                  <span className="shrink-0 font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatBdt(prod.stockValue)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {prod.quantityOnHand} {prod.unit}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DashboardCharts({ charts }: DashboardChartsProps) {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TradingTrendChart data={charts.dailyActivity} />
        </div>
        <InventoryHealthDonut health={charts.stockHealth} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TopSellingProductsChart products={charts.topSellingProducts ?? []} />
        <TopProductsChart products={charts.topProductsByValue} />
      </div>
    </div>
  );
}
