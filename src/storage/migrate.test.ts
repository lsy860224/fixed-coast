import { describe, expect, it } from 'vitest';
import { migrate, sanitizeCost } from './migrate';

describe('migrate', () => {
  it('returns empty data for garbage', () => {
    expect(migrate(null)).toEqual({ version: 1, costs: [] });
    expect(migrate({ costs: 'nope' })).toEqual({ version: 1, costs: [] });
  });

  it('drops broken entries and keeps valid ones', () => {
    const data = migrate({
      version: 1,
      costs: [
        { id: 'a', name: '월세', amount: 500000, cycle: 'monthly', billingDay: 25, category: 'housing' },
        { id: 'b', name: '금액없음', cycle: 'monthly', billingDay: 1 },
        { id: 'c', name: '요일오류', amount: 1000, cycle: 'weekly', billingDay: 9 },
      ],
    });
    expect(data.costs.map((c) => c.id)).toEqual(['a']);
  });
});

describe('sanitizeCost', () => {
  it('fills defaults', () => {
    const c = sanitizeCost({ id: 'y', name: '자동차보험', amount: 900000, cycle: 'yearly', billingDay: 10, category: '??' });
    expect(c).toMatchObject({ billingMonth: 1, category: 'etc', active: true });
  });

  it('drops billingMonth for non-yearly cycles', () => {
    const c = sanitizeCost({ id: 'm', name: '통신', amount: 50000, cycle: 'monthly', billingDay: 5, billingMonth: 3 });
    expect(c?.billingMonth).toBeUndefined();
  });
});
