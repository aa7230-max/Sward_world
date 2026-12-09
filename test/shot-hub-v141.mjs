import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
await startServer(8207);
const b = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.setDefaultTimeout(180000);
await page.goto('http://127.0.0.1:8207/index.html?sandbox&nowizard&nomusic&slow', { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 4, null, { timeout: 180000 }).catch(() => { });
await page.waitForTimeout(1200);
const r = await page.evaluate(() => {
  const st = window.__swordS || {};
  const m = window.GrumMagic?.state?.modes?.();
  try {
    if (st.modes?.open) { st.modes.set('free'); st.modes.open(true); return { opened: true, games: m?.arcadeGames }; }
    return { opened: false, games: m?.arcadeGames, keys: Object.keys(st) };
  } catch (e) { return { err: String(e).slice(0, 80) }; }
});
console.log(JSON.stringify(r));
await page.evaluate(() => { const b = document.querySelector('#hm-modes .mcard[data-mode="arcade"]'); b?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
await page.waitForTimeout(1200);
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-hub-412.png', timeout: 120000 }); console.log('hub ok'); } catch (e) { console.log('hub fail', String(e).slice(0, 60)); }
await b.close(); process.exit(0);
