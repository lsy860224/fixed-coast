import { Preferences } from '@capacitor/preferences';
import type { FixedCost, FixedCostInput, PaymentMethod, PaymentMethodInput, StoredData } from '../domain/types';
import { migrate } from './migrate';

/**
 * 데이터는 기기 안에만 저장한다 (Android: SharedPreferences, 웹: localStorage).
 * WebView의 localStorage/IndexedDB는 OS가 정리할 수 있어 Preferences를 쓴다.
 */
const KEY = 'fixed-coast/data';

export const EMPTY_DATA: StoredData = { version: 3, costs: [], paymentMethods: [], incomes: [], extraIncomes: [], spends: [] };

export async function loadData(): Promise<StoredData> {
  const { value } = await Preferences.get({ key: KEY });
  if (!value) return EMPTY_DATA;
  try {
    const raw: unknown = JSON.parse(value);
    const data = migrate(raw);
    const fromVersion = typeof raw === 'object' && raw !== null ? (raw as { version?: unknown }).version : undefined;
    if (fromVersion !== data.version) {
      // 스키마가 바뀌면 원본을 백업해 두고 새 형식으로 바로 저장한다 (마이그레이션이 매번 다시 돌지 않도록).
      await Preferences.set({ key: `${KEY}/backup-v${String(fromVersion ?? 1)}`, value });
      await saveData(data);
    }
    return data;
  } catch {
    // 파싱 실패 시 원본을 덮어쓰지 않도록 별도 키에 보관한다.
    await Preferences.set({ key: `${KEY}/corrupt-${Date.now()}`, value });
    return EMPTY_DATA;
  }
}

export async function saveData(data: StoredData): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(data) });
}

export function createCost(input: FixedCostInput): FixedCost {
  const now = new Date().toISOString();
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

export function createMethod(input: PaymentMethodInput): PaymentMethod {
  const now = new Date().toISOString();
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

export function exportJson(data: StoredData): string {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2);
}

export function importJson(text: string): StoredData {
  return migrate(JSON.parse(text));
}

/** 화면 설정(정렬·탭 등). 데이터 스키마와 분리해 버전 관리 대상이 아니다. */
const PREF_PREFIX = 'fixed-coast/pref/';

export async function loadPref(name: string): Promise<string | null> {
  const { value } = await Preferences.get({ key: PREF_PREFIX + name });
  return value;
}

export async function savePref(name: string, value: string): Promise<void> {
  await Preferences.set({ key: PREF_PREFIX + name, value });
}
