/* ⚔️ v1.4.1 아케이드 손·터치 조작 검사
   ─ Solar · Small Magic 을 직접 열어 아래 절반 조이스틱 · 위 절반 시점 · 오른쪽 액션 버튼 ·
     🖐 손 시뮬레이션 HUD · ▶ 시작 · 콘솔 오류 0 을 확인하고 스크린샷을 남겨요. (412×892 · 1280×800)
   ─ 이 환경은 GPU가 없어 SwiftShader 로 돌아요. Solar는 시작 뒤 셰이더가 무거워 검사 창이 죽을 수 있어
     구간마다 따로 잡고, 실패는 FAIL 로 남겨요. */
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const PORT = Number(process.env.SW_PORT || 8191);
await startServer(PORT);
const args = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'];
const R = [];
const ONLY = process.env.SW_ONLY || '';
const want = (k) => !ONLY || ONLY.split(',').includes(k);
let browser = null;
const launch = () => chromium.launch({ args });
const ok = (n, p, d = '') => { R.push({ n, p: !!p, d }); console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? ' · ' + d : '')); };
const shot = async (page, path) => { try { await page.screenshot({ path, timeout: 120000 }); return true; } catch (e) { console.log('shot fail', path, String(e).slice(0, 60)); return false; } };

async function openGame(o) {
  browser = await launch();
  const ctx = await browser.newContext({
    viewport: { width: o.w, height: o.h }, deviceScaleFactor: 1, isMobile: o.mobile, hasTouch: o.mobile,
    userAgent: o.mobile
      ? 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await page.goto(`http://127.0.0.1:${PORT}/arcade/${o.slug}/index.html?${o.query || 'slow'}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.lab && window.lab.input && window.ArcadeHands?.ready, null, { timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(o.wait || 5000);
  return { ctx, page, errs };
}
const realErrs = (errs) => errs.filter((e) => !/wizard\.glb|people\//.test(e) && !/AudioContext|394 \\(Not Found\\)|404/.test(e));

/* ═════════ 모드 허브 · Terrarium 삭제 (먼저 가볍게) ═════════ */
if (want('hub'))
try {
  browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); });
  await page.goto(`http://127.0.0.1:${PORT}/index.html?sandbox&nowizard&nomusic&slow`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 4, null, { timeout: 180000 }).catch(() => { });
  await page.evaluate(() => window.GrumMagic.mode('arcade'));
  await page.waitForTimeout(1500);
  const allow = await page.evaluate(() => document.querySelector('#hm-arcade iframe')?.getAttribute('allow') || '');
  const cards = await page.evaluate(() => [...document.querySelectorAll('#hm-modes .acard')].map((b) => b.dataset.slug));
  const stateList = await page.evaluate(() => { try { return window.GrumMagic.state.modes()?.arcadeGames || null; } catch (e) { return null; } });
  ok('아케이드 iframe 권한에 camera 포함', /camera/.test(allow), allow);
  ok('모드 허브 · 아케이드 3종 (Terrarium 없음)', cards.length === 3 && !cards.includes('terrarium') && (!stateList || (stateList.length === 3 && !stateList.includes('terrarium'))),
    `카드 ${JSON.stringify(cards)} · 상태 ${JSON.stringify(stateList)}`);
  ok('본편 · 콘솔 오류 0', realErrs(errs).length === 0, realErrs(errs).slice(0, 2).join(' | '));
  await ctx.close().catch(() => { });
  await browser.close().catch(() => { });
} catch (e) {
  ok('모드 허브 구간', false, String(e).slice(0, 120));
  await browser?.close().catch(() => { });
}
try {
  browser = await launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const res = await page.goto(`http://127.0.0.1:${PORT}/arcade/terrarium/index.html`, { waitUntil: 'load' }).catch(() => null);
  ok('Terrarium 번들 삭제(404)', !res || res.status() === 404, `status=${res ? res.status() : 'no response'}`);
  await ctx.close().catch(() => { });
  await browser.close().catch(() => { });
} catch (e) {
  ok('Terrarium 번들 삭제(404)', false, String(e).slice(0, 100));
}

/* ═════════ Small Magic (412×892) ═════════ */
if (want('sm'))
try {
  const { ctx, page, errs } = await openGame({ slug: 'small-magic', w: 412, h: 892, mobile: true, wait: 2000 });
  const st = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('#ah-actions .ah-btn')].map((b) => b.dataset.act),
    modal: window.ArcadeHands.state().modal,
    cards: document.querySelectorAll('.ah-card').length,
  }));
  ok('Small Magic · 액션 버튼 6개', st.buttons.join(',') === 'cast,ward,frost,blast,dash,book', st.buttons.join(','));
  ok('Small Magic · 손 HUD 카드', st.cards === 2, String(st.cards));
  ok('Small Magic · 첫 화면에서는 터치 층이 물러나요', st.modal === true, `modal=${st.modal}`);

  await page.waitForFunction(() => typeof window.lab?.begin === 'function', null, { timeout: 120000 }).catch(() => { });
  await page.evaluate(() => document.getElementById('ah-start').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => ({ modal: window.ArcadeHands.state().modal, title: !!document.getElementById('title') }));
  ok('Small Magic · ▶ 시작으로 첫 화면 통과', after.title === false && after.modal === false, JSON.stringify(after));

  // 🔥 발사 — 불 마법을 골라 누르고 있는 동안 차징
  const until = async (fn, ms = 9000, arg = undefined) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await page.evaluate(fn, arg).catch(() => null); if (v) return v; await page.waitForTimeout(250); } return null; };
  // 불 마법(1번)을 골라 발사 — 선택과 누르기를 같은 순간에 (게임이 늦게 도는 환경 대비)
  let hold = null;
  for (let i = 0; i < 4 && !hold; i++) {
    await page.evaluate(() => { try { window.lab.spells.select(0); window.ArcadeHands.press('cast', true); } catch (e) { } });
    hold = await until(() => { const c = window.lab.spells.cast; return (c.holding && c.key === 'fire') ? { holding: c.holding, key: c.key, charge: c.charge } : null; }, 9000);
    if (!hold) { await page.evaluate(() => window.ArcadeHands.press('cast', false)); await page.waitForTimeout(800); }
  }
  const selNow = await page.evaluate(() => window.lab.spells.selected).catch(() => '?');
  ok('Small Magic · 불 마법(1번) 장전', selNow === 0, `selected=${selNow}`);
  const holdInfo = hold || await page.evaluate(() => ({ holding: false, key: window.lab.spells.cast.key, charge: window.lab.spells.cast.charge })).catch(() => ({}));
  ok('Small Magic · 🔥 발사 버튼이 마법을 차징해요', holdInfo.holding === true && holdInfo.key === 'fire', `${holdInfo.key} holding=${holdInfo.holding} charge=${(holdInfo.charge || 0).toFixed(2)}`);
  const released = await page.evaluate(() => {
    let n = 0; const orig = window.lab.spells.release.bind(window.lab.spells);
    window.lab.spells.release = () => { n++; return orig(); };
    window.ArcadeHands.press('cast', false);
    window.lab.spells.release = orig;
    return n;
  }).catch(() => -1);
  ok('Small Magic · 버튼을 떼면 마법이 풀려요', released >= 1, `release() ${released}회`);

  const f0 = await page.evaluate(() => ({ x: window.lab.walker.feet.x, z: window.lab.walker.feet.z }));
  await page.mouse.move(120, 720); await page.mouse.down();
  await page.mouse.move(120, 600, { steps: 8 });
  const walked = await until((f) => Math.hypot(window.lab.walker.feet.x - f.x, window.lab.walker.feet.z - f.z) > 0.2 ? { x: window.lab.walker.feet.x, z: window.lab.walker.feet.z } : null, 12000, f0);
  const walk = await page.evaluate(() => ({ keys: window.ArcadeHands.keys() }));
  await page.mouse.up();
  const moved = walked ? Math.hypot(walked.x - f0.x, walked.z - f0.z) : 0;
  ok('Small Magic · 아래 절반 조이스틱으로 실제 이동', walk.keys.includes('KeyW') && moved > 0.2, `${walk.keys.join('+')} · ${moved.toFixed(2)}m`);

  const yaw0 = await page.evaluate(() => window.lab.walker.yaw);
  await page.mouse.move(180, 240); await page.mouse.down();
  await page.mouse.move(320, 240, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(800);
  const yaw1 = await page.evaluate(() => window.lab.walker.yaw);
  ok('Small Magic · 위 절반 끌면 시점이 돌아가요', Math.abs(yaw1 - yaw0) > 0.03, `yaw ${yaw0.toFixed(2)}→${yaw1.toFixed(2)}`);

  // 🖐 손동작 매핑 — 카메라 없이 손 21점을 같은 경로로 흘려 확인
  const sim = async (side, n, opts = {}) => { for (let i = 0; i < 4; i++) { await page.evaluate(([sd, nn, oo]) => window.ArcadeHands._simulate(sd, nn, oo), [side, n, opts]); await page.waitForTimeout(140); } };
  await sim('Right', 2);
  const g2 = await page.evaluate(() => { const s = window.ArcadeHands.state(); return { sel: s.sel, shape: s.hand.shape.Right, fingers: s.hand.fingers.Right }; });
  ok('손 · 오른손 2손가락 = 2번 액션 장전', g2.sel === 1 && g2.fingers === 2, JSON.stringify(g2));

  await sim('Right', 0);
  const gFist = await page.evaluate(() => ({ shape: window.ArcadeHands.state().hand.shape.Right, active: window.ArcadeHands.state().active }));
  ok('손 · 주먹 = 장전한 액션 발동', gFist.shape === 'fist' && gFist.active === 'ward', JSON.stringify(gFist));

  await sim('Right', 4);
  const gOpen = await page.evaluate(() => ({ shape: window.ArcadeHands.state().hand.shape.Right, active: window.ArcadeHands.state().active }));
  ok('손 · 손을 펴면 액션이 풀려요', gOpen.shape !== 'fist' && !gOpen.active, JSON.stringify(gOpen));

  await sim('Left', 1, { only: 'pinky' });
  const gPinky = await page.evaluate(() => window.ArcadeHands.state().hand.shape.Left);
  ok('손 · 새끼손가락만 = 시선 모드', gPinky === 'pinky', String(gPinky));

  await sim('Right', 2);

  ok('Small Magic · 콘솔 오류 0 (라이선스상 없는 파일 404 제외)', realErrs(errs).length === 0, realErrs(errs).slice(0, 3).join(' | '));
  await shot(page, '/workspace/downloads/sword-v141-smallmagic-412.png');
  await ctx.close().catch(() => { });
  await browser.close().catch(() => { });
} catch (e) {
  ok('Small Magic 구간이 끝까지 돌았어요', false, String(e).slice(0, 120));
  await browser?.close().catch(() => { });
}

/* ═════════ Solar (412×892) ═════════ */
if (want('solar'))
try {
  const { ctx, page, errs } = await openGame({ slug: 'solar', w: 412, h: 892, mobile: true, wait: 4000, query: 'slow&nosound' });
  const st = await page.evaluate(() => ({
    slug: window.ArcadeHands?.state().slug,
    buttons: [...document.querySelectorAll('#ah-actions .ah-btn')].map((b) => b.dataset.act),
    lookH: document.getElementById('ah-look')?.getBoundingClientRect().height || 0,
    moveH: document.getElementById('ah-move')?.getBoundingClientRect().height || 0,
    cards: document.querySelectorAll('.ah-card').length,
    modal: window.ArcadeHands.state().modal,
    menu: window.lab.menu?.state,
  }));
  ok('Solar · 손·터치 다리 준비', st.slug === 'solar', st.buttons.join(','));
  ok('Solar · 액션 버튼 6개', st.buttons.join(',') === 'up,down,fly,lock,board,view', st.buttons.join(','));
  ok('Solar · 위 절반 시점 층 / 아래 절반 이동 층', st.lookH > 300 && st.moveH > 300, `look=${Math.round(st.lookH)} move=${Math.round(st.moveH)}`);
  ok('Solar · 손 HUD 카드(오른손/왼손)', st.cards === 2, String(st.cards));
  ok('Solar · 캔버스 메뉴를 알아보고 터치 층을 물려요', st.modal === true && st.menu === 'title', `modal=${st.modal} menu=${st.menu}`);
  await shot(page, '/workspace/downloads/sword-v141-arcade.png');

  // 🖐 손 버튼 — 카메라 없는 검사 환경에서도 오류 없이 안내만 (가벼운 시작 전에)
  const errBefore = realErrs(errs).length;
  await page.click('#ah-hand').catch(() => { });
  await page.waitForTimeout(2200);
  const handSt = await page.evaluate(() => window.ArcadeHands.state().hand).catch(() => null);
  ok('Solar · 🖐 손 시뮬레이션 버튼이 조용히 안내해요', !!handSt && handSt.on === false && realErrs(errs).length === errBefore,
    handSt ? `on=${handSt.on} err=${handSt.err || '(없음)'}` : '측정 불가');


  // 게임이 실제로 읽는 입력 확인 — 타이틀에서는 게임이 자동조종(override)을 걸어 두니 잠깐만 떼고 읽어요
  const quick = await page.evaluate(() => {
    window.ArcadeHands.move(0, -1);
    const keys = [...window.lab.input.keys];
    const saved = window.lab.input.override;
    window.lab.input.override = null;
    const r = window.lab.input.read(0.016, 'foot');
    window.lab.input.override = saved;
    window.ArcadeHands.move(0, 0);
    window.ArcadeHands.look(60, 0);
    const mouse = window.lab.input.mouse.x;
    window.ArcadeHands.press('fly', true);
    const flyKeys = [...window.lab.input.keys];
    window.ArcadeHands.press('fly', false);
    return { keys, move: r.move, mouse, flyKeys };
  }).catch(() => null);
  ok('Solar · 조이스틱이 게임 이동 입력(W)으로 들어가요', !!quick && quick.keys.includes('KeyW') && Math.abs(quick.move.y) > 0.5,
    quick ? `keys=${quick.keys.join('+')} move.y=${quick.move.y}` : '측정 불가');
  ok('Solar · 위 절반 시점이 게임 마우스로 들어가요', !!quick && Math.abs(quick.mouse) > 10, quick ? `mouse.x=${Number(quick.mouse).toFixed(1)}` : '측정 불가');
  ok('Solar · 🚀 비행 버튼이 게임 키(KeyF)를 눌러요', !!quick && quick.flyKeys.includes('KeyF'), quick ? quick.flyKeys.join('+') : '측정 불가');

  // ▶ 시작 — 캔버스 메뉴(title)라 Enter → Begin
  await page.evaluate(() => document.getElementById('ah-start').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await page.waitForTimeout(2500);
  const menu1 = await page.evaluate(() => ({ menu: window.lab.menu?.state, modal: window.ArcadeHands.state().modal })).catch(() => null);
  ok('Solar · ▶ 시작으로 게임 시작', menu1?.menu === 'play' && menu1?.modal === false, JSON.stringify(menu1));

  ok('Solar · 콘솔 오류 0', realErrs(errs).length === 0, realErrs(errs).slice(0, 3).join(' | '));
  await ctx.close().catch(() => { });
  await browser.close().catch(() => { });
} catch (e) {
  ok('Solar 구간이 끝까지 돌았어요', false, String(e).slice(0, 120));
  await browser?.close().catch(() => { });
}

/* ═════════ 데스크톱 1280×800 ═════════ */
if (want('desk'))
try {
  const { ctx, page, errs } = await openGame({ slug: 'small-magic', w: 1280, h: 800, mobile: false, wait: 2000 });
  const st = await page.evaluate(() => ({
    ready: !!window.ArcadeHands?.ready,
    buttons: document.querySelectorAll('#ah-actions .ah-btn').length,
    grasp: getComputedStyle(document.getElementById('ah-actions')).gridTemplateColumns,
  }));
  ok('데스크톱 · 다리·버튼 표시', st.ready && st.buttons === 6, `${st.buttons}개 · ${st.grasp}`);
  ok('데스크톱 · 콘솔 오류 0', realErrs(errs).length === 0, realErrs(errs).slice(0, 3).join(' | '));
  let shotOk = await shot(page, '/workspace/downloads/sword-v141-desktop.png');
  if (!shotOk) { await page.waitForTimeout(3000); shotOk = await shot(page, '/workspace/downloads/sword-v141-desktop.png'); }
  ok('데스크톱 · 스크린샷 저장', shotOk);
  await ctx.close().catch(() => { });
  await browser.close().catch(() => { });
} catch (e) {
  ok('데스크톱 구간이 끝까지 돌았어요', false, String(e).slice(0, 120));
  await browser?.close().catch(() => { });
}

const pass = R.filter((r) => r.p).length;
console.log(`\n== ${pass}/${R.length} 통과 ==`);
process.exit(pass === R.length ? 0 : 1);
