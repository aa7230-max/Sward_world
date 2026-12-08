/* ⚔️ 소드 월드 v1.2.0 — 진짜 3D 몬스터·주민 (Patch 리믹스 에셋)  (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   네모·원기둥을 뭉친 가짜 캐릭터 대신, `patch_refs`의 **실제 리깅·애니메이션 GLB**를 그대로 씁니다:
     · Terrarium(CC0): fox · owl · heron · rabbit · frog · deer — 걷기/달리기/알림/죽음 클립 포함
     · Wyrdholm(CC BY 4.0, CREDITS 참고): troll · boar · elk — 보스·야수
   무게:
     · 한 종(species)만 그때그때 불러오고(지역별 지연 로딩), 복제는 SkeletonUtils(지오메트리·텍스처 공유).
     · 재질은 PBR 금속·거칠기 대신 **Lambert(그림 유지)** 로 바꿔 폰에서 가볍게 그려요.
     · 32m 밖 유닛은 mixer 갱신을 건너뛰고, 화면 밖은 visible=false.
   정리: dispose()가 복제본·믹서를 모두 놓아 줘요. */

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
/* ⚔️ 1.2.1 근본 수정: Wyrdholm 에셋(boar·elk·troll)은 EXT_meshopt_compression 으로 압축돼 있어요.
   디코더가 없으면 GLB 다운로드는 200인데 파싱이 실패해 → 적이 '투명'해지고 공격만 받았습니다. */
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* 종 정의 — 높이(m)는 실제 모델의 키를 이 값에 맞춰요 */
export const SPECIES = {
  fox:    { url: './models/fauna/fox.glb',    h: 0.62, anim: { idle: 'Idle', walk: 'Walk', run: 'Run', hit: 'Alert', die: 'Die' } },
  owl:    { url: './models/fauna/owl.glb',    h: 0.52, anim: { idle: 'Idle', walk: 'Walk', run: 'Walk', hit: 'Alert', die: 'Die' } },
  heron:  { url: './models/fauna/heron.glb',  h: 1.02, anim: { idle: 'Idle', walk: 'Walk', run: 'Walk', hit: 'Alert', die: 'Die' } },
  rabbit: { url: './models/fauna/rabbit.glb', h: 0.42, anim: { idle: 'Idle', walk: 'Walk', run: 'Run', hit: 'Alert', die: 'Die' } },
  frog:   { url: './models/fauna/frog.glb',   h: 0.26, anim: { idle: 'Idle', walk: 'Walk', run: 'Run', hit: 'Alert', die: 'Die' } },
  deer:   { url: './models/fauna/deer.glb',   h: 1.10, anim: { idle: 'Idle', walk: 'Walk', run: 'Run', hit: 'Alert', die: 'Die' } },
  boar:   { url: './models/fauna/boar.glb',   h: 0.92, anim: { idle: 'idle', walk: 'walk', run: 'run', hit: 'hit', die: 'hit' } },
  elk:    { url: './models/fauna/elk.glb',    h: 1.70, anim: { idle: 'idle', walk: 'walk', run: 'run', hit: 'hit', die: 'death' } },
  troll:  { url: './models/fauna/troll.glb',  h: 3.10, anim: { idle: 'idle', walk: 'walk', run: 'run', hit: 'hit', die: 'death', atk: 'attack1' } },
  villager: { url: './models/fauna/wanderer.glb', h: 1.66, anim: {} },
};

export function createBestiary({ THREE, scene, log }) {
  const gltf = new Map();          // key → { scene, animations }
  const pending = new Map();       // key → Promise
  const actors = [];               // { key, root, mixer, clips, active, ... }
  const failed = new Set();        // 두 번 다시 요청하지 않게(같은 404·파싱 실패 반복 방지)
  let disposed = false;
  const note = (m) => { try { log?.(m); } catch (e) { } };

  /* ── 재질을 Lambert로: PBR보다 훨씬 가볍고, 그림(텍스처)은 그대로 ── */
  function relight(root, shadow) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
      const src = Array.isArray(o.material) ? o.material : [o.material];
      const out = src.map((m) => {
        if (!m) return m;
        const col = m.color ? m.color.clone() : new THREE.Color(0xffffff);
        if (shadow) col.multiplyScalar(0.42);
        const lm = new THREE.MeshLambertMaterial({
          color: col,
          map: m.map || null,
          transparent: !!m.transparent || (m.opacity != null && m.opacity < 1),
          opacity: m.opacity == null ? 1 : m.opacity,
          alphaTest: m.alphaTest || 0,
          side: m.side,
          vertexColors: !!m.vertexColors,
        });
        if (m.emissive && shadow) lm.emissive = new THREE.Color(0x1b0f2e);
        if (m.map) { lm.map.colorSpace = THREE.SRGBColorSpace; lm.map.anisotropy = 4; lm.map.minFilter = THREE.LinearMipmapLinearFilter; lm.map.magFilter = THREE.LinearFilter; }
        return lm;
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    });
  }

  function load(key) {
    const def = SPECIES[key];
    if (!def) return Promise.reject(new Error('모르는 종 ' + key));
    if (gltf.has(key)) return Promise.resolve(gltf.get(key));
    if (pending.has(key)) return pending.get(key);
    const p = new Promise((res, rej) => {
      try {
        const ld = new GLTFLoader();
        try { ld.setMeshoptDecoder(MeshoptDecoder); } catch (e) { }
        ld.load(def.url, (g) => {
          gltf.set(key, { scene: g.scene, animations: g.animations || [] });
          note(`모델 준비 · ${key} (${(g.animations || []).length}동작)`);
          res(gltf.get(key));
        }, undefined, (e) => { note('모델 실패 · ' + key + ' · ' + (e?.message || e)); failed.add(key); rej(e); });
      } catch (e) { rej(e); }
    });
    pending.set(key, p);
    return p;
  }

  function make(key, opt = {}) {
    const g = gltf.get(key);
    if (!g) return null;
    const root = SkeletonUtils.clone(g.scene);
    relight(root, !!opt.shadow);
    // 높이 정규화 — 기준 배율을 한 번만 재고 저장해요(재사용 때 곱이 겹쳐 커지거나 작아지던 버그 수정)
    const bb = new THREE.Box3().setFromObject(root);
    const raw = Math.max(0.05, bb.max.y - bb.min.y);
    const baseK = SPECIES[key].h / raw;
    root.scale.setScalar(baseK);
    root.position.y = -bb.min.y * baseK;
    root.visible = false;
    const holder = new THREE.Group();
    holder.add(root);
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(root);
    const clips = {};
    for (const [k2, name] of Object.entries(SPECIES[key].anim || {})) {
      const clip = g.animations.find((a) => a.name === name) || g.animations.find((a) => a.name?.toLowerCase() === String(name).toLowerCase());
      if (clip) clips[k2] = mixer.clipAction(clip);
    }
    const a = { key, holder, root, mixer, clips, cur: '', active: false, shadow: !!opt.shadow, at: 0, baseK, baseH: SPECIES[key].h };
    actors.push(a);
    return a;
  }

  function play(a, name, fade = 0.18) {
    const act = a.clips[name];
    if (!act || a.cur === name) return;
    const prev = a.clips[a.cur];
    act.reset();
    act.setLoop(THREE.LoopRepeat, Infinity);
    act.enabled = true;
    act.setEffectiveWeight(1);
    act.fadeIn(fade).play();
    if (prev && prev !== act) prev.fadeOut(fade);
    a.cur = name;
    a.at = performance.now();
  }

  /* 한 번에 너무 많이 만들지 않게 풀처럼: 같은 종·같은 그림자 여부의 쉬는 배우를 다시 씁니다 */
  function take(key, opt = {}) {
    let a = actors.find((x) => x.key === key && !x.active && x.shadow === !!opt.shadow);
    if (!a) a = make(key, opt);
    if (!a) return null;
    a.active = true;
    a.holder.visible = true;
    a.holder.scale.setScalar(1);          // 소환 등장 때 줄였던 배율을 원래대로
    // 절대 배율로 다시 맞춰요(누적 곱하지 않음)
    const want = (opt.h || a.baseH) * (opt.scale || 1);
    const k = (a.baseK || 1) * (want / (a.baseH || 1));
    if (Number.isFinite(k) && k > 0.0001 && k < 400) a.root.scale.setScalar(k);
    if (opt.tint) setTint(a, opt.tint);
    play(a, 'idle', 0);
    return a;
  }
  function give(a) {
    if (!a) return;
    a.active = false; a.holder.visible = false; a.cur = '';
    for (const c of Object.values(a.clips)) { try { c.stop(); } catch (e) { } }
  }
  const _tint = new THREE.Color();
  function setTint(a, hex) {
    if (!a) return;
    _tint.set(hex);
    a.root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (m && m.color && !m.__tintBase) { m.__tintBase = m.color.clone(); } if (m && m.color) m.color.copy(m.__tintBase || m.color).lerp(_tint, 0.55); }
    });
  }

  function pose(a, x, y, z, yaw, motion) {
    if (!a) return;
    a.holder.visible = a.want !== false;
    a.holder.position.set(x, y, z);
    a.holder.rotation.y = yaw;
    play(a, motion || 'idle');
  }

  function update(dt, camPos) {
    if (disposed) return;
    for (const a of actors) {
      if (!a.active) continue;
      const p = a.holder.position;
      if (camPos) {
        const d2 = (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2;
        // 60m 밖은 그리지 않아요. 단, 누가 "숨김"으로 표시했으면(결투장 등) 그대로 둡니다.
        if (a.holder.visible && d2 > 60 * 60) a.holder.visible = false;
        else if (!a.holder.visible && a.want !== false && d2 < 55 * 55) a.holder.visible = true;
        if (!a.holder.visible) continue;
        if (d2 > 30 * 30) { a.mixer.update(dt * 0.6); continue; }
      }
      a.mixer.update(dt);
    }
  }

  async function preload(keys) {
    const list = [...new Set(keys)].filter((k) => SPECIES[k] && !gltf.has(k) && !failed.has(k));
    for (const k of list) { try { await load(k); } catch (e) { } }
    return [...gltf.keys()];
  }
  /* 지금 이 순간 쓸 수 있는 모델인지 — 아니면 부르는 쪽이 실루엣을 보여 줘요 */
  function has(key) { return gltf.has(key); }
  function isFailed(key) { return failed.has(key); }

  function dispose() {
    disposed = true;
    for (const a of actors) {
      try { a.mixer.stopAllAction(); a.mixer.uncacheRoot(a.root); } catch (e) { }
      try { scene.remove(a.holder); } catch (e) { }
      try {
        a.root.traverse((o) => { if (o.isMesh) { o.geometry?.dispose?.(); const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m?.map?.dispose?.(); m?.dispose?.(); } } });
      } catch (e) { }
    }
    actors.length = 0; gltf.clear(); pending.clear();
  }

  return {
    take, give, setTint, pose, play, update, preload, load, dispose, has, isFailed, show(a, on) { if (a) { a.want = on !== false; a.holder.visible = on !== false; } },
    get ready() { return [...gltf.keys()]; },
    SPECIES,
  };
}
