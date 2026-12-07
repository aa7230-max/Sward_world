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
- 고칠 때 `version.json`의 `version`(예: `1.0.3`)과 `builtAt`도 같이 올려 주세요. 게임 안 `⚔️ 설정` 아래 판 번호로 보입니다.
- (선택) 나중에 빌드 단계나 판 번호 자동 스탬프가 필요하면 GitHub 앱에 `workflows` 권한을 주고 `.github/workflows/pages.yml`(Actions 배포)로 바꾸면 됩니다.

서비스 워커(`sw.js`)는 **코드는 네트워크 우선**(배포하면 다음에 열 때 새 판), **그림·소리는 캐시 우선**입니다.
VRM 모델(약 21MB)은 일부러 캐시하지 않아 폰 저장 공간을 조용히 먹지 않습니다.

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
