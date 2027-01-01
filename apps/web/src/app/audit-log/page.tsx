'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { usePreferences } from '@/components/preferences-provider';
import { auditApi } from '@/lib/reports-api';
import { usersApi } from '@/lib/users-api';

const PAGE_LIMIT = 25;

const ENTITY_TYPES = [
  'product',
  'category',
  'supplier',
  'purchase_order',
  'sales_order',
  'user',
  'auth',
];

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDiffValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function computeChangedFields(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Array<{ field: string; before: unknown; after: unknown; changed: boolean }> {
  const keys = Array.from(
    new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]),
  );
  return keys.map((field) => {
    const prevVal = before ? before[field] : undefined;
    const nextVal = after ? after[field] : undefined;
    const changed = JSON.stringify(prevVal) !== JSON.stringify(nextVal);
    return { field, before: prevVal, after: nextVal, changed };
  });
}

function AuditLogContent() {
  const { t, tx } = usePreferences();
  const router = useRouter();
  const searchParams = useSearchParams();

  const userId = searchParams.get('userId') ?? '';
  const entityType = searchParams.get('entityType') ?? '';
  const entityId = searchParams.get('entityId') ?? '';
  const action = searchParams.get('action') ?? '';
  const fromDate = searchParams.get('from') ?? '';
  const toDate = searchParams.get('to') ?? '';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [expandedId, setExpandedId] = useState<string | null>(null);

  function updateParams(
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
    router.replace(qs ? `/audit-log?${qs}` : '/audit-log', { scroll: false });
  }

  const usersQuery = useQuery({
    queryKey: ['users', 'audit-filter'],
    queryFn: () => usersApi.list({ page: 1, limit: 100 }),
  });

  const auditQuery = useQuery({
    queryKey: [
      'audit-logs',
      { userId, entityType, entityId, action, fromDate, toDate, page },
    ],
    queryFn: () =>
      auditApi.list({
        page,
        limit: PAGE_LIMIT,
        userId: userId || undefined,
        entityType: entityType || undefined,
        entityId: entityId.trim() || undefined,
        action: action.trim() || undefined,
        from: fromDate
          ? new Date(`${fromDate}T00:00:00.000Z`).toISOString()
          : undefined,
        to: toDate
          ? new Date(`${toDate}T23:59:59.999Z`).toISOString()
          : undefined,
      }),
  });

  const entries = auditQuery.data?.data ?? [];
  const meta = auditQuery.data?.meta ?? {
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const hasFilters = Boolean(
    userId || entityType || entityId || action || fromDate || toDate,
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('page.auditLog.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tx(
              'Complete history of who changed what and when, with before and after snapshots.',
              'কে কখন কী পরিবর্তন করেছেন তার সম্পূর্ণ ইতিহাস, পূর্বের ও পরের মানসহ।',
            )}
          </p>
        </div>

        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          {tx('Immutable · Append-Only', 'অপরিবর্তনীয় · শুধু সংযোজনযোগ্য')}
        </span>
      </header>

      {/* Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <select
            aria-label={tx('Filter by user', 'ব্যবহারকারী অনুযায়ী ফিল্টার')}
            value={userId}
            onChange={(e) => updateParams({ userId: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{tx('All users', 'সব ব্যবহারকারী')}</option>
            {(usersQuery.data?.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>

          <select
            aria-label={tx('Filter by entity type', 'রেকর্ডের ধরন অনুযায়ী ফিল্টার')}
            value={entityType}
            onChange={(e) => updateParams({ entityType: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{tx('All record types', 'সব রেকর্ডের ধরন')}</option>
            {ENTITY_TYPES.map((et) => (
              <option key={et} value={et}>
                {et.replace('_', ' ')}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label={tx('Filter by action', 'অ্যাকশন অনুযায়ী ফিল্টার')}
            value={action}
            onChange={(e) => updateParams({ action: e.target.value })}
            placeholder={tx(
              'Action (e.g. product.updated)',
              'অ্যাকশন (যেমন product.updated)',
            )}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />

          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => updateParams({ from: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          />

          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => updateParams({ to: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          />

          {hasFilters ? (
            <button
              type="button"
              onClick={() => router.replace('/audit-log', { scroll: false })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              {tx('Clear filters', 'ফিল্টার মুছুন')}
            </button>
          ) : (
            <input
              type="text"
              aria-label={tx('Filter by record UUID', 'রেকর্ড UUID অনুযায়ী ফিল্টার')}
              value={entityId}
              onChange={(e) => updateParams({ entityId: e.target.value })}
              placeholder={tx('Record UUID (exact)', 'রেকর্ড UUID')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          )}
        </div>
      </section>

      {/* Audit Entries Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {auditQuery.isLoading ? (
          <div className="divide-y divide-slate-100 p-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex justify-between py-3.5">
                <div className="h-4 w-56 animate-pulse rounded bg-slate-200" />
                <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : auditQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              Could not load audit log
            </p>
            <button
              type="button"
              onClick={() => auditQuery.refetch()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              No audit entries match your filters
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="w-8 px-4 py-3" />
                    <th className="px-4 py-3">{tx('Timestamp', 'সময়')}</th>
                    <th className="px-4 py-3">{tx('User', 'ব্যবহারকারী')}</th>
                    <th className="px-4 py-3">{tx('Action', 'কার্যক্রম')}</th>
                    <th className="px-4 py-3">{tx('Record', 'রেকর্ড')}</th>
                    <th className="px-4 py-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => {
                    const isExpanded = expandedId === entry.id;
                    const diffs = isExpanded
                      ? computeChangedFields(entry.before, entry.after)
                      : [];

                    return (
                      <Fragment key={entry.id}>
                        <tr
                          onClick={() =>
                            setExpandedId(isExpanded ? null : entry.id)
                          }
                          className="cursor-pointer hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3 text-slate-400">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-500">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {entry.userName ?? 'System'}
                            </p>
                            {entry.userEmail && (
                              <p className="text-xs text-slate-500">
                                {entry.userEmail}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-800">
                              {entry.action}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs font-medium capitalize text-slate-700">
                              {entry.entityType.replace('_', ' ')}
                            </span>
                            {entry.entityId && (
                              <p className="font-mono text-[11px] text-slate-400">
                                {entry.entityId}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">
                            {entry.ip ?? '—'}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={6} className="px-6 py-4">
                              {diffs.length === 0 ? (
                                <p className="text-xs text-slate-500">
                                  No field snapshot recorded for this action.
                                </p>
                              ) : (
                                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                  <table className="min-w-full divide-y divide-slate-100 text-xs">
                                    <thead className="bg-slate-50 text-left font-semibold uppercase tracking-wide text-slate-500">
                                      <tr>
                                        <th className="px-4 py-2">{tx('Field', 'ফিল্ড')}</th>
                                        <th className="px-4 py-2">{tx('Before', 'আগে')}</th>
                                        <th className="px-4 py-2">{tx('After', 'পরে')}</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-mono">
                                      {diffs.map((row) => (
                                        <tr
                                          key={row.field}
                                          className={
                                            row.changed
                                              ? 'bg-amber-50/50'
                                              : undefined
                                          }
                                        >
                                          <td className="px-4 py-2 font-semibold text-slate-700">
                                            {row.field}
                                          </td>
                                          <td className="max-w-xs break-all px-4 py-2 text-red-700">
                                            {formatDiffValue(row.before)}
                                          </td>
                                          <td className="max-w-xs break-all px-4 py-2 text-emerald-700">
                                            {formatDiffValue(row.after)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
              <span>
                {tx(
                  `Showing ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total} entries`,
                  `মোট ${meta.total}টি এন্ট্রির মধ্যে ${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} দেখানো হচ্ছে`,
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() =>
                    updateParams({ page: Math.max(1, page - 1) }, false)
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
                    updateParams(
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
    </div>
  );
}

export default function AuditLogPage() {
  return (
    <AppShell allowedRoles={['admin']}>
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-slate-500">
            Loading audit log...
          </div>
        }
      >
        <AuditLogContent />
      </Suspense>
    </AppShell>
  );
}
