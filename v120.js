/* ⚔️ 소드 월드 v1.2.0 — 전투 손맛 · 블랙홀 · 결투장 집중 모드 · 얼굴시선 · 기억의 비석 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   · 피격: 진동 [35,25,55] + 화면 가장자리 붉은 비네트 + 카메라 흔들림
   · 데미지 숫자: 적 머리 위에 크게 -48 / ⚡ -120! / GUARD -8 / MISS (적이 여럿이어도 각각)
   · 블랙홀: 반경 내 적을 끌어당기며 틱 피해 → 마지막 대폭발 + 넉백 + 진동
   · 콤보 게이지: 연속 적중 시 위력·이속 버프 / 히트스톱(시각만) / 보스 브레이크 게이지
   · 얼굴시선: 상단 HUD 1탭 버튼(카메라가 꺼져 있으면 함께 켬)
   · 결투·보스·침입: 결투장 집중 모드로 들어가고, 끝나면 평화로운 자유 월드로 복귀
   · 기억의 비석: 마을마다 서정적인 짧은 이야기(장송의 프리렌 감성)
   새 파일·텍스처 없음. 모두 기존 three 도형·색만 써요. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createV120({ THREE, lab, S, village, realms, arena, bestiary, advUI, toast, combo, flash, shakeCanvas, buzz, log }) {
  const $ = (id) => document.getElementById(id);
  const V = {
    floats: [], combo: 0, comboAt: 0, dmgMul: 1, moveMul: 1, hitstop: 0, break: 0, breakAt: 0, breakUntil: 0,
    hole: null, holeT: 0, stele: [], nearStele: null, prevHp: 1, memories: {}, arenaFor: '', t: 0, af: 0,
  };
  const camPos = new THREE.Vector3();
  const proj = new THREE.Vector3();

  /* ═════════════════ 1. 적 머리 위 데미지 숫자 ═════════════════ */
  const pool = V.floats;
  function float(text, x, y, z, cls = '', life = 0.95) {
    const host = $('hm-pops'); if (!host) return;
    let f = pool.find((q) => !q.on);
    if (!f) {
      const el = document.createElement('div');
      el.className = 'pop dmg';
      host.appendChild(el);
      f = { el, on: false };
      pool.push(f);
      if (pool.length > 18) { const old = pool.shift(); old.el.remove(); }
    }
    f.on = true; f.x = x; f.y = y; f.z = z; f.t = 0; f.life = life;
    f.el.className = 'pop dmg ' + cls;
    f.el.innerHTML = '<span>' + String(text) + '</span>';
    f.el.style.transform = 'translate3d(-999px,-999px,0)';
    f.el.classList.remove('go'); void f.el.offsetWidth; f.el.classList.add('go');
  }
  function paintFloats(dt) {
    const cam = lab?.camera; if (!cam) return;
    cam.getWorldPosition(camPos);
    for (const f of V.floats) {
      if (!f.on) continue;
      f.t += dt;
      if (f.t > f.life) { f.on = false; f.el.classList.remove('go'); f.el.style.transform = 'translate3d(-999px,-999px,0)'; continue; }
      proj.set(f.x, f.y + f.t * 1.1, f.z).project(cam);
      if (proj.z > 1) { f.el.style.opacity = '0'; continue; }
      f.el.style.opacity = '1';
      const sx = (proj.x * 0.5 + 0.5) * innerWidth, sy = (-proj.y * 0.5 + 0.5) * innerHeight;
      f.el.style.transform = `translate3d(${sx.toFixed(0)}px, ${sy.toFixed(0)}px, 0)`;
    }
  }

  /* ═════════════════ 2. 피격 손맛 ═════════════════ */
  let hurtT = 0;
  function playerHit(d) {
    const n = Math.max(1, Math.round(d?.dmg || 2));
    buzz([35, 25, 55]);
    const el = $('hm-hurt');
    if (el) { el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
    shakeCanvas(1.1);
    const p = lab?.walker?.feet;
    if (p) float(`-${n * 4}`, p.x, p.y + 1.9, p.z, 'hurt', 0.85);
    hurtT = 0.35;
    if (S.hp !== undefined) { }   // 실제 HP는 realms가 관리해요
  }
  function SfxHit() { }

  /* ═════════════════ 3. 콤보 · 히트스톱 · 브레이크 ═════════════════ */
  function addCombo(n = 1) {
    V.combo += n; V.comboAt = performance.now();
    V.dmgMul = 1 + Math.min(0.5, V.combo * 0.03);
    V.moveMul = 1 + Math.min(0.18, V.combo * 0.012);
    paintCombo();
  }
  function paintCombo() {
    const el = $('hm-combo'); if (!el) return;
    if (V.combo < 2) { el.classList.remove('on'); return; }
    el.classList.add('on');
    el.innerHTML = `⚔️ ${V.combo} COMBO<small>위력 +${Math.round((V.dmgMul - 1) * 100)}% · 이속 +${Math.round((V.moveMul - 1) * 100)}%</small>`;
  }
  function hitstop(ms = 90) { V.hitstop = Math.max(V.hitstop, ms / 1000); }
  function addBreak(n) {
    if (!V.breakUntil && V.break >= 100) return;
    V.break = clamp(V.break + n, 0, 100);
    paintBreak();
    if (V.break >= 100 && !V.breakUntil) {
      V.breakUntil = performance.now() + 2600;
      V.break = 100;
      toast('💥 브레이크! 보스가 휘청여요 · 지금이 기회!', 1800);
      flash(0.9); shakeCanvas(1.4); buzz([40, 30, 70]);
    }
  }
  function paintBreak() {
    const box = $('hm-boss'), bar = $('hm-boss-brk');
    if (!box || !bar) return;
    const on = box.classList.contains('on');
    bar.parentElement.style.opacity = on ? '1' : '0';
    bar.style.transform = `scaleX(${(V.break / 100).toFixed(3)})`;
  }

  /* ═════════════════ 4. 블랙홀 ═════════════════ */
  function makeHole() {
    const g = new THREE.Group(); g.visible = false;
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0x08040f }));
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.055, 5, 40), new THREE.MeshBasicMaterial({ color: 0xc9a2ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.035, 5, 44), new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    r1.rotation.x = Math.PI / 2.6; r2.rotation.x = -Math.PI / 3.1;
    g.add(core, r1, r2);
    lab.scene.add(g);
    return { g, core, r1, r2 };
  }
  function castBlackHole(power = 1, range = 12, tgt = null) {
    const cam = lab?.camera; if (!cam) return;
    let cx, cy, cz;
    if (tgt) { cx = tgt.x; cy = tgt.y; cz = tgt.z; }
    else {
      const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
      const d = Math.max(8, range * 0.8);
      cx = cam.position.x + dir.x * d; cy = cam.position.y + dir.y * d; cz = cam.position.z + dir.z * d;
    }
    cy = (lab.world?.ground ? lab.world.ground(cx, cz) : cy) + 1.4;
    if (!V.hole) V.hole = makeHole();
    const H = V.hole;
    H.g.visible = true; H.g.position.set(cx, cy, cz);
    H.life = 2.3; H.t = 0; H.tick = 0; H.power = clamp(power, 0.4, 1.4);
    H.cx = cx; H.cy = cy; H.cz = cz;
    H.radius = 7.5 + 3.5 * H.power;
    flash(0.55); shakeCanvas(0.9); buzz([20, 40, 20]);
    combo('🕳️ 블랙홀', '끌어당긴다 · 마지막에 터져요', 1600);
    return H;
  }
  function stepHole(dt) {
    const H = V.hole; if (!H || !H.g.visible) return;
    H.t += dt;
    const k = clamp(H.t / 0.35, 0, 1);
    H.g.scale.setScalar(0.5 + k * (1.1 + H.power * 0.5));
    H.r1.rotation.z += dt * 3.4; H.r2.rotation.z -= dt * 2.2;
    H.core.rotation.y += dt * 1.2;
    H.core.material.color.setHex(0x08040f);
    H.tick += dt;
    if (H.tick > 0.22 && H.t < H.life - 0.1) {
      H.tick = 0;
      const dmg = (7 + 9 * H.power) * V.dmgMul;
      try { realms?.pullEnemies?.(H.cx, H.cy, H.cz, H.radius, 2.4, dt); } catch (e) { }
      try { realms?.aoe?.(H.cx, H.cy, H.cz, H.radius, dmg, { pull: 2.2, dt, power: H.power }); } catch (e) { }
      try { village?.pull?.(H.cx, H.cy, H.cz, H.radius + 2, 1.8, dt); } catch (e) { }
      try { village?.blast?.(H.cx, H.cy, H.cz, 5.5 + H.power * 2, 0.3); } catch (e) { }
      try { arena?.pull?.(H.cx, H.cy, H.cz, H.radius + 3, 2.2, dt); } catch (e) { }
      try { S.home?.hitAt?.(H.cx, H.cy, H.cz, H.radius, dmg); } catch (e) { }
    }
    if (H.t >= H.life) {
      // 마지막 대폭발 + 넉백
      H.g.visible = false;
      const p = H.power;
      const dmg = 40 + 55 * p;
      try { realms?.aoe?.(H.cx, H.cy, H.cz, H.radius + 4, dmg * V.dmgMul, { knock: 1.8, guardBreak: true, power: 1.5 }); } catch (e) { }
      try { village?.blast?.(H.cx, H.cy, H.cz, H.radius + 3, 2.6 + p); } catch (e) { }
      try { arena?.blast?.(H.cx, H.cy, H.cz, H.radius + 2, 2.2 + p); } catch (e) { }
      try { S.home?.hitAt?.(H.cx, H.cy, H.cz, H.radius + 3, dmg); } catch (e) { }
      flash(1); shakeCanvas(1.7); buzz([40, 60, 40, 70, 90]);
      float(`⚡ -${Math.round(dmg)}!`, H.cx, H.cy + 1.5, H.cz, 'big', 1.3);
      combo('🕳️ 대폭발!', `${Math.round(dmg)} 피해 · 넉백`, 1500);
      // v1.4.0 — 블랙홀 메쉬·지오메트리를 버리지 않고 다음 시전에 그대로 다시 써요.
      //   (예전엔 시전마다 makeHole()로 3개 메쉬+지오메트리를 새로 만들었고, 그게 쌓여 렉·메모리 낭비가 됐어요.)
      H.g.visible = false;
    }
  }

  /* ═════════════════ 5. 결투장 집중 모드 ═════════════════ */
  function enterArena(mode, who) {
    if (!arena || arena.on) return;
    V.arenaFor = mode || 'duel';
    try { arena.enter(mode, { at: lab.walker.feet, yaw: lab.walker.yaw }); } catch (e) { log?.('아레나 오류 ' + e); }
    const c = arena.centre;
    if (mode === 'duel' && realms?.state?.duel) {
      const n = realms.state.duel.npc;
      const a = Math.atan2(n.x - lab.walker.feet.x, n.z - lab.walker.feet.z) || 0;
      n.x = c.x + Math.sin(a) * 7.5; n.z = c.z + Math.cos(a) * 7.5; n.y = lab.world.ground(n.x, n.z);
    }
    if (mode === 'boss' && village?.state?.boss) {
      const b = village.state.boss;
      b.x = c.x + Math.sin(lab.walker.yaw) * 9; b.z = c.z + Math.cos(lab.walker.yaw) * 9;
    }
    if (mode === 'boss' && realms?.state?.regionBoss) {
      const b = realms.state.regionBoss;
      b.x = c.x + Math.sin(lab.walker.yaw) * 10; b.z = c.z + Math.cos(lab.walker.yaw) * 10; b.y = lab.world.ground(b.x, b.z);
    }
    toast(mode === 'boss' ? '⚔️ 결투장 · 보스와의 집중 대결!' : '⚔️ 결투장 · 집중 모드', 1600);
  }
  function leaveArena() {
    if (!arena?.on) return;
    try { arena.exit(); } catch (e) { }
    V.arenaFor = '';
    V.break = 0; V.breakUntil = 0; paintBreak();
    toast('🌿 평화로운 자유 월드로 돌아왔어요', 1800);
  }

  /* ═════════════════ 6. 사건 연결 ═════════════════ */
  function onEvent(kind, d) {
    try {
      switch (kind) {
        case 'hit': {
          if (d.bossDown) { hitstop(260); leaveArena(); toast('🌿 마을이 평화를 되찾았어요 · 이야기가 다시 흐릅니다', 2400); break; }
          addCombo(1);
          if (d.boss || realms?.state?.duel) addBreak(d.dmg);
          float(`-${Math.round(d.dmg)}`, d.x, d.y + 0.3, d.z, d.boss ? 'boss' : '', 0.95);
          if (d.dmg >= 45) { float('CRIT!', d.x, d.y + 0.9, d.z, 'crit', 0.8); hitstop(70); }
          if (d.power > 0.8) buzz(26);
          break;
        }
        case 'guard': {
          addCombo(0);
          float(`GUARD -${Math.round(d.dmg)}`, d.x, d.y + 0.3, d.z, 'guard', 0.9);
          buzz(12);
          break;
        }
        case 'miss': float('MISS', d.x, d.y + 0.3, d.z, 'miss', 0.8); break;
        case 'kill': hitstop(d.boss ? 220 : 110); flash(d.boss ? 0.9 : 0.35); if (d.boss) addBreak(25); break;
        case 'hurt': playerHit({ dmg: d.n }); break;
        case 'playerHit': playerHit({ dmg: d.dmg }); break;
        case 'bossSpawn': enterArena('boss', d.name); if (d.line) combo(`${d.em || '👑'} ${d.name}`, d.line, 3600); break;
        case 'bossDown': hitstop(260); leaveArena(); toast('🌿 이야기가 다시 흐르기 시작해요', 2200); break;
        case 'duel':
          if (d.phase === 'start') { enterArena('duel', d.name); combo(`⚔️ ${d.name}`, '결투장 · 집중 모드', 1800); }
          else if (d.phase === 'win' || d.phase === 'lose') {
            leaveArena();
            if (d.phase === 'win') { try { S.home?.addVillager?.(); } catch (e) { } }
          }
          break;
        case 'down': leaveArena(); break;
        case 'block': case 'dodge': buzz(10); break;
      }
    } catch (e) { }
  }

  /* ═════════════════ 7. 기억의 비석 (장송의 프리렌 감성) ═════════════════ */
  const MEM = {
    plains: { t: '바람에 남은 이름', em: '🌿', text: '오래전 이 초원을 지킨 마법사는, 마지막 마법을 쓰고 나서 이렇게 말했다고 한다.\n\n"이 바람이 내 이름을 지워도, 바람은 계속 불 거야."\n\n지금도 초원의 풀은 그가 남긴 발자국 위에서 자란다. 이름은 잊혔지만, 길은 남았다.' },
    snow: { t: '눈 속에 묻힌 약속', em: '❄️', text: '눈이 내리면 이곳 사람들은 선돌 앞에 서서 아무 말도 하지 않는다.\n\n오래전, 돌아오지 못한 여행자와 그를 기다린 사람이 여기서 약속했다. "다음 눈이 올 때까지 기다릴게."\n\n그 눈은 백 년째 오고 있고, 약속은 아직 살아 있다.' },
    garden: { t: '시들지 않는 기억', em: '💧', text: '유리 온실의 정원사는 꽃을 한 번도 꺾지 않았다.\n\n"꽃은 보는 사람이 있어야 피는 거야. 내가 잊으면, 이 정원도 함께 잊혀."\n\n그가 떠난 뒤에도 온실의 계절은 저절로 바뀐다. 누군가 아직 보고 있기 때문이다.' },
    dusk: { t: '황혼 속에 멈춘 노래', em: '🌅', text: '탑의 종은 해가 지는 순간에만 울린다.\n\n항해자는 별을 읽다가 그 노래를 들었고, 노래는 별을 잃은 이의 이름을 부르고 있었다.\n\n오늘도 황혼이 오면, 멈춘 탑에서 아주 작은 소리가 새어 나온다.' },
    citadel: { t: '이름을 남기지 않은 왕', em: '🏰', text: '가장 강한 왕은 자기 이름을 새기지 말라고 했다.\n\n"이곳을 지키는 건 내가 아니라, 지키기로 한 마음이다."\n\n그래서 성채의 벽에는 이름 대신 칼자국만 남았다. 지금도 밤이면 그 흉터가 별처럼 빛난다.' },
  };
  function buildSteles() {
    if (!realms?.regions || V.stele.length) return;
    const geo = new THREE.IcosahedronGeometry(0.55, 0);
    const mat = new THREE.MeshLambertMaterial({ color: 0x8a8276 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const r of realms.regions) {
      if (!r || !MEM[r.id]) continue;
      const x = r.x + 7, z = r.z + 5;
      const y = lab.world.ground(x, z);
      const g = new THREE.Group();
      const rock = new THREE.Mesh(geo, mat); rock.scale.set(0.9, 1.5, 0.75); rock.position.y = 0.9;
      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 5, 18), glowMat); cap.position.y = 1.8; cap.rotation.x = Math.PI / 2;
      g.add(rock, cap);
      g.position.set(x, y, z);
      g.rotation.y = r.x * 0.01;
      lab.scene.add(g);
      V.stele.push({ id: r.id, g, ring: cap, x, z, y });
    }
  }
  function nearestStele() {
    const p = lab?.walker?.feet; if (!p) return null;
    let best = null, bd = 3.4;
    for (const s of V.stele) {
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  function openMemory(s) {
    const m = MEM[s.id]; if (!m) return;
    const box = $('hm-memory'), tt = $('hm-memory-t'), tx = $('hm-memory-text'), em = $('hm-memory-em');
    if (!box || !tt || !tx) return;
    tt.textContent = m.t; tx.textContent = m.text; if (em) em.textContent = m.em;
    box.classList.add('on');
    V.memories[s.id] = 1;
    try { if (realms?.stats) { realms.stats.memories = V.memories; realms.save?.(); } } catch (e) { }
    buzz(12);
  }

  /* ═════════════════ 8. 얼굴시선 1탭 버튼 ═════════════════ */
  function bindFace() {
    const b = $('hm-face-btn'); if (!b) return;
    const paint = () => {
      const on = !!S.face?.on;
      b.classList.toggle('on', on);
      b.textContent = '👁️';
      b.title = on ? '얼굴시선 켜짐 · 눌러서 끄기' : '얼굴시선 켜기 (카메라도 함께)';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const maybe = async () => {
        if (S.face?.on) { S.__toggleFace?.(); paint(); return; }
        if (!S.cam) {
          toast('📷 카메라를 켜고 얼굴 시선을 준비할게요', 1500);
          try { S.__startCam?.(); } catch (err) { }
          // 카메라가 켜질 때까지 짧게 기다린 뒤 얼굴을 켜요(추론 일꾼 초기화를 기다리지 않게)
          for (let i = 0; i < 40 && !S.cam; i++) await new Promise((r) => setTimeout(r, 150));
          if (!S.cam) {
            // 아직 카메라가 준비 중이면 20초까지 지켜보다가 켜지면 얼굴시선을 이어서 켜요
            let n = 0;
            const wait = setInterval(() => {
              n++;
              if (S.cam) { clearInterval(wait); try { S.__startFace?.(true); } catch (e) { } paint(); }
              else if (n > 80) clearInterval(wait);
            }, 250);
          }
        }
        if (S.cam) { try { S.__startFace?.(true); } catch (err) { } }
        paint();
        if (S.face?.on) toast('👁️ 얼굴시선 켬 · 고개를 돌리면 시야가 따라가요', 1900);
        else if (!S.cam) toast('카메라를 켜지 못했어요 · 🤙 손 시선을 써 주세요', 2200);
        else toast('👁️ 얼굴 모델을 준비하는 중이에요 · 잠깐만', 1800);
      };
      maybe();
    });
    paint();
    V.facePaint = paint;
  }

  /* ═════════════════ 9. 프레임 ═════════════════ */
  const MODELS = {
    plains: ['fox', 'boar'], snow: ['deer', 'elk'], garden: ['rabbit', 'frog'],
    dusk: ['heron', 'owl'], citadel: ['troll', 'elk'],
  };
  function dtScale(dt) {
    if (V.hitstop <= 0) return dt;
    V.hitstop = Math.max(0, V.hitstop - dt);
    return dt * 0.22;                 // 히트스톱: 세계 연출만 잠깐 느려지고, 내 이동은 그대로
  }
  function update(dt) {
    V.t += dt;
    stepHole(dt);
    paintFloats(dt);
    // 지역별 진짜 모델을 미리 불러 두기 (처음 한 번만)
    const reg = realms?.state?.active || '';
    if (reg && reg !== V.modelReg) {
      V.modelReg = reg;
      const r = realms?.regions?.find((q) => q.id === reg);
      const list = [...(MODELS[reg] || [])];
      if (r?.boss?.model) list.push(r.boss.model);
      try { bestiary?.preload?.(list.filter(Boolean)); } catch (e) { }
    }
    // 콤보 유지 시간
    if (V.combo && performance.now() - V.comboAt > 2600) { V.combo = 0; V.dmgMul = 1; V.moveMul = 1; paintCombo(); }
    // 브레이크 버프 종료
    if (V.breakUntil && performance.now() > V.breakUntil) { V.breakUntil = 0; V.break = 0; paintBreak(); }
    // 비석 가까이 → 버튼
    if (V.t - (V.steleAt || 0) > 0.25) {
      V.steleAt = V.t;
      if (!V.stele.length) buildSteles();
      const s = nearestStele();
      const btn = $('hm-memory-btn');
      if (btn) {
        btn.classList.toggle('on', !!s);
        if (s) btn.innerHTML = `🕯 ${MEM[s.id].em} 기억 읽기 · ${MEM[s.id].t}`;
      }
      V.nearStele = s;
    }
    for (const s of V.stele) if (s.ring) s.ring.rotation.z = V.t * 0.6;
    // 피격 비네트
    if (hurtT > 0) hurtT = Math.max(0, hurtT - dt);
    // 보스 체력줄 아래 브레이크 게이지
    if (V.t - (V.brkAt || 0) > 0.3) { V.brkAt = V.t; paintBreak(); }
    if (V.facePaint && V.t - (V.fpAt || 0) > 0.8) { V.fpAt = V.t; V.facePaint(); }
  }

  function bindMemory() {
    $('hm-memory-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (V.nearStele) openMemory(V.nearStele); });
    $('hm-memory-x')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); $('hm-memory')?.classList.remove('on'); });
    $('hm-memory')?.addEventListener('pointerdown', (e) => { if (e.target === $('hm-memory')) $('hm-memory').classList.remove('on'); });
  }

  function bind() {
    bindFace(); bindMemory();
    try { V.memories = realms?.stats?.memories || {}; } catch (e) { }
  }

  return {
    bind, update, onEvent, dtScale, castBlackHole, playerHit, float, addCombo, hitstop,
    enterArena, leaveArena, openMemory,
    get combo() { return V.combo; },
    get dmgMul() { return V.dmgMul * (performance.now() < V.breakUntil ? 1.5 : 1); },
    get moveMul() { return V.moveMul; },
    get break() { return V.break; },
    get inArena() { return !!arena?.on; },
    get steleNear() { return V.nearStele ? V.nearStele.id : ''; },
    steleList: () => V.stele.map((s) => ({ id: s.id, x: +s.x.toFixed(1), z: +s.z.toFixed(1) })),
    get debug() { return { combo: V.combo, dmgMul: +this.dmgMul.toFixed(2), break: Math.round(V.break), arena: !!arena?.on, arenaMode: arena?.mode || '', floats: V.floats.filter((f) => f.on).length, hole: !!V.hole, stele: this.steleNear }; },
  };
}
