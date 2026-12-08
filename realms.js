/* ⚔️ 소드 월드 — 넓은 월드 · 5개 마을 여행 · NPC 대결 · 동물/요괴 사냥 · 성장 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   이 파일은 게임 원본(main.js)을 고치지 않고, 그 위에 '바깥 세상'을 얹어요.
   · 5개 지역: 🌿 초원(고향) · ❄️ 비르드홀름 설원 · 💧 유리 계곡 · 🌅 황혼 천공 · 🏰 심연 성채
   · 지역마다 NPC 마법사/전사 1~2명 — 가까이 가면 ⚔️ 대결, 이기면 그 NPC의 스킬을 뺏어요(영구).
   · 동물·요괴는 지역별 4~5마리만 동시에 살아 있고, 45m 밖은 그리지도 계산하지도 않아요.
   · 공격은 '즉발 데미지'가 아니라 날아가는 탄 — 도착 순간 거리로 HIT/MISS/GUARD를 가려요.
   · Lv·EXP·공격력·HP·가방·뺏은 스킬·장착 칸·현재 위치를 localStorage에 조용히 저장해요.

   무게 원칙: 새 텍스처·모델·오디오 0개. 상자·원뿔·구를 몇 개만 만들고 재사용(풀)해요.
             화면 밖 지역은 group.visible=false, 45m 밖 동물은 갱신 자체를 건너뛰어요. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const SAVE_KEY = 'sword.save.v2';

/* 지역 정의 — 좌표는 고향 마을(광장) 기준 상대값. 지형 높이는 groundY로 매번 맞춰요. */
const REGIONS = [
  {
    id: 'plains', name: '바람의 초원', em: '🌿', color: 0xa8d68a, sky: 0xdcefff,
    dx: 26, dz: 6, radius: 42, tier: 1, rec: 1,
    desc: '여관·마법탑·풍차가 있는 고향. 작은 마법(small-magic)의 초원에 여우와 멧돼지가 산다.',
    model: 'fox',
    beasts: [
      { key: 'fox', name: '초원 여우', hp: 30, dmg: 4, sp: 1.6, size: 1.0, col: 0xd08a4a, em: '🦊', model: 'fox' },
      { key: 'boar', name: '들멧돼지', hp: 52, dmg: 7, sp: 1.45, size: 1.15, col: 0x8a6a4a, em: '🐗', model: 'boar' },
    ],
    boss: { name: '결투의 대마법사', model: 'troll', h: 3.4, em: '🧙', line: '오래전 이 초원을 지킨 마법사의 마지막 제자다. 검을 들어라.' },
  },
  {
    id: 'snow', name: '비르드홀름 설원', em: '❄️', color: 0xcfe4f2, sky: 0xa8c4dc,
    dx: -150, dz: -78, radius: 48, tier: 2, rec: 3,
    desc: '전나무 숲과 눈안개, 통나무 오두막과 선돌이 서 있는 북쪽 땅. 눈 속에 묻힌 약속이 잠들어 있다.',
    model: 'deer',
    beasts: [
      { key: 'deer', name: '눈발 사슴', hp: 64, dmg: 7, sp: 2.3, size: 1.05, col: 0xdfeefc, em: '🦌', model: 'deer' },
      { key: 'elk', name: '서리 엘크', hp: 112, dmg: 11, sp: 1.5, size: 1.25, col: 0xb8cfd8, em: '🫎', model: 'elk' },
    ],
    boss: { name: '이끼 트롤', model: 'troll', h: 3.6, em: '🧟', line: '선돌 아래 잠든 이끼 트롤. 약속을 지키러 온 자만 지나갈 수 있다.' },
  },
  {
    id: 'garden', name: '유리 계곡 정원', em: '💧', color: 0x9fe4d8, sky: 0xc8f0ea,
    dx: 168, dz: -46, radius: 48, tier: 3, rec: 6,
    desc: '고산 호수와 폭포, 반딧불과 꽃밭 — 유리 온실(terrarium)의 기억이 서린 골짜기.',
    model: 'rabbit',
    beasts: [
      { key: 'rabbit', name: '이끼 토끼', hp: 70, dmg: 8, sp: 2.4, size: 1.0, col: 0xd8cbb0, em: '🐇', model: 'rabbit' },
      { key: 'frog', name: '수정 개구리', hp: 92, dmg: 10, sp: 1.7, size: 1.35, col: 0x9fd68a, em: '🐸', model: 'frog' },
    ],
    boss: { name: '유리 온실의 부엉이 왕', model: 'owl', h: 1.7, em: '🦉', line: '시들지 않는 유리 정원의 기억을 지키는 부엉이. 밤마다 온실의 이름을 부른다.' },
  },
  {
    id: 'dusk', name: '황혼의 천공 유적', em: '🌅', color: 0xf0b98a, sky: 0xd88a6a,
    dx: 58, dz: 186, radius: 50, tier: 4, rec: 10,
    desc: '떠 있는 행성 조각과 나무 비행선 정박지 — 태양(solar)을 그린 항해자의 섬. 황혼 속에 멈춘 탑의 노래가 들린다.',
    model: 'heron',
    beasts: [
      { key: 'heron', name: '황혼 왜가리', hp: 130, dmg: 13, sp: 1.9, size: 1.15, col: 0xe0c8ff, em: '🕊️', model: 'heron' },
      { key: 'owl', name: '별빛 부엉이', hp: 105, dmg: 11, sp: 2.6, size: 1.15, col: 0xffc8b0, em: '🦉', model: 'owl' },
    ],
    boss: { name: '태양 항해자', model: 'heron', h: 2.1, em: '🌞', line: '해를 등지고 서서, 저 별까지 닿는 검을 보여 달라던 항해자.' },
  },
  {
    id: 'citadel', name: '심연의 결투 성채', em: '🏰', color: 0xb09ac8, sky: 0x7a5a8a,
    dx: -92, dz: -196, radius: 46, tier: 5, rec: 15,
    desc: '최종 시련의 고대 아레나. 심연 기사와, 심연에 잠긴 거인들이 기다린다.',
    model: 'troll',
    beasts: [
      { key: 'abyssTroll', name: '심연 트롤', hp: 190, dmg: 16, sp: 1.15, size: 1.05, col: 0x9a7ac8, em: '🌑', model: 'troll' },
      { key: 'abyssElk', name: '심연 엘크', hp: 240, dmg: 18, sp: 1.5, size: 1.2, col: 0x8f8a9a, em: '🫎', model: 'elk' },
    ],
    boss: { name: '심연의 왕', model: 'troll', h: 4.2, em: '👑', line: '심연을 삼킨 왕. 오래전 이곳을 지킨 마법사들의 이름을 아직도 외운다.' },
  },
];

/* NPC — 지역마다 고유 외형·성격·스킬. skills: 이 NPC를 이기면 뺏는 스킬 키 */
const NPCS = [
  {
    id: 'arcanus', region: 'plains', name: '대마법사 아르카누스', em: '🧙', role: '초원의 대마법사',
    lv: 2, hp: 120, dmg: 6, color: 0x8a9ec8, robe: 0x5a6a9a, atk: '별의 화살', skills: ['singularity', 'cometfall'],
    line: '별이 너를 부른다. …오래전 이 초원을 지킨 이도 같은 말을 했지. 한 번 겨뤄 볼까?', win: '별의 무게를 견뎠구나. 이 마법은 이제 네 것이다. 바람은 계속 불 거야.',
  },
  {
    id: 'skadi', region: 'snow', name: '서리 전사 스카디', em: '🪓', role: '설원의 서리 전사',
    lv: 5, hp: 320, dmg: 13, color: 0xb8d8f0, robe: 0x406080, atk: '얼음 도끼', skills: ['axeStorm', 'iceWall', 'wolfPack'],
    line: '이 눈을 견딜 수 있으면 덤벼라. 눈 밑에 묻힌 약속처럼, 나도 쉽게 사라지지 않아.', win: '강하다. 얼음의 기술을 가져가라. …약속은 네가 이어라.',
  },
  {
    id: 'raiden', region: 'garden', name: '번개 정령사 라이덴', em: '⚡', role: '계곡의 번개 정령사',
    lv: 9, hp: 560, dmg: 19, color: 0xfff2a0, robe: 0x6a9a80, atk: '연쇄 번개', skills: ['thunder', 'firefly', 'seasonEcho'],
    line: '번개가 네 이름을 부르고 있어. 온실의 기억이 아직 너를 보고 있어.', win: '계곡이 너를 받아들였다. 번개를 써라. 계절은 네 편이야.',
  },
  {
    id: 'vega', region: 'dusk', name: '별 항해사 베가', em: '🌌', role: '황혼의 별 항해사',
    lv: 14, hp: 900, dmg: 27, color: 0xffd0a0, robe: 0x8a5a6a, atk: '유성 포격', skills: ['zenith', 'airship', 'starChart'],
    line: '저 별까지 닿는 검이냐? 황혼이 멈춘 탑에서 노래가 들리면, 보여 줘라.', win: '별이 네 편이 되었다. 항로를 가져가라.',
  },
  {
    id: 'mors', region: 'citadel', name: '심연 기사 모르스', em: '⚔️', role: '성채의 심연 기사',
    lv: 20, hp: 1500, dmg: 38, color: 0xb09ac8, robe: 0x3a2a4a, atk: '공간 참격', skills: ['cleave', 'redTemple', 'timeStop'],
    line: '여기까지 왔으니, 마지막 시련이다. 이 성채의 이름은 아무도 모르지만 — 오늘은 네가 기억해라.', win: '…네가 심연을 이겼다. 모든 기술을 가져라.',
  },
  {
    id: 'keeper', region: 'garden', name: '정원지기 미르', em: '🌿', role: '계곡의 정원지기',
    lv: 7, hp: 420, dmg: 12, color: 0xa8d8a0, robe: 0x4a7a5a, atk: '가시 덩굴', skills: ['firefly'],
    line: '꽃을 밟지 않는다면, 겨뤄 볼까요.', win: '정원이 당신을 기억할 거예요.',
  },
];

/* 아이템 정의 */
const ITEMS = {
  herb: { name: '치유 약초', em: '🌿', heal: 35, desc: 'HP +35' },
  potion: { name: '붉은 물약', em: '🧪', heal: 70, desc: 'HP +70' },
  essence: { name: '마력 정수', em: '💎', heal: 0, atk: 0.35, desc: '공격력 +35% (30초) · 쿨타임 초기화' },
  apple: { name: '황혼 열매', em: '🍎', heal: 50, desc: 'HP +50' },
};

/* ── 스토리 5장 ──
   한 장씩 이어지고, 끝나면 다음 마을이 강조돼요. 자유 여행은 언제든 가능해요. */
const STORY = [
  { ch: 1, region: 'plains', title: '바람의 초원', goal: '요괴 3마리 처치', type: 'kill', need: 3,
    line: '고향 초원에 그림자가 번졌어. 오래전 이곳을 지킨 마법사의 흔적이 아직 바람에 남아 있어 — 먼저 요괴를 쫓아내자.', next: '초원의 대마법사 아르카누스와 겨뤄 별의 마법을 이어받아요' },
  { ch: 2, region: 'snow', title: '비르드홀름 설원', goal: '서리 전사 스카디를 이겨라', type: 'npc', npc: 'skadi', need: 1,
    line: '북쪽 설원의 선돌이 울리고 있어. 눈 속에 묻힌 약속이 아직 지켜지기를 기다리는 것처럼.', next: '스카디를 이기면 얼음의 서약(스킬)이 열려요' },
  { ch: 3, region: 'garden', title: '유리 계곡 정원', goal: '번개 정령사 라이덴을 이겨라', type: 'npc', npc: 'raiden', need: 1,
    line: '계곡의 제단이 번쩍였어. 시들지 않는 유리 정원의 기억이 물빛으로 번지고 있어.', next: '라이덴의 번개를 이어받으면 황혼 유적으로' },
  { ch: 4, region: 'dusk', title: '황혼의 천공 유적', goal: '별 항해사 베가를 이겨라', type: 'npc', npc: 'vega', need: 1,
    line: '하늘에 뜬 행성 조각이 길을 가리켜. 황혼 속에 멈춘 탑의 노래가 별을 부르고 있어.', next: '베가를 이기면 별의 마법이 열려요' },
  { ch: 5, region: 'citadel', title: '심연의 결투 성채', goal: '심연 기사 모르스를 이겨라', type: 'npc', npc: 'mors', need: 1,
    line: '마지막 시련이 성채에서 기다려. 이름을 남기지 않은 왕이 아직도 이곳을 지키고 있어.', next: '모든 스킬을 모으면 진짜 모험이 시작돼요' },
];

export function createRealms({ THREE, scene, world, groundY, player, village, onEvent, guard, camera, bestiary, arena }) {
  const playerAt = typeof player === 'function' ? player : () => ({ x: 0, y: 0, z: 0 });
  const guardState = typeof guard === 'function' ? guard : () => ({ ward: false, dash: false });
  const water = Number.isFinite(world?.water) ? world.water : -999;
  const gY = (x, z) => {
    const y = groundY(x, z);
    return Number.isFinite(y) ? y : 0;
  };
  const home = village?.centre || { x: 0, z: 0 };
  const beasts_models = bestiary || null;
  const arenaRef = arena || null;

  /* ── 저장 ── */
  const stats = {
    lv: 1, exp: 0, atkMul: 1, hp: 100, maxHp: 100, mp: 30, maxMp: 30,
    gold: 0, kills: 0, quest: 0, questKills: 0, skills: ['fire', 'frost', 'wind', 'growth', 'explosion'],
    slots: [0, 1, 2, 3, 5, 4, 6, 7], bag: [], region: 'plains',
    x: null, z: null, atkBoost: 0, boostAt: 0, totalKills: 0, playAt: 0,
    tame: {}, bosses: {}, home: null, memories: {},
  };
  let dirty = false;
  const markDirty = () => { dirty = true; };
  const expNeed = (lv) => 26 + lv * 16;

  function save() {
    try {
      stats.playAt = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(stats));
      dirty = false;
    } catch (e) { }
  }
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!o || typeof o !== 'object') return false;
      for (const k of ['lv', 'exp', 'atkMul', 'hp', 'maxHp', 'mp', 'maxMp', 'gold', 'kills', 'totalKills', 'atkBoost', 'quest', 'questKills']) {
        if (Number.isFinite(o[k])) stats[k] = o[k];
      }
      if (Array.isArray(o.skills)) stats.skills = o.skills.filter((s) => typeof s === 'string');
      if (Array.isArray(o.slots) && o.slots.length === 8) stats.slots = o.slots.map((n) => (Number.isFinite(n) ? n : 0));
      if (Array.isArray(o.bag)) stats.bag = o.bag.filter((b) => b && ITEMS[b.type] && Number.isFinite(b.n)).map((b) => ({ type: b.type, n: clamp(b.n | 0, 0, 99) }));
      if (typeof o.region === 'string') stats.region = o.region;
      if (o.tame && typeof o.tame === 'object') stats.tame = o.tame;
      if (o.bosses && typeof o.bosses === 'object') stats.bosses = o.bosses;
      if (o.home && typeof o.home === 'object') stats.home = o.home;
      if (o.memories && typeof o.memories === 'object') stats.memories = o.memories;
      if (Number.isFinite(o.x) && Number.isFinite(o.z)) { stats.x = o.x; stats.z = o.z; }
      stats.lv = clamp(stats.lv | 0, 1, 99);
      stats.quest = clamp(stats.quest | 0, 0, STORY.length - 1);
      stats.questKills = clamp(stats.questKills | 0, 0, 99);
      stats.hp = clamp(stats.hp, 1, stats.maxHp);
      return true;
    } catch (e) { return false; }
  }

  /* ── 재질·지오메트리 (모두 공유, 새 파일 없음) ── */
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone: new THREE.ConeGeometry(1, 1, 8),
    sph: new THREE.SphereGeometry(1, 10, 8),
    ico: new THREE.IcosahedronGeometry(1, 0),
    ring: new THREE.RingGeometry(0.85, 1, 24),
    plane: new THREE.PlaneGeometry(1, 1),
  };
  const MAT = {
    stone: new THREE.MeshLambertMaterial({ color: 0xc8c0b0 }),
    snow: new THREE.MeshLambertMaterial({ color: 0xeaf4fb }),
    wood: new THREE.MeshLambertMaterial({ color: 0x7a5a3a }),
    leaf: new THREE.MeshLambertMaterial({ color: 0x2e4a3a }),
    water: new THREE.MeshLambertMaterial({ color: 0x8fd3f0, transparent: true, opacity: 0.6 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.85, depthWrite: false }),
    shade: new THREE.MeshBasicMaterial({ color: 0x0a0714, transparent: true, opacity: 0.25, depthWrite: false }),
    gold: new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.9, depthWrite: false }),
    shield: new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
    shadow: new THREE.MeshBasicMaterial({ color: 0x5a3a7a, transparent: true, opacity: 0.65, depthWrite: false }),
  };
  const meshes = [];       // 정리용
  const track = (m) => { meshes.push(m); return m; };

  function mesh(geo, mat, sx, sy, sz, x, y, z, ry = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = false;
    m.frustumCulled = true;
    return m;
  }

  /* ── 지역 그룹(정적 구조물) ── */
  const regions = [];
  function buildRegion(def) {
    const g = new THREE.Group();
    g.name = 'realm-' + def.id;
    scene.add(g);
    const x0 = home.x + def.dx, z0 = home.z + def.dz;
    const y0 = gY(x0, z0);
    const R = def.radius;
    const isHome = def.id === 'plains';
    const prop = (geo, mat, sx, sy, sz, lx, ly, lz, ry) => {
      const m = mesh(geo, mat, sx, sy, sz, x0 + lx, y0 + ly, z0 + lz, ry || 0);
      g.add(m); return m;
    };
    // 같은 모양이 여러 개인 것(나무·꽃·기둥)은 InstancedMesh 한 번으로 — 드로우콜 절감
    const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
    const inst = (geo, mat, list) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        _e.set(p.rx || 0, p.ry || 0, p.rz || 0);
        _q.setFromEuler(_e);
        _m4.compose(_v.set(x0 + p.lx, y0 + p.ly, z0 + p.lz), _q, _s.set(p.sx, p.sy, p.sz));
        im.setMatrixAt(i, _m4);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      g.add(im); return im;
    };
    // 땅 표식(지역의 경계를 알려 주는 옅은 원)
    const ring = prop(GEO.ring, new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), R, R, 1, 0, 0.12, 0, 0);
    ring.rotation.x = -Math.PI / 2;
    // 길잡이 표지판: 지역 이름이 새겨진 돌기둥 + 깃발
    prop(GEO.box, MAT.stone, 1.2, 3.0, 0.7, 0, 1.5, R * 0.55);
    prop(GEO.box, MAT.wood, 2.6, 0.22, 0.22, 0, 3.2, R * 0.55);
    const flagMat = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const flag = prop(GEO.plane, flagMat, 1.5, 0.9, 1, 1.3, 3.9, R * 0.55);
    flag.rotation.y = 0.4;

    if (def.id === 'snow') {
      // 전나무 숲 · 오두막 · 모닥불 · 선돌
      const trunks = [], crowns = [], caps = [];
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + rnd(-0.1, 0.1), r = R * rnd(0.45, 0.94);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const gy = gY(x0 + x, z0 + z) - y0;
        if (gy < -2) continue;
        trunks.push({ lx: x, ly: gy + 0.6, lz: z, sx: 0.18, sy: 1.2, sz: 0.18 });
        crowns.push({ lx: x, ly: gy + 2.4, lz: z, sx: 1.25, sy: 3.2, sz: 1.25 });
        caps.push({ lx: x, ly: gy + 3.4, lz: z, sx: 0.95, sy: 1.1, sz: 0.95 });
      }
      inst(GEO.cyl, MAT.wood, trunks); inst(GEO.cone, MAT.leaf, crowns); inst(GEO.cone, MAT.snow, caps);
      // 오두막
      prop(GEO.box, MAT.wood, 5, 2.4, 4, -R * 0.35, 1.2, -R * 0.3);
      const roof = prop(GEO.cone, MAT.snow, 4.2, 2.2, 4.2, -R * 0.35, 3.4, -R * 0.3);
      roof.rotation.y = Math.PI / 4;
      prop(GEO.box, MAT.wood, 1.2, 1.8, 0.2, -R * 0.35, 0.9, -R * 0.3 + 2.0);
      // 모닥불
      const fx0 = R * 0.2, fz0 = R * 0.24;
      const fy = gY(x0 + fx0, z0 + fz0) - y0;
      prop(GEO.cyl, MAT.stone, 0.9, 0.3, 0.9, fx0, fy + 0.15, fz0);
      const fire = prop(GEO.cone, MAT.glow, 0.45, 1.1, 0.45, fx0, fy + 0.8, fz0);
      def._fire = fire;
      // 선돌(뿔 달린 돌)
      const sx0 = -R * 0.15, sz0 = R * 0.34;
      prop(GEO.box, MAT.stone, 1.3, 4.2, 0.8, sx0, 2.1, sz0, 0.2);
      prop(GEO.cone, MAT.stone, 0.28, 1.6, 0.28, sx0 - 0.4, 4.4, sz0, 0);
      prop(GEO.cone, MAT.stone, 0.28, 1.6, 0.28, sx0 + 0.4, 4.4, sz0, 0);
    } else if (def.id === 'garden') {
      // 호수 · 폭포 · 꽃밭 · 제단
      const lake = prop(GEO.cyl, MAT.water, R * 0.42, 0.12, R * 0.42, R * 0.12, 0.06, -R * 0.1);
      lake.receiveShadow = false;
      prop(GEO.box, MAT.stone, 3.2, 3.0, 1.2, -R * 0.34, 1.5, -R * 0.4);
      prop(GEO.box, MAT.water, 3.0, 2.6, 0.4, -R * 0.34, 1.4, -R * 0.4 + 0.7);
      const flowerCols = [0xffb0d0, 0xfff0a0, 0xc8b0ff, 0xa0e8ff];
      for (let c = 0; c < flowerCols.length; c++) {
        const list = [];
        for (let i = 0; i < 8; i++) {
          const a = rnd(0, TAU), r = R * rnd(0.15, 0.85);
          const lx = Math.cos(a) * r, lz = Math.sin(a) * r;
          const gy = gY(x0 + lx, z0 + lz) - y0;
          if (gy < -1) continue;
          list.push({ lx, ly: gy + 0.35, lz, sx: 0.18, sy: 0.18, sz: 0.18 });
        }
        inst(GEO.ico, new THREE.MeshBasicMaterial({ color: flowerCols[c], transparent: true, opacity: 0.9 }), list);
      }
      const altar = prop(GEO.cyl, MAT.stone, 2.2, 0.5, 2.2, 0, 0.25, R * 0.3);
      altar.receiveShadow = false;
      prop(GEO.cyl, MAT.gold, 1.4, 0.12, 1.4, 0, 0.56, R * 0.3);
    } else if (def.id === 'dusk') {
      // 떠 있는 행성 조각 · 비행선 정박지 · 망원경
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4, r = R * rnd(0.4, 0.8);
        const p = prop(GEO.sph, new THREE.MeshLambertMaterial({ color: [0xd88a6a, 0x8a6ab0, 0xe0b080][i % 3] }), 1.2 + i * 0.25, 1.2 + i * 0.25, 1.2 + i * 0.25, Math.cos(a) * r, 9 + i * 2.2, Math.sin(a) * r);
        p.castShadow = false;
        def['_planet' + i] = p;
      }
      prop(GEO.cyl, MAT.wood, 0.35, 9, 0.35, -R * 0.3, 4.5, -R * 0.34);
      prop(GEO.box, MAT.wood, 6, 0.4, 2.2, -R * 0.3, 9.2, -R * 0.34, 0.3);
      const sail = prop(GEO.plane, new THREE.MeshBasicMaterial({ color: 0xffd8c0, transparent: true, opacity: 0.7, side: THREE.DoubleSide }), 5, 3, 1, -R * 0.3, 11.4, -R * 0.34);
      sail.rotation.y = 0.6;
      prop(GEO.cyl, MAT.stone, 0.5, 1.2, 0.5, R * 0.3, 0.6, R * 0.2);
      const tele = prop(GEO.cyl, MAT.gold, 0.22, 4.2, 0.22, R * 0.3, 3.0, R * 0.2);
      tele.rotation.z = 0.7;
    } else if (def.id === 'citadel') {
      // 고대 아레나 · 부서진 기둥 · 심연 균열
      const arena = prop(GEO.cyl, MAT.stone, R * 0.5, 0.5, R * 0.5, 0, 0.25, 0);
      arena.receiveShadow = false;
      prop(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xb09ac8, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }), R * 0.4, R * 0.4, 1, 0, 0.55, 0).rotation.x = -Math.PI / 2;
      const pillars = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, r = R * 0.44;
        const h = 3.2 + (i % 4) * 1.4;
        pillars.push({ lx: Math.cos(a) * r, ly: h / 2 + 0.4, lz: Math.sin(a) * r, sx: 0.55, sy: h, sz: 0.55, ry: a });
      }
      inst(GEO.cyl, MAT.stone, pillars);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.3;
        prop(GEO.box, MAT.wood, 0.3, 4.5, 0.3, Math.cos(a) * R * 0.55, 2.2, Math.sin(a) * R * 0.55);
      }
      prop(GEO.box, MAT.shadow, 6, 0.1, 1.2, 0, 0.6, 0, 0.5);
    } else {
      // 초원: 풍차 · 여관 · 마법탑(작고 가벼운 상징물)
      prop(GEO.cyl, MAT.stone, 1.8, 5.5, 1.8, R * 0.3, 2.75, R * 0.28);
      prop(GEO.cone, new THREE.MeshLambertMaterial({ color: 0x8a6a9a }), 2.3, 3.0, 2.3, R * 0.3, 6.9, R * 0.28);
      for (let i = 0; i < 4; i++) {
        const m = prop(GEO.box, MAT.wood, 0.16, 2.6, 0.5, R * 0.3, 6.4, R * 0.28);
        m.rotation.z = (i / 4) * TAU;
        m.position.x += Math.cos((i / 4) * TAU) * 1.3;
        m.position.y += Math.sin((i / 4) * TAU) * 1.3;
      }
      for (let i = 0; i < 7; i++) {
        const a = rnd(0, TAU), r = R * rnd(0.3, 0.9), lx = Math.cos(a) * r, lz = Math.sin(a) * r;
        const gy = gY(x0 + lx, z0 + lz) - y0;
        prop(GEO.cone, MAT.leaf, 0.9, 2.4, 0.9, lx, gy + 1.2, lz);
      }
      prop(GEO.box, MAT.wood, 4, 2.2, 3.2, -R * 0.24, 1.1, R * 0.2);
      prop(GEO.cone, new THREE.MeshLambertMaterial({ color: 0xb45a34 }), 3.6, 1.6, 3.6, -R * 0.24, 3.0, R * 0.2).rotation.y = Math.PI / 4;
    }

    const reg = {
      ...def, x: x0, z: z0, y: y0, group: g,
      sign: { x: x0, z: z0 + R * 0.55 },
      portal: { x: x0, z: z0 + R * 0.4 },
    };
    regions.push(reg);
    return reg;
  }
  for (const d of REGIONS) buildRegion(d);

  /* 고향 광장의 여행 표지판(빠른 이동 안내) */
  {
    const g = new THREE.Group();
    const bx = home.x + 8.5, bz = home.z - 2.5, by = gY(bx, bz);
    const post = mesh(GEO.cyl, MAT.wood, 0.16, 2.8, 0.16, bx, by + 1.4, bz);
    g.add(post);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const arrow = mesh(GEO.box, new THREE.MeshLambertMaterial({ color: REGIONS[i].color }), 1.1, 0.28, 0.1, bx + Math.cos(a) * 0.7, by + 2.4 - i * 0.34, bz + Math.sin(a) * 0.7, -a);
      g.add(arrow);
    }
    scene.add(g); regions.signGroup = g;
  }

  /* ── NPC ── */
  const npcs = [];
  function buildNpc(def) {
    const reg = regions.find((r) => r.id === def.region) || regions[0];
    const a = (npcs.length * 2.1) % TAU;
    const x = reg.x + Math.cos(a) * reg.radius * 0.22;
    const z = reg.z + Math.sin(a) * reg.radius * 0.22;
    const y = gY(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const robe = new THREE.MeshLambertMaterial({ color: def.robe });
    const skin = new THREE.MeshLambertMaterial({ color: 0xf0c9a6 });
    const body = mesh(GEO.cone, robe, 0.52, 1.5, 0.52, 0, 0.78, 0);
    const head = mesh(GEO.sph, skin, 0.24, 0.27, 0.24, 0, 1.78, 0);
    const hood = mesh(GEO.cone, robe, 0.34, 0.5, 0.34, 0, 1.98, 0);
    const staff = mesh(GEO.cyl, MAT.wood, 0.045, 2.3, 0.045, 0.46, 1.15, 0.06);
    const orb = mesh(GEO.sph, new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.95 }), 0.13, 0.13, 0.13, 0.46, 2.34, 0.06);
    const mark = mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), 1.1, 1.1, 1, 0, 0.04, 0);
    mark.rotation.x = -Math.PI / 2;
    g.add(body, head, hood, staff, orb, mark);
    scene.add(g);
    const guard = mesh(GEO.sph, MAT.shield, 1.0, 1.0, 1.0, 0, 1.1, 0);
    guard.visible = false; g.add(guard);
    // 고유 망토 · 마법 오라 (VRM 위에 얹어 마을별 색을 살려요)
    const cape = mesh(GEO.plane, new THREE.MeshLambertMaterial({ color: def.robe, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 0.7, 1.1, 1, 0, 1.15, -0.22);
    cape.rotation.x = 0.08; cape.visible = false;
    const aura = mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), 1.3, 1.3, 1, 0, 0.06, 0);
    aura.rotation.x = -Math.PI / 2;
    g.add(cape, aura);
    npcs.push({
      ...def, x, z, y, g, orb, mark, guard, cape, aura, body, head, hood,
      vrm: null, anim: 0, breath: Math.random() * TAU, chasing: false, hx: x, hz: z,
      baseY: y, alive: true, inDuel: false, hp: def.hp, max: def.hp, guardT: 0, atkT: rnd(3, 6),
      phase: Math.random() * TAU, defeated: stats.skills.includes(def.skills[0]),
    });
  }
  for (const n of NPCS) buildNpc(n);

  /* ── 경량 VRM '챔피언' — 이미 불러온 내 VRM을 한 번만 복제해, 가장 가까운 NPC 자리에 세워요.
        (추가 다운로드 0, 텍스처·지오메트리 공유, 동시에 한 명만) ── */
  let champ = null, champBones = null, champT = 0;
  function upgradeNpcVrm({ THREE: T, source, SkeletonUtils }) {
    // 이미 불러온 내 VRM을 한 번만 복제해 가장 가까운 NPC 자리에 세워요 (추가 다운로드 0).
    // 복제가 실패하면 도형 NPC가 그대로 남아 안전해요.
    if (!T || !source || !SkeletonUtils?.clone || champ) return false;
    try {
      const c = SkeletonUtils.clone(source);
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0);
      c.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false;
          // MToon/Basic 셰이더는 뼈가 많은 VRM에서 무겁고 일부 기기(소프트웨어 GL)에서 실패해요.
          // 그림(텍스처)과 색은 그대로 두고 가벼운 Lambert로 바꿉니다.
          try {
            const srcM = Array.isArray(o.material) ? o.material : [o.material];
            const outM = srcM.map((m) => {
              if (!m) return m;
              const lm = new T.MeshLambertMaterial({
                color: m.color ? m.color.clone() : 0xffffff,
                map: m.map || null,
                transparent: !!m.transparent || (m.opacity != null && m.opacity < 1),
                opacity: m.opacity == null ? 1 : m.opacity,
                alphaTest: m.alphaTest || 0,
                side: m.side,
                depthWrite: m.depthWrite !== false,
              });
              return lm;
            });
            o.material = Array.isArray(o.material) ? outM : outM[0];
          } catch (e) { }
        }
        if (o.isBone) {
          const n = String(o.name || '');
          if (/upperarm/i.test(n)) { if (/(^|[_\s])(r|right)/i.test(n)) champBones = { ...(champBones || {}), rua: o }; else if (/(^|[_\s])(l|left)/i.test(n)) champBones = { ...(champBones || {}), lua: o }; }
          else if (/lowerarm/i.test(n)) { if (/(^|[_\s])(r|right)/i.test(n)) champBones = { ...(champBones || {}), rla: o }; else champBones = { ...(champBones || {}), lla: o }; }
          else if (/head/i.test(n)) champBones = { ...(champBones || {}), head: o };
          else if (/chest|spine/i.test(n)) champBones = { ...(champBones || {}), chest: o };
        }
      });
      champBones = champBones || {};
      if (champBones.lua) champBones.lua.rotation.z = -1.18;
      if (champBones.rua) champBones.rua.rotation.z = 1.18;
      c.visible = false;
      scene.add(c);
      champ = c;
      return true;
    } catch (e) { champ = null; return false; }
  }

  function poseChamp(dt, n) {
    if (!champ) return;
    champT += dt;
    n.anim = Math.max(0, (n.anim || 0) - dt);
    champ.position.set(n.x, n.y, n.z);
    champ.rotation.y = n.g.rotation.y;
    const b = champBones || {};
    const atk = n.anim > 0 ? Math.sin((1 - n.anim / 0.6) * Math.PI) : 0;
    if (b.rua) { b.rua.rotation.x = -atk * 1.5; b.rua.rotation.z = 1.18 - atk * 0.45; }
    if (b.rla) b.rla.rotation.x = -atk * 0.6;
    if (b.lua) b.lua.rotation.x = Math.sin(champT * 1.6 + n.breath) * 0.03;
    if (b.chest) b.chest.rotation.x = Math.sin(champT * 1.4 + n.breath) * 0.02;
    if (b.head) b.head.rotation.y = Math.sin(champT * 0.7 + n.breath) * 0.08;
  }

  /* ── 동물·요괴 풀 (최대 5마리) ── */
  const alertTex = (() => {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,90,90,0.95)';
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.42, 0, TAU); g.fill();
    g.fillStyle = '#fff6f0';
    g.font = 'bold 46px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', S / 2, S / 2 + 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  function buildBeastMesh() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    const body = mesh(GEO.sph, bodyMat, 0.52, 0.42, 0.75, 0, 0.72, 0);
    const head = mesh(GEO.sph, bodyMat, 0.3, 0.3, 0.34, 0, 0.82, 0.66);
    const eyeL = mesh(GEO.sph, new THREE.MeshBasicMaterial({ color: 0xffe080 }), 0.06, 0.06, 0.06, -0.12, 0.9, 0.92);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.12;
    const earL = mesh(GEO.cone, darkMat, 0.1, 0.3, 0.1, -0.16, 1.05, 0.6);
    const earR = earL.clone(); earR.position.x = 0.16;
    const tail = mesh(GEO.cone, bodyMat, 0.13, 0.7, 0.13, 0, 0.82, -0.75);
    tail.rotation.x = -0.7;
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const l = mesh(GEO.box, darkMat, 0.13, 0.5, 0.13, i < 2 ? -0.24 : 0.24, 0.25, i % 2 ? 0.42 : -0.42);
      legs.push(l); g.add(l);
    }
    const shadow = mesh(GEO.ring, MAT.shade, 0.6, 0.6, 1, 0, 0.03, 0);
    shadow.rotation.x = -Math.PI / 2;
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTex, transparent: true, depthWrite: false }));
    mark.scale.setScalar(0.55); mark.position.set(0, 1.55, 0); mark.visible = false;
    g.add(body, head, eyeL, eyeR, earL, earR, tail, shadow, mark);
    g.visible = false;
    scene.add(g);
    return { g, body, head, bodyMat, tail, legs, eyeL, eyeR, mark };
  }
  const beasts = [];
  // 패드는 동시에 그리는 적 수를 줄여요(3마리) — 폰은 5마리
  const BEAST_MAX = (typeof window !== 'undefined' && window.__swordPadSpec) ? 3 : 5;
  for (let i = 0; i < BEAST_MAX; i++) {
    const m = buildBeastMesh();
    /* ⚔️ 1.2.1: 모델이 준비되기 전에도 '적이 여기 있다'가 보이게 — 바닥 그림자 링(항상) */
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(GEO.ring, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    ring.renderOrder = 4;
    scene.add(ring);
    beasts.push({ on: false, ...m, ring, ringMat, hp: 1, max: 1, x: 0, z: 0, y: 0, sp: 1, dmg: 1, size: 1, name: '', em: '', key: '', guard: 0, dash: 0, atkT: 2, tele: 0, cool: 0, alert: 0, alertT: 0, reg: '', ph: 0, aliveAt: 0, home: { x: 0, z: 0 } });
  }

  /* ── 아이템 풀 (최대 6개) ── */
  const items = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const core = mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.95 }), 0.24, 0.24, 0.24, 0, 0.5, 0);
    const halo = mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), 0.5, 0.5, 1, 0, 0.5, 0);
    halo.rotation.x = -Math.PI / 2;
    g.add(core, halo); g.visible = false; scene.add(g);
    items.push({ on: false, g, core, halo, type: 'herb', x: 0, z: 0, y: 0, ph: 0, reg: '' });
  }

  /* ── 탄(공격) 풀 ── */
  const shots = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const core = mesh(GEO.sph, new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.95 }), 0.2, 0.2, 0.2, 0, 0, 0);
    const trail = mesh(GEO.cone, new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.35, depthWrite: false }), 0.12, 0.9, 0.12, 0, 0, -0.5);
    trail.rotation.x = Math.PI / 2;
    g.add(core, trail); g.visible = false; scene.add(g);
    shots.push({ on: false, g, core, trail, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, dmg: 0, own: 'p', skill: '', target: null, lock: null, hitR: 1.35, power: 1, seen: 0 });
  }

  /* ── 공격 예고(붉은 원) 풀 — 0.5~0.7초 뒤 공격이 와요. 대시로 피하거나 결계로 막아요 ── */
  const tele = [];
  for (let i = 0; i < 5; i++) {
    const m = mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), 1.6, 1.6, 1, 0, 0, 0);
    m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m);
    tele.push({ m, t: 0, life: 0 });
  }
  function telegraph(x, y, z, r, life = 0.6) {
    const q = tele.find((t) => t.t <= 0) || tele[0];
    q.t = q.life = life;
    q.m.position.set(x, gY(x, z) + 0.06, z);
    q.m.userData.r = r;
    q.m.scale.set(r, r, 1);
    q.m.visible = true;
    q.m.material.opacity = 0.62;
  }
  /* ── 소환 포탈 — 적이 카메라 앞에서 뚝 튀어나오지 않게, 빛의 고리와 함께 서서히 나타나요 ── */
  const portals = [];
  for (let i = 0; i < 4; i++) {
    const m = mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), 1, 1, 1, 0, 0, 0);
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 5; scene.add(m);
    portals.push({ m, t: 0, life: 0, r: 1 });
  }
  function portal(x, z, r, life = 0.95) {
    const q = portals.find((p) => p.t <= 0) || portals[0];
    q.t = q.life = life; q.r = r;
    q.m.position.set(x, gY(x, z) + 0.05, z);
    q.m.scale.set(r * 0.5, r * 0.5, 1);
    q.m.material.opacity = 0.0;
    q.m.visible = true;
  }
  function updatePortals(dt) {
    for (const q of portals) {
      if (q.t <= 0) continue;
      q.t -= dt;
      const k = 1 - clamp(q.t / q.life, 0, 1);              // 0 → 1
      q.m.material.opacity = k < 0.35 ? k / 0.35 * 0.55 : (1 - (k - 0.35) / 0.65) * 0.55;
      const rr = q.r * (0.55 + 0.75 * k);
      q.m.scale.set(rr, rr, 1);
      if (q.t <= 0) { q.m.visible = false; q.m.material.opacity = 0; }
    }
  }

  function updateTele(dt) {
    for (const q of tele) {
      if (q.t <= 0) continue;
      q.t -= dt;
      const k = clamp(q.t / q.life, 0, 1);
      q.m.material.opacity = 0.22 + (1 - k) * 0.45;
      const rr = (q.m.userData.r || 1) * lerp(1.05, 0.92, k);
      q.m.scale.set(rr, rr, 1);
      if (q.t <= 0) q.m.visible = false;
    }
  }

  /* ── CC0 무기(GLTF) — Wyrdholm의 axe/spear/hammer (각 20~44KB, CC0)만 가볍게 빌려 써요 ── */
  const weaponOf = { skadi: './models/axe.glb', mors: './models/spear.glb', raiden: './models/hammer.glb' };
  let weaponsLoaded = false, weaponErr = '';
  async function loadWeapons() {
    if (weaponsLoaded) return; weaponsLoaded = true;
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const ld = new GLTFLoader();
      const cache = {};
      for (const [id, url] of Object.entries(weaponOf)) {
        try {
          const gl = await ld.loadAsync(url);
          const root = gl.scene;
          // 길이 1.1m로 맞추고, 재질은 그대로(작은 텍스처 한 장)
          const bb = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3(); bb.getSize(size);
          const k = 1.1 / Math.max(0.01, Math.max(size.x, size.y, size.z));
          const holder = new THREE.Group();
          root.scale.setScalar(k);
          root.position.set(0, 0, 0);
          holder.add(root);
          holder.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = true; } });
          cache[id] = holder;
        } catch (e) { weaponErr = 'load:' + String(e && e.message || e).slice(0, 80); }
      }
      for (const n of npcs) {
        const w = cache[n.id];
        if (!w) continue;
        const g = w.clone();
        g.position.set(0.62, 0.95, 0.18);
        g.rotation.set(0.2, 0, -0.55);
        n.g.add(g);
        n.weapon = g;
        meshes.push(g);
      }
    } catch (e) { }
  }

  try { loadWeapons(); } catch (e) { console.warn('weapons:', e); }

  /* ── 상태 ── */
  const state = {
    active: 'plains', ultra: true, viewR: 120, spawnT: 0, itemT: 0, saveT: 0, npcT: 0,
    duel: null, message: '', messageAt: 0, nearNpc: null, nearItem: null, locked: null,
    hurtAt: 0, dead: false, lastRegion: '', nearest: null,
    arena: false, regionBoss: null, regionKills: {}, bossAt: 0, combo: 0, comboAt: 0,
  };
  const emit = (kind, data) => { try { onEvent?.(kind, data); } catch (e) { } };

  /* ── 스토리 진행 ── */
  const chapter = () => STORY[clamp(stats.quest, 0, STORY.length - 1)];
  function questNow() {
    const q = chapter();
    const killDone = q.type === 'kill' ? Math.min(q.need, stats.questKills) : 0;
    const done = q.type === 'kill' ? stats.questKills >= q.need : !!stats.questDone;
    const goal = q.type === 'kill' ? `${q.goal} (${killDone}/${q.need})` : q.goal;
    return {
      ch: q.ch, title: q.title, region: q.region, line: q.line, next: q.next, type: q.type,
      goal, got: killDone, need: q.need, done, last: stats.quest >= STORY.length - 1,
    };
  }
  function questTarget() {
    const q = chapter();
    if (!q) return null;
    if (q.type === 'npc') {
      const n = npcs.find((x) => x.id === q.npc);
      return n ? { kind: 'npc', id: n.id, x: n.x, z: n.z, name: n.name, em: n.em } : null;
    }
    const reg = regions.find((r) => r.id === q.region) || regions[0];
    let best = null, bd = 1e9;
    for (const b of beasts) {
      if (!b.on || b.reg !== q.region) continue;
      const d = Math.hypot(b.x - reg.x, b.z - reg.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) return { kind: 'beast', id: best.key, x: best.x, z: best.z, name: best.name, em: best.em };
    return { kind: 'place', id: reg.id, x: reg.x, z: reg.z, name: reg.name, em: reg.em };
  }
  function advanceQuest() {
    const was = chapter();
    if (stats.quest >= STORY.length - 1) { stats.questDone = 1; emit('quest', { ...questNow(), finished: true, was }); return; }
    stats.quest++;
    stats.questKills = 0;
    stats.questDone = 0;
    markDirty(); save();
    emit('quest', { ...questNow(), advanced: true, was });
  }
  function questEvent(kind, d) {
    const q = chapter();
    if (!q) return;
    if (kind === 'kill' && q.type === 'kill' && d.region === q.region) {
      stats.questKills++;
      markDirty();
      if (stats.questKills >= q.need) advanceQuest();
      else emit('quest', { ...questNow() });
      return;
    }
    if (kind === 'npc' && q.type === 'npc' && d.id === q.npc) advanceQuest();
  }

  /* ── 지역 판정 & 저장 위치 복원 ── */
  function regionAt(x, z) {
    let best = regions[0], bd = 1e9;
    for (const r of regions) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < bd) { bd = d; best = r; }
    }
    return bd < best.radius * 1.25 ? best : null;
  }
  function applySavedPosition() {
    if (!Number.isFinite(stats.x) || !Number.isFinite(stats.z)) return false;
    const g = gY(stats.x, stats.z);
    if (g <= water + 0.4) return false;
    try { window.lab?.teleport?.(stats.x, stats.z, stats.x + Math.sin(0.4), stats.z + Math.cos(0.4)); } catch (e) { return false; }
    return true;
  }

  /* ── 레벨 · 보상 ── */
  function addExp(n) {
    if (!(n > 0)) return;
    stats.exp += n;
    let ups = 0;
    while (stats.exp >= expNeed(stats.lv) && stats.lv < 99) {
      stats.exp -= expNeed(stats.lv);
      stats.lv++;
      stats.atkMul = +(stats.atkMul * 1.12).toFixed(3);
      stats.maxHp += 8;
      stats.maxMp += 4;
      stats.hp = stats.maxHp;
      ups++;
    }
    if (ups) {
      emit('level', { lv: stats.lv, atk: atkMulNow(), maxHp: stats.maxHp, ups });
      save();
    }
    markDirty();
  }
  const atkMulNow = () => stats.atkMul * (Date.now() < stats.boostAt ? 1 + stats.atkBoost : 1) * (stats.home?.built?.forge ? 1.08 : 1);
  const atkPct = () => Math.round((atkMulNow() - 1) * 100);

  function addGold(n) { stats.gold = Math.max(0, stats.gold + (n | 0)); markDirty(); }
  function heal(n) {
    const before = stats.hp;
    stats.hp = clamp(stats.hp + n, 0, stats.maxHp);
    if (stats.hp !== before) { emit('heal', { hp: stats.hp, max: stats.maxHp }); markDirty(); }
    return stats.hp - before;
  }
  function hurtPlayer(n) {
    if (state.duel && state.duel.guard) n *= 0.2;
    stats.hp = Math.max(0, stats.hp - n);
    state.hurtAt = performance.now();
    emit('hurt', { hp: stats.hp, max: stats.maxHp, n });
    markDirty();
    if (stats.hp <= 0) {
      // 패배 패널티 없음 — HP 60%로 일어나요
      stats.hp = Math.ceil(stats.maxHp * 0.6);
      state.duel = null;
      emit('down', {});
    }
  }

  /* ── 가방 ── */
  function addItem(type, n = 1) {
    const it = ITEMS[type]; if (!it) return;
    const row = stats.bag.find((b) => b.type === type);
    if (row) row.n = clamp(row.n + n, 0, 99);
    else stats.bag.push({ type, n: clamp(n, 1, 99) });
    markDirty();
    emit('item', { type, n, ...it });
  }
  function useItem(type) {
    const it = ITEMS[type]; const row = stats.bag.find((b) => b.type === type);
    if (!it || !row || row.n <= 0) return false;
    row.n--;
    if (row.n <= 0) stats.bag = stats.bag.filter((b) => b.type !== type);
    let msg = it.name + ' 사용';
    if (it.heal) { const got = heal(it.heal); msg = `${it.em} ${it.name} · HP +${Math.round(got)}`; }
    if (it.atk) { stats.atkBoost = it.atk; stats.boostAt = Date.now() + 30000; msg = `${it.em} ${it.name} · 공격력 +${Math.round(it.atk * 100)}% (30초)`; }
    markDirty(); save();
    emit('use', { type, msg });
    return msg;
  }
  function dropItem(type) {
    const row = stats.bag.find((b) => b.type === type);
    if (!row || row.n <= 0) return false;
    row.n--;
    if (row.n <= 0) stats.bag = stats.bag.filter((b) => b.type !== type);
    markDirty(); save();
    return true;
  }

  /* ── 스킬 해금 ── */
  function hasSkill(key) { return stats.skills.includes(key); }
  function grantSkill(key) {
    if (!key || hasSkill(key)) return false;
    stats.skills.push(key);
    markDirty(); save();
    emit('steal', { key });
    return true;
  }

  /* ── 동물·요괴 (진짜 GLB 모델) ── */
  function modelFor(s, def, boss) {
    if (!beasts_models) return null;
    try {
      const key = def.model || 'fox';
      if (!beasts_models.has?.(key) && !beasts_models.ready.includes(key)) {
        if (!beasts_models.isFailed?.(key)) beasts_models.load(key).then(() => { if (s.on && !s.model) modelFor(s, def, boss); }).catch(() => { });
        if (s.g) s.g.visible = true;            // 로딩 동안은 실루엣을 보여 줘요
        return null;
      }
      if (s.model) { beasts_models.give(s.model); s.model = null; }
      s.model = beasts_models.take(key, {
        h: boss ? (def.h || 2.6) : (def.model === 'troll' ? 2.2 : (SPECIES_H[def.model] || 0.75)),
        scale: def.size || 1,
        shadow: !!boss,
        tint: boss ? (s.reg === 'citadel' ? 0x6a5a8a : s.reg === 'garden' ? 0xa8e8ff : s.reg === 'dusk' ? 0xffc070 : s.reg === 'snow' ? 0xdfeefc : undefined) : undefined,
      });
    } catch (e) { }
    if (s.g) s.g.visible = !s.model;           // 진짜 모델이 서면 도형은 숨겨요
    return s.model;
  }
  const SPECIES_H = { fox: 0.7, boar: 0.95, deer: 1.15, elk: 1.6, rabbit: 0.45, frog: 0.5, heron: 1.0, owl: 0.55, troll: 2.3 };

  function spawnBeast(force, bossKind) {
    const reg = regions.find((r) => r.id === state.active) || regions[0];
    if (!force && !reg) return null;
    const slot = beasts.find((b) => !b.on);
    if (!slot) return null;
    const p = playerAt();
    let bx = reg.x + rnd(-reg.radius * 0.4, reg.radius * 0.4);
    let bz = reg.z + rnd(-reg.radius * 0.4, reg.radius * 0.4);
    // v1.3.0: 26~36m 밖, 가능하면 **시야 원추 밖**에 나타나요(화면에 뚝 튀어나오던 팝인 제거).
    //        화면 안에 서야 할 때는 소환 포탈 + 작은 크기에서 자라나는 등장으로 부드럽게.
    let okFallback = false;
    for (let i = 0; i < 18; i++) {
      const a = rnd(0, TAU), d = rnd(26, 36);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!(gY(x, z) > water + 0.4 && Math.hypot(x - reg.x, z - reg.z) < reg.radius * 0.95)) continue;
      if (!inView(x, z)) { bx = x; bz = z; okFallback = true; break; }
      if (!okFallback) { bx = x; bz = z; okFallback = true; }
    }
    const isBoss = !!bossKind;
    const def = isBoss ? { key: 'boss', name: reg.boss?.name || '보스', em: reg.boss?.em || '👑', hp: 260 + reg.tier * 120, dmg: 10 + reg.tier * 4, sp: 1.15, size: 1.6, model: reg.boss?.model || 'troll', h: reg.boss?.h } : reg.beasts[(Math.random() * reg.beasts.length) | 0];
    const s = slot;
    s.on = true; s.reg = reg.id; s.key = def.key; s.name = def.name; s.em = def.em;
    s.boss = isBoss; s.mirror = false;
    s.max = s.hp = Math.round(def.hp * (isBoss ? 1 : 1 + reg.tier * 0.08));
    s.dmg = def.dmg; s.sp = def.sp; s.size = def.size;
    s.x = bx; s.z = bz; s.y = gY(bx, bz); s.home.x = bx; s.home.z = bz;
    s.guard = 0; s.dash = 0; s.atkT = rnd(2, 5); s.tele = 0; s.cool = rnd(1, 2.5); s.alert = 0; s.alertT = 0; s.ph = rnd(0, TAU); s.aliveAt = performance.now();
    s.g.position.set(bx, s.y, bz);
    s.g.scale.setScalar(Math.max(0.6, s.size || 1) * 0.3);
    s.g.rotation.y = Math.atan2(p.x - bx, p.z - bz);
    s.emerge = s.emergeMax = isBoss ? 1.1 : 0.8;            // 작은 크기 → 제 크기로 자라나요
    try { portal(bx, bz, (isBoss ? 2.4 : 1.25) * Math.max(0.7, s.size || 1), isBoss ? 1.2 : 0.9); } catch (e) { }
    s.bodyMat?.color?.setHex(def.col || 0xffffff);
    if (s.ringMat) s.ringMat.color.setHex(isBoss ? 0xff7a9a : 0xffd9a0);
    s.g.visible = true;                        // 포탈 위에서 작게 나타나 자라나요(모델이 준비되면 3D로 교체)
    modelFor(s, def, isBoss);                  // → 성공하면 여기서 s.g.visible=false
    if (isBoss) {
      state.regionBoss = s;
      emit('bossSpawn', { name: s.name, em: s.em, region: reg.id, hp: s.max, max: s.max, line: reg.boss?.line || '' });
    }
    return s;
  }

  function killBeast(b) {
    if (!b.on) return;
    b.on = false; b.g.visible = false;
    if (b.ring) b.ring.visible = false;
    if (b.model) { beasts_models?.give(b.model); b.model = null; }
    stats.kills++; stats.totalKills++;
    const reg = regions.find((r) => r.id === b.reg) || regions[0];
    const exp = Math.round((b.boss ? 60 : 8) + reg.tier * 7 + b.max * 0.05);
    addExp(exp);
    const gold = Math.round((b.boss ? 40 : 3) + reg.tier * 3 + Math.random() * 4);
    addGold(gold);
    // 드롭: 45% 아이템, 그중 가끔 정수 (보스는 꼭)
    if (b.boss || Math.random() < 0.55) {
      const r = Math.random();
      const type = b.boss ? 'essence' : r < 0.42 ? 'herb' : r < 0.72 ? 'potion' : r < 0.9 ? 'apple' : 'essence';
      spawnItem(type, b.x, b.z);
    }
    emit('kill', { name: b.name, em: b.em, exp, gold, lv: stats.lv, region: b.reg, boss: !!b.boss });
    questEvent('kill', { region: b.reg, name: b.name });
    // ── 지역 보스(리믹스): 그 마을에서 7마리째 쓰러뜨리면 보스가 깨어나요 ──
    if (!b.boss) {
      const n = (state.regionKills[b.reg] = (state.regionKills[b.reg] || 0) + 1);
      if (n % 7 === 0 && !state.regionBoss) setTimeout(() => { try { spawnBeast(true, true); } catch (e) { } }, 600);
    }
    if (b.boss) {
      // 리믹스 보스를 이기면 그 게임의 마법을 하나 뺏어요(영구)
      const reward = { plains: 'smallMagic', snow: 'wyrdRune', garden: 'terrarium', dusk: 'solarFlare', citadel: 'cleave' }[b.reg];
      const got = reward ? grantSkill(reward) : false;
      emit('bossDown', { name: b.name, region: b.reg, reward: got ? reward : '', gold, exp });
      state.regionBoss = null;
    }
    markDirty();
  }

  /* ── 아이템 ── */
  function spawnItem(type, x, z) {
    const it = items.find((i) => !i.on);
    if (!it) return null;
    const g = gY(x, z);
    it.on = true; it.type = type || 'herb';
    it.x = x; it.z = z; it.y = g + 0.5; it.ph = Math.random() * TAU; it.reg = state.active;
    const col = it.type === 'potion' ? 0xff8a8a : it.type === 'essence' ? 0x9fe4ff : it.type === 'apple' ? 0xffb070 : 0xa8f0a0;
    it.core.material.color.setHex(col); it.halo.material.color.setHex(col);
    it.g.position.set(x, it.y, z); it.g.visible = true;
    return it;
  }
  function pickupItem() {
    const it = state.nearItem;
    if (!it || !it.on) return null;
    it.on = false; it.g.visible = false;
    addItem(it.type, 1);
    return ITEMS[it.type];
  }

  /* ── 대결 ── */
  function challenge(id, opt) {
    const n = npcs.find((x) => x.id === id);
    if (!n) return { ok: false, why: '없는 상대' };
    if (state.duel) return { ok: false, why: '이미 대결 중' };
    const p = playerAt();
    // v1.4.0 — 결투장 모드에서는 우리가 상대를 결투장 안에 데려다 세우므로 거리 조건을 건너뛸 수 있어요
    if (!opt?.force && Math.hypot(p.x - n.x, p.z - n.z) > 14) return { ok: false, why: '조금 더 가까이 가 주세요' };
    state.duel = { npc: n, hp: n.max, max: n.max, guard: false, guardT: 0, atkT: 2.2, t: 0, stolen: false };
    n.inDuel = true; n.hp = n.max; n.guard.visible = false;
    emit('duel', { phase: 'start', id, name: n.name, hp: n.max, max: n.max, x: n.x, y: n.y, z: n.z });
    return { ok: true, npc: n };
  }
  function endDuel(win) {
    const d = state.duel; if (!d) return;
    const n = d.npc;
    n.inDuel = false; n.guard.visible = false;
    // 결투장에서 싸웠어도 끝나면 제자리로 돌아가요 (평화로운 자유 월드)
    try { if (Number.isFinite(n.hx)) { n.x = n.hx; n.z = n.hz; n.y = gY(n.x, n.z); n.g.position.set(n.x, n.y, n.z); } } catch (e) { }
    if (win) {
      const got = [];
      for (const k of n.skills) if (grantSkill(k)) got.push(k);
      const exp = Math.round(20 + n.lv * 9);
      addExp(exp); addGold(n.lv * 4);
      n.defeated = true;
      emit('duel', { phase: 'win', id: n.id, name: n.name, skills: got, exp, gold: n.lv * 4 });
      questEvent('npc', { id: n.id, name: n.name });
      if (got.length) save();
      // 대결 후 NPC는 잠시 앉아 있어요(다시 도전 가능)
      n.hp = n.max;
    } else {
      emit('duel', { phase: 'lose', id: n.id, name: n.name });
      n.hp = n.max;
    }
    state.duel = null;
  }
  function hurtNpc(n, dmg, guarded) {
    const d = state.duel; if (!d || d.npc !== n) return false;
    const real = guarded ? dmg * 0.15 : dmg;
    d.hp = Math.max(0, d.hp - real);
    emit('npcHit', { hp: d.hp, max: d.max, guarded, dmg: real });
    if (d.hp <= 0) { endDuel(true); return true; }
    return false;
  }

  /* ── 탄 발사 · 도착 판정 ── */
  function cast({ x, y, z, dx, dy, dz, power = 1, range = 14, dmg = 20, skill, target, color }) {
    const s = shots.find((q) => !q.on) || shots[0];
    const len = Math.hypot(dx, dy, dz) || 1;
    const speed = 26 + range * 0.5;
    s.on = true; s.life = 0;
    s.x = x; s.y = y; s.z = z;
    s.vx = dx / len * speed; s.vy = dy / len * speed; s.vz = dz / len * speed;
    s.dmg = dmg; s.power = power; s.skill = skill || ''; s.own = 'p';
    s.target = target ? { x: target.x, y: target.y, z: target.z, id: target.id, kind: target.kind } : null;
    s.lock = target ? { id: target.id, kind: target.kind, name: target.name, hp: target.hp, max: target.max } : null;
    s.hitR = 1.1 + (skill ? 0.35 : 0) + (target?.size || 0) * 0.25;
    s.seen = performance.now();
    const col = color || 0xffe6a0;
    s.core.material.color.setHex(col);
    s.trail.material.color.setHex(col);
    s.g.position.set(x, y, z); s.g.visible = true;
    s.core.scale.setScalar(0.9 + power * 0.7);
    return s;
  }

  /** 적 목록(사냥감 + 대결 상대) — HUD 락온과 자동 초점이 함께 써요 */
  function foes() {
    const out = [];
    for (const b of beasts) {
      if (!b.on || b.reg !== state.active) continue;
      out.push({ kind: 'beast', id: b.key + '@' + b.home.x.toFixed(1) + ',' + b.home.z.toFixed(1), x: b.x, y: b.y + 1.0 * b.size, z: b.z, hp: b.hp, max: b.max, boss: !!b.boss, nm: b.name, guard: b.guard > 0, size: b.size, ref: b });
    }
    const d = state.duel;
    if (d) out.push({ kind: 'npc', id: 'npc:' + d.npc.id, x: d.npc.x, y: d.npc.y + 1.5, z: d.npc.z, hp: d.hp, max: d.max, boss: true, nm: d.npc.name, guard: d.guard, size: 1.1, ref: d.npc });
    return out;
  }

  /** 카메라 시야 안에서 가장 알맞은 적 — 주먹을 쥐면 여기로 조준이 붙어요 */
  function lockTarget(camPos, camDir, maxDist = 42) {
    const list = foes();
    let best = null, bs = -1;
    for (const f of list) {
      const dx = f.x - camPos.x, dy = f.y - camPos.y, dz = f.z - camPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxDist || d < 0.8) continue;
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / d;
      if (dot < 0.45) continue;
      const score = dot * 2.6 + (1 - Math.min(1, d / maxDist)) * 1.8 + (f.boss ? 0.5 : 0);
      if (score > bs) { bs = score; best = { ...f, d }; }
    }
    state.locked = best;
    return best;
  }

  /* ── 충돌 판정 ── */
  const POPUP = { x: 0, y: 0, z: 0 };
  function resolveShot(s) {
    if (s.own !== 'p') return false;    // 적이 쏜 탄은 적을 맞히지 않아요(아군 오사 방지)
    // 대결 상대 우선
    const d = state.duel;
    const candidates = [];
    if (d) candidates.push({ kind: 'npc', ref: d.npc, x: d.npc.x, y: d.npc.y + 1.1, z: d.npc.z, guard: d.guard, size: 1.1 });
    for (const b of beasts) if (b.on && b.reg === state.active) candidates.push({ kind: 'beast', ref: b, x: b.x, y: b.y + 0.8 * b.size, z: b.z, guard: b.guard > 0, size: b.size });
    let hit = null, hd = 1e9;
    for (const c of candidates) {
      const dd = Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z);
      const r = 1.0 + c.size * 0.55 + s.power * 0.35;
      if (dd < r && dd < hd) { hit = c; hd = dd; }
    }
    if (hit) {
      const guarded = hit.guard;
      const real = guarded ? s.dmg * 0.15 : s.dmg;
      if (hit.kind === 'npc') hurtNpc(hit.ref, s.dmg, guarded);
      else {
        const b = hit.ref;
        b.hp -= real;
        b.guard = Math.max(0, (b.guard || 0) - 0.5);
        if (b.hp <= 0) killBeast(b);
      }
      emit(guarded ? 'guard' : 'hit', { x: hit.x, y: hit.y + 0.6, z: hit.z, dmg: real, kind: hit.kind, name: hit.ref.name || hit.ref.nm, power: s.power });
      s.on = false; s.g.visible = false;
      return true;
    }
    // 아직 비행 중이면 계속
    return false;
  }

  function updateShots(dt) {
    const p = playerAt();
    const gs = guardState();
    for (const s of shots) {
      if (!s.on) continue;
      s.life += dt;
      // NPC·요괴가 쏜 탄: 플레이어가 대시로 피하거나 결계로 막으면 통하지 않아요
      if (s.own === 'n') {
        const dd = Math.hypot(s.x - p.x, s.y - (p.y + 1.0), s.z - p.z);
        if (dd < 1.15) {
          s.on = false; s.g.visible = false;
          if (gs.dash) { emit('dodge', { x: p.x, y: p.y + 1.2, z: p.z }); continue; }
          if (gs.ward) { emit('block', { x: p.x, y: p.y + 1.2, z: p.z }); continue; }
          hurtPlayer(s.dmg);
          emit('playerHit', { dmg: s.dmg });
          continue;
        }
      }
      // 우리 탄이 대결 상대에게 가까워지면, 상대도 옆으로 회피해요(빗나감!)
      const dl = state.duel;
      if (s.own === 'p' && dl) {
        const dn = Math.hypot(s.x - dl.npc.x, s.z - dl.npc.z);
        if (dn < 6 && !(dl.dodge > 0) && Math.random() < dt * 1.4) {
          dl.dodge = 0.34;
          const a = Math.atan2(dl.npc.z - p.z, dl.npc.x - p.x) + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
          dl.dvx = Math.cos(a); dl.dvz = Math.sin(a);
          emit('npcDodge', { x: dl.npc.x, y: dl.npc.y + 1.2, z: dl.npc.z, name: dl.npc.name });
        }
      }
      // 살짝 유도(자동 초점): 목표가 살아 있으면 방향을 35%만 보정
      if (s.target) {
        const t = s.target;
        let tx = t.x, ty = t.y, tz = t.z;
        const d = state.duel;
        if (t.kind === 'npc' && d && d.npc.id === t.id) { tx = d.npc.x; ty = d.npc.y + 1.1; tz = d.npc.z; }
        else if (t.kind === 'beast') {
          const b = beasts.find((q) => q.on && (q.key + '@' + q.home.x.toFixed(1) + ',' + q.home.z.toFixed(1)) === t.id);
          if (b) { tx = b.x; ty = b.y + 0.8 * b.size; tz = b.z; }
        }
        const dx = tx - s.x, dy = ty - s.y, dz = tz - s.z;
        const dl = Math.hypot(dx, dy, dz) || 1;
        const sp = Math.hypot(s.vx, s.vy, s.vz);
        const k = Math.min(1, dt * 0.9);
        s.vx = lerp(s.vx, dx / dl * sp, k);
        s.vy = lerp(s.vy, dy / dl * sp, k);
        s.vz = lerp(s.vz, dz / dl * sp, k);
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.g.position.set(s.x, s.y, s.z);
      s.g.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      if (resolveShot(s)) continue;
      if (s.life > 1.8) {
        s.on = false; s.g.visible = false;
        // 도착했는데 못 맞혔다 → 빗나감! (겨눈 상대가 있었을 때만 알려요)
        if (s.lock) emit('miss', { x: s.x, y: s.y, z: s.z, name: s.lock.name });
      }
    }
  }

  /* ── NPC·동물 갱신 ── */
  function updateNpcs(dt, p, here) {
    let near = null, nd = 30;
    for (const n of npcs) {
      // 다른 마을 NPC는 그리지도, 계산하지도 않아요(지역 컬링 v1.1.1)
      // v1.4.0 — 결투장 모드에서는 '지금 겨루는 상대'만 보여요(다른 마을 NPC는 그대로 숨김).
      if (!state.arena && here && n.region !== here) { if (n.g.visible) n.g.visible = false; continue; }
      const d = Math.hypot(p.x - n.x, p.z - n.z);
      const vis = state.arena ? (n.inDuel || d < 60) : d < 52;
      n.g.visible = vis;
      if (!vis) continue;
      n.orb.material.opacity = 0.6 + 0.35 * Math.sin(performance.now() / 500 + n.phase);
      n.mark.visible = !n.inDuel;
      if (n.inDuel) {
        n.g.rotation.y = Math.atan2(p.x - n.x, p.z - n.z);
        n.guard.visible = state.duel?.guard || false;
        if (!n.anim) n.anim = 0;
      }
      if (d < nd) { nd = d; near = n; }
    }
    // 한 명만 VRM으로 — 25m 안 + 화면에 들어올 때만(스프링본 없이 뼈만 조금). 그 밖에는 도형 몸 그대로.
    if (champ) {
      const show = !!near && nd < 25 && inView(near.x, near.z);
      if (show) {
        champ.visible = true;
        for (const n of npcs) {
          const hide = n === near;
          if (n.body) n.body.visible = !hide;
          if (n.head) n.head.visible = !hide;
          if (n.hood) n.hood.visible = !hide;
          if (n.cape) n.cape.visible = !hide;
        }
        poseChamp(dt, near);
      } else {
        if (champ.visible) champ.visible = false;
        for (const n of npcs) { if (n.body) n.body.visible = true; if (n.head) n.head.visible = true; if (n.hood) n.hood.visible = true; if (n.cape) n.cape.visible = true; }
      }
    }
  }

  /** 카메라 앞쪽인지 — VRM 한 명만 세우는 판단에 써요 (카메라를 못 받으면 항상 참) */
  const _fwd = new THREE.Vector3(), _to = new THREE.Vector3();
  function inView(x, z) {
    if (!camera) return true;
    try {
      camera.getWorldDirection(_fwd); _fwd.y = 0;
      _to.set(x - camera.position.x, 0, z - camera.position.z);
      if (_to.lengthSq() < 1e-4) return true;
      return _fwd.dot(_to) > 0.15 * _fwd.length() * _to.length();     // 약 80° 원추 안
    } catch (e) { return true; }
  }

  /* ── 동물·요괴 AI  /* ── 동물·요괴 AI: 18m 안이면 '!' 하고 달려와 공격 예고 뒤 쏘고, 옆으로 피하기도 해요 ── */
  function beastShoot(b, p) {
    const ox = b.x, oy = b.y + 1.0 * b.size, oz = b.z;
    const dx = p.x - ox, dy = (p.y + 1.0) - oy, dz = p.z - oz;
    // 보스는 세 갈래 부채꼴로 쏘아요 (리믹스 보스 패턴)
    const fan = b.boss ? [-0.20, 0, 0.20] : [0];
    for (const ang of fan) {
      const s = shots.find((q) => !q.on); if (!s) return;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = dx * ca - dz * sa, rz = dx * sa + dz * ca;
      const l = Math.hypot(rx, dy, rz) || 1;
      s.on = true; s.own = 'n'; s.life = 0; s.dmg = b.dmg * (b.boss ? 0.8 : 1); s.power = 1; s.skill = 'beast';
      s.x = ox; s.y = oy; s.z = oz;
      const sp = 15 + b.sp * 2;
      s.vx = rx / l * sp; s.vy = dy / l * sp; s.vz = rz / l * sp;
      s.target = null; s.lock = null; s.hitR = 0.9; s.seen = performance.now();
      s.core.material.color.setHex(b.boss ? 0xff6a9a : 0xff9a6a); s.trail.material.color.setHex(b.boss ? 0xff6a9a : 0xff9a6a);
      s.g.position.set(ox, oy, oz); s.g.visible = true;
    }
    emit('beastCast', { x: ox, y: oy, z: oz, name: b.name });
  }

  function updateBeasts(dt, p, here) {
    const reg = state.active;
    let live = 0;
    const gs = guardState();
    for (const b of beasts) {
      if (!b.on) continue;
      // 내가 있는(가장 가까운) 마을이 아니면 계산도 그리기도 하지 않아요
      if ((here && b.reg !== here) || b.reg !== reg) { b.on = false; b.g.visible = false; if (b.ring) b.ring.visible = false; if (b.model) { beasts_models?.give(b.model); b.model = null; } continue; }
      live++;
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      // 결투장 집중 모드: 필드 요괴는 잠시 숨겨요(대결 상대·보스만 남김)
      if (state.arena && !b.boss) { if (b.model) b.model.holder.visible = false; b.g.visible = false; if (b.ring) b.ring.visible = false; continue; }
      if (d > 50) { b.g.visible = false; if (b.ring) b.ring.visible = false; if (b.model) b.model.holder.visible = false; continue; }
      b.g.visible = !b.model;               // 진짜 모델이 없을 때만 실루엣
      b.ph += dt;
      // 소환 등장: 작게 → 제 크기로 (실루엣·진짜 모델 둘 다)
      if (b.emerge > 0) {
        b.emerge = Math.max(0, b.emerge - dt);
        const e = 1 - b.emerge / (b.emergeMax || 0.8);
        const ek = 0.3 + 0.7 * (1 - Math.pow(1 - e, 3));
        b.g.scale.setScalar(Math.max(0.6, b.size || 1) * ek);
        if (b.model) b.model.holder.scale.setScalar(ek);
      } else {
        b.g.scale.setScalar(Math.max(0.6, b.size || 1));
        if (b.model) b.model.holder.scale.setScalar(1);
      }
      const near = d < 20;
      if (near && !b.alert) { b.alert = 1; b.alertT = 1.4; if (b.mark) b.mark.visible = true; }
      if (b.alertT > 0) { b.alertT -= dt; if (b.alertT <= 0 && b.mark) b.mark.visible = false; }
      // 방어/회피
      if (b.guard > 0) b.guard = Math.max(0, b.guard - dt);
      else if (near && Math.random() < dt * 0.05) { b.guard = 0.9; emit('beastGuard', { x: b.x, y: b.y + 1.2 * b.size, z: b.z }); }
      if (b.dash > 0) b.dash = Math.max(0, b.dash - dt);
      else if (near && Math.random() < dt * 0.12) { b.dash = 0.4; b.dvx = -((p.z - b.z) / Math.max(0.1, d)); b.dvz = (p.x - b.x) / Math.max(0.1, d); if (Math.random() < 0.5) { b.dvx *= -1; b.dvz *= -1; } }
      // 공격 예고 → 발사
      if (b.tele > 0) {
        b.tele -= dt;
        if (b.tele <= 0) beastShoot(b, p);
      } else if (near && d < 14 && (b.cool || 0) <= 0 && Math.random() < dt * 0.9) {
        b.tele = 0.55; b.cool = rnd(2.6, 4.2);
        telegraph(b.x, b.y, b.z, 1.5 * b.size, 0.55);
        emit('telegraph', { x: b.x, y: b.y, z: b.z, name: b.name });
      }
      if (b.cool > 0) b.cool -= dt;
      let vx = 0, vz = 0;
      if (b.dash > 0) { vx = (b.dvx || 1) * b.sp * 4.4; vz = (b.dvz || 1) * b.sp * 4.4; }
      else if (near && d > 2.2) { vx = (p.x - b.x) / d * b.sp * (d < 12 ? 1.7 : 1.15); vz = (p.z - b.z) / d * b.sp * (d < 12 ? 1.7 : 1.15); }
      b.x += vx * dt; b.z += vz * dt;
      const gy = gY(b.x, b.z);
      b.y = gy;
      b.g.position.set(b.x, gy + Math.abs(Math.sin(b.ph * 6)) * 0.08, b.z);
      b.g.rotation.y = Math.atan2(p.x - b.x, p.z - b.z);
      if (b.ring) {
        b.ring.visible = true;
        b.ring.position.set(b.x, gy + 0.035, b.z);
        const rs = (b.boss ? 2.3 : 1.15) * (b.size || 1) * (1 + Math.sin(b.ph * 3) * 0.05);
        b.ring.scale.set(rs, rs, 1);
        b.ringMat.opacity = b.boss ? 0.42 : 0.3;
      }
      if (b.model) {
        const moving = Math.abs(vx) + Math.abs(vz) > 0.2;
        const want = b.dash > 0 || (near && d < 12) ? 'run' : moving ? 'walk' : 'idle';
        beasts_models?.pose(b.model, b.x, gy, b.z, b.g.rotation.y, want);
      }
      if (b.mark) { b.mark.position.y = (1.5 + Math.sin(b.ph * 3) * 0.08) * b.size; }
      // 물리적 접촉 피해(가까울 때)
      b.atkT -= dt;
      if (d < 1.9 && b.atkT <= 0) {
        b.atkT = 2.4 + Math.random() * 1.4;
        if (!gs.dash && !gs.ward) hurtPlayer(b.dmg * 0.6);
        emit('bite', { x: b.x, y: gy + 1, z: b.z, dmg: b.dmg, blocked: gs.ward || gs.dash });
      }
    }
    return live;
  }

  function updateItems(dt, p) {
    state.nearItem = null;
    let best = 3.2;
    for (const it of items) {
      if (!it.on) continue;
      it.ph += dt;
      it.g.position.y = it.y + Math.sin(it.ph * 2) * 0.12;
      it.core.rotation.y += dt * 1.8;
      it.halo.rotation.z += dt * 0.9;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d < best) { best = d; state.nearItem = it; }
    }
  }

  /* ── 결투장 집중 모드: 필드 요괴·마을 배경을 잠시 감춰요 (v1.2.0) ── */
  function setArena(on) {
    state.arena = !!on;
    if (on) {
      for (const r of regions) { if (r.group.visible) { r.__av = true; r.group.visible = false; } }
      for (const b of beasts) if (b.on && !b.boss) { if (b.model) b.model.holder.visible = false; b.g.visible = false; if (b.ring) b.ring.visible = false; }
      for (const it of items) if (it.on) { it.__av = true; it.g.visible = false; }
      if (regions.signGroup) regions.signGroup.visible = false;
    } else {
      for (const r of regions) if (r.__av) { r.group.visible = true; r.__av = false; }
      for (const b of beasts) if (b.on) {
        if (b.model) b.model.holder.visible = true;
        if (b.ring) b.ring.visible = true;
      }
      for (const it of items) if (it.on && it.__av) { it.g.visible = true; it.__av = false; }
      if (regions.signGroup) regions.signGroup.visible = true;
    }
  }

  /** 광역 피해 — 블랙홀·폭발·합체기. 맞은 적마다 화면 숫자(-48)를 띄우게 사건을 내보내요 */
  function aoe(x, y, z, radius, dmg, opt = {}) {
    const hits = [];
    if (!Number.isFinite(x) || !Number.isFinite(z)) return hits;
    const pull = opt.pull || 0, dt = opt.dt || 0.016, guardBreak = !!opt.guardBreak, knock = opt.knock || 0;
    for (const b of beasts) {
      if (!b.on) continue;
      const dx = b.x - x, dz = b.z - z, dy = (b.y + 0.6) - y;
      const d = Math.hypot(dx, dz);
      if (d > radius + b.size * 0.8 || Math.abs(dy) > radius + 2.5) continue;
      if (pull && d > 0.6) { b.x += dx / d * pull * dt * 9; b.z += dz / d * pull * dt * 9; }
      if (knock && d > 0.3) { b.x += dx / d * knock; b.z += dz / d * knock; b.dash = 0.28; b.dvx = dx / Math.max(0.4, d); b.dvz = dz / Math.max(0.4, d); }
      if (guardBreak) b.guard = 0;
      const guarded = b.guard > 0 && !guardBreak;
      const real = Math.max(1, dmg * (guarded ? 0.15 : 1));
      b.hp -= real;
      b.rage = 1;
      const hx = b.x, hy = b.y + 1.1 * b.size, hz = b.z;
      emit(guarded ? 'guard' : 'hit', { x: hx, y: hy, z: hz, dmg: real, kind: 'beast', name: b.name, power: opt.power || 1, boss: !!b.boss });
      hits.push({ name: b.name, dmg: real, boss: !!b.boss });
      if (b.hp <= 0) killBeast(b);
    }
    const d2 = state.duel;
    if (d2) {
      const n = d2.npc;
      const dx = n.x - x, dz = n.z - z, d = Math.hypot(dx, dz);
      if (d < radius + 1.2) {
        if (pull && d > 0.6) { n.x += dx / d * pull * dt * 6; n.z += dz / d * pull * dt * 6; }
        const real = Math.max(1, dmg);
        hurtNpc(n, real, false);
        emit('hit', { x: n.x, y: n.y + 1.6, z: n.z, dmg: real, kind: 'npc', name: n.name, power: opt.power || 1, boss: true });
        hits.push({ name: n.name, dmg: real, boss: true });
      }
    }
    return hits;
  }

  /** 적을 중심으로 끌어당기기 — 블랙홀의 중력 */
  function pullEnemies(x, y, z, radius, power, dt = 0.016) {
    let n = 0;
    for (const b of beasts) {
      if (!b.on) continue;
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
      if (d > radius || d < 0.5) continue;
      const k = (1 - d / radius) * power * dt * 7;
      b.x += dx / d * k; b.z += dz / d * k;
      b.y += (y - b.y) * Math.min(0.5, dt * 1.4) * (b.boss ? 0.3 : 0.8);
      n++;
    }
    const d2 = state.duel;
    if (d2) {
      const nn = d2.npc, dx = x - nn.x, dz = z - nn.z, d = Math.hypot(dx, dz);
      if (d < radius && d > 0.5) { nn.x += dx / d * power * dt * 2.6; nn.z += dz / d * power * dt * 2.6; n++; }
    }
    return n;
  }

  /* ── 대결 진행 ── */
  /* ── 대결 AI: 예고(붉은 원) → 공격, 플레이어 탄이 가까우면 옆으로 회피/방어 ── */
  function updateDuel(dt, p) {
    const d = state.duel;
    if (!d) return;
    const n = d.npc;
    d.t += dt;
    n.g.rotation.y = Math.atan2(p.x - n.x, p.z - n.z);
    const dist = Math.hypot(p.x - n.x, p.z - n.z);
    // 위치 유지(4~9m)
    if (d.dodge > 0) {
      d.dodge -= dt;
      n.x += (d.dvx || 1) * 9 * dt; n.z += (d.dvz || 1) * 9 * dt;
    } else if (dist > 9) { n.x += (p.x - n.x) / dist * 1.6 * dt; n.z += (p.z - n.z) / dist * 1.6 * dt; }
    else if (dist < 4.2) { n.x -= (p.x - n.x) / dist * 1.4 * dt; n.z -= (p.z - n.z) / dist * 1.4 * dt; }
    n.y = gY(n.x, n.z);
    n.g.position.set(n.x, n.y, n.z);
    // 방어 사이클
    d.guardT -= dt;
    if (d.guardT <= 0) {
      d.guard = !d.guard;
      d.guardT = d.guard ? rnd(0.9, 1.5) : rnd(4.0, 7.0);
      n.guard.visible = d.guard;
    }
    // 공격 예고 → 발사
    if (d.tele > 0) {
      d.tele -= dt;
      if (d.tele <= 0) {
        const ox = n.x, oy = n.y + 1.6, oz = n.z;
        const dx = p.x - ox, dy = (p.y + 1.0) - oy, dz = p.z - oz;
        const sh = shots.find((q) => !q.on);
        if (sh) {
          const len = Math.hypot(dx, dy, dz) || 1;
          sh.on = true; sh.own = 'n'; sh.life = 0; sh.dmg = n.dmg; sh.power = 1; sh.skill = 'npc';
          sh.x = ox; sh.y = oy; sh.z = oz;
          const sp = 17;
          sh.vx = dx / len * sp; sh.vy = dy / len * sp; sh.vz = dz / len * sp;
          sh.target = null; sh.lock = null; sh.hitR = 0.9; sh.seen = performance.now();
          sh.core.material.color.setHex(0xff8a9a); sh.trail.material.color.setHex(0xff8a9a);
          sh.g.position.set(ox, oy, oz); sh.g.visible = true;
        }
        emit('npcCast', { x: ox, y: oy, z: oz, name: n.atk });
        d.atkT = Math.max(1.5, 3.6 - d.t * 0.02);
      }
    } else if (dist < 26) {
      d.atkT -= dt;
      if (d.atkT <= 0) { d.tele = 0.6; n.anim = 0.6; telegraph(n.x, n.y, n.z, 1.9, 0.6); emit('telegraph', { x: n.x, y: n.y, z: n.z, name: n.name, npc: true }); }
    }
    if (dist > 42) endDuel(false);
  }

  /* ── 매 프레임 ── */  /* ── 매 프레임 ── */
  let T = 0;
  function update(dt) {
    try { updatePortals(dt); } catch (e) { }
    T += dt;
    const p = playerAt();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const reg = regionAt(p.x, p.z);
    state.active = reg ? reg.id : state.active;
    if (reg && state.lastRegion !== reg.id) {
      state.lastRegion = reg.id;
      stats.region = reg.id;
      emit('region', { id: reg.id, name: reg.name, em: reg.em, desc: reg.desc, tier: reg.tier, rec: reg.rec });
      markDirty();
      // 지역에 들어서면 그 지역 동물을 조용히 채워요
      state.spawnT = 0;
    }
    // 🚀 지역 컬링(v1.1.1): 가장 가까운 **한 곳만** 그리고, 나머지 네 곳은 메시·갱신을 모두 꺼요.
    //    (예전엔 135m 안의 3~4개 마을을 동시에 그려 드로우콜·삼각형이 3배였어요.)
    let nearest = null, nd = Infinity;
    for (const r of regions) {
      const d = Math.hypot(p.x - r.x, p.z - r.z);
      if (d < nd) { nd = d; nearest = r; }
    }
    state.nearest = nearest;
    const showR = state.viewR;
    if (!state.arena) {
      for (const r of regions) {
        const on = (r === nearest) && nd < showR;
        if (r.group.visible !== on) r.group.visible = on;
      }
      if (regions.signGroup) regions.signGroup.visible = Math.hypot(p.x - home.x, p.z - home.z) < 70;
    }
    const here = nearest ? nearest.id : state.active;
    // v1.4.0 — 🥊 결투장 모드: 바깥 세상(요괴·아이템 스폰·마을 NPC)은 쉬고, 결투 상대·탄·대결 판정만 돌려요.
    if (state.arena) {
      updateNpcs(dt, p, here);
      updateDuel(dt, p);
      updateShots(dt);
      updateTele(dt);
      state.nearNpc = null;
      state.spawnT = rnd(4, 7);
      return;
    }
    updateNpcs(dt, p, here);
    const live = updateBeasts(dt, p, here);
    updateItems(dt, p);
    updateDuel(dt, p);
    updateShots(dt);
    updateTele(dt);

    // 가까운 NPC 안내
    state.nearNpc = null;
    let bd = 5.2;
    for (const n of npcs) {
      if (n.inDuel) continue;
      const d = Math.hypot(p.x - n.x, p.z - n.z);
      if (d < bd) { bd = d; state.nearNpc = n; }
    }

    // 동시 활성 3마리(초경량)~4마리 유지
    state.spawnT -= dt;
    const wantLive = state.ultra ? 3 : 4;
    if (live < wantLive && state.spawnT <= 0) {
      state.spawnT = rnd(4, 7);
      spawnBeast();
    }
    // 가끔 풀숲에 아이템이 보여요
    state.itemT -= dt;
    if (state.itemT <= 0) {
      state.itemT = rnd(14, 26);
      if (reg && items.filter((i) => i.on).length < 3) {
        const a = rnd(0, TAU), d = rnd(6, 22);
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (gY(x, z) > water + 0.4) spawnItem(Math.random() < 0.6 ? 'herb' : Math.random() < 0.7 ? 'apple' : 'potion', x, z);
      }
    }
    // HP 자연 회복(전투 후 2.5초 뒤부터)
    if (T * 1000 - state.hurtAt > 2500 && stats.hp < stats.maxHp) {
      stats.hp = Math.min(stats.maxHp, stats.hp + dt * 2.2);
    }
    // 자동 저장(4초마다, 바뀐 게 있으면)
    state.saveT -= dt;
    if (state.saveT <= 0) {
      state.saveT = 4;
      if (dirty) {
        stats.x = p.x; stats.z = p.z; stats.region = state.active;
        save();
      }
    }
    // 오브젝트 회전 같은 아주 작은 연출
    for (const r of regions) {
      if (r._fire) r._fire.scale.y = 0.9 + Math.sin(T * 7) * 0.12;
    }
  }

  /* ── 공개 API ── */
  function resetAll() {
    stats.lv = 1; stats.exp = 0; stats.atkMul = 1; stats.maxHp = 100; stats.hp = 100; stats.maxMp = 30; stats.mp = 30;
    stats.gold = 0; stats.kills = 0; stats.totalKills = 0; stats.atkBoost = 0; stats.boostAt = 0;
    stats.quest = 0; stats.questKills = 0;
    stats.skills = ['fire', 'frost', 'wind', 'growth', 'explosion'];
    stats.slots = [0, 1, 2, 3, 5, 4, 6, 7]; stats.bag = []; stats.region = 'plains'; stats.x = null; stats.z = null;
    state.duel = null; state.active = 'plains';
    save();
  }

  load();

  return {
    update, regions, npcs, beasts, items, shots,
    get state() { return state; },
    get stats() { return stats; },
    get expNeed() { return expNeed(stats.lv); },
    get atkMul() { return atkMulNow(); },
    get atkPct() { return atkPct(); },
    regionAt, applySavedPosition, save, load, resetAll,
    quest: questNow, questTarget, STORY, upgradeNpcVrm,
    spawnBeast, spawnItem, pickupItem, addItem, useItem, dropItem, ITEMS,
    addExp, heal, hurtPlayer, addGold,
    challenge, endDuel, hurtNpc, hasSkill, grantSkill,
    foes, lockTarget, cast, setArena, aoe, pullEnemies,
    spawnBoss() { return spawnBeast(true, true); },
    setUltra(on) {
      state.ultra = !!on;
      state.viewR = on ? 90 : 120;
      const p = playerAt();
      let nearest = null, nd = Infinity;
      for (const r of regions) { const d = Math.hypot(p.x - r.x, p.z - r.z); if (d < nd) { nd = d; nearest = r; } }
      for (const r of regions) r.group.visible = (r === nearest) && nd < state.viewR;
    },
    teleportTo(id) {
      const r = regions.find((x) => x.id === id);
      if (!r) return null;
      const x = r.x + Math.sin(0.5) * 4, z = r.z + Math.cos(0.5) * 8;
      const g = gY(x, z);
      try { window.lab?.teleport?.(x, z, x + Math.sin(0.5), z + Math.cos(0.5)); } catch (e) { }
      state.active = id;
      state.nearest = r;
      // 옮긴 즉시 그 마을만 남기고 나머지는 감춰요 (다음 프레임을 기다리지 않게)
      for (const q of regions) q.group.visible = (q === r);
      return { x, z, y: g };
    },
    /** 디버그·검사용 */
    debug: {
      spawn(n = 3) { let k = 0; for (let i = 0; i < n; i++) if (spawnBeast(true)) k++; return k; },
      killAll() { for (const b of beasts) if (b.on) { b.hp = 1; killBeast(b); } },
      winDuel() { if (state.duel) { hurtNpc(state.duel.npc, 9999, false); } return !!state.duel; },
      spawnBoss() { return !!spawnBeast(true, true); },
      aoe(x, z, r = 6, d = 30) { return aoe(x, gY(x, z) + 1, z, r, d).length; },
      arena(on) { setArena(!!on); return state.arena; },
      setLevel(lv) { stats.lv = clamp(lv | 0, 1, 99); stats.atkMul = +(Math.pow(1.12, stats.lv - 1)).toFixed(3); stats.maxHp = 100 + (stats.lv - 1) * 8; stats.hp = stats.maxHp; markDirty(); save(); },
      grantAll() { for (const s of ['singularity', 'cometfall', 'axeStorm', 'iceWall', 'wolfPack', 'thunder', 'firefly', 'seasonEcho', 'zenith', 'airship', 'starChart', 'cleave', 'redTemple', 'timeStop']) grantSkill(s); },
      dump() {
        return {
          lv: stats.lv, exp: Math.round(stats.exp), need: expNeed(stats.lv), atkPct: atkPct(), hp: Math.round(stats.hp), maxHp: stats.maxHp,
          kills: stats.kills, gold: stats.gold, skills: stats.skills.slice(), bag: stats.bag.map((b) => ({ ...b })),
          region: state.active, duel: state.duel ? { id: state.duel.npc.id, hp: Math.round(state.duel.hp), max: state.duel.max, guard: state.duel.guard } : null,
          beasts: beasts.filter((b) => b.on).map((b) => ({ name: b.name, hp: Math.round(b.hp), x: +b.x.toFixed(1), z: +b.z.toFixed(1), guard: b.guard > 0 })),
          items: items.filter((i) => i.on).map((i) => ({ type: i.type, x: +i.x.toFixed(1), z: +i.z.toFixed(1) })),
          npcs: npcs.map((n) => ({ id: n.id, x: +n.x.toFixed(1), z: +n.z.toFixed(1), duel: n.inDuel, weapon: !!n.weapon, vrm: !!champ, vis: n.g.visible })), weaponErr,
          visible: regions.filter((r) => r.group.visible).map((r) => r.id),
        };
      },
    },
    dispose() {
      for (const m of meshes) { try { m.geometry?.dispose?.(); } catch (e) { } }
      for (const k in MAT) { try { MAT[k].dispose?.(); } catch (e) { } }
      for (const r of regions) scene.remove(r.group);
      for (const n of npcs) scene.remove(n.g);
      for (const b of beasts) scene.remove(b.g);
      for (const i of items) scene.remove(i.g);
      for (const s of shots) scene.remove(s.g);
      if (regions.signGroup) scene.remove(regions.signGroup);
    },
  };
}
