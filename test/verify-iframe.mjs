/* 🎮 앱 안에서 아케이드가 실제로 열리는지 (iframe · 뒤로 가기 · 게임 정지) */
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
await startServer(8188);
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
await page.goto('http://127.0.0.1:8188/index.html?sandbox&nowizard&nomusic&slow', { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 6, null, { timeout: 180000 });
await page.waitForTimeout(2000);
const R = [];
const ok = (n, p, d = '') => { R.push({ n, p: !!p, d }); console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? ' · ' + d : '')); };

await page.evaluate(() => window.GrumMagic.arcade('solar'));
await page.waitForTimeout(7000);
const st = await page.evaluate(() => ({
  open: document.getElementById('hm-arcade')?.classList.contains('on'),
  src: document.querySelector('#hm-arcade iframe')?.src || '',
  bar: document.getElementById('hm-arcade')?.querySelector('.bar')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 80),
  paused: !!window.__swordS.lab.renderer.__swordPaused,
  hmHidden: getComputedStyle(document.getElementById('hm')).display === 'none',
}));
ok('앱 안에서 아케이드가 열림', st.open && st.src.includes('/arcade/solar/'), st.src);
ok('뒤로 가기 바 표시', /소드 월드로/.test(st.bar || ''), st.bar);
ok('아케이드 중 게임 루프 정지(발열 절약)', st.paused);
ok('아케이드 중 HUD 숨김', st.hmHidden);
// iframe 안 게임이 실제로 떴는지
const fr = page.frames().find((f) => f.url().includes('/arcade/solar/'));
let inside = null;
if (fr) { try { inside = await fr.evaluate(() => ({ canvas: !!document.querySelector('canvas'), title: document.title })); } catch (e) { inside = { err: String(e).slice(0, 80) }; } }
ok('아케이드 게임 화면(iframe) 로드', inside && (inside.canvas || inside.title), JSON.stringify(inside));
try { await page.screenshot({ path: '/workspace/downloads/sword140-arcade-iframe-412.png', timeout: 60000 }); } catch (e) { }
await page.evaluate(() => window.GrumMagic.arcadeClose());
await page.waitForTimeout(1200);
const back = await page.evaluate(() => ({ open: document.getElementById('hm-arcade')?.classList.contains('on'), paused: !!window.__swordS.lab.renderer.__swordPaused, hm: getComputedStyle(document.getElementById('hm')).display }));
ok('⬅ 소드 월드로 — 아케이드 닫힘', !back.open && !back.paused, JSON.stringify(back));
const pass = R.filter((r) => r.p).length;
console.log(`\n== ${pass}/${R.length} 통과 ==`);
if (errs.length) console.log('errs', errs.slice(0, 5));
await browser.close();
process.exit(pass === R.length ? 0 : 1);
