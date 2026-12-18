import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { todayIso, type IsoDate } from './domain/calc';
import { findMethodByName, guessMethodType } from './domain/paymentMethod';
import type { BudgetSettings, FixedCostInput, Income, IncomeInput, PaymentMethodInput, SpendInput, StoredData } from './domain/types';
import { normalizePrimary } from './storage/migrate';
import { EMPTY_DATA, createCost, createMethod, loadData, loadPref, savePref, saveData } from './storage/repository';

/** 고정비·결제수단 상태 + 기기 저장 동기화 */
export function useAppData() {
  const [data, setData] = useState<StoredData>(EMPTY_DATA);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(data);

  useEffect(() => {
    void loadData().then((d) => {
      ref.current = d;
      setData(d);
      setLoaded(true);
    });
  }, []);

  const commit = useCallback((fn: (d: StoredData) => StoredData) => {
    const next = fn(ref.current);
    ref.current = next;
    setData(next);
    void saveData(next);
  }, []);

  /** 항목 저장. newMethodName이 있으면 같은 이름 결제수단을 쓰고, 없으면 새로 만든다. */
  const saveCost = useCallback(
    (id: string | null, input: FixedCostInput, newMethodName?: string) =>
      commit((d) => {
        let paymentMethods = d.paymentMethods;
        let paymentMethodId = input.paymentMethodId;
        if (newMethodName) {
          const existing = findMethodByName(paymentMethods, newMethodName);
          if (existing) {
            paymentMethodId = existing.id;
          } else {
            const created = createMethod({ name: newMethodName, type: guessMethodType(newMethodName) });
            paymentMethods = [...paymentMethods, created];
            paymentMethodId = created.id;
          }
        }
        const value = { ...input, paymentMethodId };
        const now = new Date().toISOString();
        const costs = id
          ? d.costs.map((c) => (c.id === id ? { ...c, ...value, updatedAt: now } : c))
          : [...d.costs, createCost(value)];
        return { ...d, costs, paymentMethods };
      }),
    [commit],
  );

  const removeCost = useCallback(
    (id: string) => commit((d) => ({ ...d, costs: d.costs.filter((c) => c.id !== id) })),
    [commit],
  );

  const saveMethod = useCallback(
    (id: string | null, input: PaymentMethodInput) =>
      commit((d) => {
        const now = new Date().toISOString();
        const paymentMethods = id
          ? d.paymentMethods.map((m) => (m.id === id ? { ...m, ...input, updatedAt: now } : m))
          : [...d.paymentMethods, createMethod(input)];
        return { ...d, paymentMethods };
      }),
    [commit],
  );

  /** 결제수단 삭제: 쓰던 항목은 '미지정'이 된다 */
  const removeMethod = useCallback(
    (id: string) =>
      commit((d) => ({
        ...d,
        paymentMethods: d.paymentMethods.filter((m) => m.id !== id),
        costs: d.costs.map((c) => (c.paymentMethodId === id ? { ...c, paymentMethodId: undefined } : c)),
        spends: d.spends.map((s) => (s.paymentMethodId === id ? { ...s, paymentMethodId: undefined } : s)),
      })),
    [commit],
  );

  /** 지출 저장 (id가 없으면 새로) */
  const saveSpend = useCallback(
    (id: string | null, input: SpendInput) =>
      commit((d) => {
        const now = new Date().toISOString();
        const spends = id
          ? d.spends.map((s) => (s.id === id ? { ...s, ...input, updatedAt: now } : s))
          : [...d.spends, { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }];
        return { ...d, spends };
      }),
    [commit],
  );

  const removeSpend = useCallback(
    (id: string) => commit((d) => ({ ...d, spends: d.spends.filter((s) => s.id !== id) })),
    [commit],
  );

  /**
   * '남는 돈' 설정 저장: 수입 목록 전체, 예산 설정, 저축으로 바꿀 고정비, 새로 추가할 저축 항목.
   * 수입은 id가 같으면 고치고, 목록에 없는 기존 수입은 지운다.
   */
  const saveBudgetSetup = useCallback(
    (setup: {
      incomes: (IncomeInput & { id?: string })[];
      budget: BudgetSettings;
      savingIds: ReadonlySet<string>;
      newSavings: FixedCostInput[];
    }) =>
      commit((d) => {
        const now = new Date().toISOString();
        const incomes: Income[] = setup.incomes.map(({ id, ...rest }) => {
          const prev = id ? d.incomes.find((i) => i.id === id) : undefined;
          return prev ? { ...prev, ...rest, updatedAt: now } : { ...rest, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
        });
        const costs = d.costs.map((c) => {
          const isSaving = c.category === 'saving';
          const wantSaving = setup.savingIds.has(c.id);
          if (isSaving === wantSaving) return c;
          // 저축에서 빼면 원래 분류를 알 수 없어 '기타'로 둔다
          return { ...c, category: wantSaving ? ('saving' as const) : ('etc' as const), updatedAt: now };
        });
        return {
          ...d,
          incomes: normalizePrimary(incomes),
          costs: [...costs, ...setup.newSavings.map(createCost)],
          budget: setup.budget,
        };
      }),
    [commit],
  );

  /** '남는 돈' 끄기: 수입·지출 기록은 남겨 두고 설정만 지운다 */
  const disableBudget = useCallback(() => commit((d) => ({ ...d, budget: undefined })), [commit]);

  return {
    data,
    costs: data.costs,
    methods: data.paymentMethods,
    loaded,
    saveCost,
    removeCost,
    saveMethod,
    removeMethod,
    saveSpend,
    removeSpend,
    saveBudgetSetup,
    disableBudget,
  };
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
