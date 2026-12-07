import { monthlyEquivalent, occurrencesInMonth, parseIso, type IsoDate } from './calc';
import type { FixedCost } from './types';

/** 결제수단이 비어 있는 항목의 그룹 키 */
export const UNASSIGNED = '';
export const UNASSIGNED_LABEL = '결제수단 미지정';

/** 앞뒤 공백 제거 + 연속 공백 하나로. 비면 undefined. */
export function normalizePaymentMethod(raw: string | undefined): string | undefined {
  const s = raw?.trim().replace(/\s+/g, ' ');
  return s ? s : undefined;
}

/** "신한카드" / "신한 카드" / "신한카드 " 를 같은 수단으로 본다 (공백·대소문자 무시). */
export function paymentMethodKey(raw: string | undefined): string {
  return (raw ?? '').replace(/\s+/g, '').toLowerCase();
}

/** 쓰인 결제수단 목록. 많이 쓴 순, 같은 키는 가장 많이 쓴 표기 하나로. */
export function listPaymentMethods(costs: readonly FixedCost[]): string[] {
  return groupLabels(costs)
    .filter((g) => g.key !== UNASSIGNED)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'))
    .map((g) => g.label);
}

/** 입력값이 이미 쓰던 수단과 키가 같으면 기존 표기로 맞춘다 (표기 흔들림 방지). */
export function canonicalPaymentMethod(raw: string | undefined, known: readonly string[]): string | undefined {
  const normalized = normalizePaymentMethod(raw);
  if (!normalized) return undefined;
  const key = paymentMethodKey(normalized);
  return known.find((k) => paymentMethodKey(k) === key) ?? normalized;
}

export interface PaymentMethodGroup {
  /** paymentMethodKey 결과. 미지정은 UNASSIGNED('') */
  key: string;
  label: string;
  /** 그룹에 속한 전체 항목 (비활성 포함) */
  costs: FixedCost[];
  /** 활성 항목의 월 환산 합계 */
  monthlyEquivalent: number;
  /** today가 속한 달에 이 수단으로 실제 나가는 금액 */
  dueThisMonth: number;
  activeCount: number;
}

/** 결제수단별로 묶는다. 월 환산 합계가 큰 순, 미지정은 맨 뒤. */
export function groupByPaymentMethod(costs: readonly FixedCost[], today: IsoDate): PaymentMethodGroup[] {
  const { y, m } = parseIso(today);
  const labels = new Map(groupLabels(costs).map((g) => [g.key, g.label]));
  const groups = new Map<string, PaymentMethodGroup>();

  for (const c of costs) {
    const key = paymentMethodKey(c.paymentMethod);
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        label: key === UNASSIGNED ? UNASSIGNED_LABEL : labels.get(key)!,
        costs: [],
        monthlyEquivalent: 0,
        dueThisMonth: 0,
        activeCount: 0,
      };
      groups.set(key, g);
    }
    g.costs.push(c);
    if (c.active) {
      g.monthlyEquivalent += monthlyEquivalent(c);
      g.dueThisMonth += c.amount * occurrencesInMonth(c, y, m);
      g.activeCount++;
    }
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

/** 키별 대표 표기: 가장 많이 쓴 표기, 같으면 먼저 나온 표기 */
function groupLabels(costs: readonly FixedCost[]): { key: string; label: string; count: number }[] {
  const byKey = new Map<string, Map<string, number>>();
  for (const c of costs) {
    const label = normalizePaymentMethod(c.paymentMethod) ?? '';
    const key = paymentMethodKey(label);
    const spellings = byKey.get(key) ?? new Map<string, number>();
    spellings.set(label, (spellings.get(label) ?? 0) + 1);
    byKey.set(key, spellings);
  }
  return [...byKey.entries()].map(([key, spellings]) => {
    let best = '';
    let bestCount = 0;
    let total = 0;
    for (const [label, n] of spellings) {
      total += n;
      if (n > bestCount) {
        best = label;
        bestCount = n;
      }
    }
    return { key, label: best, count: total };
  });
}
