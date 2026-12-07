/* ⚔️ 소드 월드 v1.2.1 — Patch.gg 리믹스 4종의 '얼굴' (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   승룡님 제보: "다른 게임 리믹스 한 거 맞아? 다른 게임 요소가 안 보이는데"
   → 마을마다 그 게임에서만 나오는 구조물을 크게 세웁니다. 멀리서도 한눈에 구분돼요.

     🌿 초원     ← bruno-de-padua/small-magic : 마법 탑 + 도는 룬 고리 + 등불
     ❄️ 설원     ← blendi/wyrdholm            : 다섯 선돌 + 룬 + 모닥불(북부의 뿔)
     💧 유리 계곡 ← blendi/terrarium           : 유리 온실 돔 + 꽃밭 + 반딧불
     🌅 황혼 천공 ← blendi/solar               : 태양 원반 + 떠 있는 유적 섬 + 궤도 조각
     🏰 심연 성채 ← wyrdholm(심연)             : 성문 쌍탑 + 심연 룬 고리

   무게: 새 텍스처 0. 공유 지오메트리 + 낮은 폴리(합계 약 1.2만 삼각형), 재질은 Lambert/Basic 만.
        모두 각 마을 group 에 넣어 결투장 집중 모드에서 함께 숨겨져요. */

const TAU = Math.PI * 2;

export function createRemix({ THREE, lab, realms, log }) {
  const R = { t: 0, spin: [], bob: [], fire: [], built: false, groups: [] };
  if (!realms?.regions?.length) return { update() { }, get built() { return false; } };

  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
    cyl5: new THREE.CylinderGeometry(1, 1.12, 1, 6),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sph: new THREE.SphereGeometry(1, 12, 9),
    dome: new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI * 0.5),
    ico: new THREE.IcosahedronGeometry(1, 0),
    ring: new THREE.RingGeometry(0.86, 1, 28),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  const lam = (c, o) => new THREE.MeshLambertMaterial(o ? { color: c, ...o } : { color: c });
  const add = (c, o) => new THREE.MeshBasicMaterial({ color: c, ...(o || {}) });
  const MAT = {
    stone: lam(0xcfc6b4), dark: lam(0x4a4458), wood: lam(0x7a5a3a), leaf: lam(0x2e6a4a),
    snow: lam(0xeaf4fb), glass: new THREE.MeshLambertMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.26, side: THREE.DoubleSide }),
    glass2: new THREE.MeshLambertMaterial({ color: 0xd8f8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    glow: add(0xffe6a0, { transparent: true, opacity: 0.9, depthWrite: false }),
    cyan: add(0x9fe4ff, { transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }),
    violet: add(0xc9a2ff, { transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
    sun: add(0xffd08a, { transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
    fire: add(0xffa04a, { transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
  };

  /* 마을 이름표(리믹스 출처) — 캔버스 스프라이트 하나로 */
  function label(text, color) {
    const W = 512, H = 128;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    const r = 30;
    g.beginPath();
    g.moveTo(24 + r, 30); g.arcTo(W - 24, 30, W - 24, H - 30, r); g.arcTo(W - 24, H - 30, 24, H - 30, r);
    g.arcTo(24, H - 30, 24, 30, r); g.arcTo(24, 30, W - 24, 30, r); g.closePath();
    g.fillStyle = 'rgba(14,10,26,0.78)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = color || 'rgba(255,214,140,0.85)'; g.stroke();
    g.fillStyle = '#ffeecb';
    g.font = 'bold 46px "Palatino Linotype", Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 2);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false }));
    sp.scale.set(8.4, 2.1, 1);
    sp.renderOrder = 20;
    return sp;
  }

  function put(group, m, lx, ly, lz, ry) {
    m.position.set(lx, ly, lz);
    if (ry) m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = false;
    group.add(m);
    return m;
  }

  function build(reg) {
    const g = new THREE.Group();
    g.name = 'remix-' + reg.id;
    const Rr = reg.radius;
    const mk = (geo, mat, sx, sy, sz, lx, ly, lz, ry) => { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); put(g, m, lx, ly, lz, ry); return m; };
    reg.group.add(g);

    if (reg.id === 'plains') {
      /* ── small-magic: 마법 탑 ── */
      const tx = -Rr * 0.42, tz = -Rr * 0.34;
      const base = mk(GEO.cyl, MAT.stone, 2.6, 3.2, 2.6, tx, 1.6, tz);
      mk(GEO.cyl, lam(0xd8cfc0), 2.1, 4.2, 2.1, tx, 5.2, tz);
      mk(GEO.cyl, lam(0xe6ddcc), 1.5, 3.4, 1.5, tx, 8.9, tz);
      const roof = mk(GEO.cone, lam(0x6a5aa8), 2.2, 3.6, 2.2, tx, 12.2, tz);
      roof.rotation.y = 0.4;
      const orb = mk(GEO.sph, MAT.cyan, 0.7, 0.7, 0.7, tx, 14.6, tz);
      R.bob.push({ o: orb, base: 14.6, a: 0.22, s: 1.7 });
      // 도는 룬 고리 2겹
      const r1 = mk(new THREE.TorusGeometry(2.5, 0.05, 4, 40), MAT.cyan, 1, 1, 1, tx, 9.2, tz);
      r1.rotation.x = Math.PI / 2.1;
      const r2 = mk(new THREE.TorusGeometry(3.1, 0.035, 4, 44), MAT.violet, 1, 1, 1, tx, 6.4, tz);
      r2.rotation.x = Math.PI / 2.6;
      R.spin.push({ o: r1, s: 0.5 }, { o: r2, s: -0.34 });
      // 창문 등불 3개
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU;
        const w = mk(GEO.plane, MAT.glow, 0.7, 1.1, 1, tx + Math.cos(a) * 2.12, 5.4, tz + Math.sin(a) * 2.12, -a);
        R.fire.push({ o: w, a: 0.18 + i * 0.05 });
      }
      const lb = label('🪄 작은 마법의 탑', 'rgba(159,228,255,0.9)');
      lb.position.set(tx, 17.8, tz); g.add(lb);
    }

    if (reg.id === 'snow') {
      /* ── wyrdholm: 다섯 선돌 + 룬 + 모닥불 ── */
      const cx = Rr * 0.28, cz = -Rr * 0.24;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU - 0.4, r = 6.4;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const h = 4.4 + (i % 2) * 1.3;
        const st = mk(GEO.box, lam(0x9aa4b0), 1.25, h, 0.7, x, h / 2, z, a + 0.35);
        st.rotation.z = (i % 2 ? 1 : -1) * 0.045;
        mk(GEO.cone, MAT.snow, 1.4, 0.5, 0.9, x, h + 0.2, z, a);
        // 룬(빛나는 작은 조각)
        const rune = mk(GEO.box, MAT.cyan, 0.26, 0.5, 0.08, x + Math.cos(a + 1.57) * 0.4, h * 0.62, z + Math.sin(a + 1.57) * 0.4, a);
        R.fire.push({ o: rune, a: 0.28 + i * 0.03, c: true });
      }
      // 가운데 모닥불
      mk(GEO.cyl, lam(0x8a8f98), 1.3, 0.3, 1.3, cx, 0.15, cz);
      const fl = mk(GEO.cone, MAT.fire, 0.6, 1.5, 0.6, cx, 1.0, cz);
      R.bob.push({ o: fl, base: 1.0, a: 0.14, s: 4.2, squash: true });
      const hal = mk(GEO.ring, MAT.fire, 2.6, 2.6, 1, cx, 0.06, cz);
      hal.rotation.x = -Math.PI / 2;
      const lb = label('🪨 위르드홀름 선돌', 'rgba(159,228,255,0.85)');
      lb.position.set(cx, 8.6, cz); g.add(lb);
    }

    if (reg.id === 'garden') {
      /* ── terrarium: 유리 온실 돔 ── */
      const cx = -Rr * 0.3, cz = Rr * 0.26, rad = 6.2;
      mk(GEO.cyl, lam(0xd8e4ea), rad + 0.5, 0.5, rad + 0.5, cx, 0.25, cz);
      const dome = mk(GEO.dome, MAT.glass, rad, rad * 0.86, rad, cx, 0.5, cz);
      dome.renderOrder = 3;
      // 유리 뼈대(가로 고리 3겹 + 세로 기둥 8)
      const RH = rad * 0.86;                          // 돔 높이
      for (let i = 0; i < 3; i++) {
        const frac = 0.36 + i * 0.28;                 // 높이 비율
        const rr2 = rad * Math.sqrt(Math.max(0.02, 1 - frac * frac));
        const ring = mk(new THREE.TorusGeometry(rr2, 0.055, 4, 34), MAT.glass2, 1, 1, 1, cx, 0.5 + RH * frac, cz);
        ring.rotation.x = Math.PI / 2;
        ring.renderOrder = 4;
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const rib = mk(GEO.box, MAT.glass2, 0.1, RH * 0.92, 0.1, cx + Math.cos(a) * rad * 0.58, 0.5 + RH * 0.46, cz + Math.sin(a) * rad * 0.58, -a);
        rib.rotation.z = -0.1 * Math.cos(a);
        rib.renderOrder = 4;
      }
      // 꽃밭(안쪽) + 반딧불
      const cols = [0xffb0d0, 0xfff0a0, 0xc8b0ff, 0xa0e8ff];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, r = rad * (0.2 + (i % 5) * 0.12);
        const m = mk(GEO.ico, add(cols[i % 4], { transparent: true, opacity: 0.95 }), 0.22, 0.22, 0.22, cx + Math.cos(a) * r, 0.9 + (i % 3) * 0.12, cz + Math.sin(a) * r);
        R.bob.push({ o: m, base: m.position.y, a: 0.06, s: 2 + i * 0.2 });
      }
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const f = mk(GEO.sph, MAT.glow, 0.1, 0.1, 0.1, cx + Math.cos(a) * rad * 0.8, 1.6 + i * 0.5, cz + Math.sin(a) * rad * 0.8);
        R.bob.push({ o: f, base: f.position.y, a: 0.5, s: 0.9 + i * 0.17 });
      }
      const lb = label('🪴 테라리움 온실', 'rgba(159,228,255,0.9)');
      lb.position.set(cx, 13.0, cz); g.add(lb);
    }

    if (reg.id === 'dusk') {
      /* ── solar: 태양 원반 + 떠 있는 유적 섬 ── */
      const cx = Rr * 0.34, cz = -Rr * 0.3;
      const disc = mk(new THREE.CircleGeometry(4.2, 30), MAT.sun, 1, 1, 1, cx, 13.5, cz);
      disc.renderOrder = 2;
      R.spin.push({ o: disc, s: 0, face: true, cam: true });
      const halo = mk(new THREE.RingGeometry(4.4, 5.4, 34), MAT.sun, 1, 1, 1, cx, 13.5, cz);
      halo.renderOrder = 2; R.spin.push({ o: halo, s: 0.12, cam: true });
      // 떠 있는 섬 3개(뒤집힌 원뿔 + 위 잔해)
      const isl = [[-6.5, 7.5, 2.2], [5.0, 9.6, 1.7], [-1.5, 12.2, 1.3]];
      for (let i = 0; i < isl.length; i++) {
        const [ox, oy, sc] = isl[i];
        const x = cx + ox, z = cz + (i - 1) * 4.4;
        const rock = mk(GEO.cone, lam(0xb08a6a), sc * 2.4, sc * 2.0, sc * 2.4, x, oy, z);
        rock.rotation.x = Math.PI;                       // 아래로 뾰족한 섬
        const top = mk(GEO.cyl, lam(0xd0b090), sc * 1.5, 0.35, sc * 1.5, x, oy + sc * 0.95, z);
        mk(GEO.box, lam(0xa89a8a), sc * 0.7, sc * 1.6, sc * 0.7, x + sc * 0.5, oy + sc * 1.6, z, 0.4);
        R.bob.push({ o: top, base: top.position.y, a: 0.18 + i * 0.05, s: 0.7 + i * 0.2 });
        R.bob.push({ o: rock, base: oy, a: 0.18 + i * 0.05, s: 0.7 + i * 0.2 });
      }
      // 궤도 조각
      for (let i = 0; i < 6; i++) {
        const shard = mk(GEO.ico, MAT.glow, 0.3, 0.3, 0.3, cx, 13.5, cz);
        R.spin.push({ o: shard, s: 0.32 + i * 0.03, orbit: { r: 6 + i * 0.8, y: 3.4 - i * 0.7, ph: i * 1.05, cx, cz } });
      }
      const lb = label('🌞 솔라의 태양 유적', 'rgba(255,208,138,0.92)');
      lb.position.set(cx, 18.2, cz); g.add(lb);
    }

    if (reg.id === 'citadel') {
      /* ── 심연 성문: 쌍탑 + 룬 고리 ── */
      const cx = 0, cz = -Rr * 0.34;
      const h = 11;
      const l = mk(GEO.cyl5, lam(0x5a4a6a), 2.0, h, 2.0, cx - 4.6, h / 2, cz);
      const r = mk(GEO.cyl5, lam(0x5a4a6a), 2.0, h, 2.0, cx + 4.6, h / 2, cz);
      mk(GEO.cone, lam(0x3a2a4a), 2.4, 3.4, 2.4, cx - 4.6, h + 1.5, cz);
      mk(GEO.cone, lam(0x3a2a4a), 2.4, 3.4, 2.4, cx + 4.6, h + 1.5, cz);
      mk(GEO.box, lam(0x4a3a5a), 11.2, 1.6, 1.8, cx, h * 0.72, cz);       // 문 위 아치
      mk(GEO.box, lam(0x2a1f38), 5.6, 7.4, 0.4, cx, 3.9, cz - 0.2);       // 어두운 문
      const portal = mk(GEO.plane, MAT.violet, 4.4, 6.4, 1, cx, 3.7, cz + 0.1);
      R.fire.push({ o: portal, a: 0.14 });
      const ringA = mk(new THREE.TorusGeometry(5.6, 0.09, 4, 44), MAT.violet, 1, 1, 1, cx, 8.2, cz);
      ringA.rotation.x = Math.PI / 2.2;
      R.spin.push({ o: ringA, s: -0.34 });
      const ringB = mk(new THREE.TorusGeometry(3.4, 0.06, 4, 36), MAT.cyan, 1, 1, 1, cx, 8.2, cz);
      ringB.rotation.x = Math.PI / 1.75;
      R.spin.push({ o: ringB, s: 0.46 });
      const lb = label('🏰 심연의 성문', 'rgba(201,162,255,0.92)');
      lb.position.set(cx, 17.6, cz); g.add(lb);
    }

    R.groups.push(g);
    return g;
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  const camDir = new THREE.Vector3();
  function update(dt) {
    if (!R.built) return;
    R.t += dt;
    const t = R.t;
    for (const s of R.spin) {
      if (!s.o) continue;
      if (s.s) s.o.rotation.z += s.s * dt;
      if (s.cam && lab?.camera) { try { s.o.quaternion.copy(lab.camera.quaternion); } catch (e) { } }
      if (s.orbit) {
        const o = s.orbit, a = t * s.s + o.ph;
        s.o.position.set(o.cx + Math.cos(a) * o.r, 13.5 + o.y + Math.sin(t * 1.1 + o.ph) * 0.4, o.cz + Math.sin(a) * o.r);
      }
    }
    for (const b of R.bob) {
      if (!b.o) continue;
      const v = Math.sin(t * (b.s || 1)) * (b.a || 0.1);
      if (b.squash) { b.o.scale.y = 1.5 + v; b.o.scale.x = b.o.scale.z = 0.6 - v * 0.25; }
      else b.o.position.y = b.base + v;
    }
    for (const f of R.fire) {
      if (!f.o) continue;
      const k = 0.62 + Math.sin(t * (f.s || 2.4) + (f.a || 0) * 6) * 0.38;
      f.o.material.opacity = f.c ? 0.45 + k * 0.5 : 0.62 + k * 0.34;
    }
  }

  function buildAll() {
    if (R.built) return;
    for (const reg of realms.regions) {
      try { build(reg); } catch (e) { log?.('리믹스 구조물 실패 ' + reg.id + ' ' + e); }
    }
    R.built = R.groups.length > 0;
    log?.(`리믹스 4종 구조물 ${R.groups.length}곳`);
  }

  buildAll();
  return { update, get built() { return R.built; }, get groups() { return R.groups; } };
}
