# 검사 스크립트 (v1.4.1)

로컬 정적 서버(`serve.mjs`, 8188)를 띄우고, headless Chromium(모바일 412×892)으로 실제 화면을 열어 확인합니다.
이 환경은 GPU가 없어 **소프트웨어 렌더러(SwiftShader)** 로 돌기 때문에, 게임 엔진은 `?slow` 로 그 보호막을 통과시켜 열고,
실제 FPS 대신 **씬 메쉬·셰이더 프로그램·지오메트리 수, 입력 전달, 화면 좌표**로 검증합니다.

```bash
node test/serve.mjs &               # 또는 각 스크립트가 스스로 띄웁니다
node test/verify.mjs                # 버전 · 위/아래 절반 터치 · 적 톡 조준 · 이펙트 풀링 (13항목)
node test/verify-arena.mjs          # 모드 허브 + 🥊 결투장 모드 (13항목)
node test/verify-arcade.mjs         # 리믹스 3종 로드 (라이선스상 없는 파일은 예상된 404로 처리)
node test/verify-iframe.mjs         # 앱 안에서 아케이드 열기 · 뒤로 가기 · 게임 루프 정지 (6항목)
node test/verify-arcade-hands.mjs   # 🖐 아케이드 손·터치 조작 (모드 허브 · Small Magic · Solar · 데스크톱)
```

`verify-arcade-hands.mjs` 는 Solar 시작 뒤 SwiftShader가 버티지 못하는 환경이라 구간을 나눠 돌릴 수 있어요.

```bash
SW_ONLY=hub   node test/verify-arcade-hands.mjs   # 모드 허브 3종 · Terrarium 404 · iframe camera 권한
SW_ONLY=sm    node test/verify-arcade-hands.mjs   # Small Magic: 시작·발사·이동·시점·손동작 매핑 (15항목)
SW_ONLY=solar node test/verify-arcade-hands.mjs   # Solar: 층·버튼·입력 전달·시작·손 버튼 (12항목)
SW_ONLY=desk  node test/verify-arcade-hands.mjs   # 데스크톱 1280×800
```

보고용 그림은 `node test/shot-arcade-v141.mjs` · `node test/shot-hub-v141.mjs` 로 `downloads/` 에 남겨요.

`?slow` 는 원본 엔진이 "소프트웨어 렌더러"를 감지해 멈추는 것을 피하려고 쓰는 검사용 플래그예요(실기기에서는 필요 없음).
