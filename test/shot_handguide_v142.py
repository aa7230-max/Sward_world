#!/usr/bin/env python3
"""⚔️ v1.4.2 — 설정 서랍 '손동작별 기술 가이드' 그림 3폭 (412×892 · 884×730 · 1280×800)
   실행: python3 test/shot_handguide_v142.py
   SwiftShader 에서는 그리는 중 화면 캡처가 멈추므로, 캡처 직전에 WebGL 컨텍스트를 잠깐 놓고
   서랍 상태를 다시 한 번 잡아 둔 뒤 찍어요."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = '/workspace/sword-world'
PORT = 8202
SHOTS = '/workspace/downloads'
ARGS = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
ENV = dict(os.environ, LD_LIBRARY_PATH='/workspace/.tmp/pfx/usr/lib/x86_64-linux-gnu')
UA = 'Mozilla/5.0 (Linux; Android 14; SM-F946N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
VIEWS = [('phone', 412, 892, 2.62, True), ('tablet', 884, 730, 1.5, False), ('desktop', 1280, 800, 1, False)]

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
try:
    with sync_playwright() as pw:
        only = os.environ.get('SW_ONLY', '')
        for name, w, h, dpr, mobile in VIEWS:
            if only and only != name: continue
            b = pw.chromium.launch(args=ARGS, env=ENV)
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr, is_mobile=mobile,
                                has_touch=mobile, user_agent=UA if mobile else None)
            p = ctx.new_page(); p.set_default_timeout(200000)
            p.goto(f'http://127.0.0.1:{PORT}/index.html?sandbox&nowizard&nomusic&slow', wait_until='load')
            p.wait_for_function('() => window.GrumMagic && window.GrumMagic.state.frames > 3', timeout=200000)
            p.wait_for_timeout(1200)
            p.click('#hm-menu-btn'); p.wait_for_timeout(500)
            p.evaluate("() => document.querySelector('#hm-hg > summary').click()")
            p.wait_for_timeout(600)
            # 캡처용: WebGL 컨텍스트를 놓아 그리기를 멈춰요
            p.evaluate("() => { const cv=document.querySelector('#view canvas'); const gl=cv&&(cv.getContext('webgl2')||cv.getContext('webgl')); try{gl&&gl.getExtension('WEBGL_lose_context').loseContext();}catch(e){} }")
            p.wait_for_timeout(800)
            setup = """(top) => {
              const S = window.__swordS; const menu = document.getElementById('hm-menu');
              S.menu = true; menu.classList.add('on');
              document.getElementById('hm-menu-btn').classList.add('on');
              const hg = document.getElementById('hm-hg'); hg.open = true;
              menu.scrollTop = top ? 0 : menu.scrollHeight;
              return { on: menu.classList.contains('on'), top, h: Math.round(menu.getBoundingClientRect().height) };
            }"""
            print(name, 'open', p.evaluate(setup, True))
            p.wait_for_timeout(500)
            p.screenshot(path=f'{SHOTS}/v142-{name}-guide-top.png', timeout=30000)
            print(name, 'end', p.evaluate(setup, False))
            p.wait_for_timeout(500)
            p.screenshot(path=f'{SHOTS}/v142-{name}-guide-end.png', timeout=30000)
            print(name, 'shot ok')
            b.close()
finally:
    srv.terminate()
