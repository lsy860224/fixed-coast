import { addDays, addMonths, clampDay, parseIso, toIsoDate, type IsoDate } from './calc';
import { nextBusinessDay } from './holidays';
import type { CardSettlement, PaymentMethod, RelativeDay } from './types';

/** 정산 한 회차: payDate에 start~end 이용분이 출금된다 */
export interface SettlementCycle {
  payDate: IsoDate;
  start: IsoDate;
  end: IsoDate;
}

export const MONTH_OFFSET_LABEL: Record<number, string> = { [-2]: '전전월', [-1]: '전월', 0: '당월' };

/** 결제월(y, m) 기준 상대 날짜를 실제 날짜로. 말일(31)이나 없는 날짜는 그 달 말일로 당긴다. */
export function resolveRelativeDay(y: number, m: number, rd: RelativeDay): IsoDate {
  const t = addMonths(y, m, rd.monthOffset);
  return toIsoDate(t.y, t.m, clampDay(t.y, t.m, rd.day));
}

/** 결제일이 (y, m)월에 있는 회차 */
export function cycleOfPaymentMonth(s: CardSettlement, y: number, m: number): SettlementCycle {
  return {
    payDate: toIsoDate(y, m, clampDay(y, m, s.paymentDay)),
    start: resolveRelativeDay(y, m, s.periodStart),
    end: resolveRelativeDay(y, m, s.periodEnd),
  };
}

/**
 * 승인일이 속하는 회차. 이용기간에 빈 날이 있으면(설정 실수) 그 뒤 첫 회차로 넘긴다.
 * 이용기간은 결제월 기준 최대 2개월 전부터라서 승인월~승인월+3 안에서 찾으면 된다.
 */
export function cycleForCharge(s: CardSettlement, charge: IsoDate): SettlementCycle {
  const { y, m } = parseIso(charge);
  let fallback: SettlementCycle | undefined;
  for (let i = 0; i <= 3; i++) {
    const t = addMonths(y, m, i);
    const c = cycleOfPaymentMonth(s, t.y, t.m);
    if (c.start <= charge && charge <= c.end) return c;
    if (!fallback && c.end >= charge) fallback = c;
  }
  if (fallback) return fallback;
  const t = addMonths(y, m, 1);
  return cycleOfPaymentMonth(s, t.y, t.m);
}

/** 신용카드 중 정산 일정이 설정된 경우만 true */
export function hasSettlement(method: PaymentMethod | undefined): method is PaymentMethod & { settlement: CardSettlement } {
  return method?.type === 'credit' && !!method.settlement;
}

/**
 * 주말·공휴일이면 다음 영업일로 미뤄지는 출금인가.
 * 카드 대금(정산 일정 있는 신용카드)과 계좌이체(자동이체)만 해당한다.
 * 체크카드·기타·정산 미설정 카드는 승인 즉시 나가므로 주말에도 그날이다.
 */
export function shiftsToBusinessDay(method: PaymentMethod | undefined): boolean {
  return hasSettlement(method) || method?.type === 'account';
}

/** 승인(결제)일 → 원래 출금 예정일 (휴일 조정 전: 카드 결제일 또는 승인일) */
export function dueDate(charge: IsoDate, method: PaymentMethod | undefined): IsoDate {
  return hasSettlement(method) ? cycleForCharge(method.settlement, charge).payDate : charge;
}

/** 예정일 → 실제 출금일 (해당 결제수단이면 주말·공휴일을 건너뛴다) */
export function adjustForHoliday(due: IsoDate, method: PaymentMethod | undefined): IsoDate {
  return shiftsToBusinessDay(method) ? nextBusinessDay(due) : due;
}

/** 승인(결제)일 → 실제 통장 출금일 */
export function withdrawalDate(charge: IsoDate, method: PaymentMethod | undefined): IsoDate {
  return adjustForHoliday(dueDate(charge, method), method);
}

/** 이용기간 끝을 정하면 시작은 "이전 회차 끝 다음 날"이다. 끝이 말일이면 시작은 같은 달 1일. */
export function suggestPeriodStart(end: RelativeDay): RelativeDay {
  return end.day >= 31 ? { monthOffset: end.monthOffset, day: 1 } : { monthOffset: end.monthOffset - 1, day: end.day + 1 };
}

/** 새 신용카드 기본값: 14일 결제, 전월 1일 ~ 전월 말일 (흔한 설정이지만 카드사마다 다르다) */
export const DEFAULT_SETTLEMENT: CardSettlement = {
  paymentDay: 14,
  periodStart: { monthOffset: -1, day: 1 },
  periodEnd: { monthOffset: -1, day: 31 },
};

export function formatRelativeDay(rd: RelativeDay): string {
  return `${MONTH_OFFSET_LABEL[rd.monthOffset] ?? `${rd.monthOffset}개월`} ${rd.day >= 31 ? '말일' : `${rd.day}일`}`;
}

export function describeSettlement(s: CardSettlement): string {
  return `매월 ${s.paymentDay >= 31 ? '말일' : `${s.paymentDay}일`} 결제 · ${formatRelativeDay(s.periodStart)} ~ ${formatRelativeDay(s.periodEnd)}`;
}

/**
 * 설정 점검. 1년치 회차를 실제로 펼쳐 보고 문제를 찾는다 (경고만, 저장은 막지 않음).
 */
export function validateSettlement(s: CardSettlement, fromYear = 2026): string[] {
  const issues = new Set<string>();
  let prev: SettlementCycle | undefined;
  for (let i = 0; i < 13; i++) {
    const t = addMonths(fromYear, 1, i);
    const c = cycleOfPaymentMonth(s, t.y, t.m);
    if (c.start > c.end) issues.add('이용기간 시작이 끝보다 늦어요.');
    if (c.end >= c.payDate) issues.add('이용기간이 결제일 전에 끝나야 해요.');
    if (prev) {
      const expected = addDays(prev.end, 1);
      if (c.start > expected) issues.add('이전 회차와 이용기간 사이에 빈 날짜가 있어요.');
      if (c.start < expected) issues.add('이전 회차와 이용기간이 겹쳐요.');
    }
    prev = c;
  }
  return [...issues];
}
