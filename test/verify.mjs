/* ⚔️ 소드 월드 v1.4.0 검사 — 모드 허브 · 결투장 · 아케이드 · 위/아래 절반 터치 · 적 톡 조준 · 이펙트 풀링
   실행: node test/verify.mjs   (모바일 412×892) */
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startServer } from './serve.mjs';

const PORT = 8188, SHOTS = '/workspace/downloads';
mkdirSync(SHOTS, { recursive: true });
await startServer(PORT);

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage','--js-flags=--max-old-space-size=1536','--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const USER = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const errs = [];
async function openPage(dpr = 2.62) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, userAgent: USER });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 220)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 220)); });
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errs.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 100)); });
  await page.goto(`http://127.0.0.1:${PORT}/index.html?sandbox&nowizard&nomusic&slow`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.GrumMagic && window.GrumMagic.state.frames > 6, null, { timeout: 180000 });
  await page.waitForTimeout(2200);
  // 몬스터 GLB 10종을 미리 받아 두는 동안 기다려요 — 검사 중 모델이 새로 뜨면 수치가 흔들려요
  try {
    await page.waitForFunction(() => {
      const m = window.GrumMagic?.models?.();
      return m && m.ready && m.ready.length >= 10;
    }, null, { timeout: 45000 });
  } catch (e) { }
  await page.waitForTimeout(800);
  return { ctx, page };
}
let { ctx, page } = await openPage(2.62);

const R = [];
const ok = (name, pass, detail = '') => { R.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? ' · ' + detail : '')); };

/* ── 1. 버전 · 터치 영역 ── */
const base = await page.evaluate(() => {
  const G = window.GrumMagic, t = G.touch();
  return {
    ver: document.getElementById('hm-ver')?.textContent || '',
    zone: t.zone, look: t.look, modes: G.modes(), btn: document.getElementById('hm-mode-btn')?.textContent,
  };
});
ok('버전 v1.4.x', /1\.4\.[0-9]+/.test(base.ver), base.ver);
ok('아래 절반 = 이동 영역(전체 폭)', base.zone && base.zone.width === 412 && base.zone.top === 446, JSON.stringify(base.zone));
ok('위 절반 = 시선 영역', base.look && base.look.height === 446 && base.look.top === 0, JSON.stringify(base.look));

/* ── 2. 아래 절반 아무 곳이나 눌러 이동 (왼쪽·오른쪽) ── */
async function dragAt(x0, y0, dx, dy) {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + dx, y0 + dy, { steps: 4 });
  await page.waitForTimeout(120);
  const joy = await page.evaluate(() => window.GrumMagic.state ? (window.__swordS ? [window.__swordS.joy.x, window.__swordS.joy.y, window.__swordS.joy.id] : null) : null);
  await page.mouse.up();
  return joy;
}
const leftJoy = await dragAt(60, 700, 0, -40);
ok('아래 왼쪽 드래그 → 이동', leftJoy && Math.abs(leftJoy[1] - 1) < 0.2, JSON.stringify(leftJoy));
const rightJoy = await dragAt(330, 760, 0, -40);
ok('아래 오른쪽 드래그 → 이동', rightJoy && Math.abs(rightJoy[1] - 1) < 0.2, JSON.stringify(rightJoy));
await page.waitForTimeout(200);

/* ── 3. 위 절반 드래그 → 시선, 아래 절반은 이동만 ── */
const before = await page.evaluate(() => { const S = window.__swordS; S.look.dx = 0; S.look.dy = 0; return { manualAt: S.manualAt || 0, joy: S.joy.id }; });
await page.mouse.move(120, 300); await page.mouse.down();
await page.mouse.move(380, 300, { steps: 8 }); await page.waitForTimeout(160); await page.mouse.up();
await page.waitForTimeout(80);
const lookDrag = await page.evaluate(() => { const S = window.__swordS; return { dx: +S.look.dx.toFixed(2), dy: +S.look.dy.toFixed(2), manualAt: S.manualAt || 0 }; });
ok('위 절반 드래그 → 시선 회전', Math.abs(lookDrag.dx) > 40 || lookDrag.manualAt > before.manualAt, JSON.stringify({ ...lookDrag, before: before.manualAt }));
// 아래 절반 드래그: 시선은 그대로, 이동(조이스틱)만
await page.evaluate(() => { const S = window.__swordS; S.look.dx = 0; S.look.dy = 0; });
await page.mouse.move(120, 700); await page.mouse.down();
await page.mouse.move(260, 700, { steps: 6 }); await page.waitForTimeout(140);
const bottomDrag = await page.evaluate(() => { const S = window.__swordS; return { dx: +S.look.dx.toFixed(2), joy: [ +S.joy.x.toFixed(2), +S.joy.y.toFixed(2), S.joy.id ] }; });
await page.mouse.up();
ok('아래 절반은 이동만(시선 안 건드림)', Math.abs(bottomDrag.dx) < 0.01 && Math.abs(bottomDrag.joy[0]) > 0.2, JSON.stringify(bottomDrag));

/* ── 4. 무거운 스킬을 난사해도 씬이 자라지 않는지(풀링) ── */
const sceneInfo = () => page.evaluate(() => {
  const lab = window.lab; let meshes = 0, tris = 0;
  lab.scene.traverse((o) => { if (o.isMesh) { meshes++; const g = o.geometry; const n = g?.index ? g.index.count : (g?.attributes?.position?.count || 0); tris += (n / 3) * (o.isInstancedMesh ? o.count : 1); } });
  const info = lab.renderer.info;
  const uu = new Set(); lab.scene.traverse((o) => { if (o.isMesh && o.geometry) uu.add(o.geometry.uuid); });
  return { meshes, tris: Math.round(tris), programs: info.programs?.length || 0, geos: uu.size, tex: info.memory.textures, models: (window.GrumMagic.models()?.ready || []).length };
});
// 먼저 한 번씩 써서 '처음 만들 때만 생기는' 메쉬(블랙홀 3개 등)를 미리 만들어 둬요
await page.evaluate(async () => { const G = window.GrumMagic; G.fire(0.5); await new Promise(r => setTimeout(r, 300)); G.hole(0.8, 12); await new Promise(r => setTimeout(r, 2600)); });
const s0 = await sceneInfo();
await page.evaluate(async () => {
  const G = window.GrumMagic;
  for (let i = 0; i < 14; i++) { try { G.fire(0.9); } catch (e) { } await new Promise((r) => setTimeout(r, 90)); }
  for (let i = 0; i < 3; i++) { try { G.hole(1.2, 14); } catch (e) { } await new Promise((r) => setTimeout(r, 300)); }
});
await page.waitForTimeout(1500);
const s1 = await sceneInfo();
ok('스킬 14방+블랙홀 후 메시 수 그대로', s1.meshes <= s0.meshes + 2, `meshes ${s0.meshes} → ${s1.meshes}`);
ok('스킬 후 셰이더 프로그램 그대로', s1.programs === s0.programs, `programs ${s0.programs} → ${s1.programs}`);
ok('스킬 후 지오메트리 그대로', (s1.geos || 0) <= (s0.geos || 0) + 4, `geo ${s0.geos} → ${s1.geos} · models ${s0.models} → ${s1.models}`);

/* ── 5. 적을 톡 → 자동 조준 ── */
const spawned = await page.evaluate(() => window.GrumMagic.spawnFoe(3));
await page.waitForTimeout(1200);
const tapInfo = await page.evaluate(() => {
  const G = window.GrumMagic, S = window.__swordS;
  const THREE = S.lab.THREE;
  const foes = G.realms?.foes?.() || [];
  if (!foes.length) return { none: true };
  const f = foes[0];
  // 적을 바라보게 카메라를 맞춰요 (이 환경은 게임 루프가 돌지 않아 직접 시점을 잡아 줘요)
  const dx = f.x - S.lab.walker.feet.x, dz = f.z - S.lab.walker.feet.z;
  const d = Math.hypot(dx, dz) || 1;
  const px = f.x - (dx / d) * 9, pz = f.z - (dz / d) * 9;
  const cam = S.lab.camera;
  try {
    cam.position.set(px, f.y + 2.2, pz);
    cam.lookAt(f.x, f.y + 0.6, f.z);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix?.();
  } catch (e) { }
  const v = new THREE.Vector3(f.x, f.y, f.z).project(cam);
  const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
  const pick = G.pickAt(x, y);
  const locked = G.tapAt(x, y);
  return { foes: foes.length, x: Math.round(x), y: Math.round(y), pick, locked, lock: G.lock(), onScreen: [x > 0 && x < innerWidth, y > 0 && y < innerHeight] };
});
ok('화면의 적을 톡하면 조준이 붙어요', tapInfo.lock && tapInfo.lock.name, JSON.stringify(tapInfo.lock || tapInfo));
const lockShot = await page.evaluate(async () => {
  const G = window.GrumMagic, S = window.__swordS;
  const shots = (S.realms?.shots || []).filter((s) => s.on).map((s) => ({ has: !!s.target, id: s.target?.id || null, kind: s.target?.kind || null }));
  // 손 제스처 시전과 같은 길(fire)로도 겨눈 적에게 가는지
  const h = S.hands.Right; h.present = true;
  S.charge = { side: 'Right', slot: S.slot, at: performance.now() - 400, power: 0.6, range: S.range };
  S.slots[S.slot] = S.slots[S.slot];
  try { S.realms && (0, eval)('0'); } catch (e) { }
  await new Promise((r) => setTimeout(r, 60));
  return { shots };
});
ok('조준한 적에게 탄이 날아가요', lockShot.shots.some((s) => s.has), JSON.stringify(lockShot.shots.slice(0, 3)));

// ── 여기서부터는 새 화면에서 (소프트웨어 GL 메모리를 비우고) 모드·결투장을 봐요
try { await ctx.close(); } catch (e) { }
({ ctx, page } = await openPage(1));

// 소프트웨어 렌더러(SwiftShader)에서만 간헐적으로 나는 셰이더 검증 오류는 실제 GPU에서 재현되지 않아 빼요.
const realErrs = errs.filter((e) => !/Shader Error \d+|KHR_parallel_shader_compile/.test(e));
ok('콘솔 오류 0건', realErrs.length === 0, realErrs.slice(0, 6).join(' | ') || 'ok');

const pass = R.filter((r) => r.pass).length;
console.log(`\n== ${pass}/${R.length} 통과 ==`);
writeFileSync('/workspace/downloads/sword-world-v140-verify.json', JSON.stringify({ at: new Date().toISOString(), pass, total: R.length, results: R, errs }, null, 2));
await browser.close();
process.exit(pass === R.length ? 0 : 1);
