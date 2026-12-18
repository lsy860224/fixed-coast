import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { budgetStatus } from '../domain/budget';
import type { BudgetSettings, FixedCost, Income, PaymentMethod, SpendEntry } from '../domain/types';
import { BudgetCard } from './BudgetCard';
import { BudgetDetail } from './BudgetDetail';
import { BudgetSetup } from './BudgetSetup';
import { SpendForm } from './SpendForm';

// 화면이 그려지는지만 확인하는 연기 테스트 (가짜 데이터)
const t = '';
const costs: FixedCost[] = [
  { id: 'c1', name: '월세', amount: 650000, cycle: 'monthly', billingDay: 25, category: 'housing', active: true, createdAt: t, updatedAt: t },
  { id: 'c2', name: '적금', amount: 500000, cycle: 'monthly', billingDay: 26, category: 'saving', active: true, createdAt: t, updatedAt: t },
];
const incomes: Income[] = [
  { id: 'i1', name: '월급', amount: 3500000, day: 25, holidayRule: 'before', primary: true, active: true, createdAt: t, updatedAt: t },
];
const methods: PaymentMethod[] = [{ id: 'A', name: 'A카드', type: 'credit', createdAt: t, updatedAt: t }];
const spends: SpendEntry[] = [
  { id: 's1', date: '2026-12-01', amount: 120000, paymentMethodId: 'A', memo: '장보기', createdAt: t, updatedAt: t },
  { id: 's2', date: '2026-12-15', amount: 300000, createdAt: t, updatedAt: t },
  { id: 's3', date: '2026-12-17', amount: -12000, memo: '환불', createdAt: t, updatedAt: t },
];
const settings: BudgetSettings = { period: 'income', weekStartsOn: 1, bufferPercent: 5, surplus: 'save', startedOn: '2026-11-25' };
const today = '2026-12-18';
const status = budgetStatus({ costs, incomes, extraIncomes: [], spends, settings }, today);
const noop = () => {};

describe('남는 돈 화면', () => {
  it('설정 전에는 안내 카드', () => {
    const html = renderToStaticMarkup(createElement(BudgetCard, { today, onOpen: noop, onSetup: noop }));
    expect(html).toContain('남는 돈 설정');
  });

  it('이번 주 남은 돈 카드', () => {
    const html = renderToStaticMarkup(createElement(BudgetCard, { status, today, onOpen: noop, onSetup: noop }));
    expect(html).toContain('이번 주 남은 돈');
    expect(html).toContain('요일까지');
  });

  it('예산 상세', () => {
    const html = renderToStaticMarkup(
      createElement(BudgetDetail, { status, spends, methods, onEditSpend: noop, onAddSpend: noop, onSettings: noop, onClose: noop }),
    );
    expect(html).toContain('생활비');
    expect(html).toContain('이번 주');
  });

  it('설정 화면', () => {
    const html = renderToStaticMarkup(
      createElement(BudgetSetup, { costs, incomes, extraIncomes: [], spends, budget: settings, today, onSubmit: noop, onCancel: noop, onDisable: noop }),
    );
    expect(html).toContain('남는 돈 설정');
  });

  it('지출 입력', () => {
    const html = renderToStaticMarkup(createElement(SpendForm, { methods, lastMethodId: 'A', today, onSubmit: noop, onCancel: noop }));
    expect(html).toContain('지출 기록');
    const edit = renderToStaticMarkup(createElement(SpendForm, { initial: spends[2], methods, today, onSubmit: noop, onCancel: noop, onDelete: noop }));
    expect(edit).toContain('지출 수정');
  });
});
