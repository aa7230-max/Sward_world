/* ☁️ 구름 마을 — ⚔️ 소드 월드 안에 들어간 가벼운 마을 구역 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   studio/ 의 도시·야영지·생활 세계(city.js · camp.js · worldlife.js · ruins.js)에서 마을의 '구조'만 가져와
   소드 월드의 에셋·조명·규칙에 맞춰 다시 지었어요. 무거운 studio 스크립트는 한 줄도 불러오지 않아요.

   마을: 마법진이 새겨진 돌 광장 · 길 네 갈래 · 부서지는 집들 · 풍차 · 시장 · 우물 · 가로등 · 울타리 목장(펫)
        · 광장을 도는 주민 · (물이 가까우면) 나무다리, 아니면 돌 관문.
   수호: 마을 평화도(0~100). 마을 밖에서 그림자 마물이 다가오고, 손 마법으로 물리치면 처치 수가 오르고
        마을에 닿으면 평화도가 내려가요. 마물은 아주 가벼운 인스턴스 두 덩어리로만 그려요.

   무게: 정적 구조물은 병합 지오메트리 1~2번, 집은 재질별 InstancedMesh, 펫·주민·마물도 인스턴스.
        프레임마다 새 객체를 만들지 않고, 잠든 블록은 건너뛰며, setDetail(0~4)로 한 번에 가볍게 줄여요.
   정리: dispose()가 지오메트리·재질·텍스처를 모두 놓아 줘요. */

const GRAV = 9.8;
const TAU = Math.PI * 2;

export function createVillage({ THREE, scene, world, groundY, player, bestiary, onHit, onPlayerHit }) {
  const playerAt = typeof player === 'function' ? player : () => (world.walker?.feet || world.start || { x: 0, z: 0 });
  const rand = (() => { let s = 20261207; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const rnd = (a, b) => a + (b - a) * rand();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const group = new THREE.Group();
  group.name = 'grum-village';
  scene.add(group);

  const s0 = world.start || { x: 0, z: 0, yaw: 0 };
  const fx = Math.sin(s0.yaw), fz = Math.cos(s0.yaw);        // 앞
  const rx = Math.cos(s0.yaw), rz = -Math.sin(s0.yaw);       // 오른쪽
  const cx = s0.x + fx * 24 + rx * 2.5, cz = s0.z + fz * 24 + rz * 2.5;
  const water = Number.isFinite(world.water) ? world.water : -999;
  const at = (u, v) => ({ x: cx + rx * u + fx * v, z: cz + rz * u + fz * v });
  const gY = (x, z) => groundY(x, z);

  /* ───────────── 재질 ───────────── */
  const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const MAT = {
    stone: lam(0xffffff, { vertexColors: true }),
    wood: lam(0xffffff, { vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.85, depthWrite: false }),
    water: new THREE.MeshLambertMaterial({ color: 0x8fd3f0, transparent: true, opacity: 0.72 }),
    pet: new THREE.MeshLambertMaterial({ vertexColors: true }),
    folk: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    folkHead: new THREE.MeshLambertMaterial({ color: 0xf0c9a6 }),
    wisp: new THREE.MeshBasicMaterial({ color: 0x2a1436 }),
    wispCore: new THREE.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
  };

  /* ───────────── 정적 구조물(병합) ───────────── */
  const stoneParts = [], woodParts = [];
  const _c = new THREE.Color();
  function pushGeom(list, geo, color, x, y, z, ry) {
    const g = geo.clone();
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    _c.set(color);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    list.push(g);
  }
  const box = (list, w, h, d, x, y, z, color, ry) => pushGeom(list, new THREE.BoxGeometry(w, h, d), color, x, y, z, ry);
  const cyl = (list, rt, rb, h, x, y, z, color, seg) => pushGeom(list, new THREE.CylinderGeometry(rt, rb, h, seg || 10), color, x, y, z, 0);

  /* ───────────── 부서지는 집(블록) ───────────── */
  const PALETTE = {
    stone: ['#a49d90', '#9a9488', '#b0a897', '#8f8a80', '#aba293'],
    plaster: ['#ece2c8', '#e4d9bd', '#f2e9d3'],
    timber: ['#6f5236', '#5f452c', '#7d5c3b', '#553a26'],
    tile: ['#c2643a', '#b45a34', '#cc7042', '#a9522f'],
    hay: ['#d8b85a', '#cfae4f'],
  };
  const pick = (m) => { const a = PALETTE[m]; return a[Math.floor(rand() * a.length) % a.length]; };
  const blocks = [];
  const SPACING = 0.97;
  function add(x, y, z, w, h, d, mat, ry = 0, rx = 0, rz = 0, order = 'YXZ') {
    const y0 = gY(x, z);
    if (y0 <= water + 0.3) return null;
    blocks.push({
      x, y: y0 + y, z, w, h, d, mat, ry, rx, rz, order,
      home: { x, y: y0 + y, z },
      pos: { x, y: y0 + y, z }, quat: ry, tilt: rx, roll: rz,
      vel: { x: 0, y: 0, z: 0 }, spin: 0, awake: false, tint: null, colour: pick(mat),
    });
    return blocks[blocks.length - 1];
  }

  /* ───────────── 집: 돌벽 + 회벽 + 나무 문틀 + 기와 두 물매 ───────────── */
  function hut(px, pz, ry, sx = 4.2, sz = 3.4) {
    const wh = 0.44, wd = 0.5, step = 0.9 * SPACING;
    const rows = [
      { y: 0.24, mat: 'stone' },
      { y: 0.24 + wh + 0.02, mat: 'stone' },
      { y: 0.24 + (wh + 0.02) * 2, mat: 'plaster' },
      { y: 0.24 + (wh + 0.02) * 3, mat: 'plaster' },
    ];
    const door = 0.72;
    const c = Math.cos(ry), s = Math.sin(ry);
    const wx = (x, z) => px + x * c + z * s, wz = (x, z) => pz - x * s + z * c;
    for (const row of rows) {
      for (let x = -sx / 2; x <= sx / 2 + 0.001; x += step) {
        const inDoor = Math.abs(x) < door && row.mat !== 'stone';
        if (!inDoor) add(wx(x, sz / 2), row.y, wz(x, sz / 2), 0.86, wh, wd, row.mat, ry);
        add(wx(x, -sz / 2), row.y, wz(x, -sz / 2), 0.86, wh, wd, row.mat, ry);
      }
      for (let z = -sz / 2 + step; z <= sz / 2 - step + 0.001; z += step) {
        add(wx(-sx / 2, z), row.y, wz(-sx / 2, z), 0.86, wh, wd, row.mat, ry);
        add(wx(sx / 2, z), row.y, wz(sx / 2, z), 0.86, wh, wd, row.mat, ry);
      }
    }
    const doorY = 0.24 + wh * 1.5;
    add(wx(-0.82, sz / 2), doorY + 0.3, wz(-0.82, sz / 2), 0.16, 1.5, 0.58, 'timber', ry);
    add(wx(0.82, sz / 2), doorY + 0.3, wz(0.82, sz / 2), 0.16, 1.5, 0.58, 'timber', ry);
    add(wx(0, sz / 2), doorY + 1.12, wz(0, sz / 2), 1.8, 0.18, 0.58, 'timber', ry);
    const eaves = doorY + 1.42, slope = 0.46;
    for (let k = 0; k < 3; k++) {
      const t = k / 2;
      add(wx(0, (sz * 0.3) * (1 - t * 0.55)), eaves + 0.22 + t * 0.62, wz(0, (sz * 0.3) * (1 - t * 0.55)), sx + 0.9 - t * 0.5, 0.16, sz * 0.72, 'tile', ry, slope);
      add(wx(0, -(sz * 0.3) * (1 - t * 0.55)), eaves + 0.22 + t * 0.62, wz(0, -(sz * 0.3) * (1 - t * 0.55)), sx + 0.9 - t * 0.5, 0.16, sz * 0.72, 'tile', ry, -slope);
    }
    add(wx(0, 0), eaves + 0.9, wz(0, 0), sx + 0.4, 0.22, 0.55, 'tile', ry);
    add(wx(sx * 0.28, -sz * 0.16), eaves + 1.15, wz(sx * 0.28, -sz * 0.16), 0.5, 0.9, 0.5, 'stone', ry);
  }

  function windmill(px, pz, ry) {
    const n = 8, stepA = TAU / n;
    let y = 0.3, r = 2.0;
    for (let lv = 0; lv < 4; lv++) {
      for (let i = 0; i < n; i++) {
        const a = i * stepA + ry;
        add(px + Math.cos(a) * r, y, pz + Math.sin(a) * r, 1.32, 0.92, 0.52, lv < 3 ? 'stone' : 'timber', -a + Math.PI / 2);
      }
      y += 0.98; r *= 0.93;
    }
    for (let i = 0; i < n; i++) {
      const a = i * stepA + ry;
      add(px + Math.cos(a) * r * 0.92, y, pz + Math.sin(a) * r * 0.92, 1.2, 0.55, 0.5, 'timber', -a + Math.PI / 2);
    }
    const capY = y + 0.55;
    add(px, capY, pz, 2.5, 0.4, 2.5, 'timber', ry);
    const hubY = capY + 1.1;
    const AX = Math.cos(ry), AZ = -Math.sin(ry), reach = r * 0.92 + 0.35;
    const hx0 = px + Math.sin(ry) * reach, hz0 = pz + Math.cos(ry) * reach;
    add(hx0, hubY, hz0, 0.55, 0.55, 0.55, 'timber', ry);
    for (let k = 1; k <= 5; k++) {
      const d = k * 0.62;
      add(hx0 + AX * d, hubY, hz0 + AZ * d, 0.62, 0.26, 0.2, 'timber', ry);
      add(hx0 - AX * d, hubY, hz0 - AZ * d, 0.62, 0.26, 0.2, 'timber', ry);
      add(hx0, hubY + d, hz0, 0.26, 0.62, 0.2, 'timber', ry);
      add(hx0, hubY - d, hz0, 0.26, 0.62, 0.2, 'timber', ry);
    }
    for (let k = 0; k < 3; k++) {
      const d = 1.4 + k * 0.66;
      add(hx0 + AX * d - AZ * 0.42, hubY + 0.42, hz0 + AZ * d + AX * 0.42, 1.05, 0.5, 0.09, 'hay', ry);
      add(hx0 - AX * d + AZ * 0.42, hubY - 0.42, hz0 - AZ * d - AX * 0.42, 1.05, 0.5, 0.09, 'hay', ry);
      add(hx0 + AX * 0.42, hubY + d + 0.42, hz0 + AZ * 0.42, 0.5, 1.05, 0.09, 'hay', ry);
      add(hx0 - AX * 0.42, hubY - d - 0.42, hz0 - AZ * 0.42, 0.5, 1.05, 0.09, 'hay', ry);
    }
  }

  function cairn(px, pz) {
    let y = 0.25, r = 0.78;
    for (let i = 0; i < 7; i++) {
      add(px + (i % 2 ? 0.07 : -0.05), y, pz, r * 2, 0.4, r * 1.85, 'stone', i * 0.5);
      y += 0.44; r *= 0.83;
    }
  }

  /* ───────────── 광장 바닥: 마법진이 새겨진 돌 (텍스처 한 장) ───────────── */
  function plazaTexture() {
    const S = 1024, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const R = S / 2;
    const grd = g.createRadialGradient(R, R, R * 0.1, R, R, R);
    grd.addColorStop(0, '#cfc7b4');
    grd.addColorStop(0.72, '#c2b9a4');
    grd.addColorStop(1, '#a9a08d');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    // 돌 이음매
    g.strokeStyle = 'rgba(90,80,66,0.16)';
    g.lineWidth = 2;
    for (let i = 0; i < 90; i++) {
      const a = rand() * TAU, r = rand() * R;
      const x = R + Math.cos(a) * r, y = R + Math.sin(a) * r;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-26, 26), y + rnd(-26, 26)); g.stroke();
    }
    // 마법진: 바깥 원 · 안쪽 원 · 여섯 갈래 별 · 룬
    const ring = (r, w, col, a) => { g.beginPath(); g.arc(R, R, r, 0, TAU); g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w; g.stroke(); g.globalAlpha = 1; };
    ring(R * 0.96, 7, '#efe6c8', 0.55);
    ring(R * 0.9, 3, '#e6d9b2', 0.5);
    ring(R * 0.62, 5, '#f3ead0', 0.45);
    ring(R * 0.36, 4, '#f7efd8', 0.5);
    ring(R * 0.2, 2, '#fff6de', 0.5);
    g.strokeStyle = 'rgba(250,242,214,0.42)';
    g.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      g.beginPath();
      g.moveTo(R + Math.cos(a) * R * 0.9, R + Math.sin(a) * R * 0.9);
      const a2 = ((i + 2) / 6) * TAU - Math.PI / 2;
      g.lineTo(R + Math.cos(a2) * R * 0.9, R + Math.sin(a2) * R * 0.9);
      g.stroke();
    }
    // 룬 눈금
    g.strokeStyle = 'rgba(255,248,226,0.6)';
    g.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU, r0 = R * 0.66, r1 = R * (i % 3 ? 0.7 : 0.74);
      g.beginPath();
      g.moveTo(R + Math.cos(a) * r0, R + Math.sin(a) * r0);
      g.lineTo(R + Math.cos(a) * r1, R + Math.sin(a) * r1);
      g.stroke();
    }
    // 가운데: 작은 문양
    g.fillStyle = 'rgba(255,246,220,0.35)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, r = R * 0.115;
      g.beginPath(); g.arc(R + Math.cos(a) * r, R + Math.sin(a) * r, 5, 0, TAU); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /* ───────────── 길 · 울타리 · 관문 · 다리 ───────────── */
  const PLAZA_R = 9.2;
  const paved = [];
  // 길 네 갈래 (광장에서 바깥으로)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    const dx = Math.cos(a), dz = Math.sin(a);
    for (let d = PLAZA_R; d < PLAZA_R + 15; d += 1.0) {
      const x = cx + dx * d, z = cz + dz * d;
      const y = gY(x, z) + 0.05;
      pushGeom(paved, new THREE.BoxGeometry(2.3, 0.12, 1.05), (d % 2 ? '#bdb4a0' : '#c8bfaa'), x, y, z, a + Math.PI / 2);
    }
  }

  /* ───────────── 마을 세우기 ───────────── */
  // 광장 바닥
  const plazaTex = plazaTexture();
  const plazaGeo = new THREE.CircleGeometry(PLAZA_R, 48).rotateX(-Math.PI / 2);
  const plazaMesh = new THREE.Mesh(plazaGeo, new THREE.MeshLambertMaterial({ map: plazaTex }));
  plazaMesh.position.set(cx, gY(cx, cz) + 0.07, cz);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);

  // 바닥 길
  if (paved.length) {
    const merged = mergeGeoms(paved);
    const m = new THREE.Mesh(merged, MAT.stone);
    m.receiveShadow = true;
    group.add(m);
  }

  // 집 네 채가 광장을 둘러싸고 길을 바라봐요
  const houseAt = [
    { u: -13.5, v: 3.0, r: 1.15, sx: 4.4, sz: 3.5 },
    { u: 13.0, v: 4.0, r: -1.0, sx: 3.9, sz: 3.2 },
    { u: -11.0, v: -10.5, r: 0.45, sx: 4.2, sz: 3.4 },
    { u: 12.0, v: -9.0, r: 2.3, sx: 4.0, sz: 3.3 },
  ];
  for (const h of houseAt) {
    const p = at(h.u, h.v);
    hut(p.x, p.z, s0.yaw + h.r, h.sx, h.sz);
  }
  {
    const p = at(-18, 12); windmill(p.x, p.z, s0.yaw + 1.9);
    const q = at(16, 15); cairn(q.x, q.z);
    const c2 = at(-4.5, -12); cairn(c2.x, c2.z);
  }

  // 우물 (광장 동쪽 가장자리): 돌 테두리 + 물 + 기둥 + 작은 지붕
  {
    const p = at(6.4, 6.2);
    const y = gY(p.x, p.z);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      box(stoneParts, 1.15, 0.62, 0.5, p.x + Math.cos(a) * 1.25, y + 0.31, p.z + Math.sin(a) * 1.25, '#b3ab98', -a);
    }
    pushGeom(stoneParts, new THREE.CylinderGeometry(1.0, 1.0, 0.1, 18), '#7fbfe0', p.x, y + 0.5, p.z, 0);
    cyl(woodParts, 0.12, 0.14, 2.6, p.x - 1.1, y + 1.3, p.z, '#7a5a3a', 8);
    cyl(woodParts, 0.12, 0.14, 2.6, p.x + 1.1, y + 1.3, p.z, '#7a5a3a', 8);
    box(woodParts, 2.9, 0.18, 1.5, p.x, y + 2.62, p.z, '#8a6a44', 0.2);
    cyl(woodParts, 0.09, 0.09, 1.9, p.x, y + 2.05, p.z, '#6d4f34', 6);
  }

  // 시장 좌판 두 개
  for (const st of [{ u: -6.0, v: 7.4, r: 0.5 }, { u: 7.6, v: -6.0, r: -1.4 }]) {
    const p = at(st.u, st.v), y = gY(p.x, p.z);
    box(woodParts, 2.6, 0.9, 1.2, p.x, y + 0.45, p.z, '#b89a6e', p.r);
    box(woodParts, 3.0, 0.12, 1.8, p.x, y + 2.2, p.z, '#e0877a', p.r);
    box(woodParts, 0.12, 2.2, 0.12, p.x - 1.35, y + 1.1, p.z - 0.75, '#7a5a3e', p.r);
    box(woodParts, 0.12, 2.2, 0.12, p.x + 1.35, y + 1.1, p.z + 0.75, '#7a5a3e', p.r);
    box(woodParts, 0.6, 0.35, 0.6, p.x - 0.7, y + 1.0, p.z + 0.1, '#cfae4f', p.r);
    box(woodParts, 0.5, 0.28, 0.5, p.x + 0.5, y + 0.96, p.z - 0.1, '#9fc07a', p.r);
  }

  // 가로등 네 기둥 (빛은 안 켜요 — 밤에도 마법 발광만으로 충분해요)
  const lampTops = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const p = { x: cx + Math.cos(a) * (PLAZA_R - 0.8), z: cz + Math.sin(a) * (PLAZA_R - 0.8) };
    const y = gY(p.x, p.z);
    cyl(woodParts, 0.1, 0.14, 3.4, p.x, y + 1.7, p.z, '#5f4a33', 6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
    head.position.set(p.x, y + 3.5, p.z);
    group.add(head);
    lampTops.push(head);
  }

  // 울타리 목장(펫 구역) — 광장 남서쪽
  const yard = (() => {
    const c = at(-15.5, -3.0);
    const half = 5.0;
    const y = gY(c.x, c.z);
    for (let i = -half; i <= half; i += 1.25) {
      for (const s of [-1, 1]) {
        box(woodParts, 0.12, 0.9, 0.12, c.x + i, y + 0.45, c.z + s * half, '#8a6a44');
        box(woodParts, 1.3, 0.1, 0.1, c.x + i, y + 0.7, c.z + s * half, '#a2805a');
        box(woodParts, 0.12, 0.9, 0.12, c.x + s * half, y + 0.45, c.z + i, '#8a6a44');
        box(woodParts, 0.1, 0.1, 1.3, c.x + s * half, y + 0.7, c.z + i, '#a2805a');
      }
    }
    // 헛간 한 채
    hut(c.x - 6.2, c.z + 4.4, s0.yaw - 0.4, 3.2, 2.6);
    return { x: c.x, z: c.z, half: half - 0.6, y };
  })();

  // 관문: 길 남쪽 끝(또는 물이 가까우면 다리)
  const waterSpot = findWater();
  let bridgeInfo = null;
  if (waterSpot) bridgeInfo = buildBridge(waterSpot);
  else {
    const p = at(0, PLAZA_R + 13.5);
    const y = gY(p.x, p.z);
    box(stoneParts, 0.85, 4.6, 0.85, p.x - 2.6, y + 2.3, p.z, '#cfc7b8');
    box(stoneParts, 0.85, 4.6, 0.85, p.x + 2.6, y + 2.3, p.z, '#cfc7b8');
    box(stoneParts, 6.6, 0.8, 0.95, p.x, y + 4.9, p.z, '#d8d0c0');
    box(stoneParts, 7.2, 0.28, 1.15, p.x, y + 5.45, p.z, '#c8bfae');
    box(stoneParts, 3.2, 0.16, 0.16, p.x, y + 4.3, p.z, '#efe6c8');
  }

  function findWater() {
    // 광장에서 16~34m 떨어진 곳에서 물(지면이 수면보다 낮은 곳)을 찾아요
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * TAU + 0.21;
      for (const d of [20, 26, 32, 14]) {
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const g1 = gY(x, z);
        if (!(g1 < water - 0.15)) continue;
        // 다리 방향: 물을 가로지르는 쪽
        const ax = x + Math.cos(a) * 5.5, az = z + Math.sin(a) * 5.5;
        const bx = x - Math.cos(a) * 5.5, bz = z - Math.sin(a) * 5.5;
        if (gY(ax, az) < water - 0.1 && gY(bx, bz) < water - 0.1) continue;
        return { x, z, a };
      }
    }
    return null;
  }

  function buildBridge(w) {
    const deckY = water + 0.55;
    const dirx = Math.cos(w.a), dirz = Math.sin(w.a);
    const len = 12, wid = 2.0;
    for (let i = -len / 2; i <= len / 2; i += 0.9) {
      const x = w.x + dirx * i, z = w.z + dirz * i;
      box(woodParts, wid, 0.13, 0.85, x, deckY, z, i % 2 ? '#a57b4f' : '#b5895a', w.a + Math.PI / 2);
      if (Math.abs(i) % 2 < 1) {
        for (const s of [-1, 1]) {
          box(woodParts, 0.1, 0.9, 0.1, x + dirz * s * wid / 2, deckY + 0.45, z - dirx * s * wid / 2, '#8a6a44');
        }
      }
    }
    for (const s of [-1, 1]) {
      const x = w.x + dirz * s * wid / 2, z = w.z - dirx * s * wid / 2;
      box(woodParts, 0.09, 0.09, len, x, deckY + 0.86, z, '#a2805a', w.a + Math.PI / 2);
    }
    // 양쪽 접속 램프
    for (const s of [-1, 1]) {
      const ex = w.x + dirx * s * (len / 2 + 2), ez = w.z + dirz * s * (len / 2 + 2);
      const gy = gY(ex, ez);
      box(woodParts, wid, Math.max(0.15, deckY - gy), 2.2, ex, Math.max(0.15, deckY - gy) / 2 + gy, ez, '#a8834f', w.a + Math.PI / 2);
    }
    return { x: w.x, z: w.z, y: deckY, a: w.a };
  }

  /* ───────────── 여행 구역: 변두리 초소 · 숲길 · 유적 ─────────────
     다리(또는 관문) 너머로 길이 이어지고, 초소와 유적이 차례로 서 있어요.
     모두 병합 지오메트리·인스턴스라 그리는 값이 거의 안 늘어나요. */
  const gatePt = bridgeInfo ? { x: bridgeInfo.x, z: bridgeInfo.z } : at(0, PLAZA_R + 13.5);
  const outDir = bridgeInfo ? { x: Math.cos(bridgeInfo.a), z: Math.sin(bridgeInfo.a) } : { x: fx, z: fz };
  const outpostC = { x: gatePt.x + outDir.x * 22, z: gatePt.z + outDir.z * 22 };
  const ruinC = { x: gatePt.x + outDir.x * 42, z: gatePt.z + outDir.z * 42 };
  const regionPts = {
    plaza: { x: cx, z: cz },
    gate: gatePt,
    bridge: bridgeInfo ? { x: bridgeInfo.x, z: bridgeInfo.z } : { x: at(0, PLAZA_R + 8).x, z: at(0, PLAZA_R + 8).z },
    outpost: outpostC,
    ruins: ruinC,
  };

  // 다리/관문 → 초소 → 유적까지 이어지는 숨길(돌판)과 길잡이 돌
  {
    const ax = outDir.x, az = outDir.z, px = -az, pz = ax;
    const from = bridgeInfo ? 7.5 : PLAZA_R + 8;
    const to = Math.hypot(ruinC.x - gatePt.x, ruinC.z - gatePt.z) + 4;
    for (let d = from; d < to + 30; d += 1.35) {
      const x = gatePt.x + ax * d, z = gatePt.z + az * d;
      const y = gY(x, z);
      const sway = Math.sin(d * 0.7) * 0.32;
      box(stoneParts, 1.5, 0.1, 0.95, x + px * sway, y + 0.05, z + pz * sway, d % 3 < 1 ? '#c7bda6' : '#bdb39c', Math.atan2(ax, az) + Math.PI / 2);
      if (d % 9 < 1.35) box(stoneParts, 0.34, 0.9, 0.34, x + px * 2.2, y + 0.45, z + pz * 2.2, '#cfc7b8', Math.atan2(ax, az));
    }
  }

  // 변두리 초소: 말뚝 울타리 + 망대 + 깃발 + 모닥불
  {
    const { x: ox, z: oz } = outpostC;
    const y0 = gY(ox, oz);
    const ax = outDir.x, az = outDir.z, px = -az, pz = ax;
    const ry = Math.atan2(ax, az);
    for (let i = -5; i <= 5; i++) {
      const x = ox + px * i * 1.15, z = oz + pz * i * 1.15;
      box(woodParts, 0.22, 2.3, 0.22, x, gY(x, z) + 1.15, z, i % 2 ? '#7d5c3b' : '#6f5236', ry);
      if (i < 5) box(woodParts, 1.28, 0.16, 0.16, x + px * 0.57, gY(x, z) + 1.7, z + pz * 0.57, '#9a7448', ry);
    }
    // 망대
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = ox + px * sx * 1.5 - ax * 1.8 + ax * (sz > 0 ? 0 : 0), z = oz + pz * sx * 1.5 - az * 1.8;
      cyl(woodParts, 0.14, 0.18, 3.2, x, gY(x, z) + 1.6, z, '#6f5236', 7);
    }
    const tpx = ox - ax * 1.8, tpz = oz - az * 1.8;
    box(woodParts, 3.3, 0.22, 3.3, tpx, gY(tpx, tpz) + 3.25, tpz, '#8a6a44', ry);
    box(woodParts, 3.8, 0.16, 3.8, tpx, gY(tpx, tpz) + 4.55, tpz, '#b45a34', ry, 0.16);
    for (const sx of [-1, 1]) box(woodParts, 0.12, 1.1, 0.12, tpx + px * sx * 1.5, gY(tpx, tpz) + 3.9, tpz + pz * sx * 1.5, '#7d5c3b', ry);
    // 깃발
    cyl(woodParts, 0.08, 0.1, 4.6, ox + px * 2.6, y0 + 2.3, oz + pz * 2.6, '#5f4a33', 6);
    box(woodParts, 1.5, 0.85, 0.06, ox + px * 3.35, y0 + 4.15, oz + pz * 3.35, '#d8a24a', ry);
    // 모닥불 돌테
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const bx = ox + ax * 3.6 + Math.cos(a) * 0.78, bz = oz + az * 3.6 + Math.sin(a) * 0.78;
      box(stoneParts, 0.42, 0.3, 0.42, bx, gY(bx, bz) + 0.15, bz, '#8f8a80', a);
    }
  }
  // 모닥불 빛(작은 발광 구)
  const fireGlow = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb060 }));
  fireGlow.position.set(outpostC.x + outDir.x * 3.6, gY(outpostC.x + outDir.x * 3.6, outpostC.z + outDir.z * 3.6) + 0.42, outpostC.z + outDir.z * 3.6);
  group.add(fireGlow);

  // 유적: 부서진 아치 · 기둥 · 제단 (보스 무대)
  {
    const { x: ux, z: uz } = ruinC;
    const y0 = gY(ux, uz);
    const ry = Math.atan2(outDir.x, outDir.z);
    pushGeom(stoneParts, new THREE.CylinderGeometry(4.6, 4.9, 0.34, 24), '#a9a08d', ux, y0 + 0.17, uz, 0);
    pushGeom(stoneParts, new THREE.CylinderGeometry(2.1, 2.2, 0.22, 18), '#c2b9a4', ux, y0 + 0.42, uz, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.3;
      const px2 = ux + Math.cos(a) * 5.6, pz2 = uz + Math.sin(a) * 5.6;
      const h = 1.2 + (i * 37 % 11) * 0.24;
      const py = gY(px2, pz2);
      pushGeom(stoneParts, new THREE.CylinderGeometry(0.34, 0.42, h, 8), i % 3 ? '#b3ab98' : '#9a9488', px2, py + h / 2, pz2, 0);
      if (i % 2) box(stoneParts, 0.7, 0.24, 0.7, px2, py + h + 0.12, pz2, '#c8bfae', a);
    }
    // 아치 두 기둥과 윗돌 (한쪽은 부서져 기울어져 있어요)
    for (const s of [-1, 1]) {
      const ax2 = ux + Math.cos(ry + Math.PI / 2) * 2.6 * s, az2 = uz + Math.sin(ry + Math.PI / 2) * 2.6 * s;
      const py = gY(ax2, az2);
      pushGeom(stoneParts, new THREE.CylinderGeometry(0.44, 0.54, s < 0 ? 3.2 : 3.9, 9), '#b8b0a0', ax2, py + (s < 0 ? 1.6 : 1.95), az2, 0);
    }
    const lintx = ux + Math.cos(ry + Math.PI / 2) * 0.6, lintz = uz + Math.sin(ry + Math.PI / 2) * 0.6;
    box(stoneParts, 3.0, 0.42, 0.7, lintx, gY(lintx, lintz) + 4.0, lintz, '#c2b9a4', ry + Math.PI / 2, 0, 0.18);
  }
  // 유적에 떠 있는 룬 조각(가볍게 회전)
  const runeMat = new THREE.MeshBasicMaterial({ color: 0xbda6ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const runes = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), runeMat);
    const a = (i / 3) * TAU + 0.6;
    m.position.set(ruinC.x + Math.cos(a) * 3.2, gY(ruinC.x, ruinC.z) + 2.4 + i * 0.5, ruinC.z + Math.sin(a) * 3.2);
    group.add(m); runes.push(m);
  }

  // 숲길 반딧불(점 하나로 그리는 가벼운 점들)
  const flyCount = 46;
  const flyGeo = new THREE.BufferGeometry();
  const flyPos = new Float32Array(flyCount * 3);
  const flies = [];
  for (let i = 0; i < flyCount; i++) {
    const d = 8 + rand() * 54;
    const side = (rand() - 0.5) * 18;
    const x = gatePt.x + outDir.x * d - outDir.z * side, z = gatePt.z + outDir.z * d + outDir.x * side;
    flies.push({ x, z, y: gY(x, z) + 0.8 + rand() * 1.8, ph: rand() * TAU, r: 0.6 + rand() * 1.4 });
    flyPos[i * 3] = x; flyPos[i * 3 + 1] = flies[i].y; flyPos[i * 3 + 2] = z;
  }
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flyPts = new THREE.Points(flyGeo, new THREE.PointsMaterial({ color: 0xffe6a0, size: 0.13, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  flyPts.frustumCulled = false;
  group.add(flyPts);

  /* ───────────── 병합된 정적 메시 ───────────── */
  function mergeGeoms(list) {
    // 작은 병합기: position · normal · uv · color 를 이어 붙여요 (BufferGeometryUtils 없이)
    let total = 0;
    const parts = list.map((g) => { const ng = g.index ? g.toNonIndexed() : g; total += ng.attributes.position.count; return ng; });
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
    let o = 0;
    for (const g of parts) {
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color;
      pos.set(p.array, o * 3);
      if (n) nor.set(n.array, o * 3);
      if (u) uv.set(u.array, o * 2);
      if (c) col.set(c.array, o * 3);
      o += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }
  if (stoneParts.length) { const m = new THREE.Mesh(mergeGeoms(stoneParts), MAT.stone); m.receiveShadow = true; group.add(m); }
  if (woodParts.length) { const m = new THREE.Mesh(mergeGeoms(woodParts), MAT.wood); m.receiveShadow = true; group.add(m); }

  /* ───────────── 집 블록 그리기 ───────────── */
  const meshes = {};
  const blockCounts = {};
  for (const b of blocks) blockCounts[b.mat] = (blockCounts[b.mat] || 0) + 1;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  for (const key of Object.keys(blockCounts)) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const inst = new THREE.InstancedMesh(unitBox, m, blockCounts[key]);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.castShadow = false; inst.receiveShadow = true;
    inst.frustumCulled = false;
    group.add(inst);
    meshes[key] = inst;
  }
  const used = {};
  for (const b of blocks) { b.mesh = meshes[b.mat]; b.index = (used[b.mat] = (used[b.mat] ?? -1) + 1); }

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const dirty = new Set();
  const col = new THREE.Color();
  function write(b) {
    e3.set(b.tilt || 0, b.quat || 0, b.roll || 0, b.order || 'YXZ');
    q4.setFromEuler(e3);
    s3.set(b.w, b.h, b.d);
    m4.compose(v3.set(b.pos.x, b.pos.y, b.pos.z), q4, s3);
    b.mesh.setMatrixAt(b.index, m4);
  }
  function repaint(b) {
    col.set(b.tint ?? b.colour);
    b.mesh.setColorAt(b.index, col);
    if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
  }
  for (const b of blocks) { write(b); repaint(b); }
  for (const k in meshes) { meshes[k].instanceMatrix.needsUpdate = true; if (meshes[k].instanceColor) meshes[k].instanceColor.needsUpdate = true; }

  /* ───────────── 펫 · 주민 (인스턴스) ───────────── */
  const PET_N = 2;
  const petBody = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8).scale(1, 0.82, 1.15), new THREE.MeshLambertMaterial({ color: 0xffffff }), PET_N);
  const petHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), PET_N);
  petBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage); petHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  petBody.frustumCulled = petHead.frustumCulled = false;
  group.add(petBody, petHead);
  petBody.visible = petHead.visible = false;      // 도형 동물 대신 진짜 GLB(여우·토끼)를 써요
  const PET_COL = [0xf3e3c6, 0xd9b98c, 0xc9d8e8, 0xe8c4d0];
  const pets = [];
  for (let i = 0; i < PET_N; i++) {
    pets.push({ x: yard.x + rnd(-3, 3), z: yard.z + rnd(-3, 3), tx: 0, tz: 0, ph: rnd(0, TAU), sp: rnd(0.5, 1.1), wait: 0, flee: 0, yaw: 0 });
    petBody.setColorAt(i, col.setHex(PET_COL[i % PET_COL.length]));
    petHead.setColorAt(i, col.setHex(PET_COL[i % PET_COL.length]));
  }
  if (petBody.instanceColor) petBody.instanceColor.needsUpdate = true;
  if (petHead.instanceColor) petHead.instanceColor.needsUpdate = true;

  const FOLK_N = 3;
  const folkBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.29, 1.15, 8).translate(0, 0.72, 0), MAT.folk, FOLK_N);
  const folkHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 9, 7).translate(0, 1.45, 0), MAT.folkHead, FOLK_N);
  folkBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage); folkHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  folkBody.frustumCulled = folkHead.frustumCulled = false;
  group.add(folkBody, folkHead);
  folkBody.visible = folkHead.visible = false;    // 도형 주민 대신 진짜 3D 사람 모델
  const FOLK_COL = [0x8a9ec8, 0xc98f7a, 0x9dbf8f, 0xc8b06a, 0xb090c0, 0x7fa8a0];
  const folk = [];
  for (let i = 0; i < FOLK_N; i++) {
    folk.push({ a: (i / FOLK_N) * TAU, r: 5.4 + (i % 2) * 1.6, sp: (i % 2 ? 1 : -1) * rnd(0.11, 0.16), ph: rnd(0, TAU), x: cx, z: cz, yaw: 0, panic: 0 });
    folkBody.setColorAt(i, col.setHex(FOLK_COL[i % FOLK_COL.length]));
  }
  if (folkBody.instanceColor) folkBody.instanceColor.needsUpdate = true;

  /* ───────────── 이름 있는 마을 사람 (여행 안내) ───────────── */
  const NPCS = [
    { name: '마을 장로', c: 0x9fb7e8, u: 3.6, v: 3.2 },
    { name: '물지기 워터', c: 0x8fd3f0, u: -4.0, v: 7.6 },
    { name: '대장장이 구름', c: 0xe8b98a, u: 6.0, v: -4.6 },
  ];
  const npcBody = new THREE.CylinderGeometry(0.23, 0.3, 1.2, 9).translate(0, 0.7, 0);
  const npcHead = new THREE.SphereGeometry(0.19, 9, 7).translate(0, 1.5, 0);
  const npcs = NPCS.map((n, i) => {
    const p = at(n.u, n.v);
    const g = new THREE.Group();
    const body = new THREE.Mesh(npcBody, new THREE.MeshLambertMaterial({ color: n.c }));
    const head = new THREE.Mesh(npcHead, MAT.folkHead);
    g.add(body, head);
    body.visible = head.visible = false;          // 도형 대신 진짜 3D 사람 모델
    g.position.set(p.x, gY(p.x, p.z), p.z);
    g.rotation.y = Math.atan2(cx - p.x, cz - p.z);
    group.add(g);
    return { name: n.name, x: p.x, z: p.z, g, ph: i * 2.1, yaw: g.rotation.y };
  });
  /* ── 진짜 3D 사람·동물 (GLB) — 도형 주민/펫/NPC는 숨기고 이 모델들을 써요 ── */
  const actors = { folk: [], pets: [], npcs: [] };
  let actorsTried = false;
  async function initActors() {
    if (actorsTried || !bestiary) return;
    actorsTried = true;
    try {
      await bestiary.load('villager');
      await bestiary.load('fox');
      await bestiary.load('rabbit');
      for (let i = 0; i < FOLK_N; i++) actors.folk.push(await bestiary.take('villager', { h: 1.55 + (i % 2) * 0.07, tint: [0x8fb8e8, 0xc8a0e0, 0x9fd8b0][i % 3] }));
      for (let i = 0; i < PET_N; i++) actors.pets.push(await bestiary.take(i ? 'rabbit' : 'fox', { h: i ? 0.4 : 0.55, tint: i ? 0xe8d8c0 : 0xffe0b0 }));
      for (let i = 0; i < npcs.length; i++) actors.npcs.push(await bestiary.take('villager', { h: 1.62, tint: [0xc8b06a, 0x9fc0e0, 0xd8a0b0][i % 3] }));
    } catch (e) { }
  }
  setTimeout(initActors, 1500);

  // 장로 옆 작은 등
  {
    const p = at(2.4, 4.4), y = gY(p.x, p.z);
    cyl(woodParts, 0.06, 0.08, 1.5, p.x, y + 0.75, p.z, '#5f4a33', 6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
    head.position.set(p.x, y + 1.6, p.z);
    group.add(head);
    lampTops.push(head);
  }

  /* ───────────── 결계석: 광장 가장자리의 세 돌 — 되찾을 때마다 룬이 켜져요 ───────────── */
  const sealRingMat = new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const sealStoneMat = new THREE.MeshLambertMaterial({ color: 0xb8b0a0 });
  const sealGlowMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const sealRings = [];
  {
    const base = at(-2.2, -(PLAZA_R - 1.1));
    for (let i = 0; i < 3; i++) {
      const px = base.x + (i - 1) * 2.15, pz = base.z + (i - 1) * 0.5;
      const y = gY(px, pz);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.0 + i * 0.34, 0.46), sealStoneMat);
      st.position.set(px, y + (2.0 + i * 0.34) / 2, pz);
      st.rotation.y = s0.yaw + i * 0.24;
      st.castShadow = false; st.receiveShadow = true;
      group.add(st);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 + i * 0.04, 0.045, 6, 20), sealRingMat);
      ring.position.set(px, y + 1.55, pz);
      ring.rotation.y = s0.yaw;
      ring.visible = false;
      group.add(ring);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.34, 5.2, 8, 1, true), sealGlowMat);
      glow.position.set(px, y + 2.7, pz);
      glow.visible = false;
      group.add(glow);
      sealRings.push({ ring, glow });
    }
  }
  function updateSeals() {
    const n = story.seals || 0;
    sealRings.forEach((s, i) => { const on = i < n; s.ring.visible = on; s.glow.visible = on; });
  }

  /* ───────────── 마물(그림자) ───────────── */
  const WISP_N = (typeof window !== 'undefined' && window.__swordPadSpec) ? 4 : 6;
  const wisp = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), MAT.wisp, WISP_N);
  const wispCore = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 0), MAT.wispCore, WISP_N);
  wisp.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wispCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wisp.frustumCulled = wispCore.frustumCulled = false;
  group.add(wisp, wispCore);
  // 가짜 도형 마물은 쓰지 않아요 — 진짜 GLB(그림자 부엉이·트롤)만 보이게 숨깁니다 (v1.2.0)
  wisp.visible = false; wispCore.visible = false;
  // 빛나는 오라: 마물 하나에 스프라이트 하나(가벼운 덧그리기) — 멀리서도 바로 보여요
  const auraTex = (() => {
    const SZ = 64, c = document.createElement('canvas'); c.width = c.height = SZ;
    const g = c.getContext('2d'), r = SZ / 2;
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(210,160,255,0.95)');
    gr.addColorStop(0.35, 'rgba(150,90,255,0.45)');
    gr.addColorStop(1, 'rgba(90,40,160,0)');
    g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const aurora = new THREE.Group(); group.add(aurora);
  const auras = [];
  for (let i = 0; i < WISP_N; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    sp.scale.setScalar(3.2); sp.visible = false; aurora.add(sp); auras.push(sp);
  }
  const wisps = [];
  for (let i = 0; i < WISP_N; i++) wisps.push({ on: false, x: 0, z: 0, y: 0, tx: 0, tz: 0, hp: 1, maxHp: 1, ph: 0, rage: 0, boss: false, mirror: false, slow: 0, atk: 0, atkAt: -9, atkId: 0, model: null });

  const state = {
    peace: 100, kills: 0, waves: 0, nextWave: 6, threat: 0, calm: 0, level: 0, arena: false,
    started: false, lastSpawn: -99, boss: null, bossSpawned: false, bossKilled: 0, incoming: null,
  };

  /* ───────────── 여행 스토리(장) — 결계석을 찾아 떠나는 길 ─────────────
     초원 광장 → 바람 언덕(다리 너머) → 어둠의 제단. 곳곳의 결계석 조각을 되찾아
     마을의 결계를 다시 세워요. 세 곳을 마치면 같은 길이 더 세게 반복돼요(무한 수호). */
  const CHAPTERS = [
    { ch: '1장 · 초원 광장', goal: '그림자 3마리 · 결계석 조각', kills: 3, region: 'plaza', boss: true, bossName: '결계를 삼킨 거인', weather: 'clear', seal: 1,
      line: '광장의 결계석에 금이 갔어. 그림자를 쫓아내고 조각을 되찾자.' },
    { ch: '2장 · 바람 언덕', goal: '그림자 4마리 · 바람 언덕', kills: 4, region: 'bridge', boss: true, bossName: '바람을 먹은 거인', weather: 'sunset', seal: 2,
      line: '다리 너머 바람 언덕에도 결계석이 있어. 바람이 이상해…' },
    { ch: '3장 · 어둠의 제단', goal: '마지막 결계석 · 어둠의 군주', kills: 3, region: 'ruins', boss: true, bossName: '어둠의 군주', weather: 'fog', seal: 3,
      line: '유적의 제단이 마지막 결계석을 삼켰어. 어둠의 군주를 쓰러뜨려!' },
    // 4장은 히든 에필로그 — 기존 에셋의 색과 크기만 바꾼 거울상 보스라 용량이 늘지 않아요.
    { ch: '4장 · 거울의 못', goal: '거울상 보스 · 어둠의 구름', kills: 3, region: 'ruins', boss: true, bossName: '거울상 구름', weather: 'night', seal: 3, mirror: true,
      line: '결계가 돌아온 줄 알았더니… 못에 비친 내 그림자가 웃고 있어.' },
  ];
  const story = { i: 0, got: 0, minions: 0, need: CHAPTERS[0].kills + 1, done: false, cleared: 0, at: 0, cycle: 0, seals: 0 };
  const chapterNow = () => CHAPTERS[Math.min(story.i, CHAPTERS.length - 1)];

  /* ───────────── 움직임(블록 물리) ───────────── */
  let awake = 0;
  function step(dt) {
    if (!awake) return;
    let any = 0;
    dirty.clear();
    const budget = state.level >= 3 ? 160 : state.level >= 2 ? 260 : 400;
    let done = 0;
    for (const b of blocks) {
      if (!b.awake) continue;
      if (done++ > budget) { b.awake = false; continue; }
      any++;
      b.vel.y -= GRAV * dt;
      b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; b.pos.z += b.vel.z * dt;
      b.quat += b.spin * dt;
      b.roll = (b.roll || 0) + b.spin * dt * 0.6;
      b.spin *= Math.max(0, 1 - 1.6 * dt);
      const floor = gY(b.pos.x, b.pos.z) + b.h * 0.5;
      if (b.pos.y <= floor) {
        b.pos.y = floor;
        if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.22;
        b.vel.x *= Math.max(0, 1 - 5 * dt); b.vel.z *= Math.max(0, 1 - 5 * dt);
        b.spin *= Math.max(0, 1 - 6 * dt);
        const sp = Math.abs(b.vel.x) + Math.abs(b.vel.y) + Math.abs(b.vel.z) + Math.abs(b.spin);
        if (sp < 0.35) { b.awake = false; b.vel.x = b.vel.y = b.vel.z = 0; b.spin = 0; }
      }
      if (b.pos.y < -40) { b.pos.x = b.home.x; b.pos.y = b.home.y + 6; b.pos.z = b.home.z; b.vel.x = b.vel.y = b.vel.z = 0; }
      write(b);
      dirty.add(b.mat);
    }
    for (const k of dirty) meshes[k].instanceMatrix.needsUpdate = true;
    awake = any;
  }

  /* ───────────── 마법이 닿으면 ───────────── */
  function blast(x, y, z, radius, power = 1) {
    let n = 0;
    const r2 = radius * radius;
    const lim = state.level >= 3 ? 90 : state.level >= 2 ? 150 : 1e9;
    for (const b of blocks) {
      if (n >= lim) break;
      const dx = b.pos.x - x, dy = b.pos.y - y, dz = b.pos.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const k = (1 - d / radius) ** 1.4 * power * (b.frozen ? 1.5 : 1);
      const inv = 1 / Math.max(0.35, d);
      b.vel.x += dx * inv * k * 13;
      b.vel.z += dz * inv * k * 13;
      b.vel.y += (0.6 + 0.5 * Math.random()) * k * 11 + dy * inv * k * 5;
      b.spin += (Math.random() - 0.5) * k * 9;
      b.awake = true; n++;
      if (!b.tint && power > 0.5) { b.tint = '#4a3a30'; repaint(b); }
      if (b.frozen) { b.frozen = false; b.tint = '#8d877b'; repaint(b); }
    }
    awake = Math.max(awake, n);
    startle(x, z, radius + 6);
    // 마물도 함께 맞아요
    for (const w of wisps) {
      if (!w.on) continue;
      if (Math.hypot(w.x - x, w.z - z) < radius + 1.2 && Math.abs(w.y - y) < radius + 2) hurt(w, power);
    }
    return n;
  }

  function pull(x, y, z, radius, power, dt) {
    let n = 0;
    const r2 = radius * radius;
    for (const b of blocks) {
      const dx = x - b.pos.x, dy = y - b.pos.y, dz = z - b.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2 || d2 < 0.09) continue;
      const d = Math.sqrt(d2);
      const k = (1 - d / radius) ** 1.5 * power * dt * 26;
      b.vel.x += (dx / d) * k; b.vel.y += (dy / d) * k; b.vel.z += (dz / d) * k;
      b.spin += 2 * dt;
      b.awake = true; n++;
    }
    for (const w of wisps) {
      if (!w.on) continue;
      const dx = x - w.x, dz = z - w.z, d = Math.hypot(dx, dz);
      if (d < radius && d > 0.2) { w.x += (dx / d) * power * dt * 4; w.z += (dz / d) * power * dt * 4; }
    }
    if (n) awake = Math.max(awake, n);
    return n;
  }

  function gust(x, z, dx, dz, wide, power, dt) {
    let n = 0;
    for (const b of blocks) {
      const along = (b.pos.x - x) * dx + (b.pos.z - z) * dz;
      if (along < -1 || along > 14) continue;
      const side = Math.abs((b.pos.x - x) * -dz + (b.pos.z - z) * dx);
      if (side > wide) continue;
      const k = (1 - side / wide) * power * dt * 9;
      b.vel.x += dx * k; b.vel.z += dz * k; b.vel.y += k * 0.22;
      b.awake = true; n++;
    }
    if (n) awake = Math.max(awake, n);
    return n;
  }

  function frost(x, z, radius, amount = 1) {
    const r2 = radius * radius;
    for (const b of blocks) {
      const dx = b.pos.x - x, dz = b.pos.z - z;
      if (dx * dx + dz * dz > r2) continue;
      if (b.frozen && amount >= 1) continue;
      b.frozen = true;
      b.tint = '#bcd7e8'; repaint(b);
    }
    for (const w of wisps) if (w.on && Math.hypot(w.x - x, w.z - z) < radius) { w.rage = Math.max(0, w.rage - 0.5); w.slow = 1.4; }
  }

  function thaw(x, z, radius) {
    const r2 = radius * radius;
    for (const b of blocks) {
      if (!b.frozen) continue;
      const dx = b.pos.x - x, dz = b.pos.z - z;
      if (dx * dx + dz * dz > r2) continue;
      b.frozen = false; b.tint = null; repaint(b);
    }
  }

  /* ───────────── 수호 루프 · 여행 스토리 ───────────── */
  let onStory = null;
  const chapterRegion = () => regionPts[chapterNow().region] || regionPts.plaza;

  /** 플레이어 앞쪽 12~22m에 자리를 잡아요 (장의 지역 쪽을 바라보게) */
  function spawnPos(dist) {
    const p = playerAt();
    const f = chapterRegion();
    const base = Math.atan2(f.x - p.x, f.z - p.z);
    // v1.3.0: 화면에 뚝 튀어나오지 않게 — 26m 밖, 그리고 보는 방향(±42°) 밖에서 나타나요.
    const yaw = Number(world?.walker?.yaw) || 0;
    let a = base + (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 1.4);
    for (let i = 0; i < 8; i++) {
      const dx = Math.sin(a), dz = Math.cos(a);
      const dot = dx * Math.sin(yaw) + dz * Math.cos(yaw);   // 1에 가까우면 정면
      if (dot < 0.66) break;                                  // ±49° 밖이면 OK
      a += (dot > 0 ? 0.5 : -0.5);
    }
    const r = dist;
    return { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r, a };
  }

  function place(w, p, boss) {
    w.on = true; w.boss = !!boss; w.ph = Math.random() * TAU;
    w.emerge = w.emergeMax = boss ? 1.15 : 0.85;        // 작게 나타나 제 크기로 (팝인 방지)
    w.slow = 0; w.rage = 0; w.atk = 0; w.atkAt = t - 3; w.x = p.x; w.z = p.z; w.y = gY(p.x, p.z) + 1.25;
    if (bestiary) {
      if (w.model) { bestiary.give(w.model); w.model = null; }
      const key = boss ? 'troll' : 'owl';
      try {
        if (!bestiary.ready.includes(key)) {
          bestiary.load(key).then(() => { if (w.on && !w.model) place(w, p, boss); }).catch(() => { });
        } else {
          w.model = bestiary.take(key, {
            shadow: true, h: boss ? (w.mirror ? 3.6 : 3.4) : 1.15,
            tint: boss ? (w.mirror ? 0x9fe4ff : 0x7a5a9a) : 0x7a5a9a,
          });
        }
      } catch (e) { }
    }
  }

  function spawnWave(nowT) {
    if (nowT - state.lastSpawn < 2.0) return 0;
    state.lastSpawn = nowT;
    state.waves++;
    const ch = chapterNow();
    let made = 0;
    // 1) 그림자 웨이브 → 2) 다 쫓아낸 뒤 거인 보스
    if (ch.boss && story.minions >= ch.kills && !state.bossSpawned) {
      const w = wisps.find((x) => !x.on) || wisps[0];
      place(w, spawnPos(26 + Math.random() * 7), true);
      w.mirror = !!ch.mirror;
      w.hp = w.maxHp = 14 + story.cycle * 4 + story.i * 2 + (ch.mirror ? 4 : 0);
      state.bossSpawned = true; state.boss = w; made++;
      try { onStory?.({ boss: true, name: ch.bossName, mirror: !!ch.mirror }); } catch (e) { }
      return made;
    }
    if (story.minions >= ch.kills) return 0;
    let live = wisps.filter((x) => x.on && !x.boss).length;
    const many = story.i >= 1 ? 2 : 1;
    for (const w of wisps) {
      if (w.on || made >= many || live >= 3) continue;
      if (w === state.boss) continue;
      place(w, spawnPos(26 + Math.random() * 9), false);
      w.hp = w.maxHp = 2;
      made++; live++;
    }
    return made;
  }

  function hurt(w, power) {
    if (!w.on) return false;
    const dmg = 0.6 + power;
    w.hp -= dmg;
    w.rage = 1;
    try { onHit?.({ x: w.x, y: w.y + (w.boss ? 1.6 : 0.7), z: w.z, dmg: Math.round(dmg * 16), name: w.boss ? '그림자 거인' : '그림자 부엉이', boss: !!w.boss, kill: w.hp <= 0, kind: 'shadow' }); } catch (e) { }
    if (w.hp > 0) return false;
    w.on = false;
    if (w.model) { try { bestiary?.give(w.model); } catch (e) { } w.model = null; }
    state.kills++;
    story.got++;
    if (w.boss) {
      state.bossKilled++;
      state.boss = null;
      state.peace = Math.min(100, state.peace + 18);
      try { onHit?.({ bossDown: true, name: '그림자 거인', x: w.x, y: w.y, z: w.z, dmg: 0 }); } catch (e) { }
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * TAU, r = 1 + Math.random() * 3.2;
        const x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r;
        startle(x, z, 7);
      }
    } else {
      story.minions++;
      state.peace = Math.min(100, state.peace + 4);
    }
    checkChapter();
    return true;
  }

  function checkChapter() {
    const ch = chapterNow();
    const bossOk = !ch.boss || state.bossKilled > 0;
    if (story.minions >= ch.kills && bossOk) advanceChapter();
  }

  function advanceChapter() {
    const done = chapterNow();
    story.cleared++;
    story.got = 0; story.minions = 0;
    story.seals = Math.min(3, story.seals + 1);
    state.seals = story.seals;
    updateSeals();
    const sealed = story.seals >= 3;
    if (story.i >= CHAPTERS.length - 1) { story.cycle++; story.i = 0; }
    else story.i++;
    const ch = chapterNow();
    story.need = ch.kills + 1;
    story.at = t;
    state.bossSpawned = false; state.boss = null; state.bossKilled = 0;
    state.peace = Math.min(100, state.peace + 10);
    try { onStory?.({ next: ch, done, cycle: story.cycle, seals: story.seals, sealed }); } catch (e) { }
  }

  /** 주먹을 휘둘러 만든 검기 — 부채꼴 안의 마물을 베고 블록을 밀어요 */
  function slash(x, z, dx, dz, radius = 7, power = 1) {
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    let hits = 0;
    for (const w of wisps) {
      if (!w.on) continue;
      const wx = w.x - x, wz = w.z - z;
      const d = Math.hypot(wx, wz);
      if (d > radius + 0.8) continue;
      if (d > 0.4 && (wx * ux + wz * uz) / d < 0.42) continue;   // 65° 부채꼴
      if (hurt(w, power)) hits++;
    }
    for (const b of blocks) {
      const bx = b.pos.x - x, bz = b.pos.z - z;
      const d = Math.hypot(bx, bz);
      if (d > radius || d < 0.05) continue;
      if ((bx * ux + bz * uz) / d < 0.45) continue;
      const k = (1 - d / radius) * power;
      b.vel.x += bx / d * k * 7; b.vel.z += bz / d * k * 7;
      b.vel.y += k * 4; b.spin += (Math.random() - 0.5) * 4;
      b.awake = true;
    }
    return hits;
  }

  function addPeace(n) { state.peace = clamp(state.peace + n, 0, 100); }

  /** 결계·반사로 마물을 밀쳐 내기 */
  function repel(x, z, r, power = 1) {
    let n = 0;
    for (const w of wisps) {
      if (!w.on) continue;
      const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz) || 1;
      if (d > r) continue;
      const k = (1 - d / r) * power * 2.6;
      w.x += (dx / d) * k; w.z += (dz / d) * k;
      w.rage = Math.max(0, w.rage - 0.4);
      n++;
    }
    return n;
  }

  function startle(x, z, r) {
    for (const p of pets) { if (Math.hypot(p.x - x, p.z - z) < r) { p.flee = 1.2; p.tx = p.x + (p.x - x) * 0.6 + rnd(-2, 2); p.tz = p.z + (p.z - z) * 0.6 + rnd(-2, 2); } }
    for (const f of folk) { if (Math.hypot(f.x - x, f.z - z) < r) f.panic = 1.6; }
  }

  function reset() {
    for (const b of blocks) {
      b.pos.x = b.home.x; b.pos.y = b.home.y; b.pos.z = b.home.z;
      b.vel.x = b.vel.y = b.vel.z = 0; b.spin = 0; b.awake = false; b.frozen = false; b.tint = null; b.roll = b.rz || 0; b.quat = b.ry;
      write(b); repaint(b);
    }
    for (const k in meshes) { meshes[k].instanceMatrix.needsUpdate = true; if (meshes[k].instanceColor) meshes[k].instanceColor.needsUpdate = true; }
    for (const w of wisps) { w.on = false; w.boss = false; w.mirror = false; w.atk = 0; w.atkAt = -9; if (w === state.boss) state.boss = null; }
    state.incoming = null;
    awake = 0;
    state.peace = 100; state.kills = 0; state.waves = 0; state.threat = 0;
    state.boss = null; state.bossSpawned = false; state.bossKilled = 0;
    story.i = 0; story.got = 0; story.minions = 0; story.need = CHAPTERS[0].kills + 1; story.cycle = 0; story.cleared = 0; story.seals = 0; state.seals = 0;
    updateSeals();
  }

  /* ───────────── 매 프레임 ───────────── */
  let t = 0, threatT = 0, visT = 0;
  function update(dt) {
    t += dt;
    // 🚀 마을 컬링(v1.1.1): 홈 마을에서 멀어졌으면(62m 밖) 그리지도, 계산도 하지 않아요.
    //    예전엔 다른 마을로 떠나도 주민·펌·마물·블록 물리를 매 프레임 다 돌렸어요.
    visT += dt;
    if (visT > 0.25) { visT = 0; refreshVisible(); }
    if (!group.visible) return;
    step(dt);

    // 펫: 목장 안을 어슬렁, 놀라면 잠깐 달아나요
    for (let i = 0; i < PET_N; i++) {
      const p = pets[i];
      if (p.flee > 0) p.flee -= dt;
      if (!p.tx && !p.tz) { p.tx = yard.x + rnd(-3, 3); p.tz = yard.z + rnd(-3, 3); }
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.4 || p.wait > 0) {
        if (p.wait > 0) p.wait -= dt;
        else { p.wait = rnd(0.6, 2.6); p.tx = yard.x + rnd(-3, 3); p.tz = yard.z + rnd(-3, 3); }
      } else {
        const sp = p.flee > 0 ? 4.2 : p.sp;
        p.x += dx / d * sp * dt; p.z += dz / d * sp * dt;
        p.yaw = Math.atan2(dx, dz);
      }
      // 목장 밖으로는 못 나가요
      const ex = p.x - yard.x, ez = p.z - yard.z, ed = Math.hypot(ex, ez), lim = yard.half - 0.4;
      if (ed > lim) { p.x = yard.x + ex / ed * lim; p.z = yard.z + ez / ed * lim; p.tx = p.x; p.tz = p.z; }
      const gy = gY(p.x, p.z) + 0.32 + Math.sin(t * 4 + p.ph) * 0.04;
      const pa = actors.pets[i];
      if (pa && !state.arena) bestiary?.pose(pa, p.x, gY(p.x, p.z), p.z, p.yaw, p.flee > 0 ? 'run' : 'walk');
      q4.setFromAxisAngle(v3.set(0, 1, 0), p.yaw);
      m4.compose(s3.set(p.x, gy, p.z), q4, v3.set(1, 1, 1));
      petBody.setMatrixAt(i, m4);
      m4.compose(s3.set(p.x + Math.sin(p.yaw) * 0.34, gy + 0.2, p.z + Math.cos(p.yaw) * 0.34), q4, v3.set(1, 1, 1));
      petHead.setMatrixAt(i, m4);
    }
    petBody.instanceMatrix.needsUpdate = petHead.instanceMatrix.needsUpdate = true;

    // 주민: 광장을 돌아요 (놀라면 잠깐 빠르게)
    for (let i = 0; i < FOLK_N; i++) {
      const f = folk[i];
      if (f.panic > 0) f.panic -= dt;
      f.a += f.sp * dt * (f.panic > 0 ? 3.4 : 1);
      const nx = cx + Math.cos(f.a) * f.r, nz = cz + Math.sin(f.a) * f.r;
      f.yaw = Math.atan2(nx - f.x, nz - f.z) || f.yaw;
      f.x = nx; f.z = nz;
      const gy = gY(f.x, f.z) + Math.abs(Math.sin(t * 5 + f.ph)) * 0.04;
      const fa = actors.folk[i];
      if (fa && !state.arena) bestiary?.pose(fa, f.x, gY(f.x, f.z), f.z, f.yaw, f.panic > 0 ? 'run' : 'walk');
      q4.setFromAxisAngle(v3.set(0, 1, 0), f.yaw);
      m4.compose(s3.set(f.x, gy, f.z), q4, v3.set(1, 1, 1));
      folkBody.setMatrixAt(i, m4);
      folkHead.setMatrixAt(i, m4);
    }
    folkBody.instanceMatrix.needsUpdate = folkHead.instanceMatrix.needsUpdate = true;

    // 마물: 마을로 다가와요. 보스는 체력이 줄수록 빨라져요.
    let live = 0, nearD = 1e9, nearA = 0, inc = null, incEta = 9;
    const pp = playerAt();
    for (let i = 0; i < WISP_N; i++) {
      const w = wisps[i];
      const au = auras[i];
      if (!w.on) { m4.makeScale(0, 0, 0); wisp.setMatrixAt(i, m4); wispCore.setMatrixAt(i, m4); if (au) au.visible = false; continue; }
      live++;
      const dx = cx - w.x, dz = cz - w.z, d = Math.hypot(dx, dz) || 1;
      let sp = (1.05 + story.cleared * 0.03) * (w.slow > 0 ? 0.45 : 1);
      if (w.boss) sp = (0.8 + (1 - Math.max(0, w.hp) / w.maxHp) * 1.15) * (w.slow > 0 ? 0.5 : 1);
      if (w.slow > 0) w.slow -= dt;
      const dd0 = Math.hypot(w.x - pp.x, w.z - pp.z);
      // ── 공격 예고: 플레이어 가까이 오면 잠깐 겨눠요. 이 0.4~0.6초 사이에 결계를 펴면 반사! ──
      if (w.atk > 0) {
        w.atk = Math.max(0, w.atk - dt);
        w.x += Math.sin(t * 40 + w.ph) * 0.0035;
        if (w.atk <= 0) {
          const d2 = Math.hypot(w.x - pp.x, w.z - pp.z);
          if (d2 < 4.2) {
            state.peace = Math.max(0, state.peace - (w.boss ? 4 : 2)); state.lastHit = t; startle(w.x, w.z, 6);
            try { onPlayerHit?.({ dmg: w.boss ? 4 : 2, x: w.x, y: w.y, z: w.z, boss: !!w.boss }); } catch (e) { }
          }
          w.x += (w.x - pp.x) / Math.max(0.6, d2) * 1.3;
          w.z += (w.z - pp.z) / Math.max(0.6, d2) * 1.3;
          w.atkAt = t;
        } else if (w.atk < incEta) {
          incEta = w.atk;
          inc = { id: 'w' + i + ':' + w.atkId, x: w.x, y: w.y, z: w.z, eta: w.atk, boss: !!w.boss };
        }
      } else if (dd0 < 6.4 && t - w.atkAt > 5.0 && !(w.slow > 0)) {
        w.atk = w.boss ? 0.85 : 0.62; w.atkAt = t; w.atkId++;
        incEta = w.atk;
        inc = { id: 'w' + i + ':' + w.atkId, x: w.x, y: w.y, z: w.z, eta: w.atk, boss: !!w.boss };
      } else {
        w.x += dx / d * sp * dt; w.z += dz / d * sp * dt;
      }
      const gy = gY(w.x, w.z) + (w.boss ? 2.1 : 1.25) + Math.sin(t * 2.2 + w.ph) * (w.boss ? 0.3 : 0.18);
      w.y = gy;
      if (w.model) {
        const base = gy - (w.boss ? 2.1 : 1.25);
        const yaw = Math.atan2(pp.x - w.x, pp.z - w.z);
        bestiary?.pose(w.model, w.x, base + Math.sin(t * 2.4 + w.ph) * 0.06, w.z, yaw, w.atk > 0 ? 'run' : w.slow > 0 ? 'idle' : 'walk');
        // 소환 등장: 그림자 오라 속에서 작게 → 제 크기로
        if (w.emerge > 0) {
          const e = 1 - w.emerge / (w.emergeMax || 0.85);
          w.model.holder.scale.setScalar(0.28 + 0.72 * (1 - Math.pow(1 - e, 3)));
        } else {
          w.model.holder.scale.setScalar(1);
        }
      }
      if (w.emerge > 0) w.emerge = Math.max(0, w.emerge - dt);
      const base = w.boss ? (w.mirror ? 3.4 : 3.0) : 1;
      const sc = base * (1 + (w.rage > 0 ? w.rage * (w.boss ? 0.18 : 0.25) : 0) + (w.atk > 0 ? 0.16 : 0));
      if (w.rage > 0) w.rage = Math.max(0, w.rage - dt * 0.9);
      q4.setFromEuler(e3.set(t * (w.boss ? 0.32 : 0.6) + w.ph, t * (w.boss ? 0.5 : 0.9) + w.ph, 0));
      m4.compose(s3.set(w.x, gy, w.z), q4, v3.set(sc, sc, sc));
      wisp.setMatrixAt(i, m4);
      m4.compose(s3.set(w.x, gy, w.z), q4, v3.set(sc * 1.05, sc * 1.05, sc * 1.05));
      wispCore.setMatrixAt(i, m4);
      if (au) {
        au.visible = true;
        au.position.set(w.x, gy + 0.15, w.z);
        const pulse = 1 + 0.08 * Math.sin(t * 3 + w.ph);
        au.scale.setScalar((w.boss ? 10.5 : 3.4) * pulse);
        au.material.opacity = (w.boss ? 0.85 : 0.7) * (0.75 + 0.25 * Math.sin(t * 2.4 + w.ph));
        au.material.color.setHex(w.mirror ? 0x9fe4ff : (w.boss ? 0xffb0c8 : 0xc9a2ff));
      }
      const dd = Math.hypot(w.x - pp.x, w.z - pp.z);
      if (dd < nearD) { nearD = dd; nearA = Math.atan2(w.x - pp.x, w.z - pp.z); }
      const hitR = PLAZA_R - (w.boss ? 2.4 : 1.2);
      if (Math.hypot(w.x - cx, w.z - cz) < hitR) {
        w.on = false;
        if (w.boss) { state.boss = null; state.bossSpawned = false; }
        state.peace = Math.max(0, state.peace - (w.boss ? 16 : 7));
        startle(w.x, w.z, 9);
        state.lastHit = t;
      }
    }
    state.incoming = inc;
    wisp.instanceMatrix.needsUpdate = wispCore.instanceMatrix.needsUpdate = true;
    if (auras[0]) for (const au of auras) if (au.visible && !au.parent) aurora.add(au);
    state.threat = live;
    state.nearD = nearD;
    state.nearA = nearA;

    // 이름 있는 마을 사람 자세 (낮은 빈도)
    if (t - (state.npcPoseAt || 0) > 0.5) {
      state.npcPoseAt = t;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i], a = actors.npcs[i];
        if (a && !state.arena) bestiary?.pose(a, n.x, gY(n.x, n.z), n.z, n.yaw, 'idle');
      }
    }
    // 등불은 밤에만 은은하게
    const dark = 0.55 + 0.45 * Math.sin(t * 0.05);
    for (const h of lampTops) h.material.color.setRGB(1, 0.94 * dark + 0.06, 0.72 * dark + 0.1);

    // 평화도: 아주 천천히 회복, 마물이 가까우면 회복이 멈춰요
    if (!live) state.peace = Math.min(100, state.peace + dt * 0.55);
    // 파도: 마물이 드문하면 다음 무리, 많으면 기다려요
    threatT += dt;
    const gap = state.chapterGap = live >= 3 ? 12 : live ? 7.5 : 4.6;
    if (threatT > gap && state.started) { threatT = 0; spawnWave(t); }
    // 반딧불: 아주 가볍게 흔들기
    if (t % 0.12 < dt) {
      const arr = flyGeo.attributes.position.array;
      for (let i = 0; i < flyCount; i++) {
        const f = flies[i];
        arr[i * 3] = f.x + Math.sin(t * 0.6 + f.ph) * f.r;
        arr[i * 3 + 1] = f.y + Math.sin(t * 1.3 + f.ph * 2) * 0.35;
        arr[i * 3 + 2] = f.z + Math.cos(t * 0.5 + f.ph) * f.r;
      }
      flyGeo.attributes.position.needsUpdate = true;
    }
    if (runes.length) for (let i = 0; i < runes.length; i++) {
      const m = runes[i];
      m.rotation.y = t * 0.4 + i;
      m.position.y = gY(ruinC.x, ruinC.z) + 2.3 + i * 0.5 + Math.sin(t * 0.9 + i) * 0.18;
    }
    if (fireGlow) fireGlow.material.color.setRGB(1, 0.62 + 0.12 * Math.sin(t * 7), 0.28);
    if (sealRings.length) for (const s of sealRings) if (s.ring.visible) { s.ring.rotation.z = t * 0.5; s.glow.material.opacity = 0.4 + 0.2 * Math.sin(t * 2); }
  }

  /* ───────────── 자세/디테일 ───────────── */
  function refreshVisible() {
    if (state.arena) { if (!group.visible) group.visible = true; return true; }
    const feet = world.walker?.feet;
    const dist = feet ? Math.hypot(feet.x - cx, feet.z - cz) : 0;
    const lim = state.level >= 3 ? 48 : 62;
    const on = dist < lim;
    if (group.visible !== on) group.visible = on;
    return on;
  }
  function setDetail(level) {
    state.level = level;
    // 50~60m 밖 마을은 그리지도 계산하지도 않아요 (다른 마을로 떠나면 드로우콜 0)
    refreshVisible();
  }

  function nearest(x, z, maxR) {
    let bd = maxR * maxR, found = null;
    for (const b of blocks) {
      const dx = b.pos.x - x, dz = b.pos.z - z, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; found = b; }
    }
    if (!found) return null;
    hitRef.x = found.pos.x; hitRef.y = found.pos.y; hitRef.z = found.pos.z; hitRef.d2 = bd; hitRef.on = true;
    return hitRef;
  }
  const hitRef = { x: 0, y: 0, z: 0, d2: 0, on: false };

  /** 가장 가까운 마물의 자리 (검사·연출용) */
  function threatNear() {
    let best = null, bd = 1e9;
    for (const w of wisps) {
      if (!w.on) continue;
      const d = Math.hypot(w.x - cx, w.z - cz);
      if (d < bd) { bd = d; best = w; }
    }
    return best ? { x: best.x, z: best.z, y: best.y, d: bd } : null;
  }

  /** 지금 마물이 있는 방향(월드 각도)과 거리 — HUD 나침반이 써요. */
  function threatInfo() { return state.threat ? { a: state.nearA, d: state.nearD, n: state.threat } : null; }

  /** 결투장 집중 모드 — 건물·나무·주민은 숨기고 그림자 마물(진짜 모델)만 남겨요 */
  function setArena(on) {
    state.arena = !!on;
    if (on) {
      for (const c of group.children) { if (c.userData.__av === undefined) c.userData.__av = c.visible; c.visible = false; }
      group.visible = true;                       // 마물 갱신은 계속 (모델은 group 밖 scene에 있어요)
      for (const w of wisps) if (w.model) w.model.holder.visible = true;
      for (const list of Object.values(actors)) for (const a of list) if (a) a.holder.visible = false;
    } else {
      for (const c of group.children) if (c.userData.__av !== undefined) { c.visible = c.userData.__av; delete c.userData.__av; }
      group.visible = refreshVisible();
    }
  }

  function dispose() {
    scene.remove(group);
    unitBox.dispose(); plazaGeo.dispose(); plazaTex.dispose();
    petBody.geometry.dispose(); petHead.geometry.dispose();
    folkBody.geometry.dispose(); folkHead.geometry.dispose();
    wisp.geometry.dispose(); wispCore.geometry.dispose();
    for (const k in meshes) { meshes[k].material.dispose(); meshes[k].dispose(); }
    for (const m of [MAT.stone, MAT.wood, MAT.water, MAT.glow, MAT.pet, MAT.folk, MAT.folkHead, MAT.wisp, MAT.wispCore]) { try { m.dispose(); } catch (e) { } }
    blocks.length = 0;
  }

  return {
    group, update, step, blast, pull, gust, frost, thaw, reset, nearest, dispose, setDetail, startle, threatInfo, addPeace, threatNear, spawnNow: () => spawnWave(t), slash, repel, setArena,
    incomingNow: () => state.incoming,
    get count() { return blocks.length; },
    get awake() { return awake; },
    get peace() { return state.peace; },
    get kills() { return state.kills; },
    get threats() { return state.threat; },
    get waves() { return state.waves; },
    get centre() { return { x: cx, z: cz }; },
    get yard() { return yard; },
    get bridge() { return bridgeInfo; },
    get regions() { return regionPts; },
    get npcs() { return npcs; },
    get story() {
      const ch = chapterNow();
      return {
        i: story.i, ch: ch.ch, goal: ch.goal, line: ch.line,
        got: Math.min(story.need, story.minions + (state.bossKilled > 0 ? 1 : 0)), need: story.need,
        minions: story.minions, kills: ch.kills, cycle: story.cycle, cleared: story.cleared,
        boss: !!ch.boss, bossName: ch.bossName, weather: ch.weather, seals: story.seals, mirror: !!ch.mirror,
      };
    },
    get boss() {
      const b = state.boss;
      if (!b || !b.on) return null;
      return { name: chapterNow().bossName, hp: Math.max(0, b.hp), max: b.maxHp, x: b.x, z: b.z, rate: b.hp / b.maxHp };
    },
    foes() {
      const out = [];
      for (let i = 0; i < wisps.length; i++) {
        const w = wisps[i];
        if (!w.on) continue;
        out.push({ i, x: w.x, y: w.y + (w.boss ? 1.9 : 0.9), z: w.z, hp: Math.max(0, w.hp), max: w.maxHp, boss: !!w.boss, mirror: !!w.mirror });
      }
      return out;
    },
    npcNear(x, z, maxR = 4.5) {
      let best = null, bd = maxR * maxR;
      for (const n of npcs) {
        const d2 = (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z);
        if (d2 < bd) { bd = d2; best = n; }
      }
      if (!best) return null;
      const ch = chapterNow();
      const lines = {
        0: '광장의 결계석이 금이 갔어. 그림자를 쫓아내고 조각을 되찾자.',
        1: '다리 너머 바람 언덕에도 결계석이 있어. 바람이 이상해…',
        2: '유적의 제단이 마지막 결계석을 삼켰어. 어둠의 군주를 쓰러뜨려!',
      };
      return { name: best.name, line: lines[story.i] || ch.line, d: Math.sqrt(bd), x: best.x, z: best.z };
    },
    set onStory(fn) { onStory = typeof fn === 'function' ? fn : null; },
    forceChapter(n) {
      story.i = clamp(Math.round(n), 0, CHAPTERS.length - 1);
      story.got = 0; story.minions = 0;
      story.need = chapterNow().kills + 1;
      state.bossSpawned = false; state.boss = null; state.bossKilled = 0;
      return CHAPTERS[story.i].ch;
    },
    bossNow() { story.minions = chapterNow().kills; return spawnWave(t); },
    begin() { state.started = true; updateSeals(); },
  };
}
