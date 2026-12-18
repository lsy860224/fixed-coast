import { addMonths, chargesBetween, monthRange, monthlyEquivalent, parseIso, toIsoDate, type IsoDate } from './calc';
import { adjustForHoliday, cycleForCharge, hasSettlement, type SettlementCycle } from './settlement';
import { SAVING_CATEGORY, type Category, type FixedCost, type PaymentMethod } from './types';

/** 고정비 1회 결제와 그 출금 정보 */
export interface Charge {
  cost: FixedCost;
  /** 결제(카드 승인)일 */
  chargeDate: IsoDate;
  /** 원래 출금 예정일 (카드 결제일 또는 승인일, 휴일 조정 전) */
  dueDate: IsoDate;
  /** 실제 통장 출금일 (주말·공휴일이면 다음 영업일) */
  withdrawalDate: IsoDate;
  method?: PaymentMethod;
  /** 정산 일정이 있는 신용카드일 때 해당 회차 */
  cycle?: SettlementCycle;
}

/** 이용기간은 결제일보다 최대 2~3개월 앞서고 휴일 연기는 며칠뿐이므로, 출금일 기준 조회 시 승인일은 넉넉히 4개월 전부터 본다 */
const LOOKBACK_MONTHS = 4;

export function methodMap(methods: readonly PaymentMethod[]): Map<string, PaymentMethod> {
  return new Map(methods.map((m) => [m.id, m]));
}

export function toCharge(cost: FixedCost, chargeDate: IsoDate, method: PaymentMethod | undefined): Charge {
  const cycle = hasSettlement(method) ? cycleForCharge(method.settlement, chargeDate) : undefined;
  const due = cycle?.payDate ?? chargeDate;
  return { cost, chargeDate, dueDate: due, withdrawalDate: adjustForHoliday(due, method), method, cycle };
}

/** 출금일이 from~to(포함)인 결제 목록 (활성 항목만), 출금일·승인일 순 */
export function chargesWithdrawnBetween(
  costs: readonly FixedCost[],
  methods: readonly PaymentMethod[],
  from: IsoDate,
  to: IsoDate,
): Charge[] {
  const byId = methodMap(methods);
  const f = parseIso(from);
  const back = addMonths(f.y, f.m, -LOOKBACK_MONTHS);
  const chargeFrom = toIsoDate(back.y, back.m, 1);
  const out: Charge[] = [];
  for (const cost of costs) {
    if (!cost.active) continue;
    const method = cost.paymentMethodId ? byId.get(cost.paymentMethodId) : undefined;
    for (const d of chargesBetween(cost, chargeFrom, to)) {
      const ch = toCharge(cost, d, method);
      if (ch.withdrawalDate >= from && ch.withdrawalDate <= to) out.push(ch);
    }
  }
  return out.sort(
    (a, b) => a.withdrawalDate.localeCompare(b.withdrawalDate) || a.chargeDate.localeCompare(b.chargeDate),
  );
}

/** 출금 일정의 한 건: 신용카드는 회차별로 묶고, 나머지는 결제 1건이 출금 1건 */
export interface WithdrawalEvent {
  key: string;
  /** 실제 출금일 */
  date: IsoDate;
  /** 원래 예정일. date와 다르면 주말·공휴일이라 미뤄진 것 */
  dueDate: IsoDate;
  method?: PaymentMethod;
  /** 신용카드 회차 (이용기간) */
  cycle?: SettlementCycle;
  charges: Charge[];
  total: number;
}

export function withdrawalSchedule(
  costs: readonly FixedCost[],
  methods: readonly PaymentMethod[],
  from: IsoDate,
  to: IsoDate,
): WithdrawalEvent[] {
  const events = new Map<string, WithdrawalEvent>();
  for (const ch of chargesWithdrawnBetween(costs, methods, from, to)) {
    const key = ch.cycle ? `card:${ch.method!.id}:${ch.cycle.payDate}` : `direct:${ch.cost.id}:${ch.chargeDate}`;
    let ev = events.get(key);
    if (!ev) {
      ev = { key, date: ch.withdrawalDate, dueDate: ch.dueDate, method: ch.method, cycle: ch.cycle, charges: [], total: 0 };
      events.set(key, ev);
    }
    ev.charges.push(ch);
    ev.total += ch.cost.amount;
  }
  return [...events.values()].sort((a, b) => a.date.localeCompare(b.date) || b.total - a.total);
}

export interface Summary {
  /** 활성 항목의 월 환산 합계 ('저축' 분류 제외) */
  monthlyEquivalent: number;
  /** '저축' 분류 항목의 월 환산 합계 */
  savingMonthly: number;
  /** 월 환산 × 12 */
  yearly: number;
  /** today가 속한 달에 통장에서 실제로 나가는 금액 (신용카드는 카드 결제일 기준, 저축 이체 포함) */
  dueThisMonth: number;
  /** today(포함)부터 이번 달 말까지 남은 출금액 */
  remainingThisMonth: number;
  /** 카테고리별 월 환산 ('저축' 제외) */
  byCategory: Partial<Record<Category, number>>;
  activeCount: number;
}

export function summarize(costs: readonly FixedCost[], methods: readonly PaymentMethod[], today: IsoDate): Summary {
  const { y, m } = parseIso(today);
  const { start, end } = monthRange(y, m);
  const active = costs.filter((c) => c.active);
  const byCategory: Partial<Record<Category, number>> = {};
  let monthly = 0;
  let saving = 0;
  for (const c of active) {
    const eq = monthlyEquivalent(c);
    if (c.category === SAVING_CATEGORY) {
      saving += eq;
      continue;
    }
    monthly += eq;
    byCategory[c.category] = (byCategory[c.category] ?? 0) + eq;
  }

  let due = 0;
  let remaining = 0;
  for (const ch of chargesWithdrawnBetween(active, methods, start, end)) {
    due += ch.cost.amount;
    if (ch.withdrawalDate >= today) remaining += ch.cost.amount;
  }

  return {
    monthlyEquivalent: Math.round(monthly),
    savingMonthly: Math.round(saving),
    yearly: Math.round(monthly * 12),
    dueThisMonth: due,
    remainingThisMonth: remaining,
    byCategory,
    activeCount: active.length,
  };
}
