import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errs = [], bad = [];
page.on('pageerror', e => errs.push(String(e).slice(0,140)));
page.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,140)); });
page.on('response', r => { if (r.status()>=400) bad.push(r.status()+' '+r.url().split('/Sward_world/')[1]); });
await page.goto('https://aa7230-max.github.io/Sward_world/index.html?sandbox&nowizard&nomusic&slow', { waitUntil: 'load' });
try { await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 6, null, { timeout: 180000 }); console.log('LIVE BOOT ok'); }
catch (e) { console.log('LIVE BOOT failed', String(e).slice(0,100)); }
const st = await page.evaluate(() => ({
  ver: document.getElementById('hm-ver')?.textContent,
  modes: window.GrumMagic?.modes?.(),
  btn: document.getElementById('hm-mode-btn')?.textContent,
  zoneH: window.GrumMagic?.touch?.()?.zone?.height,
  lookH: window.GrumMagic?.touch?.()?.look?.height,
}));
console.log(JSON.stringify(st));
await page.evaluate(() => window.GrumMagic.mode('arena'));
await page.waitForTimeout(1800);
console.log(JSON.stringify(await page.evaluate(() => ({ modes: window.GrumMagic.modes(), bar: document.getElementById('hm-arena-bar')?.classList.contains('on') }))));
await page.evaluate(() => { window.GrumMagic.mode('free'); window.GrumMagic.arcade('terrarium'); });
await page.waitForTimeout(9000);
const fr = page.frames().find(f => f.url().includes('/arcade/terrarium/'));
console.log('arcade frame', fr ? await fr.evaluate(() => ({ t: document.title, c: !!document.querySelector('canvas') })).catch(e=>({e:String(e).slice(0,60)})) : 'none');
console.log('errs', errs.slice(0,5), 'bad', bad.slice(0,5));
await browser.close(); process.exit(0);
