import { useMemo, useState } from 'react';
import { BREAKDOWN_MODES, Breakdown, type BreakdownMode } from './components/Breakdown';
import { CostForm } from './components/CostForm';
import { CostList, LIST_MODES, type ListMode } from './components/CostList';
import { SummaryCard } from './components/SummaryCard';
import { parseIso, summarize } from './domain/calc';
import { listPaymentMethods } from './domain/paymentMethod';
import type { FixedCostInput } from './domain/types';
import { useBackButton, useCosts, useIsWide, usePreference, useToday } from './hooks';

const LIST_MODE_LABEL: Record<ListMode, string> = { date: '결제일순', method: '결제수단별' };

type Panel = { mode: 'none' } | { mode: 'new' } | { mode: 'edit'; id: string };

export default function App() {
  const { costs, loaded, add, update, remove } = useCosts();
  const today = useToday();
  const wide = useIsWide();
  const [panel, setPanel] = useState<Panel>({ mode: 'none' });
  const [listMode, setListMode] = usePreference<ListMode>('listMode', 'date', LIST_MODES);
  const [breakdownMode, setBreakdownMode] = usePreference<BreakdownMode>('breakdownMode', 'category', BREAKDOWN_MODES);

  const summary = useMemo(() => summarize(costs, today), [costs, today]);
  const paymentMethods = useMemo(() => listPaymentMethods(costs), [costs]);
  const month = parseIso(today).m;
  const editing = panel.mode === 'edit' ? costs.find((c) => c.id === panel.id) : undefined;
  const panelOpen = panel.mode === 'new' || (panel.mode === 'edit' && !!editing);
  const close = () => setPanel({ mode: 'none' });

  useBackButton(() => {
    if (!panelOpen) return false;
    close();
    return true;
  });

  const submit = (input: FixedCostInput) => {
    if (panel.mode === 'edit') update(panel.id, input);
    else add(input);
    close();
  };

  const del = () => {
    if (panel.mode !== 'edit' || !editing) return;
    if (window.confirm(`'${editing.name}' 항목을 삭제할까요?`)) {
      remove(panel.id);
      close();
    }
  };

  const form = panelOpen && (
    <CostForm
      key={panel.mode === 'edit' ? panel.id : 'new'}
      initial={editing}
      paymentMethods={paymentMethods}
      onSubmit={submit}
      onCancel={close}
      onDelete={panel.mode === 'edit' ? del : undefined}
    />
  );

  const breakdown = (
    <Breakdown
      costs={costs}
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
        {wide && (
          <button type="button" className="btn primary" onClick={() => setPanel({ mode: 'new' })}>
            + 추가
          </button>
        )}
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
              today={today}
              mode={listMode}
              selectedId={panel.mode === 'edit' ? panel.id : null}
              onSelect={(id) => setPanel({ mode: 'edit', id })}
            />
          )}
          {!wide && costs.length > 0 && breakdown}
        </section>

        {wide && <section className="pane pane-detail">{form || breakdown}</section>}
      </main>

      {!wide && (
        <>
          {!panelOpen && (
            <button type="button" className="fab" aria-label="고정비 추가" onClick={() => setPanel({ mode: 'new' })}>
              +
            </button>
          )}
          {panelOpen && (
            <div className="sheet" role="dialog" aria-modal="true">
              {form}
            </div>
          )}
        </>
      )}
    </div>
  );
}
