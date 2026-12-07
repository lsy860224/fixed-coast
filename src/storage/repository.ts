import { Preferences } from '@capacitor/preferences';
import type { FixedCost, FixedCostInput, StoredData } from '../domain/types';
import { migrate } from './migrate';

/**
 * 데이터는 기기 안에만 저장한다 (Android: SharedPreferences, 웹: localStorage).
 * WebView의 localStorage/IndexedDB는 OS가 정리할 수 있어 Preferences를 쓴다.
 */
const KEY = 'fixed-coast/data';

export async function loadData(): Promise<StoredData> {
  const { value } = await Preferences.get({ key: KEY });
  if (!value) return { version: 1, costs: [] };
  try {
    return migrate(JSON.parse(value));
  } catch {
    // 파싱 실패 시 원본을 덮어쓰지 않도록 별도 키에 보관한다.
    await Preferences.set({ key: `${KEY}/corrupt-${Date.now()}`, value });
    return { version: 1, costs: [] };
  }
}

export async function saveData(data: StoredData): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(data) });
}

export function createCost(input: FixedCostInput): FixedCost {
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
