import { useMemo, useState } from 'react';
import { CategoryBreakdown } from './components/CategoryBreakdown';
import { CostForm } from './components/CostForm';
import { CostList } from './components/CostList';
import { SummaryCard } from './components/SummaryCard';
import { parseIso, summarize } from './domain/calc';
import type { FixedCostInput } from './domain/types';
import { useBackButton, useCosts, useIsWide, useToday } from './hooks';

type Panel = { mode: 'none' } | { mode: 'new' } | { mode: 'edit'; id: string };

export default function App() {
  const { costs, loaded, add, update, remove } = useCosts();
  const today = useToday();
  const wide = useIsWide();
  const [panel, setPanel] = useState<Panel>({ mode: 'none' });

  const summary = useMemo(() => summarize(costs, today), [costs, today]);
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
      onSubmit={submit}
      onCancel={close}
      onDelete={panel.mode === 'edit' ? del : undefined}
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
          <SummaryCard summary={summary} month={parseIso(today).m} />
          {loaded && (
            <CostList
              costs={costs}
              today={today}
              selectedId={panel.mode === 'edit' ? panel.id : null}
              onSelect={(id) => setPanel({ mode: 'edit', id })}
            />
          )}
          {!wide && costs.length > 0 && <CategoryBreakdown summary={summary} />}
        </section>

        {wide && (
          <section className="pane pane-detail">{form || <CategoryBreakdown summary={summary} />}</section>
        )}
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
