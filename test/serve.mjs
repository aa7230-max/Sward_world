/* 로컬 검사용 정적 서버 — index.html이 있는 폴더를 그대로 내보내요(빌드 없음). */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.env.SW_ROOT || '/workspace/sword-world';
const PORT = Number(process.env.SW_PORT || 8188);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.vrm': 'model/gltf-binary', '.glb': 'model/gltf-binary',
  '.md': 'text/markdown; charset=utf-8', '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.task': 'application/octet-stream',
};

export function startServer(port = PORT, root = ROOT) {
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(root, p));
      if (!file.startsWith(normalize(root))) { res.writeHead(403); res.end('no'); return; }
      const s = await stat(file);
      if (s.isDirectory()) { res.writeHead(302, { location: p + '/' }); res.end(); return; }
      const b = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length });
      res.end(b);
    } catch { res.writeHead(404); res.end('x'); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
