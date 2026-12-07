import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { todayIso, type IsoDate } from './domain/calc';
import type { FixedCost, FixedCostInput } from './domain/types';
import { createCost, loadData, loadPref, savePref, saveData } from './storage/repository';

/** 고정비 목록 상태 + 기기 저장 동기화 */
export function useCosts() {
  const [costs, setCosts] = useState<FixedCost[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadData().then((d) => {
      setCosts(d.costs);
      setLoaded(true);
    });
  }, []);

  const persist = useCallback((next: FixedCost[]) => {
    setCosts(next);
    void saveData({ version: 1, costs: next });
  }, []);

  const add = useCallback(
    (input: FixedCostInput) => {
      const created = createCost(input);
      persist([...costs, created]);
      return created;
    },
    [costs, persist],
  );

  const update = useCallback(
    (id: string, input: FixedCostInput) =>
      persist(costs.map((c) => (c.id === id ? { ...c, ...input, updatedAt: new Date().toISOString() } : c))),
    [costs, persist],
  );

  const remove = useCallback((id: string) => persist(costs.filter((c) => c.id !== id)), [costs, persist]);

  return { costs, loaded, add, update, remove };
}

/** 앱을 다시 열었을 때 날짜가 바뀌었으면 D-day를 갱신한다. */
export function useToday(): IsoDate {
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const refresh = () => setToday(todayIso());
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return today;
}

/**
 * Android 뒤로가기: handler가 true를 반환하면 소비, 아니면 앱을 백그라운드로 보낸다.
 * 웹에서는 아무것도 하지 않는다.
 */
export function useBackButton(handler: () => boolean) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const sub = App.addListener('backButton', () => {
      if (!ref.current()) void App.minimizeApp();
    });
    return () => {
      void sub.then((s) => s.remove());
    };
  }, []);
}

/** 접힘(커버 화면) / 펼침(메인 화면) 판별. CSS 브레이크포인트와 같은 값을 쓴다. */
export const WIDE_QUERY = '(min-width: 600px)';

export function useIsWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** 앱을 다시 열어도 유지되는 화면 설정. allowed는 모듈 상수로 넘길 것. */
export function usePreference<T extends string>(name: string, initial: T, allowed: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  const allowedRef = useRef(allowed);
  useEffect(() => {
    void loadPref(name).then((v) => {
      if (v && allowedRef.current.includes(v as T)) setValue(v as T);
    });
  }, [name]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      void savePref(name, v);
    },
    [name],
  );
  return [value, set];
}
