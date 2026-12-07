# 빌려 온 3D 에셋 크레딧 (Patch 리믹스 · v1.2.0)

이 저장소는 [`patch_refs`]의 네 게임(**small-magic · solar · terrarium · wyrdholm**)에서
**실제 리깅·애니메이션 GLB 모델**을 가져와 몬스터·보스·주민으로 씁니다.
가져온 파일은 모두 경량(5~15k 삼각형)이며, 재질은 이 게임의 three 판에서 **Lambert(그림 유지)** 로 바꿔 그려요.

## 몬스터 · 주민 (`models/fauna/`)

| 파일 | 쓰는 곳 | 원제·작가 | 라이선스 | 원본 |
|---|---|---|---|---|
| fox.glb | 초원 여우 | Terrarium(Patch 제작·생성) | CC0 1.0 | `blendi/terrarium/src/assets/fauna/fox.glb` |
| rabbit.glb | 이끼 토끼 | 〃 | CC0 1.0 | 〃 |
| frog.glb | 수정 개구리 | 〃 | CC0 1.0 | 〃 |
| deer.glb | 눈발 사슴 | 〃 | CC0 1.0 | 〃 |
| owl.glb | 그림자 부엉이 · 유리 온실 부엉이 왕 | 〃 | CC0 1.0 | 〃 |
| heron.glb | 황혼 왜가리 · 태양 항해자 | 〃 | CC0 1.0 | 〃 |
| boar.glb | 들멧돼지 | "Animated Realistic Boar – 3D Animal Model" by **AnimalMesh 3D** | **CC BY 4.0** | https://sketchfab.com/3d-models/f672a7fd93e84997b80a54ba30956111 |
| elk.glb | 서리 엘크 · 심연 엘크 | "Realistic Animated Elk 3D Model" by **WildMesh 3D** | **CC BY 4.0** | https://sketchfab.com/3d-models/787834f9caa2474d9f1814b807c072d7 |
| troll.glb | 이끼 트롤 · 결투의 대마법사 · 심연의 왕 | "Troll" by **SJunior3d** | **CC BY 4.0** | https://sketchfab.com/3d-models/bceb1cb47186457c8571a23e6aff1b8e |
| wanderer.glb | 내 마을 주민 | Wyrdholm가 생성·리깅한 정착민 몸 | CC0 1.0 | `blendi/wyrdholm/assets-src/wanderer/wanderer.glb` |


## 압축 해제기 (v1.2.1)

`vendor/three/addons/libs/meshopt_decoder.module.js` — **meshoptimizer** by Arseny Kapoulkine,
three.js 예제 배포본(0.187.0) 그대로. **MIT License**.
이유: Wyrdholm 모델(`boar`·`elk`·`troll`)과 소품(`rock_a`·`stump`)은 `EXT_meshopt_compression` 으로 압축돼 있어
디코더 없이는 GLB 파싱이 실패합니다. v1.2.0 에서 이 모델들이 **화면에 안 보이고 피격만 되던** 원인입니다.

**바꾼 것(CC BY 표시):** 스케일을 이 게임 크기에 맞춰 조정, 애니메이션 클립 이름 유지, 재질을 Lambert로 교체,
그림자 끔, 일부는 어두운 그림자 색으로 틴트(보스/침입자). 원본 저작자와 무관·비후원.

## 소품 (`models/`)

| 파일 | 원제·작가 | 라이선스 | 원본 |
|---|---|---|---|
| axe.glb | "Axe - Low Poly Medieval, CC0" by Avramania | CC0 1.0 | https://sketchfab.com/3d-models/b8142e327147499a83add0dfcb1a32d9 |
| spear.glb | "Spear - Low Poly Medieval, CC0" by Avramania | CC0 1.0 | https://sketchfab.com/3d-models/bcf1b1abb4474731bd950c1ddd328912 |
| hammer.glb | "Hammer - Low Poly Medieval, CC0" by Avramania | CC0 1.0 | https://sketchfab.com/3d-models/34e64ec1bab74f3b921d3078cecd06dc |
| rock_a.glb · stump.glb | Wyrdholm(Patch 제작) | CC0 1.0 | `blendi/wyrdholm/src/assets/models/props/` |

## 참고만 한 것 (파일을 가져오지 않음)

- `blendi/wyrdholm`: 눈안개·선돌·모닥불·**이끼 트롤**·뤼드 분위기 → 설원과 보스의 콘셉트
- `blendi/terrarium`: 유리 온실·계절·부엉이/왜가리/토끼/개구리 → 유리 계곡 정원
- `blendi/solar`: 황혼 하늘·행성 조각·비행선·태양 → 황혼 천공 유적
- `bruno-de-padua/small-magic`: 초원 마을·마법탑·풍차·블랙홀/클리브 (이 저장소의 원본)

세 파일(tools)은 원래 하나로 합쳐져 있던 소품을 나눠 받은 것이고, NPC 손에만 붙여요.
