import { describe, expect, it } from 'vitest';
import { migrate, sanitizeCost, sanitizeMethod } from './migrate';

describe('migrate', () => {
  it('returns empty v2 data for garbage', () => {
    expect(migrate(null)).toEqual({ version: 2, costs: [], paymentMethods: [] });
    expect(migrate({ version: 2, costs: 'nope' })).toEqual({ version: 2, costs: [], paymentMethods: [] });
  });

  it('v1 → v2: turns free-text payment methods into entities', () => {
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
    expect(data.version).toBe(2);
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
