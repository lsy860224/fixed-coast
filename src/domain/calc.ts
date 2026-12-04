import type { Category, FixedCost } from './types';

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
function clampDay(y: number, m: number, day: number): number {
  return Math.min(day, daysInMonth(y, m));
}

function toUtcMs(date: IsoDate): number {
  const { y, m, d } = parseIso(date);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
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
      const weekday = new Date(toUtcMs(today)).getUTCDay();
      const diff = (cost.billingDay - weekday + 7) % 7;
      const next = new Date(toUtcMs(today) + diff * 86_400_000);
      return toIsoDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    }
  }
}

/** 특정 연·월에 실제로 출금되는 횟수 (주간은 해당 요일 수, 연간은 결제 월이면 1). */
export function occurrencesInMonth(
  cost: Pick<FixedCost, 'cycle' | 'billingDay' | 'billingMonth'>,
  y: number,
  m: number,
): number {
  switch (cost.cycle) {
    case 'monthly':
      return 1;
    case 'yearly':
      return (cost.billingMonth ?? 1) === m ? 1 : 0;
    case 'weekly': {
      const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const firstHit = 1 + ((cost.billingDay - firstWeekday + 7) % 7);
      return Math.floor((daysInMonth(y, m) - firstHit) / 7) + 1;
    }
  }
}

export interface Summary {
  /** 활성 항목의 월 환산 합계 */
  monthlyEquivalent: number;
  /** 월 환산 × 12 */
  yearly: number;
  /** today가 속한 달에 실제로 나가는 금액 */
  dueThisMonth: number;
  /** today 이후(포함) 이번 달에 아직 남은 출금액 */
  remainingThisMonth: number;
  byCategory: Partial<Record<Category, number>>;
  activeCount: number;
}

export function summarize(costs: readonly FixedCost[], today: IsoDate): Summary {
  const { y, m } = parseIso(today);
  const active = costs.filter((c) => c.active);
  const byCategory: Partial<Record<Category, number>> = {};
  let monthly = 0;
  let due = 0;
  let remaining = 0;

  for (const c of active) {
    const eq = monthlyEquivalent(c);
    monthly += eq;
    byCategory[c.category] = (byCategory[c.category] ?? 0) + eq;
    due += c.amount * occurrencesInMonth(c, y, m);
    remaining += c.amount * remainingOccurrencesInMonth(c, today);
  }

  return {
    monthlyEquivalent: Math.round(monthly),
    yearly: Math.round(monthly * 12),
    dueThisMonth: due,
    remainingThisMonth: remaining,
    byCategory,
    activeCount: active.length,
  };
}

/** today(포함)부터 그 달 말일까지 남은 출금 횟수 */
export function remainingOccurrencesInMonth(
  cost: Pick<FixedCost, 'cycle' | 'billingDay' | 'billingMonth'>,
  today: IsoDate,
): number {
  const { y, m, d } = parseIso(today);
  switch (cost.cycle) {
    case 'monthly':
      return clampDay(y, m, cost.billingDay) >= d ? 1 : 0;
    case 'yearly':
      return (cost.billingMonth ?? 1) === m && clampDay(y, m, cost.billingDay) >= d ? 1 : 0;
    case 'weekly': {
      const first = parseIso(nextPaymentDate(cost, today));
      if (first.y !== y || first.m !== m) return 0;
      return Math.floor((daysInMonth(y, m) - first.d) / 7) + 1;
    }
  }
}

const krw = new Intl.NumberFormat('ko-KR');

export function formatKrw(amount: number): string {
  return `${krw.format(Math.round(amount))}원`;
}

export function formatDday(days: number): string {
  if (days === 0) return 'D-DAY';
  return days > 0 ? `D-${days}` : `D+${-days}`;
}
