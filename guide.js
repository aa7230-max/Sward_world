/* ⚔️ 소드 월드 v1.3.0 — 안내자 '리라'의 작은 구름펫 말풍선 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   승룡님 제보: "화면 가운데 큰 안내 창이 게임을 가린다"
   → v1.3.0부터 안내는 **나를 따라다니는 구름펫 옆의 작고 반투명한 말풍선**으로만 떠요.
     · 화면 아무 곳이나 누르면 즉시 닫힘 (그 누름은 게임 조작으로 그대로 전달)
     · 도입 4장은 3.4초마다 저절로 넘어가고, 마지막에 사냥 안내로 이어져요
     · 구름펫이 아직 없으면 화면 아래쪽 작은 말풍선으로 대신 떠요 (가운데는 비워 둠)
   · 📜 목표 칩(왼쪽 위)을 누르면 여는 '스토리 판'은 그대로 남아요 — 이건 내가 눌러서 여는 창.
   새 텍스처·모델 0개 — 기존 도형만 씁니다. */

const $ = (id) => document.getElementById(id);
const msNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const D2R = Math.PI / 180;

export function createGuide({ THREE, lab, S, realms, village, toast, combo, petSay, petAt }) {
  const G = {
    t: 0, page: -1, pageAt: 0, cardOn: false, seenRegion: '', chapDone: -1,
    idleAt: 0, lastPos: { x: 0, z: 0 }, nudges: 0, killed: 0, started: false,
    guideOn: true, wisp: null, wispOn: false, panelOpen: false, openAt: -9,
  };
  const el = {};
  const tmp = new THREE.Vector3();

  /* ─────────── 말풍선 (구름펫 옆) ─────────── */
  const INTRO = [
    { who: '🕯️ 리라', text: '여행자님, 드디어 오셨네요. 여기가 여행자님의 마을이에요.' },
    { who: '🕯️ 리라', text: '왼쪽 아래 아무 곳이나 누르면 그 자리에 조이스틱이 생겨요.' },
    { who: '🕯️ 리라', text: '오른손 1·2·3 손가락으로 기술을 고르고, 주먹을 쥐면 발동해요.' },
    { who: '🕯️ 리라', text: '마을 밖 초원에 그림자가 번졌어요. 제 빛을 따라와요.' },
  ];

  function build() {
    if (el.bub) return;
    el.bub = $('hm-gbub');
    el.em = $('hm-gwho');
    el.text = $('hm-gtext');
    el.panel = $('hm-gpanel');
    el.list = $('hm-glist');
    el.panelClose = $('hm-gpanel-x');
    el.reset = $('hm-greset');
    el.quest = $('hm-quest');

    el.panelClose?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openPanel(false); });
    el.panel?.addEventListener('pointerdown', (e) => { if (e.target === el.panel) openPanel(false); });
    // 📜 목표 칩을 누르면 스토리 판
    el.quest?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openPanel(!G.panelOpen); });
    el.reset?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!el.reset.classList.contains('ask')) { el.reset.classList.add('ask'); el.reset.textContent = '정말 처음부터? 한 번 더 누르세요'; return; }
      el.reset.classList.remove('ask'); el.reset.textContent = '📜 스토리 다시 시작';
      try {
        realms.stats.quest = 0; realms.stats.questKills = 0; realms.stats.questDone = 0;
        realms.save?.();
      } catch (err) { }
      G.chapDone = -1;
      openPanel(false);
      card('🕯️ 리라', '좋아요. 1장부터 다시 시작할게요. 제 빛을 따라오세요.', 4200);
      toast('📜 1장부터 다시 시작해요', 2000);
    });
    // 화면 아무 데나 누르면 말풍선이 닫혀요 (누른 동작은 그대로 게임으로 흘려보냄)
    const anyTap = (e) => {
      if (!G.cardOn) return;
      if (msNow() - (G.openMs || 0) < 260) return;   // 열자마자 같은 손가락에 닫히지 않게
      if (e && e.target && e.target.closest && e.target.closest('#hm-gpanel')) return;
      closeCard();
    };
    try { window.addEventListener('pointerdown', anyTap, true); } catch (e) { }
  }

  /** 작고 반투명한 말풍선 — 구름펫 위/옆에 붙어요 */
  function card(who, text, autoMs = 0) {
    build();
    if (!el.bub) return;
    if (el.em) el.em.textContent = who || '🕯️ 리라';
    if (el.text) el.text.textContent = text;
    el.bub.classList.add('on');
    G.cardOn = true; G.cardAuto = autoMs || 0; G.pageAt = G.t; G.openMs = msNow();
    placeBubble();
  }

  function pageNext(byHand) {
    if (G.page < 0) G.page = 0; else G.page++;
    if (G.page >= INTRO.length) { closeCard(); startHunt(); return; }
    const p = INTRO[G.page];
    card(p.who, p.text, byHand ? 0 : 3400);
  }

  function closeCard() {
    build();
    el.bub?.classList.remove('on');
    G.cardOn = false;
    if (G.page < INTRO.length) G.page = INTRO.length;
    // 첫 안내를 손으로 닫았으면 바로 오늘의 목표로 이어져요
    if (!G.huntTold) { G.huntTold = 1; if (G.started) setTimeout(() => { try { startHunt(); } catch (e) { } }, 260); }
  }

  /** 구름펫 자리(화면 좌표)로 말풍선을 옮겨요 — 펫이 없으면 아래쪽 작은 자리 */
  function placeBubble() {
    if (!el.bub || !G.cardOn) return;
    let a = null;
    try { a = petAt ? petAt() : null; } catch (e) { a = null; }
    if (a && Number.isFinite(a.x) && Number.isFinite(a.y)) {
      const x = clamp(a.x + 8, 96, innerWidth - 96);
      const y = clamp(a.y - 26, 96, innerHeight - 96);
      el.bub.classList.remove('fallback');
      el.bub.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0) translate(-50%, -100%)`;
    } else {
      el.bub.classList.add('fallback');
      el.bub.style.transform = '';
    }
  }

  function openPanel(on) {
    build();
    if (!el.panel) return;
    G.panelOpen = !!on;
    el.panel.classList.toggle('on', G.panelOpen);
    if (G.panelOpen) paintPanel();
  }

  function paintPanel() {
    if (!el.list) return;
    const ST = realms.STORY || [];
    const q = realms.quest?.() || {};
    const cur = q.ch || 1;
    el.list.innerHTML = '';
    ST.forEach((s, i) => {
      const done = (q.done && i === ST.length - 1) || i + 1 < cur;
      const now = !q.done && i + 1 === cur;
      const row = document.createElement('div');
      row.className = 'ch' + (done ? ' done' : '') + (now ? ' now' : '');
      row.innerHTML = `<b>${done ? '✅' : now ? '📜' : '·'} ${s.ch}장 · ${s.title}</b>` +
        `<span>${s.goal}${now && s.need > 1 && q.type === 'kill' ? ` (${Math.min(q.got || 0, s.need)}/${s.need})` : ''}</span>` +
        `<small>${now ? (s.next || s.line) : s.line}</small>`;
      const go = document.createElement('em');
      go.textContent = now ? '여기' : '이동';
      row.appendChild(go);
      row.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { realms.teleportTo(s.region); toast(`✦ ${s.title}로 이동했어요`, 1600); } catch (err) { }
        openPanel(false);
      });
      el.list.appendChild(row);
    });
    if (el.reset) {
      const allDone = !!q.done;
      el.reset.hidden = !(allDone || cur > 1);
      el.reset.classList.remove('ask');
      el.reset.textContent = '📜 스토리 다시 시작';
    }
  }

  /* ─────────── 안내의 빛(도깨비불) ─────────── */
  function makeWisp() {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.19, 1),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.02, 4, 26),
      new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2.2;
    g.add(core, halo, ring);
    g.visible = false;
    g.renderOrder = 6;
    lab.scene.add(g);
    return { g, core, halo, ring };
  }

  /* 지금 안내자가 가리킬 곳: 가까운 적 → 지금 장 마을의 NPC/중앙 → 다음 마을 */
  function targetNow() {
    const p = lab?.walker?.feet; if (!p) return null;
    const beasts = (realms?.beasts || []).filter((b) => b.on && b.reg === realms.state.active);
    let best = null, bd = 1e9;
    for (const b of beasts) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) return { x: best.x, z: best.z, y: (best.y || 0) + 1.1 * (best.size || 1), kind: 'beast' };
    const st = realms?.state;
    const reg = (realms?.regions || []).find((r) => r.id === st?.active) || (realms?.regions || [])[0];
    if (!reg) return null;
    const npc = (realms?.npcs || []).find((n) => n.region === reg.id && !n.inDuel) || null;
    if (npc) return { x: npc.x, z: npc.z, y: (npc.y || 0) + 1.6, kind: 'npc' };
    return { x: reg.x, z: reg.z, y: 2.4, kind: 'region' };
  }

  function stepWisp(dt) {
    if (!G.wisp) { try { G.wisp = makeWisp(); } catch (e) { return; } }
    const W = G.wisp;
    if (!G.guideOn) { W.g.visible = false; return; }
    const p = lab?.walker?.feet;
    const tg = p ? targetNow() : null;
    if (!p || !tg) { W.g.visible = false; return; }
    W.g.visible = true;
    // 플레이어 앞(목표 방향)으로 조금 앞서 떠서 길을 열어 줘요
    const dx = tg.x - p.x, dz = tg.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const lead = clamp(d * 0.25, 1.6, 5.2);
    const hx = p.x + (dx / d) * lead, hz = p.z + (dz / d) * lead;
    const gy = lab.world?.ground ? lab.world.ground(hx, hz) : p.y;
    const bob = Math.sin(G.t * 2.1) * 0.12;
    W.g.position.x += (hx - W.g.position.x) * Math.min(1, dt * 3.2);
    W.g.position.z += (hz - W.g.position.z) * Math.min(1, dt * 3.2);
    W.g.position.y += ((Math.max(gy, p.y) + 1.55 + bob) - W.g.position.y) * Math.min(1, dt * 4);
    W.ring.rotation.z += dt * 1.6;
    W.core.rotation.y += dt * 2.2;
    const near = d < 3.2;
    W.halo.material.opacity = near ? 0.34 + Math.sin(G.t * 7) * 0.12 : 0.18;
    W.g.scale.setScalar(near ? 1.25 : 1);
  }

  /* ─────────── 시작·장 진행 ─────────── */
  function startHunt() {
    G.huntTold = 1;
    const q = realms.quest?.();
    if (q && q.done) {
      card('🕯️ 리라', '다섯 장을 모두 마치셨어요. 이제 마을을 지키며 자유롭게 다녀요.', 5200);
      return;
    }
    const s = (realms.STORY || [])[q?.ch - 1];
    if (s) {
      card('🕯️ 리라', `${s.ch}장 · ${s.title}. ${s.goal}부터 해 볼까요?`, 5200);
      combo(`📜 ${s.ch}장 · ${s.title}`, s.goal, 3000);
      try { petSay?.('제 빛을 따라와!', 1600); } catch (e) { }
    }
  }

  function regionName(id) {
    const r = (realms?.regions || []).find((q) => q.id === id);
    return r ? `${r.em} ${r.name}` : '';
  }

  /* ─────────── 사건 ─────────── */
  function onEvent(kind, d) {
    try {
      if (kind === 'kill') {
        G.killed++;
        if (G.killed === 1) card('🕯️ 리라', '좋아요! 첫 사냥이에요. 떨어진 것이 보이면 🖐️ 줍기로 주워요.', 4600);
        else if (G.killed === 4) card('🕯️ 리라', '이제 마을 사람과 겨뤄 기술을 이어받아 보세요. 가까이 가면 ⚔️ 버튼이 떠요.', 4600);
      } else if (kind === 'quest' && d?.advanced) {
        const s = (realms.STORY || [])[d.ch - 1];
        card('🕯️ 리라', s ? `${d.ch}장이에요. ${s.line}` : '새 이야기가 시작됐어요.', 5200);
        const rn = regionName(s?.region || '');
        if (rn) setTimeout(() => toast(`${rn} 쪽으로 제 빛이 앞서 갈게요`, 2600), 900);
      } else if (kind === 'bossSpawn') {
        card('🕯️ 리라', `${d.name}가 깨어났어요. 예고 동그라미가 보이면 ⚡ 대시로 피해요.`, 4200);
      } else if (kind === 'down') {
        card('🕯️ 리라', '괜찮아요, 잃는 건 없어요. 숨 한 번 고르고 다시 가요.', 3400);
      } else if (kind === 'duel' && d?.phase === 'win') {
        card('🕯️ 리라', '기술을 이어받았어요! 📖 도서에서 1~9번 칸에 넣으면 바로 써요.', 4200);
      } else if (kind === 'steal') {
        card('🕯️ 리라', '새 기술이 생겼어요. 📖를 눌러 빈 칸에 넣어 두세요.', 3600);
      } else if (kind === 'raid') {
        card('🕯️ 리라', d?.win ? '마을을 지켰어요! 마을이 조금 더 단단해졌어요.' : '성벽이 흔들렸어요. 다시 지켜 봐요.', 3800);
      }
    } catch (e) { }
  }

  /* ─────────── 매 프레임 ─────────── */
  function update(dt) {
    G.t += dt;
    if (!G.started) return;
    build();
    // 말풍선 자동 넘김 / 자동 닫힘
    if (G.cardOn) {
      const auto = G.cardAuto ? G.cardAuto / 1000 : 0;
      if (auto && G.t - G.pageAt > auto) {
        if (G.page >= 0 && G.page < INTRO.length) pageNext(false);
        else closeCard();
      }
      placeBubble();
    }
    stepWisp(dt);
    // 가만히 있으면(24초) 한 번씩만 손짓
    const p = lab?.walker?.feet;
    if (p) {
      const moved = Math.hypot(p.x - G.lastPos.x, p.z - G.lastPos.z);
      if (moved > 0.6) { G.lastPos.x = p.x; G.lastPos.z = p.z; G.idleAt = G.t; }
      if (G.t - G.idleAt > 24 && G.nudges < 4 && !G.cardOn) {
        G.nudges++;
        G.idleAt = G.t;
        const tg = targetNow();
        const d = tg ? Math.round(Math.hypot(tg.x - p.x, tg.z - p.z)) : 0;
        card('🕯️ 리라', tg && tg.kind === 'beast' ? `요괴가 ${d}m 앞이에요. 제 빛이 가리키는 쪽으로 걸어가 볼까요?` : `제 빛이 다음 목표 쪽이에요. ${d}m만 걸으면 닿아요.`, 4600);
      }
    }
    // 📜 칩 갱신(0.3초에 한 번)
    if (G.t - (G.chipAt || 0) > 0.3) {
      G.chipAt = G.t;
      try { paintChip(); } catch (e) { }
    }
    if (G.panelOpen && G.t - (G.panelAt || 0) > 0.6) { G.panelAt = G.t; paintPanel(); }
  }

  function paintChip() {
    const q = realms.quest?.();
    const chip = $('hm-quest');
    const goal = $('hm-quest-goal');
    if (!q || !chip || !goal) return;
    chip.classList.add('guide');
    let txt;
    if (q.done) txt = '📜 모든 장 완료 · 자유 모험';
    else txt = `📜 ${q.ch}장 · ${q.goal}`;
    if (goal.textContent !== txt) goal.textContent = txt;
    const w = lab?.walker;
    const tg = realms.questTarget?.();
    const arrow = $('hm-quest-arrow'), dist = $('hm-quest-dist');
    if (w && tg && dist && arrow) {
      const dx = tg.x - w.feet.x, dz = tg.z - w.feet.z;
      const d = Math.hypot(dx, dz);
      const rel = Math.atan2(dx, dz) - (w.yaw || 0);
      arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      dist.textContent = d < 4 ? '도착' : `${Math.round(d)}m`;
    }
  }

  function start(opts = {}) {
    build();
    G.started = true;
    G.lastPos = { x: lab?.walker?.feet?.x || 0, z: lab?.walker?.feet?.z || 0 };
    G.idleAt = G.t;
    paintChip();
    if (opts.intro === false) { startHunt(); return; }
    G.page = -1; G.huntTold = 0;
    setTimeout(() => { if (G.started && !G.cardOn) pageNext(false); }, 600);
  }

  function stop() { try { if (G.wisp) G.wisp.g.visible = false; } catch (e) { } }
  function toggle(on) { G.guideOn = typeof on === 'boolean' ? on : !G.guideOn; if (!G.guideOn) stop(); return G.guideOn; }

  return {
    start, stop, update, onEvent, card, openPanel, toggle,
    get on() { return G.guideOn; },
    get state() { return { page: G.page, card: G.cardOn, panel: G.panelOpen, wisp: !!G.wisp && G.wisp.g.visible, killed: G.killed, text: el.text ? el.text.textContent : '' }; },
    href: null,
  };
}
