import { useMemo, useState, type FormEvent } from 'react';
import { addMonths, formatMonthDay, parseIso, type IsoDate } from '../domain/calc';
import { nextBusinessDay, nonBusinessReason } from '../domain/holidays';
import { usageCount } from '../domain/paymentMethod';
import {
  DEFAULT_SETTLEMENT,
  MONTH_OFFSET_LABEL,
  cycleOfPaymentMonth,
  describeSettlement,
  suggestPeriodStart,
  validateSettlement,
} from '../domain/settlement';
import {
  PAYMENT_METHOD_TYPES,
  PAYMENT_METHOD_TYPE_LABEL,
  type CardSettlement,
  type FixedCost,
  type PaymentMethod,
  type PaymentMethodInput,
  type PaymentMethodType,
  type RelativeDay,
} from '../domain/types';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const OFFSETS = [-2, -1, 0];
const dayLabel = (d: number) => (d >= 31 ? '말일' : `${d}일`);

/** 결제수단 한 줄 설명 */
export function methodSummary(m: PaymentMethod): string {
  switch (m.type) {
    case 'credit':
      return m.settlement ? describeSettlement(m.settlement) : '정산 일정 미설정 · 승인일 기준으로 계산 중';
    case 'account':
      return '이체일 출금 · 주말·공휴일이면 다음 영업일';
    case 'debit':
      return '승인일에 바로 출금';
    case 'other':
      return '결제일에 바로 나간 것으로 계산';
  }
}

interface ListProps {
  methods: PaymentMethod[];
  costs: FixedCost[];
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: () => void;
}

export function PaymentMethodList({ methods, costs, onSelect, onAdd, onClose }: ListProps) {
  const counts = useMemo(() => usageCount(costs), [costs]);
  return (
    <section className="card form" aria-label="결제수단 관리">
      <div className="card-head">
        <h2 className="card-title">결제수단 관리</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          닫기
        </button>
      </div>
      <p className="muted hint">
        신용카드는 <b>카드 결제일</b>과 <b>이용기간</b>을 넣으면 실제 통장 출금일로 계산해요. 카드 대금·계좌이체는 주말·공휴일이면 다음 영업일로 잡아요.
      </p>

      {methods.length === 0 ? (
        <p className="muted center">아직 결제수단이 없어요.</p>
      ) : (
        <ul className="method-list">
          {methods.map((m) => {
            const missing = m.type === 'credit' && !m.settlement;
            return (
              <li key={m.id}>
                <button type="button" className="method-row" onClick={() => onSelect(m.id)}>
                  <span className="method-main">
                    <span className="method-name">
                      {m.name} <span className={`badge type-${m.type}`}>{PAYMENT_METHOD_TYPE_LABEL[m.type]}</span>
                    </span>
                    <span className={`cost-meta${missing ? ' warn' : ''}`}>{methodSummary(m)}</span>
                  </span>
                  <span className="cost-meta">{counts.get(m.id) ?? 0}개 항목</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn primary" onClick={onAdd}>
          + 결제수단 추가
        </button>
      </div>
    </section>
  );
}

interface FormProps {
  initial?: PaymentMethod;
  usage: number;
  today: IsoDate;
  onSubmit: (input: PaymentMethodInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function PaymentMethodForm({ initial, usage, today, onSubmit, onCancel, onDelete }: FormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<PaymentMethodType>(initial?.type ?? 'credit');
  const [settlement, setSettlement] = useState<CardSettlement>(initial?.settlement ?? DEFAULT_SETTLEMENT);
  const [memo, setMemo] = useState(initial?.memo ?? '');

  const issues = useMemo(() => (type === 'credit' ? validateSettlement(settlement) : []), [type, settlement]);
  const preview = useMemo(() => {
    const { y, m } = parseIso(today);
    return [0, 1, 2, 3]
      .map((i) => {
        const t = addMonths(y, m, i);
        return cycleOfPaymentMonth(settlement, t.y, t.m);
      })
      .filter((c) => c.payDate >= today)
      .slice(0, 3);
  }, [settlement, today]);

  const setEnd = (end: RelativeDay) =>
    setSettlement((s) => {
      // 시작일이 "이전 끝 다음 날"에 맞춰져 있었다면 끝을 바꿀 때 같이 옮긴다.
      const synced = sameDay(s.periodStart, suggestPeriodStart(s.periodEnd));
      return { ...s, periodEnd: end, periodStart: synced ? suggestPeriodStart(end) : s.periodStart };
    });

  const valid = name.trim().length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({
      name: name.trim().replace(/\s+/g, ' '),
      type,
      settlement: type === 'credit' ? settlement : undefined,
      memo: memo.trim() || undefined,
    });
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2 className="card-title">{initial ? '결제수단 수정' : '결제수단 추가'}</h2>

      <label className="field">
        <span>이름</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 신한 Deep Dream, 국민 자동이체" autoFocus={!initial} />
      </label>

      <fieldset className="field">
        <legend>유형</legend>
        <div className="segmented" role="radiogroup">
          {PAYMENT_METHOD_TYPES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={type === t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
              {PAYMENT_METHOD_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </fieldset>

      {type === 'credit' ? (
        <>
          <label className="field">
            <span>카드 결제일 (통장 출금일)</span>
            <select value={settlement.paymentDay} onChange={(e) => setSettlement({ ...settlement, paymentDay: Number(e.target.value) })}>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  매월 {dayLabel(d)}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="field">
            <legend>이용기간 (이 결제일에 청구되는 승인 기간)</legend>
            <RelativeDayInput label="시작" value={settlement.periodStart} onChange={(v) => setSettlement({ ...settlement, periodStart: v })} />
            <RelativeDayInput label="끝" value={settlement.periodEnd} onChange={setEnd} />
            <p className="muted hint">카드사 앱의 &lsquo;결제일별 이용기간&rsquo; 안내대로 입력하세요. 끝을 바꾸면 시작이 자동으로 맞춰져요.</p>
          </fieldset>

          {issues.length > 0 && (
            <ul className="issues" role="alert">
              {issues.map((i) => (
                <li key={i}>⚠ {i}</li>
              ))}
            </ul>
          )}

          <div className="preview">
            <p className="preview-title">정산 일정 미리보기</p>
            <ul>
              {preview.map((c) => {
                const actual = nextBusinessDay(c.payDate);
                return (
                  <li key={c.payDate}>
                    <b>{formatMonthDay(actual, true)} 출금</b>
                    <span className="muted">
                      {' '}
                      ← {formatMonthDay(c.start)} ~ {formatMonthDay(c.end)} 승인분
                    </span>
                    {actual !== c.payDate && (
                      <span className="shift-note">
                        {formatMonthDay(c.payDate, true)} {nonBusinessReason(c.payDate)} → 다음 영업일
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : (
        <p className="muted hint">
          {type === 'account'
            ? '항목의 이체일에 출금돼요. 이체일이 주말·공휴일이면 다음 영업일로 계산해요.'
            : type === 'debit'
              ? '항목의 승인일에 통장에서 바로 출금돼요 (주말·공휴일도 그날).'
              : '항목의 결제일에 바로 나간 것으로 계산해요.'}
        </p>
      )}

      <label className="field">
        <span>메모 (선택)</span>
        <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 출금 계좌 국민 1234" />
      </label>

      <div className="form-actions">
        {onDelete && (
          <button type="button" className="btn danger" onClick={onDelete} title={usage > 0 ? `${usage}개 항목이 미지정으로 바뀝니다` : undefined}>
            삭제
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn primary" disabled={!valid}>
          저장
        </button>
      </div>
    </form>
  );
}

function RelativeDayInput({ label, value, onChange }: { label: string; value: RelativeDay; onChange: (v: RelativeDay) => void }) {
  return (
    <div className="field-row relative-day">
      <span className="relative-label">{label}</span>
      <select aria-label={`${label} 월`} value={value.monthOffset} onChange={(e) => onChange({ ...value, monthOffset: Number(e.target.value) })}>
        {OFFSETS.map((o) => (
          <option key={o} value={o}>
            {MONTH_OFFSET_LABEL[o]}
          </option>
        ))}
      </select>
      <select aria-label={`${label} 일`} value={value.day} onChange={(e) => onChange({ ...value, day: Number(e.target.value) })}>
        {DAYS.map((d) => (
          <option key={d} value={d}>
            {dayLabel(d)}
          </option>
        ))}
      </select>
    </div>
  );
}

function sameDay(a: RelativeDay, b: RelativeDay): boolean {
  return a.monthOffset === b.monthOffset && a.day === b.day;
}
