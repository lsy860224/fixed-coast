import { daysBetween, formatDday, formatKrw, nextPaymentDate, parseIso, type IsoDate } from '../domain/calc';
import { UNASSIGNED, groupByPaymentMethod } from '../domain/paymentMethod';
import { CATEGORY_LABEL, CYCLE_LABEL, type FixedCost } from '../domain/types';

export type ListMode = 'date' | 'method';
export const LIST_MODES: readonly ListMode[] = ['date', 'method'];

interface Props {
  costs: FixedCost[];
  today: IsoDate;
  mode: ListMode;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface Row {
  c: FixedCost;
  next: IsoDate;
  days: number;
}

/** 활성 항목 먼저, 그다음 다음 결제일이 가까운 순 */
function toRows(costs: readonly FixedCost[], today: IsoDate): Row[] {
  return costs
    .map((c) => {
      const next = nextPaymentDate(c, today);
      return { c, next, days: daysBetween(today, next) };
    })
    .sort((a, b) => Number(b.c.active) - Number(a.c.active) || a.days - b.days);
}

export function CostList({ costs, today, mode, selectedId, onSelect }: Props) {
  if (costs.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">아직 등록된 고정비가 없어요</p>
        <p className="muted">월세·통신비·구독료처럼 매달 나가는 비용을 추가해 보세요.</p>
      </div>
    );
  }

  if (mode === 'date') {
    return (
      <ul className="cost-list" aria-label="고정비 목록 (결제일순)">
        {toRows(costs, today).map((r) => (
          <CostRow key={r.c.id} row={r} selected={r.c.id === selectedId} showMethod onSelect={onSelect} />
        ))}
      </ul>
    );
  }

  return (
    <div className="cost-groups" aria-label="고정비 목록 (결제수단별)">
      {groupByPaymentMethod(costs, today).map((g) => (
        <section key={g.key || 'unassigned'} className="cost-group">
          <header className={`group-head${g.key === UNASSIGNED ? ' unassigned' : ''}`}>
            <span className="group-name">{g.label}</span>
            <span className="group-sum num">
              {g.activeCount > 0 ? `${g.activeCount}건 · 월 ${formatKrw(g.monthlyEquivalent)}` : '일시정지만'}
            </span>
          </header>
          <ul className="cost-list">
            {toRows(g.costs, today).map((r) => (
              <CostRow key={r.c.id} row={r} selected={r.c.id === selectedId} showMethod={false} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CostRow({
  row: { c, next, days },
  selected,
  showMethod,
  onSelect,
}: {
  row: Row;
  selected: boolean;
  showMethod: boolean;
  onSelect: (id: string) => void;
}) {
  const { m, d } = parseIso(next);
  return (
    <li>
      <button
        type="button"
        className={`cost-row${selected ? ' selected' : ''}${c.active ? '' : ' inactive'}`}
        onClick={() => onSelect(c.id)}
      >
        <span className={`dot cat-${c.category}`} aria-hidden />
        <span className="cost-main">
          <span className="cost-name">{c.name}</span>
          <span className="cost-meta">
            {CATEGORY_LABEL[c.category]}
            {showMethod && c.paymentMethod ? ` · ${c.paymentMethod}` : ''}
          </span>
        </span>
        <span className="cost-side">
          <span className="cost-amount num">{formatKrw(c.amount)}</span>
          <span className="cost-meta">
            {c.active ? (
              <>
                {CYCLE_LABEL[c.cycle]} · {m}/{d}{' '}
                <span className={`dday${days <= 3 ? ' soon' : ''}`}>{formatDday(days)}</span>
              </>
            ) : (
              '일시정지'
            )}
          </span>
        </span>
      </button>
    </li>
  );
}
