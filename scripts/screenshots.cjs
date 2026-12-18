// Fold 8 커버/메인 화면 크기로 UI 스크린샷을 찍는다 (웹 빌드 기준).
// 사용: npm run build && npx vite preview --port 4173 &  →  node scripts/screenshots.cjs <출력폴더>
// 데이터는 v3 스키마(결제수단 + 카드 정산 일정 + 남는 돈). 날짜는 2026-12-18로 고정. 뷰포트(dp)는 추정치: 커버 1248×1972px, 메인 2448×1848px(4:3) 패널 기준.
const { chromium } = require('playwright');
const out = process.argv[2] || 'screenshots';
const url = process.env.URL || 'http://localhost:4173/';

const card = (id, name, settlement) => ({ id, name, type: 'credit', settlement, createdAt: '', updatedAt: '' });
const sample = {
  version: 3,
  paymentMethods: [
    // 25일 결제: 전월 12일 ~ 당월 11일 승인분
    card('A', 'A카드', { paymentDay: 25, periodStart: { monthOffset: -1, day: 12 }, periodEnd: { monthOffset: 0, day: 11 } }),
    // 14일 결제: 전월 1일 ~ 전월 말일 승인분
    card('B', 'B카드', { paymentDay: 14, periodStart: { monthOffset: -1, day: 1 }, periodEnd: { monthOffset: -1, day: 31 } }),
    card('C', 'C카드 (미설정)', undefined),
    { id: 'T', name: '자동이체', type: 'account', createdAt: '', updatedAt: '' },
  ],
  costs: [
    { id: '1', name: '월세', amount: 650000, cycle: 'monthly', billingDay: 25, category: 'housing', paymentMethodId: 'T', active: true },
    { id: '2', name: '관리비', amount: 180000, cycle: 'monthly', billingDay: 10, category: 'housing', active: true },
    { id: '3', name: '휴대폰 요금', amount: 69000, cycle: 'monthly', billingDay: 5, category: 'telecom', paymentMethodId: 'A', active: true },
    { id: '4', name: 'OTT 구독', amount: 17000, cycle: 'monthly', billingDay: 7, category: 'subscription', paymentMethodId: 'A', active: true },
    { id: '5', name: '자동차보험', amount: 1200000, cycle: 'yearly', billingMonth: 3, billingDay: 15, category: 'insurance', paymentMethodId: 'B', active: true },
    { id: '6', name: '음악 구독', amount: 11990, cycle: 'monthly', billingDay: 18, category: 'subscription', paymentMethodId: 'B', active: true },
    { id: '7', name: '클라우드 저장소', amount: 3300, cycle: 'monthly', billingDay: 3, category: 'subscription', paymentMethodId: 'C', active: true },
    { id: '8', name: '해지한 구독', amount: 14900, cycle: 'monthly', billingDay: 2, category: 'subscription', paymentMethodId: 'B', active: false },
    { id: '9', name: '적금', amount: 500000, cycle: 'monthly', billingDay: 26, category: 'saving', paymentMethodId: 'T', active: true },
  ].map((c) => ({ ...c, createdAt: '', updatedAt: '' })),
  // 남는 돈 (가짜 데이터)
  incomes: [
    { id: 'I1', name: '월급', amount: 3500000, day: 25, holidayRule: 'before', primary: true, active: true, createdAt: '', updatedAt: '' },
  ],
  extraIncomes: [],
  spends: [
    ['S1', '2026-11-26', 32000, 'A', '장보기'],
    ['S2', '2026-11-29', 58000, 'B', '외식'],
    ['S3', '2026-12-02', 120000, 'A', '아이 옷'],
    ['S4', '2026-12-05', 210000, 'A', '주말 나들이'],
    ['S5', '2026-12-09', 64000, 'B', '장보기'],
    ['S6', '2026-12-12', 41000, 'A', '주유'],
    ['S7', '2026-12-15', 28500, 'A', '점심'],
    ['S8', '2026-12-16', 47000, 'B', '장보기'],
    ['S9', '2026-12-17', -12000, 'A', '환불'],
  ].map(([id, date, amount, paymentMethodId, memo], i) => ({
    id, date, amount, paymentMethodId, memo, createdAt: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z`, updatedAt: '',
  })),
  budget: { period: 'income', weekStartsOn: 1, bufferPercent: 5, surplus: 'save', startedOn: '2026-11-25' },
};
const noBudget = { ...sample, budget: undefined };

const VIEWPORTS = {
  cover: { width: 416, height: 658 },
  main: { width: 1088, height: 822 },
};

(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const shoot = async (name, viewport, { dark = false, action, data = sample } = {}) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    await ctx.addInitScript((d) => localStorage.setItem('CapacitorStorage.fixed-coast/data', JSON.stringify(d)), data);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2026-12-18T12:00:00+09:00'));
    await page.goto(url);
    await page.waitForSelector('.summary');
    if (action) await action(page);
    await page.screenshot({ path: `${out}/${name}.png` });
    await ctx.close();
  };
  const mode = (label) => (p) => p.click(`.list-toolbar >> text=${label}`);
  await shoot('cover-list', VIEWPORTS.cover, { action: mode('결제일순') });
  await shoot('cover-schedule', VIEWPORTS.cover, { action: mode('출금일정') });
  await shoot('cover-form', VIEWPORTS.cover, {
    action: async (p) => {
      await p.click('.fab');
      await p.click('.chips >> text=A카드');
      await p.locator('.preview.inline').scrollIntoViewIfNeeded();
    },
  });
  // 남는 돈
  await shoot('cover-budget-home', VIEWPORTS.cover);
  await shoot('cover-budget-invite', VIEWPORTS.cover, { data: noBudget });
  await shoot('cover-budget-detail', VIEWPORTS.cover, { action: (p) => p.click('.budget-card') });
  await shoot('cover-spend-new', VIEWPORTS.cover, { action: (p) => p.click('.fab.wide-fab') });
  await shoot('cover-budget-setup', VIEWPORTS.cover, { data: noBudget, action: (p) => p.click('.budget-invite .btn') });
  await shoot('main-budget', VIEWPORTS.main);
  await shoot('main-budget-dark', VIEWPORTS.main, { dark: true });
  await shoot('main-budget-setup-confirm', VIEWPORTS.main, {
    action: async (p) => {
      await p.click('.budget-detail >> text=설정');
      await p.click('.form-actions >> text=다음');
      await p.click('.form-actions >> text=다음');
    },
  });
  await shoot('main-list', VIEWPORTS.main, { action: async (p) => { await p.click('.detail-tabs >> text=비중'); await mode('결제일순')(p); } });
  await shoot('main-method', VIEWPORTS.main, { action: mode('결제수단별') });
  await shoot('main-schedule-dark', VIEWPORTS.main, { dark: true, action: mode('출금일정') });
  // 자동이체 12/25(성탄절) → 다음 영업일 미리보기
  await shoot('main-edit-rent', VIEWPORTS.main, { action: (p) => p.click('.cost-row >> text=월세') });
  await shoot('main-methods', VIEWPORTS.main, { action: (p) => p.click('.topbar >> text=결제수단') });
  await shoot('main-method-edit', VIEWPORTS.main, {
    action: async (p) => {
      await p.click('.topbar >> text=결제수단');
      await p.click('.method-row >> text=A카드');
    },
  });
  await browser.close();
  console.log(`saved to ${out}/`);
})();
