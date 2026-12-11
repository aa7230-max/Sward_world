/* ⚔️ 소드 월드 — 손 제스처 · 터치 · 키보드 조판 v3 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   원본 게임(Small Magic, blendi, MIT)은 키보드·마우스로 놀도록 만들어졌어요. 이 파일은 그 게임을 그대로 두고
   겉에서 두 손(전면 카메라, MediaPipe Hand Landmarker)·터치·키보드로 조작을 이어 줍니다.

   v3에서 바뀐 것
   ─ 손 두 개: 오른손 1~4번 · 왼손 6~9번. 손가락 수로 장전하고, **주먹을 쥐어야** 차징·발동(상태 머신 분리).
   ─ 방어막: 다섯 손가락 + 손목·검지MCP·새끼MCP의 외적 법선 + 좌우손/거울 보정으로 손등이면 펴고 손바닥이면 풀어요.
   ─ 강도는 주먹 쥔 시간, 사거리는 손 크기 변화 + 기준점 거리로 계산해 화면에 함께 보여 줘요.
   ─ 저지연: 워커 스로틀 + 속도 예측 보간(커서가 손을 즉시 따라가요), 35ms 스무딩.
   ─ 새끼손가락만: 손을 움직여 좌우·상하 90°까지 보는 자유 시선(절대 각도 매핑, 즉시 반응).
   ─ UI: 왼쪽 아래 플로팅 조이스틱 · 오른쪽 네 버튼(달리기·점프·앉기·하늘 날기) · 구석 접이식 패널 · 수호 HUD.
   ─ 수호: 구름 마을(광장·집·우물·시장·목장·주민)과 그림자 마물, 마을 평화도·처치 수·방향 나침반.
   ─ 온라인 대비: 상태는 serialize()/events 로 깔끔히 뽑을 수 있게 분리(위치·회전·동작·스킬·방어·수호).
   ─ 연출: 프리렌풍 마법진·광선은 풀링한 메시 몇 개로만 더해요. 게임 원본의 스킬 이펙트는 그대로 둬요.
   ─ 무게: 손 추론은 워커, 적응형 DPR(0.65~1.0)·그림자·파티클·물리 블록·가시거리를 FPS에 맞춰 자동 조절. */

import { createCharacters } from './characters.js?v=1.4.2';
import { createCloudPet } from './petcloud.js?v=1.4.2';
import { mountPvp } from './pvp.js?v=1.4.2';
import { SKILLS, SLOT_NUM, baseIndex, DEFAULT_LOADOUT as DEFAULT_SLOTS } from './skills.js?v=1.4.2';
import { createRealms } from './realms.js?v=1.4.2';
import { mountAdventureUI } from './adventure-ui.js?v=1.4.2';
import { createArena } from './arena.js?v=1.4.2';
import { createBestiary } from './monsters.js?v=1.4.2';
import { createV120 } from './v120.js?v=1.4.2';
import { createHome } from './home.js?v=1.4.2';
import { createGuide } from './guide.js?v=1.4.2';
import { createRemix } from './remix.js?v=1.4.2';
import { mountModes, ARCADE } from './modes.js?v=1.4.2';

/* 폰에서 카메라 권한 창이나 앱 전환만으로 게임이 스스로 멈추지 않게 해요.
   원본 게임은 blur·visibilitychange·pointerlockchange 때 스스로 일시정지하고 어두운 메뉴를 띄워요.
   터치 기기에서는 그게 '검은 화면'이 됐어요. 이 파일이 main.js보다 먼저 도니, 그 세 사건의
   일시정지 핸들러만 빈 함수로 바꿔 등록해요(다른 코드는 그대로). */
(() => {
  const guarded = { blur: 1, visibilitychange: 1, pointerlockchange: 1 };
  const patch = (t) => {
    const add = t.addEventListener;
    if (!add || add.__swordPatched) return;
    const wrapped = function (type, fn, opt) {
      if (guarded[type] && typeof fn === 'function' && !fn.__swordKeep) {
        const noop = function () { };
        noop.__orig = fn;
        return add.call(this, type, noop, opt);
      }
      return add.call(this, type, fn, opt);
    };
    wrapped.__swordPatched = true;
    t.addEventListener = wrapped;
  };
  try { patch(window); patch(document); } catch (e) { }
})();

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const now = () => performance.now();
const TAU = Math.PI * 2;

/* 스킬 목록은 skills.js의 📖 마법 스킬 도서가 정본이에요 — 원본 게임의 9가지 효과를 빌려 써요. */
const SPELLS = SKILLS;
const IDX = Object.fromEntries(SPELLS.map((s, i) => [s.key, i]));
const CHAR_KR = { grum: '☁️ 구름', water: '💧 워터', wizard: '🧙 마법사' };
const Q_KR = ['자동', '부드럽게', '선명하게'];
const LS = { slots: 'sword.slots', char: 'sword.char', q: 'sword.q', hint: 'sword.hint', cal: 'sword.cal', lock: 'sword.lockon', pet: 'sword.petvoice', up: 'sword.up', best: 'sword.best', ultra: 'sword.ultra', qpref: 'sword.qpref', flip: 'sword.fliphand', sound: 'sword.sound' };

/* ⚡ v1.3.2 — 엔진(main.js)이 첫 화면을 만들기 **전에** 화질 등급을 알려 줘요.
   손(jhands.js)이 main.js보다 먼저 실행되니, 여기서 정해 두면 3D 렌더 타깃을 처음부터 가볍게 만들 수 있어요.
   · 폰·태블릿(터치 기기)은 MSAA 4× → 2× (초경량은 0). 412×892 화면에서 컬러·깊이 버퍼를 4배로 잡고
     매 프레임 resolve 하던 것이 폰 GPU에서 가장 비싼 부분 중 하나였어요. 글자·UI는 HTML(DOM)이라 영향이 없어요.
   · '✨ 선명'을 고른 사람은 예전처럼 4×를 써요. (저장된 값이 없으면 폰은 2×) */
(() => {
  let qp = 0;
  try { qp = clamp((localStorage.getItem(LS.qpref) | 0), 0, 2); } catch (e) { }
  const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const mobile = touch || /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '');
  const msaa = mobile ? (qp === 2 ? 4 : qp === 1 ? 0 : 2) : 4;
  try { window.__SWQ = { msaa, mobile, qp }; } catch (e) { }
})();

/* 스킬마다 다른 쿨타임 — 도서(skills.js)에 적힌 값을 쓰고, 없으면 기본값 */
const CD_OF = Object.fromEntries(SPELLS.map((s) => [s.key, s.cd]));
const HEAVY = Object.fromEntries(SPELLS.filter((s) => s.cd >= 2).map((s) => [s.key, 1]));
const ARC_COL = Object.fromEntries(SPELLS.map((s) => [s.key, s.col]));
const VIB = {
  fire: [9], frost: [7, 24, 9], wind: [8, 18], growth: [6],
  explosion: [26, 34, 30], singularity: [30, 52, 24, 52, 40], tornado: [13, 24, 13], time: [10, 26, 10], cleave: [12, 22],
};
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// 화면 배율 — v1.3.0: 캐릭터·UI가 뭉개지지 않게 DPR 1.0~1.25로 되돌렸어요.
// (v1.1.1의 장축 760px · DPR 0.75는 가벼웠지만 윤곽이 뭉개졌어요. 무게는 그림자 OFF·폴리곤·동적 해상도로 잡고,
//  픽셀 배율만 선명한 쪽으로 올립니다. 캡은 '이보다 크게는 안 그린다'는 상한일 뿐이에요.)
const RENDER_CAP = { ultra: 1600, normal: 1920 };
const DPR_MIN = 1.0;           // 이 아래로는 내리지 않아요 (선명도 하한)
const DPR_MAX = 1.25;          // 이 위로는 올리지 않아요 (발열·필레이트 상한)

/* 🔊 소리 켜기/끄기 — 효과음(Sfx)과 게임 원본 소리를 한 번에 다뤄요.
   게임 원본의 소리 엔진은 `window.lab.sound` 로 안 잡혀요(원본이 만든 직후에 변수를 채우지 못해요).
   그래서 AudioContext 를 만드는 순간을 우리가 기억해 두었다가, 끌 땐 통째로 suspend() 해요 —
   지직거림·발음 수를 줄이는 데도 도움이 되고, 화면·프레임은 그대로예요. */
const AC_ALL = [];
let SOUND_ON = true;                  // applySound 가 동기화해요 (모듈 초기에는 S 가 아직 없어요)
function rememberAudioContexts() {
  try {
    const Orig = window.AudioContext || window.webkitAudioContext;
    if (!Orig || Orig.__swordWrapped) return;
    const Wrapped = function (...a) {
      const c = new Orig(...a);
      try { AC_ALL.push(c); if (!SOUND_ON) c.suspend().catch(() => { }); } catch (e) { }
      return c;
    };
    Wrapped.prototype = Orig.prototype;
    try { Object.setPrototypeOf(Wrapped, Orig); } catch (e) { }
    Wrapped.__swordWrapped = true;
    window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  } catch (e) { }
}
rememberAudioContexts();

function applySound(on, quiet) {
  S.soundOn = !!on;
  SOUND_ON = S.soundOn;
  try { Sfx.setMuted(!S.soundOn); } catch (e) { }
  try { if (S.lab?.sound) S.lab.sound.quiet = !S.soundOn; } catch (e) { }
  // 게임 원본 오디오(TA 엔진·음악 엘리먼트)도 함께
  for (const c of AC_ALL) { try { if (S.soundOn) c.resume().catch(() => { }); else c.suspend().catch(() => { }); } catch (e) { } }
  try { if (S.lab?.music) S.lab.music.quiet = !S.soundOn; } catch (e) { }
  try { localStorage.setItem(LS.sound, S.soundOn ? '1' : '0'); } catch (e) { }
  const b = $('hm-btn-sound'), lb = $('hm-sound-label');
  if (b) b.classList.toggle('on', S.soundOn);
  if (lb) lb.textContent = S.soundOn ? '소리 켜짐' : '소리 꺼짐';
  const ic = $('hm-sound-ic'); if (ic) ic.textContent = S.soundOn ? '🔊' : '🔇';
  if (!quiet) {
    if (S.soundOn) { try { Sfx.wake(); Sfx.chime(); } catch (e) { } }
    toast(S.soundOn ? '🔊 소리를 켰어요' : '🔇 소리를 껐어요 · 영상은 그대로예요', 1400);
  }
  return S.soundOn;
}

// 스킬 칸 8개: 0~3 = 오른손(1~4번), 4~7 = 왼손(6~9번). 5번(엄지)은 결계 자리예요.
const HAND_KR = { Right: '오른손', Left: '왼손' };

/* ───────────────────────── 상태 ───────────────────────── */
const S = {
  lab: null, THREE: null, chars: null, village: null,
  // 카메라·손 추적
  cam: false, camWanted: true, stream: null, video: null, worker: null, workerReady: false, workerBad: false,
  inferEvery: 26, inferBusy: false, lastDetect: 0, detectMs: 0, handed: 0, handRaw: '',
  // 좌우 반전 기본값: 이제 '반전 안 함'이 기본이에요 (전면 카메라 원본 그림 기준).
  // 기기·WebView에 따라 반대로 나오면 설정의 🖐️ 손 좌우 반전 한 번으로 바꿔요(?fliphand=1/0으로도 강제 가능).
  flipHand: /[?&]fliphand=1/.test(location.search) ? true : (/[?&]fliphand=0/.test(location.search) ? false : false),
  hands: { Right: null, Left: null },
  // 조작
  joy: { x: 0, y: 0, id: null },
  look: { id: null, dx: 0, dy: 0 },
  keys: { jump: 0, run: false, sit: false, fly: false },   // 버튼 상태
  jumpEdge: false, jumpHeld: false, sitHold: false,
  sit: false, fly: false, flyY: 0, flyV: 0, flySpeed: 0,
  lookMode: false, lookRef: { x: 0.5, y: 0.5, yaw: 0, pitch: 0, at: 0 },
  // 스킬
  slot: 0, slots: DEFAULT_SLOTS.slice(), ultra: true, realms: null, advUI: null, aimLock: null, castAt: 0, castLockAt: 0,
  dashAt: 0, dashFor: 0, dashCool: 0, stuckAt: 0, lastMoveAt: 0, dyn: 1, dynAt: 0, dynUpAt: 0,
  charge: null,            // {side, slot, at, power, range}
  castHold: false, releaseFrames: 0, capOn: false, range: 11, rangeMul: 1,
  wardOn: false, wardSide: '', wardK: 0, wardRipple: 0, wardOffAt: 0,
  // 화면·품질
  fps: 60, fpsN: 0, fpsAt: now(), frameMs: 16, qMode: 0, level: 0, dpr: 0.72, dprMin: 0.95,
  qPref: 0, pad: false,        // 화질 모드(0 균형 · 1 초경량 · 2 선명) · 패드(태블릿) 감지
  dprCap: 0.75, slowAt: 0, fastAt: 0, shadowOn: false, particleCap: 260, far: 3200,
  dyn: 1, dynAt: 0, dynUpAt: 0,
  // 수호
  peace: 100, kills: 0, combo: 0, comboAt: 0, lastKills: 0, threatT: 0,
  // 기타
  debug: false, help: false, menu: false, palSlot: -1, playing: false, started: 0, disposed: false, charThird: false,
  soundOn: true,
  logs: [], toastTimer: 0, comboTimer: 0, v3: null, v3b: null, dir: null, aimRaw: null,
  proj: { x: 0, y: 0, on: false }, ilSet: false,
  // v1.4.0 — 🎯 톡으로 겨눈 적(자동 조준), 모드 허브, 결투장 집중, 마지막 시전 시각
  lock: null, modes: null, mode: 'free', arenaFocus: false, arenaBoost: false, lastCastAt: 0,
  fpsAvg: 16, camAutoTried: false, handLostAt: 0, handSeenAt: 0, inferNow: 0,
  // 손맛 · 검기 · 날씨 · 스토리
  slashAt: 0, shakeAt: 0, comboFx: 0,
  weather: 'clear', weatherAuto: true, rain: null, stars: null, sky: null, skyRad: 3000,
  face: { on: false, det: null, bad: false, at: 0, busy: false, cx: 0.5, cy: 0.5, yaw: 0, pitch: 0, ay: 0, ap: 0, neutral: null, seen: 0, main: false, ready: false, miss: 0, gainY: 3.2, gainP: 3.0, cv: null, w: 0, h: 0, eye: 0, lastMsg: 0 },
  npcAt: 0, npcWho: '', storyAt: 0, bossKey: '',
  // 캘리브레이션 · 쿨타임 · 합체 · 자동 락온 · 구름펫 · 개발 · 등급 · 반사
  cal: { done: false, scanning: false, t0: 0, endAt: 0, fN: 0, fx: 0.5, fy: 0.42, fw: 0, fh: 0, yaw0: 0, pitch0: 0, hN: 0, hSum: 0, hand: 0, n0: null },
  cool: [0, 0, 0, 0, 0, 0, 0, 0], charge2: null, fusionAt: 0, cdToastAt: 0, boost: 0, rangeStep: 0,
  auto: { on: true, t: 0, has: false, x: 0, y: 0, z: 0, hp: 1, max: 1, boss: false, nm: '', d: 0, id: -1 },
  pet: { g: null, glow: null, at: 0, x: 0, y: 0, z: 0, pop: 0, txt: '', voice: false, think: 0, hideAt: 0, bAt: 0, lastIdle: 0 },
  up: { pts: 0, lv: {} }, run: { i: 0, at: 0, hits: 0, dmg: 0, combo: 0 }, best: {}, rank: '',
  wardAt: 0, parryAt: 0, parryReady: 0, parryN: 0, inc: null,
  prayer: { on: false, k: 0, at: 0, orb: null, ring: null, glow: null, ptsAt: 0, cdAcc: 0 },
};
// 검사·디버그용 손잡이 (배포 화면에는 아무 영향 없음)
try { window.__swordS = S; } catch (e) { }

/* ───────────────────────── 작은 도우미 ───────────────────────── */
function toast(text, ms = 2000) {
  const t = $('hm-toast'); if (!t) return;
  t.textContent = text; t.classList.add('on');
  clearTimeout(S.toastTimer); S.toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}
function combo(text, sub = '', ms = 1500) {
  const c = $('hm-combo'); if (!c) return;
  c.innerHTML = text + (sub ? `<small>${sub}</small>` : ''); c.classList.add('on');
  clearTimeout(S.comboTimer); S.comboTimer = setTimeout(() => c.classList.remove('on'), ms);
}
// 구름 앱(부모 창)에 알려요 — 앱 안(iframe)일 때만, 단독 실행이면 조용히 넘어가요
function tellParent(msg) {
  try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*'); } catch (e) { }
}
function log(text) {
  const t = new Date();
  const hh = String(t.getHours()).padStart(2, '0'), mm = String(t.getMinutes()).padStart(2, '0'), ss = String(t.getSeconds()).padStart(2, '0');
  S.logs.unshift(`${hh}:${mm}:${ss} ${text}`);
  if (S.logs.length > 4) S.logs.length = 4;
}
function errLog(e) { log('⚠ ' + String((e && e.message) || e).slice(0, 60)); }

/* ── 온라인 매칭 대비: 상태는 snapshot(), 사건은 이 작은 큐로 주고받아요 (직렬화 가능) ── */
S.events = []; S.evSeq = 0;
function emit(kind, data) {
  S.events.push({ seq: ++S.evSeq, t: Math.round(now()), kind, data: data || null });
  if (S.events.length > 64) S.events.splice(0, S.events.length - 64);
}
/* ⚔️ 1.2.1 — 진동: 앱(AndroidVibe) → navigator.vibrate → (둘 다 막히면) 손맛은 소리·화면으로 */
function buzz(ms) { try { return window.__vibe ? window.__vibe(ms) : navigator.vibrate?.(ms); } catch (e) { return false; } }
/* 스킬마다 다른 진동 — 작은 기술은 짧게 톡, 큰 기술은 묵직하게 울려요 */
function vibSkill(key, power) {
  const base = VIB[key] || [10];
  const pat = power > 0.85 ? base.concat([24, Math.round(18 + power * 26)]) : (power > 0.55 ? base.concat([16]) : base);
  buzz(pat);
}

/* ───────────────────────── 소리(코드로 만드는 짧은 소리, 파일 없음) ─────────────────────────
   v1.1.1 — '지직거림'의 원인을 걷어냈어요.
   ① 예전엔 AudioContext 를 기본값(latencyHint 'interactive', 아주 짧은 버퍼)으로 열었어요.
      손 추론·셰이더 컴파일로 메인 스레드가 50~200ms 밀리면 오디오 버퍼가 모자라 ✂ 끊기고 지직거렸어요.
      → 'playback'(큰 버퍼)으로 열어 여유를 두고, 샘플레이트도 기기 기본값을 그대로 써요(48k 강제 변환 ✂).
   ② 소리마다 new AudioBuffer(수천 샘플)를 만들어 그 자리에서 Math.random 으로 채웠어요 → 타격 순간 GC 렉.
      → 백색소음 버퍼 하나를 처음에 만들어 계속 재사용해요.
   ③ 오실레이터·게인을 만들기만 하고 disconnect 하지 않았고, 동시 발음 수 제한이 없었어요.
      → 동시 4개 상한(가장 오래된 것 stop) + 끝나면 onended 로 스스로 선을 끊어요.
   ④ 소리마다 setInterval/resume 를 반복 호출했어요 → 400ms 에 한 번만 resume 해요. */
const Sfx = (() => {
  let ac = null, master = null, down = false, muted = false, resumeAt = 0, noiseBuf = null;
  const MAX_VOICES = 4;
  const voices = [];                                  // 지금 울리는 소리 { src, gain }

  const ctx = () => {
    if (down || muted) return null;
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { down = true; return null; }
        try { ac = new AC({ latencyHint: 'playback' }); } catch (e) { ac = new AC(); }
        master = ac.createGain();
        master.gain.value = 0.5;
        // 출력이 넘치면(동시에 여러 소리) 잘려서 지직거려요 — 소리 전체를 살짝 눌러 두는 리미터
        const comp = ac.createDynamicsCompressor();
        try {
          comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 6;
          comp.attack.value = 0.003; comp.release.value = 0.18;
        } catch (e) { }
        master.connect(comp); comp.connect(ac.destination);
      }
      if (ac.state === 'suspended' && now() - resumeAt > 400) {
        resumeAt = now();
        ac.resume().catch(() => { });
      }
      return ac;
    } catch (e) { down = true; return null; }
  };

  /* 동시 발음 수 상한 — 넘치면 가장 오래된 소리를 끊어요(쌓이면 지직 + 렉) */
  function trim() {
    while (voices.length >= MAX_VOICES) {
      const v = voices.shift();
      try { v.src.stop(); } catch (e) { }
      try { v.src.disconnect(); } catch (e) { }
      try { v.gain.disconnect(); } catch (e) { }
    }
  }
  function track(src, gain) {
    const v = { src, gain };
    voices.push(v);
    src.onended = () => {
      const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
      try { src.disconnect(); } catch (e) { }
      try { gain.disconnect(); } catch (e) { }
    };
    return v;
  }
  /* 1초짜리 백색소음 버퍼 하나 — 매번 만들지 않아요 */
  function noiseSrc(a) {
    if (!noiseBuf) {
      const n = Math.max(1, Math.floor(a.sampleRate));
      noiseBuf = a.createBuffer(1, n, a.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = a.createBufferSource(); src.buffer = noiseBuf; return src;
  }
  function blip(f, f2, dur, vol, type, at = 0) {
    const a = ctx(); if (!a) return;
    trim();
    const t0 = a.currentTime + at;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    track(o, g);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq, at = 0) {
    const a = ctx(); if (!a) return;
    trim();
    const t0 = a.currentTime + at;
    const src = noiseSrc(a);
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq || 1800; bp.Q.value = 0.8;
    const g = a.createGain();
    // 소리마다 버퍼를 만들지 않고, 버퍼 앞부분만 잘라 게인으로 감쇠를 만들어요
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp); bp.connect(g); g.connect(master);
    track(src, g);
    src.start(t0, Math.random() * 0.4);
    src.stop(t0 + dur + 0.02);
  }
  return {
    wake() { ctx(); },
    get count() { return voices.length; },
    get muted() { return muted; },
    setMuted(on) {
      muted = !!on;
      for (const v of voices.splice(0)) {
        try { v.src.stop(); v.src.disconnect(); v.gain.disconnect(); } catch (e) { }
      }
      if (master) { try { master.gain.value = muted ? 0 : 0.5; } catch (e) { } }
    },
    thump(power) { blip(120 - 30 * power, 46, 0.22 + 0.12 * power, 0.26, 'sine'); noise(0.09, 0.09, 700); },
    slash() { noise(0.14, 0.12, 3200); blip(900, 320, 0.12, 0.05, 'triangle'); },
    hit() { blip(320, 120, 0.10, 0.07, 'square'); },
    chime() { blip(660, 990, 0.16, 0.06, 'sine'); blip(990, 1320, 0.18, 0.05, 'sine', 0.09); },
    boss() { blip(70, 54, 0.7, 0.16, 'sawtooth'); noise(0.5, 0.06, 300); },
  };
})();

/* ── 찰나의 섬광 · 카메라 흔들림 (DOM만 움직여 가벼워요) ── */
function flash(power = 1) {
  const el = $('hm-flash'); if (!el) return;
  el.style.opacity = String(0.55 + 0.45 * power);
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  setTimeout(() => { el.style.opacity = ''; }, 300);
}
function shakeCanvas(power = 1) {
  const v = S.viewEl || (S.viewEl = document.getElementById('view'));
  if (!v) return;
  const cls = power > 0.92 ? 'sh3' : power > 0.6 ? 'sh2' : 'sh1';
  v.classList.remove('sh1', 'sh2', 'sh3');
  void v.offsetWidth;
  v.classList.add(cls);
  clearTimeout(S.shakeT);
  S.shakeT = setTimeout(() => v.classList.remove('sh1', 'sh2', 'sh3'), 380);
}

/** 손 카드가 카메라 프리뷰·보스 체력줄과 겹치지 않게: 실제 아래 끝을 재서 그 밑에 붙여요 */
function layoutHud() {
  const cam = $('hm-cam'), hands = $('hm-hands'), boss = $('hm-boss');
  if (!hands) return;
  // Lv 칩(24px)+목표 칩(22px) 아래에서 시작해요 — 손 카드가 겹치지 않게
  let top = 100;
  const camOn = cam && cam.classList.contains('on');
  if (camOn) { const r = cam.getBoundingClientRect(); if (r.height > 0) top = Math.max(top, Math.round(r.bottom + 10)); }
  const bossOn = boss && boss.classList.contains('on');
  if (bossOn) { const r = boss.getBoundingClientRect(); if (r.height > 0) top = Math.max(top, Math.round(r.bottom + 8)); }
  hands.style.top = `${top}px`;
  // 토스트·안내도 손 카드 아래를 따라가요 (카메라 프리뷰가 켜지면 같이 내려감)
  $('hm')?.style.setProperty('--hands-top', `${top}px`);
}

/* ───────────────────────── 스킬 칸 저장 ───────────────────────── */
function loadPrefs() {
  try {
    const a = JSON.parse(localStorage.getItem(LS.slots) || 'null');
    if (Array.isArray(a) && a.length === 8 && a.every((n) => Number.isInteger(n) && n >= 0 && n < SPELLS.length)) S.slots = a;
  } catch (e) { }
  try { const c = localStorage.getItem(LS.char); if (c && CHAR_KR[c]) S.charKey = c; } catch (e) { }
  try { const q = Number(localStorage.getItem(LS.q)); if (q === 0 || q === 1 || q === 2) S.qMode = q; } catch (e) { }
  // 📱 패드(태블릿) 감지 — 폰보다 픽셀이 훨씬 많아 Fill-rate에 먼저 걸려요.
  //    (Z 폴드 안쪽 화면처럼 애매한 크기는 폰으로 둡니다: 장축 900 미만)
  try { S.pad = Math.max(innerWidth || 0, innerHeight || 0) >= 900 && Math.min(innerWidth || 0, innerHeight || 0) >= 600; } catch (e) { S.pad = false; }
  // v1.3.2 — '⚡ 초경량'은 지형·마물 수까지 한 단계 가볍게(지형 3칸마다 · 마물 3 · 그림자 마물 4).
  //   지형은 처음 만들 때 한 번만 정해지니, 모드를 바꾸면 다음에 열 때 반영돼요.
  try { window.__swordPadSpec = S.pad || (Number(localStorage.getItem(LS.qpref)) === 1); } catch (e) { try { window.__swordPadSpec = S.pad; } catch (e2) { } }
  // ⚡ 초경량 / ⚖️ 균형 / ✨ 선명 — 저장된 값이 없으면 패드는 '균형', 폰은 '균형'으로 시작해요
  try {
    const qp = Number(localStorage.getItem(LS.qpref));
    if (qp === 0 || qp === 1 || qp === 2) S.qPref = qp;
    else { const u = localStorage.getItem(LS.ultra); S.qPref = u === '1' ? 1 : 0; }
  } catch (e) { }
  S.ultra = S.qPref === 1;
  try { const f = localStorage.getItem(LS.flip); if (f === '0') S.flipHand = false; else if (f === '1') S.flipHand = true; } catch (e) { }
  // 🔊 소리 — 기본은 켬. 끄면 우리 효과음(Sfx)과 게임 원본 소리를 함께 음소거해요.
  try { if (localStorage.getItem(LS.sound) === '0') S.soundOn = false; } catch (e) { }
  // 정밀 스캔 결과(기준 얼굴 위치·기준 손 크기) — 기기를 바꾸면 설정에서 다시 스캔해요
  try {
    const c = JSON.parse(localStorage.getItem(LS.cal) || 'null');
    if (c && Number.isFinite(c.hand) && c.hand > 0.02 && c.hand < 0.9) {
      S.cal.done = true; S.cal.hand = c.hand; S.cal.fx = c.x ?? 0.5; S.cal.fy = c.y ?? 0.42; S.cal.fw = c.w || 0;
      S.cal.yaw0 = c.yaw || 0; S.cal.pitch0 = c.pitch || 0;
      S.cal.n0 = c.n0 || { x: S.cal.fx, y: S.cal.fy, yaw: S.cal.yaw0, pitch: S.cal.pitch0, w: S.cal.fw };
    }
  } catch (e) { }
  try { if (localStorage.getItem(LS.lock) === '0') S.auto.on = false; } catch (e) { }
  try { if (localStorage.getItem(LS.pet) === '1') S.pet.voice = true; } catch (e) { }
  try {
    const u = JSON.parse(localStorage.getItem(LS.up) || 'null');
    if (u && typeof u === 'object') { S.up.pts = Math.max(0, u.pts | 0); if (u.lv && typeof u.lv === 'object') S.up.lv = u.lv; }
  } catch (e) { }
  try { const b = JSON.parse(localStorage.getItem(LS.best) || 'null'); if (b && typeof b === 'object') S.best = b; } catch (e) { }
}
function saveSlots() {
  try { localStorage.setItem(LS.slots, JSON.stringify(S.slots)); } catch (e) { }
  if (S.realms) { S.realms.stats.slots = S.slots.slice(); S.realms.save(); }
}

/* ── 차징/쿨타임/강화 도우미 ── */
function chargeFor(side) {
  if (S.charge && S.charge.side === side) return S.charge;
  if (S.charge2 && S.charge2.side === side) return S.charge2;
  return null;
}
function clearCharge(side) {
  if (S.charge && S.charge.side === side) S.charge = null;
  else if (S.charge2 && S.charge2.side === side) S.charge2 = null;
  const h = S.hands[side]; if (h) h.charging = false;
  if (!S.charge && !S.charge2) { S.castHold = false; S.releaseFrames = 3; }
}
function anyCharge() { return S.charge || S.charge2; }
function cdMs(slot) { const sp = spellOf(slot); return (CD_OF[sp.key] ?? 2) * 1000 * (1 - 0.12 * uLv(sp.key, 'c')) * (S.home?.towerCd || 1); }
function cdLeft(slot) { return Math.max(0, (S.cool[slot] || 0) - now()); }
function uLv(key, kind) { const o = S.up.lv[key]; return o ? Math.min(3, o[kind] | 0) : 0; }
function uCost(lv) { return 2 + lv * 2; }
function saveUp() { try { localStorage.setItem(LS.up, JSON.stringify(S.up)); } catch (e) { } }
function addPts(n) {
  if (!n) return;
  S.up.pts = Math.max(0, S.up.pts + n);
  saveUp(); paintGuard(); paintUp();
  if (n > 0) popAt(innerWidth - 56, innerHeight * 0.22, '+' + n, '마력');
}

function spellOf(slot) { return SPELLS[clamp(S.slots[slot] ?? 0, 0, SPELLS.length - 1)]; }

/** 게임 쪽에 그 칸의 마법을 고르게 해요 (게임의 소지 마법 9종을 그대로 씀) */
function selectSpell(slot) {
  const sp = S.lab?.spells; if (!sp) return '';
  const i = clamp(S.slots[slot] ?? 0, 0, SPELLS.length - 1);
  const b = baseIndex(SPELLS[i].key);          // 19개 스킬 → 원본 9가지 효과 중 하나로
  if (sp.selected !== b) { try { sp.select(b); } catch (e) { } }
  return SPELLS[i].kr;
}

/* ───────────────────────── 손 상태 ───────────────────────── */
const P21 = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
function newHand(side) {
  return {
    side, present: false, score: 0, seenAt: 0, prevAt: 0, frames: 0,
    p: P21.map(() => ({ x: 0, y: 0, z: 0 })), warm: false,
    sx: 0.5, sy: 0.5, rx: 0.5, ry: 0.5, vx: 0, vy: 0,
    size: 0.2, sizeRef: 0, sizeSum: 0, sizeN: 0,
    ext: [false, false, false, false, false], fingers: 0, thumb: false,
    shape: 'none', raw: 'none', rawAt: 0, shapeAt: 0,
    face: 0, faceRaw: 0, faceAt: 0,
    loaded: -1, loadedAt: 0, charging: false, chargeAt: 0, power: 0, range: 1,
    swift: 0, lostAt: 0, cursor: null, card: null,
  };
}
S.hands.Right = newHand('Right');
S.hands.Left = newHand('Left');

const EXT_ON = [0.62, 0.55, 0.53, 0.49, 0.44];   // 펴짐 판정(손목-중수 기준 비율)
const EXT_OFF = [0.48, 0.42, 0.40, 0.37, 0.33];  // 접힘 판정(히스테리시스)

/** 손 21점을 읽어 손바닥 위치·크기·손가락·손등/손바닥을 갱신 (임시 객체 0) */
function readHand(h, lm, t) {
  const dt = h.prevAt ? clamp((t - h.prevAt) / 1000, 0.008, 0.2) : 0.033;
  h.prevAt = t;
  // 거울(자기 화면) 좌표로: 카메라 원본을 좌우로 뒤집어 '내가 보는 화면'과 같게
  const a = h.warm ? clamp(dt / 0.016, 0, 1) : 1;
  const p = h.p;
  for (let i = 0; i < 21; i++) {
    const q = lm[i];
    const x = 1 - q.x, y = q.y, z = q.z || 0;
    p[i].x = h.warm ? lerp(p[i].x, x, a) : x;
    p[i].y = h.warm ? lerp(p[i].y, y, a) : y;
    p[i].z = h.warm ? lerp(p[i].z, z, a) : z;
  }
  h.warm = true;
  const size = Math.max(0.02, Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y));
  h.size = size;
  if (!h.sizeRef) h.sizeRef = size;
  // 기준 손 크기: 처음 몇 번은 그대로, 뒤에는 아주 천천히 따라가요(손을 가까이/멀리 해도 기준이 흔들리지 않게)
  h.sizeSum += size; h.sizeN++;
  if (h.sizeN === 12) h.sizeRef = h.sizeSum / h.sizeN;

  // 손바닥 법선(손목→검지MCP × 손목→새끼MCP)의 크기 — 손이 옆으로 서는 '뒤집힘 전환'에서 작아져요.
  const cr0 = (p[5].x - p[0].x) * (p[17].y - p[0].y) - (p[5].y - p[0].y) * (p[17].x - p[0].x);
  const norm = Math.abs(cr0) / Math.max(0.00001, size * size);
  h.edge = norm < 0.34;                 // 전환 구간: 손가락·손바닥/손등을 새로 읽지 않고 직전 상태를 유지
  const ex = h.ext;
  if (!h.edge) {
    const ratio = (tip, mcp) => Math.hypot(p[tip].x - p[mcp].x, p[tip].y - p[mcp].y) / size;
    const pairs = [[4, 5], [8, 5], [12, 9], [16, 13], [20, 17]];
    for (let i = 0; i < 5; i++) {
      const r = ratio(pairs[i][0], pairs[i][1]);
      ex[i] = ex[i] ? r > EXT_OFF[i] : r > EXT_ON[i];
    }
    h.thumb = ex[0];
    h.fingers = (ex[1] ? 1 : 0) + (ex[2] ? 1 : 0) + (ex[3] ? 1 : 0) + (ex[4] ? 1 : 0);
  }

  // 손바닥 중심 (손목 + 네 MCP의 평균)
  const px = (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5;
  const py = (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5;
  const vdt = Math.max(0.008, dt);
  h.vx = clamp((px - h.rx) / vdt, -3, 3); h.vy = clamp((py - h.ry) / vdt, -3, 3);
  h.rx = px; h.ry = py;
  h.sx = px; h.sy = py;

  // 손등/손바닥: 손목→검지MCP × 손목→새끼MCP 의 z성분 부호.
  //   거울 좌표에서 '오른손 손바닥'은 +, '왼손 손바닥'은 - 가 돼요(좌우손 보정).
  const cr = cr0;
  const sign = h.side === 'Right' ? 1 : -1;
  // 전환 구간(norm이 작음)에서는 손바닥/손등을 바꾸지 않아요 — 완전히 뒤집힌 뒤에만 새로 읽어요
  const sideRaw = (h.edge || norm < 0.5) ? 0 : Math.sign(cr * sign);
  if (sideRaw) {
    if (sideRaw !== h.faceRaw) { h.faceRaw = sideRaw; h.faceAt = t; }
    else if (sideRaw !== h.face && t - h.faceAt > 110) h.face = sideRaw;
  }
  return h;
}

/** 손 모양 이름 */
function shapeOf(h) {
  const f = h.fingers;
  if (f === 0) return 'fist';
  if (f === 4) return h.thumb ? 'palm' : 'four';
  if (f === 1) return h.ext[1] ? 'one' : (h.ext[4] ? 'pinky' : 'other');
  if (f === 2) return h.ext[1] && h.ext[2] ? 'two' : 'other';
  if (f === 3) return 'three';
  return 'other';
}

/* ───────────────────────── 손 → 스킬 ───────────────────────── */
function slotFor(h) {
  // 오른손 1~4 → 0~3, 왼손 1~4 → 4~7
  if (!h.fingers || h.fingers > 4) return -1;
  return (h.side === 'Right' ? 0 : 4) + (h.fingers - 1);
}

function loadSlot(h, slot, quiet) {
  if (slot < 0 || slot > 7) return;
  if (h.loaded === slot) return;
  h.loaded = slot; h.loadedAt = now();
  const name = selectSpell(slot);
  S.slot = slot;
  paintHand(h);
  if (!quiet) {
    const sp = spellOf(slot);
    combo(`${sp.em} ${SLOT_NUM[slot]}번 · ${sp.kr}`, `${HAND_KR[h.side]} 장전`, 900);
  }
  log(`${HAND_KR[h.side]} ${SLOT_NUM[slot]}번 장전 · ${spellOf(slot).kr}`);
  emit('load', { side: h.side, slot: SLOT_NUM[slot], spell: S.slots[slot] });
}

function startCharge(h, t) {
  if (h.loaded < 0) return false;
  // 재장전 잠금: 방금 발동했으면 손을 확실히 펴거나 260ms가 지나야 다시 차징해요
  if (t < (h.rearmAt || 0)) return false;
  if (t < (h.chargeAt || 0)) return false;
  if (S.prayer.on) stopPrayer(false);            // 기도 중엔 공격 자세로 바뀌면 기도를 접어요
  const slot = h.loaded;
  const left = cdLeft(slot);
  if (left > 0.09) {
    if (t - (S.cdToastAt || 0) > 700) { S.cdToastAt = t; buzz(6); toast(`⏳ ${spellOf(slot).kr} · ${(left / 1000).toFixed(1)}초 남았어요`, 900); }
    return false;
  }
  if (S.charge && S.charge.side === h.side) return false;
  if (S.charge2 && S.charge2.side === h.side) return false;
  selectSpell(slot);
  const c = { side: h.side, slot, at: t, power: 0, range: 11 };
  const second = !!anyCharge();
  if (second) S.charge2 = c; else S.charge = c;
  h.charging = true; h.chargeAt = t;
  S.castHold = true; S.capOn = true;
  S.slot = slot;
  if (!second) { S.rangeMul = 1; S.range = 11; }
  // ⚔️ 주먹을 쥐는 순간, 시야 안에서 가장 알맞은 적에게 자동 초점을 붙여요
  S.aimLock = null;
  try {
    const cam = S.lab?.camera; if (cam) {
      const tgt = S.realms?.lockTarget(cam.position, aimDir(S.dir), 46);
      if (tgt) { S.aimLock = tgt; tgt.kind === 'npc' ? combo('🎯 자동 초점', tgt.nm, 800) : null; }
    }
  } catch (e) { }
  paintHand(h);
  log(`차징 · ${spellOf(slot).kr} (${HAND_KR[h.side]} 주먹)`);
  emit('charge', { side: h.side, slot: SLOT_NUM[slot] });
  if (second) { combo('⚡ 합체 준비', '두 주먹을 0.4초 더 쥐면 합체기', 1100); Sfx.chime(); }
  return true;
}

function fire(h, why) {
  const c = chargeFor(h.side);
  if (!c) { h.charging = false; return; }
  // 강도 = 주먹을 쥔 시간(프레임 루프와 무관하게 시각으로 계산) + 기도로 모은 기
  const power = clamp((now() - c.at) / 1200 + S.boost, 0.08, 1.4);
  const m = measureRange(h);
  const sp = SPELLS[S.slots[c.slot] ?? 0];
  const range = clamp(m.range * (1 + 0.07 * uLv(sp.key, 'r')), 5.5, 34);
  S.rangeMul = m.mul; S.range = range; S.rangeStep = m.step;
  clearCharge(h.side);
  S.cool[c.slot] = now() + cdMs(c.slot);
  combo(`${sp.em} ${sp.kr} 발동!`, `강도 ${Math.round(Math.min(1, power) * 100)}% · 사거리 ${range.toFixed(1)}m · ${why}`, 1200);
  log(`시전 · ${sp.kr} ${Math.round(Math.min(1, power) * 100)}% (${why})`);
  emit('cast', { side: h.side, slot: SLOT_NUM[c.slot], spell: S.slots[c.slot], power: Math.round(Math.min(1, power) * 100) / 100, range: Math.round(range * 10) / 10 });
  S.boost = 0;
  // 🎯 톡으로 겨눈 적이 있으면 그것부터 — 조준이 흔들리지 않게 그 적에게서 방향을 잡아요
  const locked = lockFoeNow();
  try {
    if (locked) {
      const cam0 = S.lab?.camera;
      if (cam0) {
        const dx = locked.x - cam0.position.x, dy = locked.y - cam0.position.y, dz = locked.z - cam0.position.z;
        const l = Math.hypot(dx, dy, dz) || 1;
        S.dir.set(dx / l, dy / l, dz / l);
      }
    }
  } catch (e) { }
  try { fxFire(Math.min(1, power), range, sp.key); } catch (e) { }
  S.lastCastAt = now();
  // ── 실제 피해는 '날아가는 탄'이 도착할 때 — 빠르게 움직이면 MISS, 방어 중이면 GUARD ──
  try {
    const cam = S.lab?.camera; if (cam) {
      const dir = aimDir(S.dir).clone();
      const tgt = locked
        || ((S.aimLock && S.lab && Math.hypot(S.aimLock.x - cam.position.x, S.aimLock.z - cam.position.z) < 48)
          ? S.aimLock : S.realms?.lockTarget(cam.position, dir, 46));
      if (tgt) {
        const dx = tgt.x - cam.position.x, dy = tgt.y - cam.position.y, dz = tgt.z - cam.position.z;
        const l = Math.hypot(dx, dy, dz) || 1;
        dir.set(dx / l, dy / l, dz / l);
      }
      const dmg = (14 + power * 30) * (sp.dmg || 1) * (S.realms?.atkMul || 1) * (S.v120?.dmgMul || 1);
      const aimP = aimEndPoint(range);
      if (sp.base === 'singularity') {
        // 🕳️ 블랙홀: 끌어당김 + 틱 피해 + 마지막 대폭발 (v120)
        try { S.v120?.castBlackHole(power, range, tgt ? { x: tgt.x, y: tgt.y, z: tgt.z } : null); } catch (e) { }
      } else {
        S.realms?.cast({
          x: cam.position.x + dir.x * 1.1, y: cam.position.y + dir.y * 1.1, z: cam.position.z + dir.z * 1.1,
          dx: dir.x, dy: dir.y, dz: dir.z, power, range: Math.max(range, 8), dmg, skill: sp.key, color: sp.col,
          target: tgt ? { id: tgt.id, kind: tgt.kind, x: tgt.x, y: tgt.y, z: tgt.z, name: tgt.nm, hp: tgt.hp, max: tgt.max, size: tgt.size } : null,
        });
        try { S.home?.hitAt?.(aimP.x, aimP.y, aimP.z, 3.2 + power * 2.4, dmg * 0.5); } catch (e) { }
      }
    }
  } catch (e) { }
  S.aimLock = null;
  flash(0.3 + power * 0.5);
  shakeCanvas(0.5 + power * 0.75);
  Sfx.thump(Math.min(1, power));
  vibSkill(sp.key, power);
  // 성장 기록 (등급에 쓰여요)
  S.run.hits++; S.run.dmg += Math.round(16 + power * 24 + 10 * uLv(sp.key, 'p'));
  paintHand(h);
}

/* ── ⚡ 양손 합체기: 두 손 모두 주먹이면 두 마법이 합쳐져요 ── */
function checkFusion(t) {
  const a = S.charge, b = S.charge2;
  if (!a || !b) return;
  const hA = S.hands[a.side], hB = S.hands[b.side];
  if (!(hA?.present && hB?.present && hA.shape === 'fist' && hB.shape === 'fist')) return;
  if (Math.min(t - a.at, t - b.at) < 320) return;
  fireFusion(t, a, b);
}

function fireFusion(t, a, b) {
  a = a || S.charge; b = b || S.charge2;
  if (!a || !b) return;
  const spA = SPELLS[S.slots[a.slot] ?? 0], spB = SPELLS[S.slots[b.slot] ?? 0];
  const power = clamp(((t - a.at) + (t - b.at)) / 2400 + S.boost, 0.45, 1.6);
  const hA = S.hands[a.side], hB = S.hands[b.side];
  const m = measureRange(hA || hB);
  const range = clamp(m.range * 1.25 + 4, 9, 36);
  S.fusionAt = t; S.boost = 0;
  S.charge = null; S.charge2 = null;
  if (hA) { hA.charging = false; paintHand(hA); }
  if (hB) { hB.charging = false; paintHand(hB); }
  S.castHold = true; S.releaseFrames = 4;
  S.cool[a.slot] = t + Math.max(cdMs(a.slot), 3200);
  S.cool[b.slot] = t + Math.max(cdMs(b.slot), 3200);
  S.range = range; S.rangeMul = m.mul;
  // 게임 원본 마법도 한 번 나가게 두고, 그 위에 우리 합체 연출·피해를 얹어요
  setTimeout(() => { try { S.castHold = false; S.releaseFrames = 3; } catch (e) { } }, 120);
  combo(`⚡ 합체기 · ${spA.kr} + ${spB.kr}`, `강도 ${Math.round(Math.min(1, power) * 100)}% · 사거리 ${range.toFixed(1)}m`, 2000);
  log(`합체기 · ${spA.kr}+${spB.kr} ${Math.round(power * 100)}%`);
  emit('fusion', { a: SLOT_NUM[a.slot], b: SLOT_NUM[b.slot], power: Math.round(power * 100) / 100, range: Math.round(range * 10) / 10 });
  try { fxFusion(power, range, spA.key, spB.key); } catch (e) { }
  const p = aimEndPoint(range);
  try {
    const cam = S.lab?.camera;
    if (cam && S.realms) {
      const dir = aimDir(S.dir).clone();
      const tgt = S.realms.lockTarget(cam.position, dir, 48);
      if (tgt) { const dx = tgt.x - cam.position.x, dy = tgt.y - cam.position.y, dz = tgt.z - cam.position.z, l = Math.hypot(dx, dy, dz) || 1; dir.set(dx / l, dy / l, dz / l); }
      S.realms.cast({ x: cam.position.x + dir.x, y: cam.position.y + dir.y, z: cam.position.z + dir.z, dx: dir.x, dy: dir.y, dz: dir.z,
        power: Math.min(1.4, power), range: range + 4, dmg: (60 + power * 70) * (S.realms.atkMul || 1), skill: 'fusion', color: 0xfff0c0,
        target: tgt ? { id: tgt.id, kind: tgt.kind, x: tgt.x, y: tgt.y, z: tgt.z, name: tgt.nm, hp: tgt.hp, max: tgt.max, size: tgt.size } : null });
    }
  } catch (e) { }
  let hits = 0;
  try {
    hits = S.village?.blast?.(p.x, p.y, p.z, 5.5 + 3.2 * power, 1.9 + power) || 0;
    S.village?.pull?.(p.x, p.y, p.z, 9 + 4 * power, 1.1, 0.016);
  } catch (e) { }
  flash(1); shakeCanvas(1.7); Sfx.thump(1); Sfx.slash(); buzz([30, 50, 30, 60, 70]);
  popAt(innerWidth / 2 - 30, innerHeight * 0.4, '⚡ 합체!', hits ? `${hits} 연쇄` : '대형 기술');
  S.run.hits += 2 + Math.min(6, hits); S.run.dmg += Math.round(60 + power * 70);
  S.pet.pop = 1.4;
  if (S.pet.g) petSay('두 손을 합쳤어!', 1600, true);
}

function cancelCharge(h) {
  if (!chargeFor(h.side)) { h.charging = false; return; }
  clearCharge(h.side);
  paintHand(h);
}

/** 손이 휘두른 방향으로 검기를 날려요 — 손 궤적과 조준이 1:1, 부채꼴 적중 */
function doSlash(h) {
  const lab = S.lab; if (!lab || S.disposed) return;
  const cam = lab.camera;
  if (now() - S.slashAt < 300) return;
  S.slashAt = now();
  const fwd = aimDir(S.dir).clone();
  const right = new S.THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  const up = new S.THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  const dir = fwd.clone()
    .addScaledVector(right, clamp(h.vx, -3, 3) * 0.55)
    .addScaledVector(up, clamp(-h.vy, -3, 3) * 0.55)
    .normalize();
  const power = clamp(Math.hypot(h.vx, h.vy) / 3, 0.35, 1);
  const hit = S.aimRaw ? S.aimRaw(cam.position, dir, 40) : null;
  const dist = hit && hit.dist ? Math.min(13, hit.dist) : 11;
  const point = S.v3b.copy(cam.position).addScaledVector(dir, dist);
  try { fxSlash(cam.position, dir, Math.atan2(h.vy, h.vx), power); } catch (e) { }
  let n = 0;
  try { n = S.village?.slash?.(point.x, point.z, dir.x, dir.z, 7.5 + power * 2.5, 1.1 + power * 0.3) || 0; } catch (e) { }
  flash(0.3 + power * 0.45);
  shakeCanvas(0.55 + power * 0.55);
  Sfx.slash();
  vibSkill('cleave', power);
  combo('⚔️ 검기!', n ? `${n}마리 적중` : '허공을 갈랐어요', 850);
  log(`검기 · ${n}마리`);
  emit('slash', { hits: n, power: Math.round(power * 100) / 100 });
  S.run.hits += 1 + n; S.run.dmg += 14 + Math.round(power * 16);
  if (chargeFor(h.side)) cancelCharge(h);   // 쥔 마법 대신 검기
  h.chargeAt = now() + 320; h.rearmAt = now() + 260;
}

function onShape(h, shape, t) {
  const prev = h.shape;
  h.shape = shape; h.shapeAt = t;
  const cur = anyCharge();
  if (shape === 'fist') {
    if (h.loaded >= 0) startCharge(h, t);     // 두 손이 각각 차징할 수 있어요 (합체기)
    return;
  }
  if (shape === 'one' || shape === 'two' || shape === 'three' || shape === 'four') {
    if (h.charging) fire(h, '주먹을 폄');
    loadSlot(h, slotFor(h), false);
    return;
  }
  if (shape === 'palm') {
    if (h.charging) fire(h, '주먹을 폄');
    applyWard(h, t);
    return;
  }
  if (shape === 'pinky') {
    if (h.charging) fire(h, '주먹을 폄');
    setLookMode(true, h);
    return;
  }
  // other / none
  if (h.charging && shape === 'other') fire(h, '손 모양 바뀜');
  if (prev === 'pinky') setLookMode(false);
}

function applyWard(h, t) {
  if (!h.face) return;
  if (h.face < 0) {
    if (S.wardOn && S.wardSide && S.wardSide !== h.side) return;
    setWard(true, h.side);
  } else if (S.wardOn && S.wardSide === h.side) {
    setWard(false);
  }
}

function setWard(on, side) {
  if (on === S.wardOn) return;
  S.wardOn = on;
  S.wardSide = on ? (side || '') : '';
  if (on) { S.wardK = 0; S.wardAt = now(); }
  document.querySelectorAll('.handcard').forEach((c) => c.classList.toggle('ward', on && c.dataset.side === S.wardSide));
  $('hm-ward')?.classList.toggle('on', on);
  toast(on ? '🛡️ 결계를 폈어요 · 닿기 직전에 펴면 반사!' : '🛡️ 결계를 거뒀어요', 1300);
  log(on ? '결계 켬' : '결계 끔');
  emit('ward', { on, side: S.wardSide });
  buzz(on ? 18 : 8);
}

/* ───────────────────────── 신선한 손 추론 받기 ───────────────────────── */
function onHands(list, ts, ms) {
  if (S.disposed) return;
  const t = now();
  S.lastDetect = t;
  if (Number.isFinite(ms)) S.detectMs = ms;
  S.handed = list.length;
  const seen = { Right: false, Left: false };
  const best = { Right: null, Left: null };
  const valid = [];
  for (const it of list) {
    if (!it || !it.lm || it.lm.length !== 21) continue;
    const side = it.side === 'Left' || it.side === 'Right' ? it.side : '';
    if (!side) continue;
    valid.push({ ...it, side, score: it.score || 1 });
    if (!best[side] || (it.score || 1) > best[side].score) best[side] = { ...it, side, score: it.score || 1 };
  }
  // 두 손이 같은 이름으로 와 버리면(가끔 있는 오인) 낮은 쪽을 반대로 돌려 둘 다 쓰게 해요
  if (valid.length === 2 && valid[0].side === valid[1].side) {
    const other = valid[0].side === 'Right' ? 'Left' : 'Right';
    const lo = valid[0].score <= valid[1].score ? valid[0] : valid[1];
    lo.side = other;
    best[other] = lo;
    best[valid[0] === lo ? valid[1].side : valid[0].side] = valid[0] === lo ? valid[1] : valid[0];
  }
  S.face.lastLabel = valid.map((v) => `${v.raw || '?'}→${v.side}`).join(' ');
  for (const v of valid) { const h = S.hands[v.side]; if (h) h.rawLabel = v.raw || ''; }
  for (const side of ['Right', 'Left']) {
    const h = S.hands[side];
    const got = best[side];
    if (got) {
      seen[side] = true;
      S.handSeenAt = t;                       // v1.4.2 — 손 추론 간격을 '보이는 동안만 빠르게' 쓰는 신호
      readHand(h, got.lm, t);
      h.present = true; h.seenAt = t; h.score = got.score; h.frames++;
      if (S.cal.scanning && !S.cal.hand) { S.cal.hN++; S.cal.hSum += h.size; }
      const raw = h.edge ? h.raw : shapeOf(h);      // 전환 구간이면 직전 모양 유지
      if (raw !== h.raw) {
        h.raw = raw; h.rawAt = t;
      } else if (raw !== h.shape) {
        // 손 떨림으로 같은 동작이 연속 발동하지 않게, 모양이 잠깐 유지된 뒤에만 바꿔요
        const dwell = raw === 'fist' ? 55 : (raw === 'pinky' ? 90 : 80);
        if (t - h.rawAt > dwell) onShape(h, raw, t);
      }
      // 다섯 손가락이면 손등/손바닥 판정을 계속 확인(돌리는 즉시 반영)
      if (h.shape === 'palm' && h.fingers === 4 && h.thumb && !h.edge) applyWard(h, t);
      // 주먹을 쥔 채 빠르게 휘두르면 즉시 검기 (가만히 쥐면 차징)
      if (h.shape === 'fist' && h.charging && chargeFor(side)) {
        const sp = Math.hypot(h.vx, h.vy);
        h.swift = sp > 1.55 ? (h.swift || 0) + sp * 0.033 : Math.max(0, (h.swift || 0) - 0.3);
        if (h.swift > 0.34) { h.swift = 0; doSlash(h); }
      } else h.swift = 0;
    } else {
      h.present = false;
      h.lostAt = t;
      if (h.charging && chargeFor(side)) {
        // 손이 사라지면 조금 기다렸다가 발동(카메라 밖으로 밀어 쏘는 동작)
        if (t - h.seenAt > 240) fire(h, '손이 사라짐');
      }
      if (h.shape !== 'none' && t - h.seenAt > 260) {
        h.shape = 'none'; h.raw = 'none'; h.warm = false;
        if (h.loaded >= 0) h.loaded = -1;
      }
    }
  }
  // 결계 유지: 다섯 손가락이 아니게 되면 조금 뒤에 내려요
  if (S.wardOn) {
    const w = S.hands[S.wardSide || 'Right'];
    const still = w && w.present && w.shape === 'palm' && w.fingers === 4;
    if (!still) { if (!S.wardOffAt) S.wardOffAt = t; if (t - S.wardOffAt > 900) { setWard(false); S.wardOffAt = 0; } }
    else S.wardOffAt = 0;
  }
  // 시선 모드: 새끼손가락이 사라지면 원래대로
  if (S.lookMode) {
    const any = (S.hands.Right.present && S.hands.Right.shape === 'pinky') || (S.hands.Left.present && S.hands.Left.shape === 'pinky');
    if (!any) setLookMode(false);
  }
  // 두 손 합체·합장 기도
  if (S.charge && S.charge2) checkFusion(t);
  watchPrayer(t);
  paintHands();
}

/* ───────────────────────── 자유 시선(새끼손가락) ───────────────────────── */
function setLookMode(on, h) {
  if (on === S.lookMode) return;
  S.lookMode = on;
  if (on && h) {
    const w = S.lab?.walker; if (!w) return;
    S.lookRef.x = h.sx; S.lookRef.y = h.sy;
    S.lookRef.yaw = w.yaw; S.lookRef.pitch = clamp(w.pitch, -1.5, 1.5);
    S.lookRef.at = now();
    combo('🤙 시선 자유', '손을 움직여 90°까지 둘러보기', 1500);
    document.body.classList.add('lookmode');
    log('시선 자유');
  } else {
    if (S.lab) S.lab.walker.pitch = clamp(S.lab.walker.pitch, -1.35, 1.35);
    document.body.classList.remove('lookmode');
    log('시선 자유 끝');
  }
}

/** 손 위치를 각도로 바로 매핑(절대): 오른쪽으로 손을 옮기면 오른쪽, 위로 올리면 위 */
function applyLookMode() {
  const lab = S.lab; if (!lab || !S.lookMode) return;
  const h = S.hands.Right.shape === 'pinky' && S.hands.Right.present ? S.hands.Right
    : (S.hands.Left.shape === 'pinky' && S.hands.Left.present ? S.hands.Left : null);
  if (!h) return;
  const w = lab.walker;
  const dx = clamp((h.sx - S.lookRef.x) * 3.6, -1, 1);     // 손끝 이동의 3.6배 = 화면 폭 1/3에서 90°
  const dy = clamp((h.sy - S.lookRef.y) * 3.6, -1, 1);
  const yaw = S.lookRef.yaw - dx * (Math.PI / 2) * 0.98;
  // 손을 위로 올리면(dy<0) 하늘(pitch 작아짐), 아래로 내리면 땅 — 게임의 pitch는 +가 아래예요
  const pitch = clamp(S.lookRef.pitch + dy * (Math.PI / 2) * 0.95, -1.555, 1.555);  // ±89°
  w.yaw = yaw;
  w.pitch = pitch;
  S.wantPitch = pitch;
  S.manualAt = now();
}

/* ───────────────────────── 이동·시전 잠금 안전장치 ─────────────────────────
   스킬을 연달아 쓰다 상태가 남아 이동이 막히는 일을 막아요.
   · 캐스팅은 최대 2.2초, 차징은 3초에서 스스로 풀려요
   · 조이스틱을 밀고 있는데 1.6초 동안 한 걸음도 못 가면 잠금을 풀고 살짝 밀어 줘요
   · 위치에 NaN/Infinity가 들어오면 마지막 안전한 자리로 되돌려요 */
function castWatchdog(t) {
  if (!S.castHold) { S.castLockAt = 0; return; }
  if (!S.castLockAt) S.castLockAt = t;
  const ch = anyCharge();
  if (!ch) { S.castHold = false; S.releaseFrames = 3; S.castLockAt = 0; return; }
  const age = t - (S.charge?.at || S.charge2?.at || t);
  // 손이 이미 사라졌는데 차징이 남아 있으면 0.4초 뒤 스스로 풀어요 (이동 잠금 방지)
  const gone = !S.hands[S.charge?.side || S.charge2?.side || 'Right']?.present;
  if ((gone && age > 420) || age > 1600 || t - S.castLockAt > 1500) {
    for (const side of ['Right', 'Left']) {
      const c = chargeFor(side);
      if (c) { try { fire(S.hands[side], '자동 발동'); } catch (e) { } }
    }
    if (S.charge || S.charge2) { S.charge = null; S.charge2 = null; }
    S.castHold = false; S.releaseFrames = 3; S.capOn = false; S.castLockAt = 0;
    log('시전 잠금 자동 해제');
  }
}

function moveGuard(dt, t) {
  if (t - (S.mgAt || 0) < 8) return;
  S.mgAt = t;
  const lab = S.lab, w = lab?.walker; if (!w || !w.feet) return;
  const bad = (v) => !Number.isFinite(v);
  if (bad(w.feet.x) || bad(w.feet.y) || bad(w.feet.z)) {
    const sp = S.safePos || { x: 0, z: 36 };
    w.feet.x = sp.x; w.feet.z = sp.z;
    w.feet.y = lab.world?.ground ? lab.world.ground(sp.x, sp.z) : 0;
    if (w.vel) { w.vel.x = 0; w.vel.y = 0; w.vel.z = 0; }
    S.castHold = false; S.releaseFrames = 3; S.charge = null; S.charge2 = null;
    toast('🧭 위치가 어긋나 마지막 자리로 돌아왔어요', 1600);
    return;
  }
  const g = lab.world?.ground ? lab.world.ground(w.feet.x, w.feet.z) : w.feet.y;
  if (Number.isFinite(g) && Math.abs(w.feet.y - g) < 2.5) S.safePos = { x: w.feet.x, z: w.feet.z };
  const want = Math.hypot(S.joy.x, S.joy.y) > 0.2;
  const sp2 = Math.abs(w.speed || 0) + Math.hypot(w.vel?.x || 0, w.vel?.z || 0);
  if (want && sp2 < 0.08 && !S.sit) S.stuckAt += dt; else S.stuckAt = 0;
  if (S.stuckAt > 1.6) {
    S.stuckAt = 0;
    S.castHold = false; S.releaseFrames = 4; S.charge = null; S.charge2 = null; S.capOn = false;
    if (S.sit) setSit(false);
    if (S.prayer.on) stopPrayer(false);
    const yaw = w.yaw || 0;
    const mx = Math.cos(yaw) * S.joy.x + Math.sin(yaw) * S.joy.y;
    const mz = -Math.sin(yaw) * S.joy.x + Math.cos(yaw) * S.joy.y;
    w.feet.x += mx * 0.35; w.feet.z += mz * 0.35;
    w.feet.y = lab.world?.ground ? lab.world.ground(w.feet.x, w.feet.z) : w.feet.y;
    log('이동 잠금 해제');
  }
}

function doDash() {
  const t = now();
  if (t < (S.dashCool || 0)) { toast('⚡ 대시 준비 중', 700); return false; }
  if (S.sit) setSit(false);
  S.dashAt = t; S.dashFor = 0.24; S.dashCool = t + 2600;
  buzz([14, 18]);
  return true;
}

/* ───────────────────────── 입력 한 겹 ───────────────────────── */
function applyInput(s, dt) {
  if (!S.lab || !s) return s;
  const lab = S.lab, w = lab.walker;
  dt = clamp(dt || 0.016, 0.001, 0.1);
  const t = now();
  S.playing = true;

  // ── 시선: 터치 드래그 ──
  if (S.look.dx || S.look.dy) {
    s.look.x += S.look.dx * 0.0034;
    s.look.y += S.look.dy * 0.0028;
    S.look.dx = 0; S.look.dy = 0;
    S.manualAt = t;
  }

  // ── 이동: 조이스틱 ──
  // ⚔️ 1.2.1 부드러운 이동: 손가락 입력은 프레임마다 튀어요(터치 이벤트가 60Hz보다 거칠고, 방향이 계단처럼 꺾임).
  //   ⇒ 입력을 0.07초 시정수로 이어 붙이고, 아주 작은 손떨림은 0으로 눌러요. 급정지는 유지(빠른 손 뗌은 곧바로 0).
  const jx = S.joy.x || 0, jy = S.joy.y || 0, jl = Math.hypot(jx, jy);
  const jtx = jl < 0.12 ? 0 : jx, jty = jl < 0.12 ? 0 : jy;
  const js = (S.joyS = S.joyS || { x: 0, y: 0 });
  if (jtx === 0 && jty === 0) { js.x = 0; js.y = 0; }
  else {
    const k = 1 - Math.exp(-dt / 0.055);           // 약 55ms — 뚝 끊기지 않고 미끄러지듯
    js.x += (jtx - js.x) * k; js.y += (jty - js.y) * k;
    if (Math.abs(js.x) < 0.004) js.x = 0;
    if (Math.abs(js.y) < 0.004) js.y = 0;
  }
  if (js.x || js.y) {
    s.move.x = clamp(s.move.x + js.x, -1, 1);
    s.move.y = clamp(s.move.y + js.y, -1, 1);
    const l = Math.hypot(s.move.x, s.move.y);
    if (l > 1) { s.move.x /= l; s.move.y /= l; }
  }
  // 달리기(버튼) · 조이스틱을 끝까지 밀어도 달려요
  const runBtn = S.keys.run || (jl > 0.9);
  if (runBtn) s.sprint = true;
  // 날 때는 조금 더 멀리, 더 빠르게
  if (S.fly) {
    const k = s.sprint ? 2.1 : 1.45;
    s.move.x *= k; s.move.y *= k;
  }
  // 앉아 있으면 움직이지 않아요(조이스틱을 밀면 일어나요)
  if (S.sit) {
    if (Math.hypot(S.joy.x, S.joy.y) > 0.25 || Math.hypot(s.move.x, s.move.y) > 0.2) setSit(false);
    else { s.move.x = 0; s.move.y = 0; }
  }

  // ── 점프 ──
  if (S.jumpEdge) { s.jump = true; S.jumpEdge = false; }
  if (S.keys.jump || S.jumpHeld) s.jumpHeld = true;

  // ── 대시(터치 버튼 · 키보드와 같은 길) ──
  if (S.dashFor > 0) {
    s.dash = true; s.sprint = true;
    if (Math.hypot(s.move.x, s.move.y) < 0.05) s.move.y = 1;
    S.dashFor = Math.max(0, S.dashFor - dt);
  }

  // ── 시전 ── (잠금이 남지 않게 위에서 한 번 검사해요)
  castWatchdog(t);
  if (S.castHold) { s.cast = true; S.capOn = true; }
  else if (S.releaseFrames > 0) { s.cast = false; S.releaseFrames--; if (!S.releaseFrames) S.capOn = false; }

  // ── 하늘 날기 / 앉기 자세 ──
  if (S.fly) {
    const climb = (S.keys.jump ? 1 : 0) - (S.keys.sit ? 1 : 0);
    S.flyV += climb * 12 * dt;
    if (!climb) S.flyV *= Math.max(0, 1 - dt * 3.2);
    S.flyY += S.flyV * dt;
    const g = lab.world.ground ? lab.world.ground(w.feet.x, w.feet.z) : 0;
    const top = g + 220;
    if (S.flyY < g + 1.15) { S.flyY = g + 1.15; S.flyV = Math.max(0, S.flyV); }
    if (S.flyY > top) { S.flyY = top; S.flyV = Math.min(0, S.flyV); }
    w.feet.y = S.flyY;
    w.vel.y = 0;
    w.grounded = false;
    w.hang = true;
  }

  // ── 시선 모드(새끼손가락) ──
  if (S.lookMode) applyLookMode();

  // ── 얼굴·머리 시선: 고개를 돌린 만큼(델타)만 넣어 손으로 돌린 시선을 덮지 않아요 ──
  if (S.face.on) {
    const f = S.face;
    const fx = f.yaw - f.ay, fy = f.pitch - f.ap;
    if (Math.abs(fx) > 0.0006) { s.look.x += fx; f.ay = f.yaw; }
    if (Math.abs(fy) > 0.0006) { s.look.y += fy; f.ap = f.pitch; }
  } else if (S.face.ay || S.face.ap) {
    const f = S.face;
    if (f.ay) { s.look.x -= f.ay; f.ay = 0; }
    if (f.ap) { s.look.y -= f.ap; f.ap = 0; }
  }

  // ── 락온 조준 도움 ──
  try { softAim(dt); } catch (e) { }

  // ── 3인칭·앉은 시점 카메라 ──
  try { updateCamera(dt); } catch (e) { if (!S.camErr) { S.camErr = 1; errLog(e); console.warn('camera:', e); } }
  // ── 위치·시전 잠금 안전장치 (NaN·잠금이 남아도 다음 프레임에 풀려요) ──
  try { moveGuard(dt, t); } catch (e) { }
  // ⚔️ v1.2.0 — 무거운 스킬을 시전하는 동안에도 이동이 느려지지 않게 원본의 시전 감속을 상쇄해요.
  if (S.castHold || anyCharge()) {
    s.sprint = true;
    try {
      const sp2 = Math.hypot(w.vel.x || 0, w.vel.z || 0);
      const want = 4.6 * (S.v120?.moveMul || 1);
      if (sp2 > 0.05 && sp2 < want) { const k = want / sp2; w.vel.x *= k; w.vel.z *= k; }
    } catch (e) { }
  }
  return s;
}

/** 지팡이/손끝에서 나가는 조준 방향 (게임 카메라 기준) */
function aimDir(out) {
  const cam = S.lab.camera;
  cam.getWorldDirection(out);
  return out;
}

/* ───────────────────────── 카메라(3인칭 · 앉기) ───────────────────────── */
const CAM = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, eye: [0, 0, 0], tgt: [0, 0, 0] };
function thirdPerson(dt) {
  const lab = S.lab, w = lab.walker;
  const f = w.feet;
  const yaw = w.yaw, pitch = clamp(w.pitch, -1.05, 1.05);
  const cp = Math.cos(pitch);
  // 게임의 pitch 는 +가 '아래'예요 → 카메라가 보는 곳은 -sin(pitch)
  const dx = Math.sin(yaw) * cp, dy = -Math.sin(pitch), dz = Math.cos(yaw) * cp;
  const back = S.fly ? 5.2 : S.sit ? 3.1 : (S.castHold ? 3.0 : 3.9);
  const gy = f.y;
  const ex = f.x - dx * back + Math.cos(yaw) * 0.55;
  const ey = gy + (S.sit ? 1.35 : 2.05) - (S.castHold ? 0.1 : 0) + (S.fly ? 0.35 : 0);
  const ez = f.z - dz * back - Math.sin(yaw) * 0.55;
  const tx = ex + dx * 9, ty = ey + dy * 9 + 0.35, tz = ez + dz * 9;
  const k = Math.min(1, dt * 12);
  CAM.px = lerp(CAM.px || ex, ex, k); CAM.py = lerp(CAM.py || ey, ey, k); CAM.pz = lerp(CAM.pz || ez, ez, k);
  CAM.tx = lerp(CAM.tx || tx, tx, k); CAM.ty = lerp(CAM.ty || ty, ty, k); CAM.tz = lerp(CAM.tz || tz, tz, k);
  CAM.eye[0] = CAM.px; CAM.eye[1] = CAM.py; CAM.eye[2] = CAM.pz;
  CAM.tgt[0] = CAM.tx; CAM.tgt[1] = CAM.ty; CAM.tgt[2] = CAM.tz;
  lab.view(CAM.eye, CAM.tgt);
  S.ilSet = true;
}

function updateCamera(dt) {
  const lab = S.lab, w = lab.walker;
  if (S.charThird && S.chars?.state?.ready) { thirdPerson(dt); return; }
  if (S.sit) {
    const f = w.feet;
    const cp = Math.cos(clamp(w.pitch, -1.5, 1.5));
    const dx = Math.sin(w.yaw) * cp, dy = Math.sin(w.pitch), dz = Math.cos(w.yaw) * cp;
    const eye = [f.x, f.y + 1.02, f.z];
    const tgt = [f.x + dx * 9, f.y + 1.02 + dy * 9, f.z + dz * 9];
    lab.view(eye, tgt);
    S.ilSet = true;
    return;
  }
  if (S.ilSet) { lab.view(null); S.ilSet = false; }
}

/* ───────────────────────── 마법진 · 광선 (풀링) ───────────────────────── */
const FX = { rings: [], beams: [], slashes: [], ward: null, wardRing: null, tex: null, texSoft: null, texSlash: null };

function circleTexture(soft) {
  const SZ = 256, c = document.createElement('canvas');
  c.width = c.height = SZ;
  const g = c.getContext('2d'), R = SZ / 2;
  g.clearRect(0, 0, SZ, SZ);
  const ring = (r, w, col, a) => { g.beginPath(); g.arc(R, R, r, 0, TAU); g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w; g.stroke(); g.globalAlpha = 1; };
  if (soft) {
    const grd = g.createRadialGradient(R, R, 0, R, R, R);
    grd.addColorStop(0, 'rgba(255,250,232,0.95)');
    grd.addColorStop(0.28, 'rgba(255,228,170,0.42)');
    grd.addColorStop(0.62, 'rgba(255,200,120,0.10)');
    grd.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(R, R, R, 0, TAU); g.fill();
    return new S.THREE.CanvasTexture(c);
  }
  ring(R * 0.94, 5, '#fff6dc', 0.9);
  ring(R * 0.86, 2, '#ffe8b4', 0.55);
  ring(R * 0.58, 3, '#fff6dc', 0.75);
  ring(R * 0.3, 2, '#ffe8b4', 0.55);
  g.strokeStyle = 'rgba(255,246,220,0.85)';
  g.lineWidth = 2.5;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    g.beginPath();
    g.moveTo(R + Math.cos(a) * R * 0.58, R + Math.sin(a) * R * 0.58);
    g.lineTo(R + Math.cos(a + TAU / 4) * R * 0.58, R + Math.sin(a + TAU / 4) * R * 0.58);
    g.stroke();
  }
  g.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    g.beginPath();
    g.moveTo(R + Math.cos(a) * R * 0.62, R + Math.sin(a) * R * 0.62);
    g.lineTo(R + Math.cos(a) * R * (i % 3 ? 0.68 : 0.74), R + Math.sin(a) * R * (i % 3 ? 0.68 : 0.74));
    g.stroke();
  }
  const t = new S.THREE.CanvasTexture(c);
  t.colorSpace = S.THREE.SRGBColorSpace;
  return t;
}

/** 검기(초승달) 그림 — 투명 바탕에 밝은 호 한 줄 */
function slashTexture() {
  const SZ = 256, c = document.createElement('canvas');
  c.width = c.height = SZ;
  const g = c.getContext('2d'), R = SZ / 2;
  g.clearRect(0, 0, SZ, SZ);
  g.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(R, R, R * (0.62 + i * 0.075), -0.95 + i * 0.06, 0.95 - i * 0.06);
    g.strokeStyle = `rgba(255,${240 - i * 12},${205 - i * 20},${0.92 - i * 0.2})`;
    g.lineWidth = 12 - i * 2.2;
    g.stroke();
  }
  const gr = g.createRadialGradient(R, R, R * 0.45, R, R, R);
  gr.addColorStop(0, 'rgba(255,240,200,0)');
  gr.addColorStop(0.75, 'rgba(255,235,190,0.16)');
  gr.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
  const t = new S.THREE.CanvasTexture(c);
  t.colorSpace = S.THREE.SRGBColorSpace;
  return t;
}

/** 결계 막의 육각 격자 그림 (128px 한 장을 타일로 반복) */
function hexTexture() {
  const SZ = 128, c = document.createElement('canvas');
  c.width = c.height = SZ;
  const g = c.getContext('2d');
  g.clearRect(0, 0, SZ, SZ);
  g.strokeStyle = 'rgba(200,240,255,0.75)';
  g.lineWidth = 1.6;
  const R = SZ / 4, h = Math.sin(Math.PI / 3) * R;
  const hex = (cx, cy) => {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * h / 0.866;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.stroke();
  };
  for (let row = -1; row < 4; row++) for (let col = -1; col < 4; col++) hex(col * R * 1.5, row * h * 2 + (col % 2 ? h : 0));
  const t = new S.THREE.CanvasTexture(c);
  t.colorSpace = S.THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = S.THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

function makeFx() {
  const THREE = S.THREE;
  FX.tex = circleTexture(false);
  FX.texSoft = circleTexture(true);
  const ringMat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide });
  // v1.4.0 — 링은 '원판'으로 그려요. 평면의 네 귀퉁이(투명 픽셀)를 블렌딩하지 않아 같은 그림에 필레이트가 21% 가벼워요.
  const RING_GEO = new THREE.CircleGeometry(0.5, 36);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(RING_GEO, ringMat(FX.tex));
    m.visible = false; m.renderOrder = 8; m.frustumCulled = false;
    S.lab.scene.add(m);
    FX.rings.push({ mesh: m, t: 0, life: 0, size: 1, spin: 0 });
  }
  for (let i = 0; i < 3; i++) {
    const g = new THREE.CylinderGeometry(0.09, 0.015, 1, 6, 1, true);
    g.translate(0, 0.5, 0);
    // v1.4.0 — 광선은 앞면만 그려요(밖에서 보는 둥근 관이라 겉모습은 같고, 블렌딩 픽셀이 절반).
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide }));
    m.visible = false; m.renderOrder = 9; m.frustumCulled = false;
    S.lab.scene.add(m);
    FX.beams.push({ mesh: m, t: 0, life: 0 });
  }
  // 결계: 카메라 앞에 떠 있는 마법진 판(게임의 방어막 셰이더와 함께)
  const wr = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({
    map: FX.tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  wr.visible = false; wr.renderOrder = 7; wr.frustumCulled = false;
  S.lab.scene.add(wr);
  FX.wardRing = wr;
  // 검기: 초승달 판 세 장을 돌려 써요
  FX.texSlash = slashTexture();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: FX.texSlash, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    m.visible = false; m.renderOrder = 9; m.frustumCulled = false;
    S.lab.scene.add(m);
    FX.slashes.push({ mesh: m, t: 0, life: 0, size: 3, spin: 0 });
  }

  /* 조준 포물선 + 착탄 링 — 충전할 때만 점 22개만 갱신해요 */
  {
    const N = 22, arr = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    line.frustumCulled = false; line.visible = false; line.renderOrder = 10;
    S.lab.scene.add(line);
    FX.arc = line; FX.arcN = N; FX.arcArr = arr;
    const hit = new THREE.Mesh(RING_GEO, ringMat(FX.tex));
    hit.visible = false; hit.renderOrder = 9; hit.frustumCulled = false;
    S.lab.scene.add(hit);
    FX.hitRing = hit;
  }

  /* 배리어: 얇고 반투명한 마법진 막 + 육각 격자 막 + 은은한 기운 */
  {
    const hexTex = hexTexture();
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: hexTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    sh.visible = false; sh.renderOrder = 7; sh.frustumCulled = false;
    S.lab.scene.add(sh); FX.shield = sh;
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: FX.texSoft, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    gl.visible = false; gl.renderOrder = 6; gl.frustumCulled = false;
    S.lab.scene.add(gl); FX.shieldGlow = gl;
  }

  /* 두 손 기도(합장): 가운데 빛나는 기운 구슬 + 회전 고리 */
  {
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: 0xdff0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    orb.visible = false; orb.frustumCulled = false; S.lab.scene.add(orb);
    const rng = new THREE.Mesh(RING_GEO, ringMat(FX.tex));
    rng.visible = false; rng.frustumCulled = false; rng.renderOrder = 9; S.lab.scene.add(rng);
    S.prayer.orb = orb; S.prayer.ring = rng;
  }
}

function takeRing() {
  let best = FX.rings[0];
  for (const r of FX.rings) if (r.life <= 0) return r;
  for (const r of FX.rings) if (r.t > best.t) best = r;
  return best;
}
function takeBeam() {
  for (const b of FX.beams) if (b.life <= 0) return b;
  return FX.beams[0];
}

/** 발사: 마법진 링 + 직선 광선 (원본 파티클은 게임이 그대로 그려요) */
function fxFire(power, range, key) {
  if (!FX.rings.length) return;
  const THREE = S.THREE, lab = S.lab;
  const cam = lab.camera;
  const dir = aimDir(S.dir).clone();
  // 🎯 톡으로 겨눈 적이 있으면 광선도 그 적을 향해요 — 자동 조준이 눈에 보이게
  const lk = S.lock;
  if (lk) {
    const dx = lk.x - cam.position.x, dy = lk.y - cam.position.y, dz = lk.z - cam.position.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dir.set(dx / l, dy / l, dz / l);
  }
  const origin = S.v3.copy(cam.position).addScaledVector(dir, 1.1);
  const hit = S.aimRaw ? S.aimRaw(cam.position, dir, 70) : null;
  const dist = lk ? Math.min(range * 1.35, Math.hypot(lk.x - cam.position.x, lk.y - cam.position.y, lk.z - cam.position.z))
    : Math.min(range, hit ? hit.dist : range);
  const end = S.v3b.copy(cam.position).addScaledVector(dir, dist);
  // 연속 명중 콤보: 광선·마법진이 굵고 커지고 오래 남아요 (스킬 효과 자체는 그대로)
  const cb = clamp((S.combo || 0) / 5, 0, 1);
  S.comboFx = cb;
  // 링: 손끝(카메라 앞)에서 터져요
  const r = takeRing();
  r.mesh.position.copy(origin);
  r.mesh.quaternion.copy(cam.quaternion);
  r.mesh.rotateZ(Math.random() * TAU);
  r.mesh.scale.setScalar((0.55 + power * 0.7) * (1 + cb * 0.55));
  r.mesh.visible = true;
  r.mesh.material.opacity = 0.95;
  r.t = 0; r.life = 0.55 + cb * 0.2; r.size = (0.85 + power * 1.9) * (1 + cb * 0.9); r.spin = (Math.random() < 0.5 ? -1 : 1) * (1.2 + power);
  if (cb > 0.35) {   // 두 번째 고리(콤보 2부터) — 같은 풀을 하나 더
    const r2 = takeRing();
    if (r2 !== r) {
      r2.mesh.position.copy(origin); r2.mesh.quaternion.copy(cam.quaternion); r2.mesh.rotateZ(-Math.random() * TAU);
      r2.mesh.visible = true; r2.mesh.material.opacity = 0.8;
      r2.mesh.scale.setScalar((0.4 + power * 0.5) * (1 + cb));
      r2.t = 0; r2.life = 0.35 + cb * 0.2; r2.size = (0.6 + power * 1.4) * (1 + cb); r2.spin = -(1 + power);
    }
  }
  // 광선
  const b = takeBeam();
  const len = Math.max(0.5, dist - 1.1);
  const p0 = origin, p1 = S.v3b.copy(origin).addScaledVector(dir, len);
  b.mesh.position.copy(p0);
  b.mesh.quaternion.setFromUnitVectors(S.v3.set(0, 1, 0), dir);
  const wdt = (0.7 + power * 1.5) * (1 + cb * 0.75);
  b.mesh.scale.set(wdt, len, wdt);
  b.mesh.visible = true;
  b.mesh.material.opacity = 0.85;
  b.t = 0; b.life = 0.22 + cb * 0.12;
  // 광선 색은 스킬에 맞춰 살짝 (콤보가 쌓이면 더 밝고 하얗게)
  const col = key === 'frost' ? 0xbfeaff : key === 'fire' ? 0xffd2a0 : key === 'growth' ? 0xd8ffb0
    : key === 'singularity' ? 0xd6b0ff : key === 'wind' ? 0xe6fff4 : 0xfff2d0;
  b.mesh.material.color.setHex(col).lerp(new THREE.Color(0xffffff), cb * 0.5);
}

/** 허공 가르기: 손이 휘두른 방향으로 초승달 검기가 날아가요 (1:1, 즉시) */
function fxSlash(origin, dir, angle, power) {
  if (!FX.slashes.length) return;
  const cam = S.lab.camera;
  let f = FX.slashes[0];
  for (const s of FX.slashes) if (s.life <= 0) { f = s; break; }
  const m = f.mesh;
  m.position.copy(origin).addScaledVector(dir, 2.2);
  m.quaternion.copy(cam.quaternion);
  m.rotateZ(angle);
  m.visible = true;
  m.material.opacity = 0.95;
  m.scale.setScalar(2.2 + power * 1.6);
  f.t = 0; f.life = 0.24; f.size = 2.2 + power * 1.6; f.spin = (angle >= 0 ? 1 : -1) * 0.6;
  f.dir = dir.clone();
  f.speed = 26 + power * 12;
}

/** 두 손 합체기: 색이 섞인 굵은 광선 + 손 앞 이중 마법진 + 착탄 충격 링 */
function fxFusion(power, range, ka, kb) {
  if (!FX.rings.length || !S.lab) return;
  const THREE = S.THREE, cam = S.lab.camera;
  const p = aimEndPoint(range);
  const ca = ARC_COL[ka] ?? 0xffe6b0, cb = ARC_COL[kb] ?? 0x9fe4ff;
  aimDir(S.dir);
  const ox = cam.position.x + S.dir.x * 1.2, oy = cam.position.y + S.dir.y * 1.2, oz = cam.position.z + S.dir.z * 1.2;
  for (let i = 0; i < 2; i++) {
    const r = takeRing();
    r.mesh.position.set(ox, oy, oz);
    r.mesh.quaternion.copy(cam.quaternion);
    r.mesh.rotateZ(Math.random() * TAU);
    r.mesh.scale.setScalar(1.1 + power * 1.3);
    r.mesh.visible = true;
    r.mesh.material.opacity = 0.95;
    r.mesh.material.color.setHex(i ? cb : ca);
    r.t = 0; r.life = 0.7 + power * 0.3; r.size = 1.6 + power * 2.2; r.spin = (i ? -1 : 1) * (2 + power);
  }
  const from = new THREE.Vector3(ox, oy, oz);
  const dir = new THREE.Vector3(p.x - ox, p.y - oy, p.z - oz);
  const len = dir.length();
  if (len > 0.6) {
    dir.divideScalar(len);
    const b = takeBeam();
    b.mesh.position.copy(from);
    b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const wdt = 1.9 + power * 2.4;
    b.mesh.scale.set(wdt, len, wdt);
    b.mesh.visible = true;
    b.mesh.material.opacity = 0.95;
    b.mesh.material.color.setHex(ca).lerp(new THREE.Color(cb), 0.5);
    b.t = 0; b.life = 0.42;
  }
  for (let i = 0; i < 2; i++) {
    const r = takeRing();
    r.mesh.position.set(p.x, p.y - 0.3 + i * 0.08, p.z);
    r.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    r.mesh.visible = true;
    r.mesh.material.opacity = 0.9;
    r.mesh.material.color.setHex(i ? cb : ca);
    r.mesh.scale.setScalar(1.2 + i * 0.6);
    r.t = 0; r.life = 0.55 + i * 0.25; r.size = 3.2 + power * 3.4; r.spin = 0.8 + i;
  }
}

/** 조준 끝점: 락온 중이면 그 적, 아니면 카메라 방향의 사거리 지점 */
function aimEndPoint(range) {
  const out = { x: 0, y: 1.2, z: 0 };
  const lab = S.lab; if (!lab) return out;
  const a = S.auto;
  if (a.on && a.has) { out.x = a.x; out.y = a.y - 0.4; out.z = a.z; return out; }
  const cam = lab.camera;
  aimDir(S.dir);
  const D = clamp(range || S.range || 11, 5, 34);
  const hit = S.aimRaw ? S.aimRaw(cam.position, S.dir, 70) : null;
  const d = hit && hit.dist ? Math.min(D, hit.dist) : D;
  out.x = cam.position.x + S.dir.x * d;
  out.y = cam.position.y + S.dir.y * d;
  out.z = cam.position.z + S.dir.z * d;
  return out;
}

/** 충전 중 조준 포물선과 착탄 링 (점 22개만 갱신) */
function updateArc(on) {
  const arc = FX.arc, hit = FX.hitRing;
  if (!arc || !hit) return;
  if (!on || S.disposed) { arc.visible = false; hit.visible = false; return; }
  const lab = S.lab, cam = lab.camera;
  aimDir(S.dir);
  const p = aimEndPoint(S.range);
  const right = (S.v3c = S.v3c || new S.THREE.Vector3()).set(1, 0, 0).applyQuaternion(cam.quaternion);
  const ox = cam.position.x + S.dir.x * 0.7 + right.x * 0.3;
  const oy = cam.position.y + S.dir.y * 0.7 + right.y * 0.3 - 0.28;
  const oz = cam.position.z + S.dir.z * 0.7 + right.z * 0.3;
  const dist = Math.hypot(p.x - ox, p.z - oz) || 1;
  const arcH = Math.min(3.4, 0.9 + dist * 0.11);
  const arr = FX.arcArr, N = FX.arcN;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    arr[i * 3] = ox + (p.x - ox) * k;
    arr[i * 3 + 1] = oy + (p.y - oy) * k + arcH * Math.sin(Math.PI * k);
    arr[i * 3 + 2] = oz + (p.z - oz) * k;
  }
  arc.geometry.attributes.position.needsUpdate = true;
  arc.visible = true;
  const c = anyCharge();
  const sp = c ? SPELLS[S.slots[c.slot] ?? 0] : SPELLS[S.slots[S.slot] ?? 0];
  const col = ARC_COL[sp?.key] ?? 0xffe6b0;
  arc.material.color.setHex(col);
  arc.material.opacity = 0.55 + 0.3 * Math.sin(now() / 140);
  hit.visible = true;
  hit.position.set(p.x, p.y + 0.02, p.z);
  hit.quaternion.copy(cam.quaternion);
  hit.scale.setScalar(clamp(1.5 + S.range * 0.09, 1.6, 3.4));
  hit.material.color.setHex(col);
  hit.material.opacity = 0.5 + 0.35 * Math.abs(Math.sin(now() / 230));
}

function updateFx(dt) {
  for (const r of FX.rings) {
    if (r.life <= 0) continue;
    r.t += dt;
    const k = clamp(r.t / r.life, 0, 1);
    r.mesh.scale.setScalar((0.55 + r.size) * (0.6 + k * 1.5));
    r.mesh.material.opacity = (1 - k) * 0.95;
    r.mesh.rotateZ(dt * r.spin);
    if (k >= 1) { r.life = 0; r.mesh.visible = false; }
  }
  for (const b of FX.beams) {
    if (b.life <= 0) continue;
    b.t += dt;
    const k = clamp(b.t / b.life, 0, 1);
    b.mesh.material.opacity = (1 - k) * 0.85;
    if (k >= 1) { b.life = 0; b.mesh.visible = false; }
  }
  for (const s of FX.slashes) {
    if (s.life <= 0) continue;
    s.t += dt;
    const k = clamp(s.t / s.life, 0, 1);
    if (s.dir) s.mesh.position.addScaledVector(s.dir, s.speed * dt);
    s.mesh.scale.setScalar(s.size * (1 + k * 1.5));
    s.mesh.rotateZ(dt * s.spin);
    s.mesh.material.opacity = (1 - k) * 0.95;
    if (k >= 1) { s.life = 0; s.mesh.visible = false; }
  }
  if (FX.wardRing) {
    const want = S.wardOn ? 1 : 0;
    S.wardK = lerp(S.wardK, want, Math.min(1, dt * (want ? 12 : 14)));
    const cam = S.lab?.camera;
    const k = S.wardK;
    if (k > 0.02 && cam) {
      const fwd = S.v3.set(0, 0, -1).applyQuaternion(cam.quaternion);
      const dist = S.charThird ? 2.5 : 1.7;
      const px = cam.position.x + fwd.x * dist, py = cam.position.y + fwd.y * dist - 0.1, pz = cam.position.z + fwd.z * dist;
      const grow = 0.72 + 0.28 * k;
      FX.wardRing.visible = true;
      FX.wardRing.position.set(px, py, pz);
      FX.wardRing.quaternion.copy(cam.quaternion);
      FX.wardRing.rotateZ(now() / 1000 * 0.0006);
      FX.wardRing.scale.setScalar(2.05 * grow * (1 + 0.02 * Math.sin(now() / 420)));
      FX.wardRing.material.opacity = k * (0.55 + 0.4 * S.wardRipple);
      const sh = FX.shield;
      if (sh) {
        sh.visible = true;
        sh.position.set(px, py, pz);
        sh.quaternion.copy(cam.quaternion);
        sh.scale.setScalar(2.6 * grow);
        sh.material.opacity = k * 0.46 * (0.82 + 0.18 * Math.sin(now() / 300));
        sh.material.map.offset.y = (now() / 12000) % 1;
      }
      const gl = FX.shieldGlow;
      if (gl) {
        gl.visible = true; gl.position.set(px, py, pz); gl.quaternion.copy(cam.quaternion);
        gl.scale.setScalar(4.3 * grow); gl.material.opacity = k * 0.26;
      }
    } else {
      FX.wardRing.visible = false;
      if (FX.shield) FX.shield.visible = false;
      if (FX.shieldGlow) FX.shieldGlow.visible = false;
    }
    S.wardRipple = Math.max(0, S.wardRipple - dt * 1.8);
  }
  // 기도 중 기운 구슬
  const pr = S.prayer;
  if (pr.orb) {
    if (pr.on && pr.k > 0.03) {
      const mp = prayerPoint();
      const pulse = 0.6 + 0.4 * Math.sin(now() / 160);
      pr.orb.visible = true;
      pr.orb.position.set(mp.x, mp.y, mp.z);
      pr.orb.scale.setScalar(0.5 + pr.k * 1.5 + 0.08 * pulse);
      pr.orb.material.opacity = Math.min(0.9, pr.k * 0.9);
      if (pr.ring) {
        pr.ring.visible = true;
        pr.ring.position.set(mp.x, mp.y, mp.z);
        pr.ring.quaternion.copy(S.lab.camera.quaternion);
        pr.ring.rotateZ(now() / 700 * 0.001);
        pr.ring.scale.setScalar(0.8 + pr.k * 1.5);
        pr.ring.material.opacity = pr.k * 0.9;
        pr.ring.material.color.setRGB(0.75 + 0.2 * pulse, 0.88, 1);
      }
    } else {
      pr.orb.visible = false;
      if (pr.ring) pr.ring.visible = false;
    }
  }
}

/* ───────────────────────── 카메라 시작 ───────────────────────── */
async function startCam() {
  if (S.cam || S.loadingCam) return;
  if (!navigator.mediaDevices?.getUserMedia) { toast('이 화면에서는 카메라를 쓸 수 없어요 · 터치로 놀아 주세요'); return; }
  S.loadingCam = true;
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({
      // 손·얼굴 추론에 충분한 낮은 해상도만 받아요 (발열·메모리·추론 시간 절감)
      video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24, max: 30 } },
      audio: false,
    });
    S.cam = true;
    const v = S.video = $('hm-video');
    if (v) { v.srcObject = S.stream; try { await v.play(); } catch (e) { } }
    $('hm-cam')?.classList.add('on');
    $('hm')?.classList.add('cam');
    document.querySelector('#hm-menu [data-mode="cam"]')?.classList.add('on');
    layoutHud();
    setTimeout(layoutHud, 320);
    toast('손을 보여 주세요 · 오른손 1~4 · 왼손 6~9', 2600);
    await startTracking();
    log('카메라 켬');
    // 카메라가 켜지면 한 번(세션에 한 번) 2초 정밀 스캔으로 기준 얼굴·손 크기를 재요.
    if (!S.cal.tried) { S.cal.tried = true; setTimeout(() => beginScan(false), 500); }
  } catch (e) {
    S.cam = false;
    toast('카메라를 못 켰어요 · 터치·키보드로도 다 돼요', 3200);
    errLog(e);
    stopCam();
  } finally { S.loadingCam = false; }
}

async function startTracking() {
  if (!S.workerBad && !S.worker) {
    try {
      const w = new Worker('handworker.js?v=1.4.2', { type: 'module' });
      await new Promise((res, rej) => {
        const to = setTimeout(() => rej(new Error('worker timeout')), 25000);
        w.onmessage = (e) => {
          if (e.data?.t === 'ready') { clearTimeout(to); res(); }
          else if (e.data?.t === 'error') { clearTimeout(to); rej(new Error(e.data.msg)); }
        };
        w.onerror = (e) => { clearTimeout(to); rej(new Error(e.message || 'worker error')); };
        w.postMessage({ t: 'init', numHands: 2, flip: S.flipHand });
      });
      w.onmessage = (e) => {
        const m = e.data; if (!m) return;
        if (m.t === 'lm') { S.inferBusy = false; onHands(m.hands || [], m.ts, m.ms); }
        else if (m.t === 'face') { S.face.ready = true; onFace(m); }
        else if (m.t === 'faceReady') { S.face.ready = true; S.face.bad = false; }
        else if (m.t === 'faceError') { S.face.bad = true; log('얼굴 모델 없음'); }
      };
      w.onerror = () => { S.workerBad = true; S.workerReady = false; log('손 인식 · 본체로 전환'); };
      S.worker = w; S.workerReady = true;
      if (S.face.on || S.cal.scanning) { try { w.postMessage({ t: 'face', on: true }); } catch (e) { } }
      log('손 인식 · 일꾼 모드');
    } catch (e) {
      S.workerBad = true; S.worker = null; S.workerReady = false;
      log('손 인식 · 본체 모드');
    }
  }
  if (!S.workerReady) await startMainDetector();
  if (!S.tickTimer) S.tickTimer = setInterval(inferTick, 16);
}

async function startMainDetector() {
  if (S.mainDetector) return;
  try {
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const mp = await import(MP + '/vision_bundle.mjs');
    const files = await mp.FilesetResolver.forVisionTasks(MP + '/wasm');
    const opt = {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: /Android/i.test(navigator.userAgent) ? 'CPU' : 'GPU' },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4,
    };
    try { S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt); }
    catch (e) { opt.baseOptions.delegate = opt.baseOptions.delegate === 'GPU' ? 'CPU' : 'GPU'; S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt); }
  } catch (e) { errLog(e); }
}

let lastInfer = 0;
function inferTick() {
  if (!S.cam || S.disposed) return;
  const v = S.video;
  const t = now();
  // v1.4.2 — 손이 1.2초 넘게 안 보이면 추론 간격을 늘려 CPU·발열을 아껴요.
  //   손이 다시 보이면(또는 방금까지 보였으면) 곧바로 원래 간격으로 돌아와 손맛은 그대로예요.
  const active = !!S.handSeenAt && (t - S.handSeenAt < 1200);
  const every = active ? S.inferEvery : Math.min(120, Math.round(S.inferEvery * 1.8));
  S.inferNow = every;
  if (t - lastInfer < every) return;
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  lastInfer = t;
  if (S.workerReady) {
    if (S.inferBusy) return;
    S.inferBusy = true;
    // 320x240 짜리 작은 그림만 일꾼에 넘겨요 (decode·전송·추론 모두 가벼워져요)
    createImageBitmap(v, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' })
      .catch(() => createImageBitmap(v))
      .then((bmp) => { if (!S.worker) { S.inferBusy = false; return; } S.worker.postMessage({ t: 'img', bmp, ts: t }, [bmp]); })
      .catch(() => { S.inferBusy = false; });
    return;
  }
  if (!S.mainDetector) return;
  try {
    const r = S.mainDetector.detectForVideo(v, t);
    const lms = r?.landmarks || [];
    const hands = [];
    const hd = r?.handednesses || r?.handedness || [];
    for (let i = 0; i < lms.length; i++) {
      const c = hd[i]?.[0];
      const raw = String(c?.categoryName || '').toLowerCase();
      const side = S.flipHand ? (raw.startsWith('l') ? 'Right' : raw.startsWith('r') ? 'Left' : '') : (raw.startsWith('l') ? 'Left' : raw.startsWith('r') ? 'Right' : '');
      hands.push({ side, score: c?.score || 0, lm: lms[i].map((q) => ({ x: q.x, y: q.y, z: q.z })) });
    }
    onHands(hands, t, 0);
  } catch (e) { }
}

function stopCam() {
  clearInterval(S.tickTimer); S.tickTimer = 0;
  // 카메라를 끄면 추론 일꾼도 재워요(메모리·CPU 0) — 다시 켜면 새로 만듭니다
  try { S.worker?.terminate?.(); } catch (e) { }
  S.worker = null; S.workerReady = false; S.inferBusy = false;
  try { S.mainDetector?.close?.(); } catch (e) { }
  S.mainDetector = null;
  if (S.stream) { S.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { } }); S.stream = null; }
  if (S.video) { try { S.video.srcObject = null; } catch (e) { } }
  S.cam = false; S.inferBusy = false;
  for (const h of [S.hands.Right, S.hands.Left]) if (h.charging) cancelCharge(h);
  if (S.wardOn) setWard(false);
  setLookMode(false);
  $('hm-cam')?.classList.remove('on');
  $('hm')?.classList.remove('cam');
  document.querySelector('#hm-menu [data-mode="cam"]')?.classList.remove('on');
  if (S.face.on) stopFace();
  layoutHud();
  paintHands();
}

/* ───────────────────────── HUD ───────────────────────── */
function paintHand(h) {
  if (!h?.card) return;
  const card = h.card;
  const sp = h.loaded >= 0 ? spellOf(h.loaded) : null;
  const on = h.present;
  const ch = chargeFor(h.side);
  card.classList.toggle('on', !!on);
  card.classList.toggle('load', !!sp && !ch && !(S.wardOn && S.wardSide === h.side));
  card.classList.toggle('charge', !!ch);
  card.classList.toggle('ward', S.wardOn && S.wardSide === h.side);
  const sk = card.querySelector('.sk');
  if (sk) {
    if (ch) {
      sk.innerHTML = `${sp ? sp.em : '✊'} ${Math.round(clamp((now() - ch.at) / 1200, 0, 1) * 100)}% <i>${ch.range.toFixed(1)}m</i>`;
    } else if (S.wardOn && S.wardSide === h.side) sk.innerHTML = '🛡️ 결계 <i>손등</i>';
    else if (sp) sk.innerHTML = `${sp.em} ${SLOT_NUM[h.loaded]}번 ${sp.kr} <i>${h.fingers}손가락</i>`;
    else if (on) sk.innerHTML = h.shape === 'pinky' ? '🤙 시선 자유' : (h.shape === 'fist' ? '✊ 주먹' : `🖐 ${h.fingers || 0}손가락`);
    else sk.innerHTML = '—';
  }
  const m = card.querySelector('.meter i');
  if (m) {
    if (ch) m.style.transform = `scaleY(${clamp((now() - ch.at) / 1200, 0.02, 1)})`;
    else if (S.wardOn && S.wardSide === h.side) m.style.transform = 'scaleY(1)';
    else m.style.transform = 'scaleY(0)';
  }
  // 쿨타임 게이지·숫자 (가벼운 마법은 거의 없어 바로 보이지 않아요)
  const slot = h.loaded >= 0 ? h.loaded : -1;
  const left = slot >= 0 ? cdLeft(slot) : 0;
  const showCd = left > 120;
  card.classList.toggle('cool', showCd);
  if (showCd) {
    const cd = card.querySelector('.cd'); if (cd) cd.textContent = (left / 1000).toFixed(1);
    const bar = card.querySelector('.coolbar i');
    if (bar) bar.style.transform = `scaleX(${clamp(1 - left / Math.max(1, cdMs(slot)), 0, 1)})`;
  }
}
function paintHands() { paintHand(S.hands.Right); paintHand(S.hands.Left); }

function paintGuard() {
  const fill = $('hm-peace-fill'), num = $('hm-peace-num');
  // 🏡 v1.3.0 — 마을 Lv · 성벽 HP · 번영도 · 주민을 한 줄에
  const wall = S.home?.wall || { hp: 100, max: 100 };
  const p = clamp((wall.hp / Math.max(1, wall.max)) * 100, 0, 100);
  if (fill) { fill.style.transform = `scaleX(${p / 100})`; fill.classList.toggle('low', p < 45); }
  if (num) num.textContent = `🛡 ${Math.round(p)}%`;
  const lv = $('hm-vlv'); if (lv) lv.textContent = `Lv.${S.home?.level || 1}`;
  const pros = $('hm-pros'); if (pros) pros.textContent = String(Math.round(S.home?.prosperity || 0));
  const folk = $('hm-folk'); if (folk) folk.textContent = String(S.home?.villagers || 0);
  const rb = $('hm-raid-btn'); if (rb) rb.classList.toggle('hot', !!S.home?.alert);
  const th = $('hm-threat');
  if (th) {
    const info = S.village?.threatInfo?.();
    th.classList.toggle('on', !!info);
    th.classList.toggle('warn', !!info && info.d < 12);
    if (info) {
      const cam = S.lab?.camera;
      if (cam) {
        S.v3b.set(S.village.centre.x + Math.sin(info.a) * info.d, 1, S.village.centre.z + Math.cos(info.a) * info.d).project(cam);
        let dx = S.v3b.x, dy = S.v3b.y;
        if (S.v3b.z > 1) { dx = -dx; dy = -dy; }
        const ang = Math.atan2(dx, -dy);
        const arrow = th.querySelector('.arrow');
        if (arrow) arrow.style.transform = `rotate(${ang}rad)`;
      }
    }
  }
}

/* ───────────────────────── 타격 숫자 · 콤보 ───────────────────────── */
const POPS = [];
function popAt(x, y, text, sub) {
  let el = POPS.find((p) => !p.on);
  if (!el) { const d = document.createElement('div'); d.className = 'pop'; $('hm')?.appendChild(d); el = { el: d, on: false }; POPS.push(el); }
  el.on = true;
  el.el.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  el.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  el.el.classList.remove('go');
  void el.el.offsetWidth;
  el.el.classList.add('go');
  setTimeout(() => { el.on = false; el.el.classList.remove('go'); }, 950);
}

function onKill(count) {
  const t = now();
  if (t - S.comboAt > 4200) S.combo = 0;
  S.combo++; S.comboAt = t;
  if (S.combo > (S.run.combo || 0)) S.run.combo = S.combo;
  const bonusN = 2 + Math.min(4, S.combo);
  try { S.village?.addPeace?.(bonusN); } catch (e) { }
  addPts(1);
  const bonus = S.combo > 1 ? `연속 ${S.combo} · 평화 +${bonusN} · 마력 +1` : `평화 +${bonusN} · 마력 +1`;
  combo('🗡 마물을 물리쳤어요', bonus, 1300);
  popAt(innerWidth / 2 - 18, innerHeight * 0.42, '+1', '처치');
  emit('kill', { combo: S.combo, kills: S.kills });
  Sfx.hit();
  flash(0.22 + Math.min(0.4, S.combo * 0.06));
  shakeCanvas(0.4 + Math.min(0.55, S.combo * 0.08));
  buzz([14, 24, 16]);
  if (S.pet.g) S.pet.pop = 1;
}

/* ───────────────────────── 게임 훅 ───────────────────────── */
function hookAim() {
  const w = S.lab.world;
  if (!w || w.__swordAim) return;
  const raw = w.aim.bind(w);
  S.aimRaw = raw;
  const res = { point: new S.THREE.Vector3(), dist: 0, ground: false, water: false, none: false, tree: null };
  w.aim = function (o, d, maxD) {
    const r = raw(o, d, maxD);
    if (maxD === 70 && S.capOn) {
      const D = clamp(S.range, 4, 80);
      if (D < r.dist) {
        res.point.set(o.x + d.x * D, o.y + d.y * D, o.z + d.z * D);
        res.dist = D; res.ground = true; res.water = false; res.none = false; res.tree = null;
        return res;
      }
    }
    return r;
  };
  w.__swordAim = true;
}

function hookFx() {
  const fx = S.lab?.fx;
  if (!fx || fx.__swordCap) return;
  const raw = fx.spawn;
  if (typeof raw !== 'function') return;
  fx.spawn = function (o) {
    if ((fx.count || 0) > S.particleCap) return null;
    return raw.call(fx, o);
  };
  fx.__swordCap = true;
}

function hookSpells() {
  const sp = S.lab.spells;
  if (!sp || S.hearSet) return;
  try {
    sp.hear = (what, o) => {
      try { S.lab.sound?.cue(what, o); } catch (e) { }
      try { onSpellEvent(what, o); } catch (e) { }
    };
    S.hearSet = true;
  } catch (e) { }
}

function onSpellEvent(what, o) {
  const v = S.village; if (!v) return;
  if (what === 'fireBurst' && o?.p) {
    v.blast(o.p.x, o.p.y + 0.4, o.p.z, 3.6 + 3.2 * (o.big || 0), 0.75 + 0.6 * (o.big || 0));
    v.thaw(o.p.x, o.p.z, 5.5);
    wardNear(o.p, 6.5);
  }
}

function wardNear(p, r) {
  if (!S.wardOn) return;
  const cam = S.lab.camera.position;
  if (Math.hypot(p.x - cam.x, p.z - cam.z) > r) return;
  S.wardRipple = 1;
  try { S.village?.addPeace?.(1); } catch (e) { }
  combo('🛡️ 결계가 막았어요', '완벽 방어', 1100);
  emit('block', { at: [+p.x.toFixed(1), +p.z.toFixed(1)] });
}

function watchMagic(dt) {
  const v = S.village, sp = S.lab?.spells; if (!v || !sp) return;
  const blast = S.lab.blast, hole = S.lab.hole, twister = S.lab.twister;
  if (blast) {
    const ph = blast.phase;
    if (ph !== S.lastBlastPhase) {
      if (ph === 'fall') { const c = blast.centre; v.blast(c.x, c.y + 1.5, c.z, 20, 2.4); wardNear(c, 9); }
      S.lastBlastPhase = ph;
    }
  }
  if (hole) {
    const ph = hole.phase;
    if (ph === 'open') { const c = hole.centre; v.pull(c.x, c.y, c.z, 13 + 8 * (hole.radius || 1), 1.5, dt); }
    if (ph !== S.lastHolePhase) { if (ph === 'burst') v.blast(hole.centre.x, hole.centre.y, hole.centre.z, 16, 1.5); S.lastHolePhase = ph; }
  }
  if (twister && twister.phase === 'live') { const b = twister.base; v.gust(b.x, b.z, 1, 0, 7, 1.1, dt); }
  const cast = sp.cast;
  if (cast?.pour === 'frost' && cast.target) v.frost(cast.target.x, cast.target.z, 6.5);
  if (cast?.pour === 'growth' && cast.target) v.thaw(cast.target.x, cast.target.z, 7);
  // 처치 수가 늘면 타격 피드백
  if (v.kills > S.lastKills) { const d = v.kills - S.lastKills; S.lastKills = v.kills; for (let i = 0; i < d; i++) onKill(); }
  S.peace = v.peace; S.kills = v.kills;
}

/* ───────────────────────── 자동 초점(락온) ─────────────────────────
   시야 안의 가장 가까운·정면 마물에 표적이 붙고, 차징 중에는 그쪽으로 부드럽게 조준을 도와줘요. */
function updateAuto(t) {
  // 🎯 톡으로 겨눈 적이 있으면 그 적이 곧 조준 대상이에요 (표시·자동 초점·피해가 모두 이걸 따라요)
  if (S.lock) {
    const lab0 = S.lab;
    if (lab0) {
      const lk = lockFoeNow();
      if (lk) {
        const cam0 = lab0.camera;
        const a0 = S.auto;
        a0.on = true; a0.has = true; a0.locked = true;
        a0.x = lk.x; a0.y = lk.y; a0.z = lk.z; a0.hp = lk.hp; a0.max = lk.max; a0.boss = !!lk.boss;
        a0.nm = lk.nm || S.lock.name;
        a0.d = Math.hypot(lk.x - cam0.position.x, lk.y - cam0.position.y, lk.z - cam0.position.z);
        if (t - S.auto.t >= 80) { S.auto.t = t; paintTarget(); }
        return;
      }
    }
  }
  if (!S.auto.on) { if (S.auto.has) { S.auto.has = false; paintTarget(); } return; }
  if (t - S.auto.t < 200) return;
  S.auto.t = t;
  const lab = S.lab; if (!lab) return;
  const cam = lab.camera, w = lab.walker;
  aimDir(S.dir);
  const foes = (S.village?.foes?.() || []).concat(S.realms?.foes?.() || []);
  let best = null, bs = -1, bd = 0;
  for (let i = 0; i < foes.length; i++) {
    const f = foes[i];
    const dx = f.x - cam.position.x, dy = f.y - cam.position.y, dz = f.z - cam.position.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 38 || d < 0.8) continue;
    const dot = (dx * S.dir.x + dy * S.dir.y + dz * S.dir.z) / d;
    if (dot < 0.15) continue;                       // 등 뒤·화면 밖
    const score = dot * 2.4 + (1 - Math.min(1, d / 38)) * 1.7 + (f.boss ? 0.6 : 0) + 0.2;
    if (score > bs) { bs = score; best = f; bd = d; }
  }
  const a = S.auto;
  a.locked = false;
  if (best) {
    a.has = true; a.x = best.x; a.y = best.y; a.z = best.z; a.hp = best.hp; a.max = best.max; a.boss = !!best.boss; a.d = bd;
    a.nm = best.nm || (best.boss ? (S.village?.story?.bossName || '보스') : '그림자 마물');
  } else a.has = false;
}

function paintTarget() {
  const el = $('hm-target'); if (!el) return;
  const a = S.auto;
  if (!a.on || !a.has || !projectPoint(a.x, a.y + 0.9, a.z)) { el.classList.remove('on'); return; }
  const x = S.proj.x, y = S.proj.y;
  if (x < -40 || x > innerWidth + 40 || y < -40 || y > innerHeight + 40) { el.classList.remove('on'); return; }
  el.classList.add('on');
  el.classList.toggle('boss', a.boss);
  el.classList.toggle('lock', !!a.locked);
  el.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
  const nm = $('hm-target-nm'), dd = $('hm-target-d'), hp = $('hm-target-hp');
  if (nm && nm.textContent !== a.nm) nm.textContent = a.nm;
  const dtxt = `${a.d.toFixed(0)}m`;
  if (dd && dd.textContent !== dtxt) dd.textContent = dtxt;
  const k = clamp(a.hp / Math.max(0.01, a.max), 0, 1).toFixed(2);
  if (hp && S.targetK !== k) { S.targetK = k; hp.style.transform = `scaleX(${k})`; }
}

/** 차징 중 락온 대상으로 조준 도움 (너무 멀리 있으면 방해하지 않아요) */
function softAim(dt) {
  const a = S.auto;
  if (!a.on || !a.has || !anyCharge()) return;
  const w = S.lab?.walker; if (!w) return;
  const dx = a.x - w.feet.x, dz = a.z - w.feet.z;
  const wantYaw = Math.atan2(dx, dz);
  let dyaw = wantYaw - w.yaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  if (Math.abs(dyaw) > 0.85) return;
  w.yaw += dyaw * Math.min(1, dt * 8);
  const eyeY = w.feet.y + 1.62;
  const wantPitch = Math.atan2(eyeY - (a.y - 0.4), Math.max(0.6, Math.hypot(dx, dz)));
  w.pitch += (clamp(wantPitch, -1.1, 1.1) - w.pitch) * Math.min(1, dt * 8);
  S.manualAt = now();
}

/* ───────────────────────── 목표 락온(엣날 블록 락온) ───────────────────────── */
function updateLock(t) {
  updateAuto(t);
}

function projectPoint(x, y, z) {
  const cam = S.lab?.camera; if (!cam) return false;
  S.v3b.set(x, y, z).project(cam);
  S.proj.x = (S.v3b.x * 0.5 + 0.5) * innerWidth;
  S.proj.y = (-S.v3b.y * 0.5 + 0.5) * innerHeight;
  S.proj.on = S.v3b.z > -1 && S.v3b.z < 1;
  return S.proj.on;
}

function paintAim() {
  const lab = S.lab; if (!lab) return;
  const ring = $('hm-ring'), lockEl = $('hm-lock');
  const ch = anyCharge();
  const charging = !!(S.capOn && S.castHold) || !!ch;
  if (ring) {
    let shown = false;
    if (charging) {
      const cam = lab.camera;
      aimDir(S.dir);
      const p = aimEndPoint(S.range);
      const D = clamp(Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z), 1, 60);
      if (projectPoint(p.x, p.y, p.z)) {
        const charge = clamp(Math.max(lab.spells?.cast?.charge || 0, ch?.power || 0), 0, 1);
        const size = clamp(110 - D * 2.2, 46, 108);
        ring.style.transform = `translate3d(${S.proj.x.toFixed(1)}px, ${S.proj.y.toFixed(1)}px, 0) scale(${(size / 100).toFixed(3)})`;
        if ((S.hudTick = (S.hudTick || 0) + 1) % 3 === 0) ring.style.setProperty('--p', charge.toFixed(3));
        ring.classList.add('on'); shown = true;
      }
    }
    if (!shown) ring.classList.remove('on');
  }
  updateArc(charging);
  // 들어오는 공격 예고: 그 마물 위에 작은 붉은 표적
  const inc = S.inc;
  if (lockEl) {
    if (inc && inc.eta < 0.9 && projectPoint(inc.x, inc.y, inc.z)) {
      lockEl.style.transform = `translate(${(S.proj.x - 13).toFixed(0)}px, ${(S.proj.y - 13).toFixed(0)}px)`;
      lockEl.classList.add('on', 'warn');
    } else { lockEl.classList.remove('on', 'warn'); }
  }
  paintTarget();
}

/* ───────────────────────── 손 커서(예측 보간) ───────────────────────── */
function paintCursors(t) {
  for (const side of ['Right', 'Left']) {
    const h = S.hands[side];
    const el = $('hm-cur-' + (side === 'Right' ? 'r' : 'l'));
    if (!el) continue;
    const fresh = h.present && t - h.seenAt < 240;
    el.classList.toggle('on', fresh);
    if (!fresh) continue;
    const dt = clamp((t - h.seenAt) / 1000, 0, 0.12);
    const px = clamp(h.sx + h.vx * dt, -0.1, 1.1);
    const py = clamp(h.sy + h.vy * dt, -0.1, 1.1);
    const size = clamp(h.size * innerWidth * 2.6, 40, 96);
    const k = size / 64;
    el.style.transform = `translate3d(${(px * innerWidth).toFixed(1)}px, ${(py * innerHeight).toFixed(1)}px, 0) scale(${k.toFixed(3)})`;
    const loaded = h.loaded >= 0;
    const ch = chargeFor(side);
    el.classList.toggle('load', loaded && !ch);
    el.classList.toggle('charge', !!ch);
    el.classList.toggle('ward', S.wardOn && S.wardSide === side);
    const badge = el.querySelector('.badge');
    if (badge) {
      if (ch) badge.textContent = `${Math.round(clamp((now() - ch.at) / 1200, 0, 1) * 100)}% · ${ch.range.toFixed(1)}m`;
      else if (loaded && cdLeft(h.loaded) > 120) badge.textContent = `⏳ ${(cdLeft(h.loaded) / 1000).toFixed(1)}`;
      else if (loaded) badge.textContent = `${SLOT_NUM[h.loaded]} · ${spellOf(h.loaded).kr}`;
      else badge.textContent = h.shape === 'pinky' ? '시선' : '';
    }
    if (ch) el.style.setProperty('--pw', clamp((now() - ch.at) / 1200, 0.06, 1).toFixed(2));
  }
}

/* ───────────────────────── 앉기 · 날기 ───────────────────────── */
function setSit(on) {
  if (S.sit === on) return;
  S.sit = on;
  if (on && S.fly) setFly(false);
  const b = document.querySelector('#hm-actions [data-act="sit"]');
  b?.classList.toggle('on', on);
  if (on) { toast('🧎 앉아서 쉬는 중 · 움직이면 일어나요', 1400); buzz(8); }
  else toast('일어났어요', 900);
  log(on ? '앉기' : '일어나기');
}
function setFly(on) {
  if (S.fly === on) return;
  S.fly = on;
  const w = S.lab?.walker;
  if (on) {
    if (S.sit) setSit(false);
    const g = S.lab.world.ground ? S.lab.world.ground(w.feet.x, w.feet.z) : 0;
    S.flyY = Math.max(w.feet.y, g) + 2.4;
    S.flyV = 2.6;
    if (w) { w.hang = true; w.grounded = false; w.vel.y = 0; }
    toast('🕊️ 하늘로 · 점프로 상승, 앉기로 하강', 2200);
    combo('🕊️ 하늘 날기', '점프 = 상승 · 앉기 = 하강', 1800);
  } else {
    if (w) { w.hang = false; w.vel.y = 0; }
    toast('땅으로 내려왔어요', 1200);
  }
  document.querySelector('#hm-actions [data-act="fly"]')?.classList.toggle('on', on);
  log(on ? '하늘 날기 켬' : '하늘 날기 끔');
  buzz(on ? 24 : 10);
}

/* ───────────────────────── v1.3.2 · 60fps 고정 (고주사율 폰) ─────────────────────────
   요즘 폰(Z 폴드·갤럭시 S)은 화면이 90~120Hz예요. rAF도 그만큼 오는데, 게임이 120fps로 돌면
   GPU·발열을 두 배로 쓰고 프레임이 고르지 못해 오히려 '버벅'으로 느껴져요.
   그래서 **실제로 100fps 넘게 나오는 기기에서만** 그리기를 60fps로 고정해요(그림은 두 번에 한 번).
   60Hz 폰은 아무 영향 없고, 선명도·연출도 그대로예요. */
const CAP = { hz: 0, last: 0 };
function installFrameCap() {
  const lab = S.lab, post = lab?.post;
  if (!post || post.__swordCap || typeof post.render !== 'function') return;
  const raw = post.render.bind(post);
  post.render = function (scene, cam, extra, dir) {
    if (CAP.hz) {
      const t = now();
      if (t - CAP.last < 1000 / CAP.hz - 1.5) return;     // 이번 갱신은 건너뛰고 지난 그림을 그대로 보여 줘요
      CAP.last = t;
    }
    return raw(scene, cam, extra, dir);
  };
  try { post.__swordCap = true; } catch (e) { }
}

/* ───────────────────────── 품질 (FPS 자동) ───────────────────────── */
/** 화면 드로잉 버퍼 — 선명도(DPR ≥ 1.0)를 지키고, 대신 **픽셀 상한**으로 패드 Fill-rate를 줄여요.
    · 폰: DPR 1.0~1.25 (장축 1600~1800px 상한)
    · 패드: DPR 1.0 상한(최소 0.94) · 장축 1100~1280px 상한 → 픽셀 수를 1/2~1/4로
    · 버벅이면 동적 해상도(dyn 1.0→0.85)로 한 단계 더 — 업스케일 번짐은 화질 모드에서 조절해요. */
let fitBusy = false;
const fitLast = { cw: 0, ch: 0, pr: 0 };
function fitRenderSize(log) {
  const r = S.lab?.renderer, c = r?.domElement;
  if (!r || !c || fitBusy) return;
  fitBusy = true;
  try {
    const cw = Math.max(1, c.clientWidth || innerWidth || 1);
    const ch = Math.max(1, c.clientHeight || innerHeight || 1);
    const long = Math.max(cw, ch);
    const pad = !!S.pad, qp = S.qPref | 0;
    // 화질 모드별 상한 (장축 CSS px) — v1.3.2에서 폰 기본을 한 단계 가볍게 잡았어요.
    //   폰 균형 1.15(≈1,025×1,026 장축 892 → 15% 적은 픽셀) · 패드 균형 1.0 · 초경량 0.85 · 선명 1.25
    //   픽셀 셰이더(후처리)가 화면 픽셀 수에 그대로 비례해서, 여기서 줄인 만큼 폰 GPU가 바로 가벼워져요.
    const desk = !(window.__SWQ && window.__SWQ.mobile);   // 데스크톱은 예전 그대로(선명하게)
    const capLong = qp === 1 ? (pad ? 1400 : 1100) : qp === 2 ? 1920 : (pad ? 1280 : (desk ? 1800 : 1600));
    const topDpr = qp === 2 ? 1.25 : (pad ? 1.0 : (qp === 1 ? 0.85 : (desk ? 1.25 : 1.15)));
    const minDpr = qp === 1 ? (pad ? 0.9 : 0.8) : (pad ? 1.0 : 1.0);   // 초경량에서만 1.0 아래로
    // 🥊 v1.4.0 — 결투장 모드에서는 자유월드 지형을 통째로 숨겨 GPU가 남으니, 해상도 상한을 한 단계 올려요.
    const boost = S.arenaBoost ? 1.12 : 1;
    const top = Math.min(topDpr * boost, (capLong * boost) / long);
    let pr = Math.max(minDpr, Math.min(devicePixelRatio || 1, top));
    if (S.qMode === 0) pr = Math.max(minDpr, pr * [1, 0.97, 0.94, 0.92, 0.9][clamp(S.level, 0, 4)]);
    pr *= clamp(S.dyn || 1, pad ? 0.85 : (qp === 1 ? 0.85 : 0.88), 1);   // 동적 해상도 하한
    pr = Math.max(minDpr, Math.min(pr, top));
    // v1.4.0 — 실제로 달라졌을 때만 다시 잡아요. (같은 크기로 setSize를 부르면 캔버스 버퍼를 통째로
    //   다시 만듭니다 — 스킬 한 번에 자동 해상도가 여러 번 깜빡이면 그게 곧 '렉'이에요.)
    const same = fitLast.cw === cw && fitLast.ch === ch && Math.abs(fitLast.pr - pr) <= 0.004 && Math.abs(r.getPixelRatio() - pr) <= 0.004;
    S.dpr = pr;
    if (!same) {
      fitLast.cw = cw; fitLast.ch = ch; fitLast.pr = pr;
      if (Math.abs(r.getPixelRatio() - pr) > 0.004) r.setPixelRatio(pr);
      r.setSize(cw, ch, false);
      postFit(true);
    }
    if (log) log(`해상도 · ${Math.round(cw * pr)}×${Math.round(ch * pr)} (DPR ${pr.toFixed(2)}${pad ? ' · 패드' : ''})`);
  } catch (e) { } finally { fitBusy = false; }
}

/** 그림자 맵은 어떤 설정에서도 끄습니다 — v1.1.1 초경량.
    (실시간 그림자 한 장에 지형 80만 삼각형이 한 번 더 그려졌고, 첫 셰이더 컴파일도 그만큼 늦었어요.) */
function killShadows(r) {
  if (!r) return false;
  let did = false;
  try {
    if (r.shadowMap && r.shadowMap.enabled) {
      r.shadowMap.enabled = false;
      r.shadowMap.autoUpdate = false;
      r.shadowMap.needsUpdate = false;
      did = true;
    }
  } catch (e) { }
  S.shadowOn = false;
  return did;
}

function setUltra(on) { setQPref(on ? 1 : 0); }
/** 화질 모드: 0 균형 · 1 초경량 · 2 선명 */
function setQPref(n) {
  S.qPref = clamp(n | 0, 0, 2);
  S.ultra = S.qPref === 1;
  S.level = 0; S.dyn = 1; S.dynAt = 0; S.dynUpAt = 0; S.padSlowN = 0;
  applyQuality(true);
  toast(['⚖️ 균형 — 선명하게, 느려지면 스스로 조절해요', '⚡ 초경량 — 패드에서도 매끄럽게', '✨ 선명 — 픽셀을 최대한 살려요'][S.qPref], 2100);
  log(`화질 · ${['⚖️균형', '⚡초경량', '✨선명'][S.qPref]}`);
  try { localStorage.setItem(LS.qpref, String(S.qPref)); localStorage.setItem(LS.ultra, S.ultra ? '1' : '0'); } catch (e) { }
}

function applyQuality(force) {
  const r = S.lab?.renderer; if (!r) return;
  fitRenderSize(force ? null : null);
  // 그림자 맵은 항상 꺼요(발밑 가짜 타원 그림자만 사용) — 초경량·일반 모두
  killShadows(r);
  // 파티클 상한(원본 이펙트는 그대로 두고, 아주 많아질 때만 상한) — 패드는 60%로 더 보수적
  const lv = clamp(S.level, 0, 4), pad = !!S.pad, qp = S.qPref | 0;
  const pcap = qp === 2 ? [520, 470, 430, 390, 350] : qp === 1 ? [140, 130, 120, 110, 100] : [320, 290, 260, 230, 200];
  S.particleCap = pad ? Math.round(pcap[lv] * 0.6) : pcap[lv];
  // 손 추론 간격: 화면 그리기(60fps)와 분리 — 패드는 12~15fps(66~82ms)로 보수적으로
  S.inferEvery = (pad || qp === 1) ? [70, 74, 78, 82, 86][lv] : [60, 64, 68, 72, 76][lv];
  // 가시거리 — 먼 마을은 어차피 컬링하니 안개 끝만 줄여요
  const far = pad ? [2000, 1850, 1700, 1550, 1400][lv] : (qp === 2 ? [4400, 4000, 3600, 3200, 2800] : [3600, 3200, 2900, 2600, 2300])[lv];
  if (S.lab?.camera && S.lab.camera.far !== far) { S.lab.camera.far = far; S.lab.camera.updateProjectionMatrix(); }
  S.far = far;
  fitSky();
  // 마을·바깥 지역 디테일/가시 반경
  try { S.village?.setDetail?.(Math.min(4, S.level + (S.pad ? 1 : 0))); } catch (e) { }
  try { S.realms?.setUltra?.(S.ultra); } catch (e) { }
  const btn = document.querySelector('#hm-menu [data-mode="quality"] small');
  if (btn) btn.textContent = Q_KR[S.qMode];
  const ub = $('hm-btn-ultra'), nb = $('hm-btn-normal'), sb = $('hm-btn-sharp');
  ub?.classList.toggle('on', S.qPref === 1); nb?.classList.toggle('on', S.qPref === 0); sb?.classList.toggle('on', S.qPref === 2);
  if (force) log(`화질 · ${['⚖️균형', '⚡초경량', '✨선명'][S.qPref]} (DPR ${S.dpr.toFixed(2)}, MSAA ${(window.__SWQ && window.__SWQ.msaa != null ? window.__SWQ.msaa : 4)}×, 단계 ${S.level}${S.pad ? ' · 패드' : ''})`);
  try { localStorage.setItem(LS.q, String(S.qMode)); localStorage.setItem('sword.level', String(S.level)); localStorage.setItem(LS.ultra, S.ultra ? '1' : '0'); } catch (e) { }
}

function watchQuality(dt) {
  S.fpsN++;
  S.frameMs += ((dt * 1000) - S.frameMs) * 0.08;
  S.fpsAvg = lerp(S.fpsAvg, dt * 1000, 0.05);
  const t = now();
  if (t - S.fpsAt > 1000) {
    S.fps = Math.round((S.fpsN * 1000) / (t - S.fpsAt)); S.fpsN = 0; S.fpsAt = t;
    // v1.3.2 — 100fps 넘게 나오는 고주사율 기기만 60fps로 고정(프레임 고르게·발열 절반)
    if (!CAP.hz && S.fps >= 100 && !S.pad) { CAP.hz = 60; CAP.last = 0; log(`60fps 고정 · 화면 ${S.fps}Hz`); }
  }
  // 다른 코드가 다시 켜 두면(원본이 시작할 때 그림자를 켜요) 즉시 끄기
  if (S.lab?.renderer?.shadowMap?.enabled) killShadows(S.lab.renderer);
  if (S.qMode !== 0) return;
  const ms = S.fpsAvg;
  if (ms > 24) { S.slowAt += dt; S.fastAt = 0; } else if (ms < 15.5) { S.fastAt += dt; S.slowAt = 0; } else { S.slowAt = Math.max(0, S.slowAt - dt); }
  // 📉 Auto-Scaler: 22ms(≈45fps) 넘는 프레임이 이어지면 렌더 스케일을 한 단계 내려요.
  //    하한은 '번짐'과의 타협점 — 패드 0.85 · 폰 0.9 (그 아래로는 내리지 않아요).
  S.dyn = S.dyn || 1;
  const dynFloor = S.pad ? 0.85 : (S.qPref === 1 ? 0.85 : 0.88);
  /* v1.4.0 — 해상도를 바꾸는 순간은 캔버스 버퍼를 새로 만드는 순간이라 그 자체가 한 번 끊겨요.
     그래서 ① 시전·이펙트가 살아 있는 동안은 손대지 않고 ② 0.9초 넘게 계속 느릴 때만
     ③ 2.4초에 한 번씩만 내려요. (예전엔 0.4초마다 0.08씩 내려서, 스킬 한 방에 해상도가
     여러 번 깜빡이며 오히려 더 끊겼어요.) */
  const busy = !!S.castHold || anyCharge() || (now() - (S.lastCastAt || 0) < 700) || (Date.now() - (S.lastResizeAt || 0) < 2400);
  if (ms > 22 && S.dyn > dynFloor && !busy) {
    S.dynAt = (S.dynAt || 0) + dt;
    if (S.dynAt > 0.9) { S.dynAt = 0; S.lastResizeAt = Date.now(); S.dyn = Math.max(dynFloor, +(S.dyn - 0.07).toFixed(2)); fitRenderSize(); log(`동적 해상도 ↓ ${S.dyn}`); }
  }
  else if (ms < 16.2 && S.dyn < 1 && !busy) { S.dynUpAt = (S.dynUpAt || 0) + dt; if (S.dynUpAt > 8) { S.dynUpAt = 0; S.lastResizeAt = Date.now(); S.dyn = Math.min(1, +(S.dyn + 0.05).toFixed(2)); fitRenderSize(); } }
  else if (!busy) { S.dynAt = 0; S.dynUpAt = 0; }
  // 🆘 아주 무거운 순간(28ms≈35fps 미만)에는 그림자(이미 꺼짐)·파티클·손 추론을 즉시 줄여요
  if (ms > 28 && !busy) {
    S.padSlowN = (S.padSlowN || 0) + 1;
    if (S.padSlowN % 60 === 0 && Date.now() - (S.lastTrimAt || 0) > 3000) {
      S.lastTrimAt = Date.now();
      S.particleCap = Math.max(60, Math.round(S.particleCap * 0.7));
      S.inferEvery = Math.min(100, S.inferEvery + 6);
      try { S.village?.setDetail?.(Math.min(4, S.level + 1)); } catch (e) { }
      log(`무거움 ↓ 파티클 ${S.particleCap} · 손 ${S.inferEvery}ms`);
    }
  } else if (ms < 18) { S.padSlowN = 0; }
  if (S.slowAt > 1.4 && S.level < 4) { S.level++; S.slowAt = 0; applyQuality(); log(`자동 품질 ↓ 단계 ${S.level}`); }
  else if (S.fastAt > 7 && S.level > 0) { S.level--; S.fastAt = 0; applyQuality(); log(`자동 품질 ↑ 단계 ${S.level}`); }
}

/* ───────────────────────── v1.4.0 모드 표시 ───────────────────────── */
const MODE_UI = { free: ['🌿', '자유월드'], arena: ['🥊', '결투장'], arcade: ['🎮', '아케이드'] };
function paintModeChip() {
  const m = S.modes?.mode || 'free';
  const [em, nm] = MODE_UI[m] || MODE_UI.free;
  const b = $('hm-mode-btn');
  if (b) { b.textContent = em; b.title = `놀이 방식 · ${nm} (눌러서 바꿔요)`; b.classList.toggle('arena', m === 'arena'); b.classList.toggle('arcade', m === 'arcade'); }
  const row = document.querySelector('#hm-menu [data-mode="modes"] small');
  if (row) row.textContent = nm;
  document.body.classList.toggle('mode-arena', m === 'arena');
}

/* ───────────────────────── 지역 · 대시 HUD ───────────────────────── */
let regionTxt = '';
function paintRegion() {
  const el = $('hm-region'); if (!el) return;
  const r = S.realms?.regions?.find((q) => q.id === S.realms.state.active);
  const nm = $('hm-region-nm');
  if (r && nm) {
    const txt = `${r.em} ${r.name}`;
    if (txt !== regionTxt) { regionTxt = txt; nm.textContent = txt; }
  }
  el.style.display = r ? '' : 'none';
}
function paintDash() {
  const b = document.querySelector('#hm-actions [data-act="dash"]');
  if (!b) return;
  const left = Math.max(0, (S.dashCool || 0) - now());
  b.classList.toggle('cool', left > 0);
  const sm = b.querySelector('small');
  if (sm) sm.textContent = left > 0 ? `${(left / 1000).toFixed(1)}s` : '대시';
}

/* ───────────────────────── 디버그 ───────────────────────── */
function paintDebug() {
  const el = $('hm-debug'); if (!el) return;
  el.classList.toggle('on', !!S.debug);
  if (!S.debug) return;
  const sp = S.lab?.spells;
  const seen = now() - S.lastDetect < 300;
  const r = S.hands.Right, l = S.hands.Left;
  el.innerHTML =
    `<b>FPS</b> ${S.fps} · ${S.fpsAvg.toFixed(0)}ms · DPR ${S.dpr.toFixed(2)} · 단계 ${S.level} · ${Q_KR[S.qMode]}<br>` +
    `<b>손</b> ${seen ? '●' : '○'} ${S.handed}개 · 추론 ${S.detectMs}ms/${S.inferEvery}ms · ${S.workerReady ? '일꾼' : '본체'}<br>` +
    `<b>얼굴</b> ${S.face.on ? `켬 yaw ${S.face.yaw.toFixed(2)}·pitch ${S.face.pitch.toFixed(2)} w ${(S.face.w * 100).toFixed(0)}%${S.face.bad ? ' · 모델없음' : ''}` : '끔'} · 손 반전 ${S.flipHand ? '켬' : '끔'} · MP ${S.face.lastLabel || '-'}<br>` +
    `<b>R</b> ${r.present ? `${r.fingers}손가락 ${r.shape}${r.face > 0 ? ' 손바닥' : r.face < 0 ? ' 손등' : ''}` : '없음'} · 칸 ${r.loaded >= 0 ? SLOT_NUM[r.loaded] : '-'}<br>` +
    `<b>L</b> ${l.present ? `${l.fingers}손가락 ${l.shape}${l.face > 0 ? ' 손바닥' : l.face < 0 ? ' 손등' : ''}` : '없음'} · 칸 ${l.loaded >= 0 ? SLOT_NUM[l.loaded] : '-'}<br>` +
    `<b>사거리</b> ${S.range.toFixed(1)}m ×${S.rangeMul.toFixed(2)} · <b>결계</b> ${S.wardOn ? '켬' : '끔'} · 시선 ${S.lookMode ? '자유' : '-'} · 콤보 ${S.combo}<br>` +
    `<b>마을</b> ${S.village?.count ?? 0}블록 (${S.village?.awake ?? 0}움직임) · 평화 ${Math.round(S.peace)}% · 처치 ${S.kills} · 마물 ${S.village?.threats ?? 0}<br>` +
    `<b>여행</b> ${S.village?.story?.ch || '-'} ${S.village?.story ? `${S.village.story.got}/${S.village.story.need}` : ''} · 날씨 ${WK[S.weather] || S.weather} · 얼굴 ${S.face.on ? '켬' : '끔'}<br>` +
    (S.realms ? `<b>모험</b> Lv.${S.realms.stats.lv} · ${Math.round(S.realms.stats.exp)}/${S.realms.expNeed} · ATK +${S.realms.atkPct}% · ${S.realms.state.active} · 탄 ${S.realms.shots.filter((q) => q.on).length}<br>` : '') +
    `<b>이펙트</b> ${sp?.busy ?? 0} · 파티클 ${S.lab?.fx?.count ?? 0} · 시야 ${S.far}<br>` +
    `<span class="log">${S.logs.join('<br>')}</span>`;
}

/* ───────────────────────── 프레임 루프 ───────────────────────── */
let rafId = 0, lastFrame = 0, dbgAt = 0, hudAt = 0, guardAt = 0;
function frame() {
  if (S.disposed) return;
  if (window.lab && window.lab !== S.lab) S.lab = window.lab;   // 게임은 프레임마다 얇은 손잡이 객체를 새로 내놓아요
  S.frames = (S.frames || 0) + 1;
  // 앱(부모 창)에 '살아 있다'를 알려 로딩 막을 걷어요 — 게임 시작(begin)을 기다리지 않고 첫 몇 프레임에 보내요
  if (S.frames === 3) tellParent({ grumSword: 'ready' });
  const t = now();
  const raw = (t - lastFrame) / 1000;
  const dt = clamp(raw || 0.016, 0.001, 0.05);
  lastFrame = t;
  try {
    watchQuality(dt);
    if (anyCharge()) updateCharge(t);
    if (S.prayer.on) prayerTick(dt);
    if (t - (S.curAt || 0) >= 32) { S.curAt = t; paintCursors(t); }   // 손 커서는 30fps면 충분 — DOM 부하 절반
    updateFx(dt);
    if (S.rain) updateRain(dt);
    if (S.face.on || S.cal.scanning) { faceTick(); faceStream(); }
    watchMagic(dt);
    updateLock(t);
    watchParry(t);
    if (t - (S.aimAt || 0) >= 33) { S.aimAt = t; paintAim(); }   // v1.3.2 — 조준 HUD는 30fps면 충분(매 프레임 DOM 쓰기 제거)
    if (S.cal.scanning) { paintScan(); if (t >= S.cal.endAt) finishScan(false); }
    if (S.pet.g) { updatePet(dt); paintPet(t); petThink(t); }
    const vdt = (() => { try { return S.v120 ? S.v120.dtScale(dt) : dt; } catch (e) { return dt; } })();
    // 🥊 v1.4.0 — 결투장 모드: 마을 건물 물리·주민·침입 방어·내 마을 갱신을 통째로 쉬어요.
    //   화면에 남은 결투장과 스킬에 GPU·CPU를 몰아 주는 것이 이 모드의 핵심이에요.
    const focus = !!S.arenaFocus;
    if (!focus && S.village) S.village.update(vdt);
    if (S.realms) { try { S.realms.update(vdt); } catch (e) { if (!S.realmErr) { S.realmErr = 1; errLog(e); } } }
    if (S.v120) { try { S.v120.update(dt); } catch (e) { if (!S.v120Err) { S.v120Err = 1; errLog(e); } } }
    if (!focus && S.home) { try { S.home.update(dt); } catch (e) { if (!S.homeErr) { S.homeErr = 1; errLog(e); } } }
    if (S.arena) { try { S.arena.update(dt); } catch (e) { } }
    if (S.modes) { try { S.modes.update(dt); } catch (e) { } }
    if (S.bestiary) { try { S.bestiary.update(dt, S.lab?.camera?.position); } catch (e) { } }
    if (S.advUI) { try { S.advUI.tick(dt); } catch (e) { } }
    if (S.guide) { try { S.guide.update(dt); } catch (e) { } }
    if (S.remix) { try { S.remix.update(dt); } catch (e) { } }
    try { moveGuard(dt, t); } catch (e) { }
    if (t - (S.regionAt || 0) > 260) { S.regionAt = t; paintRegion(); paintDash(); }
    // 게임 자체 렌더 루프가 어떤 이유로 멈춘 기기(백그라운드 복귀·구형 WebView)에서는
    // 우리 루프가 한 프레임을 대신 그려 화면이 검게 남지 않게 해요. (살아 있으면 끼어들지 않음)
    try {
      const r = S.lab?.renderer;
      if (r) {
        if (S.fb === undefined) { S.fb = false; S.fbAt = t; S.fbFrame = r.info.render.frame; }
        else if (t - S.fbAt > 2600) {
          const grew = r.info.render.frame - S.fbFrame;
          S.fb = grew < 8;
          S.fbAt = t; S.fbFrame = r.info.render.frame;
        }
        if (S.fb) {
          try { S.lab.step?.(dt, 1); } catch (e) { }
          try { S.lab.post?.render?.(S.lab.scene, S.lab.camera, null, 0); } catch (e) { }
        }
      }
    } catch (e) { }
    if (t - (S.storyAt || 0) > 150) { S.storyAt = t; paintStory(); paintFoes(); }
    if (t - (S.npcAt || 0) >= 110) { S.npcAt = t; paintNpc(); }         // NPC 버튼은 9fps면 충분
    if (t - (S.windAt || 0) > 220) {
      S.windAt = t;
      const w = S.lab?.walker;
      const sp = w ? Math.hypot(w.vel.x || 0, w.vel.z || 0) : 0;
      $('hm-wind')?.classList.toggle('on', !!S.fly && sp > 2.6);
    }
    if (t - guardAt > 180) { guardAt = t; paintGuard(); paintHands(); }
    if (t - hudAt > 200) {
      hudAt = t;
      const el = $('hm-guide');
      if (el) {
        const ch = anyCharge();
        if (S.prayer.on) { el.textContent = `🙏 기도 · 기 ${Math.round(S.prayer.k * 100)}% · 다음 공격 +${Math.round(S.boost * 100)}%`; el.classList.add('on'); }
        else if (S.castHold && ch) {
          const sp = SPELLS[S.slots[ch.slot] ?? 0];
          const two = !!S.charge2;
          el.textContent = `${two ? '⚡합체 ' : ''}${sp.em} ${sp.kr} · 강도 ${Math.round(clamp((now() - ch.at) / 1200, 0, 1) * 100)}% · 사거리 ${ch.range.toFixed(1)}m${S.boost > 0.03 ? ` · 기 +${Math.round(S.boost * 100)}%` : ''}`;
          el.classList.add('on');
        }
        else if (S.fly) { el.textContent = `🕊️ 고도 ${(S.flyY - (S.lab.world.ground(S.lab.walker.feet.x, S.lab.walker.feet.z))).toFixed(0)}m`; el.classList.add('on'); }
        else el.classList.remove('on');
      }
    }
    if (S.chars) S.chars.update(dt, { casting: S.castHold, hidden: S.charKey === 'wizard' || !S.charThird, sitting: S.sit, flying: S.fly });
    if (S.blob) {
      const w = S.lab?.walker; if (w) {
        const gy = S.lab.world?.ground ? S.lab.world.ground(w.feet.x, w.feet.z) : w.feet.y;
        const h = clamp((w.feet.y || 0) - gy, 0, 8);
        S.blob.position.set(w.feet.x, gy + 0.03, w.feet.z);
        S.blob.visible = !S.shadowOn;
        const k = 1 + h * 0.22;
        S.blob.scale.set(k, k, 1);
        S.blob.material.opacity = clamp(0.3 - h * 0.035, 0.06, 0.3);
      }
    }
    if (t - dbgAt > 240) { dbgAt = t; paintDebug(); }
  } catch (e) { errLog(e); }
  S.lastFrameAt = t;
  rafId = requestAnimationFrame(frame);
}

/* rAF 는 탭 전환·WebView 일시정지에서 조용히 멈출 수 있어요. 0.9초 넘게 조용하면 다시 켜요. */
setInterval(() => {
  if (S.disposed || !S.lab) return;
  const gap = now() - (S.lastFrameAt || 0);
  if (gap > 900) {
    try { cancelAnimationFrame(rafId); } catch (e) { }
    rafId = requestAnimationFrame(frame);
    if (gap > 2400) {
      // 게임 자체 그리기 루프가 꺼졌다면(일시정지·컨텍스트 손실) 다시 붙여요
      try { const r = S.lab.renderer; if (r?.__lastLoop) r.setAnimationLoop(r.__lastLoop); } catch (e) { }
      resumeVisuals();
      fitSky();
    }
  }
}, 700);

/** 강도(주먹 쥔 시간) · 사거리(손 크기 변화 + 화면 기준점에서의 거리) */
function measureRange(h) {
  if (!h) return { mul: 1, range: 11, step: 0 };
  // 정밀 스캔에서 잰 기준 손 크기를 써요. 손을 카메라 쪽으로 당기면(커지면) 짧게, 밀면(작아지면) 길게.
  const ref = (S.cal.hand || h.sizeRef || 0.19);
  const near = clamp(ref / Math.max(0.028, h.size), 0.6, 2.4);
  const r = clamp((near - 0.72) / 1.15, 0, 1);
  const reach = r * r * (3 - 2 * r);                       // smoothstep: 중간 구간이 촘촘해요
  const spread = clamp(Math.hypot(h.sx - 0.5, h.sy - 0.5) / 0.46, 0, 1);
  const mul = 0.64 + 1.06 * reach + 0.32 * spread;
  return { mul, range: 10.5 * mul, step: reach, near };
}

function updateCharge(t) {
  for (const c of [S.charge, S.charge2]) {
    if (!c) continue;
    const h = S.hands[c.side];
    c.power = clamp((t - c.at) / 1200, 0.08, 1);
    if (h) {
      const m = measureRange(h);
      c.range = m.range;
      if (c === S.charge) { S.rangeMul = m.mul; S.range = m.range; S.rangeStep = m.step || 0; }
    } else c.range = S.range;
  }
  if (anyCharge()) S.capOn = true;
  checkFusion(t);
}

/* ───────────────────────── 손 커서·장전 표시 ───────────────────────── */

/* ───────────────────────── 터치 조작 ───────────────────────── */
function bindActions() {
  document.querySelectorAll('#hm-actions .abtn').forEach((b) => {
    const act = b.dataset.act;
    const rip = b.querySelector('.rip');
    const play = (on) => {
      if (!rip) return;
      rip.classList.remove('go');
      void rip.offsetWidth;
      if (on) rip.classList.add('go');
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      b.classList.add('down');
      if (act === 'dash') { doDash(); }
      if (act === 'run') { S.keys.run = true; if (S.sit) setSit(false); }
      if (act === 'jump') {
        if (S.sit) setSit(false);
        S.jumpEdge = true; S.keys.jump = true; S.jumpHeld = true;
        if (!S.fly) setTimeout(() => { S.keys.jump = false; S.jumpHeld = false; }, 180);
      }
      if (act === 'sit') {
        S.keys.sit = true;
        if (!S.fly) setSit(!S.sit);       // 날 때는 누르고 있는 동안 하강
      }
      if (act === 'fly') setFly(!S.fly);
      play(true);
      buzz(6);
    });
    const up = () => {
      b.classList.remove('down');
      if (act === 'run') S.keys.run = false;
      if (act === 'jump') { S.keys.jump = false; S.jumpHeld = false; }
      if (act === 'sit') S.keys.sit = false;
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

function bindMenu() {
  const btn = $('hm-menu-btn'), menu = $('hm-menu');
  // v1.3.1 — 서랍이 열린 동안 #hm.menu 로 뒤 HUD(행동 버튼·패드·배너·펫 말풍선)를 숨겨 겹치지 않게 해요
  const syncMenuHud = () => $('hm')?.classList.toggle('menu', !!menu?.classList.contains('on'));
  if (menu && !menu.dataset.hudSync) {
    menu.dataset.hudSync = '1';
    new MutationObserver(syncMenuHud).observe(menu, { attributes: true, attributeFilter: ['class'] });
  }
  btn?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    S.menu = !S.menu;
    menu?.classList.toggle('on', S.menu);
    btn.classList.toggle('on', S.menu);
    if (S.menu) { try { menu.scrollTop = 0; } catch (e) { } }
    syncMenuHud();
  });
  menu?.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const m = b.dataset.mode;
    if (m === 'quality') { S.qMode = (S.qMode + 1) % 3; S.level = 0; applyQuality(true); toast(`화질 · ${Q_KR[S.qMode]}`, 1100); return; }
    if (m === 'ultra' || m === 'normal') { setUltra(m === 'ultra'); return; }
    if (m === 'q0' || m === 'q1' || m === 'q2') { setQPref(Number(m[1])); return; }
    if (m === 'sound') { applySound(!S.soundOn); return; }
    if (m === 'fliphand') {
      S.flipHand = !S.flipHand;
      try { localStorage.setItem(LS.flip, S.flipHand ? '1' : '0'); } catch (e) { }
      const lb = $('hm-flip-label'); if (lb) lb.textContent = S.flipHand ? '좌우 반전 켬' : '손 좌우 반전';
      const fb = $('hm-btn-flip'); fb?.classList.toggle('on', S.flipHand);
      try { S.worker?.postMessage({ t: 'flip', on: S.flipHand }); } catch (e) { }
      toast(S.flipHand ? '🖐️ 손 좌우를 뒤집었어요 · 실제 손과 카드가 맞는지 보세요' : '🖐️ 손 좌우 반전을 껐어요', 2100);
      return;
    }
    if (m === 'book') { S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on'); S.advUI?.openBook(); return; }
    if (m === 'bag') { S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on'); S.advUI?.openBag(); return; }
    if (m === 'map') { S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on'); S.advUI?.openMap(); return; }
    if (m === 'home') { S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on'); S.home?.open(); return; }
    if (m === 'view') { toggleView(); return; }
    if (m === 'cam') { S.cam ? stopCam() : startCam(); return; }
    if (m === 'full') { toggleFull(); return; }
    if (m === 'weather') { cycleWeather(); return; }
    if (m === 'face') { toggleFace(); return; }
    if (m === 'story') { try { if (S.guide) { S.guide.openPanel(true); } else tellStory(); } catch (e) { } return; }
    if (m === 'quit') { quitWorld(); return; }
    if (m === 'install') { askInstall(); return; }
    if (m === 'reload') { location.reload(); return; }
    if (m === 'update') { window.__swordCheckUpdate?.(); return; }
    if (m === 'update-apply') { window.__swordApplyUpdate?.(); return; }
    if (m === 'lock') {
      S.auto.on = !S.auto.on;
      b.classList.toggle('on', S.auto.on);
      const lb = $('hm-lock-label'); if (lb) lb.textContent = S.auto.on ? '락온 켬' : '락온 끔';
      try { localStorage.setItem(LS.lock, S.auto.on ? '1' : '0'); } catch (e) { }
      toast(S.auto.on ? '🎯 자동 락온 · 적에게 표적이 붙어요' : '🎯 자동 락온 꺼짐', 1500);
      return;
    }
    if (m === 'pet') {
      S.pet.voice = !S.pet.voice;
      b.classList.toggle('on', S.pet.voice);
      const lb = $('hm-pet-label'); if (lb) lb.textContent = S.pet.voice ? '목소리 켬' : '펫 목소리';
      try { localStorage.setItem(LS.pet, S.pet.voice ? '1' : '0'); } catch (e) { }
      toast(S.pet.voice ? '🔊 구름이 목소리로도 알려 줘요' : '🔇 말풍선으로만 알려 줘요', 1600);
      if (S.pet.voice) speak('응, 옆에서 도와줄게');
      return;
    }
    if (m === 'upgrade') { openUpgrade(); return; }
    if (m === 'rescan') { S.menu = false; $('hm-menu')?.classList.remove('on'); beginScan(true); return; }
    if (m === 'skills') { openPalette(); return; }
    if (m === 'help') { showHelp(true); return; }
    if (m === 'reset') { resetWorld(); return; }
    if (m === 'debug') { S.debug = !S.debug; b.classList.toggle('on', S.debug); paintDebug(); return; }
    if (m === 'pvp') { S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on'); S.pvp?.open(); return; }
    if (m.startsWith('char:')) setChar(m.slice(5));
  });
  // 바깥을 누르면 접어요
  document.addEventListener('pointerdown', (e) => {
    if (!S.menu) return;
    if (e.target.closest('#hm-menu') || e.target.closest('#hm-menu-btn')) return;
    S.menu = false; menu?.classList.remove('on'); btn?.classList.remove('on');
  }, true);
}

function bindPalette() {
  const box = $('hm-palette');
  box?.addEventListener('pointerdown', (e) => {
    if (e.target === box || e.target.classList.contains('close')) closePalette();
  });
  const rows = $('hm-pal-rows'), grid = $('hm-pal-grid');
  if (rows && !rows.dataset.built) {
    // 두 줄: 오른손 1~4 · 왼손 6~9
    [['R', 0], ['L', 4]].forEach(([hand, base]) => {
      const row = document.createElement('div');
      row.className = 'slotrow';
      row.innerHTML = `<span class="lb">${hand === 'R' ? '오른손' : '왼손'}</span><div class="slots"></div>`;
      const slots = row.querySelector('.slots');
      for (let k = base; k < base + 4; k++) {
        const b = document.createElement('button');
        b.className = 'slot'; b.dataset.slot = String(k);
        b.innerHTML = `<span></span><small>${SLOT_NUM[k]}</small>`;
        b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); S.palSlot = k; S.slot = k; paintPalette(); });
        slots.appendChild(b);
      }
      rows.appendChild(row);
    });
    rows.dataset.built = '1';
  }
  if (grid && !grid.dataset.built) {
    SPELLS.forEach((s, k) => {
      const b = document.createElement('button');
      b.innerHTML = `<span>${s.em}</span><small>${s.kr}</small>`;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (S.palSlot < 0) S.palSlot = 0;
        S.slots[S.palSlot] = k; saveSlots(); paintPalette();
        combo(`${s.em} ${s.kr} → ${SLOT_NUM[S.palSlot]}번 칸`, '', 1100);
        log(`${SLOT_NUM[S.palSlot]}번 칸 · ${s.kr}`);
      });
      grid.appendChild(b);
    });
    grid.dataset.built = '1';
  }
}
function paintPalette() {
  document.querySelectorAll('#hm-pal-rows .slot').forEach((b) => {
    const k = Number(b.dataset.slot);
    const sp = spellOf(k);
    b.querySelector('span').textContent = sp.em;
    b.classList.toggle('pick', k === S.palSlot);
    b.title = sp.kr;
  });
  document.querySelectorAll('#hm-pal-grid button').forEach((b, k) => b.classList.toggle('on', false));
  paintHands();
}
function openPalette() { S.palSlot = S.slot; paintPalette(); $('hm-palette')?.classList.add('on'); S.menu = false; $('hm-menu')?.classList.remove('on'); $('hm-menu-btn')?.classList.remove('on'); }
function closePalette() { $('hm-palette')?.classList.remove('on'); }

/* 스캔·등급·개발·펫 말풍선 */
function bindPanels() {
  $('hm-scan-skip')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); finishScan(true); });
  $('hm-rank-close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); $('hm-rank')?.classList.remove('on'); });
  $('hm-up')?.addEventListener('pointerdown', (e) => {
    if (e.target.id === 'hm-up' || (e.target.classList && e.target.classList.contains('close'))) closeUpgrade();
  });
  // 말풍선을 누르면 구름과 대화 (앱 안에서만)
  $('hm-pet')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (window.parent && window.parent !== window) {
      try { window.parent.postMessage({ grumSword: 'talk' }, '*'); } catch (err) { }
      toast('구름에게 말 걸어 볼게요', 1400);
    } else toast('구름 앱 안에서 열면 말풍선을 눌러 대화할 수 있어요', 2200);
  });
}

function showHelp(on) {
  S.help = on;
  $('hm-help')?.classList.toggle('on', on);
  $('hm-help')?.querySelector('.close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); showHelp(false); });
  S.menu = false; $('hm-menu')?.classList.remove('on'); $('hm-menu-btn')?.classList.remove('on');
}
$('hm-help')?.addEventListener('pointerdown', (e) => { if (e.target.id === 'hm-help' || e.target.classList.contains('close')) showHelp(false); });

function resetWorld() {
  try { S.lab.reset?.(); } catch (e) { }
  S.village?.reset();
  S.lastKills = 0; S.peace = 100; S.kills = 0; S.combo = 0;
  paintGuard();
  toast('↺ 초원과 마을을 처음 모습으로 돌렸어요', 1700);
  log('복구');
}

/* ───────────────────────── 터치 조작: 화면을 가운데로 나눠요 ─────────────────────────
   승룡님 요청(v1.4.0):
     · 화면 **아래 절반**(세로 50% 아래, 왼쪽·오른쪽 어디든)을 터치·드래그하면 그 자리에
       플로팅 방향키가 잡혀 이동해요. (우하단 대시·달리기·점프 버튼을 직접 누르면 그 버튼이 먼저예요)
     · 화면 **위 절반**(위쪽 어디든)을 터치·드래그하면 시선을 돌려요.
     · 위 절반을 톡 누르면 그 자리의 적을 겨눠요 — 적이면 자동 조준(락온)이 붙고, 빈 곳이면
       그 방향으로 스킬이 나가요. (예전처럼 화면 어디를 눌러도 시전되지는 않아요: 아래 절반은 이동이에요) */
function bindJoystick() {
  const zone = $('hm-touch'), joy = $('hm-joy'), knob = $('hm-knob');
  if (!zone || !joy || !knob) return;
  const MAX = () => Math.max(46, joy.clientWidth * 0.34);
  let id = null;
  const place = (x, y) => {
    joy.style.left = `${x}px`; joy.style.top = `${y}px`;
  };
  const move = (x, y) => {
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = x - cx, dy = y - cy;
    const max = MAX(), len = Math.hypot(dx, dy);
    if (len > max) { dx *= max / len; dy *= max / len; }
    S.joy.x = dx / max; S.joy.y = -dy / max;
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    joy.classList.toggle('sprint', Math.hypot(S.joy.x, S.joy.y) > 0.9);
  };
  const down = (e) => {
    if (id !== null) return;
    if (S.modes?.arcadeOpen || S.modes?.hubOpen) return;
    id = e.pointerId; S.joy.id = id;
    $('hm-joy-ghost')?.classList.add('gone');
    place(e.clientX, e.clientY);
    joy.classList.add('on');
    try { zone.setPointerCapture(id); } catch (err) { }
    move(e.clientX, e.clientY);
    if (S.sit) setSit(false);
    e.preventDefault(); e.stopPropagation();
  };
  const up = (e) => {
    if (id === null || (e && e.pointerId !== id)) return;
    id = null; S.joy.id = null; S.joy.x = S.joy.y = 0;
    knob.style.transform = 'translate3d(0,0,0)';
    joy.classList.remove('on', 'sprint');
    try { zone.releasePointerCapture(e.pointerId); } catch (err) { }
  };
  zone.addEventListener('pointerdown', down);
  zone.addEventListener('pointermove', (e) => { if (id === e.pointerId) { move(e.clientX, e.clientY); e.preventDefault(); } });
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', up);
  zone.addEventListener('lostpointercapture', up);
  const resetJoy = () => { if (id !== null) { id = null; S.joy.id = null; S.joy.x = S.joy.y = 0; knob.style.transform = 'translate3d(0,0,0)'; joy.classList.remove('on', 'sprint'); } };
  window.addEventListener('blur', resetJoy);
  document.addEventListener('visibilitychange', resetJoy);
  addEventListener('pointerup', (e) => { if (e.pointerId === id) up(e); });
  addEventListener('pointercancel', (e) => { if (e.pointerId === id) up(e); });
}

/* ───────────────────────── 위 절반: 시선 끌기 · 톡 눌러 적 조준 ───────────────────────── */
function bindLookPad() {
  const pad = document.createElement('div');
  pad.id = 'hm-lookpad';
  // 위 절반만 받아요 — 아래 절반은 이동(hm-touch)이에요.
  pad.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:50%;z-index:5;touch-action:none;pointer-events:auto;';
  document.body.insertBefore(pad, $('hm'));
  let id = null, x = 0, y = 0, downAt = 0, moved = 0;
  pad.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    if (S.modes?.arcadeOpen || S.modes?.hubOpen) return;
    if (S.camAutoTried === false) { S.camAutoTried = true; }
    id = e.pointerId; x = e.clientX; y = e.clientY; downAt = now(); moved = 0;
    S.look.id = id;
    try { pad.setPointerCapture(e.pointerId); } catch (err) { }
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x, dy = e.clientY - y;
    S.look.dx += dx; S.look.dy += dy;
    moved += Math.abs(dx) + Math.abs(dy);
    x = e.clientX; y = e.clientY;
  });
  const up = (e) => {
    if (e.pointerId !== id) return;
    const held = now() - downAt;
    id = null; S.look.id = null;
    if (moved < 14 && held < 340) tapAim(e.clientX, e.clientY);
  };
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
}

/** 톡 누른 자리에 적이 있으면 자동 조준을 붙이고, 없으면 그 방향으로 시전해요. */
function tapAim(cx, cy) {
  const foe = pickFoeAt(cx, cy);
  if (foe) {
    lockOn(foe, true);
    return;
  }
  // 빈 곳: 잡고 있던 자동 조준을 풀고, 예전처럼 누른 방향으로 한 번 쏴요
  if (S.lock) { S.lock = null; paintLockBadge(); }
  tapCast(cx, cy);
}

/** 손가락 아래(화면 좌표)에서 가장 가까운 적을 찾아요 — 크기·거리에 맞춰 여유 반경을 줘요. */
function pickFoeAt(cx, cy) {
  const lab = S.lab; if (!lab || !S.realms) return null;
  let list = [];
  try { list = S.realms.foes?.() || []; } catch (e) { return null; }
  const cam = lab.camera; if (!cam) return null;
  let best = null, bs = 1e9;
  for (const f of list) {
    if (!projectPoint(f.x, f.y, f.z)) continue;
    const sx = S.proj.x, sy = S.proj.y;
    if (sx < -60 || sx > innerWidth + 60 || sy < -60 || sy > innerHeight + 60) continue;
    const dx = f.x - cam.position.x, dy = f.y - cam.position.y, dz = f.z - cam.position.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    // 1m 키의 적이 화면에서 차지하는 반높이 ≈ 600/dist px — 손가락 여유를 넉넉히 더해요
    const r = clamp(760 / dist, 34, 96) * (f.boss ? 1.25 : 1);
    const d = Math.hypot(sx - cx, sy - cy);
    if (d > r) continue;
    if (d / r < bs) { bs = d / r; best = f; }
  }
  return best && { ...best, d: Math.hypot(best.x - cx, best.z - cy) };
}

/** 적에게 자동 조준을 붙여요(같은 적을 다시 누르면 풀려요). fire()·합체기·블랙홀이 모두 이걸 써요. */
function lockOn(foe, castNow) {
  if (!foe) return false;
  const nowT = now();
  if (S.lock && S.lock.id === foe.id && nowT - (S.lock.at || 0) < 1200) {
    // 같은 적을 두 번 톡 → 조준 해제
    S.lock = null; paintLockBadge();
    combo('🎯 자동 조준 해제', '', 900); buzz(8);
    return false;
  }
  S.lock = {
    id: foe.id, kind: foe.kind, name: foe.nm || (foe.boss ? '보스' : '적'),
    x: foe.x, y: foe.y, z: foe.z, hp: foe.hp, max: foe.max, size: foe.size || 1,
    boss: !!foe.boss, d: foe.d || 0, at: nowT,
  };
  paintLockBadge();
  combo(`🎯 ${S.lock.name} 자동 조준`, '스킬이 이 적을 향해 날아가요', 1400);
  buzz([12, 26, 12]); Sfx.chime();
  log(`자동 조준 · ${S.lock.name}`);
  if (castNow) {
    // 누르자마자 한 번 — 지금 장전된 스킬로 바로 쏴요
    try {
      if (!anyCharge()) {
        const slot = S.slot | 0, sp = spellOf(slot);
        if (cdLeft(slot) <= 0.09) {
          S.cool[slot] = now() + cdMs(slot) * 0.55;   // 톡 조준은 쿨을 조금만 써요
          const cam0 = S.lab?.camera;
          if (cam0) {
            const dx = foe.x - cam0.position.x, dy = foe.y - cam0.position.y, dz = foe.z - cam0.position.z;
            const l = Math.hypot(dx, dy, dz) || 1;
            S.dir.set(dx / l, dy / l, dz / l);
          }
          S.lastCastAt = now();
          fxFire(0.35, S.range, sp.key);
          fireAtLock(0.3);
        }
      }
    } catch (e) { errLog(e); }
  }
  return true;
}

/** 락온 표시(#hm-target)에 '자동 조준' 표시를 붙여요 */
function paintLockBadge() {
  const el = $('hm-target');
  if (el) el.classList.toggle('lock', !!S.lock);
  paintTarget();
}

/** 락온한 적의 지금 위치를 찾아요 (없으면 null) */
function lockFoeNow() {
  if (!S.lock) return null;
  let list = [];
  try { list = S.realms?.foes?.() || []; } catch (e) { return null; }
  const f = list.find((q) => q.id === S.lock.id);
  if (!f) { S.lock = null; paintLockBadge(); return null; }
  S.lock.x = f.x; S.lock.y = f.y; S.lock.z = f.z; S.lock.hp = f.hp; S.lock.max = f.max; S.lock.size = f.size;
  return f;
}

/** 락온한 적에게 짧게 한 발 (톡 조준) */
function fireAtLock(power) {
  const lab = S.lab; if (!lab || !S.lock) return;
  const cam = lab.camera, t = S.lock;
  const dx = t.x - cam.position.x, dy = t.y - cam.position.y, dz = t.z - cam.position.z;
  const l = Math.hypot(dx, dy, dz) || 1;
  const sp = spellOf(S.slot | 0);
  const dmg = (10 + power * 26) * (sp.dmg || 1) * (S.realms?.atkMul || 1) * (S.v120?.dmgMul || 1);
  if (sp.base === 'singularity') { try { S.v120?.castBlackHole(power + 0.4, S.range, { x: t.x, y: t.y, z: t.z }); } catch (e) { } return; }
  try {
    S.realms?.cast({
      x: cam.position.x + (dx / l) * 1.1, y: cam.position.y + (dy / l) * 1.1, z: cam.position.z + (dz / l) * 1.1,
      dx: dx / l, dy: dy / l, dz: dz / l, power, range: Math.max(S.range, 12), dmg, skill: sp.key, color: sp.col,
      target: { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z, name: t.name, hp: t.hp, max: t.max, size: t.size },
    });
  } catch (e) { errLog(e); }
}

/* ───────────────────────── 캐릭터 · 시점 ───────────────────────── */
/** 빈 곳을 톡 — 누른 자리로 시선을 옮겨 그 방향으로 한 번 시전해요(예전과 같은 손맛). */
function tapCast(cx, cy) {
  const lab = S.lab; if (!lab) return;
  const cam = lab.camera, w = lab.walker;
  const fovY = (cam.fov * Math.PI) / 180;
  const nx = (cx / innerWidth) * 2 - 1, ny = -((cy / innerHeight) * 2 - 1);
  const halfX = Math.atan(Math.tan(fovY / 2) * cam.aspect);
  w.yaw += -nx * halfX;
  w.pitch = clamp(w.pitch - ny * fovY * 0.5, -1.5, 1.5);
  S.manualAt = now();
  selectSpell(S.slot);
  S.castHold = true; S.capOn = true;
  S.charge = { side: 'touch', slot: S.slot, at: now() - 300, power: 0.3, range: S.range };
  S.lastCastAt = now();
  setTimeout(() => {
    if (S.charge && S.charge.side === 'touch') {
      const c = S.charge; S.charge = null; S.castHold = false; S.releaseFrames = 3;
      try { fxFire(c.power, S.range, SPELLS[S.slots[S.slot]].key); } catch (e) { }
    }
  }, 120);
}
async function setChar(key, opts) {
  if (!CHAR_KR[key]) return;
  if (key === S.charKey && S.chars?.state?.ready) return;
  S.charKey = key;
  try { localStorage.setItem(LS.char, key); } catch (e) { }
  document.querySelectorAll('#hm-menu [data-mode^="char:"]').forEach((b) => b.classList.toggle('on', b.dataset.mode === 'char:' + key));
  if (key === 'wizard') {
    S.chars?.hide();
    S.charThird = false;
    try { S.lab?.view(null); S.ilSet = false; } catch (e) { }
    toast('🧙 마법사 · 1인칭으로 돌아왔어요', 1500);
    log('캐릭터 · 마법사(1인칭)');
    return;
  }
  if (!opts || !opts.silent) toast(`${CHAR_KR[key]} 불러오는 중…`, 1600);
  const ok = await S.chars?.select(key);
  S.charThird = !!ok;
  if (!ok) { toast(`${CHAR_KR[key]}를 못 불러와 1인칭으로 놀아요`, 2600); log('VRM 불러오기 실패'); }
  else { toast(`${CHAR_KR[key]}와 함께 초원으로`, 1400); log(`캐릭터 · ${CHAR_KR[key]} (3인칭)`); }
  // v1.4.2 — 자동(부팅) 로딩일 때는 설정 서랍을 건드리지 않아요. 모델이 늦게 도착했다고
  //   보고 있던 설정칸(손동작 가이드 등)이 저절로 닫히면 안 되니까요.
  if (!opts || !opts.silent) { S.menu = false; $('hm-menu')?.classList.remove('on'); $('hm-menu-btn')?.classList.remove('on'); }
}

/* v1.4.2 — 캐릭터 VRM 로딩 예약: 첫 몇 프레임이 그려지고 화면이 한숨 돌린 뒤에 시작해요. */
function scheduleCharLoad() {
  if (S.charKey === 'wizard') return;
  const idle = (fn, ms) => {
    try { if (typeof requestIdleCallback === 'function') return requestIdleCallback(fn, { timeout: ms || 2600 }); } catch (e) { }
    return setTimeout(fn, 600);
  };
  const waitFrames = (n) => {
    if (S.disposed) return;
    if ((S.frames || 0) < n) { setTimeout(() => waitFrames(n), 220); return; }
    // 첫 그림 + 1.6초 뒤, 브라우저가 한가한 순간에 시작 (그 사이 손·이동은 이미 돌아가요)
    setTimeout(() => idle(() => { if (!S.disposed) setChar(S.charKey, { silent: true }); }, 3000), 1600);
  };
  waitFrames(3);
}

function toggleView() {
  if (S.charKey === 'wizard' || !S.chars?.state?.ready) { toast('☁️ 구름·💧 워터를 고르면 1인칭/3인칭을 바꿀 수 있어요', 1700); return; }
  S.charThird = !S.charThird;
  if (!S.charThird) { try { S.lab?.view(null); S.ilSet = false; } catch (e) { } }
  toast(S.charThird ? '🎥 3인칭 · 캐릭터가 보여요' : '🎥 1인칭 · 내 눈으로', 1200);
  log(S.charThird ? '시점 · 3인칭' : '시점 · 1인칭');
}

/* ───────────────────────── 전체화면 · 나가기 · 장 안내 ───────────────────────── */
function toggleFull() {
  try {
    if (!document.fullscreenElement) {
      const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      if (p?.catch) p.catch(() => toast('이미 화면을 꽉 채우고 있어요', 1400));
    } else document.exitFullscreen?.();
  } catch (e) { toast('전체화면을 켜지 못했어요', 1400); }
  // 앱 안(iframe)에서는 부모에게도 알려요
  setTimeout(() => {
    if (!document.fullscreenElement) { try { window.parent?.postMessage({ grumSword: 'full' }, '*'); } catch (e) { } }
  }, 260);
}
function askInstall() {
  const p = window.__swordInstall;
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  if (standalone) { toast('📲 이미 홈 화면 앱으로 열려 있어요', 1900); return; }
  if (p && typeof p.prompt === 'function') {
    try {
      p.prompt();
      p.userChoice?.then?.(() => { window.__swordInstall = null; }).catch?.(() => { });
      return;
    } catch (e) { }
  }
  if (window.parent && window.parent !== window) { toast('구름 앱 안에서는 설치 대신 이 주소를 브라우저로 열어 주세요', 2600); return; }
  toast('브라우저 오른쪽 위 ⋮ → "홈 화면에 추가"를 누르면 앱처럼 설치돼요', 3600);
}

function quitWorld() {
  if (window.parent && window.parent !== window) {
    try { window.parent.postMessage({ grumSword: 'close' }, '*'); } catch (e) { }
    toast('소드 월드를 닫아요', 900);
    return;
  }
  // 단독 URL(구름 앱 밖): 카메라·WebGL을 놓고, 다시 시작할 수 있는 막을 보여 줘요
  try { S.cam ? stopCam() : null; } catch (e) { }
  const end = document.createElement('div');
  end.id = 'hm-end';
  end.style.cssText = 'position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 45%, rgba(20,14,38,.92), rgba(8,5,18,.97));color:#f6ead0;font-family:\'Malgun Gothic\',system-ui,sans-serif;text-align:center';
  end.innerHTML = '<div><div style="font-size:24px;margin-bottom:6px">⚔️</div><b style="font-family:Palatino Linotype,Georgia,serif;font-size:15px;letter-spacing:.3em">소드 월드</b>' +
    '<p style="font-size:12px;opacity:.75;margin:10px 0 16px">여기서 잠시 쉬었어요.</p>' +
    '<button id="hm-again" style="all:unset;padding:9px 24px;border-radius:999px;background:rgba(255,214,140,.18);box-shadow:inset 0 0 0 1px rgba(255,236,190,.7);color:#fff3d2;font-size:12px;cursor:pointer">다시 시작</button></div>';
  document.body.appendChild(end);
  end.querySelector('#hm-again').addEventListener('click', () => location.reload());
  toast('단독 실행 중 · 다시 시작을 누르면 처음부터 열려요', 2600);
}
function tellStory() {
  const st = S.village?.story;
  if (!st) return;
  combo(`📜 ${st.ch}`, `${st.goal} · ${st.got}/${st.need}${st.cycle ? ` · ${st.cycle + 1}바퀴` : ''}`, 2600);
  toast('마을 입구 → 다리 → 광장 → 변두리 초소 → 유적 순서로 이어져요', 2800);
}

/* ───────────────────────── 검은 화면·일시정지 막이 ───────────────────────── */
// 게임은 창 포커스가 빠지거나 가시성이 바뀌면 스스로 일시정지하고 어두운 메뉴를 띄워요.
// 폰에서는 카메라 권한 창·앱 전환만으로도 그 일이 생겨 '검은 화면'이 됐어요. 그래서 그 문은 아예 닫아 둬요.
function hookPause() {
  const lab = S.lab;
  try {
    const cv = lab.renderer.domElement;
    cv.requestPointerLock = () => { };
    lab.input.lockable = false;
  } catch (e) { }
  // 게임 루프는 어떤 경우에도 멈추지 않게: null 로 끄려 하면 마지막 함수를 다시 넣어요
  try {
    const r = lab.renderer;
    if (r && !r.__swordLoop) {
      const raw = r.setAnimationLoop.bind(r);
      let last = null;
      r.__lastLoop = null;
      r.setAnimationLoop = (fn) => { if (fn) { last = fn; r.__lastLoop = fn; } raw(fn || last); };
      r.__swordLoop = true;
    }
  } catch (e) { }
  // 원본 메뉴·안내가 혹시 떠도 숨겨요
  const sweep = () => {
    if (S.disposed) return;
    document.querySelectorAll('body > div, #pause, #grab, #seek, #cut-tip').forEach((el) => {
      if (!el || el.id === 'hm' || el.id === 'view' || el.id === 'hm-lookpad') return;
      const t = el.textContent || '';
      if (el.id === 'pause' || el.id === 'grab' || el.id === 'seek' || el.id === 'cut-tip' || /Leave to the title|Click to carry on|화면을 눌러 계속/.test(t)) {
        el.style.display = 'none';
        el.hidden = true;
      }
    });
  };
  sweep();
  setInterval(sweep, 1200);
  // 화면이 돌아오면 후처리 판 크기를 다시 맞춰요 (검은 화면 예방)
  document.onvisibilitychange = () => { if (!document.hidden) resumeVisuals(); };
  window.addEventListener('focus', () => resumeVisuals());
  // WebGL 컨텍스트를 잃으면 이어 그리기를 준비
  try {
    const cv = lab.renderer.domElement;
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); log('화면 다시 붙이는 중…'); });
    cv.addEventListener('webglcontextrestored', () => { try { applyQuality(true); } catch (e) { } resumeVisuals(); log('화면 복구'); });
  } catch (e) { }
}
function resumeVisuals() {
  try {
    window.dispatchEvent(new Event('resize'));
    postFit();
    const r = S.lab?.renderer;
    if (r?.__lastLoop) r.setAnimationLoop(r.__lastLoop);
  } catch (e) { }
}
/* 후처리 판 크기는 '캔버스 크기가 실제로 바뀌었을 때만' 다시 잡아요 (불필요한 재할당·검은 화면 방지) */
let postW = 0, postH = 0;
function postFit(force) {
  const c = S.lab?.renderer?.domElement; if (!c) return;
  if (!S.lab?.post) return;
  if (!force && c.width === postW && c.height === postH) return;
  postW = c.width; postH = c.height;
  try { S.lab.post.resize?.(); } catch (e) { }
}

/* ───────────────────────── 하늘: 까메진 덩어리 방지 ─────────────────────────
   게임의 하늘은 반지름 3000짜리 구예요. 성능 때문에 카메라 far 를 2200까지 줄이면
   그 구가 화면 밖으로 잘려 하늘이 통째로 사라지고, 후처리 바탕의 어두운 색이 덩어리처럼 덮였어요.
   그래서 far 가 줄면 하늘 구도 같이 줄여서 늘 화면 안에 있게 해요. */
function hookSky() {
  try {
    S.lab.scene.traverse((o) => {
      if (S.sky) return;
      const r = o.geometry?.parameters?.radius;
      if (o.isMesh && o.material?.type === 'ShaderMaterial' && /Sphere/.test(o.geometry?.type || '') && r >= 1000) {
        S.sky = o; S.skyRad = r;
      }
    });
    if (S.sky) { S.sky.frustumCulled = false; S.sky.renderOrder = -10; }
  } catch (e) { }
}
function fitSky() {
  if (!S.sky) return;
  const far = S.lab?.camera?.far || 6000;
  const k = Math.min(1, (far * 0.9) / (S.skyRad || 3000));
  S.sky.scale.setScalar(k);
  S.sky.frustumCulled = false;
}

/* ───────────────────────── 날씨 ───────────────────────── */
const WK = { clear: '맑음', sunset: '노을', rain: '비', fog: '안개', night: '밤' };
const WEATHER = {
  clear: { zen: 0x2f79e6, hor: 0xb9e2ff, cloud: 0xfffaf0, mid: 0xf6e4ee, shade: 0x9fb4ea, hemi: [0xdcefff, 0x6d7f4e, 1.3], dir: [0xfff2dc, 0.5], fog: 0 },
  sunset: { zen: 0x2a3f8a, hor: 0xffb27a, cloud: 0xffd8b0, mid: 0xffb090, shade: 0x8a6aa0, hemi: [0xffd7b0, 0x6b5a45, 1.15], dir: [0xffb070, 0.85], fog: 0.04 },
  rain: { zen: 0x3a4a66, hor: 0x9fb0c2, cloud: 0xcfd8e0, mid: 0xb8c2cc, shade: 0x6f7a88, hemi: [0xb8c8d8, 0x4a5248, 1.0], dir: [0xdfe8f0, 0.35], fog: 0.2 },
  fog: { zen: 0x8fa2b4, hor: 0xd8e2ea, cloud: 0xeef4f8, mid: 0xdbe4ea, shade: 0xa8b6c2, hemi: [0xe8f0f6, 0x6a7462, 1.1], dir: [0xffffff, 0.45], fog: 0.32 },
  night: { zen: 0x070d26, hor: 0x28385c, cloud: 0x8a98b8, mid: 0x5a6888, shade: 0x2a3450, hemi: [0x6a86c0, 0x22282e, 0.6], dir: [0xb0c8ff, 0.22], fog: 0.08 },
};
function setWeather(k, quiet) {
  if (!WK[k]) k = 'clear';
  S.weather = k;
  const w = WEATHER[k];
  try {
    const u = S.sky?.material?.uniforms;
    if (u) {
      u.uZenith?.value?.setHex?.(w.zen);
      u.uHorizon?.value?.setHex?.(w.hor);
      u.uCloud?.value?.setHex?.(w.cloud);
      if (u.uCloud?.value?.multiplyScalar) u.uCloud.value.multiplyScalar(1.45);
      u.uCloudMid?.value?.setHex?.(w.mid);
      u.uCloudShade?.value?.setHex?.(w.shade);
    }
  } catch (e) { }
  try {
    const [hemi, fill] = S.lights || [];
    if (hemi) { hemi.color.setHex(w.hemi[0]); hemi.groundColor.setHex(w.hemi[1]); hemi.intensity = w.hemi[2]; }
    if (fill) { fill.color.setHex(w.dir[0]); fill.intensity = w.dir[1]; }
    if (S.lab?.renderer) S.lab.renderer.toneMappingExposure = 1;
  } catch (e) { }
  // 안개는 화면 앞에 얇은 막으로 (셰이더 다시 컴파일 없이)
  let mist = $('hm-mist');
  if (!mist) {
    mist = document.createElement('div'); mist.id = 'hm-mist';
    mist.style.cssText = 'position:absolute;inset:0;pointer-events:none;transition:opacity .8s;background:radial-gradient(ellipse at 50% 55%, rgba(226,238,246,0) 42%, rgba(226,238,246,0.34) 100%)';
    $('hm')?.appendChild(mist);
  }
  if (mist) mist.style.opacity = String(w.fog * (k === 'rain' ? 0.9 : 1));
  if (k === 'rain') startRain(); else stopRain();
  if (k === 'night') startStars(); else stopStars();
  const lbl = $('hm-w-label'); if (lbl) lbl.textContent = WK[k];
  try { localStorage.setItem('sword.weather', k); } catch (e) { }
  if (!quiet) { toast(`${k === 'rain' ? '🌧️' : k === 'fog' ? '🌫️' : k === 'night' ? '🌙' : k === 'sunset' ? '🌇' : '🌤️'} 날씨 · ${WK[k]}`, 1200); log(`날씨 · ${WK[k]}`); }
}
function cycleWeather() {
  const order = ['clear', 'sunset', 'rain', 'fog', 'night'];
  setWeather(order[(order.indexOf(S.weather) + 1) % order.length]);
  S.weatherAuto = false;
}
function startRain() {
  if (S.rain || !S.lab) return;
  const cam = S.lab.camera.position;
  const N = 380, pos = new Float32Array(N * 3), vel = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = cam.x + (Math.random() - 0.5) * 34;
    pos[i * 3 + 1] = cam.y + Math.random() * 18;
    pos[i * 3 + 2] = cam.z + (Math.random() - 0.5) * 34;
    vel[i] = 11 + Math.random() * 7;
  }
  const g = new S.THREE.BufferGeometry();
  g.setAttribute('position', new S.THREE.BufferAttribute(pos, 3));
  const m = new S.THREE.PointsMaterial({ color: 0xbcd6ee, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false });
  const pts = new S.THREE.Points(g, m);
  pts.frustumCulled = false;
  S.lab.scene.add(pts);
  S.rain = { pts, vel, N };
}
function stopRain() { if (!S.rain) return; try { S.lab.scene.remove(S.rain.pts); S.rain.pts.geometry.dispose(); S.rain.pts.material.dispose(); } catch (e) { } S.rain = null; }
function startStars() {
  if (S.stars || !S.lab) return;
  const N = 160, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * TAU, e = 0.15 + Math.random() * 1.1, r = 2200;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  const g = new S.THREE.BufferGeometry(); g.setAttribute('position', new S.THREE.BufferAttribute(pos, 3));
  const pts = new S.THREE.Points(g, new S.THREE.PointsMaterial({ color: 0xe8f0ff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false }));
  pts.frustumCulled = false;
  S.lab.scene.add(pts); S.stars = pts;
}
function stopStars() { if (!S.stars) return; try { S.lab.scene.remove(S.stars); S.stars.geometry.dispose(); S.stars.material.dispose(); } catch (e) { } S.stars = null; }
function updateRain(dt) {
  if (!S.rain) return;
  const { pts, vel, N } = S.rain;
  const arr = pts.geometry.attributes.position.array;
  const cam = S.lab.camera.position;
  for (let i = 0; i < N; i++) {
    const x = arr[i * 3], z = arr[i * 3 + 2];
    let y = arr[i * 3 + 1] - vel[i] * dt;
    // 카메라에서 너무 멀어졌으면 다시 주변으로
    if (y < cam.y - 4 || Math.abs(x - cam.x) > 20 || Math.abs(z - cam.z) > 20) {
      y = cam.y + 12 + Math.random() * 6;
      arr[i * 3] = cam.x + (Math.random() - 0.5) * 32;
      arr[i * 3 + 2] = cam.z + (Math.random() - 0.5) * 32;
    }
    arr[i * 3 + 1] = y;
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

/* ───────────────────────── 얼굴·머리 시선 ─────────────────────────
   FaceDetector 는 안드로이드 WebView 에 없어서 늘 꺼져 있었어요. 손과 같은 CDN(@mediapipe/tasks-vision
   0.10.14)의 FaceLandmarker 를 일꾼(Worker)에서 100ms 에 한 번만 돌려, 모든 WebView 에서 실제로 따라가게 했어요.
   머리 방향은 코끝이 두 눈 중점에서 벗어난 정도로 재고, 2초 스캔에서 잰 기준 자세를 빼서 쓰기 때문에 기기·얼굴마다 달라도 맞아요. */
function faceBackend(on) {
  if (on) {
    if (S.workerReady && S.worker) { try { S.worker.postMessage({ t: 'face', on: true }); return 'worker'; } catch (e) { } }
    startMainFace();
    return 'main';
  }
  if (S.worker) { try { S.worker.postMessage({ t: 'face', on: false }); } catch (e) { } }
  if (S.face.main) {
    try { S.face.det?.close?.(); } catch (e) { }
    S.face.det = null; S.face.main = false; S.face.ready = false;
  }
  return 'off';
}

async function startMainFace() {
  if (S.face.det) return true;
  try {
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const mp = await import(MP + '/vision_bundle.mjs');
    const files = await mp.FilesetResolver.forVisionTasks(MP + '/wasm');
    const opt = { baseOptions: { modelAssetPath: FACE_MODEL, delegate: /Android/i.test(navigator.userAgent) ? 'CPU' : 'GPU' }, runningMode: 'VIDEO', numFaces: 1 };
    try { S.face.det = await mp.FaceLandmarker.createFromOptions(files, opt); }
    catch (e) { opt.baseOptions.delegate = opt.baseOptions.delegate === 'GPU' ? 'CPU' : 'GPU'; S.face.det = await mp.FaceLandmarker.createFromOptions(files, opt); }
    S.face.main = true; S.face.ready = true; S.face.bad = false;
    return true;
  } catch (e) { S.face.bad = true; errLog(e); return false; }
}

function startFace(quiet) {
  if (S.face.on) return true;
  if (!S.cam) { if (!quiet) toast('먼저 카메라(📷)를 켜 주세요', 1700); return false; }
  S.face.on = true; S.face.miss = 0; S.face.yaw = 0; S.face.pitch = 0; S.face.ay = 0; S.face.ap = 0;
  faceBackend(true);
  const lbl = $('hm-face-label'); if (lbl) lbl.textContent = '얼굴 켬';
  document.querySelector('#hm-menu [data-mode="face"]')?.classList.add('on');
  if (!quiet) {
    toast(S.face.bad ? '👁️ 얼굴 모델을 못 불러왔어요 · 🤙 손 시선을 써 주세요' : '👁️ 얼굴 시선 · 고개를 돌리면 시야가 따라가요', 2300);
    log('얼굴 시선 켬');
  }
  return true;
}
function stopFace() {
  S.face.on = false; S.face.yaw = 0; S.face.pitch = 0; S.face.ay = 0; S.face.ap = 0;
  faceBackend(false);
  const lbl = $('hm-face-label'); if (lbl) lbl.textContent = '얼굴 끔';
  document.querySelector('#hm-menu [data-mode="face"]')?.classList.remove('on');
  log('얼굴 시선 끔');
}
function toggleFace() { if (S.face.on) stopFace(); else startFace(); }

/** 일꾼(또는 본체)에서 온 얼굴 한 장 — 거울 좌표로 바꾸고, 스캔·시선에 나눠 써요.
    거리와 무관하게 만들려고 두 신호를 합쳐요:
      ① 코끝이 두 눈 중점에서 벗어난 정도 ÷ 눈 거리
      ② 두 눈 중점이 얼굴 바운딩박스 중심에서 벗어난 정도 ÷ 얼굴 폭(높이)
    작은 얼굴(패드 거치대·멀리서)에서도 ②가 좌우를 살려 주고, ①이 미세한 고개 돌림을 잡아 줘요. */
function onFace(d) {
  if (!d) return;
  const f = S.face;
  if (!d.seen) {
    f.miss = (f.miss || 0) + 1;
    if (f.miss > 14) { f.yaw *= 0.88; f.pitch *= 0.88; }
    return;
  }
  f.miss = 0;
  // 두 신호를 하나로 (0.62 : 0.95 — 바운딩박스 신호가 작은 얼굴에서 더 안정적이에요)
  const ySig = (Number.isFinite(d.yaw) ? d.yaw : 0) * 0.62 + (Number.isFinite(d.yaw2) ? d.yaw2 : 0) * 0.95;
  const pSig = (Number.isFinite(d.pitch) ? d.pitch : 0) * 0.62 + (Number.isFinite(d.pitch2) ? d.pitch2 : 0) * 0.9;
  const cx = 1 - d.x, cy = d.y;
  if (Number.isFinite(d.w)) f.w = d.w;
  if (Number.isFinite(d.h)) f.h = d.h;
  if (S.cal.scanning) {
    S.cal.fN++; S.cal.fx += (cx - S.cal.fx) / S.cal.fN; S.cal.fy += (cy - S.cal.fy) / S.cal.fN;
    S.cal.fw = d.w; S.cal.fh = d.h;
    S.cal.yaw0 += (ySig - S.cal.yaw0) / S.cal.fN; S.cal.pitch0 += (pSig - S.cal.pitch0) / S.cal.fN;
  }
  if (!f.on) return;
  const n0 = S.cal.n0;
  if (!f.neutral) f.neutral = { x: cx, y: cy, yaw: ySig, p: pSig };
  else {
    // 기준 자세는 아주 천천히만 따라가요(고개를 돌린 것과 '원래 자세'를 구분)
    const drift = f.miss ? 0.004 : 0.0022;
    f.neutral.x = lerp(f.neutral.x, cx, drift); f.neutral.y = lerp(f.neutral.y, cy, drift);
    f.neutral.yaw = lerp(f.neutral.yaw, ySig, drift * 1.2); f.neutral.p = lerp(f.neutral.p, pSig, drift * 1.2);
  }
  const by = Number.isFinite(n0?.yaw) ? n0.yaw : f.neutral.yaw;
  const bp = Number.isFinite(n0?.pitch) ? n0.pitch : f.neutral.p;
  // 감도: 살짝만 돌려도 따라가게 크게. 데드존은 아주 작게.
  let yawW = clamp(-(ySig - by) * 2.9, -0.95, 0.95);
  let pitchW = clamp((pSig - bp) * 2.7, -0.52, 0.52);
  // 고개를 숙이면 좌우 측정이 눌리므로 그만큼 보정해요(한 축만 도는 증상 방지)
  yawW /= Math.max(0.62, Math.cos(pitchW));
  if (Math.abs(yawW) < 0.004) yawW = 0;
  if (Math.abs(pitchW) < 0.004) pitchW = 0;
  // EMA 스무딩(떨림만 억제, 반응은 빠르게)
  const alpha = clamp((now() - (f.lastMsg || 0)) / 90, 0.35, 0.62);
  f.lastMsg = now();
  f.yaw += (yawW - f.yaw) * alpha;
  f.pitch += (pitchW - f.pitch) * alpha;
  f.seen = now();
}

/* 얼굴 전용 그림 흐름 — 손 추론이 바쁘거나 15fps로 느려도 얼굴은 따로 9~12fps로 계속 봐요.
   (초경량에서도 얼굴이 멈추거나 한 축만 돌지 않게 하는 핵심) */
let lastFaceImg = 0;
function faceStream() {
  if (!(S.face.on || S.cal.scanning)) return;
  if (!S.workerReady || !S.worker) return;
  const v = S.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  const t = now();
  if (t - lastFaceImg < (S.ultra ? 112 : 84)) return;
  lastFaceImg = t;
  createImageBitmap(v, { resizeWidth: 256, resizeHeight: 192, resizeQuality: 'low' })
    .then((bmp) => { if (S.worker) S.worker.postMessage({ t: 'faceimg', bmp, ts: t }, [bmp]); else bmp.close?.(); })
    .catch(() => { });
}

/** 손 인식이 없어 본체에서 얼굴을 볼 때만 (일꾼이 있으면 일꾼이 해요) */
function faceTick() {
  const f = S.face;
  if (!S.face.main || !f.det || !S.video || S.video.readyState < 2) return;
  const t = now(); if (t - f.at < 110) return;
  f.at = t;
  if (!f.cv) { f.cv = document.createElement('canvas'); f.cv.width = 256; f.cv.height = 192; }
  const c = f.cv, g = c.getContext('2d');
  try { g.drawImage(S.video, 0, 0, c.width, c.height); } catch (e) { return; }
  try {
    const r = f.det.detectForVideo(c, t);
    const lm = r?.faceLandmarks?.[0];
    if (!lm || lm.length < 400) return onFace({ seen: false });
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (let i = 0; i < lm.length; i++) { const q = lm[i]; if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; }
    const L = lm[33], R = lm[263], N = lm[1];
    const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2;
    const eye = Math.hypot(R.x - L.x, R.y - L.y) || 0.001;
    const bw = Math.max(0.001, maxX - minX), bh = Math.max(0.001, maxY - minY);
    onFace({
      seen: true, x: (minX + maxX) / 2, y: (minY + maxY) / 2, w: bw, h: bh, eye,
      yaw: (N.x - mx) / eye, pitch: (N.y - my) / eye,
      yaw2: ((mx - (minX + maxX) / 2) / bw) * 2, pitch2: ((my - (minY + maxY) / 2) / bh) * 2,
    });
  } catch (e) { }
}

/* ───────────────────────── 2초 정밀 스캔(캘리브레이션) ─────────────────────────
   사용자의 기준 얼굴 위치·기준 손 크기를 재서 저장해요. 원치 않으면 건너뛸 수 있어요. */
function beginScan(force) {
  if (!S.cam) { if (force) toast('카메라를 켜야 정밀 스캔을 할 수 있어요', 1900); return; }
  const c = S.cal;
  if (c.n0) { c.fx = c.n0.x; c.fy = c.n0.y; } else { c.fx = 0.5; c.fy = 0.42; }
  c.fN = 0; c.hN = 0; c.hSum = 0; c.fw = 0; c.yaw0 = 0; c.pitch0 = 0;
  c.scanning = true; c.endAt = now() + 2000;
  if (!S.face.on) faceBackend(true);
  $('hm-scan')?.classList.add('on');
  paintScan();
  log('정밀 스캔 시작');
}
function paintScan() {
  const el = $('hm-scan'); if (!el) return;
  const c = S.cal;
  const k = clamp(1 - Math.max(0, c.endAt - now()) / 2000, 0, 1);
  el.style.setProperty('--p', k.toFixed(3));
  const pc = el.querySelector('.pct'); if (pc) pc.textContent = Math.round(k * 100) + '%';
  const fs = $('hm-scan-face');
  if (fs) {
    fs.textContent = c.fN >= 3 ? '✔ 측정됨' : (S.face.bad ? '— 모델 없음' : '… 측정 중');
    fs.className = c.fN >= 3 ? 'ok' : 'no';
  }
  const hs = $('hm-scan-hand');
  if (hs) {
    hs.textContent = c.hN >= 2 ? '✔ 측정됨' : '… 손을 보여 주세요';
    hs.className = c.hN >= 2 ? 'ok' : 'no';
  }
}
function finishScan(skipped) {
  const c = S.cal; if (!c.scanning) return;
  c.scanning = false;
  $('hm-scan')?.classList.remove('on');
  const faceOk = c.fN >= 3;
  const handOk = c.hN >= 2;
  if (handOk) {
    c.hand = c.hSum / c.hN;
    for (const s of ['Right', 'Left']) { const h = S.hands[s]; if (h) h.sizeRef = c.hand; }
  }
  if (faceOk) c.n0 = { x: c.fx, y: c.fy, yaw: c.yaw0, pitch: c.pitch0, w: c.fw };
  c.done = !!(faceOk || handOk);
  if (c.done) {
    try { localStorage.setItem(LS.cal, JSON.stringify({ x: c.fx, y: c.fy, yaw: c.yaw0, pitch: c.pitch0, w: c.fw, hand: c.hand, at: Date.now() })); } catch (e) { }
  }
  if (!S.face.on) faceBackend(false);
  if (c.done) {
    combo('🎯 정밀 스캔 완료', `${faceOk ? '얼굴 시선 ✔' : '얼굴 —'} · ${handOk ? '손 거리 ✔' : '손 —'}`, 2200);
    log('정밀 스캔 완료'); Sfx.chime();
  } else {
    toast(skipped ? '스캔을 건너뛰었어요 · 기본 감도로 놀아요' : '스캔에서 얼굴·손을 못 봤어요 · 설정에서 다시 해 보세요', 2100);
  }
  paintHands();
}

/* ───────────────────────── 🙏 두 손 기도(합장) ─────────────────────────
   두 손을 가슴 앞 가운데로 모으면 기가 모여요. 무거운 스킬 쿨타임이 빨리 줄고 다음 공격이 강해져요. */
function prayerPoint() {
  const w = S.lab?.walker;
  if (!w) return { x: 0, y: 1.2, z: 0 };
  return { x: w.feet.x + Math.sin(w.yaw) * 0.85, y: w.feet.y + 1.2, z: w.feet.z + Math.cos(w.yaw) * 0.85 };
}
function watchPrayer(t) {
  if (t - (S.prayer.chk || 0) < 90) return;
  S.prayer.chk = t;
  const R = S.hands.Right, L = S.hands.Left;
  const both = R.present && L.present && t - R.seenAt < 320 && t - L.seenAt < 320;
  const gap = both ? Math.hypot(R.sx - L.sx, R.sy - L.sy) : 1;
  const fists = R.shape === 'fist' && L.shape === 'fist';
  const ok = both && gap < 0.17 && !fists && !S.wardOn && !anyCharge();
  if (ok && !S.prayer.on) startPrayer(t);
  else if (S.prayer.on && (gap > 0.26 || !both || fists)) stopPrayer(true);
}
function startPrayer(t) {
  const p = S.prayer;
  p.on = true; p.k = 0; p.at = t; p.ptsAt = t;
  Sfx.chime(); buzz([8, 26, 10]);
  combo('🙏 기도 · 기 모으기', '무거운 스킬 쿨타임이 빨라져요', 1500);
  log('기도 시작');
  if (S.pet.g) petSay('기가 모이고 있어…', 1400, true);
}
function prayerTick(dt) {
  if (!S.prayer.on) return;
  const p = S.prayer;
  p.k = Math.min(1, p.k + dt * 0.55);
  // 무거운 스킬 쿨타임을 최대 3.2배로 당겨요 (끝나는 시각을 앞으로 옮겨요)
  const acc = (1 + 2.2 * p.k) * 1000;
  const t = now();
  for (let i = 0; i < 8; i++) {
    if (!S.cool[i] || S.cool[i] <= t) continue;
    const sp = spellOf(i);
    if (HEAVY[sp.key]) S.cool[i] = Math.max(t, S.cool[i] - dt * acc);
  }
  if (t - p.ptsAt > 1200) { p.ptsAt = t; addPts(1); Sfx.chime(); }
  S.boost = Math.min(0.5, S.boost + dt * 0.06);
  if (t - (p.guideAt || 0) > 160) {
    p.guideAt = t;
    const el = $('hm-guide');
    if (el) { el.textContent = `🙏 기도 · 기 ${Math.round(p.k * 100)}% · 다음 공격 +${Math.round(S.boost * 100)}%`; el.classList.add('on'); }
  }
}
function stopPrayer(quiet) {
  const p = S.prayer; if (!p.on) return;
  p.on = false;
  if (!quiet) { combo('🙏 기도 끝', `다음 공격 +${Math.round(S.boost * 100)}%`, 1200); buzz(8); }
  log('기도 끝');
}

/* ───────────────────────── 결계 타이밍 반사 ───────────────────────── */
function watchParry(t) {
  if (t - (S.parryChk || 0) < 70) return;
  S.parryChk = t;
  const inc = S.village?.incomingNow?.() || null;
  S.inc = inc;
  if (!inc) { S.parryReady = 0; return; }
  if (inc.eta < 0.85 && S.parryReady !== inc.id) {
    S.parryReady = inc.id;
    if (inc.eta > 0.3) Sfx.chime();
    if (S.pet.g && t - (S.pet.at || 0) > 2600) petSay('온다! 지금 결계!', 1200, true);
  }
  if (!S.wardOn) return;
  if (inc.eta > 0.45) return;
  if (t - (S.parryAt || 0) < 1000) return;
  if (t - (S.wardAt || 0) > 470) return;         // 결계를 편 지 0.47초 안에 닿아야 '완벽 반사'
  doParry(inc);
}
function doParry(inc) {
  if (!inc) return;
  S.parryAt = now(); S.parryN++;
  S.wardRipple = 1.8;
  try { S.village.blast(inc.x, inc.y, inc.z, 3.8, 2.8); } catch (e) { }
  try { S.village.repel(inc.x, inc.z, 7.5, 2.4); } catch (e) { }
  combo('⚡ 완벽 반사!', '결계가 공격을 되돌려 보냈어요', 1700);
  popAt(innerWidth / 2 - 26, innerHeight * 0.38, '반사!', '완벽 타이밍');
  flash(0.9); shakeCanvas(1.2); Sfx.slash(); Sfx.thump(1); buzz([18, 40, 24, 40, 30]);
  S.run.dmg += 34; S.run.hits += 1;
  if (S.pet.g) { S.pet.pop = 1.3; petSay('완벽 반사!', 1400, true); }
  emit('parry', { n: S.parryN });
  log('완벽 반사');
}

/* ───────────────────────── 장 클리어 등급(S~C) ───────────────────────── */
function runReset() {
  S.run = { i: S.village?.story?.i ?? 0, at: now(), hits: 0, dmg: 0, combo: 0 };
}
function finishRank(done, idx) {
  const secs = Math.max(1, (now() - (S.run.at || now())) / 1000);
  const tgt = [65, 90, 105, 120][idx] ?? 100;
  const tSc = 45 * clamp(1 - Math.max(0, secs - tgt) / tgt, 0, 1);
  const cSc = 20 * clamp((S.run.combo || 0) / 8, 0, 1);
  const hSc = 20 * clamp((S.run.hits || 0) / 24, 0, 1);
  const pSc = 15 * clamp(S.peace / 100, 0, 1);
  const score = Math.round(tSc + cSc + hSc + pSc);
  const g = score >= 88 ? 'S' : score >= 72 ? 'A' : score >= 56 ? 'B' : 'C';
  const name = done?.ch || `${idx + 1}장`;
  const prev = S.best[idx];
  const better = !prev || score > (prev.sc || 0);
  if (better) {
    S.best[idx] = { g, sc: score, secs: Math.round(secs), at: Date.now() };
    try { localStorage.setItem(LS.best, JSON.stringify(S.best)); } catch (e) { }
  }
  S.rank = g;
  addPts(3);
  const el = $('hm-rank');
  if (el) {
    el.classList.remove('S', 'A', 'B', 'C');
    el.classList.add('on', g);
    $('hm-rank-g').textContent = g;
    $('hm-rank-ch').textContent = name;
    $('hm-rank-t').textContent = `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
    $('hm-rank-c').textContent = String(S.run.combo || 0);
    $('hm-rank-d').textContent = String(Math.round(S.run.dmg || 0));
    const b = S.best[idx];
    $('hm-rank-best').textContent = better && prev
      ? `🏅 최고 기록! · ${b.g} · ${Math.floor(b.secs / 60)}:${String(b.secs % 60).padStart(2, '0')}`
      : `최고 기록 · ${b.g} · ${Math.floor(b.secs / 60)}:${String(b.secs % 60).padStart(2, '0')}`;
    clearTimeout(S.rankT);
    S.rankT = setTimeout(() => el.classList.remove('on'), 6500);
  }
  combo(`🏅 ${g} 등급 · ${name}`, `${Math.round(secs)}초 · 콤보 ${S.run.combo || 0} · 피해 ${Math.round(S.run.dmg || 0)}`, 2600);
  if (g === 'S') { flash(0.7); Sfx.chime(); }
  log(`등급 · ${g} ${score}점`);
  emit('rank', { g, score, idx });
}

/* ───────────────────────── ☁️ 구름펫 ───────────────────────── */
/* 손바닥만 한 파란 구름(앱 상단 아바타) — petcloud.js가 캐릭터 오른쪽 어깨 옆을 따라다녀요. */
const PET_HEIGHT = 0.26;   // 캐릭터(1.62m)의 손 크기 남짓 — 화면을 가리지 않아요
function makePet() {
  if (S.pet.pet || !S.lab || !S.THREE) return;
  const q = new URLSearchParams(location.search);
  const vrmName = (q.get('petvrm') || '').replace(/[^a-z]/gi, '');
  const pet = createCloudPet({
    THREE: S.THREE, lab: S.lab, height: PET_HEIGHT,
    vrmUrl: vrmName ? `./models/${vrmName}.vrm` : '',   // ?petvrm=grum / water 로 바꿔 볼 수 있어요
  });
  S.pet.pet = pet;
  S.pet.x = 0; S.pet.y = 0; S.pet.z = 0;
  pet.load().then((g) => { if (g) { S.pet.g = g; pet.pop = 0.9; } });
}
function updatePet(dt) {
  const p = S.pet, pet = p.pet; if (!pet || !pet.ready) return;
  pet.pop = p.pop;                       // 말풍선이 뜰 때 살짝 튀어요
  pet.update(dt);
  p.x = pet.x; p.y = pet.y; p.z = pet.z;
  p.anchor = pet.anchor;
  p.pop = Math.max(0, (p.pop || 0) - dt * 2.2);
}
const PET_IDLE = ['결계석 조각을 모으면 마을이 밝아져', '무거운 기술은 쿨타임이 있어 · 기도로 당겨', '손등을 보이면 결계가 펴져', '두 손을 모으면 기도야', '락온 표적이 있으면 조준이 편해져'];
function petSay(text, ms = 2600, force) {
  if (!text) return;
  const t = now();
  if (!force && t - (S.pet.at || 0) < 3600) return;
  S.pet.at = t; S.pet.txt = text; S.pet.hideAt = t + ms; S.pet.pop = Math.max(S.pet.pop || 0, 0.8);
  const el = $('hm-pet'); if (!el) return;
  const ln = $('hm-pet-line'); if (ln) ln.textContent = text;
  el.classList.add('on');
  if (S.pet.voice && ms >= 1300) speak(text);
}
function speak(text) {
  const t = String(text || '').slice(0, 90);
  try {
    if (window.parent && window.parent !== window) { window.parent.postMessage({ grumSword: 'say', text: t }, '*'); return; }
  } catch (e) { }
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; u.rate = 1.06; u.pitch = 1.16; u.volume = 0.9;
    speechSynthesis.speak(u);
  } catch (e) { }
}
/** 구름펫이 화면 어디에 있는지 (리라 말풍선이 이 자리에 붙어요) */
function petScreen() {
  const p = S.pet;
  if (!p || !p.g) return null;
  if (!projectPoint(p.x, p.y + (p.anchor || 0.2), p.z)) return null;
  return { x: S.proj.x, y: S.proj.y };
}
function paintPet(t) {
  const p = S.pet, el = $('hm-pet');
  if (!el || !p.g) return;
  if (t - (p.bAt || 0) < 110) return;
  p.bAt = t;
  if (t > (p.hideAt || 0)) { el.classList.remove('on'); return; }
  if (!projectPoint(p.x, p.y + (p.anchor || 0.2), p.z)) { el.classList.remove('on'); return; }
  const x = clamp(S.proj.x, 70, innerWidth - 70), y = clamp(S.proj.y, 54, innerHeight - 16);
  el.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0) translate(-50%, -100%)`;
}
function petThink(t) {
  const p = S.pet;
  if (!p.g || t - (p.think || 0) < 2000) return;
  p.think = t;
  if (!S.startedAt || S.cal.scanning) return;
  if (p.pop > 0.6 && t - (p.at || 0) < 1600) return;
  const v = S.village; if (!v) return;
  const inc = S.inc;
  if (inc && inc.eta < 0.9) { petSay('지금! 결계!', 1100, true); return; }
  const a = S.auto;
  if (a.on && a.has && a.d < 34) {
    const w = S.lab.walker;
    let rel = Math.atan2(a.x - w.feet.x, a.z - w.feet.z) - w.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const side = Math.abs(rel) < 0.55 ? '정면' : rel > 0 ? '오른쪽' : '왼쪽';
    petSay(`${a.boss ? '보스' : '그림자'}가 ${side} ${a.d.toFixed(0)}m · 주먹을 쥐어 차징해`, 2800);
    if (S.pet.voice) { /* 위 문장이 음성으로 나가요 */ }
    return;
  }
  if (S.boost > 0.12) { petSay(`기가 ${Math.round(S.boost * 100)}% 쌓였어 · 다음 공격이 강해`, 2400); return; }
  const st = v.story;
  if (st) {
    if (st.boss && st.minions >= st.kills) { petSay('그림자를 다 쫓았어 · 거인이 깨어나!', 2700); return; }
    if (st.got >= Math.max(1, st.need - 1)) { petSay(`결계석 조각이 코앞 · ${st.got}/${st.need}`, 2600); return; }
  }
  if (S.peace < 55) { petSay('마을 평화가 떨어지고 있어 · 결계석을 지켜 줘', 2700); return; }
  if (S.up.pts >= 2) { petSay(`마력 ${S.up.pts} · ✦ 개발에서 스킬을 강화해`, 2500); return; }
  if (t - (p.lastIdle || 0) > 26000) { p.lastIdle = t; petSay(PET_IDLE[(Math.random() * PET_IDLE.length) | 0], 2400); }
}

/* ───────────────────────── ✦ 스킬 개발(강화) ───────────────────────── */
const UPN = { p: '위력', r: '범위', c: '쿨' };
function uBuy(key, kind) {
  const lv = uLv(key, kind);
  if (lv >= 3) return false;
  const cost = uCost(lv);
  if (S.up.pts < cost) { toast(`마력이 모자라요 · ${cost - S.up.pts} 더 필요해요`, 1400); return false; }
  S.up.pts -= cost;
  if (!S.up.lv[key]) S.up.lv[key] = { p: 0, r: 0, c: 0 };
  S.up.lv[key][kind] = lv + 1;
  saveUp(); paintUp(); paintGuard();
  buzz([8, 20, 12]);
  combo(`✦ ${SPELLS[IDX[key]].kr} ${UPN[kind]} ${lv + 1}단계`, `마력 ${S.up.pts} 남음`, 1300);
  log(`개발 · ${SPELLS[IDX[key]].kr} ${UPN[kind]} ${lv + 1}`);
  return true;
}
function paintUp() {
  const box = $('hm-up-list'); if (!box) return;
  if (!box.dataset.built) {
    SPELLS.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'sk';
      row.innerHTML = `<span class="nm">${s.em} ${s.kr}</span><div class="lv">` +
        ['p', 'r', 'c'].map((k) => `<button data-k="${s.key}" data-t="${k}">${UPN[k]} <b>0</b></button>`).join('') + '</div>';
      row.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        uBuy(b.dataset.k, b.dataset.t);
      }));
      box.appendChild(row);
    });
    box.dataset.built = '1';
  }
  box.querySelectorAll('button').forEach((b) => {
    const lv = uLv(b.dataset.k, b.dataset.t);
    const cost = uCost(lv), max = lv >= 3;
    b.querySelector('b').textContent = max ? '3' : `${lv}/${cost}`;
    b.classList.toggle('can', !max && S.up.pts >= cost);
    b.classList.toggle('max', max);
  });
  const pts = $('hm-up-pts'); if (pts) pts.textContent = String(S.up.pts);
}
function openUpgrade() {
  paintUp();
  $('hm-up')?.classList.add('on');
  S.menu = false; $('hm-menu')?.classList.remove('on'); $('hm-menu-btn')?.classList.remove('on');
}
function closeUpgrade() { $('hm-up')?.classList.remove('on'); }

/* ───────────────────────── 스토리 · 마물 · NPC HUD ───────────────────────── */
function paintStory() {
  const v = S.village; if (!v) return;
  const st = v.story; if (!st) return;
  const ch = $('hm-ch'), goal = $('hm-goal'), fill = $('hm-goal-fill');
  const chTx = `${st.ch}${st.cycle ? ` · ${st.cycle + 1}바퀴` : ''} · 🔷 ${st.seals}/3`;
  if (ch && ch.textContent !== chTx) ch.textContent = chTx;
  const goTx = `${st.goal} · ${st.got}/${st.need}`;
  if (goal && goal.textContent !== goTx) goal.textContent = goTx;
  const gk = clamp(st.got / Math.max(1, st.need), 0, 1).toFixed(3);
  if (fill && S.goalK !== gk) { S.goalK = gk; fill.style.width = `${+gk * 100}%`; }
  const b = v.boss, box = $('hm-boss');
  if (box) {
    const wasOn = box.classList.contains('on');
    if (b) {
      box.classList.add('on');
      const name = $('hm-boss-name'), num = $('hm-boss-num'), bf = $('hm-boss-fill');
      if (name) name.textContent = b.name;
      if (num) num.textContent = `${Math.round(b.rate * 100)}%`;
      if (bf) bf.style.transform = `scaleX(${clamp(b.rate, 0, 1)})`;
      box.classList.toggle('low', b.rate < 0.35);
      const key = b.name + (b.rate < 0.35 ? 'L' : '');
      if (S.bossKey !== key) { if (S.bossKey && b.rate < 0.35) Sfx.boss(); S.bossKey = key; }
    } else { box.classList.remove('on'); S.bossKey = ''; }
    if (wasOn !== box.classList.contains('on')) layoutHud();
  }
}
const FOE_ELS = [];
function paintFoes() {
  const v = S.village; if (!v || !S.lab) return;
  const list = v.foes ? v.foes() : [];
  const box = $('hm-foes'); if (!box) return;
  while (FOE_ELS.length < 6) {
    const d = document.createElement('div'); d.className = 'foe';
    d.innerHTML = '<i><b></b></i>';
    box.appendChild(d); FOE_ELS.push(d);
  }
  for (let i = 0; i < FOE_ELS.length; i++) {
    const el = FOE_ELS[i], f = list[i];
    if (!f) { el.classList.remove('on'); continue; }
    if (!projectPoint(f.x, f.y, f.z)) { el.classList.remove('on'); continue; }
    if (S.proj.y < -40 || S.proj.y > innerHeight + 40 || S.proj.x < -40 || S.proj.x > innerWidth + 40) { el.classList.remove('on'); continue; }
    el.classList.add('on');
    el.classList.toggle('boss', !!f.boss);
    el.style.transform = `translate3d(${S.proj.x.toFixed(0)}px, ${S.proj.y.toFixed(0)}px, 0)`;
    const bar = el.querySelector('b');
    if (bar) bar.style.transform = `scaleX(${clamp(f.hp / Math.max(0.01, f.max), 0, 1)})`;
  }
}
function paintNpc() {
  const v = S.village; if (!v || !S.lab) return;
  const t = now();
  if (t - S.npcAt < 700) return;
  S.npcAt = t;
  const f = S.lab.walker.feet;
  const n = v.npcNear?.(f.x, f.z, 4.6);
  const el = $('hm-npc');
  if (!el) return;
  if (n) {
    if (S.npcWho !== n.name + n.line) {
      S.npcWho = n.name + n.line;
      const nm = $('hm-npc-name'), ln = $('hm-npc-line');
      if (nm) nm.textContent = n.name;
      if (ln) ln.textContent = n.line;
    }
    el.classList.add('on');
    S.npcHideAt = t + 3600;
  } else if (S.npcHideAt && t > S.npcHideAt) {
    el.classList.remove('on'); S.npcWho = '';
  } else if (!S.npcHideAt) el.classList.remove('on');
}

/* ───────────────────────── 시작 ───────────────────────── */
function waitLab() {
  return new Promise((res) => {
    const tick = () => {
      if (window.lab && window.lab.spells && window.lab.walker) res(window.lab);
      else if (S.disposed) res(null);
      else setTimeout(tick, 100);
    };
    tick();
  });
}

async function boot() {
  loadPrefs();
  const lab = await waitLab();
  if (!lab || S.disposed) return;
  S.lab = lab; S.THREE = lab.THREE;
  // 결투장 집중 모드에서 숨길 '원본 월드' 뿌리들 — 우리가 얹는 것들이 생기기 전에 잡아 둬요.
  try { S.baseWorld = lab.scene.children.filter((o) => (o.isMesh || o.isGroup || o.isPoints || o.isSprite) && !o.isLight).slice(); } catch (e) { S.baseWorld = null; }
  // ⚔️ v1.2.0 — 진짜 GLB 몬스터·주민을 부리는 최고(최상위) 시스템
  try {
    S.bestiary = createBestiary({ THREE: lab.THREE, scene: lab.scene, log });
  } catch (e) { console.warn('bestiary', e); }
  /* ⚔️ 1.2.1 — 처음 만나는 적에서 '뚝' 끊기지 않게, 모델 10종을 한 마리씩 미리 받아 둬요.
     (전투 중 GLB 파싱·텍스처 업로드가 프레임을 잡아먹던 원인) 데이터 절약 모드·느린 회선에선 건너뜁니다. */
  try {
    const c = navigator.connection || {};
    const cheap = c.saveData || /2g|slow-2g|3g/.test(c.effectiveType || '');
    if (!cheap) {
      const keys = ['fox', 'boar', 'deer', 'elk', 'rabbit', 'frog', 'heron', 'owl', 'troll', 'villager'];
      let i = 0;
      const step = () => {
        if (S.disposed || i >= keys.length) return;
        const k = keys[i++];
        try { S.bestiary?.load?.(k).catch(() => { }); } catch (e) { }
        setTimeout(step, 900);
      };
      setTimeout(step, 6000);
    }
  } catch (e) { }
  // 🌍 넓은 월드: 원본은 고향 반경 84m 밖을 막아 두었어요. 다섯 마을을 여행할 수 있게 울타리를 넓혀요.
  try { if (lab.world && Number.isFinite(lab.world.edge)) lab.world.edge = 300; } catch (e) { }
  S.v3 = new S.THREE.Vector3(); S.v3b = new S.THREE.Vector3(); S.dir = new S.THREE.Vector3();
  S.charKey = S.charKey || 'grum';
  try { fitRenderSize(); } catch (e) { }

  // 우리가 얹는 마을·VRM만 빛을 받으니, 그 둘을 위한 하늘빛을 따로 넣어요
  try {
    const hemi = new S.THREE.HemisphereLight(0xdcefff, 0x6d7f4e, 1.3);
    const fill = new S.THREE.DirectionalLight(0xfff2dc, 0.5);
    fill.position.set(-8, 12, -6);
    lab.scene.add(hemi); lab.scene.add(fill);
    S.lights = [hemi, fill];
  } catch (e) { }
  hookSky();
  hookPause();
  try { installFrameCap(); } catch (e) { }   // v1.3.2 · 고주사율 폰 60fps 고정

  // 입력 한 겹
  const input = lab.input;
  const origRead = input.read.bind(input);
  const BLANK_INPUT = () => ({
    move: { x: 0, y: 0 }, walk: false, sprint: false, strafe: false, jump: false, jumpHeld: false, dash: false,
    resetHold: 0, look: { x: 0, y: 0 }, zoom: 0, device: 'touch', cast: null, spell: 0, pause: false, any: false, view: false, duel: null,
  });
  input.read = (dt) => {
    let out = null;
    try { out = origRead(dt); } catch (e) { out = null; }
    if (!out) out = BLANK_INPUT();
    try { return applyInput(out, dt); } catch (e) { if (!S.inErr) { S.inErr = 1; errLog(e); console.warn('input:', e); } return out; }
  };

  hookSpells(); hookFx(); hookAim();
  // walker: 앉기/자유 시선의 ±90°를 위해 pitch 상한을 조금 넓혀요
  try {
    const w = lab.walker;
    const upd = w.update.bind(w);
    w.update = function (dt, s) {
      upd(dt, s);
      // 나는 동안에는 높이를 우리가 붙잡아요 (게임 걷기 코드가 중력을 걸어도 그대로 떠 있게)
      if (S.fly) { w.feet.y = S.flyY; w.vel.y = 0; w.grounded = false; }
      if (S.lookMode && Number.isFinite(S.wantPitch)) w.pitch = clamp(S.wantPitch, -1.555, 1.555);
    };
  } catch (e) { }

  const warmAudio = () => { try { S.lab?.sound?.wake?.(); } catch (e) { } try { S.lab?.sound?.cue?.('any'); } catch (e) { } };
  window.addEventListener('pointerdown', warmAudio, { once: true });
  window.addEventListener('keydown', warmAudio, { once: true });

  if (!lab.ruin) {
    try {
      const { createVillage } = await import('./village.js?v=1.4.2');
      S.village = createVillage({
        THREE: lab.THREE, scene: lab.scene, world: lab.world,
        groundY: (x, z) => lab.world.ground(x, z),
        player: () => lab.walker.feet,
        bestiary: S.bestiary,
        onHit: (d) => { try { S.v120?.onEvent('hit', d); } catch (e) { } },
        onPlayerHit: (d) => { try { S.v120?.playerHit(d); } catch (e) { } },
      });
      S.village.onStory = (e) => {
        if (!e) return;
        if (e.boss) { Sfx.boss(); toast(`⚠️ ${e.name}가 깨어났어요 · 체력이 줄면 더 빨라져요`, 2600); if (S.pet.g) petSay(`${e.name}다! 결계 준비해`, 2000, true); try { S.v120?.enterArena?.('boss', e.name); } catch (err) { } return; }
        if (!e.next) return;
        // 방금 끝낸 장의 등급(S~C)을 매겨요
        const doneIdx = S.run.i | 0;
        finishRank(e.done, doneIdx);
        combo(`📜 ${e.next.ch}`, `${e.next.goal}`, 3000);
        toast(`${e.done.ch} 완료 · 결계석 ${e.seals}/3 복원 · 평화 +10 · 마력 +3`, 2800);
        Sfx.chime();
        if (e.sealed) setTimeout(() => { combo('✨ 결계가 다시 빛나요', '세 조각을 모두 되찾았어요', 3200); flash(0.6); Sfx.chime(); }, 900);
        if (e.next.boss) setTimeout(() => { toast(`다음은 ${e.next.bossName} · 그림자를 모두 쫓아낸 뒤 깨어나요`, 2600); }, 1600);
        if (S.weatherAuto && e.next.weather && e.next.weather !== S.weather) setWeather(e.next.weather, true);
        // 4장(거울상)을 마치면 작은 에필로그
        if (/4장/.test(e.done.ch || '')) setTimeout(() => {
          combo('🌙 에필로그 · 거울이 잠겨', '결계가 온전히 돌아왔어 · 이제 같은 길이 더 세게 반복돼요', 3600);
          flash(0.7); Sfx.chime();
        }, 2200);
        setTimeout(() => { if (S.village) { S.run.i = S.village.story.i; runReset(); } }, 1200);
        paintStory();
      };
      S.village.begin();
      const note = document.getElementById('note');
      if (note && /WebGPU/i.test(note.textContent || '')) note.hidden = true;
    } catch (e) { console.warn('village:', e); }
  }

  // ⚔️ 넓은 월드: 5개 마을 · 동물/요괴 · NPC 대결 · 성장 저장 (모두 이 모듈 안에서)
  try {
    S.realms = createRealms({
      THREE: lab.THREE, scene: lab.scene, world: lab.world,
      groundY: (x, z) => lab.world.ground(x, z),
      player: () => lab.walker.feet,
      village: S.village,
      bestiary: S.bestiary,
      guard: () => ({ ward: !!S.wardOn, dash: (S.dashFor || 0) > 0 }),
      camera: lab.camera,
      onEvent: (kind, d) => {
        // ⚔️ 1.2.1 — 때렸을 때 '손끝·눈·귀' 셋 다 즉시: 진동 + 타격음 + 화면 흔들림(숫자는 v120 담당)
        if (kind === 'hit') {
          // 블랙홀 틱처럼 0.2초마다 여러 번 맞을 때 소리·진동이 몰리지 않게 70ms 간격만
          const t0 = now();
          if (t0 - (S.hitSfxAt || 0) > 70) {
            S.hitSfxAt = t0;
            try { Sfx.hit(); } catch (e) { }
            buzz(d && d.boss ? 30 : 16);
          }
          if (d && d.dmg > 40) shakeCanvas(0.55);
        } else if (kind === 'kill') {
          try { Sfx.thump(0.85); } catch (e) { } buzz(24);
        } else if (kind === 'guard') {
          try { Sfx.slash(); } catch (e) { } buzz(10);
        }
        try { S.advUI?.onEvent(kind, d); } catch (e) { }
        try { S.v120?.onEvent(kind, d); } catch (e) { }
        try { S.guide?.onEvent(kind, d); } catch (e) { }
      },
    });
    const rs = S.realms.stats;
    if (Array.isArray(rs.slots) && rs.slots.length === 8 && rs.slots.every((n) => Number.isInteger(n) && n >= 0 && n < SPELLS.length)) S.slots = rs.slots.slice();
    S.advUI = mountAdventureUI({
      THREE: lab.THREE, realms: S.realms, get: () => S, skills: SPELLS,
      onChoose: (i, idx) => {
        S.slots[i] = idx; saveSlots();
        if (S.realms) S.realms.stats.slots = S.slots.slice();
        S.realms?.save();
        selectSpell(i);
      },
      onTeleport: (id) => { S.realms?.teleportTo(id); },
    });
    // ⚔️ v1.2.1 — 스토리 안내자 '리라': 들어가면 말을 걸고 목표까지 데려가요
    try {
      S.guide = createGuide({
        THREE: lab.THREE, lab, S, realms: S.realms, village: S.village,
        toast, combo, petSay: (txt, ms) => { try { petSay(txt, ms); } catch (e) { } },
        petAt: () => { try { return petScreen(); } catch (e) { return null; } },
      });
    } catch (e) { console.warn('guide', e); }
    // ⚔️ v1.2.1 — 리믹스 4종의 얼굴(마법 탑·선돌·유리 온실·태양 유적·심연 성문)
    try {
      S.remix = createRemix({ THREE: lab.THREE, lab, realms: S.realms, log });
    } catch (e) { console.warn('remix', e); }
    // ⚔️ v1.2.0 — 결투장 집중 모드 · 전투 연출(블랙홀/데미지 숫자/피격) · 내 마을
    try {
      S.arena = createArena({
        THREE: lab.THREE, scene: lab.scene, lab, world: lab.world,
        player: () => lab.walker.feet, village: S.village, realms: S.realms,
        worldRoots: S.baseWorld, onLog: log,
      });
    } catch (e) { console.warn('arena', e); }
    try {
      S.v120 = createV120({
        THREE: lab.THREE, lab, S, village: S.village, realms: S.realms, arena: S.arena, bestiary: S.bestiary,
        advUI: S.advUI, toast, combo, flash, shakeCanvas, buzz, log,
      });
      S.v120.bind();
      S.__toggleFace = toggleFace; S.__startCam = startCam; S.__startFace = startFace;
    } catch (e) { console.warn('v120', e); errLog(e); }
    try {
      S.home = createHome({
        THREE: lab.THREE, scene: lab.scene, lab, S, village: S.village, realms: S.realms, arena: S.arena,
        bestiary: S.bestiary, world: lab.world, toast, combo, flash, buzz,
      });
      S.home.bind();
    } catch (e) { console.warn('home', e); }
    // 🏡 v1.3.0 — 첫 여행은 '내 마을' 광장에서 시작해요 (저장된 자리가 없을 때만)
    try {
      const c = S.village?.centre;
      if (c && S.realms && S.realms.stats.x == null) {
        const st = lab.world?.start || { x: 0, z: 36 };
        const dx = st.x - c.x, dz = st.z - c.z, d = Math.hypot(dx, dz) || 1;
        const px = c.x + (dx / d) * 7.5, pz = c.z + (dz / d) * 7.5;
        setTimeout(() => { try { lab.teleport?.(px, pz, c.x, c.z); } catch (e) { } }, 1200);
      }
    } catch (e) { }
    // 지형·물 삼각형을 4~6배 가볍게 (위치는 그대로 — 파내기·높이 그대로)
    try { S.perf = S.arena?.lighten?.() || null; if (S.perf) log(`지형 ${S.perf.trisBefore} → ${S.perf.trisAfter}`); } catch (e) { }
    const oldStory = $('hm-story'); if (oldStory) oldStory.style.display = 'none';   // 새 📜 목표 칩으로 대체
    $('hm-raid-btn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (S.home?.on) { toast('⚠️ 이미 방어전 중이에요', 1400); return; }
      const ok = S.home?.startRaid?.(false);
      if (!ok) toast('🏡 마을에 가까이 가면 방어전을 시작할 수 있어요', 2000);
    });
    $('hm-book-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); S.advUI?.openBook(); });
    $('hm-bag-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); S.advUI?.openBag(); });
    $('hm-map-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); S.advUI?.openMap(); });
    $('hm-mode-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); S.modes?.open(true); });
    document.querySelector('#hm-menu [data-mode="modes"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); S.menu = false; $('hm-menu')?.classList.remove('on'); $('hm-menu-btn')?.classList.remove('on'); S.modes?.open(true); });
  } catch (e) { console.warn('realms:', e); errLog(e); }

  // v1.4.2 — 폰·패드에서는 내 캐릭터 텍스처도 1024px 상한 (11MB VRM의 2048 텍스처는 작게 보이는 모델에 과해요)
  const texCap = S.qPref === 2 ? 0 : 1024;
  S.chars = createCharacters({ THREE: lab.THREE, scene: lab.scene, lab, texCap });
  // 내 VRM이 준비되면 한 번만 복제해 NPC '챔피언'으로 세워요 (추가 다운로드 0)
  const vrmTry = setInterval(() => {
    if (S.disposed) return clearInterval(vrmTry);
    if (!S.realms || !S.chars?.state?.ready || !S.chars.root) return;
    clearInterval(vrmTry);
    import('three/addons/utils/SkeletonUtils.js')
      .then((SU) => S.realms.upgradeNpcVrm({ THREE: lab.THREE, source: S.chars.root, SkeletonUtils: SU }))
      .catch(() => { });
  }, 900);

  // 발밑 가짜 그림자 — 진짜 그림자 맵을 끄는 대신, 캐릭터가 땅에 붙어 보이게.
  try {
    const sh = new S.THREE.Mesh(
      new S.THREE.CircleGeometry(0.52, 18),
      new S.THREE.MeshBasicMaterial({ color: 0x0a0714, transparent: true, opacity: 0.28, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.renderOrder = 1;
    sh.frustumCulled = false;
    lab.scene.add(sh);
    S.blob = sh;
  } catch (e) { }

  // ⚔️ 1:1 링크 대전 (시그널링은 구름 Worker, 대전 데이터는 P2P)
  try { S.pvp = mountPvp({ THREE: lab.THREE, scene: lab.scene, lab, get: () => S, toast, log }); } catch (e) { console.warn('pvp:', e); }

  // 🎛 v1.4.0 — 놀이 방식 허브: 🌿 자유월드 · 🥊 1:1 AI 결투장 · 🎮 리믹스 아케이드
  try {
    S.modes = mountModes({
      S, lab, get: () => S, toast, log, combo,
      refreshUI: () => { try { paintModeChip(); } catch (e) { } },
    });
    paintModeChip();
  } catch (e) { console.warn('modes', e); }

  // HUD 다리
  S.hands.Right.card = $('hm-card-r'); S.hands.Left.card = $('hm-card-l');
  if (S.hands.Right.card) S.hands.Right.card.dataset.side = 'Right';
  if (S.hands.Left.card) S.hands.Left.card.dataset.side = 'Left';
  bindActions(); bindMenu(); bindPalette(); bindJoystick(); bindLookPad(); bindPanels();
  buildWard();

  // 저장해 둔 캘리브레이션·설정을 그대로 이어 써요
  if (S.cal.hand) for (const s of ['Right', 'Left']) S.hands[s].sizeRef = S.cal.hand;
  if (S.cal.n0) S.face.neutral = { x: S.cal.n0.x, y: S.cal.n0.y, yaw: S.cal.n0.yaw || 0, p: S.cal.n0.pitch || 0 };
  try {
    const lv = Number(localStorage.getItem('sword.level'));
    if (Number.isFinite(lv) && lv >= 0 && lv <= 4) S.level = lv;
  } catch (e) { }
  document.querySelector('#hm-menu [data-mode="lock"]')?.classList.toggle('on', S.auto.on);
  document.querySelector('#hm-menu [data-mode="pet"]')?.classList.toggle('on', S.pet.voice);
  const ll = $('hm-lock-label'); if (ll) ll.textContent = S.auto.on ? '락온 켬' : '락온 끔';
  const pl = $('hm-pet-label'); if (pl) pl.textContent = S.pet.voice ? '목소리 켬' : '펫 목소리';
  runReset();
  makePet();
  paintUp();
  paintGuard();

  // 저장된 모험(위치·Lv·뺏은 스킬) 이어서
  try {
    if (S.realms?.stats.x != null) setTimeout(() => { try { S.realms.applySavedPosition(); } catch (e) { } }, 2600);
  } catch (e) { }

  applyQuality(true);
  fitSky();
  layoutHud();
  addEventListener('resize', () => { layoutHud(); fitSky(); setTimeout(() => fitRenderSize(), 60); });
  const fb = $('hm-btn-flip'); if (fb) { fb.classList.toggle('on', S.flipHand); const fl = $('hm-flip-label'); if (fl) fl.textContent = S.flipHand ? '좌우 반전 켬' : '손 좌우 반전'; }
  $('hm-btn-ultra')?.classList.toggle('on', S.qPref === 1);
  $('hm-btn-normal')?.classList.toggle('on', S.qPref === 0);
  $('hm-btn-sharp')?.classList.toggle('on', S.qPref === 2);
  try { applySound(S.soundOn, true); } catch (e) { }
  let w0 = 'clear';
  try { w0 = localStorage.getItem('sword.weather') || 'clear'; } catch (e) { }
  setWeather(WEATHER[w0] ? w0 : 'clear', true);
  paintStory();

  // 게임 오프닝 없이 바로: 준비되면 시작
  // 오프닝 없이 바로: 게임이 스스로 '시작할 수 있는 상태'(begin)가 되면 그때 들어가요.
  // (게임은 첫 프레임 예열·셰이더 컴파일이 끝나야 begin을 만들어요 — 기기에 따라 몇 초 걸릴 수 있어요)
  // begin이 아직 없으면 게임이 스스로 시작하도록 '누름' 신호(mousedown)도 보내요.
  let beginTries = 0, kicking = false;
  const kick = () => {
    if (kicking) return false;                        // 캔버스에 보낸 눌림이 window로 되돌아와 무한 반복하지 않게
    kicking = true;
    try { return kickOnce(); } finally { setTimeout(() => { kicking = false; }, 0); }
  };
  const kickOnce = () => {
    try { const b = (window.lab || {}).begin; if (typeof b === 'function') { b(); return true; } } catch (e) { }
    // 게임 입력은 캔버스에 붙어 있어요 — window가 아니라 캔버스로 눌림 신호를 보내야 시작해요
    try {
      const c = (window.lab || {}).renderer?.domElement;
      if (c) {
        const opt = { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, pointerType: 'touch', clientX: innerWidth / 2, clientY: innerHeight / 2 };
        try { c.dispatchEvent(new PointerEvent('pointerdown', opt)); } catch (e) { }
        try { c.dispatchEvent(new MouseEvent('mousedown', opt)); } catch (e) { }
        try { c.dispatchEvent(new Event('touchstart', { bubbles: true })); } catch (e) { }
        return true;
      }
    } catch (e) { }
    try { window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); return true; } catch (e) { return false; }
  };
  const showGame = () => {
    if (S.startedAt) return;
    S.startedAt = now();
    const veil = $('hm-load');
    if (veil) { veil.classList.add('gone'); setTimeout(() => { veil.style.display = 'none'; }, 800); }
    toast('⚔️ 소드 월드 · 손을 보여 주세요', 2400);
    log('소드 월드 시작');
    tellParent({ grumSword: 'ready' });   // 앱이 '불러오는 중' 막을 걷어요
    // ⚔️ v1.2.1 — 10초 안에 안내자가 말을 걸어요(이미 다섯 장을 마쳤으면 자유 모험 안내)
    setTimeout(() => { try { S.guide?.start(); } catch (e) { } }, 1400);
  };
  const beginWhenReady = () => {
    if (S.startedAt) return;
    $('title')?.remove?.();
    document.body.classList.remove('titled');
    if (window.__block?.ready) {
      kick();          // 셰이더 준비 완료 — 이제 게임의 시작 신호가 먹어요
      showGame();
      return;
    }
    // 아직 셰이더 예열 중: 눌림 신호만 보내 두고 기다려요 (터치로도)
    kick();
    if (++beginTries === 30) log('게임 시작을 기다리는 중…');
    // 1.2초가 지나도 막이 남아 있으면 게임은 이미 돌고 있는 것이니 막을 걷어요
    if (beginTries === 6) showGame();
    setTimeout(beginWhenReady, beginTries < 40 ? 200 : 600);
  };
  beginWhenReady();
  // 게임의 begin 이 생기는 순간 바로 시작 (셰이더 컴파일이 끝나면)
  const watchBegin = setInterval(() => {
    if (S.disposed) return clearInterval(watchBegin);
    if (S.startedAt) return clearInterval(watchBegin);
    if (window.__block?.ready) { kick(); showGame(); clearInterval(watchBegin); return; }
    if (typeof window.lab?.begin === 'function') { try { window.lab.begin(); } catch (e) { } showGame(); clearInterval(watchBegin); }
  }, 250);
  // 첫 터치에도 한 번 더 시작 신호 (터치만 있는 기기에서 게임이 시작되도록)
  const firstKick = (e) => { if (e && e.isTrusted === false) return; if (!S.startedAt) kick(); };
  window.addEventListener('pointerdown', firstKick, { passive: true });
  // 어떤 이유로 게임 시작이 늦어도 9초 뒤에는 막을 걷어요(화면이 영영 가려지지 않게)
  setTimeout(() => { const v = $('hm-load'); if (v && !v.classList.contains('gone')) { v.classList.add('gone'); setTimeout(() => { v.style.display = 'none'; }, 800); } }, 9000);

  setTimeout(prewarm, 700);
  // v1.4.2 — 내 캐릭터 VRM(구름 11MB)은 **첫 그림이 뜨고 조작이 열린 뒤**로 미뤄요.
  //   예전엔 부팅 0.8초에 셰이더 예열과 11MB 다운로드·텍스처 업로드가 한꺼번에 몰려
  //   "화면은 떴는데 처음 몇 초가 버벅" 했어요. 이제 월드와 손 조작이 먼저 살아나고 모델이 도착해요.
  scheduleCharLoad();

  lastFrame = now();
  rafId = requestAnimationFrame(frame);
  paintGuard(); paintHands();

  toast('⚔️ 소드 월드 · 손을 보여 주세요', 2400);
  setTimeout(() => toast('왼쪽 아래 아무 곳이나 눌러 이동 · 오른손 1~4 · 왼손 6~9', 3600), 4200);  // 첫 터치에 카메라를 한 번 자동으로 청해요(권한 창은 그때 떠요)
  const firstCam = () => { window.removeEventListener('pointerdown', firstCam); window.removeEventListener('keydown', firstCam); if (S.camWanted && !S.cam) startCam(); };
  window.addEventListener('pointerdown', firstCam, { once: true });
  window.addEventListener('keydown', firstCam, { once: true });

  window.GrumMagic = api();
  window.GrumPvp = S.pvp;
}

function buildWard() {
  try {
    makeFx();
  } catch (e) { console.warn('fx:', e); }
}

function prewarm() {
  const lab = S.lab; if (!lab || S.disposed) return;
  try {
    const r = lab.renderer;
    // v1.4.0 — 스킬 이펙트(링·광선·검기·결계)는 평소 `visible=false`라 compile()이 건너뛰어요.
    //   첫 시전에서 셰이더를 새로 컴파일하느라 '뚝' 끊기던 것이라, 잠깐 보이게 해 두고(투명도 0) 미리 구워 둬요.
    const shown = [];
    const mark = (m) => { if (m && m.visible === false) { shown.push(m); m.visible = true; } };
    try {
      for (const q of FX.rings) mark(q.mesh);
      for (const q of FX.beams) mark(q.mesh);
      for (const q of FX.slashes) mark(q.mesh);
      mark(FX.hitRing); mark(FX.wardRing); mark(FX.shield); mark(FX.shieldGlow); mark(FX.arc);
      mark(S.prayer.orb); mark(S.prayer.ring);
    } catch (e) { }
    const ops = shown.map((m) => m.material?.opacity);
    for (const m of shown) { if (m.material) m.material.opacity = 0; }
    const done = () => {
      for (let i = 0; i < shown.length; i++) {
        const m = shown[i];
        if (m.material && ops[i] != null) m.material.opacity = ops[i];
        m.visible = false;
      }
      try { r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true; } catch (e) { }
      log('셰이더 예열 완료');
    };
    /* v1.4.2 — 셰이더 예열을 **비동기**로 돌려요.
       compile() 은 그 자리에서 148개 프로그램을 다 구우며 메인 스레드를 1초 가까이 잡아먹어
       "화면은 떴는데 처음 몇 초가 멈칫" 하는 원인이었어요. compileAsync 는 프레임 사이사이에
       나눠 굽고(가능하면 GPU 병렬 컴파일), 그동안 조작·이동은 그대로 돌아가요. */
    if (typeof r.compileAsync === 'function') {
      r.compileAsync(lab.scene, lab.camera).then(done).catch(() => { try { r.compile(lab.scene, lab.camera); } catch (e) { } done(); });
    } else {
      r.compile(lab.scene, lab.camera);
      done();
    }
  } catch (e) { errLog(e); }
}

/* ───────────────────────── 바깥에 보여 줄 것(검사·연결용) ───────────────────────── */
function snapshot() {
  const w = S.lab?.walker;
  return {
    // 플레이어: 위치·회전·동작
    p: w ? { x: +w.feet.x.toFixed(2), y: +w.feet.y.toFixed(2), z: +w.feet.z.toFixed(2), yaw: +w.yaw.toFixed(3), pitch: +w.pitch.toFixed(3) } : null,
    act: { run: !!(S.keys.run || Math.hypot(S.joy.x, S.joy.y) > 0.9), sit: S.sit, fly: S.fly, alt: +S.flyY.toFixed(1) },
    // 스킬: 번호·강도·사거리·방향
    skill: anyCharge() ? (() => { const c = anyCharge(); return {
      slot: SLOT_NUM[c.slot], spell: S.slots[c.slot], side: c.side, two: !!S.charge2,
      power: +clamp((now() - c.at) / 1200, 0, 1).toFixed(2), range: +S.range.toFixed(1), dir: S.dir ? [+S.dir.x.toFixed(2), +S.dir.y.toFixed(2), +S.dir.z.toFixed(2)] : null,
    }; })() : null,
    ward: S.wardOn,
    guard: { peace: Math.round(S.peace), kills: S.kills, combo: S.combo, threats: S.village?.threats ?? 0, mp: S.up.pts },
    hands: { R: { on: S.hands.Right.present, f: S.hands.Right.fingers, shape: S.hands.Right.shape, slot: S.hands.Right.loaded }, L: { on: S.hands.Left.present, f: S.hands.Left.fingers, shape: S.hands.Left.shape, slot: S.hands.Left.loaded } },
    look: S.lookMode,
    weather: S.weather, face: !!S.face.on,
    cool: S.cool.map((v) => Math.max(0, Math.round(v - now()))),
    auto: { on: S.auto.on, has: S.auto.has, d: +(S.auto.d || 0).toFixed(1), boss: S.auto.boss },
    prayer: { on: S.prayer.on, k: +(S.prayer.k || 0).toFixed(2) },
    boost: +(S.boost || 0).toFixed(2),
    parry: S.parryN, rank: S.rank,
    cal: { done: S.cal.done, hand: +S.cal.hand.toFixed(3), faceN: S.cal.fN },
    pet: { on: !!S.pet.g, txt: S.pet.txt },
    run: { i: S.run.i, hits: S.run.hits, dmg: Math.round(S.run.dmg), combo: S.run.combo },
    dbg: { coolRaw: Array.from(S.cool, (v) => Math.round(v)), now: Math.round(now()), loaded: [S.hands.Right.loaded, S.hands.Left.loaded], boost: +(S.boost || 0).toFixed(2), chg: [S.charge && { side: S.charge.side, slot: S.charge.slot }, S.charge2 && { side: S.charge2.side, slot: S.charge2.slot }], hR: { shape: S.hands.Right.shape, raw: S.hands.Right.raw, chg: !!S.hands.Right.charging, at: Math.round(S.hands.Right.rawAt), present: S.hands.Right.present }, hL: { shape: S.hands.Left.shape, raw: S.hands.Left.raw, chg: !!S.hands.Left.charging, at: Math.round(S.hands.Left.rawAt), present: S.hands.Left.present }, logs: S.logs.slice(0, 3), frames: S.frames || 0 },
    story: S.village?.story || null,
    boss: S.village?.boss || null,
    q: { fps: S.fps, dpr: +S.dpr.toFixed(2), level: S.level, mode: Q_KR[S.qMode], infer: S.inferEvery, ultra: S.ultra, cap: S.ultra ? RENDER_CAP.ultra : RENDER_CAP.normal, dyn: +(S.dyn || 1).toFixed(2), shadow: !!S.shadowOn, sound: !!S.soundOn, voices: (() => { try { return Sfx.count; } catch (e) { return -1; } })() },
    rpg: S.realms ? { ...S.realms.debug.dump() } : null,
    faceGaze: S.face.on ? { on: true, yaw: +S.face.yaw.toFixed(3), pitch: +S.face.pitch.toFixed(3), w: +(S.face.w || 0).toFixed(3) } : { on: false },
  };
}

function api() {
  return {
    get state() {
      return {
        ...snapshot(), cam: S.cam, worker: S.workerReady, debug: S.debug, logs: S.logs.slice(),
        village: S.village ? { count: S.village.count, awake: S.village.awake, peace: Math.round(S.peace), kills: S.kills, threats: S.village.threats, bridge: !!S.village.bridge } : null,
        char: S.charKey, third: !!S.charThird, charState: S.chars?.state || null, started: !!S.startedAt, frames: S.frames || 0,
      };
    },
    snapshot,
    events(since = 0) { return S.events.filter((e) => e.seq > since); },
    feed(list) { onHands(Array.isArray(list) ? list : [list], now(), 0); },
    sim: { pose, clear() { S.hands.Right.present = S.hands.Left.present = false; paintHands(); } },
    probe: {
      threat() { const v = S.village; const n = v?.threatNear?.(); const base = { threats: v?.threats ?? 0, peace: Math.round(v?.peace ?? 0), kills: v?.kills ?? 0 }; return n ? { ...base, x: +n.x.toFixed(1), z: +n.z.toFixed(1) } : base; },
      blastAt(x, z, r = 6, p = 1) { return S.village ? S.village.blast(x, 1, z, r, p) : 0; },
      spawn() { return S.village?.spawnNow?.() ?? 0; },
      chapter(n) { return S.village?.forceChapter?.(n) ?? null; },
      boss() { return S.village?.bossNow?.() ?? 0; },
      regions() { return S.village?.regions || null; },
      go(name) {
        const r = S.village?.regions?.[name]; if (!r) return null;
        const g = S.lab.world.ground(r.x, r.z);
        S.lab.teleport(r.x, r.z, r.x + Math.sin(0.6), r.z + Math.cos(0.6));
        return { x: r.x, z: r.z, y: g };
      },
    },
    startCam, stopCam, ward: (on) => setWard(!!on), reset: resetWorld,
    choose(slot, spell) { if (slot >= 0 && slot < 8 && spell >= 0 && spell < SPELLS.length) { S.slots[slot] = spell; saveSlots(); paintPalette(); } return S.slots.slice(); },
    char: setChar, view: toggleView, quality(q) { S.qMode = q; S.level = 0; applyQuality(true); return Q_KR[q]; },
    debug(on) { S.debug = !!on; paintDebug(); },
    sit: setSit, fly: setFly, look: (on) => setLookMode(!!on, S.hands.Right),
    weather: (k) => { setWeather(k, true); return S.weather; },
    face: () => { toggleFace(); return !!S.face.on; },
    faceToggle: (on) => { if (on && !S.face.on) startFace(true); else if (!on && S.face.on) stopFace(); return !!S.face.on; },
    faceFeed: (d) => { onFace(d || { seen: false }); return { yaw: +S.face.yaw.toFixed(3), pitch: +S.face.pitch.toFixed(3), on: !!S.face.on }; },
    // 검사용: 카메라 없이 얼굴 시선 계산만 확인 (기준 자세 → 좌우/상하 한 번)
    faceSim: (yaw = 0.12, pitch = 0.08) => {
      const old = S.face.on; S.face.on = true; S.face.neutral = null; S.cal.n0 = null;
      const base = { seen: true, x: 0.5, y: 0.45, w: 0.12, h: 0.16, yaw: 0, yaw2: 0, pitch: 0, pitch2: 0 };
      onFace(base); onFace(base);
      const moved = { ...base, yaw, yaw2: yaw, pitch, pitch2: pitch };
      onFace(moved); onFace(moved); onFace(moved);
      const out = { yaw: +S.face.yaw.toFixed(3), pitch: +S.face.pitch.toFixed(3) };
      S.face.on = old;
      return out;
    },
    flip: (on) => { S.flipHand = typeof on === 'boolean' ? on : !S.flipHand; try { S.worker?.postMessage({ t: 'flip', on: S.flipHand }); } catch (e) { } try { localStorage.setItem(LS.flip, S.flipHand ? '1' : '0'); } catch (e) { } return S.flipHand; },
    ultra: (on) => { setUltra(typeof on === 'boolean' ? on : !S.ultra); return S.ultra; },
    sound: (on) => applySound(typeof on === 'boolean' ? on : !S.soundOn),
    get soundOn() { return !!S.soundOn; },
    audio: () => AC_ALL.map((c) => ({ state: c.state, sr: c.sampleRate, base: c.baseLatency ?? null })),
    dash: () => doDash(),
    book: (on) => { if (on === false) S.advUI?.closeAll(); else S.advUI?.openBook(); return true; },
    bag: (on) => { if (on === false) S.advUI?.closeAll(); else S.advUI?.openBag(); return true; },
    map: (on) => { if (on === false) S.advUI?.closeAll(); else S.advUI?.openMap(); return true; },
    get realms() { return S.realms; },
    get adv() { return S.advUI; },
    story: () => S.village?.story || null,
    foes: () => S.village?.foes?.() || [],
    // ⚔️ v1.2.0 검사용 (실기기 없이도 모든 기능을 수치로 확인)
    v120: () => S.v120?.debug || null,
    arena: () => ({ on: !!S.arena?.on, mode: S.arena?.mode || '', stats: S.arena?.stats || null }),
    // 🎛 v1.4.0 — 모드 허브 · 결투장 · 아케이드 검사용
    modes: () => S.modes?.state || null,
    mode: (id) => { try { return S.modes?.set(id) ?? false; } catch (e) { return false; } },
    modeHub: (on) => { try { S.modes?.open(on !== false); return !!S.modes?.hubOpen; } catch (e) { return false; } },
    arcade: (slug) => { try { S.modes?.openArcade(slug); return S.modes?.arcadeSlug || ''; } catch (e) { return ''; } },
    arcadeClose: () => { try { S.modes?.closeArcade(); return !S.modes?.arcadeOpen; } catch (e) { return false; } },
    // 🎯 톡 조준 검사용
    lock: () => (S.lock ? { id: S.lock.id, name: S.lock.name, hp: Math.round(S.lock.hp), max: Math.round(S.lock.max) } : null),
    tapAt: (x, y) => { tapAim(x, y); return S.lock ? { name: S.lock.name } : null; },
    pickAt: (x, y) => { const f = pickFoeAt(x, y); return f ? { name: f.nm, kind: f.kind } : null; },
    touch: () => ({ zone: $('hm-touch')?.getBoundingClientRect() || null, look: $('hm-lookpad')?.getBoundingClientRect() || null, joy: [S.joy.x, S.joy.y] }),
    arenaTest: (on) => { try { if (on) S.arena?.enter('duel'); else S.arena?.exit(); } catch (e) { } return !!S.arena?.on; },
    hole: (power = 1, range = 14) => { try { S.v120?.castBlackHole(power, range); } catch (e) { } return true; },
    aoe: (x, z, r = 6, d = 30) => S.realms?.aoe?.(x, S.lab.world.ground(x, z) + 1, z, r, d)?.length ?? 0,
    models: () => ({ ready: S.bestiary?.ready || [] }),
    // ⚔️ v1.2.1 검사용
    guideState: () => S.guide?.state || null,
    guideCard: () => ({ on: !!document.getElementById('hm-gbub')?.classList.contains('on'), text: document.getElementById('hm-gtext')?.textContent || '', who: document.getElementById('hm-gwho')?.textContent || '' }),
    guidePanel: (on) => { try { if (on === false) S.guide?.openPanel(false); else S.guide?.openPanel(true); } catch (e) { } return !!document.getElementById('hm-gpanel')?.classList.contains('on'); },
    guideStart: () => { try { S.guide?.start(); return true; } catch (e) { return false; } },
    remix: () => (S.remix ? { built: !!S.remix.built, groups: S.remix.groups.length } : null),
    vibe: (pat) => { try { return { has: typeof window.__vibe, bridge: typeof window.AndroidVibe, ok: window.__vibe ? window.__vibe(pat || 12) : false }; } catch (e) { return { err: String(e) }; } },
    chipText: () => document.getElementById('hm-quest-goal')?.textContent || '',
    home: () => S.home?.debug || null,
    giveGold: (n = 500) => { try { S.realms.addGold(n); return S.realms.stats.gold; } catch (e) { return 0; } },
    build: (id) => S.home?.buildById?.(id) ?? false,
    travel: (id) => { try { return S.realms?.teleportTo?.(id) || null; } catch (e) { return null; } },
    homeOpen: () => { S.home?.open(); return true; },
    homeRaid: () => !!S.home?.startRaid?.(true),
    homeHitAll: (d = 300) => S.home?.attackAll?.(d) ?? 0,
    memories: () => S.realms?.stats?.memories || {},
    steles: () => S.v120?.steleList?.() || [],
    memoryOpen: () => { const s = S.v120?.steleNear; if (!s) return false; try { S.v120.openMemory(S.v120.steleList ? { id: s } : null); } catch (e) { } return !!s; },
    memoryOn: () => !!document.getElementById('hm-memory')?.classList.contains('on'),
    face: () => ({ on: !!S.face?.on, cam: !!S.cam, ready: !!S.face?.ready, bad: !!S.face?.bad }),
    faceStart: () => { const has = typeof S.__startCam; try { S.__startCam?.(); } catch (e) { return 'err:' + String(e); } return has; },
    faceDbg: () => ({ cam: !!S.cam, on: !!S.face?.on, hasStart: typeof S.__startCam, hasFace: typeof S.__startFace, loading: !!S.loadingCam, toast: document.getElementById('hm-toast')?.textContent || '', media: !!navigator.mediaDevices?.getUserMedia }),
    skills: () => (S.realms?.stats?.skills || []).slice(),
    hurt: (n = 3) => { try { S.v120?.playerHit({ dmg: n }); } catch (e) { } return { cls: document.getElementById('hm-hurt')?.className || '', shake: document.getElementById('view')?.className || '' }; },
    pops: () => Array.from(document.querySelectorAll('#hm-pops .pop.dmg')).filter((e) => e.classList.contains('go')).map((e) => e.textContent),
    perf: () => ({ tris: S.arena?.stats?.tris || 0, blocks: S.arena?.stats?.blocks || 0, awake: S.arena?.stats?.awake || 0, before: S.perf?.trisBefore || 0, after: S.perf?.trisAfter || 0, water: S.perf?.water || 0, ground: S.perf?.ground || 0 }),
    advance: (sec = 1, engine = false) => {
      const n = Math.max(1, Math.ceil(sec / 0.05));
      for (let i = 0; i < n; i++) {
        if (engine) { try { S.lab?.step?.(0.05, 1); } catch (e) { } }
        try { S.v120?.update(0.05); } catch (e) { }
        try { S.village?.update(S.v120 ? S.v120.dtScale(0.05) : 0.05); } catch (e) { }
        try { S.realms?.update(0.05); } catch (e) { }
        try { S.home?.update(0.05); } catch (e) { }
        try { S.arena?.update(0.05); } catch (e) { }
        try { S.bestiary?.update(0.05, S.lab?.camera?.position); } catch (e) { }
      }
      return true;
    },
    joy: (x = 0, y = 0) => { S.joy.x = x; S.joy.y = y; return [S.joy.x, S.joy.y]; },
    castHold: (on) => { S.castHold = !!on; S.capOn = !!on; return S.castHold; },
    pos: () => { const f = S.lab.walker.feet; return { x: +f.x.toFixed(3), z: +f.z.toFixed(3), y: +f.y.toFixed(3), speed: +Math.hypot(S.lab.walker.vel.x || 0, S.lab.walker.vel.z || 0).toFixed(2) }; },
    spawnFoe: (n = 2) => S.realms?.debug?.spawn?.(n) ?? 0,
    spawnBoss: () => !!S.realms?.spawnBoss?.(),
    duelWin: () => { try { return !!S.realms?.debug?.winDuel?.(); } catch (e) { return false; } },
    beasts: () => (S.realms?.beasts || []).filter((b) => b.on).map((b) => ({ name: b.name, hp: Math.round(b.hp), boss: !!b.boss, model: !!b.model, x: +b.x.toFixed(1), z: +b.z.toFixed(1) })),
    duelNow: () => {
      try {
        const p = S.lab.walker.feet;
        const n = S.realms?.npcs?.find((q) => !q.inDuel);
        if (!n) return null;
        S.lab.teleport(n.x + 2, n.z + 2, n.x, n.z);
        const r = S.realms.challenge(n.id);
        return { ok: r.ok, why: r.why || '', id: n.id };
      } catch (e) { return null; }
    },
    cam: (x, y, z, tx, ty, tz) => { try { S.lab.view([x, y, z], [tx, ty, tz]); return true; } catch (e) { return false; } },    camFree: () => { try { S.lab.view(null); return true; } catch (e) { return false; } },
    arenaInfo: () => {
      const g = S.arena?.group; if (!g) return null;
      let n = 0, vis = 0; g.traverse((o) => { if (o.isMesh) { n++; if (o.visible) vis++; } });
      const c = S.arena.centre;
      return { meshes: n, visible: vis, centre: c, floor: !!g.children.length, blocks: S.arena.stats.blocks };
    },
    slash: () => { doSlash(S.hands.Right); return true; },
    npc: () => { const f = S.lab?.walker?.feet; return f ? S.village?.npcNear?.(f.x, f.z, 6) || null : null; },
    fire: (power = 0.5) => {
      S.charge = { side: 'Right', slot: S.slot, at: now(), power, range: S.range }; S.castHold = true;
      setTimeout(() => {
        S.castHold = false; S.releaseFrames = 3;
        try { fxFire(power, S.range, SPELLS[S.slots[S.slot]].key); } catch (e) { }
        // 바깥(1:1 대전)도 같은 사건으로 알아채게 — 손 제스처 발동과 같은 길로 보내요
        try { emit('cast', { side: 'Right', slot: SLOT_NUM[S.slot] ?? 1, spell: S.slots[S.slot], power: Math.round(Math.min(1, power) * 100) / 100, range: Math.round(S.range * 10) / 10 }); } catch (e) { }
        S.charge = null;
      }, 40);
    },
    fusion: () => {
      if (!S.charge) S.charge = { side: 'Right', slot: 0, at: now() - 500, power: 0.5, range: 11 };
      if (!S.charge2) S.charge2 = { side: 'Left', slot: 4, at: now() - 500, power: 0.5, range: 11 };
      fireFusion(now());
      return true;
    },
    parry: () => {
      const at = S.inc || (S.lab ? { x: S.lab.walker.feet.x + Math.sin(S.lab.walker.yaw) * 2.4, y: S.lab.walker.feet.y + 1.3, z: S.lab.walker.feet.z + Math.cos(S.lab.walker.yaw) * 2.4 } : null);
      doParry(at); return S.parryN;
    },
    cal: (on) => { if (on) beginScan(true); else finishScan(true); return S.cal.done; },
    feedFace: (d) => { onFace(d || { seen: false }); return { yaw: S.face.yaw, pitch: S.face.pitch }; },
    auto: (on) => { S.auto.on = !!on; paintTarget(); return S.auto.on; },
    upgrade: (key, kind) => uBuy(key, kind),
    pts: (n) => { if (Number.isFinite(n)) addPts(n | 0); return S.up.pts; },
    rank: () => ({ g: S.rank, best: S.best, run: S.run }),
    rankTest: (idx) => { finishRank({ ch: `${(idx ?? S.run.i) + 1}장 · 테스트` }, idx ?? S.run.i); return { g: S.rank, best: S.best }; },
    pet: (text, voice) => { if (text) petSay(String(text), 2000, true); if (typeof voice === 'boolean') S.pet.voice = voice; return { g: !!S.pet.g, txt: S.pet.txt }; },
    pixel: () => { const c = S.lab?.renderer?.domElement; return c ? { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight } : null; },
    tick(dt = 1 / 60, n = 1) {
      for (let i = 0; i < n; i++) {
        if (S.lab?.step) S.lab.step(dt, 1);
        else applyInput({ move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, cast: null }, dt);
        if (S.village) S.village.update(dt);
        if (S.realms) S.realms.update(dt);
        if (S.prayer.on) prayerTick(dt);
        if (anyCharge()) updateCharge(now());
        watchParry(now());
        if (S.pet.g) { updatePet(dt); petThink(now()); }
        const tt = now();
        if (tt - (S.windAt || 0) > 220) {
          S.windAt = tt;
          const w = S.lab?.walker;
          const sp = w ? Math.hypot(w.vel.x || 0, w.vel.z || 0) : 0;
          $('hm-wind')?.classList.toggle('on', !!S.fly && sp > 2.6);
        }
      }
      return true;
    },
    dispose,
  };
}

/* ───────────────────────── 검사용 손 모양 만들기 ─────────────────────────
   화면 좌표(거울)로 손 21점을 만들어, 카메라 없이도 장전·차징·방어막·시선을 그대로 시험해요. */
function pose(side = 'Right', shape = 'one', opt = {}) {
  const cx = opt.x ?? 0.5, cy = opt.y ?? 0.5, s = opt.size ?? 0.16;
  const back = !!opt.back;                         // 손등이 보이게
  const j = () => (Math.random() - 0.5) * 0.004;
  // 손가락 순서(검지→새끼)는 손과 손바닥/손등에 따라 뒤집혀요.
  //   화면(거울) 좌표 기준: 오른손 손바닥 → 검지가 왼쪽(-), 왼손 손바닥 → 검지가 오른쪽(+)
  const ord = (side === 'Right') === !back ? 1 : -1;
  const off = [-0.42, -0.14, 0.14, 0.4];
  const lens = [0.75, 0.8, 0.72, 0.6];
  const ext = ({ fist: [0, 0, 0, 0], one: [1, 0, 0, 0], two: [1, 1, 0, 0], three: [1, 1, 1, 0],
    four: [1, 1, 1, 1], palm: [1, 1, 1, 1], pinky: [0, 0, 0, 1] }[shape] || [0, 0, 0, 0]);
  const P = [];
  const push = (x, y) => P.push({ x, y, z: 0 });
  // 0 손목
  push(cx, cy + s * 0.55);
  // 1~4 엄지 (검지 쪽) — 다섯 손가락을 펴면 엄지는 바깥으로 벌어져요
  const to = (shape === 'palm') ? 1.15 : 0.55;
  const thX = -ord * to;
  push(cx + thX * s * 0.30, cy + s * 0.36);
  push(cx + thX * s * 0.62, cy + s * 0.16);
  push(cx + thX * s * 0.88, cy - s * 0.04);
  push(cx + thX * s * 1.02, cy - s * 0.26);
  // 5~20 네 손가락 (MCP·PIP·DIP·TIP)
  for (let i = 0; i < 4; i++) {
    const sx = off[i] * ord;
    const mcpY = cy - s * 0.5;
    const len = ext[i] ? lens[i] : 0.2;
    push(cx + sx * s, mcpY);
    push(cx + sx * s * 0.99, mcpY - s * len * 0.55);
    push(cx + sx * s * 0.97, mcpY - s * len * 0.8);
    push(cx + sx * s * 0.95, mcpY - s * len);
  }
  // 화면(거울) 좌표 → 카메라 원본 좌표로 되돌려요
  const lm = P.map((q) => ({ x: 1 - q.x + j(), y: q.y + j(), z: 0 }));
  onHands([{ side, score: 0.98, lm }], now(), 0);
  return snapState();
}
function snapState() { return { R: { ...S.hands.Right, p: undefined, card: undefined, cursor: undefined }, L: { ...S.hands.Left, p: undefined, card: undefined, cursor: undefined } }; }

/* ───────────────────────── 정리 ───────────────────────── */
function dispose() {
  if (S.disposed) return;
  S.disposed = true;
  cancelAnimationFrame(rafId);
  clearTimeout(S.toastTimer); clearTimeout(S.comboTimer);
  try { stopCam(); } catch (e) { }
  try { stopFace(); } catch (e) { }
  try { stopRain(); } catch (e) { }
  try { stopStars(); } catch (e) { }
  try { document.getElementById('hm-mist')?.remove(); } catch (e) { }
  try { S.worker?.terminate?.(); } catch (e) { }
  try { S.mainDetector?.close?.(); } catch (e) { }
  try { S.chars?.dispose?.(); } catch (e) { }
  try { S.village?.dispose?.(); } catch (e) { }
  try { for (const l of S.lights || []) S.lab?.scene?.remove(l); } catch (e) { }
  try {
    for (const r of FX.rings) { S.lab?.scene?.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); }
    for (const b of FX.beams) { S.lab?.scene?.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); }
    if (FX.wardRing) { S.lab?.scene?.remove(FX.wardRing); FX.wardRing.geometry.dispose(); FX.wardRing.material.dispose(); }
    for (const m of [FX.arc, FX.hitRing, FX.shield, FX.shieldGlow, FX.wardRing]) {
      if (!m) continue;
      S.lab?.scene?.remove(m);
      m.geometry?.dispose?.(); m.material?.map?.dispose?.(); m.material?.dispose?.();
    }
    for (const m of [S.prayer.orb, S.prayer.ring]) { if (m) { S.lab?.scene?.remove(m); m.geometry?.dispose?.(); m.material?.dispose?.(); } }
    try { S.pet.pet?.dispose?.(); } catch (e) { }
    if (S.pet.g) { S.lab?.scene?.remove(S.pet.g); S.pet.g = null; }
    FX.tex?.dispose?.(); FX.texSoft?.dispose?.(); FX.texSlash?.dispose?.();
  } catch (e) { }
  try {
    const r = S.lab?.renderer;
    if (r) { r.setAnimationLoop(null); try { r.dispose(); } catch (e) { } try { r.forceContextLoss?.(); } catch (e) { } }
  } catch (e) { }
  try { document.getElementById('hm')?.remove(); } catch (e) { }
  try { document.getElementById('hm-lookpad')?.remove(); } catch (e) { }
  window.GrumMagic = null;
}

window.addEventListener('pagehide', () => { if (S.cam) stopCam(); });
window.addEventListener('beforeunload', () => { if (S.cam) stopCam(); });

/* ⚡ v1.1.1 — 그림자가 켜지는 즉시 끄기.
   원본은 렌더러를 만들자마자 shadowMap.enabled=!0 으로 두고, 첫 예열 프레임에서 그림자 패스를 한 번 더 그립니다
   (지형 80만 삼각형 + 그림자 셰이더 컴파일 = 시작이 몇 초 늦어지고 프레임이 뚝뚝 끊기는 원인).
   boot() 이전에 window.lab 이 보이는 순간 붙잡아 끄고, boot 뒤에도 몇 초 동안 지켜봐요. */
(() => {
  let n = 0;
  const watch = setInterval(() => {
    n++;
    try {
      const r = window.lab?.renderer;
      if (r) killShadows(r);
    } catch (e) { }
    if (n > 60) clearInterval(watch);         // 6초만 지켜보고 끝 (그 뒤는 watchQuality 가 확인)
  }, 100);
})();

boot().catch((e) => { console.warn('소드 월드를 시작하지 못했어요:', e); errLog(e); });
