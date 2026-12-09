/* 라이브(v1.4.1) 확인 — GitHub Pages 에 실제로 올라간 판을 열어 봐요 */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const URL = 'https://aa7230-max.github.io/Sward_world/index.html?sandbox&nowizard&nomusic&slow';
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(180000);
const errs = [], bad = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().split('/Sward_world/')[1]); });

const R = [];
const ok = (n, p, d = '') => { R.push({ n, p: !!p, d }); console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? ' · ' + d : '')); };

await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 6, null, { timeout: 200000 }).catch(() => { });
await page.waitForTimeout(1500);
const st = await page.evaluate(() => ({ ver: document.getElementById('hm-ver')?.textContent?.trim(), frames: window.GrumMagic?.state.frames }));
ok('라이브 v1.4.1 부팅', /1\.4\.1/.test(st.ver || ''), `${st.ver} · frames ${st.frames}`);

await page.evaluate(() => { const s = window.__swordS; s?.modes?.open(true); });
await page.waitForTimeout(800);
await page.evaluate(() => document.querySelector('#hm-modes .mcard[data-mode="arcade"]')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.waitForTimeout(600);
const cards = await page.evaluate(() => [...document.querySelectorAll('#hm-modes .acard')].map((b) => b.dataset.slug));
ok('라이브 아케이드 3종 (Terrarium 없음)', cards.length === 3 && !cards.includes('terrarium'), JSON.stringify(cards));

await page.evaluate(() => { window.__swordS?.modes?.open(false); window.GrumMagic.arcade('small-magic'); });
await page.waitForTimeout(14000);
const fr = page.frames().find((f) => f.url().includes('/arcade/small-magic/'));
const inside = fr ? await fr.evaluate(() => ({ ready: !!window.ArcadeHands?.ready, buttons: [...document.querySelectorAll('#ah-actions .ah-btn')].map((b) => b.dataset.act), hud: !!document.getElementById('ah-hand') })).catch((e) => ({ err: String(e).slice(0, 60) })) : null;
ok('라이브 아케이드(Small Magic)에 손·터치 조작이 붙어요', !!inside?.ready && inside.buttons?.length === 6 && inside.hud, JSON.stringify(inside));
await page.evaluate(() => window.GrumMagic.arcadeClose());
const terrRes = await page.request.get('https://aa7230-max.github.io/Sward_world/arcade/terrarium/index.html');
ok('라이브 Terrarium 404', terrRes.status() === 404, `status=${terrRes.status()}`);
const unexpected = bad.filter((b) => !/terrarium|favicon|people\/wizard/.test(b));
ok('라이브 404 기대 밖 0건', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
ok('라이브 콘솔 오류 0건', errs.length === 0, errs.slice(0, 3).join(' | '));
try { await page.screenshot({ path: '/workspace/downloads/sword-v141-live.png', timeout: 120000 }); console.log('live shot ok'); } catch (e) { console.log('live shot fail'); }

writeFileSync('/workspace/downloads/sword-v141-live.json', JSON.stringify({ R, errs, bad }, null, 2));
console.log(`\n== ${R.filter((r) => r.p).length}/${R.length} 통과 ==`);
await browser.close();
process.exit(R.every((r) => r.p) ? 0 : 1);
