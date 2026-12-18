import { useState, type FormEvent } from 'react';
import { formatMonthDay, type IsoDate } from '../domain/calc';
import type { PaymentMethod, SpendEntry, SpendInput } from '../domain/types';

const nf = new Intl.NumberFormat('ko-KR');

interface Props {
  initial?: SpendEntry;
  /** 결제수단 목록 (많이 쓴 순) */
  methods: PaymentMethod[];
  /** 새 지출의 기본 결제수단 (마지막으로 쓴 것) */
  lastMethodId?: string;
  today: IsoDate;
  onSubmit: (input: SpendInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

/** 지출 입력: 금액만 넣고 저장. 날짜·결제수단·메모·완충·환불은 접힌 줄에 */
export function SpendForm({ initial, methods, lastMethodId, today, onSubmit, onCancel, onDelete }: Props) {
  const [amount, setAmount] = useState(initial ? String(Math.abs(initial.amount)) : '');
  const [refund, setRefund] = useState((initial?.amount ?? 0) < 0);
  const [date, setDate] = useState(initial?.date ?? today);
  const [methodId, setMethodId] = useState(initial ? initial.paymentMethodId : lastMethodId);
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [fromBuffer, setFromBuffer] = useState(initial?.fromBuffer ?? false);
  const [more, setMore] = useState(!!initial && (initial.date !== today || !!initial.memo || !!initial.fromBuffer || initial.amount < 0));

  const amountNum = Number(amount || 0);
  const valid = amountNum > 0 && !!date;
  const method = methods.find((m) => m.id === methodId);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({
      date,
      amount: refund ? -amountNum : amountNum,
      paymentMethodId: method?.id,
      fromBuffer: fromBuffer || undefined,
      memo: memo.trim() || undefined,
    });
  };

  return (
    <form className="card form spend-form" onSubmit={submit}>
      <h2 className="card-title">{initial ? '지출 수정' : '지출 기록'}</h2>

      <label className="field">
        <span>{refund ? '환불 금액 (원)' : '쓴 돈 (원)'}</span>
        <input
          inputMode="numeric"
          enterKeyHint="done"
          value={amount ? nf.format(amountNum) : ''}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
          placeholder="0"
          className="num spend-amount"
          autoFocus={!initial}
        />
      </label>

      <button type="button" className="more-toggle" aria-expanded={more} onClick={() => setMore(!more)}>
        {formatMonthDay(date, true)}
        {method ? ` · ${method.name}` : ''}
        {fromBuffer ? ' · 완충에서' : ''}
        {refund ? ' · 환불' : ''}
        <span className="muted"> {more ? '접기 ▲' : '날짜·결제수단 ▼'}</span>
      </button>

      {more && (
        <>
          <label className="field">
            <span>쓴 날</span>
            <input type="date" value={date} max="2099-12-31" onChange={(e) => setDate(e.target.value)} />
          </label>

          {methods.length > 0 && (
            <fieldset className="field">
              <legend>결제수단 (선택)</legend>
              <div className="chips">
                <button type="button" className={`chip small${!method ? ' on' : ''}`} aria-pressed={!method} onClick={() => setMethodId(undefined)}>
                  없음
                </button>
                {methods.map((m) => (
                  <button key={m.id} type="button" className={`chip small${method?.id === m.id ? ' on' : ''}`} aria-pressed={method?.id === m.id} onClick={() => setMethodId(m.id)}>
                    {m.name}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <label className="field">
            <span>메모 (선택)</span>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 장보기" />
          </label>

          <label className="toggle">
            <input type="checkbox" checked={fromBuffer} onChange={(e) => setFromBuffer(e.target.checked)} />
            <span>완충에서 쓰기 (경조사·병원비처럼 큰 일회성 지출)</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
            <span>환불 (쓴 돈에서 빼기)</span>
          </label>
        </>
      )}

      <p className="muted hint">고정비로 등록한 결제는 여기에 다시 넣지 않아요.</p>

      <div className="form-actions">
        {onDelete && (
          <button type="button" className="btn danger" onClick={onDelete}>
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
