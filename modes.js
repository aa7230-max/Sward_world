/* ⚔️ 소드 월드 v1.4.2 — 모드 허브 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   승룡님이 정하신 세 가지 놀이 방식이에요. 한 번에 갈아타요.

   🌿 자유월드 · 내 마을 수호
      넓은 다섯 마을을 여행하고, 내 마을을 짓고, 몰려오는 요괴를 막아요. (지금까지의 소드 월드)

   🥊 1:1 · AI 결투장
      무거운 자유월드를 접고 **결투장 한 맵만** 남겨요. 그 덕에 화면에 쓸 GPU를
      스킬 연출과 상대에게 몰아 줄 수 있어요(결투장에서는 해상도 상한도 한 단계 올라가요).
      AI 라이벌과의 결투, 또는 친구와 온라인 1:1(초대 링크)을 여기서 바로 시작해요.

   🎮 리믹스 아케이드
      승룡님이 가져오신 Patch.gg 리믹스 3종(small-magic · solar · wyrdholm)을
      소드 월드 안에서 그대로 골라 놀아요. 뒤로 가기 한 번이면 소드 월드로 돌아와요.
      v1.4.2 — Terrarium(테라로 시작하는 게임)은 목록·파일에서 걷어냈어요.
      남은 게임에는 본편과 같은 손 시뮬레이션·위/아래 절반 터치 조작을 arcade-hands.js 로 이어 줬어요.

   이 파일은 게임 원본(main.js)을 건드리지 않고, hands.js가 넘겨준 손잡이(S)만 읽어요.
   새 텍스처·모델 파일 없음. */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);
const STORE = 'sword.mode';

/* 아케이드 3종 — 각 게임의 실제 정체성을 그대로 적어요(원본 README/BRIEF에서 확인). */
export const ARCADE = [
  {
    slug: 'small-magic', em: '🪄', name: 'Small Magic', by: 'bruno-de-padua',
    tag: '지팡이 마법 샌드박스',
    desc: '그림 같은 초원에서 지팡이 마법을 다루는 원본. (정식 판의 마법사·결투 모델은 Mixamo 라이선스라 이 사본에는 없어 연습 모드로 열려요.)',
  },
  {
    slug: 'solar', em: '🌅', name: 'Solar', by: 'blendi',
    tag: '작은 태양계 탐험',
    desc: '해 질 녘 붓터치로 그린 작은 태양계를 빠르게 오가며 행성과 궤도를 둘러보는 여행.',
  },
  {
    slug: 'wyrdholm', em: '🪓', name: 'Wyrdholm', by: 'blendi',
    tag: '북유럽 섬 생존', needs: 'player',
    desc: '아무것도 없이 도착한 북유럽 섬. 나무를 베고 집을 세우고 모닥불을 피워 겨울과 트롤을 견뎌요. (플레이어 모델이 Mixamo 라이선스라 이 사본에는 없어, 원본에서 열어야 시작돼요.)',
  },
];

export const MODES = [
  { id: 'free', em: '🌿', name: '자유월드 · 내 마을 수호', tag: '다섯 마을 여행 · 마을 건설 · 침입 방어' },
  { id: 'arena', em: '🥊', name: '1:1 · AI 결투장', tag: '결투장 한 맵에서 최고 화질로 겨루기' },
  { id: 'arcade', em: '🎮', name: '리믹스 아케이드', tag: '원본 리믹스 3종 · 손·터치 조작으로 플레이' },
];

export function mountModes({ S, lab, get, toast, log, combo, refreshUI }) {
  const M = {
    mode: 'free', hub: false, arcade: '', arcadeOpen: false, arena: null,
    t: 0, rival: null,
  };
  // 모드는 '이번에 고른 방식'만 기억해요 — 앱을 다시 열면 안전하게 자유월드에서 시작해요
  try { localStorage.removeItem(STORE); } catch (e) { }

  /* ═════════════ 화면(모드 허브 · 아케이드) ═════════════ */
  let elHub = null, elArc = null;
  function ensureUI() {
    if (!elHub) {
      elHub = document.createElement('div');
      elHub.id = 'hm-modes';
      elHub.innerHTML = `
        <div class="box">
          <header><b>🎛 놀이 방식</b><button class="x" aria-label="닫기">✕</button></header>
          <p class="lead">하고 싶은 방식으로 바로 갈아타요. 고른 방식은 지금 표시돼요.</p>
          <div class="cards">
            ${MODES.map((m) => `<button class="mcard" data-mode="${m.id}">
              <span class="em">${m.em}</span>
              <span class="tx"><b>${m.name}</b><small>${m.tag}</small></span>
              <span class="now">지금</span>
            </button>`).join('')}
          </div>
          <div class="arclist" id="hm-arc-list"></div>
          <div class="foot"><button class="close">닫기</button></div>
        </div>`;
      document.body.appendChild(elHub);
      elHub.addEventListener('pointerdown', (e) => {
        if (e.target === elHub || e.target.classList.contains('x') || e.target.classList.contains('close')) { e.preventDefault(); open(false); }
      });
      elHub.querySelectorAll('.mcard').forEach((b) => {
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault(); e.stopPropagation();
          const id = b.dataset.mode;
          if (id === 'arcade') { syncHub(); elHub.querySelector('.arclist')?.classList.toggle('on'); return; }
          open(false); set(id);
        });
      });
    }
    if (!elArc) {
      elArc = document.createElement('div');
      elArc.id = 'hm-arcade';
      elArc.innerHTML = `
        <div class="bar">
          <button class="back" aria-label="소드 월드로 돌아가기">⬅ 소드 월드로</button>
          <b id="hm-arc-name">리믹스 아케이드</b>
          <span id="hm-arc-by"></span>
          <button class="reload" aria-label="다시 시작">↻</button>
        </div>
        <iframe id="hm-arc-frame" title="리믹스 아케이드" allow="autoplay; fullscreen; gamepad; camera" referrerpolicy="no-referrer"></iframe>
        <div class="ah-note">🖐 손 시뮬레이션 · 아래 절반 이동 · 위 절반 시점</div>`;
      document.body.appendChild(elArc);
      elArc.querySelector('.back').addEventListener('pointerdown', (e) => { e.preventDefault(); closeArcade(); });
      elArc.querySelector('.reload').addEventListener('pointerdown', (e) => { e.preventDefault(); reloadArcade(); });
    }
    syncHub();
  }

  function syncHub() {
    if (!elHub) return;
    elHub.querySelectorAll('.mcard').forEach((b) => b.classList.toggle('on', b.dataset.mode === M.mode));
    const list = elHub.querySelector('#hm-arc-list');
    if (!list) return;
    if (!list.dataset.built) {
      list.dataset.built = '1';
      list.innerHTML = ARCADE.map((g) => `<button class="acard${g.needs ? ' needs' : ''}" data-slug="${g.slug}">
          <span class="em">${g.em}</span>
          <span class="tx"><b>${g.name} <i>by ${g.by}</i></b><small>${g.tag}${g.needs ? ' · 원본에서' : ''}</small><em>${g.desc}</em></span>
        </button>`).join('');
      list.querySelectorAll('.acard').forEach((b) => {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openArcade(b.dataset.slug); });
      });
    }
    list.classList.toggle('on', M.mode === 'arcade');
  }

  function open(on = true) {
    ensureUI();
    M.hub = !!on;
    elHub.classList.toggle('on', M.hub);
    if (M.hub) syncHub();
  }

  function openArcade(slug) {
    const g = ARCADE.find((q) => q.slug === slug);
    if (!g) return;
    if (g.needs === 'player') {
      toast('🪓 Wyrdholm은 플레이어 모델(Mixamo)이 원본 저장소에 담을 수 없어 이 사본에선 시작되지 않아요 · 원본 Patch.gg에서 열어 주세요', 4200);
      return;
    }
    ensureUI();
    M.arcade = slug; M.arcadeOpen = true;
    open(false);
    const fr = elArc.querySelector('#hm-arc-frame');
    const nm = elArc.querySelector('#hm-arc-name'), by = elArc.querySelector('#hm-arc-by');
    if (nm) nm.textContent = `${g.em} ${g.name}`;
    if (by) by.textContent = `${g.tag} · by ${g.by}`;
    if (fr) { fr.src = `./arcade/${g.slug}/index.html`; }
    elArc.classList.add('on');
    toast('🖐 손 시뮬레이션은 왼쪽 위 🖐 버튼 · 아래 절반은 이동, 위 절반은 시점이에요', 2800);
    document.body.classList.add('arcading');
    pauseGame(true);
    log(`아케이드 · ${g.name}`);
    try { window.dispatchEvent(new CustomEvent('sword:arcade', { detail: { slug, on: true } })); } catch (e) { }
  }

  function reloadArcade() {
    const fr = elArc?.querySelector('#hm-arc-frame');
    if (fr && M.arcade) { const s = fr.src; fr.src = 'about:blank'; setTimeout(() => { fr.src = s; }, 60); }
  }

  function closeArcade() {
    if (!M.arcadeOpen) return;
    M.arcadeOpen = false; M.arcade = '';
    const fr = elArc?.querySelector('#hm-arc-frame');
    if (fr) fr.src = 'about:blank';
    elArc?.classList.remove('on');
    document.body.classList.remove('arcading');
    pauseGame(false);
    toast('⚔️ 소드 월드로 돌아왔어요', 1500);
    log('아케이드 → 소드 월드');
    try { window.dispatchEvent(new CustomEvent('sword:arcade', { detail: { slug: '', on: false } })); } catch (e) { }
  }

  /* 게임 원본 그리기 루프를 잠깐 멈춰요 — 아케이드가 화면을 다 덮을 때 폰이 뜨거워지지 않게.
     (hands.js가 감싼 setAnimationLoop 덕분에 null을 넣어도 마지막 루프를 기억해요) */
  function pauseGame(on) {
    try {
      const r = S.lab?.renderer; if (!r) return;
      if (on) { r.__swordPaused = true; r.setAnimationLoop(null); }
      else { r.__swordPaused = false; if (r.__lastLoop) r.setAnimationLoop(r.__lastLoop); }
    } catch (e) { }
  }

  /* ═════════════ 🥊 결투장 모드 바 (다시 겨루기 · 온라인 1:1 · 나가기) ═════════════ */
  let elBar = null;
  function ensureBar() {
    if (elBar) return elBar;
    elBar = document.createElement('div');
    elBar.id = 'hm-arena-bar';
    elBar.innerHTML = `
      <div class="row">
        <button data-act="again">🔄 다시 겨루기</button>
        <button data-act="online">🌐 온라인 1:1</button>
        <button data-act="free">⬅ 자유월드로</button>
      </div>
      <div class="note" id="hm-arena-note">결투장 한 맵만 남겨 스킬에 성능을 몰아 줘요</div>`;
    document.body.appendChild(elBar);
    elBar.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const a = b.dataset.act;
      if (a === 'again') { startRival(); toast('🥊 새 상대를 결투장에 불렀어요', 1400); }
      else if (a === 'online') { try { S.pvp?.open?.(); } catch (err) { } toast('🌐 온라인 1:1 — 방을 만들거나 초대 코드를 넣어요', 2200); }
      else if (a === 'free') set('free');
    });
    return elBar;
  }
  function paintBar(on) {
    const b = ensureBar();
    b.classList.toggle('on', !!on);
    const note = b.querySelector('#hm-arena-note');
    if (note) {
      const d = S.realms?.state?.duel;
      note.textContent = !S.arena?.on ? '결투장을 펼치는 중…'
        : d ? `🥊 ${d.npc?.name || '라이벌'} · HP ${Math.round(d.hp)}/${Math.round(d.max)}`
          : '결투장 준비 완료 — 🔄 다시 겨루기로 상대를 불러요';
    }
  }

  /* ═════════════ 모드 바꾸기 ═════════════ */
  function set(id) {
    if (id === M.mode && id !== 'arena') { if (id === 'arcade') openArcade(M.arcade || 'small-magic'); return true; }
    if (M.arcadeOpen) closeArcade();
    if (id === 'free') { exitArena(false); M.mode = 'free'; }
    else if (id === 'arena') { M.mode = 'arena'; enterArena(); }
    else if (id === 'arcade') { M.mode = 'arcade'; enterArena(false); openArcade(M.arcade || 'small-magic'); }
    else return false;
    try { localStorage.setItem(STORE, M.mode); } catch (e) { }
    refreshUI?.();
    return true;
  }

  /* ═════════════ 🥊 결투장 모드 ═════════════ */
  function enterArena() {
    const world = lab?.world, feet = lab?.walker?.feet;
    if (!world || !feet) return false;
    S.mode = 'arena';
    S.arenaFocus = true;
    // 자유월드에 서 있던 자리를 기억해 두고, 나갈 때 꼭 그 자리로 돌려놓아요
    try { const f = lab.walker.feet; M.ret = { x: f.x, z: f.z, look: lab.walker.yaw || 0 }; } catch (e) { M.ret = null; }
    // 결투장은 지금 선 자리 앞쪽에 펼쳐요 (자유월드 지형은 통째로 숨겨요)
    try { S.arena?.enter('rival', { at: feet, yaw: lab.walker.yaw }); } catch (e) { log('결투장 준비 실패 · ' + (e?.message || e)); }
    // 결투장 진입이 어떤 이유로 일찍 끝났어도, 바깥 세계는 반드시 접혀 있게 한 번 더 확인해요(idempotent)
    try { S.realms?.setArena?.(true); } catch (e) { }
    try { for (const r of (S.realms?.regions || [])) if (r.group && r.group.visible) { r.__av = true; r.group.visible = false; } } catch (e) { }
    // 플레이어를 결투장 가운데로 — 모드에 들어오면 바로 겨룰 수 있게
    const c = S.arena?.centre;
    if (c) {
      try { lab.teleport(c.x, c.z, c.x + Math.sin(lab.walker.yaw || 0), c.z + Math.cos(lab.walker.yaw || 0)); } catch (e) { }
    }
    startRival();
    applyFocusQuality(true);
    paintBar(true);
    toast('🥊 1:1 · AI 결투장 — 스킬에 성능을 몰아 줍니다', 2200);
    combo('🥊 결투장 모드', 'AI 라이벌 · 온라인 1:1', 1900);
    log('결투장 모드');
    return true;
  }

  /** AI 라이벌을 결투장 안에 세우고 결투를 시작해요 (자유월드의 마을 챔피언). */
  function startRival() {
    const realms = S.realms; if (!realms) return;
    const c = S.arena?.centre; if (!c) return;
    if (realms.state?.duel) { try { realms.endDuel(false); } catch (e) { } }
    const list = realms.npcs || [];
    const fav = list.find((n) => !n.inDuel && n.defeated === false) || list[0];
    if (!fav) { log('결투 상대 없음'); return; }
    // 결투장 안 상대 위치 (플레이어 정면 8m)
    const yaw = lab?.walker?.yaw || 0;
    fav.x = c.x + Math.sin(yaw) * 8; fav.z = c.z + Math.cos(yaw) * 8;
    fav.y = (lab?.world?.ground ? lab.world.ground(fav.x, fav.z) : c.y) || 0;
    try { fav.g?.position?.set(fav.x, fav.y, fav.z); } catch (e) { }
    checkDuelProximity(realms, fav);
    let r = null;
    try { r = realms.challenge(fav.id, { force: true }); } catch (e) { log('결투 시작 실패 · ' + (e?.message || e)); }
    if (!r || !r.ok) {
      // 아주 가까이 붙여 한 번 더
      fav.x = c.x + Math.sin(yaw) * 5; fav.z = c.z + Math.cos(yaw) * 5;
      try { r = realms.challenge(fav.id); } catch (e) { }
    }
    M.rival = fav;
    if (!r || !r.ok) log('결투 시작 실패 · ' + (r?.why || '알 수 없음'));
    else log(`결투 vs ${fav.name}`);
  }

  function checkDuelProximity(realms, npc) {
    // challenge()는 14m 안이어야 시작해요 — 결투장 반경(≈11m) 안에 상대를 두니 늘 만족해요
    try {
      const f = lab.walker.feet;
      if (Math.hypot(f.x - npc.x, f.z - npc.z) > 13) {
        npc.x = f.x + Math.sin(lab.walker.yaw || 0) * 6;
        npc.z = f.z + Math.cos(lab.walker.yaw || 0) * 6;
        npc.y = lab.world.ground(npc.x, npc.z);
        npc.g?.position?.set(npc.x, npc.y, npc.z);
      }
    } catch (e) { }
  }

  function exitArena(announce = true) {
    if (!S.arenaFocus) { S.mode = 'free'; return; }
    try { if (S.realms?.state?.duel) S.realms.endDuel(false); } catch (e) { }
    try { S.arena?.exit(); } catch (e) { }
    S.arenaFocus = false; S.mode = 'free';
    M.rival = null;
    // 원래 서 있던 자리로 돌아가요 (결투장 위치가 저장 위치를 덮어쓰지 않게)
    if (M.ret) {
      try { lab.teleport(M.ret.x, M.ret.z, M.ret.x + Math.sin(M.ret.look), M.ret.z + Math.cos(M.ret.look)); } catch (e) { }
      try { const st = S.realms?.stats; if (st) { st.x = M.ret.x; st.z = M.ret.z; } } catch (e) { }
      M.ret = null;
    }
    paintBar(false);
    applyFocusQuality(false);
    if (announce) { toast('🌿 자유월드로 돌아왔어요', 1600); log('자유월드 복귀'); }
  }

  /** 결투장에서는 해상도 상한을 조금 올려요 — 화면에 남은 것이 결투장과 스킬뿐이라 여유가 있어요. */
  function applyFocusQuality(on) {
    S.arenaBoost = !!on;
    try { S.fitRenderSize?.(true); } catch (e) { }
  }

  /* ═════════════ 매 프레임 ═════════════ */
  function update(dt) {
    M.t += dt;
    if (S.arenaFocus && M.t - (M.barAt || 0) > 0.5) {
      M.barAt = M.t; paintBar(true);
      // 바깥 마을·지역이 다시 보이면 즉시 접어요 (결투장 밖 배경이 새어 나오지 않게)
      try { for (const r of (S.realms?.regions || [])) if (r.group && r.group.visible) { r.__av = true; r.group.visible = false; } } catch (e) { }
    }
  }

  return {
    get mode() { return M.mode; },
    get arcadeOpen() { return M.arcadeOpen; },
    get arcadeSlug() { return M.arcade; },
    get hubOpen() { return M.hub; },
    get rival() { return M.rival; },
    open, set, openArcade, closeArcade, reloadArcade, enterArena, exitArena, startRival, update, syncHub,
    get state() {
      return {
        mode: M.mode, hub: M.hub, arcade: M.arcade, arcadeOpen: M.arcadeOpen,
        arenaOn: !!S.arena?.on, arenaFocus: !!S.arenaFocus,
        rival: M.rival ? { name: M.rival.name, id: M.rival.id, x: +M.rival.x.toFixed(1), z: +M.rival.z.toFixed(1) } : null,
        duel: !!S.realms?.state?.duel,
        arcadeGames: ARCADE.map((g) => g.slug),
      };
    },
  };
}
