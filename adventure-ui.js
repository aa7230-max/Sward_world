/* ⚔️ 소드 월드 — 모험 HUD·📖 스킬 도서·🎒 가방·🗺️ 지도 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   화면을 가리지 않는 얇은 HUD 한 줄 + 필요할 때만 여는 세 창.
   · Lv·EXP·공격력 칩(왼쪽 위 구석, 높이 26px)
   · 가까운 NPC → ⚔️ 대결 신청 / 가까운 아이템 → 🖐️ 줍기 (아래 가운데, 작게)
   · 📖 스킬 도서(획득/미획득·힌트·1~9 칸 자유 배치) · 🎒 가방(사용/버리기) · 🗺️ 지도(빠른 이동)
   · HIT / GUARD / MISS 숫자 팝업과 진동 — 적중 순간에만 울려요.
   DOM은 처음 한 번만 만들고, 이후에는 글자·클래스만 바꿔요(가벼움). */

import { SKILLS, UNLOCK_HINT, SLOT_NUM } from './skills.js?v=1.1.1';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function mountAdventureUI({ THREE, realms, get, skills, onChoose, onToast, onTeleport }) {
  const SK = skills || SKILLS;
  const byKey = Object.fromEntries(SK.map((s, i) => [s.key, i]));
  const el = {};
  let built = false;
  let toastT = 0;

  function toast(txt, ms = 1800) {
    const t = el.toast || $('hm-toast');
    if (!t) return;
    t.textContent = txt; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  function build() {
    if (built) return; built = true;
    el.chip = $('hm-lv');
    el.expFill = $('hm-lv-exp');
    el.lvNum = $('hm-lv-n');
    el.atk = $('hm-lv-atk');
    el.qGoal = $('hm-quest-goal'); el.qArrow = $('hm-quest-arrow'); el.qDist = $('hm-quest-dist'); el.quest = $('hm-quest');
    el.pick = $('hm-pick');
    el.pickBtn = $('hm-pick-btn');
    el.npcAct = $('hm-npc-act');
    el.npcActBtn = $('hm-npc-act-btn');
    el.duel = $('hm-duel');
    el.duelNm = $('hm-duel-nm');
    el.duelFill = $('hm-duel-fill');
    el.duelHp = $('hm-duel-hp');
    el.duelMe = $('hm-duel-me');
    el.book = $('hm-book');
    el.bookGrid = $('hm-book-grid');
    el.bookSlots = $('hm-book-slots');
    el.bag = $('hm-bag');
    el.bagList = $('hm-bag-list');
    el.bagMeta = $('hm-bag-meta');
    el.map = $('hm-map');
    el.mapList = $('hm-map-list');
    el.toast = $('hm-toast');
    el.pops = $('hm-pops');

    if (el.pickBtn) el.pickBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const it = realms.pickupItem();
      if (it) { toast(`${it.em} ${it.name} 가방에 넣었어요`, 1500); haptic(10); }
      refreshPanels();
    });
    if (el.npcActBtn) el.npcActBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const n = realms.state.nearNpc;
      if (!n) return;
      const r = realms.challenge(n.id);
      if (!r.ok) toast(r.why, 1400);
    });
    ['hm-book-close', 'hm-bag-close', 'hm-map-close'].forEach((id) => {
      $(id)?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); closeAll(); });
    });
    // 창 바깥을 눌러도 닫혀요
    for (const id of ['hm-book', 'hm-bag', 'hm-map']) $(id)?.addEventListener('pointerdown', (e) => { if (e.target === $(id)) closeAll(); });
    // 스킬 배치: 칸을 고른 뒤 스킬을 눌러요
    let picking = -1;
    function paintBook() {
      const st = realms.stats;
      const unlocked = new Set(st.skills);
      if (el.bookSlots) {
        el.bookSlots.innerHTML = '';
        for (let i = 0; i < 8; i++) {
          const idx = st.slots[i];
          const sk = SK[idx] || SK[0];
          const b = document.createElement('button');
          b.className = 'slot' + (picking === i ? ' pick' : '') + (unlocked.has(sk.key) ? '' : ' locked');
          b.innerHTML = `<b>${SLOT_NUM[i]}</b><span>${sk.em}</span><small>${sk.kr.length > 6 ? sk.kr.slice(0, 6) + '…' : sk.kr}</small>`;
          b.addEventListener('pointerdown', (e) => {
            e.preventDefault(); e.stopPropagation();
            picking = picking === i ? -1 : i;
            paintBook();
          });
          el.bookSlots.appendChild(b);
        }
      }
      if (el.bookGrid) {
        el.bookGrid.innerHTML = '';
        for (const s of SK) {
          const on = unlocked.has(s.key);
          const card = document.createElement('button');
          card.className = 'sk' + (on ? ' on' : ' locked');
          const hint = s.unlock === 'start' ? '처음부터' : (UNLOCK_HINT[(s.unlock || '').split(':')[1]] || '어느 마을에서');
          card.innerHTML = `<b>${s.em}</b><span class="nm">${s.kr}</span>` +
            (on ? `<small class="d">${s.desc}</small><small class="n">위력 ×${s.dmg} · ${s.cd}초</small>` : `<small class="h">🔒 ${hint}</small>`);
          card.addEventListener('pointerdown', (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!on) { toast('아직 뺏지 못한 스킬이에요 · ' + hint, 1800); return; }
            if (picking < 0) { toast('먼저 위의 1~9 칸 중 하나를 골라 주세요', 1500); return; }
            realms.stats.slots[picking] = byKey[s.key];
            onChoose?.(picking, byKey[s.key]);
            picking = -1;
            paintBook(); refreshChip();
            toast(`${s.em} ${s.kr} · ${SLOT_NUM[picking < 0 ? 0 : 0]}번 칸에 넣었어요`.replace(/ · 1번 칸에 넣었어요$/, ' 장착'), 1200);
          });
          el.bookGrid.appendChild(card);
        }
      }
    }
    function paintBag() {
      const st = realms.stats;
      if (el.bagMeta) el.bagMeta.textContent = `Lv.${st.lv} · 🪙 ${st.gold} · 가방 ${st.bag.reduce((a, b) => a + b.n, 0)}칸`;
      if (!el.bagList) return;
      el.bagList.innerHTML = '';
      if (!st.bag.length) { el.bagList.innerHTML = '<p class="empty">가방이 비어 있어요 · 들판의 빛나는 아이템을 주워 보세요</p>'; return; }
      for (const row of st.bag) {
        const it = realms.ITEMS[row.type]; if (!it) continue;
        const div = document.createElement('div');
        div.className = 'row';
        div.innerHTML = `<b>${it.em}</b><span class="nm">${it.name} <i>×${row.n}</i><small>${it.desc}</small></span>`;
        const use = document.createElement('button'); use.textContent = it.heal ? '사용' : '사용';
        use.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const m = realms.useItem(row.type); if (m) toast(m, 1600); paintBag(); refreshChip(); });
        const drop = document.createElement('button'); drop.className = 'ghost'; drop.textContent = '버리기';
        drop.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); realms.dropItem(row.type); paintBag(); });
        div.appendChild(use); div.appendChild(drop);
        el.bagList.appendChild(div);
      }
    }
    function paintMap() {
      const st = realms.stats;
      if (!el.mapList) return;
      el.mapList.innerHTML = '';
      for (const r of realms.regions) {
        const cur = realms.state.active === r.id;
        const div = document.createElement('div');
        div.className = 'row' + (cur ? ' cur' : '');
        div.innerHTML = `<b>${r.em}</b><span class="nm">${r.name}<small>${r.desc}</small></span><em>권장 Lv.${r.rec}</em>`;
        const go = document.createElement('button'); go.textContent = cur ? '여기' : '이동';
        go.disabled = cur;
        go.addEventListener('pointerdown', (e) => {
          e.preventDefault(); e.stopPropagation();
          onTeleport?.(r.id);
          closeAll();
          toast(`${r.em} ${r.name}로 이동했어요`, 1600);
        });
        div.appendChild(go);
        el.mapList.appendChild(div);
      }
    }
    el._paintBook = paintBook; el._paintBag = paintBag; el._paintMap = paintMap;
    refreshPanels();
  }

  function openBook() { build(); el._paintBook(); el.book?.classList.add('on'); }
  function openBag() { build(); el._paintBag(); el.bag?.classList.add('on'); }
  function openMap() { build(); el._paintMap(); el.map?.classList.add('on'); }
  function closeAll() { el.book?.classList.remove('on'); el.bag?.classList.remove('on'); el.map?.classList.remove('on'); }
  function isOpen() { return !!(el.book?.classList.contains('on') || el.bag?.classList.contains('on') || el.map?.classList.contains('on')); }
  function refreshPanels() { try { el._paintBook?.(); el._paintBag?.(); el._paintMap?.(); } catch (e) { } refreshChip(); }

  /* ── HUD 칩 ── */
  let lastChip = '';
  function refreshChip() {
    build();
    const st = realms.stats;
    const need = realms.expNeed;
    const p = clamp(st.exp / Math.max(1, need), 0, 1);
    if (el.lvNum) el.lvNum.textContent = String(st.lv);
    if (el.expFill) el.expFill.style.transform = `scaleX(${p.toFixed(3)})`;
    if (el.atk) el.atk.textContent = `ATK +${realms.atkPct}%`;
    if (el.chip) {
      const key = st.lv + ':' + Math.round(p * 100) + ':' + realms.atkPct + ':' + Math.round(st.hp);
      if (key !== lastChip) {
        lastChip = key;
        el.chip.title = `Lv.${st.lv} · EXP ${Math.round(st.exp)}/${need} · HP ${Math.round(st.hp)}/${st.maxHp} · ATK +${realms.atkPct}%`;
      }
    }
  }

  /* ── 진동(적중) ── */
  function haptic(pattern) { try { navigator.vibrate?.(pattern); } catch (e) { } }

  /* ── 화면 위 팝업(HIT/GUARD/MISS) ── */
  const pops = [];
  function popup(text, x, y, cls) {
    if (!el.pops) return;
    let p = pops.find((q) => !q.on);
    if (!p) { p = { on: false, el: document.createElement('div') }; p.el.className = 'pop'; el.pops.appendChild(p.el); pops.push(p); }
    if (pops.length > 12) { el.pops.removeChild(pops[0].el); pops.shift(); p = { el: document.createElement('div') }; p.el.className = 'pop'; el.pops.appendChild(p.el); pops.push(p); }
    p.on = true;
    p.el.className = 'pop ' + (cls || '');
    p.el.textContent = text;
    p.el.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
    p.el.classList.add('go');
    setTimeout(() => { p.on = false; p.el.classList.remove('go'); }, 950);
  }
  function project(x, y, z) {
    const lab = get()?.lab; if (!lab) return null;
    const v = new THREE.Vector3(x, y, z).project(lab.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }

  /* ── 이벤트: 적중·방어·빗나감·획득 ── */
  function onEvent(kind, d) {
    try {
      if (kind === 'hit') {
        const p = project(d.x, d.y, d.z) || { x: innerWidth / 2, y: innerHeight * 0.55 };
        popup('HIT ' + Math.round(d.dmg), p.x, p.y, 'hit');
        haptic(d.power > 0.75 ? [30, 20, 45] : [26]);
      } else if (kind === 'guard') {
        const p = project(d.x, d.y, d.z) || { x: innerWidth / 2, y: innerHeight * 0.55 };
        popup('GUARD', p.x, p.y, 'guard');
        haptic(12);
      } else if (kind === 'miss') {
        const p = project(d.x, d.y, d.z) || { x: innerWidth / 2, y: innerHeight * 0.55 };
        popup('MISS', p.x, p.y, 'miss');
      } else if (kind === 'kill') {
        toast(`${d.em || '🗡'} ${d.name} 처치 · EXP +${d.exp} · 🪙 +${d.gold}`, 1500);
        haptic([35, 25, 55]);
        refreshPanels();
      } else if (kind === 'level') {
        toast(`✨ Lv.${d.lv} 달성! 공격력 +${realms.atkPct}% · 최대 HP ${d.maxHp}`, 2600);
        haptic([40, 30, 60, 30, 80]);
        refreshPanels();
      } else if (kind === 'steal') {
        const s = SK.find((q) => q.key === d.key);
        if (s) toast(`📖 ${s.em} ${s.kr} 스킬을 뺏었어요!`, 2200);
        refreshPanels();
      } else if (kind === 'item') {
        toast(`${d.em} ${d.name} 획득`, 1300);
      } else if (kind === 'region') {
        toast(`${d.em} ${d.name} · ${d.desc}`, 2600);
        refreshPanels();
      } else if (kind === 'duel') {
        if (d.phase === 'start') toast(`⚔️ ${d.name}와의 대결!`, 1800);
        else if (d.phase === 'win') toast(`🏆 승리! ${d.skills?.length ? '스킬을 뺏었어요' : ''} · EXP +${d.exp}`, 2400);
        else if (d.phase === 'lose') toast('패배… 패널티는 없어요 · 다시 도전!', 1800);
        refreshPanels();
      } else if (kind === 'down') {
        toast('쓰러졌지만 다시 일어났어요 · 패널티 없음', 1800);
      } else if (kind === 'hurt') {
        haptic(18);
      } else if (kind === 'use') {
        toast(d.msg, 1500); refreshPanels();
      } else if (kind === 'quest') {
        if (d.advanced) toast(`📜 ${d.ch}장 · ${d.title} — ${d.goal}\n${d.next || ''}`, 3400);
        else if (d.finished) toast('📜 모든 장을 마쳤어요 · 자유롭게 모험해 보세요', 3000);
        refreshPanels();
      } else if (kind === 'telegraph') {
        if (d.npc) toast('⚠️ 공격 예고! ⚡ 대시로 피하거나 🖐️ 결계로 막아요', 900);
      } else if (kind === 'dodge') {
        popup('DODGE!', innerWidth / 2, innerHeight * 0.58, 'guard');
        haptic(8);
      } else if (kind === 'block') {
        popup('GUARD!', innerWidth / 2, innerHeight * 0.58, 'guard');
        haptic(12);
      } else if (kind === 'npcDodge') {
        popup('MISS!', innerWidth / 2, innerHeight * 0.52, 'miss');
      } else if (kind === 'playerHit') {
        haptic([20]);
      }
    } catch (e) { }
  }

  /* ── 매 프레임(가벼운 부분만) ── */
  let uiT = 0, duelT = 0;
  function tick(dt) {
    const now = performance.now();
    if (now - uiT < 200) return;
    uiT = now;
    refreshChip();
    const st = realms.state;
    // 스토리 목표 + 방향/거리 나침반
    try {
      const q = realms.quest?.();
      if (q && el.qGoal) {
        const txt = q.done && q.last ? '📜 모든 장 완료 · 자유 모험' : `📜 [${q.ch}장] ${q.goal}`;
        if (el.qGoal.textContent !== txt) el.qGoal.textContent = txt;
        const tg = realms.questTarget?.();
        const w = get()?.lab?.walker;
        if (tg && w) {
          const dx = tg.x - w.feet.x, dz = tg.z - w.feet.z;
          const dist = Math.hypot(dx, dz);
          const rel = Math.atan2(dx, dz) - (w.yaw || 0);
          if (el.qArrow) el.qArrow.style.transform = `rotate(${rel.toFixed(3)}rad)`;
          if (el.qDist) el.qDist.textContent = dist < 4 ? '도착' : `${Math.round(dist)}m`;
          if (el.quest) el.quest.title = `${q.title} · ${q.line}`;
        } else if (el.qDist) el.qDist.textContent = '✔';
      }
    } catch (e) { }
    // 줍기 버튼
    if (el.pick && el.pickBtn) {
      const it = st.nearItem;
      if (it) {
        const def = realms.ITEMS[it.type];
        el.pick.classList.add('on');
        el.pickBtn.innerHTML = `🖐️ ${def?.em || ''} ${def?.name || '아이템'} 줍기`;
      } else el.pick.classList.remove('on');
    }
    // NPC 대결 버튼
    if (el.npcAct && el.npcActBtn) {
      const n = st.nearNpc;
      if (n && !st.duel) {
        el.npcAct.classList.add('on');
        el.npcActBtn.innerHTML = `⚔️ ${n.name}에게 대결 신청`;
      } else el.npcAct.classList.remove('on');
    }
    // 대결 체력 줄
    if (el.duel) {
      const d = st.duel;
      if (d) {
        el.duel.classList.add('on');
        if (el.duelNm) el.duelNm.textContent = `${d.npc.em} ${d.npc.name}${d.guard ? ' 🛡' : ''}`;
        if (el.duelFill) el.duelFill.style.transform = `scaleX(${clamp(d.hp / Math.max(1, d.max), 0, 1)})`;
        if (el.duelHp) el.duelHp.textContent = `${Math.round(d.hp)} / ${d.max}`;
        if (el.duelMe) {
          el.duelMe.textContent = `나 ${Math.round(realms.stats.hp)} / ${realms.stats.maxHp}`;
          el.duelMe.style.width = `${clamp(realms.stats.hp / Math.max(1, realms.stats.maxHp), 0, 1) * 100}%`;
        }
      } else el.duel.classList.remove('on');
    }
  }

  build();
  return { tick, onEvent, openBook, openBag, openMap, closeAll, isOpen, refreshPanels, toast, popup, haptic, project };
}
