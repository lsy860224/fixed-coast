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

export interface FixedCost {
  id: string;
  name: string;
  /** 1회 결제 금액 (원, 정수) */
  amount: number;
  cycle: Cycle;
  /**
   * monthly/yearly: 결제일 1–31 (해당 월에 없는 날짜면 말일로 처리)
   * weekly: 요일 0(일)–6(토)
   */
  billingDay: number;
  /** yearly 전용: 결제 월 1–12 */
  billingMonth?: number;
  category: Category;
  /** 결제 수단 (예: "신한카드", "국민 자동이체") */
  paymentMethod?: string;
  memo?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FixedCostInput = Omit<FixedCost, 'id' | 'createdAt' | 'updatedAt'>;

/** 저장소 스키마. 구조가 바뀌면 version을 올리고 storage/migrate.ts에 마이그레이션을 추가한다. */
export interface StoredData {
  version: 1;
  costs: FixedCost[];
}
