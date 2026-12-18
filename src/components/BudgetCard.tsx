import type { PeriodStatus } from '../domain/budget';
import { daysBetween, formatKrw, formatMonthDay, weekdayOf, type IsoDate } from '../domain/calc';

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

interface Props {
  /** 남는 돈이 설정되지 않았으면 undefined */
  status?: PeriodStatus;
  today: IsoDate;
  onOpen: () => void;
  onSetup: () => void;
}

/** 이번 주 남은 돈 (커버 화면 맨 위). 탭하면 예산 상세 */
export function BudgetCard({ status, today, onOpen, onSetup }: Props) {
  if (!status) {
    return (
      <section className="card budget-invite" aria-label="남는 돈">
        <p className="budget-invite-text">수입을 넣으면 이번 주 쓸 수 있는 돈을 알려드려요.</p>
        <button type="button" className="btn primary" onClick={onSetup}>
          남는 돈 설정
        </button>
      </section>
    );
  }

  if (status.shortfall) {
    return (
      <button type="button" className="card budget-card short" onClick={onOpen} aria-label="남는 돈 상세">
        <p className="budget-label">이번 주 남은 돈</p>
        <p className="budget-total">0원</p>
        <p className="budget-note">고정비와 저축이 수입보다 {formatKrw(status.shortfall)} 많아요.</p>
      </button>
    );
  }

  const week = status.weeks[status.currentWeek];
  if (!week) {
    // 시작일 전 등 이번 주가 계산 범위 밖
    return (
      <button type="button" className="card budget-card" onClick={onOpen} aria-label="남는 돈 상세">
        <p className="budget-label">남는 돈</p>
        <p className="budget-note">{formatMonthDay(status.effectiveStart, true)}부터 계산해요.</p>
      </button>
    );
  }

  const over = week.remaining < 0;
  const used = week.limit > 0 ? Math.min(1, Math.max(0, week.spent / week.limit)) : week.spent > 0 ? 1 : 0;
  const left = daysBetween(today, week.end) + 1;
  const endDow = WEEKDAY[weekdayOf(week.end)];

  return (
    <button type="button" className={`card budget-card${over ? ' over' : ''}`} onClick={onOpen} aria-label="남는 돈 상세">
      <div className="budget-head">
        <p className="budget-label">이번 주 남은 돈</p>
        <p className="budget-limit muted">한도 {formatKrw(week.limit)}</p>
      </div>
      <p className="budget-total">{over ? `${formatKrw(-week.remaining)} 초과` : formatKrw(week.remaining)}</p>
      <div className="budget-track" aria-hidden>
        <div className="budget-fill" style={{ width: `${Math.round(used * 100)}%` }} />
      </div>
      <p className="budget-note">
        {endDow}요일까지 {left}일
        {!over && ` · 하루 ${formatKrw(week.perDayLeft)}`}
        {over && ' · 넘은 만큼 다음 주 한도에서 빠져요'}
      </p>
      {week.carryIn < 0 && <p className="budget-note warn-text">지난주 초과 {formatKrw(-week.carryIn)} 반영</p>}
      {status.bufferLeft === 0 && status.buffer > 0 && <p className="budget-note warn-text">완충 예산을 다 썼어요</p>}
    </button>
  );
}
