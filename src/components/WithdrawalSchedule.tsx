import { useMemo } from 'react';
import { addMonths, daysBetween, formatDday, formatKrw, formatMonthDay, monthRange, parseIso, type IsoDate } from '../domain/calc';
import { withdrawalSchedule, type WithdrawalEvent } from '../domain/schedule';
import type { FixedCost, PaymentMethod } from '../domain/types';

interface Props {
  costs: FixedCost[];
  methods: PaymentMethod[];
  today: IsoDate;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** 오늘부터 다음 달 말까지 통장에서 나가는 일정. 신용카드는 결제일별로 이용기간 승인분을 묶어 보여준다. */
export function WithdrawalSchedule({ costs, methods, today, selectedId, onSelect }: Props) {
  const months = useMemo(() => {
    const { y, m } = parseIso(today);
    const next = addMonths(y, m, 1);
    const events = withdrawalSchedule(costs, methods, today, monthRange(next.y, next.m).end);
    const byMonth = new Map<number, { month: number; events: WithdrawalEvent[]; total: number }>();
    for (const ev of events) {
      const month = parseIso(ev.date).m;
      const bucket = byMonth.get(month) ?? { month, events: [], total: 0 };
      bucket.events.push(ev);
      bucket.total += ev.total;
      byMonth.set(month, bucket);
    }
    return [...byMonth.values()];
  }, [costs, methods, today]);

  if (months.length === 0) {
    return <p className="muted center">다음 달 말까지 예정된 출금이 없어요.</p>;
  }

  const thisMonth = parseIso(today).m;

  return (
    <div className="cost-groups" aria-label="출금 일정">
      {months.map((b) => (
        <section key={b.month} className="cost-group">
          <header className="group-head">
            <span className="group-name">{b.month === thisMonth ? `${b.month}월 남은 출금` : `${b.month}월 출금`}</span>
            <span className="group-sum num">{formatKrw(b.total)}</span>
          </header>
          <ul className="cost-list">
            {b.events.map((ev) => (
              <EventCard key={ev.key} ev={ev} today={today} selectedId={selectedId} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function EventCard({
  ev,
  today,
  selectedId,
  onSelect,
}: {
  ev: WithdrawalEvent;
  today: IsoDate;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const days = daysBetween(today, ev.date);
  const head = (
    <span className="event-head">
      <span className="event-date">
        {formatMonthDay(ev.date, true)} <span className={`dday${days <= 3 ? ' soon' : ''}`}>{formatDday(days)}</span>
      </span>
      <span className="cost-amount num">{formatKrw(ev.total)}</span>
    </span>
  );

  // 카드 대금: 이용기간 승인분을 펼쳐 보여준다
  if (ev.cycle && ev.method) {
    return (
      <li className="event card-bill">
        {head}
        <span className="event-title">
          {ev.method.name} 대금
          <span className="cost-meta">
            {' '}
            · {formatMonthDay(ev.cycle.start)}~{formatMonthDay(ev.cycle.end)} 승인분
          </span>
        </span>
        <ul className="event-lines">
          {ev.charges.map((ch) => (
            <li key={`${ch.cost.id}-${ch.chargeDate}`}>
              <button
                type="button"
                className={`event-line${ch.cost.id === selectedId ? ' selected' : ''}`}
                onClick={() => onSelect(ch.cost.id)}
              >
                <span className={`dot cat-${ch.cost.category}`} aria-hidden />
                <span className="event-line-name">{ch.cost.name}</span>
                <span className="cost-meta">{formatMonthDay(ch.chargeDate)} 승인</span>
                <span className="num">{formatKrw(ch.cost.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      </li>
    );
  }

  const ch = ev.charges[0]!;
  return (
    <li className="event">
      <button
        type="button"
        className={`event-direct${ch.cost.id === selectedId ? ' selected' : ''}`}
        onClick={() => onSelect(ch.cost.id)}
      >
        {head}
        <span className="event-title">
          <span className={`dot cat-${ch.cost.category}`} aria-hidden /> {ch.cost.name}
          <span className="cost-meta"> · {ev.method?.name ?? '결제수단 미지정'}</span>
        </span>
      </button>
    </li>
  );
}
