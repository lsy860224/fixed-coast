import { daysBetween, formatDday, formatKrw, nextPaymentDate, parseIso, type IsoDate } from '../domain/calc';
import { CATEGORY_LABEL, CYCLE_LABEL, type FixedCost } from '../domain/types';

interface Props {
  costs: FixedCost[];
  today: IsoDate;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function CostList({ costs, today, selectedId, onSelect }: Props) {
  if (costs.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">아직 등록된 고정비가 없어요</p>
        <p className="muted">월세·통신비·구독료처럼 매달 나가는 비용을 추가해 보세요.</p>
      </div>
    );
  }

  const rows = costs
    .map((c) => {
      const next = nextPaymentDate(c, today);
      return { c, next, days: daysBetween(today, next) };
    })
    .sort((a, b) => Number(b.c.active) - Number(a.c.active) || a.days - b.days);

  return (
    <ul className="cost-list" aria-label="고정비 목록">
      {rows.map(({ c, next, days }) => {
        const { m, d } = parseIso(next);
        return (
          <li key={c.id}>
            <button
              type="button"
              className={`cost-row${c.id === selectedId ? ' selected' : ''}${c.active ? '' : ' inactive'}`}
              onClick={() => onSelect(c.id)}
            >
              <span className={`dot cat-${c.category}`} aria-hidden />
              <span className="cost-main">
                <span className="cost-name">{c.name}</span>
                <span className="cost-meta">
                  {CATEGORY_LABEL[c.category]}
                  {c.paymentMethod ? ` · ${c.paymentMethod}` : ''}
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
      })}
    </ul>
  );
}
