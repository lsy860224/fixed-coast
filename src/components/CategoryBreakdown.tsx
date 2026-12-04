import { formatKrw, type Summary } from '../domain/calc';
import { CATEGORY_LABEL, type Category } from '../domain/types';

export function CategoryBreakdown({ summary }: { summary: Summary }) {
  const rows = (Object.entries(summary.byCategory) as [Category, number][]).sort((a, b) => b[1] - a[1]);
  const total = summary.monthlyEquivalent || 1;

  if (rows.length === 0) {
    return <p className="muted center">항목을 추가하면 카테고리별 비중이 표시됩니다.</p>;
  }

  return (
    <section className="card" aria-label="카테고리별 월 환산">
      <h2 className="card-title">카테고리별 (월 환산)</h2>
      <ul className="bars">
        {rows.map(([cat, amount]) => {
          const pct = Math.round((amount / total) * 100);
          return (
            <li key={cat}>
              <div className="bar-head">
                <span>{CATEGORY_LABEL[cat]}</span>
                <span className="num">
                  {formatKrw(amount)} <span className="muted">· {pct}%</span>
                </span>
              </div>
              <div className="bar-track">
                <div className={`bar-fill cat-${cat}`} style={{ width: `${Math.max(pct, 2)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
