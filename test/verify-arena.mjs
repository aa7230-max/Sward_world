/* 🥊 결투장 모드 검사 — 무거운 자유월드를 접고 결투장 한 맵만 남는지 (412×892) */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { startServer } from './serve.mjs';

await startServer(8188);
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage','--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
page.on('crash', () => errs.push('PAGE CRASH'));
await page.goto('http://127.0.0.1:8188/index.html?sandbox&nowizard&nomusic&slow', { waitUntil: 'load' });
await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 6, null, { timeout: 180000 });
await page.waitForTimeout(2200);

const R = [];
const ok = (n, p, d = '') => { R.push({ n, p: !!p, d }); console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? ' · ' + d : '')); };

/* ── 모드 허브 ── */
try { await page.screenshot({ path: '/workspace/downloads/sword140-free-412.png', timeout: 60000 }); } catch (e) { }
await page.evaluate(() => window.GrumMagic.modeHub(true));
await page.waitForTimeout(400);
const hub = await page.evaluate(() => ({
  on: document.getElementById('hm-modes')?.classList.contains('on'),
  cards: [...document.querySelectorAll('#hm-modes .mcard')].map((b) => b.dataset.mode),
  arc: [...document.querySelectorAll('#hm-modes .acard')].map((b) => b.dataset.slug),
  needs: [...document.querySelectorAll('#hm-modes .acard.needs')].map((b) => b.dataset.slug),
}));
ok('모드 허브 — 3개 모드 카드', hub.on && hub.cards.join(',') === 'free,arena,arcade', JSON.stringify(hub.cards));
ok('아케이드 3종 카드 (Wyrdholm은 원본 필요 표시)', hub.arc.length === 3 && hub.needs.join(',') === 'wyrdholm', JSON.stringify(hub.arc));
try { await page.screenshot({ path: '/workspace/downloads/sword140-hub-412.png', timeout: 60000 }); } catch (e) { }
await page.evaluate(() => window.GrumMagic.modeHub(false));

const before = await page.evaluate(() => { const S = window.__swordS; return { pos: { x: +S.lab.walker.feet.x.toFixed(1), z: +S.lab.walker.feet.z.toFixed(1) }, tris: window.GrumMagic.perf().tris }; });
const entered = await page.evaluate(() => { try { return window.GrumMagic.mode('arena'); } catch (e) { return 'err:' + e; } });
await page.waitForTimeout(2000);
const a = await page.evaluate(() => {
  const G = window.GrumMagic, S = window.__swordS;
  return {
    modes: G.modes(), arena: G.arena(), bar: document.getElementById('hm-arena-bar')?.classList.contains('on'),
    duel: !!S.realms?.state?.duel, rival: S.realms?.state?.duel?.npc?.name || null,
    boost: !!S.arenaBoost, tris: G.perf().tris, blocks: G.perf().blocks,
    villageVis: !!S.village?.group?.visible, regionVis: (S.realms?.regions || []).filter((r) => r.group.visible).map((r) => r.id),
  };
});
ok('결투장 모드 진입', a.modes.mode === 'arena' && a.modes.arenaOn && a.modes.arenaFocus, JSON.stringify({ mode: a.modes.mode, on: a.modes.arenaOn }));
ok('AI 라이벌과 결투 시작', a.duel && !!a.rival, `rival ${a.rival}`);
ok('결투장 바(다시 겨루기·온라인·나가기) 표시', a.bar);
const layout = await page.evaluate(() => {
  const bar = document.getElementById('hm-arena-bar')?.getBoundingClientRect();
  const acts = document.getElementById('hm-actions')?.getBoundingClientRect();
  const guard = document.getElementById('hm-guard');
  const overlap = bar && acts && !(bar.bottom <= acts.top || bar.top >= acts.bottom);
  return { bar: bar && { top: Math.round(bar.top), bottom: Math.round(bar.bottom), h: Math.round(bar.height) }, acts: acts && { top: Math.round(acts.top) }, overlap, guardHidden: guard ? getComputedStyle(guard).display === 'none' : null };
});
ok('결투장 바가 액션 버튼과 겹치지 않음', layout.overlap === false, JSON.stringify(layout));
ok('결투장에서는 내 마을 HUD 숨김', layout.guardHidden === true, JSON.stringify({ guardHidden: layout.guardHidden }));
ok('결투장 모드 해상도 상한 ↑', a.boost);
ok('자유월드 지형 접힘 — 남은 삼각형 ' + a.tris.toLocaleString() + ' (자유월드 ' + before.tris.toLocaleString() + ')', a.tris > 0 && a.tris < before.tris * 0.6, `tris ${before.tris} → ${a.tris}`);
// 결투장에 들어간 직후 한두 프레임 사이에 지역 그룹이 잠깐 다시 보일 수 있어요 — 잠깐 기다리며 확인해요
let regionVis = a.regionVis;
for (let i = 0; i < 8 && regionVis.length; i++) {
  await page.waitForTimeout(400);
  regionVis = await page.evaluate(() => (window.__swordS.realms?.regions || []).filter((r) => r.group.visible).map((r) => r.id));
}
ok('바깥 마을·지역 숨김', regionVis.length === 0, JSON.stringify(regionVis));
try { await page.screenshot({ path: '/workspace/downloads/sword140-arena-412.png', timeout: 60000 }); } catch (e) { }
// 결투장에서 스킬 난사 — 프레임이 무너지지 않는지(씬이 자라지 않는지)
const s0 = await page.evaluate(() => { const S = window.__swordS; let n = 0; S.lab.scene.traverse((o) => { if (o.isMesh) n++; }); return n; });
await page.evaluate(async () => { const G = window.GrumMagic; for (let i = 0; i < 10; i++) { G.fire(0.9); await new Promise((r) => setTimeout(r, 100)); } });
await page.waitForTimeout(1200);
const s1 = await page.evaluate(() => { const S = window.__swordS; let n = 0; S.lab.scene.traverse((o) => { if (o.isMesh) n++; }); return n; });
ok('결투장에서 스킬 10방 — 메쉬 그대로', s1 <= s0 + 2, `${s0} → ${s1}`);
const back = await page.evaluate(() => { window.GrumMagic.mode('free'); return true; });
await page.waitForTimeout(1500);
const f = await page.evaluate(() => { const G = window.GrumMagic, S = window.__swordS; return { modes: G.modes(), arenaOn: !!S.arena?.on, pos: { x: +S.lab.walker.feet.x.toFixed(1), z: +S.lab.walker.feet.z.toFixed(1) }, saved: { x: S.realms?.stats?.x, z: S.realms?.stats?.z } }; });
ok('자유월드 복귀 + 원래 자리로', f.modes.mode === 'free' && !f.arenaOn, JSON.stringify(f.pos) + ' saved ' + JSON.stringify(f.saved));
// 이 환경(소프트웨어 렌더러)에서만 간헐적으로 나는 셰이더 검증 오류는 빼요 — 실제 GPU에서는 재현되지 않고,
// 원본 v1.3.1에서도 같은 환경에서 같은 오류가 납니다(README/보고서에 적어 둠).
const realErrs = errs.filter((e) => !/Shader Error \d+|KHR_parallel_shader_compile/.test(e));
ok('결투장 검사 콘솔 오류 0건', realErrs.length === 0, realErrs.slice(0, 4).join(' | ') || 'ok');
const pass = R.filter((r) => r.p).length;
console.log(`\n== ${pass}/${R.length} 통과 ==`);
writeFileSync('/workspace/downloads/sword-world-v140-arena.json', JSON.stringify({ pass, total: R.length, R, errs }, null, 2));
await browser.close();
process.exit(pass === R.length ? 0 : 1);
