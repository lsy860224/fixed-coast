import type { FixedCost } from './types';

/** 'YYYY-MM-DD' 형식의 로컬 날짜. 시간대 문제를 피하려고 Date 객체 대신 문자열로 다룬다. */
export type IsoDate = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toIsoDate(y: number, m: number, d: number): IsoDate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function todayIso(now: Date = new Date()): IsoDate {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseIso(date: IsoDate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number);
  return { y: y!, m: m!, d: d! };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 해당 월에 없는 날짜(예: 2월 31일)는 말일로 당긴다. */
export function clampDay(y: number, m: number, day: number): number {
  return Math.min(day, daysInMonth(y, m));
}

function toUtcMs(date: IsoDate): number {
  const { y, m, d } = parseIso(date);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

/** 0 = 일요일 … 6 = 토요일 */
export function weekdayOf(date: IsoDate): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const t = new Date(toUtcMs(date) + days * 86_400_000);
  return toIsoDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** 그 달의 1일과 말일 */
export function monthRange(y: number, m: number): { start: IsoDate; end: IsoDate } {
  return { start: toIsoDate(y, m, 1), end: toIsoDate(y, m, daysInMonth(y, m)) };
}

export function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const idx = y * 12 + (m - 1) + delta;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

/** 월 환산 금액 (원). 연간은 /12, 주간은 52주/12개월 기준. */
export function monthlyEquivalent(cost: Pick<FixedCost, 'amount' | 'cycle'>): number {
  switch (cost.cycle) {
    case 'monthly':
      return cost.amount;
    case 'yearly':
      return cost.amount / 12;
    case 'weekly':
      return (cost.amount * 52) / 12;
  }
}

/** today를 포함해 다음 결제일을 구한다. */
export function nextPaymentDate(
  cost: Pick<FixedCost, 'cycle' | 'billingDay' | 'billingMonth'>,
  today: IsoDate,
): IsoDate {
  const t = parseIso(today);
  switch (cost.cycle) {
    case 'monthly': {
      const thisMonth = toIsoDate(t.y, t.m, clampDay(t.y, t.m, cost.billingDay));
      if (thisMonth >= today) return thisMonth;
      const n = addMonths(t.y, t.m, 1);
      return toIsoDate(n.y, n.m, clampDay(n.y, n.m, cost.billingDay));
    }
    case 'yearly': {
      const month = cost.billingMonth ?? 1;
      const thisYear = toIsoDate(t.y, month, clampDay(t.y, month, cost.billingDay));
      if (thisYear >= today) return thisYear;
      return toIsoDate(t.y + 1, month, clampDay(t.y + 1, month, cost.billingDay));
    }
    case 'weekly': {
      const weekday = weekdayOf(today);
      const diff = (cost.billingDay - weekday + 7) % 7;
      const next = new Date(toUtcMs(today) + diff * 86_400_000);
      return toIsoDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    }
  }
}

/** from~to(포함) 사이의 모든 결제(승인)일 */
export function chargesBetween(
  cost: Pick<FixedCost, 'cycle' | 'billingDay' | 'billingMonth'>,
  from: IsoDate,
  to: IsoDate,
): IsoDate[] {
  const out: IsoDate[] = [];
  let cursor = from;
  // 주간 결제도 1년이면 53회라 상한 400이면 충분하다 (무한 루프 방지)
  for (let i = 0; i < 400 && cursor <= to; i++) {
    const next = nextPaymentDate(cost, cursor);
    if (next > to) break;
    out.push(next);
    cursor = addDays(next, 1);
  }
  return out;
}

const krw = new Intl.NumberFormat('ko-KR');

export function formatKrw(amount: number): string {
  return `${krw.format(Math.round(amount))}원`;
}

export function formatDday(days: number): string {
  if (days === 0) return 'D-DAY';
  return days > 0 ? `D-${days}` : `D+${-days}`;
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** '2026-12-14' → '12/14' 또는 '12/14 (월)' */
export function formatMonthDay(date: IsoDate, withWeekday = false): string {
  const { m, d } = parseIso(date);
  if (!withWeekday) return `${m}/${d}`;
  return `${m}/${d} (${WEEKDAY[weekdayOf(date)]})`;
}
