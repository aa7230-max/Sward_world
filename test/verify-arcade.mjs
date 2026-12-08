/* 🎮 아케이드 4종 검사 — 각 게임을 직접 열어 로드·자산·오류를 확인해요 (412×892) */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { startServer } from './serve.mjs';

const PORT = 8189;
await startServer(PORT);
// serve.mjs는 8188 고정 포트 상수를 쓰므로 env로 바꿔요
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage','--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const GAMES = [
  { slug: 'small-magic', name: 'Small Magic' },
  { slug: 'solar', name: 'Solar' },
  { slug: 'terrarium', name: 'Terrarium' },
  { slug: 'wyrdholm', name: 'Wyrdholm' },
];
const out = [];
for (const g of GAMES) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2.62, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  const errs = [], bad = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 180)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 180)); });
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) bad.push(r.status() + ' ' + r.url().split('/arcade/')[1]); });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${PORT}/arcade/${g.slug}/index.html?slow`, { waitUntil: 'load' });
  await page.waitForTimeout(g.slug === 'terrarium' || g.slug === 'wyrdholm' ? 12000 : 8000);
  const st = await page.evaluate(() => ({
    title: document.title,
    canvas: !!document.querySelector('canvas'),
    bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
  }));
  // 원본 라이선스 때문에 '없는 것이 정상'인 파일(README/MISSING_ASSETS에 적힌 것)만 예상된 404로 빼요
  const EXPECTED = { 'small-magic': [/people\/wizard\.glb/], wyrdholm: [/assets\/models\/wanderer\.glb/], solar: [], terrarium: [] }[g.slug] || [];
  const unexpected = bad.filter((b) => !EXPECTED.some((re) => re.test(b)));
  out.push({ ...g, ...st, errs: errs.slice(0, 5), bad: bad.slice(0, 6), unexpected, expected: bad.filter((b) => EXPECTED.some((re) => re.test(b))), ms: Date.now() - t0 });
  console.log(`${g.slug}: canvas=${st.canvas} errs=${errs.length} bad=${bad.length} unexpected=${unexpected.length} ${st.title}`);
  await ctx.close();
}
writeFileSync('/workspace/downloads/sword-world-v140-arcade.json', JSON.stringify(out, null, 2));
await browser.close();
process.exit(out.every((o) => o.canvas && o.unexpected.length === 0) ? 0 : 1);
