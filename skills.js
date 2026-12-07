/* ⚔️ 소드 월드 — 📖 마법 스킬 도서의 스킬 목록 (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   이 파일은 '무엇을 쓸 수 있는가'만 담아요. 그리는 일은 게임 원본의 9가지 마법 효과를
   그대로 빌려 쓰고(base), 위력·사거리·색만 스킬마다 다르게 얹어요. 새 3D 모델·텍스처·소리는 0개예요.
   - unlock: 'start' = 처음부터, 'npc:<id>' = 그 마을 NPC를 이기면 뺏어요.
   - base: 원본 마법 효과 키(fire/frost/wind/growth/explosion/singularity/tornado/time/cleave)
   - dmg: 위력 배율, rng: 사거리 배율, cd: 쿨타임(초), col: 마법진·광선 색
   부피: 문자열 표 하나뿐이라 앱 무게는 사실상 늘지 않아요. */

export const SKILLS = [
  /* ── 처음부터 가진 기본 마법 (초원의 대마법사가 가르쳐 줘요) ── */
  { key: 'fire',   kr: '화염구',           em: '🔥', base: 'fire',        dmg: 1.0,  rng: 1.0,  cd: 0.15, col: 0xffcf8a, unlock: 'start', desc: '손끝에서 타오르는 불덩이' },
  { key: 'frost',  kr: '서리 화살',        em: '❄️', base: 'frost',       dmg: 0.95, rng: 1.05, cd: 0.15, col: 0xa8e8ff, unlock: 'start', desc: '얼어붙는 화살 한 발' },
  { key: 'wind',   kr: '돌풍',             em: '🌪️', base: 'wind',        dmg: 0.85, rng: 1.15, cd: 0.15, col: 0xd8fff0, unlock: 'start', desc: '밀어내는 바람칼' },
  { key: 'growth', kr: '성장',             em: '🌱', base: 'growth',      dmg: 0.7,  rng: 0.9,  cd: 0.15, col: 0xc8ff9a, unlock: 'start', desc: '풀뿌리가 적을 붙잡아요' },
  { key: 'explosion', kr: '폭발',          em: '💥', base: 'explosion',   dmg: 1.35, rng: 1.0,  cd: 2.8,  col: 0xffb070, unlock: 'start', desc: '발밑에서 터지는 충격' },

  /* ── 🌿 초원 · 대마법사 아르카 (블랙홀 계열) ── */
  { key: 'singularity', kr: '블랙홀 특이점', em: '🕳️', base: 'singularity', dmg: 1.7, rng: 1.05, cd: 3.0, col: 0xc9a2ff, unlock: 'npc:arcanus', desc: '모든 것을 빨아들이는 점' },
  { key: 'cometfall',  kr: '유성 중력탄',   em: '☄️', base: 'singularity', dmg: 1.45, rng: 1.2, cd: 2.4, col: 0xd6b0ff, unlock: 'npc:arcanus', desc: '떨어지는 별 한 조각' },

  /* ── ❄️ 비르드홀름 설원 · 서리 전사 스카디 ── */
  { key: 'axeStorm',   kr: '서리 도끼 폭풍', em: '🪓', base: 'tornado',     dmg: 1.55, rng: 0.95, cd: 2.6, col: 0xbfe8ff, unlock: 'npc:skadi', desc: '도는 얼음 도끼 두 자루' },
  { key: 'iceWall',    kr: '빙결 방벽',      em: '🧊', base: 'frost',       dmg: 0.9,  rng: 0.85, cd: 2.2, col: 0xa8e8ff, unlock: 'npc:skadi', desc: '앞을 막는 얼음 벽' },
  { key: 'wolfPack',   kr: '안개 늑대 소환', em: '🐺', base: 'wind',        dmg: 1.25, rng: 1.1, cd: 2.4, col: 0xd8e8ff, unlock: 'npc:skadi', desc: '안개 속에서 달려드는 무리' },

  /* ── 💧 유리 계곡 · 번개 정령사 라이덴 ── */
  { key: 'thunder',    kr: '천둥 번개 소환', em: '⚡', base: 'wind',        dmg: 1.6,  rng: 1.25, cd: 2.5, col: 0xe8f4ff, unlock: 'npc:raiden', desc: '하늘에서 내리꽂는 번개' },
  { key: 'firefly',    kr: '반딧불 치유',    em: '✨', base: 'growth',      dmg: 0.4,  rng: 0.8,  cd: 2.0, col: 0xfff0a0, unlock: 'npc:raiden', desc: '반딧불이 상처를 감싸요' },
  { key: 'seasonEcho', kr: '계절의 잔향',    em: '🍃', base: 'time',        dmg: 1.0,  rng: 1.0,  cd: 2.8, col: 0xd9c8ff, unlock: 'npc:raiden', desc: '봄·여름·가을을 한 번에' },

  /* ── 🌅 황혼의 천공 유적 · 별 항해사 베가 ── */
  { key: 'zenith',     kr: '태양 낙하',      em: '🌞', base: 'explosion',   dmg: 2.0,  rng: 1.15, cd: 3.2, col: 0xffd08a, unlock: 'npc:vega', desc: '정오의 태양을 끌어내려요' },
  { key: 'airship',    kr: '비행선 포격',    em: '🎈', base: 'explosion',   dmg: 1.5,  rng: 1.35, cd: 2.6, col: 0xffc0a0, unlock: 'npc:vega', desc: '하늘의 배가 일제히 쏘아요' },
  { key: 'starChart',  kr: '별자리 조준',    em: '🌌', base: 'singularity', dmg: 1.3,  rng: 1.3,  cd: 2.2, col: 0xcfe0ff, unlock: 'npc:vega', desc: '별이 길을 밝혀 정확히 꽂혀요' },

  /* ── 🏰 심연의 결투 성채 · 심연 기사 모르스 ── */
  { key: 'cleave',     kr: '시공간 베기',    em: '⚔️', base: 'cleave',      dmg: 1.8,  rng: 1.1,  cd: 2.4, col: 0xffe6a8, unlock: 'npc:mors', desc: '공간째로 가르는 참격' },
  { key: 'redTemple',  kr: '영역 전개 · 붉은 신전', em: '🩸', base: 'tornado', dmg: 1.9, rng: 1.0, cd: 3.4, col: 0xff9a9a, unlock: 'npc:mors', desc: '붉은 신전이 적을 가둬요' },
  { key: 'timeStop',   kr: '시간 정지',      em: '⏳', base: 'time',        dmg: 1.2,  rng: 1.0,  cd: 3.6, col: 0xe0d4ff, unlock: 'npc:mors', desc: '찰나 동안 세상이 멈춰요' },

  /* ── 🎮 Patch 리믹스 보스가 떨어뜨리는 마법 (v1.2.0) ── */
  { key: 'smallMagic', kr: '작은 마법 · 별의 화살', em: '✴️', base: 'fire', dmg: 1.25, rng: 1.1, cd: 1.6, col: 0xffe6a0, unlock: 'boss:plains', desc: '초원의 대마법사가 남긴 마지막 한 발' },
  { key: 'wyrdRune', kr: '뤼드 룬 · 서리 서약', em: 'ᚱ', base: 'frost', dmg: 1.35, rng: 1.0, cd: 2.0, col: 0xbfe8ff, unlock: 'boss:snow', desc: '눈 속에 묻힌 약속을 깨우는 룬' },
  { key: 'terrarium', kr: '유리 온실 · 계절', em: '🪴', base: 'growth', dmg: 1.15, rng: 1.15, cd: 2.4, col: 0xa8f0c0, unlock: 'boss:garden', desc: '온실의 사계를 한꺼번에 불러와요' },
  { key: 'solarFlare', kr: '태양 항해 · 플레어', em: '🌞', base: 'explosion', dmg: 1.85, rng: 1.2, cd: 3.0, col: 0xffd08a, unlock: 'boss:dusk', desc: '황혼의 배가 해를 끌어내려 쏘아요' },
];

export const SKILL_INDEX = Object.fromEntries(SKILLS.map((s, i) => [s.key, i]));
export const SKILL_BY_KEY = Object.fromEntries(SKILLS.map((s) => [s.key, s]));

/** 원본 게임의 9가지 마법 효과 순서 — lab.spells.select(i)에 쓰는 값 */
export const BASE_ORDER = ['fire', 'frost', 'wind', 'growth', 'explosion', 'singularity', 'tornado', 'time', 'cleave'];
export const baseIndex = (key) => Math.max(0, BASE_ORDER.indexOf(SKILL_BY_KEY[key]?.base || key));

/* 스킬 칸 8개: 0~3 = 오른손(1~4번), 4~7 = 왼손(6~9번). 5번(엄지)은 결계 자리예요. */
export const SLOT_NUM = [1, 2, 3, 4, 6, 7, 8, 9];
export const SLOT_HAND = ['R', 'R', 'R', 'R', 'L', 'L', 'L', 'L'];
export const DEFAULT_LOADOUT = [0, 1, 2, 3, 5, 4, 6, 7];   // 화염·서리·돌풍·성장 | 폭발·블랙홀·유성·서리폭풍(미해금이면 잠금 표시)

/** 처음부터 가진 스킬 키 목록 */
export const START_SKILLS = SKILLS.filter((s) => s.unlock === 'start').map((s) => s.key);

/** 어느 마을 누구를 이기면 얻는지 (도서의 힌트) */
export const UNLOCK_HINT = {
  arcanus: '🌿 바람의 초원 · 대마법사 아르카누스',
  skadi: '❄️ 비르드홀름 설원 · 서리 전사 스카디',
  raiden: '💧 유리 계곡 · 번개 정령사 라이덴',
  vega: '🌅 황혼의 천공 유적 · 별 항해사 베가',
  mors: '🏰 심연의 결투 성채 · 심연 기사 모르스',
  plains: '🌿 바람의 초원 보스 · 결투의 대마법사',
  snow: '❄️ 비르드홀름 보스 · 이끼 트롤',
  garden: '💧 유리 계곡 보스 · 부엉이 왕',
  dusk: '🌅 황혼 천공 보스 · 태양 항해자',
};
