/* ⚔️ 소드 월드 v1.4.2 — 아케이드 손·터치 조작 다리 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   리믹스 아케이드 게임(Solar · Small Magic)은 키보드·마우스로 놀게 만들어졌어요.
   이 파일은 원본 게임 코드를 고치지 않고, **소드 월드 본편·1:1 결투장과 같은 방식**으로 조작을 이어 줍니다.

   · 화면 아래 절반: 어디를 눌러도 그 자리에 플로팅 조이스틱(이동)
   · 화면 위 절반: 끌면 시점 회전 (본편과 같은 위/아래 절반 규칙)
   · 오른쪽 아래: 본편과 같은 유리 버튼(발사·방어·상승·비행…) — 손 없이도 편하게
   · 🖐 손 시뮬레이션: 오른손 1~4손가락 = 1~4번 액션 장전, 왼손 1~4 = 5~8번,
     주먹을 쥐면 발동(차징형은 쥐고 있는 동안 지속), 새끼손가락만 = 손으로 시점 돌리기, 핀치 = 톡 누르기

   원본 게임과 닿는 곳은 공개 손잡이(window.lab.input · lab.spells)뿐이에요.
   · 이동·시점: 게임이 이미 읽는 입력(lab.input.keys · lab.input.mouse)에 그대로 넣어요 → 원본 키보드/마우스도 그대로 살아 있어요.
   · 액션: 게임이 듣는 키(KeyboardEvent)와 공개 API(lab.spells.press/release)만 써요.
   · 손 추론: 본편이 쓰는 handworker.js 를 그대로 빌려 써요(없으면 손 기능만 조용히 쉬어요). */

(function () {
  'use strict';

  const slug = window.__ARCADE_GAME || ((location.pathname.match(/\/arcade\/([^/]+)\//) || [])[1] || '');
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const now = () => performance.now();

  /* ═════════════ 게임별 액션 ═════════════
     key: 게임이 실제로 듣는 키 코드 / hold: 누르고 있는 동안 / tap: 한 번
     cast·ward 처럼 키가 없는 것은 공개 API(lab.spells 등)로 불러요. */
  const GAMES = {
    'solar': {
      title: 'Solar',
      actions: [
        { id: 'up', em: '⬆', label: '상승', hold: true, key: 'Space' },
        { id: 'down', em: '⬇', label: '하강', hold: true, key: 'ShiftLeft' },
        { id: 'fly', em: '🚀', label: '비행', key: 'KeyF' },
        { id: 'lock', em: '🎯', label: '고정', key: 'KeyR' },
        { id: 'board', em: '🛬', label: '탑승', key: 'KeyE' },
        { id: 'view', em: '👁', label: '시점', key: 'KeyV' },
      ],
    },
    'small-magic': {
      title: 'Small Magic',
      actions: [
        { id: 'cast', em: '🔥', label: '발사', hold: true, api: 'cast' },
        { id: 'ward', em: '🛡', label: '방어', hold: true, api: 'ward' },
        { id: 'frost', em: '❄', label: '서리', hold: true, key: 'KeyE' },
        { id: 'blast', em: '💥', label: '폭발', key: 'KeyQ' },
        { id: 'dash', em: '⚡', label: '대시', key: 'ShiftLeft' },
        { id: 'book', em: '📖', label: '마법책', key: 'Tab' },
      ],
    },
  };
  const CFG = GAMES[slug];
  if (!CFG) return;   // 이 다리는 Solar·Small Magic용이에요

  /* ═════════════ 상태 ═════════════ */
  const V = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },       // 이번 프레임에 게임에 넘길 시점 이동량
    handLook: { x: 0, y: 0 },   // 🤙 손 시선 — 초당 회전량
    keys: new Set(),            // 우리가 눌러 둔 키(직접 뗄 것만)
    sel: -1,                    // 손으로 장전한 액션 번호
    active: null,               // 지금 눌려 있는 액션 id
    modal: false,
  };
  const H = {
    on: false, ready: false, err: '', mode: '', worker: null, busy: false,
    stream: null, video: null, timer: 0, lastAt: 0,
    hands: { Right: newHand('Right'), Left: newHand('Left') },
    cursor: { x: 0.5, y: 0.5, seen: 0, pinchAt: 0, pinch: false },
  };

  function newHand(side) {
    return {
      side, present: false, at: 0, p: Array.from({ length: 21 }, () => ({ x: 0, y: 0 })),
      size: 0.2, ext: [false, false, false, false, false], thumb: false, fingers: 0,
      shape: 'none', raw: 'none', rawAt: 0, shapeAt: 0, edge: false, warm: false,
      sx: 0.5, sy: 0.5, rx: 0.5, ry: 0.5, slot: -1, fistAt: 0, holding: false,
    };
  }

  /* ═════════════ 1. 스타일 — 본편과 같은 금빛 유리 ═════════════ */
  const CSS = `
  :root{ --ah-gold:#f1d9a4; --ah-gold2:#ffe9bd; --ah-safe-b:max(14px, env(safe-area-inset-bottom)); }
  .ah-root{ font-family:'Malgun Gothic','Apple SD Gothic Neo',system-ui,sans-serif; }
  .ah-layer{ position:fixed; left:0; right:0; touch-action:none; -webkit-tap-highlight-color:transparent; }
  #ah-look{ top:0; height:50%; z-index:1; }
  #ah-move{ bottom:0; height:50%; z-index:1; }
  .ah-root.ah-paused #ah-look, .ah-root.ah-paused #ah-move{ pointer-events:none; }

  /* 이동 조이스틱 */
  #ah-joy-ghost{ position:fixed; left:calc(14px + env(safe-area-inset-left)); bottom:calc(var(--ah-safe-b) + 58px); width:86px; height:86px; border-radius:50%;
    display:grid; place-items:center; color:rgba(255,238,200,.5); font-size:9px; letter-spacing:.24em; z-index:3;
    box-shadow:inset 0 0 0 1px rgba(241,217,164,.18); border:1px dashed rgba(241,217,164,.14); pointer-events:none; }
  #ah-joy-ghost.gone{ opacity:0; }
  #ah-joy{ position:fixed; width:124px; height:124px; margin:-62px 0 0 -62px; border-radius:50%; opacity:0; pointer-events:none; z-index:31;
    background:radial-gradient(circle at 50% 50%, rgba(30,22,52,.36), rgba(20,14,38,.10) 70%);
    box-shadow:inset 0 0 0 1.5px rgba(241,217,164,.35), 0 0 30px rgba(0,0,0,.28); transition:opacity .16s; will-change:transform; }
  #ah-joy.on{ opacity:1; }
  #ah-joy::before{ content:''; position:absolute; inset:18px; border-radius:50%; border:1px dashed rgba(255,236,190,.16); }
  #ah-knob{ position:absolute; left:50%; top:50%; width:50px; height:50px; margin:-25px; border-radius:50%;
    background:radial-gradient(circle at 42% 36%, rgba(255,246,214,.5), rgba(255,210,140,.16) 62%, rgba(255,190,90,.06));
    box-shadow:inset 0 0 0 1.5px rgba(255,236,190,.8), 0 4px 14px rgba(0,0,0,.35), 0 0 22px rgba(255,200,110,.25); will-change:transform; }

  /* 오른쪽 아래 액션 버튼 */
  #ah-actions{ position:fixed; right:calc(10px + env(safe-area-inset-right)); bottom:var(--ah-safe-b); display:grid; grid-template-columns:repeat(2, 58px);
    gap:8px; z-index:32; pointer-events:auto; }
  .ah-btn{ all:unset; position:relative; height:58px; border-radius:50%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:0;
    cursor:pointer; touch-action:none; color:var(--ah-gold2);
    background:radial-gradient(circle at 38% 30%, rgba(56,43,92,.82), rgba(18,12,34,.74) 68%);
    box-shadow:inset 0 0 0 1px rgba(241,217,164,.34), inset 0 1px 0 rgba(255,255,255,.10), 0 8px 22px rgba(0,0,0,.38);
    transition:transform .12s cubic-bezier(.2,.9,.3,1.5), box-shadow .18s, background .18s; will-change:transform; }
  .ah-btn .em{ font-size:19px; line-height:1; filter:drop-shadow(0 0 7px rgba(255,200,110,.45)); }
  .ah-btn small{ font-size:8.5px; letter-spacing:.02em; opacity:.85; margin-top:1px; }
  .ah-btn:active, .ah-btn.down{ transform:scale(.92); box-shadow:inset 0 0 0 1px rgba(255,236,190,.9), 0 0 26px rgba(255,190,90,.45); }
  .ah-btn.sel{ background:radial-gradient(circle at 38% 30%, rgba(120,92,50,.8), rgba(48,34,22,.78) 70%);
    box-shadow:inset 0 0 0 1.5px rgba(255,226,160,.95), 0 0 24px rgba(255,190,90,.42); }
  .ah-btn .num{ position:absolute; top:-3px; left:-3px; width:16px; height:16px; border-radius:50%; display:grid; place-items:center;
    font-size:8.5px; color:#1a1226; background:linear-gradient(180deg,#ffe9bd,#e8c98c); box-shadow:0 2px 6px rgba(0,0,0,.4); }

  /* 위쪽 HUD */
  #ah-hud{ position:fixed; left:calc(10px + env(safe-area-inset-left)); bottom:var(--ah-safe-b); z-index:34; display:flex; flex-direction:column; gap:5px; pointer-events:none; align-items:flex-start; }
  #ah-hud .row{ display:flex; gap:5px; pointer-events:auto; }
  .ah-pill{ all:unset; display:flex; align-items:center; gap:5px; padding:6px 11px; border-radius:999px; cursor:pointer;
    font-size:10px; letter-spacing:.04em; color:#fff2d6; background:linear-gradient(180deg, rgba(30,22,52,.92), rgba(14,10,28,.9));
    box-shadow:inset 0 0 0 1px rgba(241,217,164,.4), 0 6px 16px rgba(0,0,0,.4); }
  .ah-pill.on{ background:linear-gradient(180deg, rgba(120,92,50,.9), rgba(40,28,18,.9)); box-shadow:inset 0 0 0 1px rgba(255,236,190,.9), 0 0 18px rgba(255,190,90,.4); }
  .ah-pill .dot{ width:6px; height:6px; border-radius:50%; background:#6cf08a; box-shadow:0 0 6px #6cf08a; display:none; }
  .ah-pill.on .dot{ display:block; }

  #ah-cards{ display:none; gap:5px; pointer-events:none; }
  .ah-root.hand #ah-cards{ display:flex; }
  .ah-card{ min-width:74px; padding:4px 7px 5px; border-radius:10px; font-size:9px; color:rgba(246,234,208,.9);
    background:linear-gradient(180deg, rgba(24,17,42,.9), rgba(12,9,24,.86)); box-shadow:inset 0 0 0 1px rgba(241,217,164,.22); }
  .ah-card b{ display:block; font-weight:600; font-size:8.5px; letter-spacing:.08em; color:rgba(241,217,164,.8); }
  .ah-card .sk{ display:block; margin-top:2px; font-size:9.5px; white-space:nowrap; }
  .ah-card.on{ box-shadow:inset 0 0 0 1px rgba(255,236,190,.72); }
  .ah-card.sel{ box-shadow:inset 0 0 0 1px rgba(255,190,90,.9), 0 0 14px rgba(255,170,60,.28); }

  #ah-cam{ order:-1; width:88px; height:66px; border-radius:10px; object-fit:cover; transform:scaleX(-1); display:none;
    box-shadow:inset 0 0 0 1px rgba(241,217,164,.45), 0 6px 16px rgba(0,0,0,.45); background:#0b0716; }
  #ah-cam.on{ display:block; }

  /* 손가락 커서 */
  #ah-cur{ position:fixed; width:34px; height:34px; margin:-17px; border-radius:50%; pointer-events:none; z-index:33; opacity:0; transition:opacity .2s;
    box-shadow:0 0 0 1.5px rgba(255,244,214,.92), 0 0 16px rgba(255,200,110,.6), inset 0 0 12px rgba(255,200,110,.25); }
  #ah-cur.on{ opacity:1; }
  #ah-cur.pinch{ box-shadow:0 0 0 2.5px rgba(140,240,170,.95), 0 0 22px rgba(110,240,150,.6); }

  /* 토스트 */
  #ah-toast{ position:fixed; left:50%; bottom:calc(var(--ah-safe-b) + 226px); transform:translate(-50%,8px); z-index:36; padding:7px 14px; border-radius:999px; max-width:86vw;
    font-size:10.5px; color:#fff2d6; text-align:center; background:linear-gradient(180deg, rgba(40,28,64,.96), rgba(16,11,30,.94));
    box-shadow:inset 0 0 0 1px rgba(241,217,164,.55), 0 10px 26px rgba(0,0,0,.5); opacity:0; pointer-events:none; transition:opacity .2s, transform .2s; }
  #ah-toast.on{ opacity:1; transform:translate(-50%,0); }

  /* 도움말 */
  #ah-help{ position:fixed; inset:0; z-index:40; display:none; place-items:center; padding:16px; background:rgba(6,4,14,.82); }
  #ah-help.on{ display:grid; }
  #ah-help .card{ width:min(420px,92vw); max-height:82vh; overflow:auto; padding:16px 15px 13px; border-radius:18px; color:#f0e4d0;
    background:linear-gradient(180deg, rgba(34,26,50,.99), rgba(14,10,26,.99)); box-shadow:inset 0 0 0 1px rgba(255,220,150,.3), 0 22px 60px rgba(0,0,0,.6); }
  #ah-help h3{ margin:0 0 8px; font-size:14px; letter-spacing:.05em; color:#ffe9bd; }
  #ah-help p{ margin:0 0 7px; font-size:10.5px; line-height:1.62; opacity:.9; }
  #ah-help p b{ color:#ffe9bd; font-weight:600; }
  #ah-help button{ all:unset; display:block; width:100%; text-align:center; margin-top:8px; padding:9px 0; border-radius:10px; cursor:pointer;
    font-size:11.5px; color:#1a1226; background:linear-gradient(180deg,#ffe9bd,#e8c98c); }
  @media (max-height:620px){
    #ah-actions{ grid-template-columns:repeat(2,52px); gap:6px; }
    .ah-btn{ height:52px; } .ah-btn .em{ font-size:17px; }
    #ah-joy-ghost{ bottom:calc(var(--ah-safe-b) + 150px); }
  }
  `;
  const style = document.createElement('style');
  style.id = 'ah-style';
  style.textContent = CSS;
  document.head.appendChild(style);

  /* ═════════════ 2. 화면 ═════════════ */
  const root = document.createElement('div');
  root.className = 'ah-root';
  root.innerHTML = `
    <div class="ah-layer" id="ah-look"></div>
    <div class="ah-layer" id="ah-move"></div>
    <div id="ah-joy-ghost"><span>이동</span></div>
    <div id="ah-joy"><div id="ah-knob"></div></div>
    <div id="ah-actions"></div>
    <div id="ah-hud">
      <div class="row">
        <button class="ah-pill" id="ah-hand"><span>🖐</span><span id="ah-hand-lb">손 시뮬레이션</span><span class="dot"></span></button>
        <button class="ah-pill" id="ah-start"><span>▶</span><span>시작</span></button>
        <button class="ah-pill" id="ah-help-btn"><span>?</span></button>
      </div>
      <div id="ah-cards">
        <div class="ah-card" data-h="Right"><b>오른손</b><span class="sk">—</span></div>
        <div class="ah-card" data-h="Left"><b>왼손</b><span class="sk">—</span></div>
      </div>
      <video id="ah-cam" autoplay playsinline muted></video>
    </div>
    <div id="ah-cur"></div>
    <div id="ah-toast"></div>
    <div id="ah-help"><div class="card">
      <h3>🎮 ${CFG.title} 조작</h3>
      <p><b>아래 절반</b> 어디를 눌러도 그 자리에 조이스틱이 생겨요(이동). <b>위 절반</b>을 끌면 시점이 돌아가요.</p>
      <p><b>오른쪽 아래 버튼</b>은 본편과 같은 액션이에요. <b>${CFG.title}</b>에는 ${CFG.actions.map((a) => a.em + ' ' + a.label).join(' · ')}.</p>
      <p><b>🖐 손 시뮬레이션</b> — 오른손 <b>1~4손가락</b>으로 1~4번 액션 장전, 왼손 1~4로 5~8번. <b>주먹</b>을 쥐면 발동하고, 계속 쥐고 있으면 차징형은 이어져요. <b>새끼손가락만</b> 세우면 손을 움직여 시점을 돌려요. <b>엄지+검지 핀치</b>는 그 자리를 톡 누르는 것과 같아요.</p>
      <p>손 인식은 기기 카메라를 써요. 화면 밖으로 나가면 저절로 꺼지고, 터치만으로도 모두 할 수 있어요.</p>
      <button id="ah-help-close">알겠어요</button>
    </div></div>`;
  document.body.appendChild(root);
  const el = (s) => root.querySelector(s);
  const $id = (s) => document.getElementById(s);

  /* 액션 버튼 */
  const actBar = $id('ah-actions');
  CFG.actions.forEach((a, i) => {
    const b = document.createElement('button');
    b.className = 'ah-btn';
    b.dataset.act = a.id;
    b.innerHTML = `<span class="em">${a.em}</span><small>${a.label}</small>${i < 8 ? `<span class="num">${i + 1}</span>` : ''}`;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pressAction(a, true, 'btn'); });
    const up = (e) => { e.preventDefault(); e.stopPropagation(); pressAction(a, false, 'btn'); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    actBar.appendChild(b);
  });
  const btnOf = (id) => actBar.querySelector(`.ah-btn[data-act="${id}"]`);

  /* ═════════════ 3. 게임 입력에 그대로 넣기 ═════════════ */
  const KEYCHAR = {
    Space: ' ', ShiftLeft: 'Shift', ShiftRight: 'Shift', Tab: 'Tab', Enter: 'Enter', Escape: 'Escape',
    KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyE: 'e', KeyQ: 'q', KeyF: 'f', KeyR: 'r', KeyV: 'v',
    KeyH: 'h', KeyG: 'g', KeyC: 'c', KeyZ: 'z', KeyX: 'x', KeyT: 't', KeyM: 'm', KeyP: 'p',
  };
  function keyEvt(type, code) {
    try {
      window.dispatchEvent(new KeyboardEvent(type, {
        code, key: KEYCHAR[code] || code, bubbles: true, cancelable: true,
        shiftKey: code.startsWith('Shift'),
      }));
    } catch (e) { }
  }
  function holdKey(code) {
    if (!code || V.keys.has(code)) return;
    V.keys.add(code);
    // 게임이 읽는 입력 집합에도 바로 넣어요 — 캡처 단계에서 키를 먹는 화면(제목 메뉴 등)이 있어도 조작이 끊기지 않게
    const inp = inputOf();
    try { inp?.keys?.add?.(code); inp?.pressed?.add?.(code); } catch (e) { }
    keyEvt('keydown', code);
  }
  function releaseKey(code) {
    if (!code || !V.keys.has(code)) return;
    V.keys.delete(code);
    const inp = inputOf();
    try { inp?.keys?.delete?.(code); } catch (e) { }
    keyEvt('keyup', code);
  }
  function tapKey(code) {
    holdKey(code);
    setTimeout(() => releaseKey(code), 110);
  }

  /** 게임이 읽는 입력 손잡이(lab.input) — Solar·Small Magic 모두 여기에 키·마우스 상태가 있어요 */
  function inputOf() {
    const lab = window.lab;
    return lab?.input || lab?.controls || null;
  }
  /** 위 절반 드래그 → 게임이 매 프레임 읽는 mouse.x/y 에 그대로 더해요 (원본 감도 그대로) */
  const LOOK_GAIN = 1.8;
  function feedLook(dx, dy) {
    const inp = inputOf();
    if (inp?.mouse) { inp.mouse.x += dx * LOOK_GAIN; inp.mouse.y += dy * LOOK_GAIN; return true; }
    V.look.x += dx * LOOK_GAIN; V.look.y += dy * LOOK_GAIN;   // 손잡이가 아직 없을 때의 대기분
    return false;
  }
  function feedWheel(d) {
    const inp = inputOf();
    if (inp?.mouse) inp.mouse.wheel += d;
  }

  /* ═════════════ 4. 액션 ═════════════ */
  function pressAction(a, on, from) {
    if (!a) return;
    if (on) {
      V.active = a.id;
      btnOf(a.id)?.classList.add('down');
      if (a.api === 'cast') { try { window.lab?.spells?.press?.(); } catch (e) { } }
      else if (a.api === 'ward') { try { window.lab?.me?.press?.('ward', true); } catch (e) { } }
      else if (a.key) holdKey(a.key);
      if (!a.hold) {
        // 탭형은 잠깐 뒤 스스로 풀어요
        setTimeout(() => { if (V.active === a.id) pressAction(a, false, from); }, 120);
      }
    } else {
      if (V.active === a.id) V.active = null;
      btnOf(a.id)?.classList.remove('down');
      if (a.api === 'cast') { try { window.lab?.spells?.release?.(); } catch (e) { } }
      else if (a.api === 'ward') { try { window.lab?.me?.press?.('ward', false); } catch (e) { } }
      else if (a.key) releaseKey(a.key);
    }
  }
  function releaseAll() {
    CFG.actions.forEach((a) => pressAction(a, false, 'reset'));
    V.keys.forEach((c) => keyEvt('keyup', c)); V.keys.clear();
    V.move.x = V.move.y = 0; V.handLook.x = V.handLook.y = 0;
    paintJoy(0, 0, false);
  }

  /* ═════════════ 5. 아래 절반 — 플로팅 조이스틱 ═════════════ */
  const joy = $id('ah-joy'), knob = $id('ah-knob'), ghost = $id('ah-joy-ghost');
  const joyState = { id: -1, ox: 0, oy: 0, r: 58 };
  const moveKeys = { w: 'KeyW', s: 'KeyS', a: 'KeyA', d: 'KeyD' };

  function paintJoy(dx, dy, on) {
    if (!on) { joy.classList.remove('on'); return; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  function setMove(x, y) {
    V.move.x = x; V.move.y = y;
    const dead = 0.26;
    // 8방향 — 게임이 듣는 WASD 와 똑같이 (대각선은 정규화)
    const kx = x > dead ? 1 : x < -dead ? -1 : 0;
    const ky = y > dead ? 1 : y < -dead ? -1 : 0;
    if (kx > 0) holdKey(moveKeys.d); else releaseKey(moveKeys.d);
    if (kx < 0) holdKey(moveKeys.a); else releaseKey(moveKeys.a);
    if (ky < 0) holdKey(moveKeys.w); else releaseKey(moveKeys.w);
    if (ky > 0) holdKey(moveKeys.s); else releaseKey(moveKeys.s);
  }

  const moveLayer = $id('ah-move');
  moveLayer.addEventListener('pointerdown', (e) => {
    if (V.modal) return;
    e.preventDefault(); e.stopPropagation();
    if (joyState.id >= 0) return;
    joyState.id = e.pointerId;
    joyState.ox = e.clientX; joyState.oy = e.clientY;
    joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px';
    joy.classList.add('on'); ghost.classList.add('gone');
    try { moveLayer.setPointerCapture(e.pointerId); } catch (err) { }
    setMove(0, 0);
  });
  moveLayer.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyState.id) return;
    e.preventDefault();
    let dx = e.clientX - joyState.ox, dy = e.clientY - joyState.oy;
    const d = Math.hypot(dx, dy);
    if (d > joyState.r) { dx = dx / d * joyState.r; dy = dy / d * joyState.r; }
    paintJoy(dx, dy, true);
    setMove(dx / joyState.r, dy / joyState.r);
  });
  const endJoy = (e) => {
    if (e.pointerId !== joyState.id) return;
    joyState.id = -1;
    joy.classList.remove('on');
    paintJoy(0, 0, false);
    setMove(0, 0);
  };
  moveLayer.addEventListener('pointerup', endJoy);
  moveLayer.addEventListener('pointercancel', endJoy);

  /* ═════════════ 6. 위 절반 — 시점 드래그 ═════════════ */
  const lookLayer = $id('ah-look');
  const lookState = { id: -1, x: 0, y: 0, moved: 0 };
  lookLayer.addEventListener('pointerdown', (e) => {
    if (V.modal) return;
    e.preventDefault(); e.stopPropagation();
    lookState.id = e.pointerId; lookState.x = e.clientX; lookState.y = e.clientY; lookState.moved = 0;
    try { lookLayer.setPointerCapture(e.pointerId); } catch (err) { }
  });
  lookLayer.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookState.id) return;
    e.preventDefault();
    const dx = e.clientX - lookState.x, dy = e.clientY - lookState.y;
    lookState.x = e.clientX; lookState.y = e.clientY;
    lookState.moved += Math.abs(dx) + Math.abs(dy);
    feedLook(dx, dy);
  });
  const endLook = (e) => { if (e.pointerId === lookState.id) lookState.id = -1; };
  lookLayer.addEventListener('pointerup', endLook);
  lookLayer.addEventListener('pointercancel', endLook);

  /* ═════════════ 7. 손 시뮬레이션 ═════════════ */
  const handBtn = $id('ah-hand'), handLb = $id('ah-hand-lb'), cam = $id('ah-cam'), cur = $id('ah-cur');
  let toastTimer = 0;
  function toast(msg, ms = 1900) {
    const t = $id('ah-toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), ms);
  }

  function setHandLabel(txt, on) {
    handLb.textContent = txt;
    handBtn.classList.toggle('on', !!on);
  }

  async function startHand() {
    if (H.on) return true;
    setHandLabel('카메라 …', true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      H.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
      });
      H.video = cam;
      H.video.srcObject = H.stream;
      await H.video.play().catch(() => { });
      H.on = true; H.err = ''; cur.classList.add('on'); root.classList.add('hand');
      cam.classList.add('on');
      setHandLabel('손 인식 중', true);
      await startWorker();
      if (!H.timer) H.timer = setInterval(inferTick, 90);
      toast('🖐 손 시뮬레이션 켜짐 · 1~4손가락으로 장전, 주먹으로 발동', 2600);
      return true;
    } catch (e) {
      H.err = String(e?.name || e?.message || e).slice(0, 60);
      stopHand(true);
      toast('🖐 손 인식은 카메라 허용이 필요해요 · 터치 버튼으로도 모두 할 수 있어요', 3200);
      return false;
    }
  }

  async function startWorker() {
    try {
      if (!H.worker) {
        const w = new Worker('../../handworker.js?v=1.4.2', { type: 'module' });
        await new Promise((res, rej) => {
          const to = setTimeout(() => rej(new Error('worker timeout')), 20000);
          w.onmessage = (e) => {
            if (e.data?.t === 'ready') { clearTimeout(to); res(); }
            else if (e.data?.t === 'error') { clearTimeout(to); rej(new Error(e.data.msg)); }
          };
          w.onerror = (ev) => { clearTimeout(to); rej(new Error(ev.message || 'worker error')); };
          w.postMessage({ t: 'init', numHands: 2, flip: true });
        });
        H.worker = w;
        w.onmessage = (ev) => {
          const m = ev.data; if (!m) return;
          if (m.t === 'lm') { H.busy = false; onHands(m.hands || []); }
        };
        w.onerror = () => { H.err = 'worker'; };
      }
      H.ready = true; H.mode = 'worker';
    } catch (e) {
      H.ready = false; H.mode = '';
      H.err = String(e?.message || e).slice(0, 60);
      setHandLabel('손 인식 쉼', false);
      toast('이 기기에서는 손 추론을 열지 못했어요 · 터치로 조작해 주세요', 2800);
    }
  }

  function stopHand(silent) {
    clearInterval(H.timer); H.timer = 0;
    try { H.worker?.terminate?.(); } catch (e) { }
    H.worker = null; H.ready = false; H.busy = false;
    if (H.stream) { H.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { } }); H.stream = null; }
    if (H.video) { try { H.video.srcObject = null; } catch (e) { } }
    H.on = false; H.mode = ''; root.classList.remove('hand');
    for (const h of [H.hands.Right, H.hands.Left]) { h.present = false; h.shape = 'none'; h.holding = false; h.slot = -1; }
    cur.classList.remove('on'); cam.classList.remove('on');
    V.handLook.x = V.handLook.y = 0;
    setHandLabel(H.err ? '손 인식 쉼' : '손 시뮬레이션', false);
    paintCards();
    releaseHandHolds();
    if (!silent) { setHandLabel('손 시뮬레이션', false); toast('🖐 손 시뮬레이션 꺼짐', 1400); }
  }

  handBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (H.on) stopHand(); else startHand();
  });

  /* 손 추론 — 본편과 같은 320×240 그림만 일꾼에 보내요 */
  function inferTick() {
    const v = H.video;
    if (!H.on || !H.worker || H.busy) return;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    const t = now();
    if (t - H.lastAt < 70) return;
    H.lastAt = t;
    H.busy = true;
    createImageBitmap(v, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' })
      .catch(() => createImageBitmap(v))
      .then((bmp) => { if (!H.worker) { H.busy = false; bmp.close?.(); return; } H.worker.postMessage({ t: 'img', bmp, ts: t }, [bmp]); })
      .catch(() => { H.busy = false; });
  }

  const EXT_ON = [0.62, 0.55, 0.53, 0.49, 0.44];
  const EXT_OFF = [0.48, 0.42, 0.40, 0.37, 0.33];
  function readHand(h, lm, t) {
    const p = h.p;
    for (let i = 0; i < 21; i++) {
      const q = lm[i]; if (!q) continue;
      const x = 1 - q.x, y = q.y;   // 거울(자기 화면) 좌표 — 본편과 같아요
      if (h.warm) { p[i].x += (x - p[i].x) * 0.62; p[i].y += (y - p[i].y) * 0.62; }
      else { p[i].x = x; p[i].y = y; }
    }
    h.warm = true;
    const size = Math.max(0.02, Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y));
    h.size = size;
    const cr0 = (p[5].x - p[0].x) * (p[17].y - p[0].y) - (p[5].y - p[0].y) * (p[17].x - p[0].x);
    const norm = Math.abs(cr0) / Math.max(0.00001, size * size);
    h.edge = norm < 0.34;
    if (!h.edge) {
      const ratio = (tip, mcp) => Math.hypot(p[tip].x - p[mcp].x, p[tip].y - p[mcp].y) / size;
      const pairs = [[4, 5], [8, 5], [12, 9], [16, 13], [20, 17]];
      for (let i = 0; i < 5; i++) {
        const r = ratio(pairs[i][0], pairs[i][1]);
        h.ext[i] = h.ext[i] ? r > EXT_OFF[i] : r > EXT_ON[i];
      }
      h.thumb = h.ext[0];
      h.fingers = (h.ext[1] ? 1 : 0) + (h.ext[2] ? 1 : 0) + (h.ext[3] ? 1 : 0) + (h.ext[4] ? 1 : 0);
    }
    h.sx = (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5;
    h.sy = (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5;
    // 모양 (히스테리시스 — 깜빡임 방지)
    const raw = shapeOf(h);
    if (raw !== h.raw) { h.raw = raw; h.rawAt = t; }
    const dwell = raw === 'fist' ? 55 : 80;
    if (raw !== h.shape && t - h.rawAt > dwell) { h.shape = raw; h.shapeAt = t; }
    return h;
  }
  function shapeOf(h) {
    const f = h.fingers;
    if (f === 0) return 'fist';
    if (f === 4) return h.thumb ? 'palm' : 'four';
    if (f === 1) return h.ext[1] ? 'one' : (h.ext[4] ? 'pinky' : 'other');
    if (f === 2) return h.ext[1] && h.ext[2] ? 'two' : 'other';
    if (f === 3) return 'three';
    return 'other';
  }
  function pinchOf(h) {
    const d = Math.hypot(h.p[4].x - h.p[8].x, h.p[4].y - h.p[8].y) / Math.max(0.03, h.size);
    return d < 0.52;
  }

  function onHands(list) {
    const seen = { Right: false, Left: false };
    const t = now();
    for (const m of list) {
      const side = m.side === 'Left' ? 'Left' : m.side === 'Right' ? 'Right' : '';
      if (!side || !m.lm || m.lm.length < 21) continue;
      const h = H.hands[side];
      readHand(h, m.lm, t);
      h.present = true; h.at = t; seen[side] = true;
      onHandGesture(h, t);
    }
    for (const side of ['Right', 'Left']) {
      const h = H.hands[side];
      if (!seen[side]) { h.present = false; h.shape = 'none'; h.fingers = 0; if (h.holding) { h.holding = false; releaseHandHolds(); } }
    }
    // 핀치 커서는 보이는 손을 따라가요
    const pick = H.hands.Right.present ? H.hands.Right : (H.hands.Left.present ? H.hands.Left : null);
    if (pick) {
      H.cursor.x = pick.sx; H.cursor.y = pick.sy;
      cur.style.left = (pick.sx * innerWidth) + 'px';
      cur.style.top = (pick.sy * innerHeight) + 'px';
      cur.classList.add('on');
    } else if (!H.on) cur.classList.remove('on');
    paintCards();
  }

  /* 손가락 → 액션 */
  function slotFor(h) {    if (!h.fingers || h.fingers > 4) return -1;
    return (h.side === 'Right' ? 0 : 4) + (h.fingers - 1);
  }
  function selectSlot(slot) {
    if (slot < 0 || slot >= CFG.actions.length) return;
    if (slot === V.sel) return;
    V.sel = slot;
    const a = CFG.actions[slot];
    actBar.querySelectorAll('.ah-btn').forEach((b) => b.classList.toggle('sel', b.dataset.act === a.id));
    toast(`${a.em} ${slot + 1}번 · ${a.label} 장전`, 900);
    paintCards();
  }
  function onHandGesture(h, t) {
    const shape = h.shape;
    if (shape === 'pinky') {
      // 🤙 새끼손가락만 — 손 위치로 시점을 돌려요 (본편과 같은 자유 시선)
      const dx = Math.abs(h.sx - 0.5) > 0.09 ? (h.sx - 0.5) : 0;
      const dy = Math.abs(h.sy - 0.5) > 0.09 ? (h.sy - 0.5) : 0;
      V.handLook.x = dx * 2.4;
      V.handLook.y = dy * 1.6;
      if (h.holding) { h.holding = false; releaseHandHolds(); }
      return;
    }
    V.handLook.x = 0; V.handLook.y = 0;

    if (pinchOf(h) && t - H.cursor.pinchAt > 420) {
      H.cursor.pinchAt = t;
      cur.classList.add('pinch');
      setTimeout(() => cur.classList.remove('pinch'), 240);
      clickAt(h.sx * innerWidth, h.sy * innerHeight);
    }

    if (shape === 'fist') {
      if (!h.holding) {
        h.holding = true; h.fistAt = t;
        const a = CFG.actions[V.sel];
        if (a) { pressAction(a, true, 'hand'); toast(`${a.em} ${a.label}`, 700); }
      }
      return;
    }
    if (h.holding) { h.holding = false; releaseHandHolds(); }

    if (shape === 'palm') {
      const ward = CFG.actions.find((a) => a.id === 'ward');
      if (ward && t - (h.palmAt || 0) > 900) { h.palmAt = t; pressAction(ward, true, 'hand'); setTimeout(() => pressAction(ward, false, 'hand'), 260); }
      return;
    }
    const slot = slotFor(h);
    if (slot >= 0) selectSlot(slot);
  }
  function releaseHandHolds() {
    CFG.actions.forEach((a) => { if (V.active === a.id) pressAction(a, false, 'hand'); });
  }
  function paintCards() {
    for (const side of ['Right', 'Left']) {
      const h = H.hands[side];
      const card = root.querySelector(`.ah-card[data-h="${side}"]`);
      if (!card) continue;
      const sk = card.querySelector('.sk');
      card.classList.toggle('on', h.present);
      card.classList.toggle('sel', h.present && h.fingers > 0 && slotFor(h) === V.sel);
      if (!H.on) { sk.textContent = '—'; continue; }
      if (!h.present) { sk.textContent = '—'; continue; }
      if (h.shape === 'pinky') sk.textContent = '🤙 시선';
      else if (h.shape === 'fist') sk.textContent = '✊ 발동';
      else if (h.shape === 'palm') sk.textContent = '🖐 방어';
      else {
        const slot = slotFor(h), a = CFG.actions[slot];
        sk.textContent = a ? `${h.fingers}✋ ${a.em}${a.label}` : `${h.fingers}✋`;
      }
    }
  }
  /** 손가락 끝으로 화면을 톡 — 시작 화면·UI도 손으로 넘길 수 있게 */
  function clickAt(x, y) {
    const el2 = document.elementFromPoint(clamp(x, 1, innerWidth - 1), clamp(y, 1, innerHeight - 1));
    if (!el2) return;
    const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 77, pointerType: 'touch', isPrimary: true };
    try { el2.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) { }
    // 캔버스에 메뉴를 그리는 게임(Solar)은 mousedown 을 들어요 — 휴대폰 탭이 만들어 주는 것과 같게
    try { el2.dispatchEvent(new MouseEvent('mousedown', o)); } catch (e) { }
    try { el2.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })); } catch (e) { }
    try { el2.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 })); } catch (e) { }
    try { el2.dispatchEvent(new MouseEvent('click', { ...o, buttons: 0 })); } catch (e) { }
  }

  /* ═════════════ 8. 시작 버튼 — iframe 안에서도 첫 화면을 넘겨요 ═════════════ */
  function visible(e) {
    if (!e) return false;
    const s = getComputedStyle(e);
    return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && e.getBoundingClientRect().width > 2;
  }
  $id('ah-start').addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    // 1) 게임이 열어 둔 공개 손잡이(lab.begin) — Small Magic의 'Click to begin'이에요
    try { if (typeof window.lab?.begin === 'function') { window.lab.begin(); toast('▶ 게임을 시작해요', 1200); return; } } catch (err) { }
    // 2) DOM 로비·일시정지·첫 화면이 있으면 그 한가운데를 톡
    const ids = ['title', 'lobby', 'pause', 'grab', 'veil'];
    for (const id of ids) {
      const n = document.getElementById(id);
      if (n && visible(n)) {
        const r = n.getBoundingClientRect();
        clickAt(r.left + r.width / 2, r.top + r.height / 2);
        toast('▶ 게임을 시작해요', 1200);
        return;
      }
    }
    // 3) Solar처럼 메뉴를 화면에 직접 그리는 게임 — 메뉴 가운데(첫 항목 'Begin')를 톡 누르고,
    //    안 되면 위아래로 한 번씩 더 짚어 봐요. (서브메뉴가 열려 있으면 Esc로 먼저 나와요)
    if (window.lab?.menu?.state) {
      const retry = [0.48, 0.44, 0.52, 0.40];
      retry.forEach((fy, i) => setTimeout(() => {
        if (window.lab?.menu?.state === 'title') {
          if (i > 0) tapKey('Escape');
          setTimeout(() => clickAt(innerWidth / 2, innerHeight * fy), 160);
        }
      }, 200 + i * 700));
      toast('▶ 게임을 시작해요', 1200);
      return;
    }
    // 4) 그 밖에는 Enter
    tapKey('Enter');
    toast('▶ 게임을 시작해요', 1200);
  });

  /* ? 도움말 */
  const help = $id('ah-help');
  $id('ah-help-btn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); help.classList.add('on'); });
  $id('ah-help-close').addEventListener('click', () => help.classList.remove('on'));
  help.addEventListener('pointerdown', (e) => { if (e.target === help) help.classList.remove('on'); });

  /* ═════════════ 9. 매 프레임 — 손 시선·모달 감지 ═════════════ */
  /* 모달(로비·마법책·일시정지·캔버스 메뉴) 감지는 rAF와 따로 돌려요 —
     프레임이 드문 기기에서도 터치 층이 제때 물러나게 */
  setInterval(() => {
    V.modal = isModal();
    root.classList.toggle('ah-paused', V.modal);
  }, 180);

  let lastT = now();
  function frame() {
    H.frames = (H.frames || 0) + 1;
    const t = now();
    const dt = clamp((t - lastT) / 1000, 0.004, 0.05); lastT = t;
    if (V.handLook.x || V.handLook.y) feedLook(V.handLook.x * 26 * dt, V.handLook.y * 18 * dt);
    if (V.look.x || V.look.y) { feedLook(V.look.x, V.look.y); V.look.x = V.look.y = 0; }
    requestAnimationFrame(frame);
  }
  function isModal() {
    // Solar처럼 메뉴를 캔버스에 직접 그리는 게임도 있어요 — 게임이 알려 주는 상태가 있으면 그걸 먼저 봐요
    const ms = window.lab?.menu?.state;
    if (ms && ms !== 'play' && ms !== 'loading') return true;
    if (visible(document.getElementById('title'))) return true;
    const lobby = document.getElementById('lobby');
    if (lobby && !lobby.hidden && visible(lobby)) return true;
    const pause = document.getElementById('pause');
    if (pause && !pause.hidden) return true;
    const book = document.getElementById('book');
    if (book && !book.hidden) return true;
    return false;
  }
  requestAnimationFrame(frame);

  /* 첫 화면이 남아 있으면 한 번만 알려 줘요 — iframe 안에서는 캔버스 메뉴를 만지기 어려워서요 */
  setTimeout(() => { if (!H.on) toast('▶ 시작을 누르면 바로 시작해요 · 아래 절반은 이동, 위 절반은 시점', 3000); }, 2600);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    releaseAll();                       // 화면을 떠나면 눌린 키·조이스틱을 꼭 놓아요
    if (H.on) stopHand(true);
  });
  window.addEventListener('pagehide', () => releaseAll());

  /* ═════════════ 10. 바깥(검사·본편)에서 쓰는 손잡이 ═════════════ */
  /** 검사용 — 카메라 없이 손 21점을 만들어 실제와 같은 경로(onHands)로 흘려 보내요. */
  function fakeHand(n = 2, palmX = 0.5, palmY = 0.68, pinch = false, optsOnly = '') {
    const q = (x, y) => ({ x, y, z: 0 });
    const pts = Array.from({ length: 21 }, () => q(palmX, palmY));
    const wY = 0.62;
    pts[0] = q(palmX, wY + 0.10);
    pts[9] = q(palmX, wY + 0.10 - 0.16);
    pts[5] = q(palmX - 0.05, wY - 0.035);
    pts[13] = q(palmX + 0.045, wY - 0.04);
    pts[17] = q(palmX + 0.075, wY - 0.02);
    const hand = { 4: [pts[5], [palmX - 0.075, wY - 0.10]], 8: [pts[5], [palmX - 0.06, wY - 0.135]], 12: [pts[9], [palmX, wY - 0.145]], 16: [pts[13], [palmX + 0.05, wY - 0.135]], 20: [pts[17], [palmX + 0.08, wY - 0.115]] };
    const tips = [4, 8, 12, 16, 20];
    tips.forEach((tip, i) => {
      const [m, t] = hand[tip];
      const ext = optsOnly === 'pinky' ? i === 4 : (i === 0 ? n >= 5 : n >= i);
      const k = ext ? 1 : 0.22;
      let x = m.x + (t[0] - m.x) * k, y = m.y + (t[1] - m.y) * k;
      if (pinch && i === 0) { x = pts[8].x + 0.012; y = pts[8].y; }
      pts[tip] = q(x, y);
    });
    // 검지 끝(8)은 먼저 놓고 엄지를 거기에 붙이기 위해 순서를 한 번 더
    if (pinch) { pts[4] = q(pts[8].x + 0.01, pts[8].y); }
    return pts;
  }

  window.ArcadeHands = {
    slug, ready: true,
    get actions() { return CFG.actions.map((a) => ({ id: a.id, label: a.label, key: a.key || null, hold: !!a.hold, api: a.api || null })); },
    press(id, on = true) { const a = CFG.actions.find((x) => x.id === id); if (!a) return false; pressAction(a, on, 'api'); return true; },
    move(x, y) { setMove(x, y); return { x: V.move.x, y: V.move.y }; },
    look(dx, dy) { feedLook(dx, dy); return true; },
    wheel(d) { feedWheel(d); return true; },
    select(i) { selectSlot(i); return V.sel; },
    start() { return startHand(); },
    stop() { stopHand(); },
    click(x, y) { clickAt(x, y); },
    modalNow() { return isModal(); },
    frames() { return H.frames || 0; },
    _simulate(side = 'Right', n = 2, opts = {}) {
      const lm = fakeHand(n, opts.palmX ?? 0.5, opts.palmY ?? 0.68, !!opts.pinch, opts.only || '');
      onHands([{ side: side === 'Left' ? 'Left' : 'Right', score: 1, lm }]);
      return H.hands[side === 'Left' ? 'Left' : 'Right'].shape;
    },
    keys() { const inp = inputOf(); return inp?.keys ? [...inp.keys] : [...V.keys]; },
    state() {
      const inp = inputOf();
      return {
        slug, hand: { on: H.on, ready: H.ready, mode: H.mode, err: H.err, fingers: { Right: H.hands.Right.fingers, Left: H.hands.Left.fingers }, shape: { Right: H.hands.Right.shape, Left: H.hands.Left.shape } },
        sel: V.sel, active: V.active, move: { ...V.move },
        keys: inp?.keys ? [...inp.keys] : [...V.keys],
        buttons: CFG.actions.map((a) => a.id),
        modal: isModal(),
      };
    },
  };
  window.__ARCADE_HANDS = window.ArcadeHands;
})();
