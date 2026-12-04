import { CATEGORIES, type Category, type Cycle, type FixedCost, type StoredData } from '../domain/types';

const CYCLES: readonly Cycle[] = ['monthly', 'yearly', 'weekly'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const int = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** 저장된 항목 하나를 검증한다. 깨진 항목은 버리고(null) 나머지는 살린다. */
export function sanitizeCost(raw: unknown): FixedCost | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const name = str(raw.name);
  const amount = int(raw.amount, 0, Number.MAX_SAFE_INTEGER);
  const cycle = CYCLES.includes(raw.cycle as Cycle) ? (raw.cycle as Cycle) : undefined;
  if (!id || !name || amount === undefined || !cycle) return null;

  const billingDay = cycle === 'weekly' ? int(raw.billingDay, 0, 6) : int(raw.billingDay, 1, 31);
  if (billingDay === undefined) return null;

  const now = new Date().toISOString();
  return {
    id,
    name,
    amount,
    cycle,
    billingDay,
    billingMonth: cycle === 'yearly' ? (int(raw.billingMonth, 1, 12) ?? 1) : undefined,
    category: CATEGORIES.includes(raw.category as Category) ? (raw.category as Category) : 'etc',
    paymentMethod: str(raw.paymentMethod),
    memo: str(raw.memo),
    active: raw.active !== false,
    createdAt: str(raw.createdAt) ?? now,
    updatedAt: str(raw.updatedAt) ?? now,
  };
}

/** 어떤 버전의 저장 데이터든 최신 스키마로 끌어올린다. */
export function migrate(raw: unknown): StoredData {
  if (!isObj(raw) || !Array.isArray(raw.costs)) return { version: 1, costs: [] };
  // version 1이 최초 스키마. 이후 버전이 생기면 여기서 단계별로 변환한다.
  const costs = raw.costs.map(sanitizeCost).filter((c): c is FixedCost => c !== null);
  return { version: 1, costs };
}
