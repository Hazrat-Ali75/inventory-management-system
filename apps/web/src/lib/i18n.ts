import type {
  ProductStockStatus,
  PurchaseOrderStatus,
  SalesOrderStatus,
  StockMovementType,
  UserRole,
} from './types';

export type Locale = 'en' | 'bn';

const EN_MESSAGES = {
  // Brand & shell
  'brand.name': 'Inventory MS',
  'common.loadingWorkspace': 'Loading workspace...',
  'common.retry': 'Retry',
  'common.signOut': 'Sign out',
  'common.signingOut': 'Signing out...',
  'common.soon': 'Soon',
  'common.viewList': 'View list',
  'common.fullReport': 'Full report',
  'common.viewLedger': 'View ledger',
  'common.accessDenied': 'Access Denied',
  'common.accessDeniedDesc':
    'Your role ({role}) does not have permission to view this page.',
  'common.goToWorkspace': 'Go to your workspace',
  'common.openMenu': 'Open navigation menu',
  'common.closeMenu': 'Close navigation menu',
  'common.lightMode': 'Light',
  'common.darkMode': 'Dark',
  'common.switchToDark': 'Switch to dark mode',
  'common.switchToLight': 'Switch to light mode',
  'common.switchLanguage': 'Switch language',
  'common.lowStockBannerSingular':
    '{count} product is at or below minimum stock',
  'common.lowStockBannerPlural':
    '{count} products are at or below minimum stock',

  // Navigation
  'nav.dashboard': 'Dashboard',
  'nav.products': 'Products',
  'nav.stock': 'Stock',
  'nav.suppliers': 'Suppliers',
  'nav.purchases': 'Purchases',
  'nav.sales': 'Sales',
  'nav.reports': 'Reports',
  'nav.users': 'Users',
  'nav.audit': 'Audit Log',

  // Roles
  'role.admin': 'Admin',
  'role.manager': 'Manager',
  'role.staff': 'Staff',

  // Login
  'login.title': 'Sign in to Inventory MS',
  'login.subtitle':
    'Enter your staff credentials to access your warehouse workspace.',
  'login.email': 'Email address',
  'login.password': 'Password',
  'login.passwordPlaceholder': 'Enter your password',
  'login.showPassword': 'Show password',
  'login.hidePassword': 'Hide password',
  'login.submit': 'Sign in',
  'login.submitting': 'Signing in...',
  'login.footer':
    'Accounts are provisioned internally. Contact an administrator if you need access or a password reset.',
  'login.missingCredentials':
    'Please enter both your email address and password.',
  'login.serverError':
    'Unable to reach the server. Please verify the API is running and try again.',

  // Dashboard
  'dashboard.title': 'Dashboard',
  'dashboard.subtitle':
    'Welcome back, {name}. Live stock valuation, insights, low-stock alerts, and 30-day trading summaries.',
  'dashboard.reportsCsv': 'Reports & CSV',
  'dashboard.apiDocs': 'API Docs',
  'dashboard.loadError': 'Could not load dashboard metrics',
  'dashboard.kpi.stockValue': 'Stock Value',
  'dashboard.kpi.stockValueSub': '{units} units across {products} products',
  'dashboard.kpi.lowStock': 'Low-Stock Alerts',
  'dashboard.kpi.outOfStockSub': '{count} out of stock',
  'dashboard.kpi.sales30d': 'Sales (30d)',
  'dashboard.kpi.sales30dSub': '{count} confirmed · Profit {profit}',
  'dashboard.kpi.purchases30d': 'Purchases (30d)',
  'dashboard.kpi.purchases30dSub': '{count} open POs · Received {received}',
  'dashboard.lowStockPanel.title': 'Low-Stock Products',
  'dashboard.lowStockPanel.subtitle':
    'Active items at or below their minimum level',
  'dashboard.lowStockPanel.empty':
    'All active products are above their minimum stock threshold.',
  'dashboard.lowStockPanel.minPrefix': 'min',
  'dashboard.movementsPanel.title': 'Recent Stock Movements',
  'dashboard.movementsPanel.subtitle': 'Latest 10 immutable ledger entries',
  'dashboard.movementsPanel.empty': 'No stock movements recorded yet.',
  'dashboard.movementsPanel.balancePrefix': 'bal',
  'dashboard.systemStatus': 'API & PostgreSQL Status:',
  'dashboard.checking': 'Checking...',
  'dashboard.unavailable': 'Unavailable',
  'dashboard.healthy': 'Healthy ({db})',
  'dashboard.purchaseOrders': 'Purchase Orders',
  'dashboard.salesOrders': 'Sales Orders',

  // Dashboard charts
  'charts.trend.title': '14-Day Sales vs Purchases',
  'charts.trend.subtitle':
    'Daily confirmed sales revenue, gross profit, and purchase order spend',
  'charts.trend.salesRevenue': 'Sales Revenue',
  'charts.trend.grossProfit': 'Gross Profit',
  'charts.trend.purchasesCost': 'Purchases Spend',
  'charts.trend.barView': 'Bars',
  'charts.trend.lineView': 'Line',
  'charts.trend.empty':
    'No confirmed sales or purchase orders recorded in the last 14 days.',
  'charts.health.title': 'Inventory Health',
  'charts.health.subtitle': 'Stock availability across active catalog',
  'charts.health.inStock': 'In Stock',
  'charts.health.lowStock': 'Low Stock',
  'charts.health.outOfStock': 'Out of Stock',
  'charts.health.activeProducts': 'Active SKUs',
  'charts.topSelling.title': 'Top Selling Products',
  'charts.topSelling.subtitle':
    'Best-selling items from confirmed sales in the last 30 days',
  'charts.topSelling.soldOrders': '{units} {unit} · {orders} orders',
  'charts.topSelling.soldOrdersSingular': '{units} {unit} · 1 order',
  'charts.topSelling.grossProfit': 'Gross profit',
  'charts.topSelling.empty':
    'No confirmed product sales recorded in the last 30 days.',
  'charts.topProducts.title': 'Top Products by Stock Value',
  'charts.topProducts.subtitle':
    'Highest capital tied up in active inventory',
  'charts.topProducts.empty': 'No stocked products available yet.',

  // Stock movement types
  'movement.manual_in': 'Manual In',
  'movement.manual_out': 'Manual Out',
  'movement.adjustment': 'Adjustment',
  'movement.purchase_receipt': 'PO Receipt',
  'movement.sale': 'Sale',
  'movement.sale_reversal': 'Sale Reversal',

  // Section titles across other pages
  'page.products.title': 'Products',
  'page.stock.title': 'Stock Movements',
  'page.suppliers.title': 'Suppliers',
  'page.purchases.title': 'Purchase Orders',
  'page.sales.title': 'Sales Orders',
  'page.reports.title': 'Reports & Exports',
  'page.users.title': 'User Management',
  'page.auditLog.title': 'Audit Log',
} as const;

export type TranslationKey = keyof typeof EN_MESSAGES;

const BN_MESSAGES: Record<TranslationKey, string> = {
  // Brand & shell
  'brand.name': 'ইনভেন্টরি এমএস',
  'common.loadingWorkspace': 'ওয়ার্কস্পেস লোড হচ্ছে...',
  'common.retry': 'পুনরায় চেষ্টা করুন',
  'common.signOut': 'সাইন আউট',
  'common.signingOut': 'সাইন আউট হচ্ছে...',
  'common.soon': 'শীঘ্রই',
  'common.viewList': 'তালিকা দেখুন',
  'common.fullReport': 'সম্পূর্ণ রিপোর্ট',
  'common.viewLedger': 'লেজার দেখুন',
  'common.accessDenied': 'অ্যাক্সেস অনুমোদিত নয়',
  'common.accessDeniedDesc':
    'আপনার ভূমিকা ({role}) এই পৃষ্ঠাটি দেখার অনুমতিপ্রাপ্ত নয়।',
  'common.goToWorkspace': 'আপনার ওয়ার্কস্পেসে যান',
  'common.openMenu': 'নেভিগেশন মেনু খুলুন',
  'common.closeMenu': 'নেভিগেশন মেনু বন্ধ করুন',
  'common.lightMode': 'লাইট',
  'common.darkMode': 'ডার্ক',
  'common.switchToDark': 'ডার্ক মোড চালু করুন',
  'common.switchToLight': 'লাইট মোড চালু করুন',
  'common.switchLanguage': 'ভাষা পরিবর্তন করুন',
  'common.lowStockBannerSingular':
    '{count}টি পণ্যের স্টক ন্যূনতম সীমার নিচে বা সমান',
  'common.lowStockBannerPlural':
    '{count}টি পণ্যের স্টক ন্যূনতম সীমার নিচে বা সমান',

  // Navigation
  'nav.dashboard': 'ড্যাশবোর্ড',
  'nav.products': 'পণ্যসমূহ',
  'nav.stock': 'স্টক',
  'nav.suppliers': 'সরবরাহকারী',
  'nav.purchases': 'ক্রয় আদেশ',
  'nav.sales': 'বিক্রয় আদেশ',
  'nav.reports': 'রিপোর্ট',
  'nav.users': 'ব্যবহারকারী',
  'nav.audit': 'অডিট লগ',

  // Roles
  'role.admin': 'অ্যাডমিন',
  'role.manager': 'ম্যানেজার',
  'role.staff': 'স্টাফ',

  // Login
  'login.title': 'ইনভেন্টরি এমএস-এ সাইন ইন করুন',
  'login.subtitle':
    'আপনার গুদাম ওয়ার্কস্পেসে প্রবেশ করতে স্টাফ অ্যাকাউন্ট তথ্য দিন।',
  'login.email': 'ইমেইল ঠিকানা',
  'login.password': 'পাসওয়ার্ড',
  'login.passwordPlaceholder': 'আপনার পাসওয়ার্ড লিখুন',
  'login.showPassword': 'পাসওয়ার্ড দেখান',
  'login.hidePassword': 'পাসওয়ার্ড লুকান',
  'login.submit': 'সাইন ইন',
  'login.submitting': 'সাইন ইন হচ্ছে...',
  'login.footer':
    'অ্যাকাউন্ট অভ্যন্তরীণভাবে তৈরি করা হয়। অ্যাক্সেস বা পাসওয়ার্ড রিসেটের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।',
  'login.missingCredentials':
    'অনুগ্রহ করে আপনার ইমেইল এবং পাসওয়ার্ড উভয়ই লিখুন।',
  'login.serverError':
    'সার্ভারের সাথে সংযোগ করা যাচ্ছে না। অনুগ্রহ করে API চালু আছে কিনা যাচাই করুন।',

  // Dashboard
  'dashboard.title': 'ড্যাশবোর্ড',
  'dashboard.subtitle':
    'স্বাগতম, {name}। লাইভ স্টক মূল্যায়ন, বিশ্লেষণ চার্ট, লো-স্টক সতর্কতা এবং ৩০ দিনের লেনদেনের সারসংক্ষেপ।',
  'dashboard.reportsCsv': 'রিপোর্ট ও CSV',
  'dashboard.apiDocs': 'API ডক্স',
  'dashboard.loadError': 'ড্যাশবোর্ডের তথ্য লোড করা যায়নি',
  'dashboard.kpi.stockValue': 'মোট স্টক মূল্য',
  'dashboard.kpi.stockValueSub': '{products}টি পণ্যে মোট {units} ইউনিট',
  'dashboard.kpi.lowStock': 'লো-স্টক সতর্কতা',
  'dashboard.kpi.outOfStockSub': '{count}টি স্টক শেষ',
  'dashboard.kpi.sales30d': 'বিক্রয় (৩০ দিন)',
  'dashboard.kpi.sales30dSub': '{count}টি নিশ্চিত · মুনাফা {profit}',
  'dashboard.kpi.purchases30d': 'ক্রয় (৩০ দিন)',
  'dashboard.kpi.purchases30dSub': '{count}টি খোলা পিও · গৃহীত {received}',
  'dashboard.lowStockPanel.title': 'লো-স্টক পণ্যসমূহ',
  'dashboard.lowStockPanel.subtitle':
    'ন্যূনতম সীমার নিচে বা সমান থাকা সক্রিয় পণ্য',
  'dashboard.lowStockPanel.empty':
    'সকল সক্রিয় পণ্য ন্যূনতম স্টক সীমার উপরে রয়েছে।',
  'dashboard.lowStockPanel.minPrefix': 'ন্যূনতম',
  'dashboard.movementsPanel.title': 'সাম্প্রতিক স্টক লেনদেন',
  'dashboard.movementsPanel.subtitle': 'সর্বশেষ ১০টি অপরিবর্তনীয় লেজার এন্ট্রি',
  'dashboard.movementsPanel.empty': 'এখনো কোনো স্টক লেনদেন রেকর্ড হয়নি।',
  'dashboard.movementsPanel.balancePrefix': 'অবশিষ্ট',
  'dashboard.systemStatus': 'API ও PostgreSQL স্ট্যাটাস:',
  'dashboard.checking': 'যাচাই হচ্ছে...',
  'dashboard.unavailable': 'সংযোগ বিচ্ছিন্ন',
  'dashboard.healthy': 'সচল ({db})',
  'dashboard.purchaseOrders': 'ক্রয় আদেশ',
  'dashboard.salesOrders': 'বিক্রয় আদেশ',

  // Dashboard charts
  'charts.trend.title': '১৪ দিনের বিক্রয় বনাম ক্রয় প্রবণতা',
  'charts.trend.subtitle':
    'দৈনিক নিশ্চিত বিক্রয় আয়, মোট মুনাফা এবং ক্রয় আদেশ ব্যয়',
  'charts.trend.salesRevenue': 'বিক্রয় আয়',
  'charts.trend.grossProfit': 'মোট মুনাফা',
  'charts.trend.purchasesCost': 'ক্রয় ব্যয়',
  'charts.trend.barView': 'বার',
  'charts.trend.lineView': 'লাইন',
  'charts.trend.empty': 'গত ১৪ দিনে কোনো নিশ্চিত বিক্রয় বা ক্রয় আদেশ নেই।',
  'charts.health.title': 'ইনভেন্টরি স্বাস্থ্য',
  'charts.health.subtitle': 'সক্রিয় পণ্যের স্টক অবস্থার বিভাজন',
  'charts.health.inStock': 'স্টকে আছে',
  'charts.health.lowStock': 'লো-স্টক',
  'charts.health.outOfStock': 'স্টক শেষ',
  'charts.health.activeProducts': 'সক্রিয় পণ্য',
  'charts.topSelling.title': 'সর্বাধিক বিক্রিত পণ্য',
  'charts.topSelling.subtitle':
    'গত ৩০ দিনের নিশ্চিত বিক্রয় থেকে সর্বাধিক বিক্রিত পণ্যসমূহ',
  'charts.topSelling.soldOrders': '{units} {unit} · {orders}টি অর্ডার',
  'charts.topSelling.soldOrdersSingular': '{units} {unit} · ১টি অর্ডার',
  'charts.topSelling.grossProfit': 'মোট মুনাফা',
  'charts.topSelling.empty':
    'গত ৩০ দিনে কোনো নিশ্চিত পণ্য বিক্রয় রেকর্ড হয়নি।',
  'charts.topProducts.title': 'সর্বোচ্চ মূল্যের পণ্য',
  'charts.topProducts.subtitle': 'সক্রিয় ইনভেন্টরিতে সর্বোচ্চ বিনিয়োগকৃত পণ্য',
  'charts.topProducts.empty': 'এখনো কোনো স্টককৃত পণ্য নেই।',

  // Stock movement types
  'movement.manual_in': 'ম্যানুয়াল ইন',
  'movement.manual_out': 'ম্যানুয়াল আউট',
  'movement.adjustment': 'সমন্বয়',
  'movement.purchase_receipt': 'ক্রয় গ্রহণ',
  'movement.sale': 'বিক্রয়',
  'movement.sale_reversal': 'বিক্রয় বাতিল',

  // Section titles across other pages
  'page.products.title': 'পণ্যসমূহ',
  'page.stock.title': 'স্টক লেনদেন',
  'page.suppliers.title': 'সরবরাহকারী',
  'page.purchases.title': 'ক্রয় আদেশ',
  'page.sales.title': 'বিক্রয় আদেশ',
  'page.reports.title': 'রিপোর্ট ও এক্সপোর্ট',
  'page.users.title': 'ব্যবহারকারী ও ভূমিকা',
  'page.auditLog.title': 'অডিট লগ',
};

export const MESSAGES: Record<Locale, Record<TranslationKey, string>> = {
  en: EN_MESSAGES,
  bn: BN_MESSAGES,
};

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const template = MESSAGES[locale]?.[key] ?? EN_MESSAGES[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_match, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}

export function getRoleLabel(locale: Locale, role: UserRole): string {
  const key = `role.${role}` as TranslationKey;
  return translate(locale, key);
}

export function getMovementTypeLabel(
  locale: Locale,
  type: StockMovementType | string,
): string {
  const key = `movement.${type}` as TranslationKey;
  if (key in MESSAGES.en) {
    return translate(locale, key);
  }
  return type;
}

const PO_STATUS_BN: Record<PurchaseOrderStatus, string> = {
  draft: 'খসড়া',
  ordered: 'অর্ডারকৃত',
  partly_received: 'আংশিক গৃহীত',
  received: 'গৃহীত',
  closed: 'বন্ধ',
  cancelled: 'বাতিল',
};

const PO_STATUS_EN: Record<PurchaseOrderStatus, string> = {
  draft: 'Draft',
  ordered: 'Ordered',
  partly_received: 'Partly Received',
  received: 'Received',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export function getPurchaseOrderStatusLabel(
  locale: Locale,
  status: PurchaseOrderStatus | string,
): string {
  const map = locale === 'bn' ? PO_STATUS_BN : PO_STATUS_EN;
  return (map as Record<string, string>)[status] ?? status.replace('_', ' ');
}

const SO_STATUS_BN: Record<SalesOrderStatus, string> = {
  draft: 'খসড়া',
  confirmed: 'নিশ্চিত',
  cancelled: 'বাতিল',
};

const SO_STATUS_EN: Record<SalesOrderStatus, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export function getSalesOrderStatusLabel(
  locale: Locale,
  status: SalesOrderStatus,
): string {
  return locale === 'bn' ? SO_STATUS_BN[status] : SO_STATUS_EN[status];
}

const STOCK_STATUS_BN: Record<ProductStockStatus, string> = {
  in: 'স্টকে আছে',
  low: 'লো-স্টক',
  out: 'স্টক শেষ',
};

const STOCK_STATUS_EN: Record<ProductStockStatus, string> = {
  in: 'In stock',
  low: 'Low stock',
  out: 'Out of stock',
};

export function getStockStatusLabel(
  locale: Locale,
  status: ProductStockStatus,
): string {
  return locale === 'bn' ? STOCK_STATUS_BN[status] : STOCK_STATUS_EN[status];
}

export function formatShortChartDate(isoDate: string, locale: Locale): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return date.toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatCompactBdt(amount: number, locale: Locale): string {
  const prefix = locale === 'bn' ? '৳' : 'BDT ';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  }
  return `${sign}${prefix}${Math.round(abs).toLocaleString('en-US')}`;
}
