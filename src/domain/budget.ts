import { addDays, addMonths, clampDay, daysBetween, monthRange, monthlyEquivalent, parseIso, toIsoDate, weekdayOf, type IsoDate } from './calc';
import { nextBusinessDay, prevBusinessDay } from './holidays';
import { SAVING_CATEGORY, type BudgetSettings, type ExtraIncome, type FixedCost, type Income, type SpendEntry } from './types';

/**
 * '남는 돈': 한 주기의 수입에서 고정비·저축·완충 예산을 빼고 남은 생활비를 날짜 수대로 나눠
 * 주마다 쓸 수 있는 한도를 정한다. 지출은 쓴 날(승인일) 기준.
 *
 *  - 주기: 주 수입이 실제로 들어오는 날 ~ 다음 수입일 전날 (또는 달력 월)
 *  - 생활비 = (수입 − 고정비 − 저축) − 완충, 고정비·저축은 월 환산
 *  - 주 예산 = ⌊L·D_k/N⌋ − ⌊L·D_(k-1)/N⌋ (일할, 끝수가 새지 않도록 누적값의 차이)
 *  - 초과분은 다음 주 한도에서 빼고, 남은 돈은 '아낀 돈'으로 따로 쌓는다 (surplus: 'save')
 *  - 주기 마지막 주의 초과분은 완충에서 먼저 빼고, 모자라면 다음 주기 첫 주로 넘긴다
 *  - startedOn 전 날짜는 계산하지 않는다 (주기 중간에 시작하면 남은 날만큼만)
 */

export interface BudgetInput {
  costs: readonly FixedCost[];
  incomes: readonly Income[];
  extraIncomes: readonly ExtraIncome[];
  spends: readonly SpendEntry[];
  settings: BudgetSettings;
}

export interface Period {
  start: IsoDate;
  end: IsoDate;
  days: number;
}

export interface WeekStatus {
  start: IsoDate;
  end: IsoDate;
  days: number;
  /** 일할 주 예산 */
  base: number;
  /** 지난주에서 넘어온 금액 (초과분은 음수) */
  carryIn: number;
  /** base + carryIn */
  limit: number;
  /** 주 한도에서 쓴 돈 (완충에서 쓴 몫 제외, 환불 반영) */
  spent: number;
  /** limit − spent. 음수면 초과 */
  remaining: number;
  /** 남은 날 하루에 쓸 수 있는 돈 (이번 주는 오늘 포함 남은 날, 그 외는 주 전체 기준) */
  perDayLeft: number;
  /** 오늘보다 앞서 끝난 주 */
  closed: boolean;
}

export interface PeriodStatus extends Period {
  /** startedOn 때문에 주기 중간부터 계산하면 그 날, 아니면 start */
  effectiveStart: IsoDate;
  /** 주 수입 기준이 없거나 수입이 하나도 없으면 false */
  hasIncome: boolean;
  income: number;
  fixed: number;
  saving: number;
  /** 완충 예산 (주기 중간 시작이면 남은 날만큼) */
  buffer: number;
  /** 한 주기 전체 생활비 */
  living: number;
  /** 주 예산 합계 (= living, 주기 중간 시작이면 남은 날만큼) */
  available: number;
  bufferUsed: number;
  bufferLeft: number;
  /** 끝난 주에서 남은 돈 합계 (주기가 끝났으면 남은 완충 포함) */
  saved: number;
  /** 지난 주기에서 넘어온 초과분 (음수) */
  carryIn: number;
  weeks: WeekStatus[];
  /** today가 속한 주 (없으면 -1) */
  currentWeek: number;
  /** 수입 < 고정비 + 저축일 때 모자란 금액 */
  shortfall?: number;
}

/** 그 달의 실제 수입일 (주말·공휴일 규칙 반영) */
export function incomeDate(income: Pick<Income, 'day' | 'holidayRule'>, y: number, m: number): IsoDate {
  const d = toIsoDate(y, m, clampDay(y, m, income.day));
  switch (income.holidayRule) {
    case 'before':
      return prevBusinessDay(d);
    case 'after':
      return nextBusinessDay(d);
    case 'none':
      return d;
  }
}

/** 주기 기준이 되는 수입: 활성 수입 중 primary, 없으면 첫 활성 수입 */
export function primaryIncome(incomes: readonly Income[]): Income | undefined {
  const active = incomes.filter((i) => i.active && i.amount > 0);
  return active.find((i) => i.primary) ?? active[0];
}

/** date가 속한 주기 */
export function periodFor(incomes: readonly Income[], settings: Pick<BudgetSettings, 'period'>, date: IsoDate): Period {
  const { y, m } = parseIso(date);
  const primary = settings.period === 'income' ? primaryIncome(incomes) : undefined;
  if (!primary) {
    const r = monthRange(y, m);
    return { ...r, days: daysBetween(r.start, r.end) + 1 };
  }
  // 수입일은 휴일 규칙으로 며칠 움직이므로 앞뒤 두 달씩 펼쳐 date 이하에서 가장 늦은 수입일을 찾는다
  const pays = [-2, -1, 0, 1, 2, 3].map((i) => {
    const t = addMonths(y, m, i);
    return incomeDate(primary, t.y, t.m);
  });
  let idx = 0;
  for (let i = 0; i < pays.length - 1; i++) if (pays[i]! <= date) idx = i;
  const start = pays[idx]!;
  const end = addDays(pays[idx + 1]!, -1);
  return { start, end, days: daysBetween(start, end) + 1 };
}

/** date가 속한 주의 마지막 날 */
export function weekEndOf(date: IsoDate, weekStartsOn: 0 | 1): IsoDate {
  const lastDow = (weekStartsOn + 6) % 7;
  return addDays(date, (lastDow - weekdayOf(date) + 7) % 7);
}

/** 한 주기의 수입·고정비·저축·완충·생활비 (완충·생활비는 주기 전체 기준) */
export function periodBudget(input: BudgetInput, period: Period) {
  let fixed = 0;
  let saving = 0;
  for (const c of input.costs) {
    if (!c.active) continue;
    if (c.category === SAVING_CATEGORY) saving += monthlyEquivalent(c);
    else fixed += monthlyEquivalent(c);
  }
  fixed = Math.round(fixed);
  saving = Math.round(saving);

  // 매월 수입은 주기마다 한 번씩 들어온다고 보고, 일회성 수입은 주기 안의 날짜만 더한다
  const monthly = input.incomes.filter((i) => i.active).reduce((s, i) => s + i.amount, 0);
  const extra = input.extraIncomes
    .filter((e) => e.date >= period.start && e.date <= period.end)
    .reduce((s, e) => s + e.amount, 0);
  const income = monthly + extra;

  const net = income - fixed - saving;
  if (net <= 0) return { income, fixed, saving, buffer: 0, living: 0, shortfall: net < 0 ? -net : undefined };
  const buffer = Math.round((net * input.settings.bufferPercent) / 100);
  return { income, fixed, saving, buffer, living: net - buffer, shortfall: undefined };
}

const bySpendOrder = (a: SpendEntry, b: SpendEntry) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);

/** 한 주기를 계산한다. carryIn은 지난 주기에서 넘어온 초과분(0 이하). */
function computePeriod(input: BudgetInput, period: Period, carryIn: number, today: IsoDate): { status: PeriodStatus; carryOut: number } {
  const { settings } = input;
  const b = periodBudget(input, period);
  const N = period.days;
  const effectiveStart = settings.startedOn > period.start ? settings.startedOn : period.start;
  const skipped = Math.min(N, Math.max(0, daysBetween(period.start, effectiveStart)));
  const effDays = N - skipped;
  const cum = (d: number) => Math.floor((b.living * d) / N);
  const buffer = Math.round((b.buffer * effDays) / N);

  const spends = input.spends.filter((s) => s.date >= effectiveStart && s.date <= period.end).sort(bySpendOrder);

  let bufferLeft = buffer;
  let bufferUsed = 0;
  let carry = carryIn;
  let saved = 0;
  let si = 0;
  const weeks: WeekStatus[] = [];
  let currentWeek = -1;

  for (let cursor = effectiveStart; cursor <= period.end; ) {
    const wEndRaw = weekEndOf(cursor, settings.weekStartsOn);
    const end = wEndRaw < period.end ? wEndRaw : period.end;
    const before = daysBetween(period.start, cursor);
    const through = daysBetween(period.start, end) + 1;
    const base = cum(through) - cum(before);

    let spent = 0;
    for (; si < spends.length && spends[si]!.date <= end; si++) {
      const s = spends[si]!;
      if (s.fromBuffer && s.amount > 0) {
        const take = Math.min(s.amount, bufferLeft);
        bufferLeft -= take;
        bufferUsed += take;
        spent += s.amount - take;
      } else if (s.fromBuffer && s.amount < 0) {
        const back = Math.min(-s.amount, bufferUsed);
        bufferLeft += back;
        bufferUsed -= back;
        spent += s.amount + back;
      } else {
        spent += s.amount;
      }
    }

    const limit = base + carry;
    const remaining = limit - spent;
    const closed = end < today;
    const isCurrent = cursor <= today && today <= end;
    if (isCurrent) currentWeek = weeks.length;
    const days = daysBetween(cursor, end) + 1;
    const daysLeft = isCurrent ? daysBetween(today, end) + 1 : days;
    weeks.push({
      start: cursor,
      end,
      days,
      base,
      carryIn: carry,
      limit,
      spent,
      remaining,
      perDayLeft: Math.max(0, Math.floor(remaining / daysLeft)),
      closed,
    });

    if (remaining < 0 || settings.surplus === 'carry') {
      carry = remaining;
    } else {
      carry = 0;
      if (closed) saved += remaining;
    }
    cursor = addDays(end, 1);
  }

  // 주기가 끝났으면: 마지막 초과분은 완충에서 먼저 메우고, 남은 완충·이월분은 아낀 돈으로
  let carryOut = 0;
  if (period.end < today) {
    if (carry < 0) {
      const cover = Math.min(-carry, bufferLeft);
      bufferLeft -= cover;
      carryOut = carry + cover;
    } else {
      saved += carry;
    }
    saved += bufferLeft;
  }

  return {
    status: {
      ...period,
      effectiveStart,
      hasIncome: b.income > 0,
      income: b.income,
      fixed: b.fixed,
      saving: b.saving,
      buffer,
      living: b.living,
      available: cum(N) - cum(skipped),
      bufferUsed,
      bufferLeft,
      saved,
      carryIn,
      weeks,
      currentWeek,
      shortfall: b.shortfall,
    },
    carryOut,
  };
}

/** 최대 20년치 주기만 거슬러 계산한다 (무한 루프 방지) */
const MAX_PERIODS = 240;

/**
 * today가 속한 주기의 상태. startedOn이 속한 주기부터 차례로 계산해 지난 주기의 초과분을 넘겨받는다.
 * 수입·고정비·저축을 바꾸면 지난 주기도 지금 값으로 다시 계산된다 (주기 마감 스냅샷은 다음 단계).
 */
export function budgetStatus(input: BudgetInput, today: IsoDate): PeriodStatus {
  const { incomes, settings } = input;
  let period = periodFor(incomes, settings, settings.startedOn < today ? settings.startedOn : today);
  let carry = 0;
  for (let i = 0; i < MAX_PERIODS; i++) {
    const { status, carryOut } = computePeriod(input, period, carry, today);
    if (period.end >= today) return status;
    carry = carryOut;
    period = periodFor(incomes, settings, addDays(period.end, 1));
  }
  return computePeriod(input, periodFor(incomes, settings, today), 0, today).status;
}

/** from~to(포함) 지출, 최근 것 먼저 */
export function spendsBetween(spends: readonly SpendEntry[], from: IsoDate, to: IsoDate): SpendEntry[] {
  return spends.filter((s) => s.date >= from && s.date <= to).sort((a, b) => bySpendOrder(b, a));
}
