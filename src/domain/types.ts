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
};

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

/** 저장소 스키마. 구조가 바뀌면 version을 올리고 storage/migrate.ts에 마이그레이션을 추가한다. */
export interface StoredData {
  version: 2;
  costs: FixedCost[];
  paymentMethods: PaymentMethod[];
}
