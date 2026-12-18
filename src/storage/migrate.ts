import { findMethodByName, guessMethodType, normalizePaymentMethod } from '../domain/paymentMethod';
import {
  CATEGORIES,
  HOLIDAY_RULES,
  PAYMENT_METHOD_TYPES,
  type BudgetSettings,
  type CardSettlement,
  type Category,
  type Cycle,
  type ExtraIncome,
  type FixedCost,
  type HolidayRule,
  type Income,
  type PaymentMethod,
  type PaymentMethodType,
  type RelativeDay,
  type SpendEntry,
  type StoredData,
} from '../domain/types';

const CYCLES: readonly Cycle[] = ['monthly', 'yearly', 'weekly'];
const EMPTY: StoredData = { version: 3, costs: [], paymentMethods: [], incomes: [], extraIncomes: [], spends: [] };
const MAX_AMOUNT = 100_000_000_000; // 천억 원: 오타로 들어간 값이 합계를 망가뜨리지 않게
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const int = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
const now = () => new Date().toISOString();
const isoDate = (v: unknown): string | undefined => (typeof v === 'string' && ISO_DATE.test(v) ? v : undefined);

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

export function sanitizeIncome(raw: unknown): Income | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const amount = int(raw.amount, 0, MAX_AMOUNT);
  const day = int(raw.day, 1, 31);
  if (!id || amount === undefined || day === undefined) return null;
  return {
    id,
    name: str(raw.name) ?? '수입',
    amount,
    day,
    holidayRule: HOLIDAY_RULES.includes(raw.holidayRule as HolidayRule) ? (raw.holidayRule as HolidayRule) : 'before',
    primary: raw.primary === true,
    active: raw.active !== false,
    memo: str(raw.memo),
    createdAt: str(raw.createdAt) ?? now(),
    updatedAt: str(raw.updatedAt) ?? now(),
  };
}

export function sanitizeExtraIncome(raw: unknown): ExtraIncome | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const date = isoDate(raw.date);
  const amount = int(raw.amount, 0, MAX_AMOUNT);
  if (!id || !date || amount === undefined) return null;
  return { id, date, amount, memo: str(raw.memo), createdAt: str(raw.createdAt) ?? now() };
}

/** 지출 하나를 검증한다. 지워진 결제수단을 가리키면 '미지정'으로 둔다. */
export function sanitizeSpend(raw: unknown, methodIds: ReadonlySet<string> = new Set()): SpendEntry | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const date = isoDate(raw.date);
  const amount = int(raw.amount, -MAX_AMOUNT, MAX_AMOUNT);
  if (!id || !date || amount === undefined) return null;
  const methodId = str(raw.paymentMethodId);
  return {
    id,
    date,
    amount,
    paymentMethodId: methodId && methodIds.has(methodId) ? methodId : undefined,
    fromBuffer: raw.fromBuffer === true ? true : undefined,
    memo: str(raw.memo),
    createdAt: str(raw.createdAt) ?? now(),
    updatedAt: str(raw.updatedAt) ?? now(),
  };
}

export function sanitizeBudget(raw: unknown): BudgetSettings | undefined {
  if (!isObj(raw)) return undefined;
  const startedOn = isoDate(raw.startedOn);
  if (!startedOn) return undefined;
  return {
    period: raw.period === 'calendar' ? 'calendar' : 'income',
    weekStartsOn: raw.weekStartsOn === 0 ? 0 : 1,
    bufferPercent: int(raw.bufferPercent, 0, 20) ?? 5,
    surplus: raw.surplus === 'carry' ? 'carry' : 'save',
    startedOn,
  };
}

/** 주 수입은 하나만: 활성 수입 중 primary가 없으면 첫 활성 수입을, 여럿이면 첫 번째만 남긴다. */
export function normalizePrimary(incomes: Income[]): Income[] {
  const active = incomes.filter((i) => i.active);
  const keep = active.find((i) => i.primary) ?? active[0];
  return incomes.map((i) => (i.primary === (i === keep) ? i : { ...i, primary: i === keep }));
}

const list = <T,>(raw: unknown, fn: (v: unknown) => T | null): T[] =>
  (Array.isArray(raw) ? raw : []).map(fn).filter((v): v is T => v !== null);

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
  return { ...EMPTY, costs, paymentMethods: methods.filter((m) => used.has(m.id)) };
}

/** 어떤 버전의 저장 데이터든 최신 스키마로 끌어올린다. */
export function migrate(raw: unknown): StoredData {
  if (!isObj(raw)) return EMPTY;
  if (raw.version === 1 || raw.version === undefined) return migrateV1(raw);

  const paymentMethods = list(raw.paymentMethods, sanitizeMethod);
  const ids = new Set(paymentMethods.map((m) => m.id));
  const costs = list(raw.costs, (c) => sanitizeCost(c, ids));
  // v2 → v3: 수입·지출·예산 설정이 없으면 빈 상태('남는 돈' 꺼짐)로 시작한다
  return {
    version: 3,
    costs,
    paymentMethods,
    incomes: normalizePrimary(list(raw.incomes, sanitizeIncome)),
    extraIncomes: list(raw.extraIncomes, sanitizeExtraIncome),
    spends: list(raw.spends, (v) => sanitizeSpend(v, ids)),
    budget: sanitizeBudget(raw.budget),
  };
}
