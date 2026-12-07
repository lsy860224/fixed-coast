import { monthRange, monthlyEquivalent, parseIso, type IsoDate } from './calc';
import { chargesWithdrawnBetween } from './schedule';
import type { FixedCost, PaymentMethod, PaymentMethodType } from './types';

/** 결제수단이 없는 항목의 그룹 키 */
export const UNASSIGNED = '';
export const UNASSIGNED_LABEL = '결제수단 미지정';

/** 앞뒤 공백 제거 + 연속 공백 하나로. 비면 undefined. */
export function normalizePaymentMethod(raw: string | undefined): string | undefined {
  const s = raw?.trim().replace(/\s+/g, ' ');
  return s ? s : undefined;
}

/** "신한카드" / "신한 카드" 를 같은 이름으로 본다 (공백·대소문자 무시). */
export function paymentMethodKey(raw: string | undefined): string {
  return (raw ?? '').replace(/\s+/g, '').toLowerCase();
}

/** 이름이 같은(공백·대소문자 무시) 결제수단 */
export function findMethodByName(methods: readonly PaymentMethod[], name: string | undefined): PaymentMethod | undefined {
  const key = paymentMethodKey(name);
  return key ? methods.find((m) => paymentMethodKey(m.name) === key) : undefined;
}

/** 이름으로 유형 추정 (기존 데이터 이전·빠른 추가용). 틀리면 결제수단 관리에서 바꾼다. */
export function guessMethodType(name: string): PaymentMethodType {
  if (/체크/.test(name)) return 'debit';
  if (/카드/i.test(name) || /card/i.test(name)) return 'credit';
  if (/이체|계좌|통장|은행|뱅크|bank/i.test(name)) return 'account';
  return 'other';
}

/** 결제수단별 사용 항목 수 */
export function usageCount(costs: readonly FixedCost[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of costs) if (c.paymentMethodId) counts.set(c.paymentMethodId, (counts.get(c.paymentMethodId) ?? 0) + 1);
  return counts;
}

/** 많이 쓰는 순 → 이름순 */
export function sortMethodsByUsage(methods: readonly PaymentMethod[], costs: readonly FixedCost[]): PaymentMethod[] {
  const counts = usageCount(costs);
  return [...methods].sort(
    (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ko'),
  );
}

export interface PaymentMethodGroup {
  /** PaymentMethod.id, 미지정은 UNASSIGNED('') */
  key: string;
  label: string;
  method?: PaymentMethod;
  /** 그룹에 속한 전체 항목 (비활성 포함) */
  costs: FixedCost[];
  /** 활성 항목의 월 환산 합계 */
  monthlyEquivalent: number;
  /** today가 속한 달에 이 수단으로 통장에서 실제 나가는 금액 */
  dueThisMonth: number;
  activeCount: number;
}

/** 결제수단별로 묶는다. 월 환산 합계가 큰 순, 미지정은 맨 뒤. 항목이 없는 결제수단은 빠진다. */
export function groupByPaymentMethod(
  costs: readonly FixedCost[],
  methods: readonly PaymentMethod[],
  today: IsoDate,
): PaymentMethodGroup[] {
  const byId = new Map(methods.map((m) => [m.id, m]));
  const groups = new Map<string, PaymentMethodGroup>();
  const groupOf = (c: FixedCost) => {
    const method = c.paymentMethodId ? byId.get(c.paymentMethodId) : undefined;
    const key = method?.id ?? UNASSIGNED;
    let g = groups.get(key);
    if (!g) {
      g = { key, label: method?.name ?? UNASSIGNED_LABEL, method, costs: [], monthlyEquivalent: 0, dueThisMonth: 0, activeCount: 0 };
      groups.set(key, g);
    }
    return g;
  };

  for (const c of costs) {
    const g = groupOf(c);
    g.costs.push(c);
    if (c.active) {
      g.monthlyEquivalent += monthlyEquivalent(c);
      g.activeCount++;
    }
  }

  const { y, m } = parseIso(today);
  const { start, end } = monthRange(y, m);
  for (const ch of chargesWithdrawnBetween(costs, methods, start, end)) {
    groupOf(ch.cost).dueThisMonth += ch.cost.amount;
  }

  return [...groups.values()]
    .map((g) => ({ ...g, monthlyEquivalent: Math.round(g.monthlyEquivalent) }))
    .sort(
      (a, b) =>
        Number(a.key === UNASSIGNED) - Number(b.key === UNASSIGNED) ||
        b.monthlyEquivalent - a.monthlyEquivalent ||
        a.label.localeCompare(b.label, 'ko'),
    );
}
