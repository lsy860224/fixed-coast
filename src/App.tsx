import { useMemo, useState, type ReactNode } from 'react';
import { BREAKDOWN_MODES, Breakdown, type BreakdownMode } from './components/Breakdown';
import { CostForm } from './components/CostForm';
import { CostList, LIST_MODES, LIST_MODE_LABEL, type ListMode } from './components/CostList';
import { PaymentMethodForm, PaymentMethodList } from './components/PaymentMethodPanel';
import { SummaryCard } from './components/SummaryCard';
import { parseIso } from './domain/calc';
import { sortMethodsByUsage, usageCount } from './domain/paymentMethod';
import { summarize } from './domain/schedule';
import type { FixedCostInput, PaymentMethodInput } from './domain/types';
import { useAppData, useBackButton, useIsWide, usePreference, useToday } from './hooks';

type Panel =
  | { mode: 'none' }
  | { mode: 'new' }
  | { mode: 'edit'; id: string }
  | { mode: 'methods' }
  | { mode: 'method-new' }
  | { mode: 'method-edit'; id: string };

const NONE: Panel = { mode: 'none' };

export default function App() {
  const { costs, methods, loaded, saveCost, removeCost, saveMethod, removeMethod } = useAppData();
  const today = useToday();
  const wide = useIsWide();
  const [panel, setPanel] = useState<Panel>(NONE);
  const [listMode, setListMode] = usePreference<ListMode>('listMode', 'date', LIST_MODES);
  const [breakdownMode, setBreakdownMode] = usePreference<BreakdownMode>('breakdownMode', 'category', BREAKDOWN_MODES);

  const summary = useMemo(() => summarize(costs, methods, today), [costs, methods, today]);
  const sortedMethods = useMemo(() => sortMethodsByUsage(methods, costs), [methods, costs]);
  const month = parseIso(today).m;

  const editingCost = panel.mode === 'edit' ? costs.find((c) => c.id === panel.id) : undefined;
  const editingMethod = panel.mode === 'method-edit' ? methods.find((m) => m.id === panel.id) : undefined;
  const close = () => setPanel(NONE);
  const backToMethods = () => setPanel({ mode: 'methods' });

  useBackButton(() => {
    if (panel.mode === 'none') return false;
    setPanel(panel.mode === 'method-new' || panel.mode === 'method-edit' ? { mode: 'methods' } : NONE);
    return true;
  });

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
            <button type="button" className="btn primary" onClick={() => setPanel({ mode: 'new' })}>
              + 추가
            </button>
          )}
        </div>
      </header>

      <main className="layout">
        <section className="pane pane-list">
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

        {wide && <section className="pane pane-detail">{panelContent ?? breakdown}</section>}
      </main>

      {!wide && (
        <>
          {!panelContent && (
            <button type="button" className="fab" aria-label="고정비 추가" onClick={() => setPanel({ mode: 'new' })}>
              +
            </button>
          )}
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
