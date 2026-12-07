/* ⚔️ 소드 월드 v1.2.0 — 나의 마을 '구름 마을' 짓기 · 주민 · 침입 방어전 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   · 건물 5종(여행자의 집 · 마법 탑 · 대장간 · 꽃 정원 · 수호 결계석)을 골드로 하나씩 세워요.
   · 건물을 세우거나 다른 마을의 장을 마치면 주민(진짜 VRM 사람)이 한 명씩 합류해 걸어 다녀요.
   · 가끔(또는 패널의 경보 버튼) 적이 침입하면 **결투장 집중 모드**에서 막아내고 번영도를 얻어요.
   저장: realms의 sword.save.v2 (stats.home)에 함께 저장돼요.
   무게: 건물은 상자·원기둥 몇 개(합계 3천 삼각형 이하), 주민은 VRM 복제(머리카락 숨김), 침입자는 실제 GLB. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const BUILDINGS = [
  { id: 'house', name: '여행자의 집', em: '🏠', cost: 60, desc: '돌아온 여행자가 쉬어 가는 작은 집. 주민 +1', u: -18, v: -15 },
  { id: 'tower', name: '마법 탑', em: '🗼', cost: 120, desc: '스킬 쿨타임이 조금 짧아져요(-8%). 주민 +1', u: 22, v: -17 },
  { id: 'forge', name: '대장간', em: '🔨', cost: 160, desc: '공격력 +8%. 주민 +1', u: 20, v: 18 },
  { id: 'garden', name: '꽃 정원', em: '🌷', cost: 90, desc: '마을 번영 +10 · 주민 +1', u: -21, v: 16 },
  { id: 'seal', name: '수호 결계석', em: '💠', cost: 220, desc: '침입 방어 보상 2배 · 번영 +15', u: 2, v: -26 },
];

export function createHome({ THREE, scene, lab, S, village, realms, arena, bestiary, world, toast, combo, flash, buzz }) {
  const $ = (id) => document.getElementById(id);
  const H = {
    group: null, built: {}, villagers: [], inv: [], invOn: false, prosperity: 0, t: 0, alertAt: 0,
    nextRaid: 240, vrmTry: 0, cx: 0, cz: 0, hp: 0,
  };
  const gY = (x, z) => { const y = world?.ground ? world.ground(x, z) : 0; return Number.isFinite(y) ? y : 0; };
  const state = () => {
    if (!realms?.stats) return H.fallback || (H.fallback = { home: { built: {}, villagers: 0, prosperity: 0, invasions: 0 } });
    if (!realms.stats.home || typeof realms.stats.home !== 'object') realms.stats.home = { built: {}, villagers: 0, prosperity: 0, invasions: 0 };
    const h = realms.stats.home;
    if (!h.built) h.built = {};
    if (!Number.isFinite(h.prosperity)) h.prosperity = 0;
    if (!Number.isFinite(h.villagers)) h.villagers = 0;
    if (!Number.isFinite(h.invasions)) h.invasions = 0;
    return realms.stats;
  };

  /* ── 재질·도형(건물: 건축물이라 상자·원기둥 사용, 캐릭터 아님) ── */
  const MAT = {
    wall: new THREE.MeshLambertMaterial({ color: 0xe8ddc8 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x8a6848 }),
    roof: new THREE.MeshLambertMaterial({ color: 0x9a4f42 }),
    stone: new THREE.MeshLambertMaterial({ color: 0xb8b0a0 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
    leaf: new THREE.MeshLambertMaterial({ color: 0x6f9a5a }),
    petal: new THREE.MeshLambertMaterial({ color: 0xe89ab0 }),
    gold: new THREE.MeshBasicMaterial({ color: 0xffd070 }),
  };
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sph: new THREE.SphereGeometry(1, 8, 6),
  };
  function bx(g, m, sx, sy, sz, x, y, z, ry = 0) {
    const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = false; return o;
  }

  /* ── 건물 짓기 ── */
  function buildHouse(px, py, pz) {
    const g = new THREE.Group();
    g.add(bx(G.box, MAT.wall, 3.2, 2.0, 2.8, 0, 1.0, 0));
    const roof = bx(G.cone, MAT.roof, 2.5, 1.3, 2.2, 0, 2.6, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
    g.add(bx(G.box, MAT.wood, 0.8, 1.4, 0.1, 0, 0.7, 1.42));
    g.add(bx(G.box, MAT.wood, 0.5, 0.5, 0.5, 1.0, 1.7, 0.6));
    return g;
  }
  function buildTower(px, py, pz) {
    const g = new THREE.Group();
    g.add(bx(G.cyl, MAT.stone, 1.35, 5.2, 1.35, 0, 2.6, 0));
    g.add(bx(G.cyl, MAT.stone, 1.7, 0.4, 1.7, 0, 5.3, 0));
    g.add(bx(G.cone, MAT.glow, 1.2, 1.8, 1.2, 0, 6.3, 0));
    g.add(bx(G.sph, MAT.glow, 0.32, 0.32, 0.32, 0, 7.4, 0));
    return g;
  }
  function buildForge(px, py, pz) {
    const g = new THREE.Group();
    g.add(bx(G.box, MAT.stone, 3.0, 1.8, 2.6, 0, 0.9, 0));
    g.add(bx(G.box, MAT.roof, 3.2, 0.3, 2.8, 0, 1.9, 0));
    g.add(bx(G.cyl, MAT.wood, 0.3, 2.6, 0.3, 1.0, 2.4, -0.8));
    g.add(bx(G.box, MAT.gold, 0.9, 0.5, 0.2, 0, 0.7, 1.32));
    return g;
  }
  function buildGarden(px, py, pz) {
    const g = new THREE.Group();
    g.add(bx(G.cyl, MAT.leaf, 2.8, 0.25, 2.8, 0, 0.12, 0));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, r = 1.1 + (i % 3) * 0.45;
      g.add(bx(G.sph, i % 2 ? MAT.petal : MAT.gold, 0.16, 0.16, 0.16, Math.cos(a) * r, 0.35, Math.sin(a) * r));
    }
    g.add(bx(G.cyl, MAT.wood, 0.12, 1.1, 0.12, 1.6, 0.6, 1.4));
    g.add(bx(G.sph, MAT.leaf, 0.5, 0.45, 0.5, 1.6, 1.3, 1.4));
    return g;
  }
  function buildSeal(px, py, pz) {
    const g = new THREE.Group();
    const base = bx(G.cyl, MAT.stone, 1.1, 0.5, 1.1, 0, 0.25, 0); g.add(base);
    const cry = bx(G.sph, MAT.glow, 0.55, 1.3, 0.55, 0, 1.5, 0); g.add(cry);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 5, 20), MAT.glow);
    ring.position.y = 1.1; ring.rotation.x = Math.PI / 2; g.add(ring);
    g.userData.ring = ring;
    return g;
  }
  const MAKERS = { house: buildHouse, tower: buildTower, forge: buildForge, garden: buildGarden, seal: buildSeal };

  function ensureGroup() {
    if (H.group) return H.group;
    const c = village?.centre || { x: 0, z: 0 };
    H.cx = c.x; H.cz = c.z;
    H.group = new THREE.Group(); H.group.name = 'grum-home';
    scene.add(H.group);
    return H.group;
  }

  function placeBuilding(def, silent) {
    const g = ensureGroup();
    if (H.built[def.id]) return false;
    const x = H.cx + def.u, z = H.cz + def.v, y = gY(x, z);
    const m = MAKERS[def.id]();
    m.position.set(x, y, z);
    m.rotation.y = Math.atan2(H.cx - x, H.cz - z);
    g.add(m);
    H.built[def.id] = { m, x, y, z };
    try { const st2 = state(); if (def.id === 'garden') st2.home.prosperity = clamp((st2.home.prosperity || 0) + 10, 0, 100); if (def.id === 'forge') realms?.save?.(); } catch (e) { }
    if (!silent) {
      flash(0.45); buzz([18, 30, 18]);
      toast(`${def.em} ${def.name}을(를) 세웠어요! ${def.desc}`, 2600);
      addVillager(def);
    }
    return true;
  }

  /* ── 주민: 진짜 3D 사람 모델(Wyrdholm의 wanderer, CC0) ──
     VRM 복제는 뼈·셰이더가 무거워서, 1메시 사람 모델을 종당 한 번만 불러와 복제해요. */
  async function addVillager(def) {
    const st = state();
    if (H.villagers.length >= 3) return;
    if (!bestiary) return;
    try {
      if (!bestiary.ready.includes('villager')) await bestiary.load('villager');
      const tintCol = [0x8fb8e8, 0xc8a0e0, 0x9fd8b0][H.villagers.length % 3];
      const a = await bestiary.take('villager', { h: 1.62 + (H.villagers.length % 2) * 0.06, tint: tintCol });
      if (!a) return;
      const a0 = (H.villagers.length / 3) * TAU;
      const px = H.cx + Math.cos(a0) * (5.5 + H.villagers.length), pz = H.cz + Math.sin(a0) * (5.5 + H.villagers.length);
      a.holder.position.set(px, gY(px, pz), pz);
      H.villagers.push({ actor: a, g: a.holder, x: px, z: pz, a: a0, sp: 0.09 + Math.random() * 0.05, r: 5.5 + H.villagers.length, ph: Math.random() * TAU, name: def?.name || '주민' });
      st.home.villagers = H.villagers.length;
    } catch (e) { }
  }

  function stepVillagers(dt) {
    const p = lab?.walker?.feet;
    for (const v of H.villagers) {
      v.a += v.sp * dt;
      v.x = H.cx + Math.cos(v.a) * v.r; v.z = H.cz + Math.sin(v.a) * v.r;
      const y = gY(v.x, v.z);
      const dx = H.cx - v.x, dz = H.cz - v.z;
      try { bestiary?.pose?.(v.actor, v.x, y, v.z, Math.atan2(dx, dz), 'walk'); } catch (e) { }
      if (p) v.g.visible = Math.hypot(p.x - v.x, p.z - v.z) < 55;
    }
  }

  /* ── 침입 방어전 ── */
  function spawnInvader(boss) {
    const a = Math.random() * TAU, r = 10 + Math.random() * 3;
    const x = H.cx + Math.cos(a) * r, z = H.cz + Math.sin(a) * r;
    const model = bestiary?.take(boss ? 'troll' : 'owl', { shadow: true, h: boss ? 3.2 : 1.2, tint: boss ? 0x7a4a8a : 0x5a4a8a });
    const inv = { x, z, y: gY(x, z), hp: boss ? 160 : 55, max: boss ? 160 : 55, boss: !!boss, model, atk: 0, at: 0, ph: Math.random() * 10 };
    H.inv.push(inv);
    return inv;
  }
  function startRaid(silent) {
    if (H.invOn) return false;
    if (!arena) return false;
    ensureGroup();
    H.invOn = true; H.hp = 100;
    for (const m of H.villagers) m.g.visible = false;
    for (const id in H.built) H.built[id].m.visible = false;
    try { arena.enter('raid', { at: lab.walker.feet, yaw: lab.walker.yaw }); } catch (e) { }
    // 침입자는 결투장(플레이어 앞)을 둘러싸고 나타나요 — 마을 중심과 별도로 기억
    H.baseC = { x: H.cx, z: H.cz };
    try { const c = arena.centre; H.cx = c.x; H.cz = c.z; } catch (e) { }
    H.raidT = 0; H.wave = 0;
    for (let i = 0; i < 3; i++) spawnInvader(false);
    if (!silent) { flash(0.7); buzz([30, 40, 30]); toast('⚠️ 구름 마을에 그림자가 침입했어요! 지켜 주세요', 2400); }
    return true;
  }
  function endRaid(win) {
    H.invOn = false;
    for (const inv of H.inv) { if (inv.model) bestiary?.give(inv.model); }
    H.inv.length = 0;
    if (H.baseC) { H.cx = H.baseC.x; H.cz = H.baseC.z; H.baseC = null; }
    for (const m of H.villagers) m.g.visible = true;
    for (const id in H.built) H.built[id].m.visible = true;
    try { arena?.exit(); } catch (e) { }
    if (win) {
      const st = state();
      const seal = !!H.built.seal;
      st.home.prosperity = clamp((st.home.prosperity || 0) + (seal ? 10 : 5), 0, 100);
      st.home.invasions = (st.home.invasions || 0) + 1;
      const gold = seal ? 60 : 30;
      realms?.addGold?.(gold);
      realms?.save?.();
      flash(0.5);
      toast(`🛡️ 마을을 지켰어요! 번영 +${seal ? 10 : 5} · 🪙 +${gold}`, 2600);
    }
    paint();
  }
  function hitAt(x, y, z, r, dmg) {
    if (!H.invOn) return 0;
    let n = 0;
    for (const inv of H.inv) {
      if (inv.hp <= 0) continue;
      const d = Math.hypot(inv.x - x, inv.z - z);
      if (d > r + 1) continue;
      inv.hp -= dmg; n++;
      try { S.v120?.float?.(`-${Math.round(dmg)}`, inv.x, inv.y + (inv.boss ? 2.2 : 0.9), inv.z, inv.boss ? 'boss' : '', 0.9); } catch (e) { }
      if (inv.hp <= 0) {
        bestiary?.give(inv.model); inv.model = null;
        flash(0.3); buzz([20, 30, 20]);
        if (inv.boss) toast('👑 침입자의 두목을 쓰러뜨렸어요!', 1800);
      }
    }
    if (n && H.inv.every((i) => i.hp <= 0)) setTimeout(() => endRaid(true), 500);
    return n;
  }
  function stepInvaders(dt) {
    if (!H.invOn) return;
    H.raidT += dt;
    const p = lab.walker.feet;
    let live = 0;
    for (const inv of H.inv) {
      if (inv.hp <= 0) { if (inv.model) inv.model.holder.visible = false; continue; }
      live++;
      const dx = p.x - inv.x, dz = p.z - inv.z, d = Math.hypot(dx, dz) || 1;
      const sp = inv.boss ? 1.4 : 2.0;
      if (d > 2.4) { inv.x += dx / d * sp * dt; inv.z += dz / d * sp * dt; }
      inv.y = gY(inv.x, inv.z);
      if (inv.model) bestiary?.pose(inv.model, inv.x, inv.y, inv.z, Math.atan2(dx, dz), d > 2.8 ? 'run' : 'idle');
      inv.at -= dt;
      if (d < 3.0 && inv.at <= 0) {
        inv.at = 2.2; H.hp = Math.max(0, H.hp - (inv.boss ? 12 : 6));
        try { S.v120?.playerHit?.({ dmg: inv.boss ? 6 : 3, x: inv.x, y: inv.y, z: inv.z }); } catch (e) { }
        if (H.hp <= 0) { endRaid(false); toast('😵 마을이 흔들렸어요 · 다시 도전할 수 있어요', 2200); return; }
      }
    }
    if (!live) { endRaid(true); return; }
    // 2번째 웨이브: 두목
    if (H.wave === 0 && H.inv.filter((i) => i.hp > 0).length <= 1) { H.wave = 1; spawnInvader(true); toast('👑 침입자의 두목이 나타났어요!', 1800); }
    // 가끔 자동 침입
    if (!H.invOn) return;
  }

  /* ── 패널 ── */
  function paint() {
    const st = state().home;
    const gold = realms?.stats?.gold ?? 0;
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('hm-home-gold', `🪙 ${gold}`);
    set('hm-home-pros', `✨ 번영 ${Math.round(st.prosperity || 0)}`);
    set('hm-home-folk', `👥 주민 ${H.villagers.length}명`);
    const list = $('hm-home-list');
    if (list) {
      list.innerHTML = '';
      for (const b of BUILDINGS) {
        const built = !!H.built[b.id];
        const row = document.createElement('div'); row.className = 'row' + (built ? ' built' : '');
        row.innerHTML = `<b>${b.em}</b><span class="nm">${b.name}<small>${b.desc}</small></span>`;
        const btn = document.createElement('button');
        btn.textContent = built ? '완공' : `🪙 ${b.cost}`;
        btn.disabled = built || gold < b.cost;
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault(); e.stopPropagation();
          if (built) return;
          const s = state();
          if ((s.gold | 0) < b.cost) { toast('🪙 골드가 모자라요 · 사냥·대결로 모아 보세요', 1600); return; }
          s.gold = Math.max(0, (s.gold | 0) - b.cost);
          realms?.save?.();
          placeBuilding(b);
          paint();
        });
        row.appendChild(btn);
        list.appendChild(row);
      }
    }
    const raidBtn = $('hm-home-raid');
    if (raidBtn) raidBtn.textContent = H.invOn ? '⚔️ 방어전 진행 중…' : '⚠️ 침입 방어전 시작';
  }
  function open() { paint(); $('hm-home')?.classList.add('on'); }
  function close() { $('hm-home')?.classList.remove('on'); }
  /** 검사/빠른 짓기: 골드만 있으면 바로 세워요 */
  function buildById(id) {
    const b = BUILDINGS.find((x) => x.id === id);
    if (!b || H.built[id]) return false;
    const st = state();
    if ((st.gold | 0) < b.cost) return false;
    st.gold = Math.max(0, (st.gold | 0) - b.cost);
    realms?.save?.();
    placeBuilding(b);
    paint();
    return true;
  }

  function bind() {
    $('hm-home-close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
    $('hm-home')?.addEventListener('pointerdown', (e) => { if (e.target === $('hm-home')) close(); });
    $('hm-home-raid')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!H.invOn) { close(); startRaid(false); } });
    // 저장된 건물 복원
    const st = state();
    setTimeout(() => {
      ensureGroup();
      for (const b of BUILDINGS) if (st.home?.built?.[b.id]) placeBuilding(b, true);
      for (const id in st.home?.built || {}) if (!H.built[id]) { const b = BUILDINGS.find((x) => x.id === id); if (b) placeBuilding(b, true); }
      for (let i = 0; i < clamp(st.home?.villagers || 0, 0, 3); i++) addVillager(null);
      paint();
    }, 2500);
    // VRM 준비 후 대기 주민 합류
    const tryFolk = setInterval(() => {
      if (H.pendingVillager && S.chars?.state?.ready && H.villagers.length < 3) { const n = H.pendingVillager; H.pendingVillager = 0; for (let i = 0; i < n; i++) addVillager(null); }
      if (H.group && st.home) paint();
    }, 3000);
    H.tryFolk = tryFolk;
  }

  function update(dt) {
    H.t += dt;
    if (!H.group) return;
    stepVillagers(dt);
    stepInvaders(dt);
    // 결계석 룬 회전
    const s = H.built.seal; if (s?.m?.userData?.ring) s.m.userData.ring.rotation.z += dt * 0.8;
    // 가끔 침입 경보 (5분마다 한 번, 자유 월드일 때만)
    if (!H.invOn && arena && !arena.on && H.t > H.nextRaid && H.villagers.length >= 1) {
      H.nextRaid = H.t + 300;
      toast('⚠️ 먼 곳에서 그림자가 몰려와요 · 🏡 내 마을에서 방어전을 준비하세요', 3200);
      buzz([20, 40, 20]);
    }
  }

  return {
    bind, update, open, close, paint, startRaid, endRaid, hitAt, addVillager, buildById,
    attackAll: (dmg = 300) => { let n = 0; for (const inv of H.inv) { if (inv.hp > 0) { inv.hp -= dmg; n++; if (inv.model) { bestiary?.give(inv.model); inv.model = null; } } } if (n && H.inv.every((i) => i.hp <= 0)) setTimeout(() => endRaid(true), 400); return n; },
    get on() { return H.invOn; },
    get villagers() { return H.villagers.length; },
    get built() { return { ...H.built, ...(state().home?.built || {}) }; },
    get prosperity() { return state().home?.prosperity || 0; },
    get towerCd() { return (H.built.tower || state().home?.built?.tower) ? 0.92 : 1; },
    get raidHp() { return H.hp; },
    get debug() { return { villagers: H.villagers.length, built: Object.keys(H.built), invOn: H.invOn, invaders: H.inv.filter((i) => i.hp > 0).length, prosperity: state().home?.prosperity || 0, raidHp: H.hp }; },
  };
}
