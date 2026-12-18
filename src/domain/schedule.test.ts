import { describe, expect, it } from 'vitest';
import { chargesWithdrawnBetween, summarize, withdrawalSchedule } from './schedule';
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
const method = (over: Partial<PaymentMethod>): PaymentMethod => ({
  id: 'm',
  name: 'm',
  type: 'other',
  createdAt: '',
  updatedAt: '',
  ...over,
});

// 2026-12-04 = 금요일
const TODAY = '2026-12-04';

const cardA = method({
  id: 'A',
  name: 'A카드',
  type: 'credit',
  settlement: { paymentDay: 14, periodStart: { monthOffset: -1, day: 1 }, periodEnd: { monthOffset: -1, day: 31 } },
});
const bank = method({ id: 'B', name: '자동이체', type: 'account' });
const methods = [cardA, bank];

const costs = [
  cost({ id: 'rent', amount: 650_000, billingDay: 25, category: 'housing', paymentMethodId: 'B' }),
  cost({ id: 'ott', amount: 17_000, billingDay: 7, category: 'subscription', paymentMethodId: 'A' }),
  cost({ id: 'phone', amount: 69_000, billingDay: 5, category: 'telecom', paymentMethodId: 'A' }),
  cost({ id: 'car', amount: 1_200_000, cycle: 'yearly', billingMonth: 3, billingDay: 15, category: 'insurance', paymentMethodId: 'A' }),
  cost({ id: 'off', amount: 99_999, paymentMethodId: 'A', active: false }),
];

describe('summarize', () => {
  it('keeps saving out of the fixed-cost total but in this month’s withdrawals', () => {
    const s = summarize(
      [cost({ id: 'r', amount: 100_000, billingDay: 10 }), cost({ id: 's', amount: 500_000, billingDay: 26, category: 'saving' })],
      [],
      TODAY,
    );
    expect(s.monthlyEquivalent).toBe(100_000);
    expect(s.savingMonthly).toBe(500_000);
    expect(s.byCategory).toEqual({ etc: 100_000 });
    expect(s.dueThisMonth).toBe(600_000);
  });


  it('without card settlements, withdrawals equal charge dates', () => {
    const s = summarize(
      [
        cost({ id: 'rent', amount: 500_000, billingDay: 25, category: 'housing' }),
        cost({ id: 'ott', amount: 17_000, billingDay: 1, category: 'subscription' }),
        cost({ id: 'car', amount: 1_200_000, cycle: 'yearly', billingMonth: 12, billingDay: 20, category: 'insurance' }),
        cost({ id: 'off', amount: 99_999, active: false }),
      ],
      [],
      TODAY,
    );
    expect(s.monthlyEquivalent).toBe(617_000);
    expect(s.yearly).toBe(7_404_000);
    expect(s.dueThisMonth).toBe(1_717_000);
    expect(s.remainingThisMonth).toBe(1_700_000);
    expect(s.activeCount).toBe(3);
    expect(s.byCategory).toEqual({ housing: 500_000, subscription: 17_000, insurance: 100_000 });
  });

  it('counts card charges on the card payment date', () => {
    const s = summarize(costs, methods, TODAY);
    // 12월 출금 = 월세 12/25(성탄절 → 12/28) + A카드 12/14(11월 이용분: 휴대폰 11/5 + OTT 11/7)
    expect(s.dueThisMonth).toBe(650_000 + 69_000 + 17_000);
    expect(s.remainingThisMonth).toBe(650_000 + 69_000 + 17_000);
    // 12/15 이후엔 카드 대금이 이미 나갔다
    expect(summarize(costs, methods, '2026-12-15').remainingThisMonth).toBe(650_000);
  });
});

describe('chargesWithdrawnBetween', () => {
  it('maps charges to withdrawal dates', () => {
    const list = chargesWithdrawnBetween(costs, methods, '2026-12-01', '2026-12-31');
    expect(list.map((c) => [c.cost.id, c.chargeDate, c.withdrawalDate])).toEqual([
      ['phone', '2026-11-05', '2026-12-14'],
      ['ott', '2026-11-07', '2026-12-14'],
      ['rent', '2026-12-25', '2026-12-28'],
    ]);
    expect(list[2]).toMatchObject({ dueDate: '2026-12-25', withdrawalDate: '2026-12-28' });
  });

  it('counts a transfer pushed into next month by holidays in that month', () => {
    const rent = [cost({ id: 'rent', amount: 500_000, billingDay: 31, paymentMethodId: 'B' })];
    // 2027-01-31(일) → 2/1(월) 출금
    expect(chargesWithdrawnBetween(rent, methods, '2027-01-01', '2027-01-31')).toEqual([]);
    expect(chargesWithdrawnBetween(rent, methods, '2027-02-01', '2027-02-28').map((c) => c.withdrawalDate)).toEqual(['2027-02-01']);
    // 2/28(일) → 3/1(삼일절) → 3/2 출금이라 3월에 잡힌다
    expect(chargesWithdrawnBetween(rent, methods, '2027-03-01', '2027-03-31').map((c) => c.withdrawalDate)).toEqual(['2027-03-02', '2027-03-31']);
  });

  it('finds yearly card charges paid next month', () => {
    const list = chargesWithdrawnBetween(costs, methods, '2027-04-01', '2027-04-30');
    expect(list.find((c) => c.cost.id === 'car')).toMatchObject({ chargeDate: '2027-03-15', withdrawalDate: '2027-04-14' });
  });
});

describe('withdrawalSchedule', () => {
  it('groups card charges per settlement and keeps direct debits separate', () => {
    const events = withdrawalSchedule(costs, methods, TODAY, '2027-01-31');
    expect(events.map((e) => [e.date, e.method?.name, e.total, e.charges.length])).toEqual([
      ['2026-12-14', 'A카드', 86_000, 2],
      ['2026-12-28', '자동이체', 650_000, 1],
      ['2027-01-14', 'A카드', 86_000, 2],
      ['2027-01-25', '자동이체', 650_000, 1],
    ]);
    expect(events[0]!.cycle).toEqual({ payDate: '2026-12-14', start: '2026-11-01', end: '2026-11-30' });
    expect(events[1]!.cycle).toBeUndefined();
    expect(events[1]!.dueDate).toBe('2026-12-25');
  });

  it('keys card bills by the nominal payment date even when the withdrawal moves', () => {
    const cardC = method({
      id: 'C',
      name: 'C카드',
      type: 'credit',
      settlement: { paymentDay: 25, periodStart: { monthOffset: -1, day: 12 }, periodEnd: { monthOffset: 0, day: 11 } },
    });
    const list = [cost({ id: 'a', amount: 1_000, billingDay: 20, paymentMethodId: 'C' }), cost({ id: 'b', amount: 2_000, billingDay: 5, paymentMethodId: 'C' })];
    const [ev] = withdrawalSchedule(list, [cardC], '2026-12-01', '2026-12-31');
    expect(ev).toMatchObject({ date: '2026-12-28', dueDate: '2026-12-25', total: 3_000 });
  });
});
