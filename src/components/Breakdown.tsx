import { formatKrw, type IsoDate } from '../domain/calc';
import { groupByPaymentMethod } from '../domain/paymentMethod';
import type { Summary } from '../domain/schedule';
import { CATEGORY_LABEL, type Category, type FixedCost, type PaymentMethod } from '../domain/types';

export type BreakdownMode = 'category' | 'method';
export const BREAKDOWN_MODES: readonly BreakdownMode[] = ['category', 'method'];

interface Bar {
  key: string;
  label: string;
  amount: number;
  /** 막대 색 클래스 (카테고리 색 / 결제수단은 강조색) */
  tone: string;
  /** 막대 아래 보조 설명 */
  sub?: string;
}

interface Props {
  costs: FixedCost[];
  methods: PaymentMethod[];
  summary: Summary;
  today: IsoDate;
  month: number;
  mode: BreakdownMode;
  onModeChange: (m: BreakdownMode) => void;
}

export function Breakdown({ costs, methods, summary, today, month, mode, onModeChange }: Props) {
  const bars: Bar[] =
    mode === 'category'
      ? (Object.entries(summary.byCategory) as [Category, number][])
          .sort((a, b) => b[1] - a[1])
          .map(([cat, amount]) => ({ key: cat, label: CATEGORY_LABEL[cat], amount, tone: `cat-${cat}` }))
      : groupByPaymentMethod(costs, methods, today)
          .filter((g) => g.activeCount > 0)
          .map((g) => ({
            key: g.key || 'unassigned',
            label: g.label,
            amount: g.monthlyEquivalent,
            tone: g.key ? 'tone-accent' : 'tone-muted',
            sub: `${g.activeCount}건 · ${month}월 출금 ${formatKrw(g.dueThisMonth)}`,
          }));

  const total = summary.monthlyEquivalent || 1;

  return (
    <section className="card" aria-label="월 환산 비중">
      <div className="card-head">
        <h2 className="card-title">월 환산 비중</h2>
        <div className="segmented small" role="radiogroup" aria-label="비중 기준">
          {BREAKDOWN_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => onModeChange(m)}>
              {m === 'category' ? '카테고리' : '결제수단'}
            </button>
          ))}
        </div>
      </div>

      {bars.length === 0 ? (
        <p className="muted center">항목을 추가하면 비중이 표시됩니다.</p>
      ) : (
        <ul className="bars">
          {bars.map((b) => {
            const pct = Math.round((b.amount / total) * 100);
            return (
              <li key={b.key}>
                <div className="bar-head">
                  <span className="bar-label">{b.label}</span>
                  <span className="num">
                    {formatKrw(b.amount)} <span className="muted">· {pct}%</span>
                  </span>
                </div>
                <div className="bar-track">
                  <div className={`bar-fill ${b.tone}`} style={{ width: `${Math.max(pct, 2)}%` }} />
                </div>
                {b.sub && <p className="bar-sub muted">{b.sub}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
