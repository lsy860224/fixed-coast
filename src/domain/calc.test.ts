import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  formatDday,
  formatKrw,
  monthlyEquivalent,
  nextPaymentDate,
  occurrencesInMonth,
  remainingOccurrencesInMonth,
  summarize,
} from './calc';
import type { FixedCost } from './types';

const base: FixedCost = {
  id: 'x',
  name: 'x',
  amount: 10_000,
  cycle: 'monthly',
  billingDay: 1,
  category: 'etc',
  active: true,
  createdAt: '',
  updatedAt: '',
};
const cost = (over: Partial<FixedCost>): FixedCost => ({ ...base, ...over });

// 2026-12-04 = 금요일
const TODAY = '2026-12-04';

describe('monthlyEquivalent', () => {
  it('converts cycles to a monthly amount', () => {
    expect(monthlyEquivalent({ amount: 50_000, cycle: 'monthly' })).toBe(50_000);
    expect(monthlyEquivalent({ amount: 120_000, cycle: 'yearly' })).toBe(10_000);
    expect(monthlyEquivalent({ amount: 12_000, cycle: 'weekly' })).toBe(52_000);
  });
});

describe('nextPaymentDate', () => {
  it('monthly: later this month, today, or next month', () => {
    expect(nextPaymentDate(cost({ billingDay: 25 }), TODAY)).toBe('2026-12-25');
    expect(nextPaymentDate(cost({ billingDay: 4 }), TODAY)).toBe('2026-12-04');
    expect(nextPaymentDate(cost({ billingDay: 3 }), TODAY)).toBe('2027-01-03');
  });

  it('monthly: clamps to the last day of short months', () => {
    expect(nextPaymentDate(cost({ billingDay: 31 }), '2027-02-10')).toBe('2027-02-28');
    expect(nextPaymentDate(cost({ billingDay: 31 }), '2028-02-01')).toBe('2028-02-29');
    expect(nextPaymentDate(cost({ billingDay: 31 }), '2026-04-30')).toBe('2026-04-30');
  });

  it('yearly: this year or next year', () => {
    expect(nextPaymentDate(cost({ cycle: 'yearly', billingMonth: 3, billingDay: 15 }), TODAY)).toBe('2027-03-15');
    expect(nextPaymentDate(cost({ cycle: 'yearly', billingMonth: 12, billingDay: 4 }), TODAY)).toBe('2026-12-04');
  });

  it('weekly: next matching weekday including today', () => {
    expect(nextPaymentDate(cost({ cycle: 'weekly', billingDay: 5 }), TODAY)).toBe('2026-12-04');
    expect(nextPaymentDate(cost({ cycle: 'weekly', billingDay: 1 }), TODAY)).toBe('2026-12-07');
    expect(nextPaymentDate(cost({ cycle: 'weekly', billingDay: 4 }), TODAY)).toBe('2026-12-10');
  });

  it('crosses the year boundary', () => {
    expect(nextPaymentDate(cost({ billingDay: 1 }), '2026-12-31')).toBe('2027-01-01');
  });
});

describe('occurrences', () => {
  it('counts weekday hits in a month', () => {
    expect(occurrencesInMonth(cost({ cycle: 'weekly', billingDay: 5 }), 2026, 12)).toBe(4);
    expect(occurrencesInMonth(cost({ cycle: 'weekly', billingDay: 2 }), 2026, 12)).toBe(5);
  });

  it('counts remaining hits from today', () => {
    expect(remainingOccurrencesInMonth(cost({ cycle: 'weekly', billingDay: 5 }), '2026-12-12')).toBe(2);
    expect(remainingOccurrencesInMonth(cost({ billingDay: 3 }), TODAY)).toBe(0);
    expect(remainingOccurrencesInMonth(cost({ billingDay: 31 }), '2027-02-28')).toBe(1);
  });
});

describe('summarize', () => {
  it('totals active costs only', () => {
    const s = summarize(
      [
        cost({ id: 'rent', amount: 500_000, billingDay: 25, category: 'housing' }),
        cost({ id: 'ott', amount: 17_000, billingDay: 1, category: 'subscription' }),
        cost({ id: 'car', amount: 1_200_000, cycle: 'yearly', billingMonth: 12, billingDay: 20, category: 'insurance' }),
        cost({ id: 'off', amount: 99_999, active: false }),
      ],
      TODAY,
    );
    expect(s.monthlyEquivalent).toBe(617_000);
    expect(s.yearly).toBe(7_404_000);
    expect(s.dueThisMonth).toBe(1_717_000);
    expect(s.remainingThisMonth).toBe(1_700_000);
    expect(s.activeCount).toBe(3);
    expect(s.byCategory).toEqual({ housing: 500_000, subscription: 17_000, insurance: 100_000 });
  });
});

describe('format', () => {
  it('formats KRW and D-day', () => {
    expect(formatKrw(1_234_567)).toBe('1,234,567원');
    expect(formatDday(0)).toBe('D-DAY');
    expect(formatDday(3)).toBe('D-3');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});
