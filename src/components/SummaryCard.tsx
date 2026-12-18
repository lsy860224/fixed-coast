import { formatKrw } from '../domain/calc';
import type { Summary } from '../domain/schedule';

export function SummaryCard({ summary, month }: { summary: Summary; month: number }) {
  return (
    <section className="card summary" aria-label="요약">
      <p className="summary-label">월 고정비 (월 환산)</p>
      <p className="summary-total">{formatKrw(summary.monthlyEquivalent)}</p>
      <dl className="summary-grid">
        <div>
          <dt>{month}월 실제 출금</dt>
          <dd>{formatKrw(summary.dueThisMonth)}</dd>
        </div>
        <div>
          <dt>이번 달 남은 출금</dt>
          <dd>{formatKrw(summary.remainingThisMonth)}</dd>
        </div>
        <div>
          <dt>연간 합계</dt>
          <dd>{formatKrw(summary.yearly)}</dd>
        </div>
        <div>
          <dt>활성 항목</dt>
          <dd>{summary.activeCount}개</dd>
        </div>
      </dl>
      {summary.savingMonthly > 0 && <p className="summary-note">저축 월 {formatKrw(summary.savingMonthly)}은 따로 빼서 보여요</p>}
    </section>
  );
}
