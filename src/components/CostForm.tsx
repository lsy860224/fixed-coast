import { useState, type FormEvent } from 'react';
import { canonicalPaymentMethod, paymentMethodKey } from '../domain/paymentMethod';
import { CATEGORIES, CATEGORY_LABEL, CYCLE_LABEL, type Cycle, type FixedCost, type FixedCostInput } from '../domain/types';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const nf = new Intl.NumberFormat('ko-KR');

interface Props {
  initial?: FixedCost;
  /** 이미 쓰고 있는 결제수단 (많이 쓴 순) — 입력 칩으로 보여준다 */
  paymentMethods: string[];
  onSubmit: (input: FixedCostInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function CostForm({ initial, paymentMethods, onSubmit, onCancel, onDelete }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [cycle, setCycle] = useState<Cycle>(initial?.cycle ?? 'monthly');
  const [billingDay, setBillingDay] = useState(initial?.billingDay ?? 1);
  const [billingMonth, setBillingMonth] = useState(initial?.billingMonth ?? new Date().getMonth() + 1);
  const [category, setCategory] = useState(initial?.category ?? 'subscription');
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod ?? '');
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [active, setActive] = useState(initial?.active ?? true);

  const amountNum = Number(amount || 0);
  const valid = name.trim().length > 0 && amountNum > 0;

  const changeCycle = (next: Cycle) => {
    // 주간 ↔ 월/연 전환 시 결제일 범위(0–6 vs 1–31)가 달라 값을 맞춘다.
    if (next === 'weekly' && cycle !== 'weekly') setBillingDay(1);
    if (next !== 'weekly' && cycle === 'weekly') setBillingDay(1);
    setCycle(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit({
      name: name.trim(),
      amount: amountNum,
      cycle,
      billingDay,
      billingMonth: cycle === 'yearly' ? billingMonth : undefined,
      category,
      paymentMethod: canonicalPaymentMethod(paymentMethod, paymentMethods),
      memo: memo.trim() || undefined,
      active,
    });
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2 className="card-title">{initial ? '고정비 수정' : '고정비 추가'}</h2>

      <label className="field">
        <span>이름</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 넷플릭스, 월세" autoFocus={!initial} />
      </label>

      <label className="field">
        <span>금액 (원)</span>
        <input
          inputMode="numeric"
          value={amount ? nf.format(amountNum) : ''}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 12))}
          placeholder="0"
          className="num"
        />
      </label>

      <fieldset className="field">
        <legend>주기</legend>
        <div className="segmented" role="radiogroup">
          {(Object.keys(CYCLE_LABEL) as Cycle[]).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={cycle === c}
              className={cycle === c ? 'on' : ''}
              onClick={() => changeCycle(c)}
            >
              {CYCLE_LABEL[c]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field-row">
        {cycle === 'yearly' && (
          <label className="field">
            <span>결제 월</span>
            <select value={billingMonth} onChange={(e) => setBillingMonth(Number(e.target.value))}>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}월
                </option>
              ))}
            </select>
          </label>
        )}
        {cycle === 'weekly' ? (
          <label className="field">
            <span>결제 요일</span>
            <select value={billingDay} onChange={(e) => setBillingDay(Number(e.target.value))}>
              {WEEKDAYS.map((w, i) => (
                <option key={w} value={i}>
                  {w}요일
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="field">
            <span>결제일</span>
            <select value={billingDay} onChange={(e) => setBillingDay(Number(e.target.value))}>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 31 ? '31일 (말일)' : `${d}일`}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <fieldset className="field">
        <legend>카테고리</legend>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip${category === c ? ' on' : ''}`}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              <span className={`dot cat-${c}`} aria-hidden />
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="payment-method">결제수단 (선택)</label>
        <input
          id="payment-method"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value)}
          placeholder="예: 신한카드, 국민 자동이체"
        />
        {paymentMethods.length > 0 && (
          <div className="chips" aria-label="자주 쓰는 결제수단">
            {paymentMethods.map((pm) => {
              const on = paymentMethodKey(pm) === paymentMethodKey(paymentMethod);
              return (
                <button
                  key={pm}
                  type="button"
                  className={`chip small${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setPaymentMethod(on ? '' : pm)}
                >
                  {pm}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <label className="field">
        <span>메모 (선택)</span>
        <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} />
      </label>

      <label className="toggle">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        <span>합계에 포함 (해지·일시정지 시 끄기)</span>
      </label>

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
