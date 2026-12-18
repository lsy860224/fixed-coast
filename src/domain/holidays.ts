import { addDays, weekdayOf, type IsoDate } from './calc';

/**
 * 한국 공휴일과 은행 영업일.
 * 카드 대금·자동이체는 출금일이 주말·공휴일이면 다음 영업일에 빠진다.
 *
 * 양력 공휴일과 대체공휴일은 규칙으로 계산하고, 음력 공휴일·선거일·임시공휴일만 표로 둔다.
 * ▶ 매년 우주항공청 '월력요항'(6월경 다음 해 발표)과 임시공휴일 발표를 보고 아래 표를 갱신한다.
 */

/** 음력 공휴일 표가 있는 마지막 해. 이후 해는 양력 공휴일·주말만 반영된다. */
export const HOLIDAY_DATA_UNTIL = 2028;

/** [설날, 부처님오신날, 추석] (월-일, 한국 음력 기준 — 중국 춘절과 다른 해가 있다. 예: 2027) */
const LUNAR: Record<number, readonly [string, string, string]> = {
  2025: ['01-29', '05-05', '10-06'],
  2026: ['02-17', '05-24', '09-25'],
  2027: ['02-07', '05-13', '09-15'],
  2028: ['01-27', '05-02', '10-03'],
};

/** 선거일·임시공휴일 (대체공휴일 없음) */
const EXTRA: Readonly<Record<IsoDate, string>> = {
  '2025-01-27': '임시공휴일',
  '2025-06-03': '대통령선거',
  '2026-06-03': '지방선거',
  '2028-04-12': '국회의원선거',
};

/** 토·일요일 또는 다른 공휴일과 겹치면 대체공휴일이 생기는 날 (설·추석은 따로: 일요일·다른 공휴일만) */
const SUBSTITUTABLE = new Set(['삼일절', '노동절', '어린이날', '부처님오신날', '제헌절', '광복절', '개천절', '한글날', '성탄절']);

const isWeekend = (d: IsoDate) => {
  const w = weekdayOf(d);
  return w === 0 || w === 6;
};

function buildYear(y: number): Map<IsoDate, string> {
  const names = new Map<IsoDate, string[]>();
  const add = (d: IsoDate, name: string) => names.set(d, [...(names.get(d) ?? []), name]);
  const md = (s: string): IsoDate => `${y}-${s}`;

  add(md('01-01'), '신정');
  add(md('03-01'), '삼일절');
  // 2026년부터 노동절(공휴일·대체공휴일 적용). 그 전 근로자의 날도 은행은 쉬었다.
  add(md('05-01'), y >= 2026 ? '노동절' : '근로자의 날');
  add(md('05-05'), '어린이날');
  add(md('06-06'), '현충일');
  if (y >= 2026) add(md('07-17'), '제헌절'); // 2026년 공휴일 복원
  add(md('08-15'), '광복절');
  add(md('10-03'), '개천절');
  add(md('10-09'), '한글날');
  add(md('12-25'), '성탄절');

  const lunarGroups: IsoDate[][] = [];
  const lunar = LUNAR[y];
  if (lunar) {
    const [seol, buddha, chuseok] = lunar;
    for (const [day, name] of [
      [seol, '설날'],
      [chuseok, '추석'],
    ] as const) {
      const c = md(day);
      const group = [addDays(c, -1), c, addDays(c, 1)];
      group.forEach((d, i) => add(d, i === 1 ? name : `${name} 연휴`));
      lunarGroups.push(group);
    }
    add(md(buddha), '부처님오신날');
  }
  for (const [d, name] of Object.entries(EXTRA)) if (d.startsWith(`${y}-`)) add(d, name);

  // 대체공휴일: 겹친 날 하나당 하루, 그 날(설·추석은 연휴 끝) 다음의 첫 평일 비공휴일
  const anchors = new Set<IsoDate>();
  for (const [d, list] of names) {
    const overlap = list.length > 1;
    const group = lunarGroups.find((g) => g.includes(d));
    if (group && (weekdayOf(d) === 0 || overlap)) anchors.add(group[2]!);
    else if (list.some((n) => SUBSTITUTABLE.has(n)) && (isWeekend(d) || overlap)) anchors.add(d);
  }
  for (const anchor of [...anchors].sort()) {
    let d = addDays(anchor, 1);
    while (isWeekend(d) || names.has(d)) d = addDays(d, 1);
    add(d, '대체공휴일');
  }

  return new Map([...names].map(([d, list]) => [d, list.join('·')]));
}

const cache = new Map<number, Map<IsoDate, string>>();

function holidaysOf(y: number): Map<IsoDate, string> {
  let map = cache.get(y);
  if (!map) {
    map = buildYear(y);
    cache.set(y, map);
  }
  return map;
}

/** 공휴일이면 이름 ('성탄절', '추석 연휴', '대체공휴일' …), 아니면 undefined */
export function holidayName(d: IsoDate): string | undefined {
  return holidaysOf(Number(d.slice(0, 4))).get(d);
}

/** 그 해의 공휴일 목록 (날짜순) */
export function holidaysInYear(y: number): { date: IsoDate; name: string }[] {
  return [...holidaysOf(y)].map(([date, name]) => ({ date, name })).sort((a, b) => a.date.localeCompare(b.date));
}

export function isBusinessDay(d: IsoDate): boolean {
  return !isWeekend(d) && !holidayName(d);
}

/** d가 영업일이면 d, 아니면 다음 영업일 */
export function nextBusinessDay(d: IsoDate): IsoDate {
  let cur = d;
  // 설·추석 + 주말 + 대체공휴일이 이어져도 열흘을 넘지 않는다
  for (let i = 0; i < 15 && !isBusinessDay(cur); i++) cur = addDays(cur, 1);
  return cur;
}

/** 출금이 미뤄진 이유: '토요일', '성탄절' 등 */
export function nonBusinessReason(d: IsoDate): string | undefined {
  const name = holidayName(d);
  if (name) return name;
  const w = weekdayOf(d);
  return w === 0 ? '일요일' : w === 6 ? '토요일' : undefined;
}

/** d가 영업일이면 d, 아니면 전 영업일 (급여가 휴일이면 앞당겨 지급되는 경우) */
export function prevBusinessDay(d: IsoDate): IsoDate {
  let cur = d;
  for (let i = 0; i < 15 && !isBusinessDay(cur); i++) cur = addDays(cur, -1);
  return cur;
}
