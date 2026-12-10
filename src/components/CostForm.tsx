import { useMemo, useState, type FormEvent } from 'react';
import { formatMonthDay, nextPaymentDate, type IsoDate } from '../domain/calc';
import { findMethodByName, guessMethodType, normalizePaymentMethod } from '../domain/paymentMethod';
import { nonBusinessReason } from '../domain/holidays';
import { cycleForCharge, hasSettlement, withdrawalDate } from '../domain/settlement';
import {
  CATEGORIES,
  CATEGORY_LABEL,
  CYCLE_LABEL,
  PAYMENT_METHOD_TYPE_LABEL,
  type Cycle,
  type FixedCost,
  type FixedCostInput,
  type PaymentMethod,
  type PaymentMethodType,
} from '../domain/types';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const nf = new Intl.NumberFormat('ko-KR');

interface Props {
  initial?: FixedCost;
  /** 결제수단 목록 (많이 쓴 순) */
  methods: PaymentMethod[];
  today: IsoDate;
  /** newMethodName: 목록에 없는 이름을 입력하면 저장 시 새 결제수단으로 만든다 */
  onSubmit: (input: FixedCostInput, newMethodName?: string) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

const DAY_LABEL: Record<PaymentMethodType | 'none', string> = {
  credit: '카드 승인일 (이용 내역이 생기는 날)',
  debit: '카드 승인일',
  account: '이체일',
  other: '결제일',
  none: '결제일',
};

const WEEKLY_LABEL: Record<PaymentMethodType | 'none', string> = {
  credit: '승인',
  debit: '승인',
  account: '이체',
  other: '결제',
  none: '결제',
};

export function CostForm({ initial, methods, today, onSubmit, onCancel, onDelete }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [cycle, setCycle] = useState<Cycle>(initial?.cycle ?? 'monthly');
  const [billingDay, setBillingDay] = useState(initial?.billingDay ?? 1);
  const [billingMonth, setBillingMonth] = useState(initial?.billingMonth ?? new Date().getMonth() + 1);
  const [category, setCategory] = useState(initial?.category ?? 'subscription');
  const [methodId, setMethodId] = useState(initial?.paymentMethodId);
  const [newMethod, setNewMethod] = useState('');
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [active, setActive] = useState(initial?.active ?? true);

  // 새 이름을 입력했는데 기존 결제수단과 같으면 그걸 고른 것으로 본다
  const typedName = normalizePaymentMethod(newMethod);
  const typedExisting = typedName ? findMethodByName(methods, typedName) : undefined;
  const selected = typedName ? typedExisting : methods.find((m) => m.id === methodId);
  const pendingNew = typedName && !typedExisting ? { name: typedName, type: guessMethodType(typedName) } : undefined;
  const methodType: PaymentMethodType | 'none' = selected?.type ?? pendingNew?.type ?? 'none';

  const amountNum = Number(amount || 0);
  const valid = name.trim().length > 0 && amountNum > 0;

  // 다음 결제가 실제로 언제 통장에서 나가는지 (카드 결제일·주말·공휴일 반영)
  const withdrawalPreview = useMemo(() => {
    if (!selected) return null;
    const charge = nextPaymentDate({ cycle, billingDay, billingMonth }, today);
    const settlement = hasSettlement(selected) ? cycleForCharge(selected.settlement, charge) : undefined;
    const due = settlement?.payDate ?? charge;
    const actual = withdrawalDate(charge, selected);
    if (!settlement && actual === charge) return null;
    return { charge, settlement, due, actual };
  }, [selected, cycle, billingDay, billingMonth, today]);

  const changeCycle = (next: Cycle) => {
    // 주간 ↔ 월/연 전환 시 결제일 범위(0–6 vs 1–31)가 달라 값을 맞춘다.
    if (next === 'weekly' && cycle !== 'weekly') setBillingDay(1);
    if (next !== 'weekly' && cycle === 'weekly') setBillingDay(1);
    setCycle(next);
  };

  const pick = (id: string | undefined) => {
    setMethodId(id);
    setNewMethod('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit(
      {
        name: name.trim(),
        amount: amountNum,
        cycle,
        billingDay,
        billingMonth: cycle === 'yearly' ? billingMonth : undefined,
        category,
        paymentMethodId: selected?.id,
        memo: memo.trim() || undefined,
        active,
      },
      pendingNew?.name,
    );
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
        <legend>결제수단</legend>
        <div className="chips" aria-label="결제수단 선택">
          <button type="button" className={`chip small${!selected && !pendingNew ? ' on' : ''}`} aria-pressed={!selected && !pendingNew} onClick={() => pick(undefined)}>
            없음
          </button>
          {methods.map((m) => {
            const on = selected?.id === m.id;
            return (
              <button key={m.id} type="button" className={`chip small${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pick(m.id)}>
                {m.name}
              </button>
            );
          })}
        </div>
        <input
          value={newMethod}
          onChange={(e) => setNewMethod(e.target.value)}
          placeholder="+ 새 결제수단 이름 (예: 우리카드)"
          aria-label="새 결제수단 이름"
        />
        {pendingNew && (
          <p className="muted hint">
            저장하면 &lsquo;{pendingNew.name}&rsquo;({PAYMENT_METHOD_TYPE_LABEL[pendingNew.type]})이 추가돼요.
            {pendingNew.type === 'credit' && ' 카드 결제일·이용기간은 결제수단 관리에서 설정하세요.'}
          </p>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>주기</legend>
        <div className="segmented" role="radiogroup">
          {(Object.keys(CYCLE_LABEL) as Cycle[]).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={cycle === c} className={cycle === c ? 'on' : ''} onClick={() => changeCycle(c)}>
              {CYCLE_LABEL[c]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field-row">
        {cycle === 'yearly' && (
          <label className="field">
            <span>월</span>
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
            <span>{WEEKLY_LABEL[methodType]} 요일</span>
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
            <span>{DAY_LABEL[methodType]}</span>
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

      {withdrawalPreview && (
        <p className="preview inline">
          다음 {WEEKLY_LABEL[methodType]} <b>{formatMonthDay(withdrawalPreview.charge)}</b> →{' '}
          <b>{formatMonthDay(withdrawalPreview.actual, true)} 출금</b>
          {withdrawalPreview.settlement && (
            <span className="muted">
              {' '}
              (이용기간 {formatMonthDay(withdrawalPreview.settlement.start)}~{formatMonthDay(withdrawalPreview.settlement.end)})
            </span>
          )}
          {withdrawalPreview.due !== withdrawalPreview.actual && (
            <span className="muted">
              {' '}
              · {formatMonthDay(withdrawalPreview.due, true)} {nonBusinessReason(withdrawalPreview.due)} → 다음 영업일
            </span>
          )}
        </p>
      )}
      {selected?.type === 'credit' && !selected.settlement && (
        <p className="hint warn">⚠ &lsquo;{selected.name}&rsquo;의 정산 일정이 없어 승인일에 출금된 것으로 계산해요. 결제수단 관리에서 설정하세요.</p>
      )}

      <fieldset className="field">
        <legend>카테고리</legend>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} type="button" className={`chip${category === c ? ' on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}>
              <span className={`dot cat-${c}`} aria-hidden />
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      </fieldset>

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
