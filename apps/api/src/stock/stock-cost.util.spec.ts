import { calculateWeightedAverageCost } from './stock-cost.util';

describe('calculateWeightedAverageCost', () => {
  it('sets average cost directly when opening stock arrives at quantity 0', () => {
    expect(calculateWeightedAverageCost(0, '0.0000', 10, 125.5)).toBe(
      '125.5000',
    );
    expect(calculateWeightedAverageCost(0, '999.0000', 5, 200)).toBe('200.0000');
  });

  it('computes exact weighted average across multiple receipts', () => {
    // (10 * 100 + 10 * 140) / 20 = 120
    expect(calculateWeightedAverageCost(10, '100.0000', 10, 140)).toBe(
      '120.0000',
    );
    // (20 * 120 + 5 * 145) / 25 = 3125 / 25 = 125
    expect(calculateWeightedAverageCost(20, '120.0000', 5, 145)).toBe(
      '125.0000',
    );
  });

  it('rounds repeating decimals to 4 decimal places', () => {
    // (1 * 10 + 2 * 20) / 3 = 50 / 3 = 16.6667
    expect(calculateWeightedAverageCost(1, '10.0000', 2, 20)).toBe('16.6667');
  });

  it('supports zero unit cost (e.g. bonus/free units)', () => {
    // (10 * 100 + 10 * 0) / 20 = 50
    expect(calculateWeightedAverageCost(10, '100.0000', 10, 0)).toBe('50.0000');
  });

  it('rejects invalid quantities or negative cost', () => {
    expect(() => calculateWeightedAverageCost(-1, 10, 5, 10)).toThrow();
    expect(() => calculateWeightedAverageCost(5, 10, 0, 10)).toThrow();
    expect(() => calculateWeightedAverageCost(5, 10, 5, -1)).toThrow();
  });
});
