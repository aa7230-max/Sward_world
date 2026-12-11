/* ☁️💧 ⚔️ 소드 월드 — 보유 VRM 캐릭터(구름·워터)
   ─────────────────────────────────────────────────────────────
   전용 저장소에 함께 둔 VRM(`models/grum.vrm`, `models/water.vrm`)과 three-vrm(`vendor/three-vrm.module.min.js`)을
   그대로 씁니다 — 새로 받는 파일은 없어요. 초원 위에 세워 걷기·달리기·점프·시전 자세를 뼈로 직접 만들어요.

   - 무게: 뼈는 정규화 뼈(normalized humanoid bone)만 만져요. 스프링본(머리카락) 갱신은 30Hz로 제한.
   - 정리: dispose()가 장면에서 빼고 지오메트리·재질·텍스처를 모두 놓아 줘요.
   - 이 파일은 게임 코드를 고치지 않아요. 액터는 넘겨받은 자세(pose)만 그려요.
     · 내 캐릭터: createCharacters()가 `lab.walker`를 읽어 자세를 만들어 넘겨요.
     · 대전 상대: createFoeCharacters()가 네트워크로 받은 위치·상태를 넘겨요. */

const CHARS = {
  grum: { url: './models/grum.vrm', name: '구름', em: '☁️' },
  water: { url: './models/water.vrm', name: '워터', em: '💧' },
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ───────────── VRM 액터 하나(내 캐릭터·대전 상대 공용) ─────────────
   lite: 대전 상대용 경량 모드 — 외형·모션은 그대로 VRM인데 온라인 60fps를 지키게
         텍스처 512px 상한 · 외곽선 제거(이미 toon 재질이라 없음) · 스프링본 1/3 빈도 · 그림자 끔 */
function createVrmActor({ THREE, scene, lite = false, texCap = 0 }) {
  // VRM의 MToon 셰이더는 무겁고, 다른 판의 three를 쓰는 이 화면에서는 프로그램이 서지 않는 기기가 있어요.
  // 그래서 VRM 색·그림(텍스처)만 그대로 받아 게임 쪽 three의 가벼운 toon 재질로 바꿔 그려요(발색은 그대로, 셰이더는 훨씬 가벼워요).
  function toonize(v) {
    v.scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const src = Array.isArray(o.material) ? o.material : [o.material];
      const out = src.map((m) => {
        if (!m) return m;
        const c = m.color;
        // 눈·눈꼴은 빛을 받지 않는 basic으로: 작고 투명한 겹이라 toon 조명 계산이 낭비예요
        const eye = /eye|iris|hitomi|pupil|まつげ|eyeline/i.test(m.name || '');
        if (eye) {
          const bm = new THREE.MeshBasicMaterial({
            color: c ? new THREE.Color(c.r ?? 1, c.g ?? 1, c.b ?? 1) : 0xffffff,
            map: m.map || null,
            transparent: true, opacity: m.opacity == null ? 1 : m.opacity,
            alphaTest: m.alphaTest || 0.05, depthWrite: false, side: m.side,
          });
          bm.name = m.name || '';
          return bm;
        }
        const mat = new THREE.MeshLambertMaterial({
          color: c ? new THREE.Color(c.r ?? 1, c.g ?? 1, c.b ?? 1) : 0xffffff,
          map: m.map || null,
          transparent: !!m.transparent,
          opacity: m.opacity == null ? 1 : m.opacity,
          alphaTest: m.alphaTest || 0,
          side: m.side,
          depthWrite: m.depthWrite !== false,
        });
        mat.name = m.name || '';
        return mat;
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    });
  }
  const S = {
    key: '', loading: null, vrm: null, root: null, gen: 0, lite: !!lite, texCap: texCap | 0,
    bones: null, lastUpdate: 0, phase: 0, blink: 2, blinkT: 0, sbTick: 0, sbAcc: 0,
    castPose: 0, jumpPose: 0, sitPose: 0, flyPose: 0, lean: 0, ready: false, err: '', height: 1.62,
    baseScale: 1,
  };

  function bone(v, names) {
    for (const n of names) {
      const b = v.humanoid?.getNormalizedBoneNode?.(n);
      if (b) return b;
    }
    return null;
  }

  // 텍스처를 긴 변 maxPx로 다시 그려 넣어요. 같은 텍스처는 한 번만(재질끼리 공유하기 때문).
  function shrinkTextures(v, maxPx) {
    const seen = new Map();
    const shrink = (tex) => {
      if (!tex || !tex.image) return tex;
      if (seen.has(tex.uuid)) return seen.get(tex.uuid);
      const img = tex.image;
      const w = img.width || 0, h = img.height || 0;
      if (!w || !h) { seen.set(tex.uuid, tex); return tex; }
      const k = Math.min(1, maxPx / Math.max(w, h));
      if (k >= 0.999) { seen.set(tex.uuid, tex); return tex; }
      try {
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
        const c2 = cv.getContext('2d');
        c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
        c2.drawImage(img, 0, 0, cv.width, cv.height);
        const nt = new THREE.CanvasTexture(cv);
        nt.colorSpace = tex.colorSpace; nt.flipY = tex.flipY;
        nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT;
        nt.premultiplyAlpha = tex.premultiplyAlpha;
        nt.anisotropy = 1;
        nt.needsUpdate = true;
        seen.set(tex.uuid, nt);
        return nt;
      } catch (e) { seen.set(tex.uuid, tex); return tex; }
    };
    const old = [];
    v.scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m || !m.map) continue;
        const before = m.map;
        const after = shrink(before);
        if (after !== before && !old.includes(before)) old.push(before);
        m.map = after;
        m.needsUpdate = true;
      }
    });
    // 원본은 GPU에서 놓아 줘요(다 쓴 뒤에)
    for (const t of old) { try { t.dispose(); } catch (e) { } }
  }

  async function load(key) {
    const def = CHARS[key];
    if (!def) throw new Error('모르는 캐릭터');
    const [{ GLTFLoader }, vrmLib] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('./vendor/three-vrm.module.min.js'),
    ]);
    const ld = new GLTFLoader();
    ld.register((p) => new vrmLib.VRMLoaderPlugin(p));
    const gl = await ld.loadAsync(def.url);
    const v = gl.userData.vrm;
    if (!v) throw new Error('VRM 형식이 아니에요');
    vrmLib.VRMUtils.rotateVRM0(v);
    toonize(v);
    v.scene.traverse((o) => {
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; }
    });
    // 경량 모드: 그림 텍스처를 512px 상한으로 줄여요(10MB VRM의 1024·2048 텍스처는 폰에서 무거워요).
    if (S.lite) shrinkTextures(v, 512);
    // v1.4.2 — 내 캐릭터도 폰·패드에서는 1024 상한 (색·그림은 그대로, GPU 업로드·메모리만 가볍게)
    else if (S.texCap) shrinkTextures(v, S.texCap);
    // 키를 1.62m로 맞추고 발이 땅에 닿게
    const bb = new THREE.Box3().setFromObject(v.scene);
    const raw = Math.max(0.1, bb.max.y - bb.min.y);
    const k = S.height / raw;
    v.scene.scale.setScalar(k);
    v.scene.position.y = -bb.min.y * k;
    const rig = {};
    for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm',
      'rightLowerArm', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftHand', 'rightHand',
      'leftFoot', 'rightFoot']) rig[n] = bone(v, [n]);
    // 팔을 내린 기본 자세 (T포즈에서 A포즈로)
    if (rig.leftUpperArm) rig.leftUpperArm.rotation.z = -1.22;
    if (rig.rightUpperArm) rig.rightUpperArm.rotation.z = 1.22;
    v.update(0);
    return { vrm: v, rig, lib: vrmLib, baseScale: k };
  }

  async function select(key) {
    if (key === S.key && S.root) return true;
    S.key = key;
    S.err = '';
    if (key === 'wizard' || !CHARS[key]) { hide(); S.ready = false; return true; }
    const gen = ++S.gen;
    S.loading = key;
    S.ready = false;
    try {
      const got = await load(key);
      if (gen !== S.gen) { try { got.lib.VRMUtils.deepDispose(got.vrm.scene); } catch (e) { } return false; }
      clear();
      S.vrm = got.vrm; S.rig = got.rig; S.lib = got.lib; S.root = got.vrm.scene;
      S.baseScale = got.baseScale;
      S.root.visible = true;
      scene.add(S.root);
      S.ready = true; S.loading = null;
      S.lastUpdate = 0; S.phase = 0;
      return true;
    } catch (e) {
      S.loading = null; S.ready = false; S.err = String((e && e.message) || e).slice(0, 120);
      console.warn('VRM 캐릭터를 못 불러왔어요:', S.err);
      return false;
    }
  }

  function clear() {
    if (!S.root) { S.vrm = null; return; }
    try { scene.remove(S.root); } catch (e) { }
    try { S.lib?.VRMUtils?.deepDispose?.(S.root); } catch (e) { }
    S.root = null; S.vrm = null; S.rig = null;
  }
  function hide() { if (S.root) S.root.visible = false; }
  function show() { if (S.root) S.root.visible = true; }

  /** 매 프레임: 넘겨받은 자세(발 위치·방향·속도·상태)에 맞춰 뼈를 움직여요.
      pose = { x, y, z, yaw, speed, grounded, landed, pitch, casting, sitting, flying, hidden } */
  function update(dt, pose) {
    if (!S.root || !S.ready) return false;
    const w = pose || {};
    const root = S.root;
    root.visible = !w.hidden;
    if (w.hidden) return false;
    const gx = w.x || 0, gz = w.z || 0;
    const gy = Number.isFinite(w.y) ? w.y : 0;
    // 앉으면 엉덩이가 땅에 가깝게, 날면 발이 공중에 떠요 (pose.y를 그대로 씀)
    const sit = S.sitPose, fly = S.flyPose;
    const speed = clamp(w.speed || 0, 0, 9);
    const moving = speed > 0.35;
    S.phase += dt * (2.4 + speed * 1.05);
    S.jumpPose += (((w.grounded === false) ? 1 : 0) - S.jumpPose) * Math.min(1, dt * 9);
    S.castPose += ((w.casting ? 1 : 0) - S.castPose) * Math.min(1, dt * 11);
    S.sitPose += ((w.sitting ? 1 : 0) - S.sitPose) * Math.min(1, dt * 8);
    S.flyPose += ((w.flying ? 1 : 0) - S.flyPose) * Math.min(1, dt * 6);
    // 착지의 무게: 살짝 접혀 있다가 펴져요
    S.landPose = lerp(S.landPose || 0, clamp(w.landed || 0, 0, 1), Math.min(1, dt * 14));
    const land = S.landPose;
    const run = clamp(speed / 6.2, 0, 1);
    const ms = performance.now();
    const bob = fly ? Math.sin(ms / 700) * 0.035 * fly : (moving ? Math.abs(Math.sin(S.phase)) * 0.04 * run : Math.sin(ms / 1200) * 0.008);
    root.position.set(gx, gy - 0.42 * sit + bob * (1 - sit) - land * 0.07, gz);
    root.rotation.y = w.yaw || 0;
    // 달리면 몸을 앞으로 기울이고, 날면 누우며, 숨쉴 땐 아주 조금 흔들려요
    root.rotation.x = 0.34 * fly + run * 0.15 * (1 - fly) * (1 - sit) + land * 0.06;
    root.rotation.z = Math.sin(S.phase * 0.5) * 0.02 * run * (1 - fly);
    if (S.baseScale) root.scale.set(S.baseScale * (1 + land * 0.06), S.baseScale * (1 - land * 0.1), S.baseScale * (1 + land * 0.06));
    const r = S.rig;
    const sw = moving ? Math.sin(S.phase) * Math.min(1, 0.28 + speed * 0.14) : 0;
    const amp = Math.min(1, speed / 5);
    const flap = Math.sin(ms / 640) * 0.09 * fly;
    if (r) {
      const air = S.jumpPose * (1 - fly), cast = S.castPose;
      if (r.leftUpperLeg) {
        r.leftUpperLeg.rotation.x = -sw - air * 0.55 + cast * 0.06 - sit * 1.35 + fly * 0.42;
        r.rightUpperLeg.rotation.x = sw - air * 0.2 - sit * 1.35 + fly * 0.42;
      }
      if (r.leftLowerLeg) r.leftLowerLeg.rotation.x = Math.max(0, -sw) * 0.9 * (1 - air * 0.4) + air * 0.85 + sit * 1.3 - fly * 0.25;
      if (r.rightLowerLeg) r.rightLowerLeg.rotation.x = Math.max(0, sw) * 0.9 * (1 - air * 0.4) + air * 0.85 + sit * 1.3 - fly * 0.25;
      if (r.leftUpperArm) {
        r.leftUpperArm.rotation.x = sw * 0.5 - air * 0.35 + sit * 0.35 - fly * 0.45;
        r.leftUpperArm.rotation.z = -1.22 + air * 0.25 - fly * 0.42 + flap;
      }
      if (r.rightUpperArm) {
        // 시전할 땐 오른팔을 앞으로 뻗어요
        r.rightUpperArm.rotation.x = -sw * 0.5 * (1 - cast) - cast * 1.15 + sit * 0.35 - fly * 0.45;
        r.rightUpperArm.rotation.z = 1.22 - cast * 0.75 + fly * 0.42 - flap;
      }
      if (r.rightLowerArm) r.rightLowerArm.rotation.x = -cast * 0.35 + sit * 0.5 - fly * 0.12;
      if (r.leftLowerArm) r.leftLowerArm.rotation.x = sit * 0.5 - fly * 0.12;
      if (r.spine) {
        const look = clamp(w.pitch || 0, -1, 1);
        r.spine.rotation.x = Math.sin(S.phase * 0.5) * 0.02 + amp * 0.06 + cast * -0.05 - fly * 0.18 + sit * 0.1 + look * 0.08;
        r.spine.rotation.z = 0;
      }
    }
    // 눈 깜박임
    S.blink -= dt;
    if (S.blink < 0) { S.blink = 2.4 + Math.random() * 3.4; S.blinkT = 0.12; }
    const em = S.vrm.expressionManager;
    if (em) { try { em.setValue('blink', S.blinkT > 0 ? 1 : 0); } catch (e) { } }
    S.blinkT = Math.max(0, S.blinkT - dt);
    // 스프링본(머리카락)·표정 갱신은 30Hz까지만: 폰에서 프레임을 아껴요
    S.lastUpdate += dt;
    if (S.lastUpdate >= 1 / 30) {
      const step = Math.min(0.05, S.lastUpdate);
      S.lastUpdate = 0;
      if (S.lite) {
        // 스프링본(머리카락·옷자락)은 3번에 한 번만: 그동안은 사람뼈·표정만 갱신해요.
        S.sbTick = (S.sbTick + 1) % 3;
        S.sbAcc = Math.min(0.2, S.sbAcc + step);
        if (S.sbTick === 0) {
          try { S.vrm.update(S.sbAcc); } catch (e) { }
          S.sbAcc = 0;
        } else {
          const sb = S.vrm.springBoneManager;
          try { S.vrm.springBoneManager = null; S.vrm.update(step); } catch (e) { } finally { S.vrm.springBoneManager = sb; }
        }
      } else {
        try { S.vrm.update(step); } catch (e) { }
      }
    }
    return true;
  }

  function dispose() {
    S.gen++;
    clear();
    S.ready = false;
    S.key = '';
    S.sitPose = S.flyPose = 0;
  }

  return {
    select, update, dispose, hide, show,
    get state() { return { key: S.key, ready: S.ready, loading: S.loading, err: S.err }; },
    get root() { return S.root; },
  };
}

/* ───────────── 내 캐릭터: 게임의 walker를 그대로 따라가요 ───────────── */
export function createCharacters({ THREE, scene, lab, texCap = 0 }) {
  const a = createVrmActor({ THREE, scene, texCap });
  function update(dt, info = {}) {
    const w = lab?.walker;
    if (!w) return false;
    const gx = w.feet.x, gz = w.feet.z;
    const gy = Number.isFinite(w.feet.y) ? w.feet.y : (lab.world?.ground ? lab.world.ground(gx, gz) : 0);
    return a.update(dt, {
      x: gx, y: gy, z: gz,
      yaw: w.yaw || 0, speed: w.speed || 0,
      grounded: w.grounded !== false, landed: w.landed || 0, pitch: w.pitch || 0,
      casting: !!info.casting, sitting: !!info.sitting, flying: !!info.flying, hidden: !!info.hidden,
    });
  }
  return {
    select: (k) => a.select(k), update, dispose: () => a.dispose(), hide: () => a.hide(), show: () => a.show(),
    get state() { return a.state; },
    get root() { return a.root; },
  };
}

/* ───────────── 대전 상대: 네트워크로 받은 위치·상태를 그려요 (경량 모드) ───────────── */
export function createFoeCharacters({ THREE, scene }) {
  return createVrmActor({ THREE, scene, lite: true });
}
