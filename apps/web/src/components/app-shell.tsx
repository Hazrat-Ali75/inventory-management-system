'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardList,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  ShieldAlert,
  ShoppingCart,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { getRoleLabel, type TranslationKey } from '@/lib/i18n';
import {
  getDefaultRouteForRole,
  getVisibleNavItems,
  type NavItem,
} from '@/lib/navigation';
import { reportsApi } from '@/lib/reports-api';
import type { UserRole } from '@/lib/types';
import { useAuth } from './auth-provider';
import { usePreferences } from './preferences-provider';

interface AppShellProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

function renderNavIcon(icon: NavItem['icon']) {
  const cls = 'h-4 w-4 shrink-0';
  switch (icon) {
    case 'dashboard':
      return <LayoutDashboard className={cls} aria-hidden="true" />;
    case 'products':
      return <Package className={cls} aria-hidden="true" />;
    case 'stock':
      return <ArrowLeftRight className={cls} aria-hidden="true" />;
    case 'suppliers':
      return <Truck className={cls} aria-hidden="true" />;
    case 'purchases':
      return <ClipboardList className={cls} aria-hidden="true" />;
    case 'sales':
      return <ShoppingCart className={cls} aria-hidden="true" />;
    case 'reports':
      return <BarChart3 className={cls} aria-hidden="true" />;
    case 'users':
      return <Users className={cls} aria-hidden="true" />;
    case 'audit':
      return <ShieldAlert className={cls} aria-hidden="true" />;
  }
}

const NAV_TRANSLATION_KEY: Record<NavItem['icon'], TranslationKey> = {
  dashboard: 'nav.dashboard',
  products: 'nav.products',
  stock: 'nav.stock',
  suppliers: 'nav.suppliers',
  purchases: 'nav.purchases',
  sales: 'nav.sales',
  reports: 'nav.reports',
  users: 'nav.users',
  audit: 'nav.audit',
};

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  admin: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
  manager: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  staff: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
};

export function AppShell({ children, allowedRoles }: AppShellProps) {
  const { user, isLoading, logout } = useAuth();
  const { theme, toggleTheme, locale, toggleLocale, t } = usePreferences();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const lowStockQuery = useQuery({
    queryKey: ['reports', 'low-stock'],
    queryFn: () => reportsApi.getLowStock(),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const lowStockCount = lowStockQuery.data?.meta.total ?? 0;

  useEffect(() => {
    if (!isLoading && !user) {
      const next =
        pathname && pathname !== '/'
          ? `?next=${encodeURIComponent(pathname)}`
          : '';
      router.replace(`/login${next}`);
    }
  }, [isLoading, user, pathname, router]);

  async function handleSignOut() {
    setSigningOut(true);
    await logout();
    router.replace('/login');
  }

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900 dark:border-slate-700 dark:border-t-indigo-400" />
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t('common.loadingWorkspace')}
          </p>
        </div>
      </div>
    );
  }

  const navItems = getVisibleNavItems(user.role);
  const isAuthorized = !allowedRoles || allowedRoles.includes(user.role);
  const roleLabel = getRoleLabel(locale, user.role);

  const sidebarContent = (
    <div
      data-sidebar="true"
      className="flex h-full flex-col border-r border-slate-800 bg-slate-950 text-slate-200"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 px-5">
        <Link
          href={getDefaultRouteForRole(user.role)}
          className="flex items-center gap-2.5 text-white"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Boxes className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight">
            {t('brand.name')}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={t('common.closeMenu')}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav
        className="no-scrollbar flex-1 space-y-0.5 overflow-y-auto px-3 py-2.5"
        aria-label="Main navigation"
      >
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const itemLabel = t(NAV_TRANSLATION_KEY[item.icon]);

          if (!item.implemented) {
            return (
              <div
                key={item.href}
                className="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-500"
              >
                <span className="flex items-center gap-3">
                  {renderNavIcon(item.icon)}
                  <span>{itemLabel}</span>
                </span>
                <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {t('common.soon')}
                </span>
              </div>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                {renderNavIcon(item.icon)}
                <span>{itemLabel}</span>
              </span>
              {item.icon === 'products' && lowStockCount > 0 && (
                <span
                  aria-label={`${lowStockCount} low stock items`}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {lowStockCount}
                </span>
              )}
            </Link>
          );
        })}

        {lowStockCount > 0 && (
          <Link
            href="/products?stockStatus=low"
            onClick={() => setMobileMenuOpen(false)}
            className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
          >
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <span>
              {t(
                lowStockCount === 1
                  ? 'common.lowStockBannerSingular'
                  : 'common.lowStockBannerPlural',
                { count: lowStockCount },
              )}
            </span>
          </Link>
        )}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-slate-800 p-3">
        <div className="rounded-lg bg-slate-900 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-medium text-white">
              {user.name}
            </p>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${ROLE_BADGE_STYLES[user.role]}`}
            >
              {roleLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{signingOut ? t('common.signingOut') : t('common.signOut')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 print:block print:bg-white">
      {/* Fixed desktop sidebar */}
      <aside
        data-testid="desktop-sidebar"
        className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block print:hidden"
      >
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 h-full w-64 max-w-[80vw]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div
        data-app-content="true"
        className="flex min-h-screen min-w-0 flex-col lg:pl-64 print:pl-0"
      >
        {/* Sticky top header bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 lg:justify-end lg:px-8 dark:border-slate-800 dark:bg-slate-900 print:hidden">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('common.openMenu')}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('brand.name')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="language-toggle"
              onClick={toggleLocale}
              aria-label={t('common.switchLanguage')}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
              <span>{locale === 'en' ? 'বাংলা' : 'English'}</span>
            </button>
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark'
                  ? t('common.switchToLight')
                  : t('common.switchToDark')
              }
              title={
                theme === 'dark'
                  ? t('common.switchToLight')
                  : t('common.switchToDark')
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {isAuthorized ? (
            children
          ) : (
            <section className="mx-auto mt-12 max-w-md rounded-xl border border-red-200 bg-white p-8 text-center shadow-xs dark:border-red-500/30 dark:bg-slate-900">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/20 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t('common.accessDenied')}
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {t('common.accessDeniedDesc', { role: roleLabel })}
              </p>
              <Link
                href={getDefaultRouteForRole(user.role)}
                className="mt-6 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                {t('common.goToWorkspace')}
              </Link>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
