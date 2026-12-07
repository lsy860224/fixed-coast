import { daysBetween, formatDday, formatKrw, formatMonthDay, nextPaymentDate, type IsoDate } from '../domain/calc';
import { UNASSIGNED, groupByPaymentMethod } from '../domain/paymentMethod';
import { withdrawalDate } from '../domain/settlement';
import { CATEGORY_LABEL, CYCLE_LABEL, PAYMENT_METHOD_TYPE_LABEL, type FixedCost, type PaymentMethod } from '../domain/types';
import { WithdrawalSchedule } from './WithdrawalSchedule';

export type ListMode = 'date' | 'method' | 'schedule';
export const LIST_MODES: readonly ListMode[] = ['date', 'method', 'schedule'];
export const LIST_MODE_LABEL: Record<ListMode, string> = { date: '결제일순', method: '결제수단별', schedule: '출금일정' };

interface Props {
  costs: FixedCost[];
  methods: PaymentMethod[];
  today: IsoDate;
  mode: ListMode;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface Row {
  c: FixedCost;
  method?: PaymentMethod;
  /** 다음 결제(승인)일 */
  next: IsoDate;
  /** 그 결제의 실제 출금일 (신용카드면 카드 결제일) */
  withdrawal: IsoDate;
  days: number;
}

/** 활성 항목 먼저, 그다음 다음 결제일이 가까운 순 */
function toRows(costs: readonly FixedCost[], byId: Map<string, PaymentMethod>, today: IsoDate): Row[] {
  return costs
    .map((c) => {
      const method = c.paymentMethodId ? byId.get(c.paymentMethodId) : undefined;
      const next = nextPaymentDate(c, today);
      return { c, method, next, withdrawal: withdrawalDate(next, method), days: daysBetween(today, next) };
    })
    .sort((a, b) => Number(b.c.active) - Number(a.c.active) || a.days - b.days);
}

export function CostList({ costs, methods, today, mode, selectedId, onSelect }: Props) {
  if (costs.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">아직 등록된 고정비가 없어요</p>
        <p className="muted">월세·통신비·구독료처럼 매달 나가는 비용을 추가해 보세요.</p>
      </div>
    );
  }

  if (mode === 'schedule') {
    return <WithdrawalSchedule costs={costs} methods={methods} today={today} selectedId={selectedId} onSelect={onSelect} />;
  }

  const byId = new Map(methods.map((m) => [m.id, m]));

  if (mode === 'date') {
    return (
      <ul className="cost-list" aria-label="고정비 목록 (결제일순)">
        {toRows(costs, byId, today).map((r) => (
          <CostRow key={r.c.id} row={r} selected={r.c.id === selectedId} showMethod onSelect={onSelect} />
        ))}
      </ul>
    );
  }

  return (
    <div className="cost-groups" aria-label="고정비 목록 (결제수단별)">
      {groupByPaymentMethod(costs, methods, today).map((g) => (
        <section key={g.key || 'unassigned'} className="cost-group">
          <header className={`group-head${g.key === UNASSIGNED ? ' unassigned' : ''}`}>
            <span className="group-name">
              {g.label}
              {g.method && <span className={`badge type-${g.method.type}`}>{PAYMENT_METHOD_TYPE_LABEL[g.method.type]}</span>}
            </span>
            <span className="group-sum num">
              {g.activeCount > 0 ? `${g.activeCount}건 · 월 ${formatKrw(g.monthlyEquivalent)}` : '일시정지만'}
            </span>
          </header>
          <ul className="cost-list">
            {toRows(g.costs, byId, today).map((r) => (
              <CostRow key={r.c.id} row={r} selected={r.c.id === selectedId} showMethod={false} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CostRow({
  row: { c, method, next, withdrawal, days },
  selected,
  showMethod,
  onSelect,
}: {
  row: Row;
  selected: boolean;
  showMethod: boolean;
  onSelect: (id: string) => void;
}) {
  const deferred = withdrawal !== next;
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
            {showMethod && method ? ` · ${method.name}` : ''}
          </span>
        </span>
        <span className="cost-side">
          <span className="cost-amount num">{formatKrw(c.amount)}</span>
          <span className="cost-meta">
            {c.active ? (
              <>
                {CYCLE_LABEL[c.cycle]} · {formatMonthDay(next)}{' '}
                <span className={`dday${days <= 3 ? ' soon' : ''}`}>{formatDday(days)}</span>
                {deferred ? ` → ${formatMonthDay(withdrawal)} 출금` : ''}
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
