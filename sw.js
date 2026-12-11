/* ⚔️ 소드 월드 서비스 워커
   코드(HTML·JS)는 네트워크 우선 → 배포하면 다음에 열 때 바로 새 판을 받아요(오프라인이면 캐시).
   그림·소리 같은 무거운 정적 파일은 캐시 우선 → 두 번째부터 빠르게 떠요.
   VRM 모델(20MB)은 일부러 캐시하지 않아요 — 폰 저장 공간을 조용히 먹지 않게. */
const CACHE = 'sword-world-v13';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './hands.js',
  './characters.js',
  './petcloud.js',
  './village.js',
  './skills.js',
  './realms.js',
  './adventure-ui.js',
  './arena.js',
  './v120.js',
  './monsters.js',
  './guide.js',
  './remix.js',
  './home.js',
  './modes.js',
  './handworker.js',
  './pvp.js',
  './version.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/addons/loaders/GLTFLoader.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js',
  './vendor/three/addons/utils/SkeletonUtils.js',
  './vendor/three/addons/libs/meshopt_decoder.module.js',
  './models/fauna/fox.glb',
  './models/fauna/owl.glb',
  './models/fauna/rabbit.glb',
  './models/fauna/wanderer.glb',
  './vendor/three-vrm.module.min.js',
  './ui/logo.webp',
  './ui/loading.webp'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE);
      // 하나가 실패해도 설치는 끝나게 (addAll은 하나만 404여도 전부 실패해요)
      await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
      self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

const NET_FIRST = /\.(html|js|json|webmanifest)$|\/$/i;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // CDN(MediaPipe 등)은 손대지 않아요
  if (/\.vrm$/i.test(url.pathname)) return;                  // VRM은 네트워크/브라우저 캐시에 맡겨요
  // 🎮 v1.4.0 — 리믹스 아케이드(원본 게임 빌드)는 각자 자기 자산을 브라우저 캐시로 다뤄요.
  //   우리 캐시(수십 MB)에 섞이지 않게 손대지 않아요.
  if (/\/arcade\//i.test(url.pathname)) return;

  if (req.mode === 'navigate' || NET_FIRST.test(url.pathname)) {
    e.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res && res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
          return res;
        } catch (err) {
          const hit = await caches.match(req) || await caches.match('./index.html');
          if (hit) return hit;
          throw err;
        }
      })()
    );
    return;
  }

  e.respondWith(
    (async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()).catch(() => {}); }
      return res;
    })()
  );
});
