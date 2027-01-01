import {
  formatCompactBdt,
  formatShortChartDate,
  getMovementTypeLabel,
  getRoleLabel,
  MESSAGES,
  translate,
  type TranslationKey,
} from './i18n';

describe('i18n translations (English & Bangla)', () => {
  it('provides non-empty Bangla translations for every English key', () => {
    const enKeys = Object.keys(MESSAGES.en) as TranslationKey[];
    const bnKeys = Object.keys(MESSAGES.bn) as TranslationKey[];

    expect(bnKeys.length).toBe(enKeys.length);
    for (const key of enKeys) {
      expect(MESSAGES.bn[key]).toBeDefined();
      expect(MESSAGES.bn[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('interpolates parameters in both English and Bangla', () => {
    expect(
      translate('en', 'dashboard.kpi.outOfStockSub', { count: 3 }),
    ).toBe('3 out of stock');
    expect(
      translate('bn', 'dashboard.kpi.outOfStockSub', { count: 3 }),
    ).toBe('3টি স্টক শেষ');
  });

  it('translates user roles and stock movement types', () => {
    expect(getRoleLabel('en', 'admin')).toBe('Admin');
    expect(getRoleLabel('bn', 'admin')).toBe('অ্যাডমিন');
    expect(getRoleLabel('bn', 'manager')).toBe('ম্যানেজার');
    expect(getRoleLabel('bn', 'staff')).toBe('স্টাফ');

    expect(getMovementTypeLabel('en', 'purchase_receipt')).toBe('PO Receipt');
    expect(getMovementTypeLabel('bn', 'purchase_receipt')).toBe('ক্রয় গ্রহণ');
    expect(getMovementTypeLabel('bn', 'sale')).toBe('বিক্রয়');
  });

  it('formats compact BDT amounts and chart dates', () => {
    expect(formatCompactBdt(25_000, 'en')).toBe('BDT 25k');
    expect(formatCompactBdt(1_500_000, 'bn')).toBe('৳1.5M');
    expect(formatShortChartDate('2026-12-28', 'en')).toContain('28');
  });
});
