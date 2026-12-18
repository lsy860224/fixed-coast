import type { IsoDate } from './calc';

/** 결제 주기 */
export type Cycle = 'monthly' | 'yearly' | 'weekly';

export const CATEGORIES = [
  'housing',
  'utility',
  'telecom',
  'insurance',
  'subscription',
  'loan',
  'transport',
  'etc',
  'saving',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  housing: '주거·관리비',
  utility: '공과금',
  telecom: '통신',
  insurance: '보험',
  subscription: '구독',
  loan: '대출·이자',
  transport: '교통·차량',
  etc: '기타',
  saving: '저축',
};

/** 저축 분류: 고정비 합계(월 환산)에서 빼고 '남는 돈' 계산에서 따로 뺀다. 출금일정에는 그대로 나온다. */
export const SAVING_CATEGORY: Category = 'saving';

export const CYCLE_LABEL: Record<Cycle, string> = {
  monthly: '매월',
  yearly: '매년',
  weekly: '매주',
};

/**
 * 결제수단 유형
 *  - credit:  신용카드. 이용기간에 승인된 금액을 카드 결제일에 한꺼번에 출금
 *  - debit:   체크카드. 승인일에 바로 출금
 *  - account: 계좌 자동이체. 결제일에 바로 출금
 *  - other:   현금 등. 결제일에 바로 나간 것으로 계산
 */
export const PAYMENT_METHOD_TYPES = ['credit', 'debit', 'account', 'other'] as const;
export type PaymentMethodType = (typeof PAYMENT_METHOD_TYPES)[number];

export const PAYMENT_METHOD_TYPE_LABEL: Record<PaymentMethodType, string> = {
  credit: '신용카드',
  debit: '체크카드',
  account: '계좌이체',
  other: '기타',
};

/** 카드 결제일이 속한 달을 기준으로 한 상대 날짜 */
export interface RelativeDay {
  /** -2 전전월, -1 전월, 0 당월 */
  monthOffset: number;
  /** 1–31. 31은 말일(그 달에 없는 날짜는 말일로 처리) */
  day: number;
}

/** 신용카드 정산 일정: "결제일 25일 = 전월 12일 ~ 당월 11일 이용분" */
export interface CardSettlement {
  /** 카드 대금 결제(출금)일 1–31 */
  paymentDay: number;
  /** 이용기간 시작 */
  periodStart: RelativeDay;
  /** 이용기간 끝 */
  periodEnd: RelativeDay;
}

export interface PaymentMethod {
  id: string;
  name: string;
  type: PaymentMethodType;
  /** credit 전용. 없으면 승인일에 바로 출금된 것으로 계산하고 '정산 일정 미설정'으로 표시 */
  settlement?: CardSettlement;
  memo?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethodInput = Omit<PaymentMethod, 'id' | 'createdAt' | 'updatedAt'>;

export interface FixedCost {
  id: string;
  name: string;
  /** 1회 결제 금액 (원, 정수) */
  amount: number;
  cycle: Cycle;
  /**
   * 결제(카드 승인)일. 신용카드면 카드 이용 내역이 생기는 날이고, 실제 출금일은 카드 정산 일정으로 계산한다.
   * monthly/yearly: 1–31 (해당 월에 없는 날짜면 말일로 처리)
   * weekly: 요일 0(일)–6(토)
   */
  billingDay: number;
  /** yearly 전용: 결제 월 1–12 */
  billingMonth?: number;
  category: Category;
  /** PaymentMethod.id */
  paymentMethodId?: string;
  memo?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FixedCostInput = Omit<FixedCost, 'id' | 'createdAt' | 'updatedAt'>;

/** 수입일이 주말·공휴일일 때: 전 영업일에 / 다음 영업일에 / 그날 그대로 */
export const HOLIDAY_RULES = ['before', 'after', 'none'] as const;
export type HolidayRule = (typeof HOLIDAY_RULES)[number];

export const HOLIDAY_RULE_LABEL: Record<HolidayRule, string> = {
  before: '전 영업일',
  after: '다음 영업일',
  none: '그날 그대로',
};

/** 매월 들어오는 수입 (급여, 배우자 급여, 부업 등) */
export interface Income {
  id: string;
  name: string;
  /** 원, 정수 */
  amount: number;
  /** 1–31, 31 = 말일 */
  day: number;
  holidayRule: HolidayRule;
  /** 주기(급여일 ~ 다음 급여일 전날)의 기준이 되는 수입. 하나만 */
  primary: boolean;
  active: boolean;
  memo?: string;
  createdAt: string;
  updatedAt: string;
}

export type IncomeInput = Omit<Income, 'id' | 'createdAt' | 'updatedAt'>;

/** 그 주기에만 들어오는 일회성 수입 (상여, 부업 정산) */
export interface ExtraIncome {
  id: string;
  date: IsoDate;
  amount: number;
  memo?: string;
  createdAt: string;
}

/** 변동 지출. 분류 없이 금액만 */
export interface SpendEntry {
  id: string;
  /** 쓴 날 (카드 승인일) */
  date: IsoDate;
  /** 원, 정수. 음수 = 환불 */
  amount: number;
  paymentMethodId?: string;
  /** 주 한도 대신 완충 예산에서 쓰기 (경조사·병원비 같은 큰 일회성 지출) */
  fromBuffer?: boolean;
  memo?: string;
  createdAt: string;
  updatedAt: string;
}

export type SpendInput = Omit<SpendEntry, 'id' | 'createdAt' | 'updatedAt'>;

/** '남는 돈' 설정. StoredData.budget이 없으면 기능이 꺼진 상태 */
export interface BudgetSettings {
  /** income: 주 수입일 ~ 다음 수입일 전날, calendar: 달력 월 */
  period: 'income' | 'calendar';
  /** 0 일요일, 1 월요일 */
  weekStartsOn: 0 | 1;
  /** 0–20 */
  bufferPercent: number;
  /** 남은 돈: save = '아낀 돈'으로 따로 모으기, carry = 다음 주 한도에 더하기 */
  surplus: 'save' | 'carry';
  /** 이 날 이전 지출·주는 계산하지 않는다 */
  startedOn: IsoDate;
}

/** 저장소 스키마. 구조가 바뀌면 version을 올리고 storage/migrate.ts에 마이그레이션을 추가한다. */
export interface StoredData {
  version: 3;
  costs: FixedCost[];
  paymentMethods: PaymentMethod[];
  incomes: Income[];
  extraIncomes: ExtraIncome[];
  spends: SpendEntry[];
  budget?: BudgetSettings;
}
