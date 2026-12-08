/* ⚔️ 소드 월드 v1.2.0 — 결투장(아레나) 집중 모드 + 근본 경량화 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   왜: v1.1.1 실기 프로파일링에서 원본 월드가 **835,227 삼각형**(물 52만 + 지형 18만 + 풀·나무 12만)을
       매 프레임 그린다는 것을 확인했어요. 무거운 스킬(블랙홀·폭발)을 쓰면 이 지형/셰이더가 프레임을
       잡아먹어 캐릭터 이동까지 느려졌어요.
   해결:
     ① 지형·물은 **정점 위치를 그대로 두고 삼각형(인덱스)만 성기게** 다시 이어 4~60배 가볍게 만들어요.
        (높이·색을 그리는 원본 셰이더와 파내기(dig)는 그대로 살아 있어요 — 위치 배열을 건드리지 않아요.)
     ② 대결·보스·침입 때는 **결투장 집중 모드**: 마을 건물·나무·풀·필드 요괴를 전부 숨기고
        결투장 바닥·결계·부서지는 기둥만 남겨요. 끝나면 원래대로 되돌려요.
     ③ 결투장 기둥·돌담은 블랙홀·폭발·검기에 실제로 무너져요(가벼운 인스턴스 물리, 상한 120조각).
   새 텍스처·모델 파일 없음. 그리는 것은 기존 재질·도형뿐이에요. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ── 화면에 그리는 삼각형 수(디버그/검증용) ── */
export function countScene(scene) {
  let meshes = 0, tris = 0, calls = 0;
  scene.traverse((o) => {
    if (!o.isMesh || o.visible === false) return;
    let p = o.parent, vis = true;
    while (p) { if (p.visible === false) { vis = false; break; } p = p.parent; }
    if (!vis) return;
    const g = o.geometry;
    if (!g || !g.attributes.position) return;
    meshes++;
    const n = g.index ? g.index.count : g.attributes.position.count;
    tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { meshes, tris: Math.round(tris) };
}

export function createArena({ THREE, scene, lab, world, player, village, realms, worldRoots, onLog }) {
  const S = { on: false, mode: '', blocks: [], group: null, centre: { x: 0, z: 0 }, keep: [], saved: [], t: 0, hits: 0 };
  const gY = (x, z) => { const y = world?.ground ? world.ground(x, z) : 0; return Number.isFinite(y) ? y : 0; };
  const log = (m) => { try { onLog?.(m); } catch (e) { } };

  /* ═════════════ ① 원본 월드 경량화 (인덱스만 성기게) ═════════════ */
  function decimateGrid(mesh, stride) {
    const g = mesh.geometry, idx = g?.index, pos = g?.attributes?.position;
    if (!idx || !pos) return 0;
    const W = Math.round(Math.sqrt(pos.count));
    if (!W || W * W !== pos.count) return 0;              // 정사각 격자가 아니면 건드리지 않아요
    const step = Math.max(1, stride | 0);
    if (step <= 1) return 0;
    const n = Math.ceil((W - 1) / step);
    const out = new Uint32Array(n * n * 6);
    let k = 0;
    for (let j = 0; j < n; j++) {
      const j0 = Math.min(j * step, W - 1), j1 = Math.min(j0 + step, W - 1);
      for (let i = 0; i < n; i++) {
        const i0 = Math.min(i * step, W - 1), i1 = Math.min(i0 + step, W - 1);
        const a = j0 * W + i0, b = j1 * W + i0, c = j0 * W + i1, d = j1 * W + i1;
        out[k++] = a; out[k++] = b; out[k++] = c;
        out[k++] = b; out[k++] = d; out[k++] = c;
      }
    }
    const before = idx.count;
    const att = new THREE.BufferAttribute(out, 1);
    g.setIndex(att);
    g.index.needsUpdate = true;
    return before / 3 - out.length / 3;
  }

  function lighten() {
    const out = { water: 0, ground: 0, trisBefore: 0, trisAfter: 0 };
    try {
      const before = countScene(scene);
      out.trisBefore = before.tris;
      const big = [];
      scene.traverse((o) => {
        if (!o.isMesh || !o.geometry?.index) return;
        const n = o.geometry.index.count / 3;
        if (n > 60000) big.push({ o, n });
      });
      big.sort((a, b) => b.n - a.n);
      for (const { o, n } of big) {
        const g = o.geometry;
        g.computeBoundingBox();
        const bb = g.boundingBox;
        const flat = Math.abs(bb.max.y - bb.min.y) < 0.01;
        // 물(평평한 52만) → 8칸마다, 지형(18만) → 2칸마다. 12만짜리 풀·나무는 모양이 살아야 해서 그대로.
        // 패드는 지형을 한 단계 더 성기게(3칸마다) — 20만 → 9만 삼각형
        const step = (typeof window !== 'undefined' && window.__swordPadSpec) ? 3 : 2;
        if (flat && n > 300000) { out.water += decimateGrid(o, 8); o.userData.__lite = 'water'; }
        else if (!flat && n <= 220000) { out.ground += decimateGrid(o, step); o.userData.__lite = 'ground'; }
      }
      const after = countScene(scene);
      out.trisAfter = after.tris;
      log(`지형 경량화 · ${before.tris.toLocaleString()} → ${after.tris.toLocaleString()} 삼각형`);
    } catch (e) { log('지형 경량화 건너뜀 · ' + (e?.message || e)); }
    return out;
  }

  /* ═════════════ ② 결투장 만들기 ═════════════ */
  const MAT = {
    floor: null, ring: null, wall: null, stone: null,
  };
  function makeFloorTex() {
    const SZ = 256, c = document.createElement('canvas'); c.width = c.height = SZ;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(SZ / 2, SZ / 2, 8, SZ / 2, SZ / 2, SZ / 2);
    gr.addColorStop(0, '#5a4a72'); gr.addColorStop(0.55, '#3e3352'); gr.addColorStop(1, '#211a30');
    g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
    // 바닥의 마법진 금빛 문양
    g.strokeStyle = 'rgba(255,214,150,0.55)'; g.lineWidth = 2;
    for (const r of [0.30, 0.44, 0.49]) { g.beginPath(); g.arc(SZ / 2, SZ / 2, SZ * r, 0, TAU); g.stroke(); }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, r0 = SZ * 0.36, r1 = SZ * 0.46;
      g.beginPath();
      g.moveTo(SZ / 2 + Math.cos(a) * r0, SZ / 2 + Math.sin(a) * r0);
      g.lineTo(SZ / 2 + Math.cos(a + 0.18) * r1, SZ / 2 + Math.sin(a + 0.18) * r1);
      g.stroke();
    }
    g.strokeStyle = 'rgba(201,162,255,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      g.beginPath(); g.moveTo(SZ / 2, SZ / 2); g.lineTo(SZ / 2 + Math.cos(a) * SZ * 0.3, SZ / 2 + Math.sin(a) * SZ * 0.3); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function build() {
    if (S.group) return S.group;
    const G = new THREE.Group(); G.name = 'grum-arena'; G.visible = false;
    G.position.set(S.cx, S.cy, S.cz);
    scene.add(G);
    MAT.floor = new THREE.MeshLambertMaterial({ map: makeFloorTex(), color: 0xbfb0d8 });
    MAT.ring = new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    MAT.wall = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    MAT.stone = new THREE.MeshLambertMaterial({ color: 0xa89f90, vertexColors: false });

    // ── 바닥: 지형 높이를 따라가는 원판(가볍게 36×3 링) ──
    const R = 18, SEG = 40, RINGS = 5;
    const pos = [], uv = [], index = [];
    pos.push(0, 0, 0); uv.push(0.5, 0.5);
    for (let r = 1; r <= RINGS; r++) {
      const rr = (r / RINGS) * R;
      for (let a = 0; a < SEG; a++) {
        const th = (a / SEG) * TAU;
        const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
        pos.push(x, gY(S.cx + x, S.cz + z) - S.cy + 0.03, z);
        uv.push(0.5 + Math.cos(th) * (rr / R) * 0.5, 0.5 + Math.sin(th) * (rr / R) * 0.5);
      }
    }
    for (let a = 0; a < SEG; a++) index.push(0, 1 + ((a + 1) % SEG), 1 + a);
    for (let r = 1; r < RINGS; r++) {
      const o0 = 1 + (r - 1) * SEG, o1 = 1 + r * SEG;
      for (let a = 0; a < SEG; a++) {
        const a1 = (a + 1) % SEG;
        index.push(o0 + a, o1 + a1, o1 + a);
        index.push(o0 + a, o0 + a1, o1 + a1);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fg.setIndex(index); fg.computeVertexNormals();
    const floor = new THREE.Mesh(fg, MAT.floor);
    floor.position.set(0, 0, 0);
    floor.receiveShadow = false; floor.frustumCulled = false;
    G.add(floor); S.floor = floor;

    // 결투장 하늘: 보랏빛 노을 그라데이션 돔 하나(가볍게)
    try {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 20, 12), new THREE.MeshBasicMaterial({ color: 0x2a2140, side: THREE.BackSide, fog: false, depthWrite: false }));
      sky.frustumCulled = false; sky.renderOrder = -10;
      G.add(sky);
    } catch (e) { }

    // ── 결계 벽: 원기둥 겉면 + 위/아래 빛 테 ──
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 7, 48, 1, true), MAT.wall);
    wall.position.set(0, 3.4, 0); wall.frustumCulled = false;
    G.add(wall); S.wall = wall;
    for (const y of [0.08, 6.9]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.06, 5, 64), MAT.ring);
      ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.frustumCulled = false;
      G.add(ring);
    }
    const inner = new THREE.Mesh(new THREE.RingGeometry(R * 0.72, R * 0.735, 64), MAT.ring);
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.09; inner.frustumCulled = false;
    G.add(inner); S.innerRing = inner;

    // ── 부서지는 기둥·돌담·작은 막사: 상자를 인스턴스 하나로 ──
    const BX = new THREE.BoxGeometry(1, 1, 1);
    const MAXB = 132;
    const inst = new THREE.InstancedMesh(BX, MAT.stone, MAXB);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false; inst.count = 0;
    G.add(inst); S.inst = inst; S.box = BX;
    const cols = [0xb9b0a0, 0x9c9486, 0xa8a094, 0x7f776c, 0xc4b8a4];
    const addB = (x, y, z, w, h, d, ry, color) => {
      if (S.blocks.length >= MAXB) return null;
      const b = { home: { x, y, z }, pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, w, h, d, ry, r: ry, spin: 0, q: ry, col: color || cols[(Math.random() * cols.length) | 0], i: S.blocks.length, asleep: true };
      S.blocks.push(b); return b;
    };
    // 6기둥: 각 4단 (위로 갈수록 작게)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3, r = 11.6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = gY(S.cx + x, S.cz + z) - S.cy;
      for (let k = 0; k < 4; k++) {
        const w = 1.25 - k * 0.12;
        addB(x + (Math.random() - 0.5) * 0.06, y + 0.62 + k * 1.18, z, w, 1.12, w, a + Math.PI / 4, cols[k % cols.length]);
      }
      addB(x, y + 4.85, z, 1.5, 0.22, 1.5, a, 0xa8a094);
    }
    // 3돌담: 낮은 블록 5개씩
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 1.1, r = 8.6;
      for (let k = 0; k < 5; k++) {
        const dx = Math.cos(a + Math.PI / 2) * (k - 2) * 1.05, dz = Math.sin(a + Math.PI / 2) * (k - 2) * 1.05;
        const x = Math.cos(a) * r + dx, z = Math.sin(a) * r + dz;
        addB(x, gY(S.cx + x, S.cz + z) - S.cy + 0.46, z, 1.0, 0.9, 0.55, a, cols[(k + i) % cols.length]);
      }
    }
    // 2작은 막사: 벽 4 + 지붕 1
    for (let i = 0; i < 2; i++) {
      const a = i ? Math.PI * 0.85 : -Math.PI * 0.2, r = 13.4;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = gY(S.cx + x, S.cz + z) - S.cy;
      addB(x, y + 1.1, z - 1.1, 2.6, 2.2, 0.5, a, 0xa89478);
      addB(x, y + 1.1, z + 1.1, 2.6, 2.2, 0.5, a, 0xa89478);
      addB(x - 1.2, y + 1.1, z, 0.5, 2.2, 2.2, a, 0x9c8870);
      addB(x + 1.2, y + 1.1, z, 0.5, 2.2, 2.2, a, 0x9c8870);
      addB(x, y + 2.45, z, 3.0, 0.35, 2.9, a + 0.2, 0x6d5a48);
    }
    inst.count = S.blocks.length;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const c = new THREE.Color();
    S.write = (b) => {
      e.set(0, b.q, b.spin, 'YXZ'); q.setFromEuler(e);
      s.set(b.w, b.h, b.d);
      m4.compose(v.set(b.pos.x, b.pos.y, b.pos.z), q, s);
      inst.setMatrixAt(b.i, m4);
    };
    for (const b of S.blocks) { S.write(b); }
    inst.instanceMatrix.needsUpdate = true;
    S.group = G;
    return G;
  }

  /* ── 기둥 물리: 아주 가벼운 강체(상한 132개) ── */
  function stepBlocks(dt) {
    if (!S.on || !S.blocks.length) return;
    let live = 0;
    for (const b of S.blocks) {
      if (b.asleep) continue;
      live++;
      b.vel.y -= 22 * dt;
      b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; b.pos.z += b.vel.z * dt;
      b.q += b.spin * dt;
      b.spin *= Math.max(0, 1 - 1.8 * dt);
      const fl = gY(S.cx + b.pos.x, S.cz + b.pos.z) - S.cy + b.h * 0.5;
      if (b.pos.y <= fl) {
        b.pos.y = fl;
        if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.24;
        b.vel.x *= Math.max(0, 1 - 6 * dt); b.vel.z *= Math.max(0, 1 - 6 * dt);
        b.spin *= Math.max(0, 1 - 7 * dt);
        if (Math.abs(b.vel.x) + Math.abs(b.vel.y) + Math.abs(b.vel.z) < 0.4) { b.asleep = true; b.vel.x = b.vel.y = b.vel.z = 0; b.spin = 0; }
      }
      S.write(b);
    }
    if (live) { S.inst.instanceMatrix.needsUpdate = true; S.awake = live; }
    else S.awake = 0;
  }

  function blast(x, y, z, radius = 7, power = 1) {
    if (!S.on) return 0;
    const lx = x - S.cx, lz = z - S.cz, ly = y - S.cy;
    let n = 0;
    for (const b of S.blocks) {
      const dx = b.pos.x - lx, dy = b.pos.y - ly, dz = b.pos.z - lz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > radius * radius) continue;
      const d = Math.sqrt(d2) || 0.1;
      const k = (1 - d / radius) ** 1.3 * power * (1.6 + Math.random() * 0.4);
      b.vel.x += dx / d * k * 10; b.vel.z += dz / d * k * 10; b.vel.y += (0.7 + Math.random() * 0.6) * k * 8;
      b.spin += (Math.random() - 0.5) * k * 7;
      b.asleep = false; n++; S.hits++;
    }
    return n;
  }
  function pull(x, y, z, radius = 10, power = 1, dt = 0.016) {
    if (!S.on) return 0;
    const lx = x - S.cx, lz = z - S.cz, ly = y - S.cy;
    let n = 0;
    for (const b of S.blocks) {
      const dx = lx - b.pos.x, dy = ly - b.pos.y, dz = lz - b.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > radius * radius || d2 < 0.05) continue;
      const d = Math.sqrt(d2);
      const k = (1 - d / radius) * power * dt * 30;
      b.vel.x += dx / d * k; b.vel.y += dy / d * k; b.vel.z += dz / d * k;
      b.asleep = false; b.spin += 0.6 * dt; n++;
    }
    return n;
  }
  function resetBlocks() {
    for (const b of S.blocks) {
      b.pos.x = b.home.x; b.pos.y = b.home.y; b.pos.z = b.home.z;
      b.vel.x = b.vel.y = b.vel.z = 0; b.spin = 0; b.q = b.r; b.asleep = true;
      S.write(b);
    }
    S.inst.instanceMatrix.needsUpdate = true; S.awake = 0; S.hits = 0;
  }

  /* ═════════════ ③ 월드 숨기기 / 되돌리기 ═════════════ */
  const saved = [];
  function setHidden(obj, hide) {
    if (!obj) return;
    if (hide) {
      const rec = saved.find((s) => s.obj === obj);
      if (!rec) saved.push({ obj, vis: obj.visible });
      obj.visible = false;
    } else {
      const i = saved.findIndex((s) => s.obj === obj);
      if (i >= 0) { obj.visible = saved[i].vis; saved.splice(i, 1); }
    }
  }
  function hideWorld(hide) {
    try {
      // ① 원본 월드(지형·물·풀·나무·마을·하늘 돔)는 부팅 때 잡아 둔 뿌리째 숨겨요.
      if (worldRoots && worldRoots.length) {
        for (const o of worldRoots) setHidden(o, hide);
      } else {
        // 예비: 가장 많은 삼각형을 가진 그룹 하나
        let root = null, best = 0;
        for (const c of scene.children) {
          if (!c.isGroup) continue;
          let t = 0;
          c.traverse((o) => { if (o.isMesh && o.geometry) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position?.count || 0) / 3; });
          if (t > best) { best = t; root = c; }
        }
        if (best > 50000 && root) setHidden(root, hide);
      }
      // ② 마을 건물·나무·풀 (village가 결투 중에는 마물만 남겨요)
      village?.setArena?.(hide);
      // ③ 바깥 5개 마을 · 필드 요괴
      realms?.setArena?.(hide);
    } catch (e) { log('월드 숨김 오류 · ' + (e?.message || e)); }
  }

  /* ═════════════ ④ 들어가기 / 나가기 ═════════════ */
  function enter(mode = 'duel', opt = {}) {
    if (S.on) return S;
    const p = opt.at || player() || { x: 0, z: 0 };
    // 결투장 중심: 플레이어 앞쪽 3m (상대가 안에 들어오게)
    const yaw = opt.yaw ?? (lab?.walker?.yaw || 0);
    S.cx = p.x + Math.sin(yaw) * 3;
    S.cz = p.z + Math.cos(yaw) * 3;
    S.cy = gY(S.cx, S.cz);
    S.mode = mode; S.on = true; S.t = 0;
    if (!S.group) build();
    else {
      // 바닥을 새 위치에 맞춰 다시 깔아요
      try {
        scene.remove(S.group);
        for (const o of S.group.children) { }
      } catch (e) { }
      S.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose?.(); } });
      S.group = null; S.blocks = []; S.inst = null;
      build();
    }
    resetBlocks();
    S.group.position.set(S.cx, S.cy, S.cz);
    S.group.visible = true;
    hideWorld(true);
    S.savedClip = { far: lab?.camera?.far };
    log(`결투장 집중 모드 · ${mode}`);
    return S;
  }

  function exit() {
    if (!S.on) return;
    S.on = false; S.mode = '';
    if (S.group) S.group.visible = false;
    hideWorld(false);
    // 다음 결투를 위해 기둥을 조용히 세워 둬요 (보이지 않을 때 정리 = 화면 끊김 없음)
    resetBlocks();
    log('자유 월드로 복귀');
  }

  function update(dt) {
    S.t += dt;
    if (!S.on) return;
    stepBlocks(dt);
    // 결계 벽 출렁임
    const w = S.wall;
    if (w) { w.material.opacity = 0.10 + Math.sin(S.t * 1.6) * 0.03; }
    if (S.innerRing) { S.innerRing.rotation.z = S.t * 0.25; }
  }

  return {
    lighten, enter, exit, update, blast, pull, resetBlocks,
    get on() { return S.on; }, get mode() { return S.mode; },
    get group() { return S.group; },
    get stats() { return { tris: countScene(scene).tris, blocks: S.blocks.length, awake: S.awake || 0, hits: S.hits }; },
    get centre() { return { x: S.cx, y: S.cy, z: S.cz }; },
  };
}
