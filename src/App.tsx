import { useMemo, useState, type ReactNode } from 'react';
import { BREAKDOWN_MODES, Breakdown, type BreakdownMode } from './components/Breakdown';
import { BudgetCard } from './components/BudgetCard';
import { BudgetDetail } from './components/BudgetDetail';
import { BudgetSetup } from './components/BudgetSetup';
import { CostForm } from './components/CostForm';
import { SpendForm } from './components/SpendForm';
import { CostList, LIST_MODES, LIST_MODE_LABEL, type ListMode } from './components/CostList';
import { PaymentMethodForm, PaymentMethodList } from './components/PaymentMethodPanel';
import { SummaryCard } from './components/SummaryCard';
import { budgetStatus } from './domain/budget';
import { parseIso } from './domain/calc';
import { sortMethodsByUsage, usageCount } from './domain/paymentMethod';
import { summarize } from './domain/schedule';
import type { FixedCostInput, PaymentMethodInput, SpendInput } from './domain/types';
import { useAppData, useBackButton, useIsWide, usePreference, useToday } from './hooks';

type Panel =
  | { mode: 'none' }
  | { mode: 'new' }
  | { mode: 'edit'; id: string }
  | { mode: 'methods' }
  | { mode: 'method-new' }
  | { mode: 'method-edit'; id: string }
  | { mode: 'budget' }
  | { mode: 'budget-setup' }
  | { mode: 'spend-new'; fromBudget?: boolean }
  | { mode: 'spend-edit'; id: string; fromBudget?: boolean };

const NONE: Panel = { mode: 'none' };

/** 펼친 화면 오른쪽 칸의 기본 내용 */
type DetailMode = 'budget' | 'breakdown';
const DETAIL_MODES: readonly DetailMode[] = ['budget', 'breakdown'];

export default function App() {
  const { data, costs, methods, loaded, saveCost, removeCost, saveMethod, removeMethod, saveSpend, removeSpend, saveBudgetSetup, disableBudget } =
    useAppData();
  const today = useToday();
  const wide = useIsWide();
  const [panel, setPanel] = useState<Panel>(NONE);
  const [listMode, setListMode] = usePreference<ListMode>('listMode', 'date', LIST_MODES);
  const [breakdownMode, setBreakdownMode] = usePreference<BreakdownMode>('breakdownMode', 'category', BREAKDOWN_MODES);
  const [detailMode, setDetailMode] = usePreference<DetailMode>('detailMode', 'budget', DETAIL_MODES);

  const summary = useMemo(() => summarize(costs, methods, today), [costs, methods, today]);
  const sortedMethods = useMemo(() => sortMethodsByUsage(methods, costs), [methods, costs]);
  const month = parseIso(today).m;

  const budget = useMemo(
    () =>
      data.budget
        ? budgetStatus(
            { costs: data.costs, incomes: data.incomes, extraIncomes: data.extraIncomes, spends: data.spends, settings: data.budget },
            today,
          )
        : undefined,
    [data, today],
  );
  // 새 지출의 기본 결제수단: 마지막으로 기록한 지출의 것
  const lastMethodId = useMemo(
    () => [...data.spends].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((s) => s.paymentMethodId)?.paymentMethodId,
    [data.spends],
  );

  const editingCost = panel.mode === 'edit' ? costs.find((c) => c.id === panel.id) : undefined;
  const editingMethod = panel.mode === 'method-edit' ? methods.find((m) => m.id === panel.id) : undefined;
  const editingSpend = panel.mode === 'spend-edit' ? data.spends.find((s) => s.id === panel.id) : undefined;
  const close = () => setPanel(NONE);
  const backToMethods = () => setPanel({ mode: 'methods' });
  /** 지출 시트를 닫을 때: 예산 상세에서 열었으면 (커버 화면) 상세로 돌아간다 */
  const closeSpend = () => setPanel(!wide && 'fromBudget' in panel && panel.fromBudget ? { mode: 'budget' } : NONE);
  const openBudget = () => {
    if (wide) {
      setDetailMode('budget');
      setPanel(NONE);
    } else setPanel({ mode: 'budget' });
  };

  useBackButton(() => {
    switch (panel.mode) {
      case 'none':
        return false;
      case 'method-new':
      case 'method-edit':
        setPanel({ mode: 'methods' });
        return true;
      case 'spend-new':
      case 'spend-edit':
        closeSpend();
        return true;
      case 'budget-setup':
        setPanel(data.budget && !wide ? { mode: 'budget' } : NONE);
        return true;
      default:
        setPanel(NONE);
        return true;
    }
  });

  const submitSpend = (input: SpendInput) => {
    saveSpend(panel.mode === 'spend-edit' ? panel.id : null, input);
    closeSpend();
  };

  const deleteSpend = () => {
    if (!editingSpend) return;
    if (window.confirm('이 지출을 삭제할까요?')) {
      removeSpend(editingSpend.id);
      closeSpend();
    }
  };

  const turnOffBudget = () => {
    if (window.confirm('남는 돈을 끌까요?\n수입·지출 기록은 남아 있어서 다시 켜면 이어서 쓸 수 있어요.')) {
      disableBudget();
      close();
    }
  };

  const submitCost = (input: FixedCostInput, newMethodName?: string) => {
    saveCost(panel.mode === 'edit' ? panel.id : null, input, newMethodName);
    close();
  };

  const deleteCost = () => {
    if (!editingCost) return;
    if (window.confirm(`'${editingCost.name}' 항목을 삭제할까요?`)) {
      removeCost(editingCost.id);
      close();
    }
  };

  const submitMethod = (input: PaymentMethodInput) => {
    saveMethod(panel.mode === 'method-edit' ? panel.id : null, input);
    backToMethods();
  };

  const deleteMethod = () => {
    if (!editingMethod) return;
    const used = usageCount(costs).get(editingMethod.id) ?? 0;
    const note = used > 0 ? `\n이 결제수단을 쓰는 ${used}개 항목은 '미지정'이 됩니다.` : '';
    if (window.confirm(`'${editingMethod.name}'을(를) 삭제할까요?${note}`)) {
      removeMethod(editingMethod.id);
      backToMethods();
    }
  };

  let panelContent: ReactNode = null;
  switch (panel.mode) {
    case 'new':
    case 'edit':
      if (panel.mode === 'new' || editingCost) {
        panelContent = (
          <CostForm
            key={panel.mode === 'edit' ? panel.id : 'new'}
            initial={editingCost}
            methods={sortedMethods}
            today={today}
            onSubmit={submitCost}
            onCancel={close}
            onDelete={panel.mode === 'edit' ? deleteCost : undefined}
          />
        );
      }
      break;
    case 'methods':
      panelContent = (
        <PaymentMethodList
          methods={sortedMethods}
          costs={costs}
          onSelect={(id) => setPanel({ mode: 'method-edit', id })}
          onAdd={() => setPanel({ mode: 'method-new' })}
          onClose={close}
        />
      );
      break;
    case 'method-new':
    case 'method-edit':
      if (panel.mode === 'method-new' || editingMethod) {
        panelContent = (
          <PaymentMethodForm
            key={panel.mode === 'method-edit' ? panel.id : 'method-new'}
            initial={editingMethod}
            usage={editingMethod ? (usageCount(costs).get(editingMethod.id) ?? 0) : 0}
            today={today}
            onSubmit={submitMethod}
            onCancel={backToMethods}
            onDelete={panel.mode === 'method-edit' ? deleteMethod : undefined}
          />
        );
      }
      break;
    case 'spend-new':
    case 'spend-edit':
      if (panel.mode === 'spend-new' || editingSpend) {
        panelContent = (
          <SpendForm
            key={panel.mode === 'spend-edit' ? panel.id : 'spend-new'}
            initial={editingSpend}
            methods={sortedMethods}
            lastMethodId={lastMethodId}
            today={today}
            onSubmit={submitSpend}
            onCancel={closeSpend}
            onDelete={panel.mode === 'spend-edit' ? deleteSpend : undefined}
          />
        );
      }
      break;
    case 'budget-setup':
      panelContent = (
        <BudgetSetup
          costs={costs}
          incomes={data.incomes}
          extraIncomes={data.extraIncomes}
          spends={data.spends}
          budget={data.budget}
          today={today}
          onSubmit={(r) => {
            saveBudgetSetup(r);
            openBudget();
          }}
          onCancel={() => setPanel(data.budget && !wide ? { mode: 'budget' } : NONE)}
          onDisable={data.budget ? turnOffBudget : undefined}
        />
      );
      break;
    case 'budget':
      if (budget && !wide) panelContent = budgetDetail(true);
      break;
  }

  function budgetDetail(asSheet: boolean) {
    return budget ? (
      <BudgetDetail
        status={budget}
        spends={data.spends}
        methods={methods}
        selectedSpendId={panel.mode === 'spend-edit' ? panel.id : null}
        onEditSpend={(id) => setPanel({ mode: 'spend-edit', id, fromBudget: true })}
        onAddSpend={() => setPanel({ mode: 'spend-new', fromBudget: true })}
        onSettings={() => setPanel({ mode: 'budget-setup' })}
        onClose={asSheet ? close : undefined}
      />
    ) : null;
  }

  const breakdown = (
    <Breakdown
      costs={costs}
      methods={methods}
      summary={summary}
      today={today}
      month={month}
      mode={breakdownMode}
      onModeChange={setBreakdownMode}
    />
  );

  return (
    <div className={`app${wide ? ' wide' : ''}`}>
      <header className="topbar">
        <h1>고정비</h1>
        <div className="topbar-actions">
          <button
            type="button"
            className={`btn ghost${panel.mode.startsWith('method') ? ' active' : ''}`}
            onClick={() => setPanel({ mode: 'methods' })}
          >
            결제수단
          </button>
          {wide && (
            <button type="button" className={`btn ${budget ? 'ghost' : 'primary'}`} onClick={() => setPanel({ mode: 'new' })}>
              + 고정비
            </button>
          )}
          {wide && budget && (
            <button type="button" className="btn primary" onClick={() => setPanel({ mode: 'spend-new' })}>
              + 지출
            </button>
          )}
        </div>
      </header>

      <main className="layout">
        <section className="pane pane-list">
          {loaded && (
            <BudgetCard status={budget} today={today} onOpen={openBudget} onSetup={() => setPanel({ mode: 'budget-setup' })} />
          )}
          <SummaryCard summary={summary} month={month} />
          {loaded && costs.length > 0 && (
            <div className="list-toolbar">
              <span className="muted">{costs.length}개 항목</span>
              <div className="segmented small" role="radiogroup" aria-label="목록 보기">
                {LIST_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={listMode === m}
                    className={listMode === m ? 'on' : ''}
                    onClick={() => setListMode(m)}
                  >
                    {LIST_MODE_LABEL[m]}
                  </button>
                ))}
              </div>
            </div>
          )}
          {loaded && (
            <CostList
              costs={costs}
              methods={methods}
              today={today}
              mode={listMode}
              selectedId={panel.mode === 'edit' ? panel.id : null}
              onSelect={(id) => setPanel({ mode: 'edit', id })}
            />
          )}
          {!wide && costs.length > 0 && breakdown}
        </section>

        {wide && (
          <section className="pane pane-detail">
            {panelContent ?? (
              <>
                {budget && (
                  <div className="segmented small detail-tabs" role="radiogroup" aria-label="오른쪽 보기">
                    {DETAIL_MODES.map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={detailMode === m} className={detailMode === m ? 'on' : ''} onClick={() => setDetailMode(m)}>
                        {m === 'budget' ? '남는 돈' : '비중'}
                      </button>
                    ))}
                  </div>
                )}
                {budget && detailMode === 'budget' ? budgetDetail(false) : breakdown}
              </>
            )}
          </section>
        )}
      </main>

      {!wide && (
        <>
          {!panelContent &&
            (budget ? (
              <div className="fab-stack">
                <button type="button" className="fab small" aria-label="고정비 추가" onClick={() => setPanel({ mode: 'new' })}>
                  <span className="fab-text">고정비</span>+
                </button>
                <button type="button" className="fab wide-fab" aria-label="지출 기록" onClick={() => setPanel({ mode: 'spend-new' })}>
                  지출 +
                </button>
              </div>
            ) : (
              <button type="button" className="fab" aria-label="고정비 추가" onClick={() => setPanel({ mode: 'new' })}>
                +
              </button>
            ))}
          {panelContent && (
            <div className="sheet" role="dialog" aria-modal="true">
              {panelContent}
            </div>
          )}
        </>
      )}
    </div>
  );
}
