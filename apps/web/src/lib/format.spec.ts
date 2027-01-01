import { formatBdt, getStockBadgeState, resolveAssetUrl } from './format';

describe('format helpers', () => {
  it('formats numeric and string values in BDT', () => {
    expect(formatBdt(1250)).toBe('BDT 1,250.00');
    expect(formatBdt('450.5000')).toBe('BDT 450.50');
    expect(formatBdt(null)).toBe('—');
  });

  it('classifies out, low, and in stock levels according to minStockLevel', () => {
    expect(getStockBadgeState(0, 5)).toBe('out');
    expect(getStockBadgeState(0, 0)).toBe('out');
    expect(getStockBadgeState(5, 5)).toBe('low');
    expect(getStockBadgeState(3, 5)).toBe('low');
    expect(getStockBadgeState(6, 5)).toBe('in');
  });

  it('resolves relative API upload paths against API origin', () => {
    expect(resolveAssetUrl('/api/v1/uploads/test.png')).toBe(
      'http://localhost:3001/api/v1/uploads/test.png',
    );
    expect(resolveAssetUrl(null)).toBeNull();
  });
});
