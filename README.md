# ⚔️ 소드 월드 · Sword World

손 제스처로 마법을 쓰고, 초원·마을을 여행하며 마을을 지키는 3D 자유월드입니다.
구름(`aa7230-max/clover`) 앱 안에 들어 있던 판을 **따로 떼어 내** 이 저장소가 스스로 배포합니다.

- **열어 보기**: https://aa7230-max.github.io/Sward_world/
- **폰에 앱처럼 설치**: 위 주소를 크롬으로 열고 → 오른쪽 위 `⋮` → **홈 화면에 추가**(또는 주소창의 설치 아이콘)
  - 게임 안 `⚔️ 설정 → 📲 홈 화면에 추가`를 눌러도 같은 안내가 떠요.
- **구름 앱에서 열기**: 구름 앱 → 앱 칸 `⚔️ 소드 월드`. 앱은 이 주소를 그대로 띄우고, 펫 목소리·나가기 신호만 `postMessage`로 주고받습니다.

## 어떻게 배포되나

**main 브랜치 → GitHub Pages (Deploy from a branch: `main` / `/ (root)`)** 로 배포합니다.
`main`에 푸시하면 1~2분 안에 https://aa7230-max.github.io/Sward_world/ 가 새로 만들어져요.

```bash
git add -A && git commit -m "..." && git push origin main
```

- 저장소 `Settings → Pages` 에서 **Source: Deploy from a branch / Branch: main / (root)** 로 한 번만 켜 두면 됩니다.
- 고칠 때 `version.json`의 `version`(예: `1.0.8`)과 `builtAt`도 같이 올려 주세요. 게임 안 `⚔️ 설정` 아래 판 번호로 보입니다.
- `index.html` 인라인 스크립트의 `CLIENT_VERSION`도 **같은 값**으로 올려 주세요. 게임 안 `⚔️ 설정 → 버전 · 업데이트 → 🔄 업데이트 확인`이 이 값과 `version.json`을 비교해, 다르면 \"🆕 새 버전이 있어요 → 지금 업데이트 적용\"을 띄웁니다(캐시를 비우고 다시 엽니다).
- (선택) 나중에 빌드 단계나 판 번호 자동 스탬프가 필요하면 GitHub 앱에 `workflows` 권한을 주고 `.github/workflows/pages.yml`(Actions 배포)로 바꾸면 됩니다.

서비스 워커(`sw.js`)는 **코드는 네트워크 우선**(배포하면 다음에 열 때 새 판), **그림·소리는 캐시 우선**입니다.
VRM 모델(약 21MB)은 일부러 캐시하지 않아 폰 저장 공간을 조용히 먹지 않습니다.

## 🌍 v1.1.0 — 다섯 마을 여행 · NPC 대결 · 키우기 (2026-12-07)

- **초경량**: 렌더 장축을 1100px(⚡초경량)/1280px(✨일반)로 캡, DPR 상한 1.0, 동적 해상도(0.62~1.0), 40fps 미만 1초면 자동 하향. 그림자 기본 끔, 손 추론 15~17fps, 얼굴 추적 기본 끔, 카메라를 끄면 MediaPipe 워커 종료.
- **넓은 월드**: 고향 반경 84m 제한을 300m로 넓히고 다섯 지역을 이었어요 — 🌿 바람의 초원 · ❄️ 비르드홀름 설원 · 💧 유리 계곡 정원 · 🌅 황혼의 천공 유적 · 🏰 심연의 결투 성채. 50m 밖 지역·NPC는 `visible=false`.
- **스토리 5장**: 화면 왼쪽 위 `📜 [n장] 목표` + `➤ 방향·거리` 나침반. 진행은 `localStorage`에 자동 저장.
- **NPC 대결 · 스킬 뺏기**: 마을마다 고유 NPC 6명. 다가가 `⚔️ 대결 신청` → 이기면 그 NPC의 스킬을 영구 획득. NPC도 예고(붉은 원) 후 공격하고, 플레이어 탄이 오면 옆으로 회피해요.
- **📖 마법 스킬 도서**: 19종(기본 5 + 뺏는 14). 1~9번 칸 자유 배치, 미획득은 힌트 표시. `localStorage`.
- **키우기 RPG**: 요괴 사냥 EXP·골드, 레벨업마다 공격력 +12%·최대 HP/마력 증가, Lv·EXP·ATK 미니 HUD. 🎒 가방(줍기/사용/버리기)로 HP 회복. 모두 자동 저장.
- **전투감**: 즉발 데미지 대신 **날아가는 탄** — 도착 순간 히트박스로 `HIT / GUARD / MISS` 판정 + 진동. 주먹을 쥐면 시야 안 가장 가까운 적에게 자동 초점.
- **조작**: 오른쪽에 `⚡ 대시` 버튼 추가, 설정에 `⚡ 초경량 / ✨ 일반` 품질과 `🖐️ 손 좌우 반전` 토글.
- **CC0 소품**: Wyrdholm의 axe/spear/hammer(각 20~44KB)만 NPC 손에 붙였어요 — `CREDITS-patch-refs.md`.

## ⚔️ 1:1 링크 대전 (무료 · 서버비 0원)

설정(`⚔️`) → 맨 위 **⚔️ 1:1 대전 (링크로 초대)**.

1. **방 만들기** → 4자리 방 코드와 초대 링크가 만들어져요(자동 복사·공유 버튼).
2. 그 링크(`.../?room=CODE`)를 친구에게 보내면, 링크를 연 사람은 **자동으로 접속**해요(코드로 직접 참가도 가능).
3. 붙으면 화면 위에 양쪽 체력이 뜨고, 상대 아바타가 내 월드에 나타나요. 서로 스킬을 맞혀 체력을 0으로 만들면 승/패 → **다시 대전** / **방 나가기**.

**어떻게 공짜로 붙나** — 실제 대전 데이터(위치·방향·스킬·체력)는 두 폰이 **WebRTC DataChannel(P2P)로 직접** 주고받아요(20Hz, 50ms). 서버는 두 사람이 서로를 찾는 동안 **offer/answer 한 쌍만 30분간** 맡아 두는 쪽지함이고, 구름 Worker(`si-character-server`)의 `/v1/pvp/*` 가 이미 쓰고 있는 D1 표만 사용해요 — 유료 기능·Durable Object·KV 추가 없음.

| 경로 | 무엇 |
|---|---|
| `pvp.js` | 시그널링 클라이언트 · WebRTC · 20Hz 상태 동기화 · 경량 상대 아바타 · 전투 판정 · 승패 UI |
| Worker `/v1/pvp/room` | 방 만들기(4자리 코드, 30분 TTL) |
| Worker `/v1/pvp/room/:code` | 방 상태(offer/answer) 읽기 |
| Worker `/v1/pvp/room/:code/join` | 손님이 answer 를 붙여 참가 |
| Worker `/v1/pvp/room/:code/leave` | 방 닫기 |

## 구성

| 경로 | 무엇 |
|---|---|
| `index.html` | 화면·HUD·설정. three/three-vrm은 `vendor/`에서 상대 경로로 찾아요(importmap) |
| `hands.js` | 손·얼굴 추적(MediaPipe, CDN), 스킬·결계·기도·합체기·펫·HUD |
| `characters.js` | VRM 캐릭터(구름·워터) — `models/`에서 읽고, 앱 쪽 three와 같은 판을 씀 |
| `petcloud.js` | 따라다니는 구름펫 — 앱 상단의 파란 큰머리 아바타를 3D로 옮긴 손 크기(0.26m) 모델 |
| `village.js` | 마을·마물·스토리·보스 |
| `handworker.js` | 손·얼굴 추론 일꾼(Worker) |
| `assets/main.js` | 원본 Small Magic v2.2.1(esbuild 묶음) — 손대지 않음 |
| `models/` | `grum.vrm`(구름) · `water.vrm`(워터) |
| `vendor/` | three r16x · three-vrm (앱과 같은 파일) |
| `ui/`, `sfx/`, `audio/` | 그림·효과음 |
| `manifest.webmanifest`, `sw.js`, `icons/` | 홈 화면에 추가(PWA) |

## 라이선스

원본은 MIT `blendi/small-magic` **tag `v2.2.1`**(MIT인 마지막 판)이고, `assets/main.js`는 그대로 담았습니다.
자세한 출처·라이선스는 `SOURCE.md`·`LICENSES/`·`THIRD_PARTY_NOTICES-three-avbd.md`에 있습니다.
이 저장소는 개인용이며 판매하지 않습니다.
