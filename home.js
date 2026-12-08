/* ⚔️ 소드 월드 v1.3.0 — 내 마을 '구름 마을' : 마을을 키우고 요괴 침입을 막는 거점 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   v1.3.0의 정체성: **내 마을 수호 & 성장 액션**
     1) 내 마을 거점 — 시작 지점이 곧 나의 마을. 집·치유의 샘은 처음부터 서 있고,
        마법 탑·대장간·꽃 정원·방어 성벽·수호 결계석은 골드로 세워요. 주민이 돌아다녀요.
        마을 Lv · 번영도 · 성벽 HP가 HUD 한 줄에 보여요.
     2) 필드 사냥 — 마을 밖 초원에서 요괴를 잡아 골드·마력·스킬을 모아요.
     3) 침입 방어 — 요괴들이 **마을을 향해** 몰려와요. 마을 안에서 손 마법으로 막아내면
        큰 보상 + 번영 + 주민 합류. (v1.2.x의 '결투장 집중 모드'는 쓰지 않아요 — 마을이 그대로 보여요.)
   무게: 건물은 상자·원기둥 몇 개, 주민은 1메시 wanderer 복제, 침입자는 실제 GLB. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const BUILDINGS = [
  { id: 'house', name: '여행자의 집', em: '🏠', cost: 60, starter: true, desc: '돌아온 여행자가 쉬어 가는 작은 집 · 주민 +1', u: -17, v: -13 },
  { id: 'spring', name: '치유의 샘', em: '⛲', cost: 120, starter: true, desc: '마을 안에 있으면 HP가 천천히 회복 · 번영 +8', u: 15, v: -10 },
  { id: 'garden', name: '꽃 정원', em: '🌷', cost: 90, desc: '마을 번영 +10 · 주민 +1', u: -20, v: 15 },
  { id: 'tower', name: '마법 탑', em: '🗼', cost: 120, desc: '스킬 쿨타임 -8% · 주민 +1', u: 21, v: -16 },
  { id: 'forge', name: '대장간', em: '🔨', cost: 160, desc: '공격력 +8% · 주민 +1', u: 19, v: 17 },
  { id: 'wall', name: '방어 성벽', em: '🧱', cost: 200, desc: '성벽 HP +40 · 침입 방어 보상 1.5배', u: 0, v: 0 },
  { id: 'seal', name: '수호 결계석', em: '💠', cost: 220, desc: '성벽 HP +20 · 방어 보상 2배 · 번영 +15', u: 2, v: -24 },
];

export function createHome({ THREE, scene, lab, S, village, realms, arena, bestiary, world, toast, combo, flash, buzz }) {
  const $ = (id) => document.getElementById(id);
  const H = {
    group: null, built: {}, villagers: [], inv: [], invOn: false, prosperity: 0, t: 0, alertAt: 0,
    nextRaid: 240, vrmTry: 0, cx: 0, cz: 0, hp: 0, wallMax: 60, raidT: 0, wave: 0, alert: false, alertT: 0,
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
    water: new THREE.MeshLambertMaterial({ color: 0x8fd3f0, transparent: true, opacity: 0.78 }),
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
  function buildHouse() {
    const g = new THREE.Group();
    g.add(bx(G.box, MAT.wall, 3.2, 2.0, 2.8, 0, 1.0, 0));
    const roof = bx(G.cone, MAT.roof, 2.5, 1.3, 2.2, 0, 2.6, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
    g.add(bx(G.box, MAT.wood, 0.8, 1.4, 0.1, 0, 0.7, 1.42));
    g.add(bx(G.box, MAT.wood, 0.5, 0.5, 0.5, 1.0, 1.7, 0.6));
    return g;
  }
  function buildSpring() {
    const g = new THREE.Group();
    g.add(bx(G.cyl, MAT.stone, 1.7, 0.55, 1.7, 0, 0.27, 0));
    g.add(bx(G.cyl, MAT.water, 1.35, 0.5, 1.35, 0, 0.28, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      g.add(bx(G.box, MAT.stone, 0.34, 0.7, 0.34, Math.cos(a) * 1.6, 0.35, Math.sin(a) * 1.6, -a));
    }
    // 샘에서 솟는 빛기둥 — 마을에서 HP를 회복시키는 표시
    const beam = bx(G.cyl, MAT.glow, 0.5, 5.2, 0.5, 0, 2.8, 0);
    beam.material = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
    g.add(beam);
    g.userData.beam = beam;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.7, r = 0.7 + (i % 2) * 0.5;
      g.add(bx(G.sph, MAT.glow, 0.12, 0.12, 0.12, Math.cos(a) * r, 0.9 + i * 0.35, Math.sin(a) * r));
    }
    return g;
  }
  function buildTower() {
    const g = new THREE.Group();
    g.add(bx(G.cyl, MAT.stone, 1.35, 5.2, 1.35, 0, 2.6, 0));
    g.add(bx(G.cyl, MAT.stone, 1.7, 0.4, 1.7, 0, 5.3, 0));
    g.add(bx(G.cone, MAT.glow, 1.2, 1.8, 1.2, 0, 6.3, 0));
    g.add(bx(G.sph, MAT.glow, 0.32, 0.32, 0.32, 0, 7.4, 0));
    return g;
  }
  function buildForge() {
    const g = new THREE.Group();
    g.add(bx(G.box, MAT.stone, 3.0, 1.8, 2.6, 0, 0.9, 0));
    g.add(bx(G.box, MAT.roof, 3.2, 0.3, 2.8, 0, 1.9, 0));
    g.add(bx(G.cyl, MAT.wood, 0.3, 2.6, 0.3, 1.0, 2.4, -0.8));
    g.add(bx(G.box, MAT.gold, 0.9, 0.5, 0.2, 0, 0.7, 1.32));
    return g;
  }
  function buildGarden() {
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
  function buildSeal() {
    const g = new THREE.Group();
    const base = bx(G.cyl, MAT.stone, 1.1, 0.5, 1.1, 0, 0.25, 0); g.add(base);
    const cry = bx(G.sph, MAT.glow, 0.55, 1.3, 0.55, 0, 1.5, 0); g.add(cry);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 5, 20), MAT.glow);
    ring.position.y = 1.1; ring.rotation.x = Math.PI / 2; g.add(ring);
    g.userData.ring = ring;
    return g;
  }
  /** 방어 성벽 — 마을을 감싸는 낮은 돌담 조각들(문이 트인 채) + 망대 4개 */
  function buildWall() {
    const g = new THREE.Group();
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      const x = Math.cos(a) * 13.5, z = Math.sin(a) * 13.5;
      const seg = bx(G.box, MAT.stone, 4.2, 1.5, 0.7, x, 0.75, z, -a + Math.PI / 2);
      g.add(seg);
      // 위에 작은 총안(성벽 이빨)
      for (let k = -1; k <= 1; k++) {
        const ox = Math.cos(-a + Math.PI / 2) * (k * 1.2), oz = -Math.sin(-a + Math.PI / 2) * (k * 1.2);
        g.add(bx(G.box, MAT.stone, 0.6, 0.5, 0.7, x + ox, 1.7, z + oz, -a + Math.PI / 2));
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.78;
      const x = Math.cos(a) * 13.5, z = Math.sin(a) * 13.5;
      g.add(bx(G.cyl, MAT.stone, 1.0, 3.0, 1.0, x, 1.5, z));
      g.add(bx(G.cone, MAT.roof, 1.25, 1.2, 1.25, x, 3.6, z));
    }
    return g;
  }
  const MAKERS = { house: buildHouse, spring: buildSpring, tower: buildTower, forge: buildForge, garden: buildGarden, wall: buildWall, seal: buildSeal };

  /* ── 성벽 HP (마을 수호) ── */
  function wallCap() {
    let m = 60;
    if (H.built.wall || state().home?.built?.wall) m += 40;
    if (H.built.seal || state().home?.built?.seal) m += 20;
    H.wallMax = m;
    return m;
  }
  function wallNow() {
    const st = state().home;
    const max = wallCap();
    if (!Number.isFinite(st.wallHp)) st.wallHp = max;
    st.wallHp = clamp(st.wallHp, 0, max);
    return st.wallHp;
  }
  function setWall(v) {
    const st = state().home;
    st.wallHp = clamp(v, 0, wallCap());
    return st.wallHp;
  }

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
    if (def.id === 'wall') m.position.set(H.cx, gY(H.cx, H.cz), H.cz);
    else m.rotation.y = Math.atan2(H.cx - x, H.cz - z);
    g.add(m);
    H.built[def.id] = { m, x, y, z };
    try {
      const st2 = state();
      st2.home.built[def.id] = 1;
      if (def.id === 'garden') st2.home.prosperity = clamp((st2.home.prosperity || 0) + 10, 0, 100);
      if (def.id === 'spring') st2.home.prosperity = clamp((st2.home.prosperity || 0) + 8, 0, 100);
      if (def.id === 'seal') st2.home.prosperity = clamp((st2.home.prosperity || 0) + 15, 0, 100);
      if (def.id === 'wall' || def.id === 'seal') { wallCap(); st2.home.wallHp = wallCap(); H.hp = wallCap(); }
      realms?.save?.();
    } catch (e) { }
    if (!silent) {
      flash(0.45); buzz([18, 30, 18]);
      toast(`${def.em} ${def.name}을(를) 세웠어요! ${def.desc}`, 2600);
      addVillager(def);
    }
    return true;
  }

  /* ── 주민: 진짜 3D 사람 모델(Wyrdholm의 wanderer, CC0) ── */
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
      // 침입 방어 중에는 광장 쪽으로 모여요
      v.a += v.sp * dt * (H.invOn ? 1.8 : 1);
      const r = H.invOn ? 3.4 : v.r;
      v.x = H.cx + Math.cos(v.a) * r; v.z = H.cz + Math.sin(v.a) * r;
      const y = gY(v.x, v.z);
      const dx = H.cx - v.x, dz = H.cz - v.z;
      try { bestiary?.pose?.(v.actor, v.x, y, v.z, Math.atan2(dx, dz), H.invOn ? 'run' : 'walk'); } catch (e) { }
      if (p) v.g.visible = Math.hypot(p.x - v.x, p.z - v.z) < 55;
    }
  }

  /* ── 침입 방어전 — 마을을 그대로 두고, 요괴가 마을 중심으로 몰려와요 ── */
  function spawnInvader(boss, idx, total) {
    // 마을 둘레 30~38m에서, 서로 다른 방향으로 등장 (카메라 정면을 피해요)
    const camYaw = (() => { try { const c = lab?.camera; if (!c) return null; const d = new THREE.Vector3(); c.getWorldDirection(d); return Math.atan2(d.x, d.z); } catch (e) { return null; } })();
    let a = ((idx + 0.5) / Math.max(1, total)) * TAU + Math.random() * 0.4;
    if (camYaw !== null) {
      for (let i = 0; i < 6; i++) {
        if (Math.abs(Math.atan2(Math.sin(a - camYaw), Math.cos(a - camYaw))) > 0.9) break;
        a += 0.6;
      }
    }
    const r = 30 + Math.random() * 8;
    const x = H.cx + Math.cos(a) * r, z = H.cz + Math.sin(a) * r;
    const key = boss ? 'troll' : 'owl';
    let model = null;
    try { model = bestiary?.take(key, { shadow: true, h: boss ? 3.2 : 1.2, tint: boss ? 0x7a4a8a : 0x5a4a8a }); } catch (e) { }
    const inv = {
      x, z, y: gY(x, z), hp: boss ? 170 : 52, max: boss ? 170 : 52, boss: !!boss, model,
      atk: 0, at: 0, ph: Math.random() * 10, emerge: boss ? 1.2 : 0.9, emergeMax: boss ? 1.2 : 0.9, key,
    };
    if (!model) {
      try { bestiary?.load?.(key).then(() => { if (H.invOn && !inv.model) inv.model = bestiary.take(key, { shadow: true, h: boss ? 3.2 : 1.2, tint: boss ? 0x7a4a8a : 0x5a4a8a }); }); } catch (e) { }
    }
    H.inv.push(inv);
    return inv;
  }

  function startRaid(silent) {
    if (H.invOn) return false;
    ensureGroup();
    // 마을에서 너무 멀면 방어전이 의미가 없어요
    const p = lab?.walker?.feet;
    if (p && Math.hypot(p.x - H.cx, p.z - H.cz) > 95) {
      if (!silent) toast('🏡 마을로 돌아가면 방어전을 시작할 수 있어요', 2200);
      return false;
    }
    H.invOn = true; H.raidT = 0; H.wave = 0; H.alert = false; H.alertT = 0;
    H.hp = wallNow();
    if (wallNow() < wallCap()) { H.hp = wallCap(); setWall(wallCap()); }   // 방어전은 성벽을 가득 채우고 시작
    spawnInvader(false, 0, 3); spawnInvader(false, 1, 3); spawnInvader(false, 2, 3);
    if (!silent) {
      flash(0.55); buzz([30, 40, 30]);
      toast('⚠️ 요괴들이 마을로 몰려와요! 손 마법으로 막아 주세요', 2600);
      try { S.guide?.card?.('🕯️ 리라', '마을로 오고 있어요! 성벽이 무너지기 전에 막아요.', 3600); } catch (e) { }
    }
    return true;
  }

  function endRaid(win) {
    if (!H.invOn) return;
    H.invOn = false;
    for (const inv of H.inv) { if (inv.model) bestiary?.give(inv.model); }
    H.inv.length = 0;
    H.wave = 0;
    const st = state();
    const seal = !!(H.built.seal || st.home?.built?.seal);
    const wall = !!(H.built.wall || st.home?.built?.wall);
    if (win) {
      const prosperity = (seal ? 25 : 15);
      st.home.prosperity = clamp((st.home.prosperity || 0) + prosperity, 0, 100);
      st.home.invasions = (st.home.invasions || 0) + 1;
      const gold = Math.round(60 * (seal ? 2 : wall ? 1.5 : 1));
      realms?.addGold?.(gold);
      setWall(Math.min(wallCap(), wallNow() + 40));
      realms?.save?.();
      flash(0.5);
      toast(`🛡️ 마을을 지켰어요! 번영 +${prosperity} · 🪙 +${gold}`, 2800);
      buzz([20, 30, 20]);
      // 주민이 한 명 합류해요 (최대 3명)
      if (H.villagers.length < 3 && Math.random() < 0.8) addVillager(null);
      H.nextRaid = H.t + 240;
      try { S.guide?.onEvent?.('raid', { win: true }); } catch (e) { }
    } else {
      setWall(Math.round(wallCap() * 0.25));
      realms?.save?.();
      toast('😵 성벽이 무너졌어요 · 마을은 다시 일어서요. 준비하고 다시 도전!', 3000);
      try { S.guide?.onEvent?.('raid', { win: false }); } catch (e) { }
      H.nextRaid = H.t + 200;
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
      // 마을 중심으로 진군 — 마을에 닿으면 성벽을 때려요
      const dx = H.cx - inv.x, dz = H.cz - inv.z, d = Math.hypot(dx, dz) || 1;
      const sp = inv.boss ? 1.5 : 2.1;
      const reach = inv.boss ? 7.0 : 8.0;
      if (d > reach) { inv.x += dx / d * sp * dt; inv.z += dz / d * sp * dt; }
      inv.y = gY(inv.x, inv.z);
      const pd = Math.hypot(p.x - inv.x, p.z - inv.z);
      if (inv.model) {
        try {
          bestiary?.pose(inv.model, inv.x, inv.y, inv.z, Math.atan2(d > reach ? dx : p.x - inv.x, d > reach ? dz : p.z - inv.z), d > reach ? 'run' : 'idle');
          if (inv.emerge > 0) {
            const e = 1 - inv.emerge / (inv.emergeMax || 0.9);
            inv.model.holder.scale.setScalar(0.3 + 0.7 * (1 - Math.pow(1 - e, 3)));
          } else inv.model.holder.scale.setScalar(1);
        } catch (e) { }
      }
      if (inv.emerge > 0) inv.emerge = Math.max(0, inv.emerge - dt);
      inv.at -= dt;
      if (d <= reach && inv.at <= 0) {
        inv.at = inv.boss ? 2.0 : 2.6;
        const dmg = inv.boss ? 14 : 7;
        setWall(wallNow() - dmg);
        try { flash(0.22); buzz([16]); } catch (e) { }
        try { S.v120?.float?.(`성벽 -${dmg}`, H.cx, gY(H.cx, H.cz) + 2.2, H.cz, 'hurt', 0.9); } catch (e) { }
        if (wallNow() <= 0) { endRaid(false); return; }
      }
      // 플레이어가 가까우면 플레이어도 때려요
      if (pd < 3.0 && inv.at <= 0.6 && Math.random() < dt * 1.2) {
        try { S.v120?.playerHit?.({ dmg: inv.boss ? 5 : 2, x: inv.x, y: inv.y, z: inv.z }); } catch (e) { }
      }
    }
    if (!live) { endRaid(true); return; }
    // 2번째 웨이브: 두목 + 그림자 2
    if (H.wave === 0 && H.inv.filter((i) => i.hp > 0).length <= 1) {
      H.wave = 1;
      spawnInvader(false, 0, 2); spawnInvader(false, 1, 2); spawnInvader(true, 2, 3);
      toast('👑 침입자의 두목이 나타났어요!', 1800);
    }
  }

  /* ── 패널 ── */
  function paint() {
    const st = state().home;
    const gold = realms?.stats?.gold ?? 0;
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('hm-home-gold', `🪙 ${gold}`);
    set('hm-home-pros', `✨ 번영 ${Math.round(st.prosperity || 0)}`);
    set('hm-home-folk', `👥 주민 ${H.villagers.length}명`);
    set('hm-home-wall', `🛡 ${Math.round((wallNow() / Math.max(1, wallCap())) * 100)}%`);
    set('hm-home-lv', `🏡 Lv.${levelNow()}`);
    const list = $('hm-home-list');
    if (list) {
      list.innerHTML = '';
      for (const b of BUILDINGS) {
        const built = !!H.built[b.id];
        const row = document.createElement('div'); row.className = 'row' + (built ? ' built' : '');
        row.innerHTML = `<b>${b.em}</b><span class="nm">${b.name}<small>${b.desc}</small></span>`;
        const btn = document.createElement('button');
        btn.textContent = built ? '완공' : (b.starter ? '무료' : `🪙 ${b.cost}`);
        btn.disabled = built || (!b.starter && gold < b.cost);
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault(); e.stopPropagation();
          if (built) return;
          const s = state();
          if (!b.starter && (s.gold | 0) < b.cost) { toast('🪙 골드가 모자라요 · 사냥·방어전으로 모아 보세요', 1600); return; }
          if (!b.starter) s.gold = Math.max(0, (s.gold | 0) - b.cost);
          realms?.save?.();
          placeBuilding(b);
          paint();
        });
        row.appendChild(btn);
        list.appendChild(row);
      }
    }
    const raidBtn = $('hm-home-raid');
    if (raidBtn) raidBtn.textContent = H.invOn ? `⚔️ 방어전 진행 중 · 성벽 ${Math.round((wallNow() / Math.max(1, wallCap())) * 100)}%` : '⚠️ 침입 방어전 시작';
  }
  function open() { paint(); $('hm-home')?.classList.add('on'); }
  function close() { $('hm-home')?.classList.remove('on'); }
  /** 검사/빠른 짓기: 골드만 있으면 바로 세워요 */
  function buildById(id) {
    const b = BUILDINGS.find((x) => x.id === id);
    if (!b || H.built[id]) return false;
    const st = state();
    if (!b.starter && (st.gold | 0) < b.cost) return false;
    if (!b.starter) st.gold = Math.max(0, (st.gold | 0) - b.cost);
    realms?.save?.();
    placeBuilding(b);
    paint();
    return true;
  }

  function levelNow() {
    const st = state().home;
    // 처음부터 서 있는 집·샘은 '기본'이라 세지 않아요 — 하나 지을 때마다 Lv +1
    const grown = Object.keys(H.built).filter((id) => !(BUILDINGS.find((b) => b.id === id) || {}).starter).length;
    return clamp(1 + grown + Math.floor((st.prosperity || 0) / 45), 1, 9);
  }

  function bind() {
    $('hm-home-close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
    $('hm-home')?.addEventListener('pointerdown', (e) => { if (e.target === $('hm-home')) close(); });
    $('hm-home-raid')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!H.invOn) { close(); startRaid(false); } });
    // 저장된 건물 복원 + 처음부터 서 있는 집·샘
    const st = state();
    setTimeout(() => {
      ensureGroup();
      for (const b of BUILDINGS) if (st.home?.built?.[b.id]) placeBuilding(b, true);
      for (const b of BUILDINGS) if (b.starter && !st.home?.built?.[b.id]) { st.home.built[b.id] = 1; placeBuilding(b, true); }
      for (const id in st.home?.built || {}) if (!H.built[id]) { const b = BUILDINGS.find((x) => x.id === id); if (b) placeBuilding(b, true); }
      wallCap(); wallNow();
      // 처음부터 마을 사람 한 명이 돌아다녀요
      if (H.villagers.length === 0) addVillager(null);
      for (let i = 1; i < clamp(st.home?.villagers || 0, 0, 3); i++) addVillager(null);
      paint();
    }, 2200);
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
    // 결계석 룬 회전 · 샘 빛기둥 숨쉬기
    const s = H.built.seal; if (s?.m?.userData?.ring) s.m.userData.ring.rotation.z += dt * 0.8;
    const sp = H.built.spring; if (sp?.m?.userData?.beam) sp.m.userData.beam.material.opacity = 0.18 + 0.08 * Math.sin(H.t * 1.7);
    // 성벽은 조용할 때 천천히 회복돼요
    if (!H.invOn) {
      const max = wallCap();
      const st = state().home;
      if (Number.isFinite(st.wallHp) && st.wallHp < max) {
        st.wallHp = Math.min(max, st.wallHp + dt * 0.9);
        H.hp = st.wallHp;
      }
    }
    // 치유의 샘: 마을 안(18m)에 있으면 HP가 천천히 차요
    try {
      const p = lab?.walker?.feet;
      if (p && (H.built.spring || state().home?.built?.spring) && realms?.stats) {
        const near = Math.hypot(p.x - H.cx, p.z - H.cz) < 20;
        if (near && realms.stats.hp < realms.stats.maxHp && H.t - (H.healAt || 0) > 3) {
          H.healAt = H.t;
          realms.heal?.(3);
        }
      }
    } catch (e) { }
    // 가끔 침입 (4분마다) — 마을 근처면 바로 시작, 멀면 경보만
    if (!H.invOn && H.t > H.nextRaid && H.villagers.length >= 1) {
      H.nextRaid = H.t + 240;
      const p = lab?.walker?.feet;
      const near = p ? Math.hypot(p.x - H.cx, p.z - H.cz) < 95 : false;
      if (near && !arena?.on) {
        startRaid(false);
      } else {
        H.alert = true; H.alertT = H.t + 45;
        toast('⚠️ 먼 곳에서 그림자가 몰려와요 · 🏡 마을로 돌아가 지켜 주세요', 3200);
        buzz([20, 40, 20]);
      }
    }
    if (H.alert && H.t > H.alertT) H.alert = false;
  }

  return {
    bind, update, open, close, paint, startRaid, endRaid, hitAt, addVillager, buildById,
    attackAll: (dmg = 300) => { let n = 0; for (const inv of H.inv) { if (inv.hp > 0) { inv.hp -= dmg; n++; if (inv.model) { bestiary?.give(inv.model); inv.model = null; } } } if (n && H.inv.every((i) => i.hp <= 0)) setTimeout(() => endRaid(true), 400); return n; },
    get on() { return H.invOn; },
    get villagers() { return H.villagers.length; },
    get built() { return { ...H.built, ...(state().home?.built || {}) }; },
    get prosperity() { return Math.round(state().home?.prosperity || 0); },
    get level() { return levelNow(); },
    get alert() { return H.alert; },
    get wall() { const st = state().home; return { hp: Math.round(Number.isFinite(st.wallHp) ? st.wallHp : wallNow()), max: wallCap() }; },
    get towerCd() { return (H.built.tower || state().home?.built?.tower) ? 0.92 : 1; },
    get raidHp() { return H.hp; },
    get debug() {
      const st = state().home;
      return { villagers: H.villagers.length, built: Object.keys(H.built), invOn: H.invOn, invaders: H.inv.filter((i) => i.hp > 0).length, prosperity: st?.prosperity || 0, wall: { hp: Math.round(Number.isFinite(st?.wallHp) ? st.wallHp : wallNow()), max: wallCap() }, lv: levelNow() };
    },
  };
}
