/* ⚔️ 소드 월드 v1.2.1 — 스토리 안내자 '리라' (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   승룡님 제보: "게임 안에선 스토리 모드도 없고 그냥 방치되어 있는 느낌"
   → 들어가면 10초 안에 안내자가 말을 걸고, 손잡고 다음 목표까지 데려다줍니다.

   · 도입 4장: 인사 → 조작(이동·주먹) → 오늘의 목표 → 첫 사냥 (3.4초마다 저절로 넘어감, ✕로 건너뛰기)
   · 화면 아래쪽 작은 카드(가운데를 가리지 않음) + 머리 위 목표 칩(장·목표·남은 수·방향·거리)
   · '안내의 빛' 도깨비불: 목표(적 → NPC → 다음 마을) 쪽으로 앞서 날아가며 길을 보여 줘요
   · 장이 넘어가면 안내자가 새 마을 이야기를 들려주고, 보스가 깨어나면 경고해요
   · 20초 넘게 가만히 있으면 한 번씩 손짓해요(잔소리는 하지 않음)
   · 📜 목표 칩을 누르면 5장 스토리 판(진행·다음 목표·다시 시작)이 열려요
   새 텍스처·모델 0개 — 기존 도형만 씁니다. */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const D2R = Math.PI / 180;

export function createGuide({ THREE, lab, S, realms, village, toast, combo, petSay }) {
  const G = {
    t: 0, page: -1, pageAt: 0, cardOn: false, seenRegion: '', chapDone: -1,
    idleAt: 0, lastPos: { x: 0, z: 0 }, nudges: 0, killed: 0, started: false,
    guideOn: true, wisp: null, wispOn: false, panelOpen: false,
  };
  const el = {};
  const tmp = new THREE.Vector3();

  /* ─────────── 안내 카드(도입·대사) ─────────── */
  const INTRO = [
    { who: '안내인 리라', em: '🕯️', text: '여행자님, 드디어 오셨네요. 저는 이 길을 지키는 안내인이에요.' },
    { who: '안내인 리라', em: '🕯️', text: '왼쪽 아래 아무 곳이나 누르면 그 자리에 조이스틱이 생겨요. 손을 떼면 사라지고요.' },
    { who: '안내인 리라', em: '🕯️', text: '오른손을 펴서 1·2·3 손가락으로 기술을 고르고, 주먹을 쥐면 발동해요. 쥔 시간만큼 더 강해져요.' },
    { who: '안내인 리라', em: '🕯️', text: '초원에 그림자가 번졌어요. 제 빛을 따라오시면 요괴가 있는 곳으로 데려다드릴게요.' },
  ];

  function build() {
    if (el.card) return;
    el.card = $('hm-gcard');
    el.em = $('hm-gem');
    el.who = $('hm-gwho');
    el.text = $('hm-gtext');
    el.dots = $('hm-gdots');
    el.next = $('hm-gnext');
    el.skip = $('hm-gskip');
    el.panel = $('hm-gpanel');
    el.list = $('hm-glist');
    el.panelClose = $('hm-gpanel-x');
    el.reset = $('hm-greset');
    el.quest = $('hm-quest');

    el.next?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pageNext(true); });
    el.skip?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); closeCard(); });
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
      card('안내인 리라', '🕯️', '좋아요. 1장부터 다시 시작할게요. 제 빛을 따라오세요.', 4200);
      toast('📜 1장부터 다시 시작해요', 2000);
    });
  }

  function paintDots() {
    if (!el.dots) return;
    const total = INTRO.length;
    let html = '';
    for (let i = 0; i < total; i++) html += `<i class="${i === G.page ? 'on' : ''}"></i>`;
    if (el.dots.innerHTML !== html) el.dots.innerHTML = html;
  }

  function card(who, em, text, autoMs = 0) {
    build();
    if (!el.card) return;
    if (el.em) el.em.textContent = em || '🕯️';
    if (el.who) el.who.textContent = who || '안내인 리라';
    if (el.text) el.text.textContent = text;
    el.card.classList.add('on');
    G.cardOn = true; G.cardAuto = autoMs || 0; G.pageAt = G.t;
    paintDots();
  }

  function pageNext(byHand) {
    if (G.page < 0) G.page = 0; else G.page++;
    if (G.page >= INTRO.length) { closeCard(); startHunt(); return; }
    const p = INTRO[G.page];
    card(p.who, p.em, p.text, byHand ? 0 : 3400);
  }

  function closeCard() {
    build();
    el.card?.classList.remove('on');
    G.cardOn = false; G.page = INTRO.length;
    paintDots();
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
    const q = realms.quest?.();
    if (q && q.done) {
      card('안내인 리라', '🕯️', '다섯 장을 모두 마치셨어요. 이제 자유롭게 여행하셔도 돼요. 마음에 드는 마을에서 다시 겨뤄도 좋고요.', 5200);
      return;
    }
    const s = (realms.STORY || [])[q?.ch - 1];
    if (s) {
      card('안내인 리라', '🕯️', `${s.ch}장 · ${s.title}. ${s.goal}부터 해 볼까요? 제 빛이 앞서 갈게요.`, 5200);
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
        if (G.killed === 1) card('안내인 리라', '🕯️', '좋아요! 첫 사냥이에요. 적이 있던 자리에 빛나는 것이 떨어지면 가까이 가서 🖐️ 줍기로 주워요.', 4600);
        else if (G.killed === 4) card('안내인 리라', '🕯️', '솜씨가 좋으시네요. 이제 마을 사람과 겨뤄 기술을 빼앗아 보세요. 가까이 가면 ⚔️ 버튼이 떠요.', 4600);
      } else if (kind === 'quest' && d?.advanced) {
        const s = (realms.STORY || [])[d.ch - 1];
        card('안내인 리라', '🕯️', s ? `${d.ch}장이에요. ${s.line}` : '새 이야기가 시작됐어요.', 5200);
        const rn = regionName(s?.region || '');
        if (rn) setTimeout(() => toast(`${rn} 쪽으로 제 빛이 앞서 갈게요`, 2600), 900);
      } else if (kind === 'bossSpawn') {
        card('안내인 리라', '🕯️', `${d.name}가 깨어났어요. 예고 동그라미가 보이면 ⚡ 대시로 피하거나 🖐️ 결계로 막아요.`, 4200);
      } else if (kind === 'down') {
        card('안내인 리라', '🕯️', '괜찮아요, 잃는 건 없어요. 숨 한 번 고르고 다시 가요.', 3400);
      } else if (kind === 'duel' && d?.phase === 'win') {
        card('안내인 리라', '🕯️', '기술을 이어받았어요! 📖 도서에서 1~9번 칸에 넣으면 바로 쓸 수 있어요.', 4200);
      } else if (kind === 'steal') {
        card('안내인 리라', '🕯️', '새 기술이 생겼어요. 📖를 눌러 빈 칸에 넣어 두세요.', 3600);
      }
    } catch (e) { }
  }

  /* ─────────── 매 프레임 ─────────── */
  function update(dt) {
    G.t += dt;
    if (!G.started) return;
    build();
    // 카드 자동 넘김
    if (G.cardOn && G.cardAuto && G.t - G.pageAt > G.cardAuto / 1000) pageNext(false);
    stepWisp(dt);
    // 가만히 있으면(20초) 한 번씩만 손짓
    const p = lab?.walker?.feet;
    if (p) {
      const moved = Math.hypot(p.x - G.lastPos.x, p.z - G.lastPos.z);
      if (moved > 0.6) { G.lastPos.x = p.x; G.lastPos.z = p.z; G.idleAt = G.t; }
      if (G.t - G.idleAt > 20 && G.nudges < 6) {
        G.nudges++;
        G.idleAt = G.t;
        const tg = targetNow();
        const d = tg ? Math.round(Math.hypot(tg.x - p.x, tg.z - p.z)) : 0;
        card('안내인 리라', '🕯️', tg && tg.kind === 'beast' ? `요괴가 ${d}m 앞에 있어요. 제 빛이 가리키는 쪽으로 왼쪽 아래를 눌러 걸어가 볼까요?` : `제 빛이 다음 목표 쪽이에요. ${d}m만 걸으면 닿아요.`, 4600);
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
    else txt = `📜 ${q.ch}장 · ${q.goal}`;   // 진행 수는 realms.goal 안에 이미 들어 있어요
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
    G.page = -1;
    setTimeout(() => { if (G.started && !G.cardOn) pageNext(false); }, 600);
  }

  function stop() { try { if (G.wisp) G.wisp.g.visible = false; } catch (e) { } }
  function toggle(on) { G.guideOn = typeof on === 'boolean' ? on : !G.guideOn; if (!G.guideOn) stop(); return G.guideOn; }

  return {
    start, stop, update, onEvent, card, openPanel, toggle,
    get on() { return G.guideOn; },
    get state() { return { page: G.page, card: G.cardOn, panel: G.panelOpen, wisp: !!G.wisp && G.wisp.g.visible, killed: G.killed }; },
    href: null,
  };
}
