import { describe, expect, it } from 'vitest';
import {
  UNASSIGNED,
  UNASSIGNED_LABEL,
  findMethodByName,
  groupByPaymentMethod,
  guessMethodType,
  normalizePaymentMethod,
  paymentMethodKey,
  sortMethodsByUsage,
} from './paymentMethod';
import type { FixedCost, PaymentMethod } from './types';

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
const method = (id: string, name: string, over: Partial<PaymentMethod> = {}): PaymentMethod => ({
  id,
  name,
  type: 'other',
  createdAt: '',
  updatedAt: '',
  ...over,
});
const TODAY = '2026-12-04';

const shinhan = method('s', '신한카드', {
  type: 'credit',
  settlement: { paymentDay: 14, periodStart: { monthOffset: -1, day: 1 }, periodEnd: { monthOffset: -1, day: 31 } },
});
const kb = method('k', '국민 자동이체', { type: 'account' });
const hyundai = method('h', '현대카드', { type: 'credit' });
const unused = method('u', '안 쓰는 카드', { type: 'credit' });
const methods = [shinhan, kb, hyundai, unused];

const costs = [
  cost({ id: 'ott', amount: 17_000, billingDay: 7, paymentMethodId: 's' }),
  cost({ id: 'yt', amount: 14_900, billingDay: 2, paymentMethodId: 's' }),
  cost({ id: 'rent', amount: 650_000, billingDay: 25, paymentMethodId: 'k' }),
  cost({ id: 'car', amount: 1_200_000, cycle: 'yearly', billingMonth: 3, paymentMethodId: 's' }),
  cost({ id: 'fee', amount: 180_000, billingDay: 10 }),
  cost({ id: 'off', amount: 9_900, paymentMethodId: 'h', active: false }),
];

describe('names', () => {
  it('normalizes and compares names ignoring spaces and case', () => {
    expect(normalizePaymentMethod('  국민   자동이체 ')).toBe('국민 자동이체');
    expect(normalizePaymentMethod('   ')).toBeUndefined();
    expect(paymentMethodKey('Toss Bank')).toBe(paymentMethodKey('tossbank'));
    expect(findMethodByName(methods, ' 신한  카드')?.id).toBe('s');
    expect(findMethodByName(methods, '우리카드')).toBeUndefined();
    expect(findMethodByName(methods, '')).toBeUndefined();
  });

  it('guesses the type from the name', () => {
    expect(guessMethodType('신한카드')).toBe('credit');
    expect(guessMethodType('국민 체크카드')).toBe('debit');
    expect(guessMethodType('국민 자동이체')).toBe('account');
    expect(guessMethodType('현금')).toBe('other');
  });
});

describe('sortMethodsByUsage', () => {
  it('orders by number of costs, then name', () => {
    expect(sortMethodsByUsage(methods, costs).map((m) => m.id)).toEqual(['s', 'k', 'h', 'u']);
  });
});

describe('groupByPaymentMethod', () => {
  const groups = groupByPaymentMethod(costs, methods, TODAY);

  it('orders by monthly total, unassigned last, skips unused methods', () => {
    expect(groups.map((g) => g.label)).toEqual(['국민 자동이체', '신한카드', '현대카드', UNASSIGNED_LABEL]);
  });

  it('totals monthly equivalent and this month withdrawals by card payment date', () => {
    const s = groups.find((g) => g.key === 's')!;
    expect(s.costs.map((c) => c.id)).toEqual(['ott', 'yt', 'car']);
    expect(s.monthlyEquivalent).toBe(17_000 + 14_900 + 100_000);
    // 12/14 출금 = 11월 이용분 (OTT 11/7, 유튜브 11/2)
    expect(s.dueThisMonth).toBe(31_900);
    expect(s.activeCount).toBe(3);
  });

  it('keeps inactive-only groups with zero totals and collects unassigned costs', () => {
    expect(groups.find((g) => g.key === 'h')).toMatchObject({ monthlyEquivalent: 0, dueThisMonth: 0, activeCount: 0 });
    const none = groups.at(-1)!;
    expect(none.key).toBe(UNASSIGNED);
    expect(none.dueThisMonth).toBe(180_000);
  });
});
