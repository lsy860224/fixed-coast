import { describe, expect, it } from 'vitest';
import { holidayName, holidaysInYear, isBusinessDay, nextBusinessDay, nonBusinessReason } from './holidays';

const substitutes = (y: number) => holidaysInYear(y).filter((h) => h.name === '대체공휴일').map((h) => h.date);

describe('holidaysInYear', () => {
  it('matches the 2026 official list', () => {
    expect(holidaysInYear(2026)).toEqual([
      { date: '2026-01-01', name: '신정' },
      { date: '2026-02-16', name: '설날 연휴' },
      { date: '2026-02-17', name: '설날' },
      { date: '2026-02-18', name: '설날 연휴' },
      { date: '2026-03-01', name: '삼일절' },
      { date: '2026-03-02', name: '대체공휴일' },
      { date: '2026-05-01', name: '노동절' },
      { date: '2026-05-05', name: '어린이날' },
      { date: '2026-05-24', name: '부처님오신날' },
      { date: '2026-05-25', name: '대체공휴일' },
      { date: '2026-06-03', name: '지방선거' },
      { date: '2026-06-06', name: '현충일' },
      { date: '2026-07-17', name: '제헌절' },
      { date: '2026-08-15', name: '광복절' },
      { date: '2026-08-17', name: '대체공휴일' },
      { date: '2026-09-24', name: '추석 연휴' },
      { date: '2026-09-25', name: '추석' },
      { date: '2026-09-26', name: '추석 연휴' },
      { date: '2026-10-03', name: '개천절' },
      { date: '2026-10-05', name: '대체공휴일' },
      { date: '2026-10-09', name: '한글날' },
      { date: '2026-12-25', name: '성탄절' },
    ]);
  });

  it('computes substitute holidays', () => {
    // 2025: 삼일절(토), 어린이날·부처님오신날 겹침, 추석 연휴 일요일
    expect(substitutes(2025)).toEqual(['2025-03-03', '2025-05-06', '2025-10-08']);
    // 2027: 설(일), 노동절(토), 제헌절(토), 광복절(일), 개천절(일), 한글날(토), 성탄절(토)
    expect(substitutes(2027)).toEqual([
      '2027-02-09',
      '2027-05-03',
      '2027-07-19',
      '2027-08-16',
      '2027-10-04',
      '2027-10-11',
      '2027-12-27',
    ]);
    // 2028: 추석과 개천절이 10/3에 겹쳐 연휴 다음 날 하루
    expect(substitutes(2028)).toEqual(['2028-10-05']);
  });

  it('labels overlapping holidays together', () => {
    expect(holidayName('2025-05-05')).toBe('어린이날·부처님오신날');
    expect(holidayName('2028-10-03')).toBe('개천절·추석');
  });
});

describe('nextBusinessDay', () => {
  it('returns the same day on business days', () => {
    expect(nextBusinessDay('2026-12-14')).toBe('2026-12-14');
    expect(isBusinessDay('2026-12-31')).toBe(true);
  });

  it('skips weekends and holidays', () => {
    expect(nextBusinessDay('2026-12-25')).toBe('2026-12-28'); // 성탄절(금) → 월
    expect(nextBusinessDay('2026-03-01')).toBe('2026-03-03'); // 삼일절(일) → 대체공휴일 → 화
    expect(nextBusinessDay('2026-09-24')).toBe('2026-09-28'); // 추석 연휴 + 주말
    expect(nextBusinessDay('2027-02-06')).toBe('2027-02-10'); // 설 연휴 + 대체공휴일
    expect(nextBusinessDay('2026-06-03')).toBe('2026-06-04'); // 지방선거
  });

  it('still knows fixed holidays after the lunar table ends', () => {
    expect(nextBusinessDay('2030-01-01')).toBe('2030-01-02');
    expect(nextBusinessDay('2030-08-15')).toBe('2030-08-16');
  });
});

describe('nonBusinessReason', () => {
  it('names the holiday or weekend', () => {
    expect(nonBusinessReason('2026-12-25')).toBe('성탄절');
    expect(nonBusinessReason('2026-12-26')).toBe('토요일');
    expect(nonBusinessReason('2026-12-27')).toBe('일요일');
    expect(nonBusinessReason('2026-12-28')).toBeUndefined();
  });
});
