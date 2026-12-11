#!/usr/bin/env python3
"""⚔️ 소드 월드 CPU 프로파일 — 부팅(첫 화면까지) 동안 어디서 시간을 쓰는지
   실행: python3 test/perf_cpu_profile.py [label]
   CDP Profiler 로 V8 샘플을 모아 self time 상위 함수를 출력하고 downloads/perf-cpu-{label}.json 에 남겨요."""
import json, os, subprocess, sys, time
from collections import defaultdict
from playwright.sync_api import sync_playwright

ROOT = '/workspace/sword-world'
PORT = 8197
OUT = '/workspace/downloads'
LABEL = sys.argv[1] if len(sys.argv) > 1 else 'boot'
ARGS = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
ENV = dict(os.environ, LD_LIBRARY_PATH='/workspace/.tmp/pfx/usr/lib/x86_64-linux-gnu')
UA = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)

def summarize(profile, top=22):
    nodes = {n['id']: n for n in profile['nodes']}
    self_t = defaultdict(float)
    total = 0.0
    by_id = {}
    for n in profile['nodes']:
        by_id[n['id']] = n
    # timeDeltas align with samples
    for sid, dt in zip(profile['samples'], profile['timeDeltas']):
        n = nodes.get(sid)
        if not n:
            continue
        cf = n['callFrame']
        name = cf.get('functionName') or '(anonymous)'
        url = cf.get('url', '')
        key = f"{name} @ {url.split('/')[-1].split('?')[0]}:{cf.get('lineNumber', -1)}"
        self_t[key] += dt / 1000.0
        total += dt / 1000.0
    rows = sorted(self_t.items(), key=lambda kv: -kv[1])[:top]
    return total, rows

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS, env=ENV)
        ctx = b.new_context(viewport={'width': 412, 'height': 892}, device_scale_factor=2.62, is_mobile=True,
                            has_touch=True, user_agent=UA)
        page = ctx.new_page()
        page.set_default_timeout(200000)
        cdp = ctx.new_cdp_session(page)
        cdp.send('Profiler.enable')
        cdp.send('Profiler.setSamplingInterval', {'interval': 200})
        t0 = time.time()
        cdp.send('Profiler.start')
        page.goto(f'http://127.0.0.1:{PORT}/index.html?sandbox&nowizard&nomusic&slow', wait_until='load')
        page.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 3', timeout=200000)
        boot = time.time() - t0
        page.wait_for_timeout(1500)
        prof = cdp.send('Profiler.stop')
        res = prof.get('profile')
        total, rows = summarize(res)
        print(f'boot {boot:.2f}s · profile {total/1000:.2f}s samples {len(res["samples"])}')
        for k, v in rows:
            print(f'  {v:7.1f}ms  {k}')
        open(f'{OUT}/perf-cpu-{LABEL}.json', 'w').write(json.dumps({'boot': boot, 'total_ms': total, 'rows': rows}, ensure_ascii=False, indent=1))
        b.close()
finally:
    srv.terminate()
