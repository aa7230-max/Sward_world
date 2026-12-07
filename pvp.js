/* ⚔️ 소드 월드 — 1:1 링크 대전 (비용 0원)
   ─────────────────────────────────────────────────────────────────────────────
   서버는 '쪽지함' 하나뿐이에요: Cloudflare Worker(si-character-server)가 방 코드에
   WebRTC offer/answer 한 쌍을 잠깐(30분) 맡아 두고, 그 뒤로는 두 폰이 DataChannel(P2P)로
   직접 이야기해요. 그래서 대전 트래픽이 서버를 지나가지 않아요(서버비 0원, 한도 걱정 없음).

   방 만들기 → 초대 링크(?room=CODE) 자동 복사·공유 → 친구가 그 링크를 열면 원탭 없이 바로 연결.
   상태는 20Hz(50ms) 경량 JSON, 상대는 선형 보간으로 부드럽게 움직여요.

   이 파일은 게임 원본(main.js)을 건드리지 않고, hands.js가 넘겨준 손잡이(lab·S)만 읽어요. */

import { createFoeCharacters } from './characters.js';

const SIG_DEFAULT = 'https://si-character-server.seacat.workers.dev';
const INVITE_FALLBACK = 'https://aa7230-max.github.io/Sward_world/';
const STEP_MS = 50;             // 20Hz 상태 전송
const LERP_MS = 100;            // 상대를 100ms 늦춰 그리며 두 표본 사이를 잇어요
const HP_MAX = 100;
const CHARS = ['grum', 'water', 'wizard'];
const CHAR_LOOK = {
  grum: { body: 0x8ecae6, head: 0xe9f7ff, trim: 0x3d7ea6, glow: 0x9fe4ff },
  water: { body: 0x4ea8de, head: 0xd6f2ff, trim: 0x1b6a93, glow: 0x7fe0ff },
  wizard: { body: 0x8f7bd6, head: 0xf0e6ff, trim: 0x4b3a86, glow: 0xc9a2ff },
};
// 스킬별 기본 피해 (실제 피해 = 기본 × (0.55 + 0.75×강도), 결계 중이면 20%)
const DMG = { fire: 7, frost: 6, wind: 8, growth: 3, explosion: 18, singularity: 20, tornado: 15, time: 10, cleave: 14, fusion: 26, slash: 6 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const now = () => performance.now();
const $ = (id) => document.getElementById(id);

export function mountPvp({ THREE, scene, lab, get, toast }) {
  const S = get;
  const SIG = (new URLSearchParams(location.search).get('sig') || SIG_DEFAULT).replace(/\/+$/, '');
  const name = (() => {
    try { return localStorage.getItem('sword.pvpname') || ''; } catch (e) { return ''; }
  })();

  const P = {
    on: false, role: '', code: '', st: 'idle',
    pc: null, dc: null, poll: 0, tick: 0, pingT: 0, ping: 0, pingAt: 0,
    me: { hp: HP_MAX }, opp: { hp: HP_MAX, name: '', char: 'grum', ward: false, castAt: 0, flying: false, sitting: false, speed: 0, seenAt: 0 },
    buf: [], seq: 0, lastHitAt: 0, lastParryAt: 0, ended: '', againAt: 0,
    avatar: null, ring: null, proj: [], raf: 0, started: 0, last: 0, sentHp: -1,
    foe: { actor: null, key: '', pending: false },
  };

  /* ───────────── 바깥과의 쪽지 (Worker) ───────────── */
  async function api(path, opt = {}) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(SIG + path, {
        method: opt.method || 'GET',
        headers: { 'content-type': 'application/json' },
        body: opt.body,
        cache: 'no-store',
        signal: ctl.signal,
      });
      const j = await r.json().catch(() => null);
      if (!j) return { error: 'bad_reply' };
      if (!r.ok) return { error: j.error || ('http_' + r.status) };
      return j;
    } catch (e) {
      return { error: String((e && e.name) === 'AbortError' ? 'timeout' : 'net') };
    } finally { clearTimeout(to); }
  }

  const myName = () => (name || (S().charKey === 'water' ? '워터' : S().charKey === 'wizard' ? '마법사' : '구름')).slice(0, 16);
  const myChar = () => (CHARS.includes(S().charKey) ? S().charKey : 'grum');

  /* ───────────── 화면(패널·HUD) ───────────── */
  function panel(on) { $('hm-pvp')?.classList.toggle('on', !!on); }
  function say(text, bad) {
    const el = $('pvp-msg'); if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
  }
  function setSt(st) {
    P.st = st;
    const w = $('pvp-wait');
    if (w) w.classList.toggle('on', st === 'waiting' || st === 'connecting');
    const wt = $('pvp-wait-txt');
    if (wt) wt.textContent = st === 'connecting' ? '연결하는 중… (1~3초)' : '상대를 기다리는 중 · 링크를 보내 주세요';
    const live = st === 'live';
    $('pvp-duel')?.classList.toggle('on', live);
    $('hm')?.classList.toggle('duel', live);
    if (live) { panel(false); }
    paintSt();
  }
  function paintSt() {
    const el = $('pvp-state');
    if (el) el.textContent = P.st === 'live' ? '연결됨' : P.st === 'waiting' ? '대기 중' : P.st === 'connecting' ? '연결 중' : '꺼짐';
  }
  function inviteLink(code) {
    let u;
    try { u = new URL(location.href); } catch (e) { u = new URL(INVITE_FALLBACK); }
    u.searchParams.set('room', code);
    u.hash = '';
    return u.toString();
  }
  function showLink(code) {
    const box = $('pvp-linkbox'), inp = $('pvp-link');
    if (!box || !inp) return;
    inp.value = inviteLink(code);
    box.classList.add('on');
    say(`방 코드 ${code} · 링크를 보내면 친구가 바로 들어와요`);
  }
  async function copyLink() {
    const v = $('pvp-link')?.value || '';
    if (!v) return;
    try {
      await navigator.clipboard.writeText(v);
      toast('🔗 초대 링크를 복사했어요 · 친구에게 붙여 넣어 주세요', 2400);
    } catch (e) {
      const i = $('pvp-link'); try { i.select(); i.setSelectionRange(0, 9999); document.execCommand('copy'); } catch (e2) { }
      toast('링크를 골랐어요 · 길게 눌러 복사해 주세요', 2400);
    }
  }
  async function shareLink() {
    const v = $('pvp-link')?.value || '';
    if (!v) return;
    try {
      if (navigator.share) await navigator.share({ title: '⚔️ 소드 월드 1:1 대전', text: '링크를 열면 바로 붙어요!', url: v });
      else await copyLink();
    } catch (e) { }
  }

  /* ───────────── 연결(WebRTC) ───────────── */
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };

  function makePc() {
    const pc = new RTCPeerConnection(ICE);
    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      if (s === 'failed') fail('연결이 끊겼어요 — 방을 다시 만들어 주세요');
      else if (s === 'disconnected' && P.st === 'live') setSt('connecting');
      else if (s === 'connected') paintSt();
    };
    return pc;
  }
  // ICE 모으기가 끝날 때까지(최대 3초) 기다려 offer/answer 한 번에 실어 보내요 — 시그널링 왕복을 줄이는 길.
  function iceDone(pc, ms = 3000) {
    return new Promise((res) => {
      if (pc.iceGatheringState === 'complete') return res();
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(t); pc.removeEventListener('icegatheringstatechange', h); res(); };
      const h = () => { if (pc.iceGatheringState === 'complete') fin(); };
      const t = setTimeout(fin, ms);
      pc.addEventListener('icegatheringstatechange', h);
    });
  }
  function wire(pc, dc) {
    P.dc = dc;
    dc.onopen = () => {
      setSt('live');
      P.me.hp = HP_MAX; P.opp.hp = HP_MAX; P.ended = ''; P.lastHitAt = 0;
      hideEnd();
      makeAvatar();
      send({ t: 'hi', n: myName(), c: myChar(), hp: P.me.hp });
      startLoop();
      paintHp();
      toast(`⚔️ ${P.opp.name || '상대'}와 붙었어요 · 먼저 상대 체력을 0으로!`, 2600);
    };
    dc.onclose = () => { if (P.st === 'live' || P.st === 'connecting') endDuel('연결이 끊겼어요'); };
    dc.onerror = () => { };
    dc.onmessage = (e) => {
      let m = null; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m && m.t) onMsg(m);
    };
  }
  function send(o) {
    if (P.dc && P.dc.readyState === 'open') { try { P.dc.send(JSON.stringify(o)); return true; } catch (e) { } }
    return false;
  }

  async function host() {
    if (P.on) return;
    say('방을 만드는 중…');
    setSt('connecting');
    const pc = makePc();
    P.pc = pc;
    const dc = pc.createDataChannel('duel', { ordered: true });
    wire(pc, dc);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await iceDone(pc);
      const r = await api('/v1/pvp/room', { method: 'POST', body: JSON.stringify({ sdp: pc.localDescription.sdp, name: myName(), char: myChar() }) });
      if (r.error) { fail(r.error === 'slow_down' ? '방을 너무 많이 만들었어요 · 잠시 뒤에' : '방을 만들지 못했어요 (' + r.error + ')'); return; }
      P.on = true; P.role = 'host'; P.code = r.code;
      showLink(r.code); setSt('waiting');
      clearInterval(P.poll);
      P.poll = setInterval(pollHost, 700);
    } catch (e) { fail('방을 만들지 못했어요'); }
  }
  async function pollHost() {
    if (P.st !== 'waiting' || P.role !== 'host' || !P.code) return;
    const r = await api('/v1/pvp/room/' + P.code);
    if (r.error === 'gone') { fail('방이 사라졌어요 · 다시 만들어 주세요'); return; }
    if (r.guest && r.answer) {
      clearInterval(P.poll); P.poll = 0;
      P.opp.name = r.guest.name || '손님'; P.opp.char = CHARS.includes(r.guest.char) ? r.guest.char : 'grum';
      say(`${P.opp.name}님이 들어왔어요 · 연결하는 중…`);
      setSt('connecting');
      try { await P.pc.setRemoteDescription({ type: 'answer', sdp: r.answer }); }
      catch (e) { fail('상대와 연결하지 못했어요 (망이 막혀 있을 수 있어요)'); }
    }
  }

  async function join(code) {
    if (P.on) return;
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (code.length !== 4) { say('방 코드 4자리를 넣어 주세요', true); return; }
    say('방을 찾는 중…');
    setSt('connecting');
    const r = await api('/v1/pvp/room/' + code);
    if (r.error) { say(r.error === 'gone' ? '없는 방이에요 · 코드를 확인해 주세요' : '연결하지 못했어요 (' + r.error + ')', true); setSt('idle'); return; }
    P.opp.name = (r.host && r.host.name) || '방장';
    P.opp.char = r.host && CHARS.includes(r.host.char) ? r.host.char : 'grum';
    const pc = makePc();
    P.pc = pc;
    pc.ondatachannel = (e) => wire(pc, e.channel);
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: r.offer });
      await pc.setLocalDescription(await pc.createAnswer());
      await iceDone(pc);
      const j = await api('/v1/pvp/room/' + code + '/join', { method: 'POST', body: JSON.stringify({ sdp: pc.localDescription.sdp, name: myName(), char: myChar() }) });
      if (j.error) { say(j.error === 'full' ? '이미 상대가 들어와 있는 방이에요' : '참가하지 못했어요 (' + j.error + ')', true); closeAll(true); return; }
      P.on = true; P.role = 'guest'; P.code = code;
      const ci = $('pvp-code'); if (ci) ci.value = code;
      say(`${P.opp.name}님의 방에 들어왔어요 · 연결하는 중…`);
    } catch (e) { say('참가하지 못했어요 (망이 막혀 있을 수 있어요)', true); closeAll(true); }
  }

  function fail(text) {
    say(text, true);
    setSt('idle');
    P.on = false; P.code = ''; P.role = '';
    clearInterval(P.poll); P.poll = 0;
    try { P.dc?.close(); } catch (e) { }
    try { P.pc?.close(); } catch (e) { }
    P.dc = P.pc = null;
    removeAvatar();
  }

  function closeAll(quiet) {
    const code = P.code;
    clearInterval(P.poll); P.poll = 0;
    try { P.dc?.close(); } catch (e) { }
    try { P.pc?.close(); } catch (e) { }
    P.dc = P.pc = null;
    if (code) api('/v1/pvp/room/' + code + '/leave', { method: 'POST' }).catch(() => { });
    removeAvatar();
    stopLoop();
    $('pvp-duel')?.classList.remove('on');
    hideEnd();
    P.on = false; P.code = ''; P.role = ''; P.st = 'idle'; P.ended = '';
    P.me.hp = P.opp.hp = HP_MAX;
    paintHp(); paintSt();
    say('링크 하나로 친구와 바로 붙어요 · 서버비 0원(P2P)');
    if (!quiet) panel(true);
  }

  /* ───────────── 오가는 말 ───────────── */
  function onMsg(m) {
    switch (m.t) {
      case 'hi': {
        if (m.n) P.opp.name = String(m.n).slice(0, 16);
        if (Number.isFinite(m.hp)) P.opp.hp = clamp(m.hp, 0, HP_MAX);
        const wasChar = P.opp.char;
        if (CHARS.includes(m.c)) P.opp.char = m.c;
        if (P.avatar && wasChar !== P.opp.char) makeAvatar();   // 캐릭터가 다르면 다시 세워요
        $('pvp-opp-nm') && ($('pvp-opp-nm').textContent = P.opp.name || '상대');
        paintHp();
        break;
      }
      case 's':
        pushState(m);
        if (Number.isFinite(m.hp)) { P.opp.hp = clamp(m.hp, 0, HP_MAX); }
        P.opp.ward = !!m.g;
        if (Number.isFinite(m.yaw)) P.opp.yaw = m.yaw;
        // 상대의 몸 상태(날기·앉기)도 VRM 자세에 그대로 써요 — 옛 판이 안 보내면 false로 둬요
        P.opp.flying = !!m.f;
        P.opp.sitting = !!m.si;
        paintHp();
        checkWin();
        break;
      case 'hp':
        if (Number.isFinite(m.hp)) { P.opp.hp = clamp(m.hp, 0, HP_MAX); paintHp(); checkWin(); }
        break;
      case 'k': case 'sl': incomingCast(m); break;
      case 'dmg':
        // 상대가 '내 공격을 맞았다'고 스스로 알려 온 피해 (반사일 때만)
        if (m.d > 0) hurt(m.d);
        break;
      case 'w':
        P.opp.ward = !!m.on;
        break;
      case 'p': send({ t: 'pr', at: m.at }); break;   // 핑 되돌려 주기(되돌린 것은 다시 돌려주지 않아요)
      case 'pr': P.ping = Math.max(0, Math.round(now() - m.at)); paintPing(); break;
      case 'ko':
        P.opp.hp = 0; paintHp(); checkWin();
        break;
      case 'again':
        if (P.ended) { resetDuel(); toast('⚔️ 다시 대전!', 1400); }
        break;
      case 'bye':
        endDuel('상대가 방을 나갔어요');
        break;
    }
  }

  function pushState(m) {
    const p = m.p;
    if (!Array.isArray(p) || p.length < 3) return;
    const x = +p[0], y = +p[1], z = +p[2];
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const b = P.buf;
    const prev = b[b.length - 1];
    const at = now();
    b.push({ at, x, y: Number.isFinite(y) ? y : 0, z, yaw: Number.isFinite(m.yaw) ? m.yaw : (P.opp.yaw || 0) });
    if (b.length > 8) b.shift();
    // 걷기·뛰기 애니메이션용 속도: 표본 사이 거리로 재고 부드럽게 이어요
    if (prev) {
      const sec = Math.max(0.02, (at - prev.at) / 1000);
      const v = Math.min(12, Math.hypot(x - prev.x, z - prev.z) / sec);
      P.opp.speed += (v - P.opp.speed) * 0.5;
    }
    P.opp.seenAt = at;
  }

  function incomingCast(m) {
    P.opp.castAt = now();
    const my = mePos();
    const from = { x: P.avatar ? P.avatar.position.x : P.opp.x || 0, y: (P.avatar ? P.avatar.position.y : 0) + 1.2, z: P.avatar ? P.avatar.position.z : P.opp.z || 0 };
    spawnBolt(from, { x: my.x, y: my.y + 1.1, z: my.z }, m.k);
    // 맞았나? — 내가 판정해요(내 좌표를 아는 건 나뿐이라서). 상대 앞쪽 부채꼴 안 + 사거리 안이면 명중.
    const dx = my.x - from.x, dz = my.z - from.z;
    const dist = Math.hypot(dx, dz);
    const reach = clamp(m.r || 10, 2, 16) + 1.5;
    if (dist > reach) return;
    const yaw = Number.isFinite(m.yaw) ? m.yaw : (P.opp.yaw || 0);
    if (dist > 2.2) {
      const cos = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / Math.max(0.001, dist);
      if (cos < 0.3) return;               // 70° 밖으로 빗나감
    }
    const base = DMG[m.k] || 7;
    const power = clamp(Number(m.p) || 0.5, 0.08, 1);
    let dmg = base * (0.55 + 0.75 * power) * (m.k === 'slash' ? 0.9 : 1);
    const warded = !!S().wardOn;
    const parried = now() - P.lastParryAt < 500;
    if (parried) {
      send({ t: 'dmg', d: Math.round(dmg * 0.5 * 10) / 10 });   // 완벽 반사 — 상대가 스스로 피해를 받아요
      flash(0.5, true);
      toast('✨ 완벽 반사!', 900);
      return;
    }
    if (warded) dmg *= 0.2;
    hurt(dmg, warded);
  }

  function hurt(dmg, warded) {
    if (P.ended || !P.on) return;
    dmg = Math.max(1, Math.round(dmg * 10) / 10);
    P.me.hp = clamp(P.me.hp - dmg, 0, HP_MAX);
    P.lastHitAt = now();
    flash(warded ? 0.25 : 0.7, warded);
    try { navigator.vibrate?.(warded ? 8 : 26); } catch (e) { }
    paintHp();
    send({ t: 'hp', hp: P.me.hp });
    if (P.me.hp <= 0) {
      send({ t: 'ko' });
      endDuel('', 'lose');
    }
  }

  function checkWin() {
    if (P.ended || !P.on) return;
    if (P.opp.hp <= 0) endDuel('', 'win');
  }

  function resetDuel() {
    P.me.hp = HP_MAX; P.opp.hp = HP_MAX; P.ended = '';
    hideEnd(); paintHp(); setSt('live');
    send({ t: 'hp', hp: P.me.hp });
  }

  function endDuel(text, result) {
    if (P.ended) return;
    P.ended = result || (P.me.hp <= 0 ? 'lose' : 'win');
    // v1.2.0 — 1:1 대전도 결투장 집중 모드에서 끝나면 자유 월드로 복귀
    try { S().v120?.leaveArena?.(); } catch (e) { }
    $('pvp-duel')?.classList.remove('on');
    const box = $('pvp-end');
    if (box) {
      const win = P.ended === 'win';
      const t = $('pvp-end-t'), s2 = $('pvp-end-s');
      if (t) { t.textContent = text ? '연결 끊김' : win ? '승리 ⚔️' : '패배'; t.classList.toggle('lose', !win && !text); }
      if (s2) s2.textContent = text || (win ? `${P.opp.name || '상대'}의 체력을 0으로 만들었어요` : '다시 붙어 볼까요?');
      box.classList.add('on');
    }
    try { navigator.vibrate?.(win ? [20, 40, 30] : [40, 60, 40]); } catch (e) { }
  }
  function hideEnd() { $('pvp-end')?.classList.remove('on'); }

  function flash(k, cool) {
    const el = $('pvp-flash'); if (!el) return;
    el.style.setProperty('--k', String(k));
    el.classList.toggle('cool', !!cool);
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
  }

  /* ───────────── 내 쪽 상태 보내기 (20Hz) ───────────── */
  function startLoop() {
    stopLoop();
    P.started = now();
    // v1.2.0 — 대전이 시작되면 결투장 집중 모드(배경 숨김)로 들어가요
    try { S().v120?.enterArena?.('pvp'); } catch (e) { }
    P.tick = setInterval(() => {
      if (!P.on) return;
      const my = mePos();
      const ward = !!S().wardOn;
      send({ t: 's', p: [+my.x.toFixed(2), +my.y.toFixed(2), +my.z.toFixed(2)], yaw: +(+my.yaw).toFixed(3), g: ward ? 1 : 0, hp: P.me.hp, c: myChar(), f: S().fly ? 1 : 0, si: S().sit ? 1 : 0 });
      // 스킬 사건은 따로 — 발동 순간 즉시 보내야 이펙트가 늦지 않아요
      pumpEvents();
      const t = now();
      if (t - P.pingAt > 2000) { P.pingAt = t; send({ t: 'p', at: t }); }
    }, STEP_MS);
    P.raf = requestAnimationFrame(paint);
  }
  function stopLoop() {
    clearInterval(P.tick); P.tick = 0;
    if (P.raf) cancelAnimationFrame(P.raf);
    P.raf = 0;
  }

  // hands.js 가 쌓아 두는 사건 큐(손 제스처·스킬)에서 '내가 쓴 기술'만 골라 보내요.
  function pumpEvents() {
    const list = (S().events || []).filter((e) => e.seq > P.seq);
    if (!list.length) return;
    P.seq = list[list.length - 1].seq;
    const my = mePos();
    for (const e of list) {
      const d = e.data || {};
      if (e.kind === 'cast') {
        send({ t: 'k', k: d.spell, p: d.power, r: d.range, x: +my.x.toFixed(2), z: +my.z.toFixed(2), yaw: +(+my.yaw).toFixed(3) });
      } else if (e.kind === 'fusion') {
        send({ t: 'k', k: 'fusion', p: d.power, r: d.range, x: +my.x.toFixed(2), z: +my.z.toFixed(2), yaw: +(+my.yaw).toFixed(3) });
      } else if (e.kind === 'slash') {
        send({ t: 'k', k: 'slash', p: d.power, r: 4, x: +my.x.toFixed(2), z: +my.z.toFixed(2), yaw: +(+my.yaw).toFixed(3) });
      } else if (e.kind === 'ward') {
        send({ t: 'w', on: d.on ? 1 : 0 });
      } else if (e.kind === 'parry') {
        P.lastParryAt = now();
      }
    }
  }

  function mePos() {
    const w = lab?.walker;
    const f = w ? w.feet : { x: 0, y: 0, z: 0 };
    return { x: f.x, y: f.y, z: f.z, yaw: w ? w.yaw : 0 };
  }

  /* ───────────── 상대 아바타(경량) ───────────── */
  function materials() {
    // 아바타는 드물게 새로 만들기 때문에, 공유하지 않고 매번 새 재질을 씨요(지울 때 안전하게).
    const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0x000000, emissiveIntensity: e ? 0.6 : 0 });
    return { body: M(0x8ecae6), head: M(0xe9f7ff), trim: M(0x3d7ea6), sword: M(0xfff0c0, 0xffcf8a) };
  }
  function makeAvatar() {
    removeAvatar();
    if (!THREE || !scene) return;
    const look = CHAR_LOOK[P.opp.char] || CHAR_LOOK.grum;
    const M = materials();
    const g = new THREE.Group();
    const bodyM = M.body.clone(); bodyM.color.setHex(look.body);
    const headM = M.head.clone(); headM.color.setHex(look.head);
    const trimM = M.trim.clone(); trimM.color.setHex(look.trim);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.72, 10), bodyM);
    torso.position.y = 1.02;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), headM);
    head.position.y = 1.6;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), trimM);
    hair.position.y = 1.63;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 0.09), bodyM);
    armL.position.set(-0.32, 1.14, 0); armL.rotation.z = 0.22;
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 0.09), bodyM);
    armR.position.set(0.32, 1.14, 0); armR.rotation.z = -0.22;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.13), trimM);
    legL.position.set(-0.13, 0.34, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.13), trimM);
    legR.position.set(0.13, 0.34, 0);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.86, 0.02), M.sword);
    sword.position.set(0.34, 1.12, 0.16);
    sword.rotation.x = 0.5;
    // 발밑 그림자(가짜) — 그림자 맵을 켜지 않고도 붙어 있는 느낌
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x0a0714, transparent: true, opacity: 0.3, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02;
    // 결계(방어막) 표시
    const ward = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 12), new THREE.MeshBasicMaterial({ color: look.glow, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    ward.position.y = 0.95; ward.visible = false;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 24), new THREE.MeshBasicMaterial({ color: look.glow, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    g.add(torso, head, hair, armL, armR, legL, legR, sword, sh, ward, ring);
    g.userData = { torso, head, armL, armR, legL, legR, sword, ward, ring, look, phase: 0,
      fallback: [torso, head, hair, armL, armR, legL, legR, sword], fallbackOn: true };
    scene.add(g);
    // 이름표(한 번만 만드는 작은 그림)
    try {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      const c2 = cv.getContext('2d');
      c2.font = '600 30px system-ui, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillStyle = 'rgba(12,9,24,0.72)'; c2.roundRect?.(8, 8, 240, 48, 14); c2.fill();
      c2.fillStyle = '#ffe9bd'; c2.fillText(P.opp.name || '상대', 128, 34);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.scale.set(1.5, 0.38, 1); sp.position.y = 2.08;
      g.add(sp);
    } catch (e) { }
    P.avatar = g;
    P.buf.length = 0;
    const my = lab?.walker?.feet;
    if (my) g.position.set(my.x + 1.6, my.y, my.z + 1.6);
    // 경량 몸은 VRM이 도착할 때까지의 임시배우예요. 바로 실제 VRM을 불러요.
    makeFoeActor();
  }

  /* ───────────── 상대 실제 VRM(구름·워터) / 기본 마법사 ───────────── */
  function makeFoeActor() {
    const F = P.foe;
    const char = P.opp.char;
    // 마법사는 VRM이 없어 경량 몸을 그대로 써요. 구름·워터는 실제 VRM을 불러와요.
    if (!THREE || !scene || char === 'wizard' || !CHAR_LOOK[char]) { dropFoeActor(); return; }
    if (F.actor && F.key === char) return;
    dropFoeActor();
    F.key = char; F.pending = true;
    try {
      const actor = createFoeCharacters({ THREE, scene });
      F.actor = actor;
      actor.select(char).then((ok) => {
        if (F.actor !== actor) return;           // 그사이 캐릭터를 바꿨거나 대전이 끝났어요
        F.pending = false;
        setFallback(!ok);                        // 로드 성공하면 경량 몸을 숨겨요
        if (!ok) { F.actor = null; F.key = ''; actor.dispose(); return; }
        // 원점에 한 프레임 보였다가 튀지 않게, 지금 자리로 옮겨 두고 시작해요
        try { const r = actor.root; if (r && P.avatar) { r.position.copy(P.avatar.position); r.rotation.y = P.avatar.rotation.y; } } catch (e) { }
      }).catch(() => {
        if (F.actor !== actor) return;
        F.pending = false; F.actor = null; F.key = '';
        try { actor.dispose(); } catch (e) { }
        setFallback(true);
      });
    } catch (e) { F.pending = false; }
  }
  function dropFoeActor() {
    const F = P.foe;
    const a = F.actor;
    F.actor = null; F.key = ''; F.pending = false;
    if (a) { try { a.dispose(); } catch (e) { } }
    setFallback(true);
  }
  function setFallback(on) {
    const u = P.avatar?.userData;
    if (!u || !u.fallback) return;
    if (u.fallbackOn === !!on) return;
    u.fallbackOn = !!on;
    for (const m of u.fallback) m.visible = !!on;
  }
  function removeAvatar() {
    dropFoeActor();
    if (!P.avatar) return;
    try { scene.remove(P.avatar); } catch (e) { }
    P.avatar.traverse?.((o) => { if (o.isMesh || o.isSprite) { try { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); } catch (e) { } } });
    P.avatar = null;
    P.buf.length = 0;
  }

  // 받은 표본 두 개 사이를 이어 그려요(100ms 늦춤) — 20Hz 로 와도 60fps 로 부드럽게.
  function sample(at) {
    const b = P.buf; if (!b.length) return null;
    if (b.length === 1 || at <= b[0].at) return b[0];
    const last = b[b.length - 1];
    if (at >= last.at) return last;
    for (let i = 1; i < b.length; i++) {
      const a = b[i - 1], c = b[i];
      if (at <= c.at) {
        const k = (at - a.at) / Math.max(1, c.at - a.at);
        let dy = c.yaw - a.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k, z: a.z + (c.z - a.z) * k, yaw: a.yaw + dy * k };
      }
    }
    return last;
  }

  let lastPaint = 0;
  function paint(t) {
    if (!P.on) return;
    P.raf = requestAnimationFrame(paint);
    const dt = clamp((t - (lastPaint || t)) / 1000, 0.001, 0.1);
    lastPaint = t;
    const g = P.avatar; if (!g) return;
    const s = sample(now() - LERP_MS) || { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y };
    const gy = lab?.world?.ground ? lab.world.ground(s.x, s.z) : s.y;
    const k = Math.min(1, dt * 14);
    g.position.x += (s.x - g.position.x) * k;
    g.position.z += (s.z - g.position.z) * k;
    g.position.y += ((Number.isFinite(s.y) && Math.abs(s.y - gy) > 0.4 ? s.y : gy) - g.position.y) * k;
    let dy = s.yaw - g.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    g.rotation.y += dy * Math.min(1, dt * 16);
    const u = g.userData;
    const moving = Math.hypot(s.x - g.position.x, s.z - g.position.z) > 0.02;
    u.phase += dt * 7;
    const sw = moving ? Math.sin(u.phase) * 0.5 : 0;
    const cast = now() - P.opp.castAt < 420;
    if (u.fallbackOn) {                 // 경량 몸이 보일 때만 팔다리를 움직여요(VRM이 오면 숨김)
      u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
      u.armR.rotation.x = cast ? -1.2 : -sw * 0.7;
      u.armR.rotation.z = cast ? 0.1 : -0.22;
      u.armL.rotation.x = sw * 0.7;
      u.sword.position.y = 1.12 + Math.sin(u.phase * 0.5) * 0.02;
    }
    u.ward.visible = !!P.opp.ward;
    u.ring.material.opacity = 0.35 + Math.sin(now() / 420) * 0.15;
    // 실제 VRM이 도착했으면 그 뼈에 같은 자세를 넘겨요 — 걷기·뛰기·날기·시전까지 VRM 모션으로.
    const F = P.foe;
    if (F.actor && F.actor.state.ready) {
      const gy2 = lab?.world?.ground ? lab.world.ground(g.position.x, g.position.z) : g.position.y;
      const air = g.position.y - gy2 > 0.35;
      F.actor.update(dt, {
        x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y,
        speed: now() - P.opp.seenAt < 400 ? (P.opp.speed || 0) : 0,
        grounded: !air && !P.opp.flying,
        landed: 0, pitch: 0,
        casting: now() - P.opp.castAt < 700,
        sitting: !!P.opp.sitting, flying: !!P.opp.flying,
        hidden: false,
      });
    }
    paintBolts(dt);
  }

  /* ───────────── 상대 기술 이펙트(가벼운 구슬 몇 개) ───────────── */
  function spawnBolt(from, to, kind) {
    if (!THREE || !scene) return;
    let m = P.proj.find((p) => !p.on);
    if (!m) {
      if (P.proj.length >= 4) m = P.proj[0];
      else {
        const col = 0xffcf8a;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
        scene.add(mesh);
        m = { mesh, on: false, t0: 0, from: null, to: null };
        P.proj.push(m);
      }
    }
    m.on = true; m.t0 = now(); m.from = { ...from }; m.to = { ...to };
    const c = { fire: 0xffb070, frost: 0xa8e8ff, wind: 0xd8fff0, explosion: 0xffb070, singularity: 0xc9a2ff, tornado: 0xbfe8ff, time: 0xd9c8ff, cleave: 0xffe6a8, slash: 0xfff2cc }[kind] || 0xbfe8ff;
    m.mesh.material.color.setHex(c);
    m.mesh.visible = true; m.mesh.position.set(from.x, from.y, from.z);
    m.mesh.scale.setScalar(kind === 'explosion' || kind === 'fusion' || kind === 'singularity' ? 1.7 : 1);
  }
  function paintBolts(dt) {
    for (const p of P.proj) {
      if (!p.on) continue;
      const k = (now() - p.t0) / 280;
      if (k >= 1) { p.on = false; p.mesh.visible = false; continue; }
      const e = 1 - Math.pow(1 - clamp(k, 0, 1), 2);
      p.mesh.position.set(p.from.x + (p.to.x - p.from.x) * e, p.from.y + (p.to.y - p.from.y) * e + Math.sin(k * Math.PI) * 0.35, p.from.z + (p.to.z - p.from.z) * e);
      p.mesh.material.opacity = 0.9 * (1 - k * 0.6);
      p.mesh.rotation.y += dt * 8;
    }
  }

  /* ───────────── 체력 · 핑 표시 ───────────── */
  function paintHp() {
    const a = $('pvp-hp-me'), b = $('pvp-hp-opp');
    if (a) a.style.transform = `scaleX(${clamp(P.me.hp / HP_MAX, 0, 1)})`;
    if (b) b.style.transform = `scaleX(${clamp(P.opp.hp / HP_MAX, 0, 1)})`;
    $('pvp-me-num') && ($('pvp-me-num').textContent = String(Math.max(0, Math.round(P.me.hp))));
    $('pvp-opp-num') && ($('pvp-opp-num').textContent = String(Math.max(0, Math.round(P.opp.hp))));
    $('pvp-opp-nm') && ($('pvp-opp-nm').textContent = P.opp.name || $('pvp-opp-nm').textContent);
  }
  function paintPing() {
    const el = $('pvp-ping'); if (el) el.textContent = `P2P · ${P.ping}ms`;
  }

  /* ───────────── 메뉴 붙이기 ───────────── */
  function bind() {
    $('pvp-host')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); host(); });
    $('pvp-go')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const v = $('pvp-code')?.value || '';
      join(v || new URLSearchParams(location.search).get('room') || '');
    });
    $('pvp-joinbtn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      $('pvp-code')?.classList.toggle('on');
      $('pvp-code')?.focus?.();
    });
    $('pvp-copy')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); copyLink(); });
    $('pvp-share')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); shareLink(); });
    $('pvp-close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); panel(false); });
    $('pvp-again')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!P.on) return;
      resetDuel();
      send({ t: 'again' }); P.againAt = now();
    });
    $('pvp-leave')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); closeAll(false); });
  }

  function open() { panel(true); paintSt(); }
  function state() {
    return {
      st: P.st, role: P.role, code: P.code, link: P.code ? inviteLink(P.code) : '',
      me: Math.round(P.me.hp), opp: Math.round(P.opp.hp), oppName: P.opp.name, ping: P.ping,
      buf: P.buf.length, avatar: !!P.avatar, ended: P.ended, dc: P.dc ? P.dc.readyState : 'none',
      oppChar: P.opp.char, foe: P.foe.actor ? P.foe.actor.state : null, foeSpeed: Math.round((P.opp.speed || 0) * 10) / 10,
    };
  }

  bind();
  paintSt(); paintPing();

  // 초대 링크(?room=CODE)로 들어왔으면 패널을 열고 한 번에 붙어요.
  const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (room.length === 4) {
    panel(true);
    const ci = $('pvp-code'); if (ci) { ci.value = room; ci.classList.add('on'); }
    say('초대 링크로 들어왔어요 · 곧 연결해요');
    setTimeout(() => { if (!P.on) join(room); }, 900);
  }

  return { open, host, join, leave: () => closeAll(false), state, send, get P() { return P; } };
}
