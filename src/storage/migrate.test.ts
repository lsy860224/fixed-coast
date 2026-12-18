import { describe, expect, it } from 'vitest';
import { migrate, sanitizeCost, sanitizeMethod } from './migrate';

describe('migrate', () => {
  const EMPTY_V3 = { version: 3, costs: [], paymentMethods: [], incomes: [], extraIncomes: [], spends: [] };

  it('returns empty v3 data for garbage', () => {
    expect(migrate(null)).toEqual(EMPTY_V3);
    expect(migrate({ version: 2, costs: 'nope' })).toEqual(EMPTY_V3);
  });

  it('v2 → v3: keeps costs and methods, starts with no income, spending or budget', () => {
    const v2 = {
      version: 2,
      paymentMethods: [{ id: 'm1', name: 'A카드', type: 'credit', createdAt: 'x', updatedAt: 'x' }],
      costs: [{ id: 'a', name: 'OTT', amount: 1000, cycle: 'monthly', billingDay: 1, category: 'subscription', paymentMethodId: 'm1', active: true, createdAt: 'x', updatedAt: 'x' }],
    };
    const data = migrate(v2);
    expect(data).toEqual({ ...EMPTY_V3, costs: [{ ...v2.costs[0], memo: undefined, billingMonth: undefined }], paymentMethods: [{ ...v2.paymentMethods[0], settlement: undefined, memo: undefined }] });
    expect(data.budget).toBeUndefined();
  });

  it('v3: sanitizes incomes, spending and budget settings', () => {
    const data = migrate({
      version: 3,
      paymentMethods: [{ id: 'm1', name: 'A카드', type: 'credit' }],
      costs: [{ id: 'sv', name: '적금', amount: 500000, cycle: 'monthly', billingDay: 26, category: 'saving' }],
      incomes: [
        { id: 'i1', name: '급여', amount: 3500000, day: 25, holidayRule: 'before', primary: false },
        { id: 'i2', name: '부업', amount: 300000, day: 10, holidayRule: 'weird', primary: false },
        { id: 'bad', amount: -1, day: 40 },
      ],
      extraIncomes: [{ id: 'x', date: '2027-01-10', amount: 100000 }, { id: 'y', date: 'soon', amount: 1 }],
      spends: [
        { id: 's1', date: '2026-12-24', amount: 12000, paymentMethodId: 'm1' },
        { id: 's2', date: '2026-12-25', amount: -3000, paymentMethodId: 'gone', fromBuffer: true },
        { id: 's3', date: '2026/12/25', amount: 1 },
        { id: 's4', date: '2026-12-25', amount: 1.5 },
      ],
      budget: { period: 'calendar', weekStartsOn: 0, bufferPercent: 50, surplus: 'carry', startedOn: '2026-12-18' },
    });
    expect(data.costs[0]!.category).toBe('saving');
    expect(data.incomes.map((i) => [i.id, i.primary, i.holidayRule])).toEqual([
      ['i1', true, 'before'],
      ['i2', false, 'before'],
    ]);
    expect(data.extraIncomes.map((e) => e.id)).toEqual(['x']);
    expect(data.spends.map((s) => [s.id, s.amount, s.paymentMethodId, s.fromBuffer])).toEqual([
      ['s1', 12000, 'm1', undefined],
      ['s2', -3000, undefined, true],
    ]);
    expect(data.budget).toEqual({ period: 'calendar', weekStartsOn: 0, bufferPercent: 5, surplus: 'carry', startedOn: '2026-12-18' });
    expect(migrate({ version: 3, budget: { period: 'income' } }).budget).toBeUndefined();
  });

  it('v1 → v3: turns free-text payment methods into entities', () => {
    const data = migrate({
      version: 1,
      costs: [
        { id: 'a', name: '넷플릭스', amount: 17000, cycle: 'monthly', billingDay: 7, paymentMethod: '신한카드' },
        { id: 'b', name: '유튜브', amount: 14900, cycle: 'monthly', billingDay: 2, paymentMethod: '신한 카드 ' },
        { id: 'c', name: '월세', amount: 650000, cycle: 'monthly', billingDay: 25, paymentMethod: '국민 자동이체' },
        { id: 'd', name: '관리비', amount: 180000, cycle: 'monthly', billingDay: 10 },
        { id: 'e', name: '금액없음', cycle: 'monthly', billingDay: 1, paymentMethod: '현대카드' },
      ],
    });
    expect(data.version).toBe(3);
    expect(data.paymentMethods.map((m) => [m.name, m.type, m.settlement])).toEqual([
      ['신한카드', 'credit', undefined],
      ['국민 자동이체', 'account', undefined],
    ]);
    const idOf = (name: string) => data.paymentMethods.find((m) => m.name === name)!.id;
    expect(data.costs.map((c) => [c.id, c.paymentMethodId])).toEqual([
      ['a', idOf('신한카드')],
      ['b', idOf('신한카드')],
      ['c', idOf('국민 자동이체')],
      ['d', undefined],
    ]);
    expect(data.costs[0]).not.toHaveProperty('paymentMethod');
  });

  it('v2: drops links to missing payment methods', () => {
    const data = migrate({
      version: 2,
      paymentMethods: [{ id: 'm1', name: 'A카드', type: 'credit' }],
      costs: [
        { id: 'a', name: 'OTT', amount: 1000, cycle: 'monthly', billingDay: 1, paymentMethodId: 'm1' },
        { id: 'b', name: '통신', amount: 1000, cycle: 'monthly', billingDay: 1, paymentMethodId: 'gone' },
      ],
    });
    expect(data.costs.map((c) => c.paymentMethodId)).toEqual(['m1', undefined]);
  });
});

describe('sanitizeMethod', () => {
  const settlement = { paymentDay: 25, periodStart: { monthOffset: -1, day: 12 }, periodEnd: { monthOffset: 0, day: 11 } };

  it('keeps a valid credit card settlement', () => {
    expect(sanitizeMethod({ id: 'x', name: ' A  카드 ', type: 'credit', settlement })).toMatchObject({
      name: 'A 카드',
      settlement,
    });
  });

  it('drops settlement for non-credit types and invalid settlements', () => {
    expect(sanitizeMethod({ id: 'x', name: '체크', type: 'debit', settlement })?.settlement).toBeUndefined();
    const bad = { ...settlement, periodEnd: { monthOffset: 2, day: 11 } };
    expect(sanitizeMethod({ id: 'x', name: 'A카드', type: 'credit', settlement: bad })?.settlement).toBeUndefined();
  });

  it('falls back to other for unknown types and rejects nameless methods', () => {
    expect(sanitizeMethod({ id: 'x', name: '현금', type: '??' })?.type).toBe('other');
    expect(sanitizeMethod({ id: 'x', name: '  ' })).toBeNull();
  });
});

describe('sanitizeCost', () => {
  it('fills defaults', () => {
    const c = sanitizeCost({ id: 'y', name: '자동차보험', amount: 900000, cycle: 'yearly', billingDay: 10, category: '??' });
    expect(c).toMatchObject({ billingMonth: 1, category: 'etc', active: true });
  });

  it('drops billingMonth for non-yearly cycles and invalid weekdays', () => {
    expect(sanitizeCost({ id: 'm', name: '통신', amount: 50000, cycle: 'monthly', billingDay: 5, billingMonth: 3 })?.billingMonth).toBeUndefined();
    expect(sanitizeCost({ id: 'w', name: '주간', amount: 1000, cycle: 'weekly', billingDay: 9 })).toBeNull();
  });
});
