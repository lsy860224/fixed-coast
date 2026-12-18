import { useMemo, useState } from 'react';
import { budgetStatus } from '../domain/budget';
import { formatKrw, formatMonthDay, monthlyEquivalent, type IsoDate } from '../domain/calc';
import {
  HOLIDAY_RULES,
  HOLIDAY_RULE_LABEL,
  SAVING_CATEGORY,
  type BudgetSettings,
  type ExtraIncome,
  type FixedCost,
  type FixedCostInput,
  type HolidayRule,
  type Income,
  type IncomeInput,
  type SpendEntry,
} from '../domain/types';

const nf = new Intl.NumberFormat('ko-KR');
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const BUFFERS = [0, 5, 10, 15, 20];
const digits = (v: string) => v.replace(/[^\d]/g, '').slice(0, 11);

interface IncomeDraft {
  key: string;
  id?: string;
  name: string;
  amount: string;
  day: number;
  holidayRule: HolidayRule;
  primary: boolean;
}

interface SavingDraft {
  key: string;
  name: string;
  amount: string;
  day: number;
}

export interface BudgetSetupResult {
  incomes: (IncomeInput & { id?: string })[];
  budget: BudgetSettings;
  savingIds: ReadonlySet<string>;
  newSavings: FixedCostInput[];
}

interface Props {
  costs: FixedCost[];
  incomes: Income[];
  extraIncomes: ExtraIncome[];
  spends: SpendEntry[];
  budget?: BudgetSettings;
  today: IsoDate;
  onSubmit: (r: BudgetSetupResult) => void;
  onCancel: () => void;
  /** 설정이 있을 때만: 남는 돈 끄기 */
  onDisable?: () => void;
}

let keySeq = 0;
const newKey = () => `k${++keySeq}`;

/** 처음 설정 (3단계): 수입 → 저축 → 확인. 설정이 있으면 같은 화면으로 고친다. */
export function BudgetSetup({ costs, incomes, extraIncomes, spends, budget, today, onSubmit, onCancel, onDisable }: Props) {
  const [step, setStep] = useState(0);
  const [incomeDrafts, setIncomeDrafts] = useState<IncomeDraft[]>(() =>
    incomes.length > 0
      ? incomes.map((i) => ({ key: newKey(), id: i.id, name: i.name, amount: String(i.amount), day: i.day, holidayRule: i.holidayRule, primary: i.primary }))
      : [{ key: newKey(), name: '급여', amount: '', day: 25, holidayRule: 'before', primary: true }],
  );
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set(costs.filter((c) => c.category === SAVING_CATEGORY).map((c) => c.id)));
  const [newSavings, setNewSavings] = useState<SavingDraft[]>([]);
  const [bufferPercent, setBufferPercent] = useState(budget?.bufferPercent ?? 5);
  const [weekStartsOn, setWeekStartsOn] = useState<0 | 1>(budget?.weekStartsOn ?? 1);
  const [period, setPeriod] = useState<BudgetSettings['period']>(budget?.period ?? 'income');

  const updateIncome = (key: string, patch: Partial<IncomeDraft>) =>
    setIncomeDrafts((list) =>
      list.map((d) => (d.key === key ? { ...d, ...patch } : patch.primary ? { ...d, primary: false } : d)),
    );

  const validIncomes = incomeDrafts.filter((d) => Number(d.amount || 0) > 0);
  const validSavings = newSavings.filter((s) => s.name.trim() && Number(s.amount || 0) > 0);

  const result: BudgetSetupResult = useMemo(() => {
    const now = budget?.startedOn ?? today;
    const hasPrimary = validIncomes.some((d) => d.primary);
    return {
      incomes: validIncomes.map((d, i) => ({
        id: d.id,
        name: d.name.trim() || '수입',
        amount: Number(d.amount),
        day: d.day,
        holidayRule: d.holidayRule,
        primary: hasPrimary ? d.primary : i === 0,
        active: true,
      })),
      budget: { period, weekStartsOn, bufferPercent, surplus: budget?.surplus ?? 'save', startedOn: now },
      savingIds,
      newSavings: validSavings.map((s) => ({
        name: s.name.trim(),
        amount: Number(s.amount),
        cycle: 'monthly',
        billingDay: s.day,
        category: SAVING_CATEGORY,
        active: true,
      })),
    };
  }, [validIncomes, validSavings, savingIds, period, weekStartsOn, bufferPercent, budget, today]);

  // 확인 단계 미리보기: 저장했을 때와 같은 계산
  const preview = useMemo(() => {
    const t = '';
    const draftCosts: FixedCost[] = [
      ...costs.map((c) => (result.savingIds.has(c.id) ? { ...c, category: SAVING_CATEGORY } : c.category === SAVING_CATEGORY ? { ...c, category: 'etc' as const } : c)),
      ...result.newSavings.map((c, i) => ({ ...c, id: `new${i}`, createdAt: t, updatedAt: t })),
    ];
    const draftIncomes: Income[] = result.incomes.map((d, i) => ({ ...d, id: d.id ?? `new${i}`, createdAt: t, updatedAt: t }));
    return budgetStatus({ costs: draftCosts, incomes: draftIncomes, extraIncomes, spends, settings: result.budget }, today);
  }, [costs, result, extraIncomes, spends, today]);

  const week = preview.weeks[preview.currentWeek];
  const activeCosts = costs.filter((c) => c.active);

  return (
    <div className="card form budget-setup">
      <div className="card-head">
        <h2 className="card-title">남는 돈 설정</h2>
        <span className="muted">{step + 1} / 3</span>
      </div>
      <ol className="steps" aria-label="단계">
        {['수입', '저축', '확인'].map((label, i) => (
          <li key={label} className={i === step ? 'on' : i < step ? 'done' : ''}>
            {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <p className="muted hint">매달 들어오는 수입을 넣어 주세요. 맞벌이·부수입은 하나 더 추가해요.</p>
          {incomeDrafts.map((d) => (
            <fieldset key={d.key} className="sub-card">
              <div className="field-row">
                <label className="field">
                  <span>이름</span>
                  <input value={d.name} onChange={(e) => updateIncome(d.key, { name: e.target.value })} placeholder="급여" />
                </label>
                <label className="field">
                  <span>금액 (원)</span>
                  <input
                    inputMode="numeric"
                    className="num"
                    value={d.amount ? nf.format(Number(d.amount)) : ''}
                    onChange={(e) => updateIncome(d.key, { amount: digits(e.target.value) })}
                    placeholder="0"
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span>들어오는 날</span>
                  <select value={d.day} onChange={(e) => updateIncome(d.key, { day: Number(e.target.value) })}>
                    {DAYS.map((n) => (
                      <option key={n} value={n}>
                        {n === 31 ? '말일' : `${n}일`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>주말·공휴일이면</span>
                  <select value={d.holidayRule} onChange={(e) => updateIncome(d.key, { holidayRule: e.target.value as HolidayRule })}>
                    {HOLIDAY_RULES.map((r) => (
                      <option key={r} value={r}>
                        {HOLIDAY_RULE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {incomeDrafts.length > 1 && (
                <div className="sub-card-actions">
                  <label className="toggle">
                    <input type="radio" name="primary-income" checked={d.primary} onChange={() => updateIncome(d.key, { primary: true })} />
                    <span>이 수입일로 한 달을 나눠요</span>
                  </label>
                  <button type="button" className="btn ghost small" onClick={() => setIncomeDrafts((l) => l.filter((x) => x.key !== d.key))}>
                    빼기
                  </button>
                </div>
              )}
            </fieldset>
          ))}
          <button
            type="button"
            className="btn ghost"
            onClick={() => setIncomeDrafts((l) => [...l, { key: newKey(), name: '', amount: '', day: 25, holidayRule: 'before', primary: false }])}
          >
            + 수입 추가
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <p className="muted hint">적금·투자 자동이체를 저축으로 표시하면 고정비 합계에서 빠지고, 남는 돈에서 먼저 떼어 둬요.</p>
          {activeCosts.length > 0 && (
            <fieldset className="field">
              <legend>고정비 중 저축인 항목</legend>
              <ul className="check-list">
                {activeCosts.map((c) => (
                  <li key={c.id}>
                    <label className="toggle">
                      <input
                        type="checkbox"
                        checked={savingIds.has(c.id)}
                        onChange={(e) =>
                          setSavingIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          })
                        }
                      />
                      <span>
                        {c.name} <span className="muted num">월 {formatKrw(monthlyEquivalent(c))}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {newSavings.map((s) => (
            <fieldset key={s.key} className="sub-card">
              <div className="field-row">
                <label className="field">
                  <span>저축 이름</span>
                  <input value={s.name} onChange={(e) => setNewSavings((l) => l.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))} placeholder="예: 적금" />
                </label>
                <label className="field">
                  <span>매월 (원)</span>
                  <input
                    inputMode="numeric"
                    className="num"
                    value={s.amount ? nf.format(Number(s.amount)) : ''}
                    onChange={(e) => setNewSavings((l) => l.map((x) => (x.key === s.key ? { ...x, amount: digits(e.target.value) } : x)))}
                    placeholder="0"
                  />
                </label>
              </div>
              <div className="sub-card-actions">
                <label className="field inline">
                  <span>이체일</span>
                  <select value={s.day} onChange={(e) => setNewSavings((l) => l.map((x) => (x.key === s.key ? { ...x, day: Number(e.target.value) } : x)))}>
                    {DAYS.map((n) => (
                      <option key={n} value={n}>
                        {n === 31 ? '말일' : `${n}일`}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn ghost small" onClick={() => setNewSavings((l) => l.filter((x) => x.key !== s.key))}>
                  빼기
                </button>
              </div>
            </fieldset>
          ))}
          <button type="button" className="btn ghost" onClick={() => setNewSavings((l) => [...l, { key: newKey(), name: '', amount: '', day: 26 }])}>
            + 저축 추가
          </button>
          <p className="muted hint">저축이 없으면 그냥 다음으로 넘어가도 돼요.</p>
        </>
      )}

      {step === 2 && (
        <>
          <fieldset className="field">
            <legend>완충 예산 (경조사·병원비 같은 예비비)</legend>
            <div className="segmented" role="radiogroup">
              {BUFFERS.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={bufferPercent === p} className={bufferPercent === p ? 'on' : ''} onClick={() => setBufferPercent(p)}>
                  {p}%
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>한 주의 시작</legend>
            <div className="segmented" role="radiogroup">
              {([1, 0] as const).map((w) => (
                <button key={w} type="button" role="radio" aria-checked={weekStartsOn === w} className={weekStartsOn === w ? 'on' : ''} onClick={() => setWeekStartsOn(w)}>
                  {w === 1 ? '월요일' : '일요일'}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>한 달의 기준</legend>
            <div className="segmented" role="radiogroup">
              {(['income', 'calendar'] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
                  {p === 'income' ? '수입일부터' : '매월 1일부터'}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="preview budget-preview">
            {preview.shortfall ? (
              <p className="warn">고정비와 저축이 수입보다 {formatKrw(preview.shortfall)} 많아요.</p>
            ) : (
              <>
                <p className="preview-title">
                  이번 주 쓸 수 있는 돈 <b className="num">{formatKrw(week?.limit ?? 0)}</b>
                </p>
                <ul className="muted">
                  <li>
                    {formatMonthDay(preview.start)} ~ {formatMonthDay(preview.end)} ({preview.days}일) 생활비 {formatKrw(preview.living)}
                  </li>
                  <li>
                    수입 {formatKrw(preview.income)} − 고정비 {formatKrw(preview.fixed)} − 저축 {formatKrw(preview.saving)} − 완충 {formatKrw(Math.round((preview.income - preview.fixed - preview.saving) * bufferPercent / 100))}
                  </li>
                  {preview.effectiveStart > preview.start && <li>이번 주기는 {formatMonthDay(preview.effectiveStart)}부터 남은 날만큼 나눠요</li>}
                </ul>
              </>
            )}
          </div>
          {budget && <p className="muted hint">설정을 바꾸면 이번 주기 전체가 다시 계산돼요.</p>}
        </>
      )}

      <div className="form-actions">
        {step === 2 && onDisable && (
          <button type="button" className="btn danger" onClick={onDisable}>
            끄기
          </button>
        )}
        <span className="spacer" />
        {step === 0 ? (
          <button type="button" className="btn ghost" onClick={onCancel}>
            취소
          </button>
        ) : (
          <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>
            이전
          </button>
        )}
        {step < 2 ? (
          <button type="button" className="btn primary" disabled={step === 0 && validIncomes.length === 0} onClick={() => setStep(step + 1)}>
            다음
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => onSubmit(result)}>
            저장
          </button>
        )}
      </div>
    </div>
  );
}
