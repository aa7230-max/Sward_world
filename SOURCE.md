# 🪄 손 마법 월드 — 이 폴더가 무엇으로 만들어졌는지

구름 앱의 월드/게임 칸에서 여는 3D 마법 놀이예요. 초원·마을·여덟 마법·부서지는 건물은
**blendi의 『Small Magic』**(MIT 라이선스, tag `v2.2.1`)을 **그대로 가져와** 쓰고,
구름 쪽에서 **손 제스처·터치 조작**과 **WebGPU 없는 기기용 가벼운 마을**만 덧붙였어요.

## 원본

| | |
| --- | --- |
| 원본 | Small Magic — https://git.patch.gg/blendi/small-magic (Patch) |
| 가져온 판 | tag **`v2.2.1`** — 이 태그의 `LICENSE`가 **MIT** (2026-12-06 확인) |
| 라이선스 | MIT — `LICENSE-small-magic.txt` (원문 그대로) |
| 저작자 표시 | `LICENCE-NOTES-small-magic.md`, `CREDITS-small-magic.md`, 게임 안 `Credits` 화면 |
| 왜 v2.2.1인가 | 그 뒤 판(`v2.3.0`부터)은 `LICENSE`가 **Patch 라이선스**라서 저장소 밖으로 코드를 가져올 수 없어요. v2.2.1이 마지막 MIT 판이에요. |

원본에서 **손대지 않고** 그대로 담은 것:

- `assets/main.js` — 원본 `src/` 전체를 esbuild로 묶은 것 (아래 "빌드" 참고)
- `ui/` — 마법 메달리온·표지 그림 (원본이 이미지 모델로 그린 것, MIT)
- `sfx/` — 풀밭 발소리 5개 (Kenney, CC0)
- `LICENSES/`, `LICENSE-three-avbd.txt`, `THIRD_PARTY_NOTICES-three-avbd.md`

그림 파일은 폰 화면 묶음(25MiB) 한도를 지키려고 **줄여서 다시 저장**했어요(표지 1100px·메달리온 144px, 투명도 유지).
그림 자체는 원본이 그린 것이고, 결투용 생명줄 그림 두 장(`life-*.webp`)은 이 사본에 결투가 없어 뺐어요.

원본에서 **덜어낸** 것: 마법사 모델(`public/people/wizard.glb`, Mixamo)과 68개 녹음(`public/audio`)은
원본 저장소에도 저작권 때문에 들어 있지 않아요(`MISSING_ASSETS.md`). 그래서 결투 없이 **모래놀이(?sandbox)**
로만 열려요. 제목 음악(`public/music`, CC BY 4.0)은 **폰 화면 묶음(25MiB)을 아끼려고 넣지 않았어요** —
대신 `?nomusic`으로 열어 404 없이 조용히 시작하고, 바람·발소리·마법 소리는 원본 코드가 그 자리에서 만들어요.

## 구름이 덧붙인 것 (우리 코드, MIT)

| 파일 | 하는 일 |
| --- | --- |
| `index.html` | 원본 화면에 한국어 표지·조작 판을 얹은 페이지 (원본 CSS/구조 유지) |
| `hands.js` | 전면 카메라 손 추적(MediaPipe Hand Landmarker)·손가락 모양/콤보 판정·조준·시전·방어막·검기·터치 조이스틱·마법 단추·날씨·얼굴 시선·스토리 HUD·정리(dispose) |
| `village.js` | WebGPU가 없어 원본 파괴 물리가 안 도는 기기에서 오두막·헛간·풍차·돌탑을 상자 블록으로 세우고, 마법에 맞으면 블록이 튕겨 날아가게 하는 가벼운 마을. 여기에 **다리 너머 변두리 초소·숲길·유적 제단**, **결계석 세 돌**, **이름 있는 NPC**, **결계 여행 스토리(장)**와 **그림자 웨이브·거인 보스**를 더했어요 |
| `characters.js` | 보유 VRM(구름·워터)을 게임 쪽 three로 가볍게 그려요. 달리기 기울임·착지 눌림·하늘 날기 자세를 뼈로 만들어요 |

### 세계는 코드로만 그려요

원본의 강점 그대로, 새 3D 모델·텍스처 파일을 하나도 더하지 않았어요. 다리 너머 구역(초소·숲길·유적),
결계석, NPC, 날씨(맑음·노을·비·안개·밤)는 모두 **절차적 지오메트리·인스턴스·셰이더 유니폼 색**으로만 만들어
폰 화면 묶음(25MiB)을 거의 늘리지 않아요(코드 몇십 KB). 날씨는 원본 하늘 셰이더의 색 유니폼과 우리 조명만 바꿔요.

> ⚠️ Patch의 최신판(`oddava/small-magic`)은 비MIT라 가져오지 않았어요. 이 폴더의 코드는 **MIT v2.2.1**과 우리가 쓴 것뿐이에요.

게임 쪽 코드는 **고치지 않았어요**. `window.lab`(게임이 스스로 내놓는 손잡이)의 입력만 한 겹 감싸서
시점·이동·시전을 손동작으로 채워요. 그래서 원본의 새 판이 나오면 `src/`만 다시 묶으면 돼요.

## 빌드 (다시 묶을 때)

원본 저장소에서 v2.2.1을 꺼내 `three`만 있으면 됩니다. 이 저장소의 `app/node_modules/three`(r187)를 썼어요.

```sh
git clone https://git.patch.gg/blendi/small-magic.git && cd small-magic
git checkout v2.2.1
mkdir -p node_modules && cp -r <clover>/app/node_modules/three node_modules/three
<clover>/app/node_modules/.bin/esbuild src/main.js --bundle --format=esm --target=es2022 \
  --outfile=dist/assets/main.js \
  --alias:three-avbd=./vendor/three-avbd/src/lib/world.ts \
  --alias:three-avbd/advanced=./vendor/three-avbd/src/lib/advanced.ts \
  --alias:three/webgpu=./src/physics/three-webgpu-shim.js \
  --loader:.ts=ts --minify
```

그 다음 `public/ui`, `public/sfx`, 라이선스 파일을 이 폴더로 복사하고, `index.html`은 원본 `index.html`에서
`/src/main.js` → `assets/main.js`만 바꾼 뒤 `HANDOFF`에 적힌 구름 덧붙임(표지·조작 판)을 다시 얹으면 됩니다.
(우리 덧붙임은 `index.html`의 `hm-` CSS/마크업과 `hands.js`·`village.js` 두 파일이에요.)
