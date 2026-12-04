// Android 런처 아이콘·스플래시를 assets/icon.svg에서 생성한다 (추가 의존성 없음, Playwright 사용).
// 사용: node scripts/gen-android-icons.cjs assets/icon.svg android/app/src/main/res
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [svgPath, resDir] = process.argv.slice(2);
const svg = fs.readFileSync(svgPath, 'utf8');
const glyph = svg.replace(/<\/?svg[^>]*>/g, '').replace('<rect width="1024" height="1024" fill="#0f766e"/>', '');
const BG = '#0f766e';
const wrap = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
const glyphAt = (cx, cy, size) => `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 1024})">${glyph}</g>`;
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const splashSizes = {
  'drawable': [480, 320],
  'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280],
  'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800], 'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920],
};
(async () => {
  const b = await chromium.launch();
  const render = async (markup, w, h, file, transparent) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
    await p.screenshot({ path: file, omitBackground: transparent });
    await p.close();
  };
  for (const [d, k] of Object.entries(dens)) {
    const s = 48 * k, f = 108 * k, dir = path.join(resDir, `mipmap-${d}`);
    await render(wrap(s, s, `<rect width="${s}" height="${s}" rx="${s * 0.22}" fill="${BG}"/>${glyphAt(s / 2, s / 2, s * 1.25)}`), s, s, `${dir}/ic_launcher.png`, true);
    await render(wrap(s, s, `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}" fill="${BG}"/>${glyphAt(s / 2, s / 2, s * 1.25)}`), s, s, `${dir}/ic_launcher_round.png`, true);
    await render(wrap(f, f, glyphAt(f / 2, f / 2, f * 0.9)), f, f, `${dir}/ic_launcher_foreground.png`, true);
  }
  for (const [dir, [w, h]] of Object.entries(splashSizes)) {
    const g = Math.min(w, h) * 0.9;
    await render(wrap(w, h, `<rect width="${w}" height="${h}" fill="${BG}"/>${glyphAt(w / 2, h / 2, g)}`), w, h, path.join(resDir, dir, 'splash.png'), false);
  }
  await b.close();
})();
