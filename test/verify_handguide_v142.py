#!/usr/bin/env python3
"""⚔️ 소드 월드 v1.4.2 검사 — 설정 서랍의 '🖐️ 손동작별 기술 가이드'
   실행: python3 test/verify_handguide_v142.py  (폰 412×892 · 패드 884×730 · 데스크톱 1280×800)
   확인: 에러 0건 · 접힘/펼침 · 서랍 안 폭 넘침 0 · 겹침 0 · 스크린샷"""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = '/workspace/sword-world'
PORT = 8190
SHOTS = '/workspace/downloads'
os.makedirs(SHOTS, exist_ok=True)

ARGS = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
# 이 환경에는 시스템 X/NSS 라이브러리가 없어서, 로컬에 풀어 둔 라이브러리 폴더를 붙여요
ENV = dict(os.environ, LD_LIBRARY_PATH='/workspace/.tmp/pfx/usr/lib/x86_64-linux-gnu:' + os.environ.get('LD_LIBRARY_PATH', ''))
UA_MOBILE = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
VIEWS = [('phone', 412, 892, 2.62, True), ('tablet', 884, 730, 1.5, False), ('desktop', 1280, 800, 1, False)]

BASE = os.environ.get('SW_BASE', '')          # 비우면 로컬, 값이 있으면 그 주소(배포본)를 검사
srv = None
if not BASE:
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    BASE = f'http://127.0.0.1:{PORT}'


def shot(page, path):
    """SwiftShader 에서는 그리는 중 화면 캡처가 멈춰요 → WebGL 컨텍스트를 잠깐 놓고 찍고, 실패하면 캔버스를 감춰요."""
    for _ in range(3):
        page.evaluate("() => { const cv=document.querySelector('#view canvas'); const gl=cv && (cv.getContext('webgl2')||cv.getContext('webgl')); try { gl && gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch(e){} }")
        page.wait_for_timeout(60)
        try:
            page.screenshot(path=path, timeout=9000)
            return True
        except Exception:
            continue
    try:
        page.evaluate("() => { document.getElementById('view').style.display='none'; }")
        page.wait_for_timeout(60)
        page.screenshot(path=path, timeout=15000)
        return True
    except Exception:
        return False

fails = 0
def ok(name, cond, detail=''):
    global fails
    if not cond:
        fails += 1
    print(('PASS ' if cond else 'FAIL ') + name + ((' · ' + str(detail)) if detail else ''), flush=True)

try:
    with sync_playwright() as pw:
        only = os.environ.get('SW_ONLY', '')
        for name, w, h, dpr, mobile in VIEWS:
            if only and only != name:
                continue
            browser = pw.chromium.launch(args=ARGS, env=ENV)
            ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr,
                                      is_mobile=mobile, has_touch=mobile,
                                      user_agent=UA_MOBILE if mobile else None)
            page = ctx.new_page()
            page.set_default_timeout(180000)
            errs = []
            page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:180]))
            page.on('console', lambda m: errs.append('console: ' + m.text[:180]) if m.type == 'error' else None)
            page.on('response', lambda r: errs.append('HTTP %d %s' % (r.status, r.url[:90])) if r.status >= 400 and 'favicon' not in r.url else None)

            page.goto(f'{BASE}/index.html?sandbox&nowizard&nomusic&slow', wait_until='load')
            try:
                page.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 6', timeout=200000)
            except Exception as e:
                ok(f'[{name}] 게임 부팅', False, str(e)[:80])
            page.wait_for_timeout(1500)

            # ① 설정 서랍 열기
            page.click('#hm-menu-btn')
            page.wait_for_timeout(350)
            closed = page.evaluate("""() => {
              const menu = document.getElementById('hm-menu'), hg = document.getElementById('hm-hg');
              const mr = menu.getBoundingClientRect(), hr = hg.getBoundingClientRect();
              const body = hg.querySelector('.hg-b');
              return { menuOn: menu.classList.contains('on'), ver: document.querySelector('#hm-ver b')?.textContent,
                hasHg: !!hg, open: !!hg.open, bodyH: body ? Math.round(body.getBoundingClientRect().height) : -1,
                sumText: (hg.querySelector('summary')?.textContent || '').replace(/\\s+/g, ' ').trim(),
                inside: hr.left >= mr.left - 1 && hr.right <= mr.right + 1 && hr.top >= mr.top - 1,
                drawer: { top: Math.round(mr.top), bottom: Math.round(mr.bottom), h: Math.round(mr.height) },
                vf: { w: innerWidth, h: innerHeight } };
            }""")
            ok(f'[{name}] 설정 서랍 열림', closed['menuOn'], 'v' + str(closed['ver']))
            ok(f'[{name}] 가이드가 서랍에 접힌 채로 있음', closed['hasHg'] and not closed['open'] and closed['bodyH'] == 0, closed['sumText'][:40])
            ok(f'[{name}] 가이드가 서랍 폭 안', closed['inside'])
            ok(f'[{name}] 서랍이 화면 안', closed['drawer']['top'] >= 0 and closed['drawer']['bottom'] <= closed['vf']['h'] + 1, closed['drawer'])

            # ② 실제로 눌러서 펼치기 (details/summary 는 네이티브 클릭으로)
            page.evaluate("() => document.querySelector('#hm-hg > summary').click()")
            page.wait_for_timeout(320)
            opened = page.evaluate("""() => {
              const menu = document.getElementById('hm-menu'), hg = document.getElementById('hm-hg');
              const rows = [...hg.querySelectorAll('.hg-i')], mr = menu.getBoundingClientRect();
              const body = hg.querySelector('.hg-b').getBoundingClientRect();
              const overX = rows.filter(r => { const b = r.getBoundingClientRect(); return b.right > mr.right + 1 || b.left < mr.left - 1; }).length;
              const overScrollX = menu.scrollWidth - menu.clientWidth;
              return { open: hg.open, n: rows.length, bodyH: Math.round(body.height), overX, overScrollX,
                first: rows[0]?.textContent.replace(/\\s+/g, ' ').trim(),
                last: hg.querySelector('.hg-note')?.textContent.slice(0, 24),
                scrollable: menu.scrollHeight > menu.clientHeight };
            }""")
            ok(f'[{name}] 펼쳐짐 · 항목 {opened["n"]}개', opened['open'] and opened['bodyH'] > 100 and opened['n'] >= 15, opened['first'])
            ok(f'[{name}] 서랍 폭 넘침 0', opened['overX'] == 0 and opened['overScrollX'] <= 0, f"overX={opened['overX']} scrollX={opened['overScrollX']}")
            ok(f'[{name}] 마지막 터치 안내 있음', bool(opened['last']), opened['last'])

            # ③ 끝까지 스크롤 — 가이드 마지막 문단이 서랍 안에
            page.wait_for_timeout(700)   # 서랍 폭이 넓어지며 글자가 다시 흐르는(reflow) 것을 기다림
            # 가이드 마지막 줄이 서랍 안으로 들어오는지 (서랍 안에서 스크롤로 닿을 수 있으면 OK)
            page.evaluate("() => { const n=document.querySelector('#hm-hg .hg-note'); n.scrollIntoView({ block: 'end' }); }")
            page.wait_for_timeout(900)   # 스크롤 반영 + HUD 숨김 전환(visibility .2s, 소프트웨어 렌더에서는 더 느림)
            scrolled = page.evaluate("""() => {
              const menu = document.getElementById('hm-menu');
              const hg = document.getElementById('hm-hg');
              const note = hg.querySelector('.hg-note').getBoundingClientRect(), mr = menu.getBoundingClientRect();
              const cs = getComputedStyle(document.getElementById('hm-actions'));
              return { noteIn: note.bottom <= mr.bottom + 2 && note.top >= mr.top - 2,
                inView: mr.top >= 0 && mr.bottom <= innerHeight + 1,
                hudHidden: cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.6 };
            }""")
            ok(f'[{name}] 스크롤하면 가이드 끝까지 보임', scrolled['noteIn'])
            ok(f'[{name}] 서랍 열린 동안 HUD 숨김', scrolled['hudHidden'])

            # ④ 이웃 요소 겹침
            overlap = page.evaluate("""() => {
              const hg = document.getElementById('hm-hg').getBoundingClientRect();
              let bad = 0;
              for (const el of document.querySelectorAll('#hm-menu > .sec, #hm-menu > .row, #hm-menu > #hm-ver')) {
                const r = el.getBoundingClientRect();
                if (!r.width || !r.height) continue;
                if (!(r.right <= hg.left || r.left >= hg.right || r.bottom <= hg.top || r.top >= hg.bottom)) bad++;
              }
              return bad;
            }""")
            ok(f'[{name}] 이웃 요소와 겹침 0', overlap == 0, 'overlap=' + str(overlap))

            # ⑤ 스크린샷: 접힘 / 펼침 / 끝
            page.evaluate("() => { const m=document.getElementById('hm-menu'); m.scrollTop=0; document.getElementById('hm-hg').open=false; }")
            page.wait_for_timeout(200)
            ok(f'[{name}] 스크린샷(접힘)', shot(page, f'{SHOTS}/sword-v142-hg-{name}-folded.png'))
            page.evaluate("() => { const m=document.getElementById('hm-menu'); document.getElementById('hm-hg').open=true; m.scrollTop=0; }")
            page.wait_for_timeout(240)
            ok(f'[{name}] 스크린샷(펼침)', shot(page, f'{SHOTS}/sword-v142-hg-{name}-open.png'))
            page.evaluate("() => { const m=document.getElementById('hm-menu'); m.scrollTop=m.scrollHeight; }")
            page.wait_for_timeout(200)
            ok(f'[{name}] 스크린샷(끝)', shot(page, f'{SHOTS}/sword-v142-hg-{name}-end.png'))

            noise = [e for e in errs if not any(k in e for k in ('Shader Error', 'VALIDATE_STATUS', 'Material ', 'Program Info', 'ERR_ABORTED', 'net::'))]
            ok(f'[{name}] 콘솔·페이지 에러 0건', len(noise) == 0, ' | '.join(noise[:3]))
            http4 = [e for e in errs if e.startswith('HTTP 4') and 'favicon' not in e]
            ok(f'[{name}] 404 없음', len(http4) == 0, ' | '.join(http4[:3]))
            browser.close()
finally:
    if srv: srv.terminate()

print('\nALL PASS' if fails == 0 else f'\n{fails} FAIL')
sys.exit(0 if fails == 0 else 1)
