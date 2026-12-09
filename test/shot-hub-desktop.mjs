import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.setDefaultTimeout(180000);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
await page.goto('https://aa7230-max.github.io/Sward_world/index.html?slow', { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 4, null, { timeout: 200000 }).catch(() => { });
await page.waitForTimeout(1200);
await page.evaluate(() => window.__swordS?.modes?.open(true));
await page.waitForTimeout(700);
await page.evaluate(() => document.querySelector('#hm-modes .mcard[data-mode="arcade"]')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(700);
const st = await page.evaluate(() => ({
  ver: document.getElementById('hm-ver')?.textContent?.trim(),
  cards: [...document.querySelectorAll('#hm-modes .acard')].map((b) => b.dataset.slug),
  overwhelm: (() => { const r = document.querySelector('#hm-modes .box')?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), fits: r.width <= innerWidth && r.height <= innerHeight } : null; })(),
}));
console.log(JSON.stringify(st));
console.log('errs', errs.filter((e) => !/Shader Error|VALIDATE_STATUS|Material |Program Info|^\s*$/.test(e)).slice(0, 3));
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-hub-desktop.png', timeout: 120000 }); console.log('shot ok'); } catch (e) { console.log('shot fail'); }
await b.close(); process.exit(0);
