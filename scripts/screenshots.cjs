// Fold 8 커버/메인 화면 크기로 UI 스크린샷을 찍는다 (웹 빌드 기준).
// 사용: npm run build && npx vite preview --port 4173 &  →  node scripts/screenshots.cjs <출력폴더>
// 뷰포트(dp)는 추정치: 커버 1248×1972px, 메인 2448×1848px(4:3) 패널 기준.
const { chromium } = require('playwright');
const out = process.argv[2] || 'screenshots';
const url = process.env.URL || 'http://localhost:4173/';

const sample = {
  version: 1,
  costs: [
    { id: '1', name: '월세', amount: 650000, cycle: 'monthly', billingDay: 25, category: 'housing', paymentMethod: '자동이체', active: true },
    { id: '2', name: '관리비', amount: 180000, cycle: 'monthly', billingDay: 10, category: 'housing', active: true },
    { id: '3', name: '휴대폰 요금', amount: 69000, cycle: 'monthly', billingDay: 5, category: 'telecom', paymentMethod: 'A카드', active: true },
    { id: '4', name: 'OTT 구독', amount: 17000, cycle: 'monthly', billingDay: 7, category: 'subscription', paymentMethod: 'A카드', active: true },
    { id: '5', name: '자동차보험', amount: 1200000, cycle: 'yearly', billingMonth: 3, billingDay: 15, category: 'insurance', paymentMethod: 'B카드', active: true },
    { id: '6', name: '음악 구독', amount: 11990, cycle: 'monthly', billingDay: 18, category: 'subscription', paymentMethod: 'A 카드', active: true },
    { id: '7', name: '해지한 구독', amount: 14900, cycle: 'monthly', billingDay: 2, category: 'subscription', paymentMethod: 'B카드', active: false },
  ].map((c) => ({ ...c, createdAt: '', updatedAt: '' })),
};

const VIEWPORTS = {
  cover: { width: 416, height: 658 },
  main: { width: 1088, height: 822 },
};

(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const shoot = async (name, viewport, { dark = false, action } = {}) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light', locale: 'ko-KR' });
    await ctx.addInitScript((d) => localStorage.setItem('CapacitorStorage.fixed-coast/data', JSON.stringify(d)), sample);
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForSelector('.summary');
    if (action) await action(page);
    await page.screenshot({ path: `${out}/${name}.png` });
    await ctx.close();
  };
  await shoot('cover-list', VIEWPORTS.cover);
  await shoot('cover-form', VIEWPORTS.cover, { action: (p) => p.click('.fab') });
  await shoot('main-list', VIEWPORTS.main);
  await shoot('main-edit-dark', VIEWPORTS.main, { dark: true, action: (p) => p.click('text=월세') });
  // 결제수단별 보기
  const byMethod = async (p) => {
    await p.click('.list-toolbar >> text=결제수단별');
    await p.click('.card-head >> text=결제수단');
  };
  await shoot('cover-method', VIEWPORTS.cover, { action: byMethod });
  await shoot('main-method', VIEWPORTS.main, { action: byMethod });
  await shoot('cover-form-chips', VIEWPORTS.cover, {
    action: async (p) => {
      await p.click('.fab');
      await p.locator('#payment-method').scrollIntoViewIfNeeded();
    },
  });
  await browser.close();
  console.log(`saved to ${out}/`);
})();
