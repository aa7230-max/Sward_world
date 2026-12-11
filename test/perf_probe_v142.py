#!/usr/bin/env python3
"""⚔️ 소드 월드 성능 계측 — 부팅 자원 · 렌더 부하 · 프레임 · 긴 작업
   실행: python3 test/perf_probe_v142.py [label]
   출력: JSON 한 줄 + 사람이 읽는 요약 (downloads/perf-{label}.json)"""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = '/workspace/sword-world'
PORT = 8196
OUT = '/workspace/downloads'
LABEL = sys.argv[1] if len(sys.argv) > 1 else 'run'
ARGS = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required']
ENV = dict(os.environ, LD_LIBRARY_PATH='/workspace/.tmp/pfx/usr/lib/x86_64-linux-gnu')
UA = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)

PROBE = r"""
() => {
  const S = window.__swordS || {};
  const r = S.lab && S.lab.renderer;
  const info = r && r.info;
  const post = S.lab && S.lab.post;
  let lights = 0, meshes = 0, mats = new Set(), geos = 0, instanced = 0;
  try {
    S.lab.scene.traverse((o) => {
      if (o.isLight) lights++;
      if (o.isMesh) { meshes++; if (o.isInstancedMesh) instanced++; }
      if (o.geometry) geos++;
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.uuid));
    });
  } catch (e) {}
  return {
    q: { pref: S.qPref, mode: S.qMode, level: S.level, dpr: +(S.dpr || 0).toFixed(2), pad: !!S.pad,
         inferEvery: S.inferEvery, particleCap: S.particleCap, far: S.far, ultra: !!S.ultra },
    info: info ? { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points,
                   lines: info.render.lines, geometries: info.memory.geometries, textures: info.memory.textures,
                   programs: info.programs ? info.programs.length : -1 } : null,
    scene: { lights, meshes, instanced, mats: mats.size, geos },
    canvas: r ? { w: r.domElement.width, h: r.domElement.height } : null,
    post: post ? { has: true, passes: (post.passes || []).length, msaa: window.__SWQ && window.__SWQ.msaa } : { has: false },
    fps: S.fps, frameMs: +(S.frameMs || 0).toFixed(2), frames: window.GrumMagic ? window.GrumMagic.state.frames : -1,
    face: S.face ? { on: !!S.face.on, ready: !!S.face.ready } : null,
    far2: S.far,
  };
}
"""

def measure(page, cdp, seconds=4.0):
    nets = {}
    cdp.send('Network.enable')
    page.on('requestfinished', lambda req: None)
    # request 집계
    reqs = []
    page.on('response', lambda r: reqs.append((r.url, r.status, r.headers.get('content-length', ''))))
    f0 = page.evaluate("() => window.GrumMagic ? window.GrumMagic.state.frames : 0")
    t0 = time.time()
    page.wait_for_timeout(int(seconds * 1000))
    f1 = page.evaluate("() => window.GrumMagic ? window.GrumMagic.state.frames : 0")
    dt = time.time() - t0
    return {'fps': round((f1 - f0) / dt, 2), 'frames': f1 - f0, 'reqs': len(reqs)}

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=ARGS, env=ENV)
        ctx = b.new_context(viewport={'width': 412, 'height': 892}, device_scale_factor=2.62, is_mobile=True,
                            has_touch=True, user_agent=UA)
        page = ctx.new_page()
        page.set_default_timeout(200000)
        cdp = ctx.new_cdp_session(page)
        cdp.send('Network.enable')
        cdp.send('Runtime.enable')
        cdp.send('Performance.enable')
        usage = []
        page.on('response', lambda r: usage.append((r.url, r.status, r.request.resource_type)))

        t_start = time.time()
        page.goto(f'http://127.0.0.1:{PORT}/index.html?sandbox&nowizard&nomusic&slow', wait_until='load')
        page.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 3', timeout=200000)
        boot = round(time.time() - t_start, 2)
        page.wait_for_timeout(1900)
        first = page.evaluate(PROBE)

        # 자원 크기 (CDP Network.getResponseBody 생략, loadingFinished 의 encodedDataLength 사용)
        metrics = cdp.send('Performance.getMetrics')
        page.wait_for_timeout(600)
        m1 = measure(page, cdp, 4.0)

        # 드로우콜·삼각형: renderer.info 는 매 렌더마다 초기화되므로 자동 초기화를 끄고 '한 프레임'을 셈
        draw = page.evaluate("""async () => {
          const S = window.__swordS, r = S.lab.renderer;
          if (!r.__wrapped) {
            r.__wrapped = true; r.__calls = 0; r.__tris = 0; r.__passes = 0;
            const raw = r.render.bind(r);
            r.render = (sc, cam, ...rest) => {
              const out = raw(sc, cam, ...rest);
              r.__calls += r.info.render.calls; r.__tris += r.info.render.triangles; r.__passes++;
              return out;
            };
          }
          let frames = 0;
          const tick = () => { frames++; requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          r.__calls = 0; r.__tris = 0; r.__passes = 0;
          await new Promise((res) => setTimeout(res, 3000));
          const f = Math.max(1, frames);
          return { frames: f, calls: Math.round(r.__calls / f), tris: Math.round(r.__tris / f),
                   passes: Math.round(r.__passes / f), textures: r.info.memory.textures,
                   programs: r.info.programs ? r.info.programs.length : -1 };
        }""")
        # 조금 더 안정된 시점의 값
        page.wait_for_timeout(600)
        second = page.evaluate(PROBE)
        second['draw'] = draw
        heap = cdp.send('Runtime.getHeapUsage')

        # 네트워크 전송량: performance entries
        res = page.evaluate("""() => {
          const es = performance.getEntriesByType('resource');
          const rows = es.map((e) => ({ n: e.name.split('/').pop().split('?')[0], t: e.transferSize || 0,
                                        d: e.decodedBodySize || 0, dur: Math.round(e.duration), s: e.startTime | 0,
                                        init: e.initiatorType }));
          rows.sort((a, b) => b.t - a.t);
          const tot = rows.reduce((a, r) => a + r.t, 0);
          const byType = {};
          for (const r of rows) byType[r.init] = (byType[r.init] || 0) + r.t;
          const nav = performance.getEntriesByType('navigation')[0] || {};
          return { total: tot, count: rows.length, top: rows.slice(0, 14), byType,
                   nav: { dcl: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0),
                          ttfb: Math.round(nav.responseStart || 0), fcp: Math.round((performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime || 0) } };
        }""")

        longtasks = page.evaluate("""() => {
          const L = performance.getEntriesByType('longtask') || [];
          return { n: L.length, total: Math.round(L.reduce((a, e) => a + e.duration, 0)), max: Math.round(Math.max(0, ...L.map(e => e.duration))) };
        }""")

        out = {'label': LABEL, 'boot_s': boot, 'first': first, 'steady': second, 'fps': m1['fps'],
               'heapMB': round(heap['usedSize'] / 1048576, 1), 'net': res, 'longtasks': longtasks,
               'metrics': {m['name']: m['value'] for m in metrics['metrics'] if m['name'] in
                           ('JSHeapUsedSize', 'JSHeapTotalSize', 'Nodes', 'LayoutCount', 'RecalcStyleCount', 'TaskDuration')}}
        os.makedirs(OUT, exist_ok=True)
        open(f'{OUT}/perf-{LABEL}.json', 'w').write(json.dumps(out, ensure_ascii=False, indent=1))
        print(json.dumps({k: out[k] for k in ('label', 'boot_s', 'fps', 'heapMB', 'longtasks')}, ensure_ascii=False))
        print('quality', json.dumps(first['q'], ensure_ascii=False))
        print('info', json.dumps(second['info'], ensure_ascii=False))
        print('draw/frame', json.dumps(draw, ensure_ascii=False))
        print('scene', json.dumps(second['scene'], ensure_ascii=False))
        print('post', json.dumps(second['post'], ensure_ascii=False))
        print('net total', res['total'], 'count', res['count'], 'byType', json.dumps(res['byType'], ensure_ascii=False))
        print('nav', json.dumps(res['nav'], ensure_ascii=False))
        for t in res['top'][:12]:
            print('  %-28s %9d B  %5d ms  start %5d' % (t['n'][:28], t['t'], t['dur'], t['s']))
        b.close()
finally:
    srv.terminate()
