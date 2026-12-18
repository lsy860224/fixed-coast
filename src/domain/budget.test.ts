import { describe, expect, it } from 'vitest';
import { budgetStatus, incomeDate, periodFor, primaryIncome, spendsBetween, weekEndOf, type BudgetInput } from './budget';
import { prevBusinessDay } from './holidays';
import type { BudgetSettings, FixedCost, Income, SpendEntry } from './types';

const T = '';
const income = (over: Partial<Income> = {}): Income => ({
  id: 'i1',
  name: '급여',
  amount: 3_500_000,
  day: 25,
  holidayRule: 'before',
  primary: true,
  active: true,
  createdAt: T,
  updatedAt: T,
  ...over,
});
const cost = (over: Partial<FixedCost>): FixedCost => ({
  id: 'c',
  name: 'c',
  amount: 0,
  cycle: 'monthly',
  billingDay: 1,
  category: 'etc',
  active: true,
  createdAt: T,
  updatedAt: T,
  ...over,
});
let seq = 0;
const spend = (date: string, amount: number, over: Partial<SpendEntry> = {}): SpendEntry => ({
  id: `s${++seq}`,
  date,
  amount,
  createdAt: `2026-01-01T00:00:${String(seq).padStart(2, '0')}Z`,
  updatedAt: T,
  ...over,
});
const settings = (over: Partial<BudgetSettings> = {}): BudgetSettings => ({
  period: 'income',
  weekStartsOn: 1,
  bufferPercent: 5,
  surplus: 'save',
  startedOn: '2026-12-24',
  ...over,
});

/** 설계 문서 예시: 수입 350만 원(25일), 고정비 월 120만 원, 저축 50만 원, 완충 5% */
const input = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  costs: [
    cost({ id: 'rent', amount: 1_000_000, category: 'housing' }),
    cost({ id: 'ins', amount: 2_400_000, cycle: 'yearly', billingMonth: 3, category: 'insurance' }), // 월 20만
    cost({ id: 'save', amount: 500_000, billingDay: 26, category: 'saving' }),
    cost({ id: 'off', amount: 999_999, active: false }),
  ],
  incomes: [income()],
  extraIncomes: [],
  spends: [],
  settings: settings(),
  ...over,
});

describe('prevBusinessDay / incomeDate', () => {
  it('moves back over weekends and holidays', () => {
    expect(prevBusinessDay('2026-12-25')).toBe('2026-12-24'); // 성탄절(금)
    expect(prevBusinessDay('2026-12-27')).toBe('2026-12-24'); // 일 → 토 → 성탄절 → 목
    expect(prevBusinessDay('2026-12-23')).toBe('2026-12-23');
  });

  it('applies the holiday rule of each income', () => {
    expect(incomeDate(income(), 2026, 12)).toBe('2026-12-24');
    expect(incomeDate(income({ holidayRule: 'after' }), 2026, 12)).toBe('2026-12-28');
    expect(incomeDate(income({ holidayRule: 'none' }), 2026, 12)).toBe('2026-12-25');
    expect(incomeDate(income({ day: 31, holidayRule: 'none' }), 2027, 2)).toBe('2027-02-28');
  });
});

describe('primaryIncome', () => {
  it('uses the primary active income, else the first active one', () => {
    const a = income({ id: 'a', primary: false });
    const b = income({ id: 'b', primary: true });
    expect(primaryIncome([a, b])?.id).toBe('b');
    expect(primaryIncome([a, { ...b, active: false }])?.id).toBe('a');
    expect(primaryIncome([])).toBeUndefined();
  });
});

describe('periodFor', () => {
  it('runs from the real pay day to the day before the next one', () => {
    // 12/25 성탄절 → 12/24(목) 지급, 다음은 1/25(월)
    expect(periodFor([income()], settings(), '2026-12-24')).toEqual({ start: '2026-12-24', end: '2027-01-24', days: 32 });
    expect(periodFor([income()], settings(), '2027-01-24')).toEqual({ start: '2026-12-24', end: '2027-01-24', days: 32 });
    expect(periodFor([income()], settings(), '2026-12-23').end).toBe('2026-12-23');
    expect(periodFor([income()], settings(), '2027-01-25').start).toBe('2027-01-25');
  });

  it('handles the last day of the month', () => {
    const last = income({ day: 31, holidayRule: 'none' });
    expect(periodFor([last], settings(), '2027-02-10')).toEqual({ start: '2027-01-31', end: '2027-02-27', days: 28 });
    expect(periodFor([last], settings(), '2027-02-28').start).toBe('2027-02-28');
  });

  it('uses the calendar month when asked or when there is no income', () => {
    expect(periodFor([income()], settings({ period: 'calendar' }), '2027-02-10')).toEqual({
      start: '2027-02-01',
      end: '2027-02-28',
      days: 28,
    });
    expect(periodFor([], settings(), '2026-12-10').start).toBe('2026-12-01');
  });
});

describe('weekEndOf', () => {
  it('finds the last day of the week', () => {
    expect(weekEndOf('2026-12-24', 1)).toBe('2026-12-27'); // 목 → 일
    expect(weekEndOf('2026-12-27', 1)).toBe('2026-12-27');
    expect(weekEndOf('2026-12-24', 0)).toBe('2026-12-26'); // 일요일 시작 → 토
  });
});

describe('budgetStatus', () => {
  it('matches the design example', () => {
    const s = budgetStatus(input(), '2026-12-24');
    expect(s).toMatchObject({
      start: '2026-12-24',
      end: '2027-01-24',
      days: 32,
      income: 3_500_000,
      fixed: 1_200_000,
      saving: 500_000,
      buffer: 90_000,
      living: 1_710_000,
      available: 1_710_000,
      currentWeek: 0,
    });
    expect(s.weeks.map((w) => [w.start, w.end, w.base])).toEqual([
      ['2026-12-24', '2026-12-27', 213_750],
      ['2026-12-28', '2027-01-03', 374_062],
      ['2027-01-04', '2027-01-10', 374_063],
      ['2027-01-11', '2027-01-17', 374_062],
      ['2027-01-18', '2027-01-24', 374_063],
    ]);
    expect(s.weeks.reduce((a, w) => a + w.base, 0)).toBe(s.living);
    expect(s.weeks[0]!.perDayLeft).toBe(Math.floor(213_750 / 4));
  });

  it('week budgets always add up to the living budget (period 24–38 days with holiday shifts)', () => {
    for (const day of [1, 9, 15, 25, 28, 31]) {
      for (const rule of ['before', 'after', 'none'] as const) {
        for (const date of ['2026-12-10', '2027-02-15', '2027-09-20']) {
          const s = budgetStatus(input({ incomes: [income({ day, holidayRule: rule })], settings: settings({ startedOn: '2020-01-01' }) }), date);
          expect(s.weeks.reduce((a, w) => a + w.base, 0)).toBe(s.living);
          expect(s.days).toBeGreaterThanOrEqual(24);
          expect(s.days).toBeLessThanOrEqual(38);
        }
      }
    }
  });

  it('splits weeks on Sunday when asked', () => {
    const s = budgetStatus(input({ settings: settings({ weekStartsOn: 0 }) }), '2026-12-24');
    expect(s.weeks[0]).toMatchObject({ start: '2026-12-24', end: '2026-12-26', base: Math.floor((1_710_000 * 3) / 32) });
  });

  it('takes overspending out of the next weeks, chaining when it is larger', () => {
    const s = budgetStatus(
      input({ spends: [spend('2026-12-26', 213_750 + 300_000), spend('2026-12-30', 100_000)] }),
      '2027-01-05',
    );
    const [w1, w2, w3] = s.weeks;
    expect(w1).toMatchObject({ limit: 213_750, remaining: -300_000, closed: true });
    expect(w2).toMatchObject({ carryIn: -300_000, limit: 74_062, spent: 100_000, remaining: -25_938, closed: true });
    expect(w3).toMatchObject({ carryIn: -25_938, limit: 374_063 - 25_938, spent: 0 });
    expect(s.currentWeek).toBe(2);
    expect(s.saved).toBe(0);
  });

  it('keeps leftovers of finished weeks as saved money, not next week’s limit', () => {
    const s = budgetStatus(input({ spends: [spend('2026-12-24', 200_000)] }), '2026-12-29');
    expect(s.weeks[0]!.remaining).toBe(13_750);
    expect(s.weeks[1]!.carryIn).toBe(0);
    expect(s.saved).toBe(13_750);
    // 이번 주에 남은 돈은 주가 끝나야 아낀 돈이 된다
    expect(budgetStatus(input({ spends: [spend('2026-12-24', 200_000)] }), '2026-12-26').saved).toBe(0);
  });

  it('can carry leftovers to the next week instead', () => {
    const s = budgetStatus(input({ spends: [spend('2026-12-24', 200_000)], settings: settings({ surplus: 'carry' }) }), '2026-12-29');
    expect(s.weeks[1]!.carryIn).toBe(13_750);
    expect(s.saved).toBe(0);
  });

  it('counts refunds as negative spending', () => {
    const s = budgetStatus(input({ spends: [spend('2026-12-24', 50_000), spend('2026-12-25', -20_000)] }), '2026-12-25');
    expect(s.weeks[0]!.spent).toBe(30_000);
  });

  it('pays big one-offs from the buffer, then from the week', () => {
    const s = budgetStatus(
      input({
        spends: [
          spend('2026-12-24', 60_000, { fromBuffer: true }),
          spend('2026-12-29', 50_000, { fromBuffer: true }), // 완충 3만 남음 → 2만은 주 한도에서
          spend('2026-12-30', -10_000, { fromBuffer: true }), // 환불은 완충으로 돌아간다
        ],
      }),
      '2026-12-30',
    );
    expect(s.weeks[0]!.spent).toBe(0);
    expect(s.weeks[1]!.spent).toBe(20_000);
    expect(s.bufferUsed).toBe(80_000);
    expect(s.bufferLeft).toBe(10_000);
  });

  it('starts mid-period with only the days left', () => {
    const s = budgetStatus(input({ settings: settings({ startedOn: '2027-01-06' }), spends: [spend('2027-01-02', 999_999)] }), '2027-01-06');
    expect(s.effectiveStart).toBe('2027-01-06');
    expect(s.weeks[0]).toMatchObject({ start: '2027-01-06', end: '2027-01-10' });
    expect(s.weeks[0]!.spent).toBe(0); // 시작 전 지출은 계산 제외
    expect(s.available).toBe(1_710_000 - Math.floor((1_710_000 * 13) / 32));
    expect(s.weeks.reduce((a, w) => a + w.base, 0)).toBe(s.available);
    expect(s.buffer).toBe(Math.round((90_000 * 19) / 32));
  });

  it('covers last-week overspending from the buffer, then carries the rest into the next period', () => {
    const s = budgetStatus(input({ spends: [spend('2027-01-20', 374_063 + 150_000)] }), '2027-01-27');
    expect(s.start).toBe('2027-01-25');
    expect(s.carryIn).toBe(-60_000);
    expect(s.weeks[0]).toMatchObject({ start: '2027-01-25', carryIn: -60_000 });
  });

  it('adds one-off incomes inside the period', () => {
    const s = budgetStatus(
      input({ extraIncomes: [{ id: 'x', date: '2027-01-10', amount: 1_000_000, createdAt: T }, { id: 'y', date: '2027-02-10', amount: 5, createdAt: T }] }),
      '2026-12-24',
    );
    expect(s.income).toBe(4_500_000);
  });

  it('adds every monthly income once per period', () => {
    const s = budgetStatus(input({ incomes: [income(), income({ id: 'i2', amount: 2_000_000, day: 10, primary: false })] }), '2026-12-24');
    expect(s.income).toBe(5_500_000);
  });

  it('reports a shortfall when fixed costs and saving exceed income', () => {
    const s = budgetStatus(input({ incomes: [income({ amount: 1_500_000 })] }), '2026-12-24');
    expect(s.living).toBe(0);
    expect(s.shortfall).toBe(200_000);
    expect(s.weeks.every((w) => w.base === 0)).toBe(true);
  });
});

describe('spendsBetween', () => {
  it('lists spending in range, newest first', () => {
    const a = spend('2026-12-24', 1);
    const b = spend('2026-12-26', 2);
    const c = spend('2026-12-28', 3);
    expect(spendsBetween([a, b, c], '2026-12-24', '2026-12-27').map((s) => s.amount)).toEqual([2, 1]);
  });
});
