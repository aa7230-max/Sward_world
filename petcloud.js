/* ☁️ 구름펫 — 손바닥만 한 파란 구름
   ─────────────────────────────────────────────────────────────
   구름 앱 상단의 파란 아바타(큰 머리 + 두 뿔 + 흰 눈 + 작은 몸통, 청록 홀로그램 링)를
   3D로 그대로 옮겼어요. 캐릭터 오른쪽 어깨 옆에서 손 크기(높이 0.26m)로 둥둥 떠 따라다녀요.

   - 가볍게: 그림자 없음 · 정점 수백 개 · 위치 갱신 30Hz · 재질 5개(모두 공유)
   - VRM으로 바꾸고 싶으면 `?petvrm=grum` / `?petvrm=water` — 같은 크기로 그 모델을 띄워요.
   - 이 파일은 게임 코드를 고치지 않아요. lab.walker(발 위치·방향)만 읽어요. */

const TAU = Math.PI * 2;

function softTexture(THREE) {
  const SZ = 128, c = document.createElement('canvas');
  c.width = c.height = SZ;
  const g = c.getContext('2d'), R = SZ / 2;
  const grd = g.createRadialGradient(R, R, 0, R, R, R);
  grd.addColorStop(0, 'rgba(210,250,255,0.95)');
  grd.addColorStop(0.32, 'rgba(90,205,255,0.45)');
  grd.addColorStop(0.66, 'rgba(40,120,255,0.12)');
  grd.addColorStop(1, 'rgba(40,120,255,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(R, R, R, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCloudPet({ THREE, lab, height = 0.26, vrmUrl = '' }) {
  const S = {
    g: null, ring: null, glow: null, ready: false, err: '',
    x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, first: true,
    pop: 0, spin: 0, bob: 0, face: 0, at: 0, height, anchor: height * 0.62,
  };

  /* ── 앱의 파란 구름을 그대로 옮긴 저면 모델 ── */
  function buildHolo() {
    const g = new THREE.Group();
    g.name = 'grum-pet';
    const head = new THREE.MeshLambertMaterial({ color: 0x9fe6ff, emissive: 0x2f8bff, emissiveIntensity: 0.55 });
    const body = new THREE.MeshLambertMaterial({ color: 0x63c6ff, emissive: 0x1f6dff, emissiveIntensity: 0.45 });
    const white = new THREE.MeshBasicMaterial({ color: 0xf6ffff });
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a3555 });
    const ringM = new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });

    // 몸: 작고 동글동글 (전체 키의 1/3)
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), body);
    torso.position.y = 0.19; torso.scale.set(1, 0.95, 0.86); g.add(torso);
    // 팔·다리: 아주 짧은 몽우리
    const limb = new THREE.SphereGeometry(0.055, 8, 6);
    [[-0.19, 0.21, 0.02], [0.19, 0.21, 0.02], [-0.08, 0.035, 0], [0.08, 0.035, 0]].forEach((p) => {
      const m = new THREE.Mesh(limb, body); m.position.set(p[0], p[1], p[2]); m.scale.set(1, 1.5, 1); g.add(m);
    });
    // 머리: 전체의 60%를 차지하는 큰 머리
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 14), head);
    skull.position.y = 0.63; skull.scale.set(1, 0.98, 0.94); g.add(skull);
    // 두 뿔 — 머리 양옆에서 바깥으로 기울어요 (앱 아바타처럼)
    const horn = new THREE.ConeGeometry(0.072, 0.34, 8);
    [[-0.21, 1], [0.21, -1]].forEach(([x, s]) => {
      const m = new THREE.Mesh(horn, body);
      m.position.set(x, 0.94, 0); m.rotation.z = -0.5 * s; g.add(m);
    });
    // 흰 눈 두 개 — 머리 겉면에 살짝 붙어요 (조금 길쭉하게)
    const eye = new THREE.SphereGeometry(0.092, 10, 8);
    [[-0.115], [0.115]].forEach(([x]) => {
      const m = new THREE.Mesh(eye, white);
      m.position.set(x, 0.66, 0.30); m.scale.set(1, 1.2, 0.55); g.add(m);
    });
    // 작은 웃는 입
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 14, Math.PI), dark);
    mouth.position.set(0, 0.53, 0.322); mouth.rotation.z = Math.PI; g.add(mouth);

    // 홀로그램 링 — 몸 둘레를 수평으로 떠서 도는 고리 (얼굴은 가리지 않아요)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.02, 5, 44), ringM);
    ring.position.y = 0.26; ring.rotation.x = Math.PI / 2 - 0.26;
    g.add(ring);
    S.ring = ring;

    // 뒤에서 숨 쉬는 빛무리
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softTexture(THREE), color: 0x9fe6ff, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.setScalar(1.5); glow.position.y = 0.6; g.add(glow);
    S.glow = glow;

    // 발밑에서 내려오는 빛줄기 대신, 작은 그림자 링 하나(바닥에 붙이지 않고 몸 아래에)
    const base = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 4, 20), ringM);
    base.position.y = 0.02; base.rotation.x = Math.PI / 2; g.add(base);

    // 키를 정확히 height에 맞춰요
    const bb = new THREE.Box3().setFromObject(g);
    const raw = Math.max(0.001, bb.max.y - bb.min.y);
    const k = height / raw;
    const wrap = new THREE.Group();
    wrap.add(g);
    g.scale.setScalar(k);
    // 가운데를 원점에: 펫의 '가슴'이 붙는 위치
    g.position.set(-((bb.max.x + bb.min.x) / 2) * k, -((bb.max.y + bb.min.y) / 2) * k, -((bb.max.z + bb.min.z) / 2) * k);
    S.anchor = (raw / 2 + 0.06) * k;
    return wrap;
  }

  /* ── (선택) VRM을 같은 크기로 ── */
  async function buildVrm(url) {
    const [{ GLTFLoader }, vrmLib] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('./vendor/three-vrm.module.min.js'),
    ]);
    const ld = new GLTFLoader();
    ld.register((p) => new vrmLib.VRMLoaderPlugin(p));
    const gl = await ld.loadAsync(url);
    const v = gl.userData.vrm;
    if (!v) throw new Error('VRM 형식이 아니에요');
    vrmLib.VRMUtils.rotateVRM0(v);
    v.scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const src = Array.isArray(o.material) ? o.material : [o.material];
      const out = src.map((m) => {
        if (!m) return m;
        const c = m.color;
        const eyeM = /eye|iris|hitomi|pupil|まつげ|eyeline/i.test(m.name || '');
        if (eyeM) return new THREE.MeshBasicMaterial({ color: new THREE.Color(c.r ?? 1, c.g ?? 1, c.b ?? 1), map: m.map || null, transparent: true, opacity: m.opacity == null ? 1 : m.opacity, alphaTest: m.alphaTest || 0.05, depthWrite: false, side: m.side });
        return new THREE.MeshToonMaterial({ color: new THREE.Color(c.r ?? 1, c.g ?? 1, c.b ?? 1), map: m.map || null, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, alphaTest: m.alphaTest || 0, side: m.side, depthWrite: m.depthWrite !== false });
      });
      o.material = Array.isArray(o.material) ? out : out[0];
      o.castShadow = o.receiveShadow = false; o.frustumCulled = false;
    });
    const bb = new THREE.Box3().setFromObject(v.scene);
    const raw = Math.max(0.01, bb.max.y - bb.min.y);
    const k = height / raw;
    const hum = v.humanoid;
    const arm = (n, z) => { const b = hum?.getNormalizedBoneNode?.(n); if (b) b.rotation.z = z; };
    arm('leftUpperArm', -1.05); arm('rightUpperArm', 1.05);
    v.update(0);
    const wrap = new THREE.Group();
    v.scene.scale.setScalar(k);
    v.scene.position.set(-((bb.max.x + bb.min.x) / 2) * k, -((bb.max.y + bb.min.y) / 2) * k, -((bb.max.z + bb.min.z) / 2) * k);
    wrap.add(v.scene);
    S.vrm = v;
    S.anchor = (raw / 2 + 0.05) * k;
    return wrap;
  }

  async function load() {
    if (S.g) return S.g;
    try {
      S.g = vrmUrl ? await buildVrm(vrmUrl) : buildHolo();
      S.g.visible = false;
      lab.scene.add(S.g);
      S.ready = true;
      S.first = true;
      return S.g;
    } catch (e) {
      S.err = String((e && e.message) || e).slice(0, 120);
      console.warn('구름펫을 못 만들었어요:', S.err);
      try { if (!vrmUrl) { S.g = buildHolo(); lab.scene.add(S.g); S.ready = true; } } catch (e2) { }
      return S.g;
    }
  }

  /** 매 프레임: 오른쪽 어깨 옆을 천천히 따라가며 둥둥 떠요. 위치 갱신은 30Hz까지만. */
  function update(dt) {
    const g = S.g, w = lab?.walker;
    if (!g || !S.ready || !w) return;
    g.visible = true;
    S.at += dt;
    S.spin += dt;
    S.bob += dt;
    if (S.at < 1 / 30) return;
    const step = Math.min(0.08, S.at);
    S.at = 0;
    const yaw = w.yaw || 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);      // 앞
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);     // 오른쪽
    const fy = Number.isFinite(w.feet.y) ? w.feet.y : 0;
    // 오른쪽 어깨 옆, 살짝 뒤 — 화면 가운데를 가리지 않아요
    S.tx = w.feet.x + rx * 0.42 - fx * 0.16;
    S.tz = w.feet.z + rz * 0.42 - fz * 0.16;
    S.ty = fy + 1.31 + Math.sin(S.bob / 1.35) * 0.035;
    if (S.first) { S.x = S.tx; S.y = S.ty; S.z = S.tz; S.first = false; }
    else {
      const k = Math.min(1, step * 9);
      S.x += (S.tx - S.x) * k; S.y += (S.ty - S.y) * k; S.z += (S.tz - S.z) * k;
    }
    g.position.set(S.x, S.y, S.z);
    // 카메라(뒤) 쪽을 바라봐요 — 플레이어 뒤에서도 얼굴이 보이게
    const want = yaw + Math.PI + 0.22;
    S.face += Math.atan2(Math.sin(want - S.face), Math.cos(want - S.face)) * Math.min(1, step * 4);
    g.rotation.y = S.face;
    g.rotation.z = Math.sin(S.bob / 1.1) * 0.04;
    S.pop = Math.max(0, S.pop - step * 2.2);
    const s = 1 + S.pop * 0.16 + Math.sin(S.bob / 0.9) * 0.012;
    g.scale.setScalar(s);
    if (S.ring) { S.ring.rotation.z += step * 0.9; S.ring.material.opacity = 0.72 + 0.22 * Math.sin(S.bob * 2.1); }
    if (S.glow) S.glow.material.opacity = 0.26 + 0.1 * Math.sin(S.bob / 1.35) + S.pop * 0.25;
    if (S.vrm) { S.vrm.update(Math.min(0.05, step)); }
  }

  /** 말풍선이 뜰 때 살짝 튀어 오르게 */
  function popTo(v = 0.8) { S.pop = Math.max(S.pop, v); }

  function dispose() {
    const g = S.g; S.g = null; S.ready = false;
    if (!g) return;
    try { lab?.scene?.remove(g); } catch (e) { }
    g.traverse((o) => {
      try { o.geometry?.dispose?.(); } catch (e) { }
      try { if (o.material && !Array.isArray(o.material)) { o.material.map?.dispose?.(); o.material.dispose?.(); } } catch (e) { }
    });
  }

  return {
    load, update, dispose,
    get ready() { return S.ready; },
    get group() { return S.g; },
    get x() { return S.x; }, get y() { return S.y; }, get z() { return S.z; },
    get anchor() { return S.anchor; },
    set pop(v) { popTo(v); },
    get pop() { return S.pop; },
    get err() { return S.err; },
  };
}
