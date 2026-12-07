import { findMethodByName, guessMethodType, normalizePaymentMethod } from '../domain/paymentMethod';
import {
  CATEGORIES,
  PAYMENT_METHOD_TYPES,
  type CardSettlement,
  type Category,
  type Cycle,
  type FixedCost,
  type PaymentMethod,
  type PaymentMethodType,
  type RelativeDay,
  type StoredData,
} from '../domain/types';

const CYCLES: readonly Cycle[] = ['monthly', 'yearly', 'weekly'];
const EMPTY: StoredData = { version: 2, costs: [], paymentMethods: [] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const int = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
const now = () => new Date().toISOString();

function sanitizeRelativeDay(raw: unknown): RelativeDay | undefined {
  if (!isObj(raw)) return undefined;
  const monthOffset = int(raw.monthOffset, -2, 0);
  const day = int(raw.day, 1, 31);
  return monthOffset === undefined || day === undefined ? undefined : { monthOffset, day };
}

function sanitizeSettlement(raw: unknown): CardSettlement | undefined {
  if (!isObj(raw)) return undefined;
  const paymentDay = int(raw.paymentDay, 1, 31);
  const periodStart = sanitizeRelativeDay(raw.periodStart);
  const periodEnd = sanitizeRelativeDay(raw.periodEnd);
  return paymentDay && periodStart && periodEnd ? { paymentDay, periodStart, periodEnd } : undefined;
}

export function sanitizeMethod(raw: unknown): PaymentMethod | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const name = normalizePaymentMethod(str(raw.name));
  if (!id || !name) return null;
  const type = PAYMENT_METHOD_TYPES.includes(raw.type as PaymentMethodType) ? (raw.type as PaymentMethodType) : 'other';
  return {
    id,
    name,
    type,
    settlement: type === 'credit' ? sanitizeSettlement(raw.settlement) : undefined,
    memo: str(raw.memo),
    createdAt: str(raw.createdAt) ?? now(),
    updatedAt: str(raw.updatedAt) ?? now(),
  };
}

/** 저장된 항목 하나를 검증한다. 깨진 항목은 버리고(null) 나머지는 살린다. */
export function sanitizeCost(raw: unknown, methodIds: ReadonlySet<string> = new Set()): FixedCost | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const name = str(raw.name);
  const amount = int(raw.amount, 0, Number.MAX_SAFE_INTEGER);
  const cycle = CYCLES.includes(raw.cycle as Cycle) ? (raw.cycle as Cycle) : undefined;
  if (!id || !name || amount === undefined || !cycle) return null;

  const billingDay = cycle === 'weekly' ? int(raw.billingDay, 0, 6) : int(raw.billingDay, 1, 31);
  if (billingDay === undefined) return null;

  const methodId = str(raw.paymentMethodId);
  return {
    id,
    name,
    amount,
    cycle,
    billingDay,
    billingMonth: cycle === 'yearly' ? (int(raw.billingMonth, 1, 12) ?? 1) : undefined,
    category: CATEGORIES.includes(raw.category as Category) ? (raw.category as Category) : 'etc',
    paymentMethodId: methodId && methodIds.has(methodId) ? methodId : undefined,
    memo: str(raw.memo),
    active: raw.active !== false,
    createdAt: str(raw.createdAt) ?? now(),
    updatedAt: str(raw.updatedAt) ?? now(),
  };
}

/**
 * v1 → v2: 항목마다 자유 입력이던 결제수단 이름을 결제수단 목록으로 옮긴다.
 * 공백·대소문자만 다른 이름은 하나로 합치고, 유형은 이름으로 추정한다 (신용카드는 정산 일정 미설정 상태).
 */
function migrateV1(raw: Record<string, unknown>): StoredData {
  const rawCosts = Array.isArray(raw.costs) ? raw.costs : [];
  const methods: PaymentMethod[] = [];
  const costs: FixedCost[] = [];

  for (const rc of rawCosts) {
    const name = isObj(rc) ? normalizePaymentMethod(str(rc.paymentMethod)) : undefined;
    let method = name ? findMethodByName(methods, name) : undefined;
    if (name && !method) {
      const t = now();
      method = { id: crypto.randomUUID(), name, type: guessMethodType(name), createdAt: t, updatedAt: t };
      methods.push(method);
    }
    const c = sanitizeCost(isObj(rc) ? { ...rc, paymentMethodId: method?.id } : rc, new Set(methods.map((m) => m.id)));
    if (c) costs.push(c);
  }

  // 유효한 항목에서 쓰이지 않는 결제수단(깨진 항목에만 있던 것)은 버린다
  const used = new Set(costs.map((c) => c.paymentMethodId));
  return { version: 2, costs, paymentMethods: methods.filter((m) => used.has(m.id)) };
}

/** 어떤 버전의 저장 데이터든 최신 스키마로 끌어올린다. */
export function migrate(raw: unknown): StoredData {
  if (!isObj(raw)) return EMPTY;
  if (raw.version === 1 || raw.version === undefined) return migrateV1(raw);

  const paymentMethods = (Array.isArray(raw.paymentMethods) ? raw.paymentMethods : [])
    .map(sanitizeMethod)
    .filter((m): m is PaymentMethod => m !== null);
  const ids = new Set(paymentMethods.map((m) => m.id));
  const costs = (Array.isArray(raw.costs) ? raw.costs : [])
    .map((c) => sanitizeCost(c, ids))
    .filter((c): c is FixedCost => c !== null);
  return { version: 2, costs, paymentMethods };
}
