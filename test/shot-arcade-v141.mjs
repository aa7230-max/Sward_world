/* ⚔️ v1.4.1 — 앱 안에서 본 화면을 그림으로 남겨요 (모드 허브 · 아케이드 iframe) */
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

await startServer(Number(process.env.SW_PORT || 8206));
const b = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(180000);
await page.goto('http://127.0.0.1:8206/index.html?sandbox&nowizard&nomusic&slow', { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 4, null, { timeout: 180000 }).catch(() => { });
await page.waitForTimeout(1500);

// 모드 허브 — 아케이드 목록 펼치기
await page.evaluate(() => { window.GrumMagic.mode('arcade'); });
await page.waitForTimeout(1200);
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-hub-412.png', timeout: 120000 }); console.log('hub shot ok'); } catch (e) { console.log('hub shot fail', String(e).slice(0, 60)); }

// Small Magic in-app
await page.evaluate(() => window.GrumMagic.arcade('small-magic'));
await page.waitForTimeout(12000);
const fr = page.frames().find((f) => f.url().includes('/arcade/small-magic/'));
console.log('sm bridge', fr ? await fr.evaluate(() => !!window.ArcadeHands?.ready).catch((e) => 'err ' + String(e).slice(0, 60)) : 'no frame');
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-inapp-smallmagic.png', timeout: 120000 }); console.log('sm shot ok'); } catch (e) { console.log('sm shot fail', String(e).slice(0, 60)); }
await page.evaluate(() => window.GrumMagic.arcadeClose());
await page.waitForTimeout(800);

// Solar in-app
await page.evaluate(() => window.GrumMagic.arcade('solar'));
await page.waitForTimeout(12000);
const fr2 = page.frames().find((f) => f.url().includes('/arcade/solar/'));
console.log('solar bridge', fr2 ? await fr2.evaluate(() => ({ ready: !!window.ArcadeHands?.ready, menu: window.lab?.menu?.state, modal: window.ArcadeHands?.state?.().modal })).catch((e) => 'err ' + String(e).slice(0, 60)) : 'no frame');
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-inapp-solar.png', timeout: 120000 }); console.log('solar shot ok'); } catch (e) { console.log('solar shot fail', String(e).slice(0, 60)); }
await b.close();
process.exit(0);
