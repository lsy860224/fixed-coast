import { describe, expect, it } from 'vitest';
import {
  UNASSIGNED,
  UNASSIGNED_LABEL,
  canonicalPaymentMethod,
  groupByPaymentMethod,
  listPaymentMethods,
  normalizePaymentMethod,
  paymentMethodKey,
} from './paymentMethod';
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
const TODAY = '2026-12-04';

const costs = [
  cost({ id: 'ott', amount: 17_000, paymentMethod: '신한카드' }),
  cost({ id: 'yt', amount: 14_900, paymentMethod: '신한 카드' }),
  cost({ id: 'rent', amount: 650_000, paymentMethod: '국민 자동이체' }),
  cost({ id: 'car', amount: 1_200_000, cycle: 'yearly', billingMonth: 3, paymentMethod: '신한카드' }),
  cost({ id: 'fee', amount: 180_000 }),
  cost({ id: 'off', amount: 9_900, paymentMethod: '현대카드', active: false }),
];

describe('normalize / key', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizePaymentMethod('  국민   자동이체 ')).toBe('국민 자동이체');
    expect(normalizePaymentMethod('   ')).toBeUndefined();
    expect(normalizePaymentMethod(undefined)).toBeUndefined();
  });

  it('ignores spaces and case in keys', () => {
    expect(paymentMethodKey('신한 카드')).toBe(paymentMethodKey('신한카드'));
    expect(paymentMethodKey('Toss Bank')).toBe(paymentMethodKey('tossbank'));
    expect(paymentMethodKey(undefined)).toBe(UNASSIGNED);
  });
});

describe('listPaymentMethods', () => {
  it('lists distinct methods by usage with the most common spelling', () => {
    expect(listPaymentMethods(costs)).toEqual(['신한카드', '국민 자동이체', '현대카드']);
  });
});

describe('canonicalPaymentMethod', () => {
  const known = ['신한카드', '국민 자동이체'];
  it('snaps to an existing spelling', () => {
    expect(canonicalPaymentMethod(' 신한  카드 ', known)).toBe('신한카드');
  });
  it('keeps new methods normalized', () => {
    expect(canonicalPaymentMethod('우리  체크카드', known)).toBe('우리 체크카드');
    expect(canonicalPaymentMethod('  ', known)).toBeUndefined();
  });
});

describe('groupByPaymentMethod', () => {
  const groups = groupByPaymentMethod(costs, TODAY);

  it('orders by monthly total, unassigned last', () => {
    expect(groups.map((g) => g.label)).toEqual(['국민 자동이체', '신한카드', '현대카드', UNASSIGNED_LABEL]);
  });

  it('merges spelling variants and totals active costs', () => {
    const shinhan = groups.find((g) => g.label === '신한카드')!;
    expect(shinhan.costs.map((c) => c.id)).toEqual(['ott', 'yt', 'car']);
    expect(shinhan.monthlyEquivalent).toBe(131_900);
    expect(shinhan.dueThisMonth).toBe(31_900);
    expect(shinhan.activeCount).toBe(3);
  });

  it('keeps inactive-only groups with zero totals', () => {
    const hyundai = groups.find((g) => g.label === '현대카드')!;
    expect(hyundai).toMatchObject({ monthlyEquivalent: 0, dueThisMonth: 0, activeCount: 0 });
    expect(hyundai.costs).toHaveLength(1);
  });

  it('collects costs without a method', () => {
    const none = groups.at(-1)!;
    expect(none.key).toBe(UNASSIGNED);
    expect(none.monthlyEquivalent).toBe(180_000);
  });
});
