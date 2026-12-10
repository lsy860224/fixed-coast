import { describe, expect, it } from 'vitest';
import {
  cycleForCharge,
  describeSettlement,
  dueDate,
  resolveRelativeDay,
  suggestPeriodStart,
  validateSettlement,
  withdrawalDate,
} from './settlement';
import type { CardSettlement, PaymentMethod } from './types';

/** 14일 결제: 전월 1일 ~ 전월 말일 */
const D14: CardSettlement = { paymentDay: 14, periodStart: { monthOffset: -1, day: 1 }, periodEnd: { monthOffset: -1, day: 31 } };
/** 25일 결제: 전월 12일 ~ 당월 11일 */
const D25: CardSettlement = { paymentDay: 25, periodStart: { monthOffset: -1, day: 12 }, periodEnd: { monthOffset: 0, day: 11 } };
/** 1일 결제: 전전월 18일 ~ 전월 17일 */
const D01: CardSettlement = { paymentDay: 1, periodStart: { monthOffset: -2, day: 18 }, periodEnd: { monthOffset: -1, day: 17 } };

const card = (settlement?: CardSettlement, type: PaymentMethod['type'] = 'credit'): PaymentMethod => ({
  id: 'c',
  name: '카드',
  type,
  settlement,
  createdAt: '',
  updatedAt: '',
});

describe('resolveRelativeDay', () => {
  it('applies month offset and clamps to month end', () => {
    expect(resolveRelativeDay(2027, 3, { monthOffset: -1, day: 31 })).toBe('2027-02-28');
    expect(resolveRelativeDay(2027, 1, { monthOffset: -2, day: 18 })).toBe('2026-11-18');
    expect(resolveRelativeDay(2026, 12, { monthOffset: 0, day: 11 })).toBe('2026-12-11');
  });
});

describe('cycleForCharge', () => {
  it('14일 결제 · 전월 1일~말일', () => {
    expect(cycleForCharge(D14, '2026-12-07')).toEqual({ payDate: '2027-01-14', start: '2026-12-01', end: '2026-12-31' });
    expect(cycleForCharge(D14, '2026-11-30').payDate).toBe('2026-12-14');
    expect(cycleForCharge(D14, '2027-01-31').payDate).toBe('2027-02-14');
  });

  it('25일 결제 · 전월 12일~당월 11일', () => {
    expect(cycleForCharge(D25, '2026-12-07')).toEqual({ payDate: '2026-12-25', start: '2026-11-12', end: '2026-12-11' });
    expect(cycleForCharge(D25, '2026-12-11').payDate).toBe('2026-12-25');
    expect(cycleForCharge(D25, '2026-12-12').payDate).toBe('2027-01-25');
  });

  it('1일 결제 · 전전월 18일~전월 17일', () => {
    expect(cycleForCharge(D01, '2026-12-07')).toEqual({ payDate: '2027-01-01', start: '2026-11-18', end: '2026-12-17' });
    expect(cycleForCharge(D01, '2026-12-20').payDate).toBe('2027-02-01');
  });

  it('clamps a 31st payment day in short months', () => {
    const endOfMonth: CardSettlement = { ...D14, paymentDay: 31 };
    expect(cycleForCharge(endOfMonth, '2027-01-10').payDate).toBe('2027-02-28');
  });

  it('moves charges in a gap to the next cycle', () => {
    const gap: CardSettlement = { paymentDay: 14, periodStart: { monthOffset: -1, day: 5 }, periodEnd: { monthOffset: -1, day: 31 } };
    expect(cycleForCharge(gap, '2026-12-02').payDate).toBe('2027-01-14');
  });
});

describe('withdrawalDate', () => {
  it('uses the card payment date only for credit cards with a settlement', () => {
    expect(withdrawalDate('2026-12-07', card(D14))).toBe('2027-01-14');
    expect(withdrawalDate('2026-12-07', card(undefined))).toBe('2026-12-07');
    expect(withdrawalDate('2026-12-07', card(D14, 'debit'))).toBe('2026-12-07');
    expect(withdrawalDate('2026-12-07', undefined)).toBe('2026-12-07');
  });

  it('moves card bills and bank transfers to the next business day', () => {
    // 11/20 승인 → 12/25(금, 성탄절) 결제일 → 12/28(월) 출금
    expect(dueDate('2026-11-20', card(D25))).toBe('2026-12-25');
    expect(withdrawalDate('2026-11-20', card(D25))).toBe('2026-12-28');
    // 계좌이체도 휴일이면 다음 영업일
    expect(withdrawalDate('2026-12-25', card(undefined, 'account'))).toBe('2026-12-28');
    expect(withdrawalDate('2027-01-31', card(undefined, 'account'))).toBe('2027-02-01');
  });

  it('keeps instant payments on the charge date even on holidays', () => {
    expect(withdrawalDate('2026-12-25', card(undefined, 'debit'))).toBe('2026-12-25');
    expect(withdrawalDate('2026-12-25', card(undefined, 'other'))).toBe('2026-12-25');
    // 정산 미설정 신용카드는 승인일 그대로
    expect(withdrawalDate('2026-12-26', card(undefined))).toBe('2026-12-26');
  });
});

describe('suggestPeriodStart', () => {
  it('starts the day after the previous cycle ends', () => {
    expect(suggestPeriodStart({ monthOffset: 0, day: 11 })).toEqual({ monthOffset: -1, day: 12 });
    expect(suggestPeriodStart({ monthOffset: -1, day: 31 })).toEqual({ monthOffset: -1, day: 1 });
    expect(suggestPeriodStart({ monthOffset: -1, day: 17 })).toEqual({ monthOffset: -2, day: 18 });
  });
});

describe('validateSettlement', () => {
  it('accepts common card schedules', () => {
    expect(validateSettlement(D14)).toEqual([]);
    expect(validateSettlement(D25)).toEqual([]);
    expect(validateSettlement(D01)).toEqual([]);
  });

  it('flags a period ending after the payment day', () => {
    const late: CardSettlement = { paymentDay: 10, periodStart: { monthOffset: 0, day: 1 }, periodEnd: { monthOffset: 0, day: 31 } };
    expect(validateSettlement(late)).toContain('이용기간이 결제일 전에 끝나야 해요.');
  });

  it('flags gaps and overlaps between cycles', () => {
    const gap: CardSettlement = { ...D14, periodStart: { monthOffset: -1, day: 5 } };
    const overlap: CardSettlement = { ...D25, periodStart: { monthOffset: -1, day: 1 } };
    expect(validateSettlement(gap)).toContain('이전 회차와 이용기간 사이에 빈 날짜가 있어요.');
    expect(validateSettlement(overlap)).toContain('이전 회차와 이용기간이 겹쳐요.');
  });
});

describe('describeSettlement', () => {
  it('reads like a card statement', () => {
    expect(describeSettlement(D25)).toBe('매월 25일 결제 · 전월 12일 ~ 당월 11일');
    expect(describeSettlement(D14)).toBe('매월 14일 결제 · 전월 1일 ~ 전월 말일');
  });
});
