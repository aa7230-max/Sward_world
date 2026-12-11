#!/usr/bin/env python3
"""⚔️ v1.4.2 — 캐릭터 VRM(11MB) 서비스 워커 캐시 검사
   실행: python3 test/verify_vrm_cache_v142.py
   확인: ① 첫 방문에 grum.vrm 이 'sword-world-vrm' 캐시에 담김 ② 새로 고침 때 서비스 워커가 그 캐시로 응답"""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = '/workspace/sword-world'
PORT = 8204
ARGS = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
ENV = dict(os.environ, LD_LIBRARY_PATH='/workspace/.tmp/pfx/usr/lib/x86_64-linux-gnu')
UA = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
fails = 0
def ok(n, c, d=''):
    global fails
    if not c: fails += 1
    print(('PASS ' if c else 'FAIL ') + n + ((' · ' + str(d)) if d else ''), flush=True)

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS, env=ENV)
        ctx = b.new_context(viewport={'width': 412, 'height': 892}, device_scale_factor=2.62,
                            is_mobile=True, has_touch=True, user_agent=UA)
        page = ctx.new_page(); page.set_default_timeout(200000)
        vrm = []
        page.on('response', lambda r: vrm.append((r.url, r.status, r.from_service_worker)) if r.url.endswith('.vrm') else None)

        page.goto(f'http://127.0.0.1:{PORT}/index.html?sandbox&nowizard&nomusic&slow', wait_until='load')
        page.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 3', timeout=200000)
        # 캐릭터는 첫 그림 뒤에 받으므로 조금 기다려요
        try:
            page.wait_for_function("() => caches.has('sword-world-vrm')", timeout=60000)
        except Exception:
            pass
        page.wait_for_timeout(6000)
        cache = page.evaluate("""async () => {
          if (!(await caches.has('sword-world-vrm'))) return { open: false, keys: [] };
          const c = await caches.open('sword-world-vrm');
          const keys = await c.keys();
          return { open: true, keys: keys.map((r) => r.url.split('/').pop()) };
        }""")
        ok('VRM 캐시 칸이 만들어짐', cache['open'], cache['keys'])
        ok('grum.vrm 이 캐시에 담김', any('grum.vrm' in k for k in cache['keys']), cache['keys'])
        size = page.evaluate("""async () => {
          const c = await caches.open('sword-world-vrm');
          const r = await c.match('./models/grum.vrm') || await c.match(location.origin + '/models/grum.vrm');
          if (!r) return 0;
          const buf = await r.clone().arrayBuffer();
          return buf.byteLength;
        }""")
        ok('캐시에 담긴 모델이 5MB 이상(11MB VRM)', size > 5 * 1024 * 1024, f'{size} bytes')

        # ② 새로 고침 → 서비스 워커가 캐시로 응답해야 함
        vrm.clear()
        page.reload(wait_until='load')
        page.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 3', timeout=200000)
        page.wait_for_timeout(8000)
        served = [sw for _, _, sw in vrm]
        ok('새로 고침 때 grum.vrm 요청이 있음', len(vrm) > 0, vrm[:2])
        ok('그 요청을 서비스 워커가 응답(캐시 재사용)', any(served), served[:3])
        b.close()
finally:
    srv.terminate()

print('\nALL PASS' if fails == 0 else f'\n{fails} FAIL')
sys.exit(0 if fails == 0 else 1)
