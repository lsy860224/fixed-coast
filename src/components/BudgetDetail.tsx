import { useState } from 'react';
import { spendsBetween, type PeriodStatus } from '../domain/budget';
import { formatKrw, formatMonthDay } from '../domain/calc';
import type { PaymentMethod, SpendEntry } from '../domain/types';

interface Props {
  status: PeriodStatus;
  spends: SpendEntry[];
  methods: PaymentMethod[];
  selectedSpendId?: string | null;
  onEditSpend: (id: string) => void;
  onAddSpend: () => void;
  onSettings: () => void;
  /** 커버 화면 시트일 때 닫기 */
  onClose?: () => void;
}

/** 예산 상세: 주기 요약, 주별 막대, 이번 주 지출 목록, 아낀 돈 */
export function BudgetDetail({ status, spends, methods, selectedSpendId, onEditSpend, onAddSpend, onSettings, onClose }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const current = status.weeks[status.currentWeek];
  const week = status.weeks.find((w) => w.start === picked) ?? current;
  const methodName = new Map(methods.map((m) => [m.id, m.name]));
  const listFrom = week?.start ?? status.effectiveStart;
  const listTo = week?.end ?? status.end;
  const list = spendsBetween(spends, listFrom, listTo);
  const maxLimit = Math.max(1, ...status.weeks.map((w) => Math.max(w.limit, w.spent)));

  const flow = [
    { label: '수입', amount: status.income, tone: 'flow-income' },
    { label: '고정비', amount: -status.fixed, tone: 'flow-fixed' },
    { label: '저축', amount: -status.saving, tone: 'flow-saving' },
    { label: '완충', amount: -Math.max(0, status.income - status.fixed - status.saving - status.living), tone: 'flow-buffer' },
  ];

  return (
    <section className="card budget-detail" aria-label="남는 돈 상세">
      <div className="card-head">
        <h2 className="card-title">남는 돈</h2>
        <div className="topbar-actions">
          <button type="button" className="btn ghost small" onClick={onSettings}>
            설정
          </button>
          {onClose && (
            <button type="button" className="btn ghost small" onClick={onClose}>
              닫기
            </button>
          )}
        </div>
      </div>

      <p className="muted period-range">
        {formatMonthDay(status.start, true)} ~ {formatMonthDay(status.end, true)} · {status.days}일
      </p>

      {status.shortfall ? (
        <p className="warn">고정비와 저축이 수입보다 {formatKrw(status.shortfall)} 많아요. 주 예산은 0원이에요.</p>
      ) : (
        <dl className="flow">
          {flow.map((f) => (
            <div key={f.label} className={f.tone}>
              <dt>{f.label}</dt>
              <dd className="num">{f.amount < 0 ? `−${formatKrw(-f.amount)}` : formatKrw(f.amount)}</dd>
            </div>
          ))}
          <div className="flow-living">
            <dt>생활비</dt>
            <dd className="num">{formatKrw(status.living)}</dd>
          </div>
        </dl>
      )}
      {status.effectiveStart > status.start && (
        <p className="muted hint">
          {formatMonthDay(status.effectiveStart)}부터 시작해서 이번 주기는 {formatKrw(status.available)}만 나눠요.
        </p>
      )}
      {status.carryIn < 0 && <p className="hint warn">지난 주기 초과 {formatKrw(-status.carryIn)}이 첫 주에서 빠졌어요.</p>}

      <h3 className="sub-title">
        주별 <span className="muted">· 눌러서 그 주 지출 보기</span>
      </h3>
      <ul className="week-bars">
        {status.weeks.map((w, i) => {
          const over = w.remaining < 0;
          return (
            <li key={w.start} className={w === week ? 'picked' : ''}>
              <button type="button" className="week-bar" aria-pressed={w === week} onClick={() => setPicked(w.start)}>
              <div className="bar-head">
                <span className="bar-label">
                  {formatMonthDay(w.start)}~{formatMonthDay(w.end)}
                  {i === status.currentWeek && <span className="badge">이번 주</span>}
                </span>
                <span className="num">
                  {formatKrw(w.spent)} <span className="muted">/ {formatKrw(w.limit)}</span>
                </span>
              </div>
              <div className="bar-track">
                <div className={`bar-fill ${over ? 'tone-over' : 'tone-accent'}`} style={{ width: `${Math.min(100, Math.round((Math.max(0, w.spent) / maxLimit) * 100))}%` }} />
                <div className="bar-limit" style={{ left: `${Math.min(100, Math.round((Math.max(0, w.limit) / maxLimit) * 100))}%` }} />
              </div>
              {over && w.closed && <p className="bar-sub warn">{formatKrw(-w.remaining)} 초과 → 다음 주에서 빠짐</p>}
              {!over && w.closed && w.remaining > 0 && <p className="bar-sub muted">{formatKrw(w.remaining)} 아낌</p>}
              </button>
            </li>
          );
        })}
      </ul>

      <dl className="summary-grid budget-results">
        <div>
          <dt>아낀 돈 (지난 주들)</dt>
          <dd className="num">{formatKrw(status.saved)}</dd>
        </div>
        <div>
          <dt>남은 완충</dt>
          <dd className="num">
            {formatKrw(status.bufferLeft)} <span className="muted">/ {formatKrw(status.buffer)}</span>
          </dd>
        </div>
      </dl>

      <div className="card-head">
        <h3 className="sub-title">
          {!week ? '지출' : week === current ? '이번 주 지출' : `${formatMonthDay(week.start)}~${formatMonthDay(week.end)} 지출`}
        </h3>
        <button type="button" className="btn primary small" onClick={onAddSpend}>
          + 지출
        </button>
      </div>
      {list.length === 0 ? (
        <p className="muted center">아직 기록이 없어요.</p>
      ) : (
        <ul className="spend-list">
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" className={`spend-row${selectedSpendId === s.id ? ' selected' : ''}`} onClick={() => onEditSpend(s.id)}>
                <span className="spend-date">{formatMonthDay(s.date, true)}</span>
                <span className="spend-main">
                  {s.memo ?? (s.amount < 0 ? '환불' : '지출')}
                  <span className="muted">
                    {s.paymentMethodId && methodName.has(s.paymentMethodId) ? ` · ${methodName.get(s.paymentMethodId)}` : ''}
                    {s.fromBuffer ? ' · 완충' : ''}
                  </span>
                </span>
                <span className={`num spend-amount-cell${s.amount < 0 ? ' refund' : ''}`}>
                  {s.amount < 0 ? `+${formatKrw(-s.amount)}` : formatKrw(s.amount)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
