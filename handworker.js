/* ✋ 손 인식 전용 일꾼(Web Worker) — MediaPipe 손 추론을 화면 그리기와 완전히 떼어 놓아요. (우리가 쓴 코드, MIT)
   ─────────────────────────────────────────────────────────────────────────────
   v3 (⚔️ 소드 월드)
   - 두 손을 한 번에(numHands: 2) 보고, 손마다 21점 + 좌우손(handedness) + 확신도 + 3D점(z)을 돌려줘요.
   - 손 추론은 화면 그리기와 다른 실에서 돌아가고, 새 그림은 이전 추론이 끝났을 때만 받아요(밀리면 프레임을 버려요).
   - 좌우손: MediaPipe는 '거울로 비춘 그림'을 가정하고 손을 부르기 때문에, 거울이 아닌 카메라 그림을 넣는
     우리 쪽에서는 부름을 한 번 뒤집어야 해요. 그 뒤집기를 여기서 해서 'Right'/'Left'를 실제 손으로 내보냅니다.

   받는 것: {t:'init', numHands?} · {t:'img', bmp, ts, w, h}
   보내는 것: {t:'ready', delegate} · {t:'lm', hands:[{lm:[{x,y,z}...21], side:'Right'|'Left', score, world?}], ts, id, ms}
              · {t:'error', msg} */

const MP_VER = '0.10.14';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// 얼굴·머리 시선용 모델 — 얼굴 시선/정밀 스캔을 켰을 때만 받아요(번들 용량 0)
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let det = null, busy = false, canvas = null, ctx = null, wantHands = 2, flip = true;
let face = null, faceOn = false, lastFace = 0, faceTs = 0, faceLoading = null, faceBusy = false;

self.onmessage = async (e) => {
  const m = e.data;
  if (!m) return;
  if (m.t === 'init') {
    wantHands = m.numHands || 2;
    flip = m.flip !== false;
    try { await init(); self.postMessage({ t: 'ready' }); }
    catch (err) { self.postMessage({ t: 'error', msg: String((err && err.message) || err).slice(0, 200) }); }
    return;
  }
  if (m.t === 'face') { setFace(!!m.on); return; }
  if (m.t === 'flip') { flip = !!m.on; return; }
  // 얼굴 전용 그림 — 손 추론이 바쁘든 말든 12fps로 따로 돌려요(한 축만 멈추는 일 방지)
  if (m.t === 'faceimg') {
    if (!faceOn || !face || faceBusy) { m.bmp && m.bmp.close && m.bmp.close(); return; }
    faceBusy = true;
    try { runFace(m.bmp, m.ts); } catch (e) { } finally { faceBusy = false; try { m.bmp.close && m.bmp.close(); } catch (e) { } }
    return;
  }
  if (m.t === 'img') {
    if (!det || busy) { m.bmp && m.bmp.close && m.bmp.close(); return; }
    busy = true;
    run(m);
  }
};

async function setFace(on) {
  faceOn = !!on;
  if (!on) {
    if (face) { try { face.close(); } catch (e) { } face = null; }
    return;
  }
  if (face) { self.postMessage({ t: 'faceReady' }); return; }
  if (faceLoading) { try { await faceLoading; } catch (e) { } return; }
  faceLoading = (async () => {
    const mp = await import(MP_URL + '/vision_bundle.mjs');
    const files = await mp.FilesetResolver.forVisionTasks(MP_URL + '/wasm');
    const opt = {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: /Android/i.test(self.navigator.userAgent) ? 'CPU' : 'GPU' },
      runningMode: 'VIDEO', numFaces: 1,
      outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
    };
    try { face = await mp.FaceLandmarker.createFromOptions(files, opt); }
    catch (e) { opt.baseOptions.delegate = opt.baseOptions.delegate === 'GPU' ? 'CPU' : 'GPU'; face = await mp.FaceLandmarker.createFromOptions(files, opt); }
  })();
  try { await faceLoading; self.postMessage({ t: 'faceReady' }); }
  catch (err) { self.postMessage({ t: 'faceError', msg: String((err && err.message) || err).slice(0, 160) }); }
  faceLoading = null;
}

async function init() {
  if (det) return;
  const mp = await import(MP_URL + '/vision_bundle.mjs');
  const files = await mp.FilesetResolver.forVisionTasks(MP_URL + '/wasm');
  const opts = {
    baseOptions: { modelAssetPath: MODEL, delegate: /Android/i.test(self.navigator.userAgent) ? 'CPU' : 'GPU' },
    runningMode: 'VIDEO', numHands: wantHands,
    minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4,
  };
  try { det = await mp.HandLandmarker.createFromOptions(files, opts); }
  catch (e) {
    opts.baseOptions.delegate = opts.baseOptions.delegate === 'GPU' ? 'CPU' : 'GPU';
    det = await mp.HandLandmarker.createFromOptions(files, opts);
  }
}

function sideOf(a) {
  // MediaPipe는 '거울로 비춘 그림'을 가정해 손 이름을 붙여요. 카메라 원본을 넣으니 한 번 뒤집어요.
  // (?fliphand=0 으로 끌 수 있어요 — 기기·카메라에 따라 다를 때를 위한 안전장치)
  const n = String(a || '').toLowerCase();
  const l = n.startsWith('l'), r = n.startsWith('r');
  if (!l && !r) return '';
  return flip ? (l ? 'Right' : 'Left') : (l ? 'Left' : 'Right');
}

/** 얼굴 하나: 중심·크기와 머리 방향(코끝이 두 눈 중점에서 벗어난 정도)을 돌려줘요 */
function runFace(img, ts) {
  faceTs = Math.max(faceTs + 1, ts || 0);
  const r = face.detectForVideo(img, faceTs);
  const f = r && r.faceLandmarks && r.faceLandmarks[0];
  if (!f || f.length < 400) { self.postMessage({ t: 'face', seen: false, ts: faceTs }); return; }
  let minX = 1, maxX = 0, minY = 1, maxY = 0;
  for (let i = 0; i < f.length; i++) {
    const q = f[i];
    if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
    if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
  }
  const L = f[33], R = f[263], N = f[1];
  const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2;
  const eye = Math.hypot(R.x - L.x, R.y - L.y) || 0.001;
  const bw = Math.max(0.001, maxX - minX), bh = Math.max(0.001, maxY - minY);
  const rd = (v) => Math.round(v * 1e4) / 1e4;
  self.postMessage({
    t: 'face', seen: true, ts: faceTs,
    x: rd((minX + maxX) / 2), y: rd((minY + maxY) / 2), w: rd(bw), h: rd(bh), eye: rd(eye),
    // ① 코끝이 두 눈 중점에서 벗어난 정도(눈 거리로 나눠 거리와 무관)
    yaw: rd((N.x - mx) / eye), pitch: rd((N.y - my) / eye),
    // ② 두 눈 중점이 얼굴 바운딩박스 중심에서 벗어난 정도 — 작은 얼굴·패드에서도 좌우가 살아 있어요
    yaw2: rd(((mx - (minX + maxX) / 2) / bw) * 2), pitch2: rd(((my - (minY + maxY) / 2) / bh) * 2),
  });
}

async function run(m) {
  const bmp = m.bmp;
  const t0 = performance.now();
  try {
    let img = bmp;
    if (bmp && typeof bmp.close !== 'function' && m.w && m.h) {
      if (!canvas) { canvas = new OffscreenCanvas(m.w, m.h); ctx = canvas.getContext('2d'); }
      ctx.drawImage(bmp, 0, 0, m.w, m.h); img = canvas;
    }
    const res = det.detectForVideo(img, m.ts);
    const lms = (res && res.landmarks) || [];
    const hand = (res && (res.handednesses || res.handedness)) || [];
    const world = (res && res.worldLandmarks) || [];
    const hands = [];
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if (!lm || lm.length !== 21) continue;
      const h = hand[i] && hand[i][0] ? hand[i][0] : null;
      const side = sideOf(h && h.categoryName);
      hands.push({
        side,
        raw: String((h && h.categoryName) || ''),
        score: h && Number.isFinite(h.score) ? Math.round(h.score * 100) / 100 : 0,
        lm: lm.map((q) => ({ x: Math.round(q.x * 10000) / 10000, y: Math.round(q.y * 10000) / 10000, z: Math.round((q.z || 0) * 10000) / 10000 })),
      });
    }
    self.postMessage({ t: 'lm', hands, ts: m.ts, id: m.id, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    self.postMessage({ t: 'lm', hands: [], ts: m.ts, id: m.id, ms: Math.round(performance.now() - t0), err: String((err && err.message) || err).slice(0, 120) });
  } finally {
    busy = false;
    if (bmp && bmp.close) bmp.close();
  }
}
