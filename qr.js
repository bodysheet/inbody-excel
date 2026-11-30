// 사진에서 QR 글자 읽기 (index.html, submit.html 이 같이 씀)

// vendor 스크립트는 처음 필요할 때 한 번만 불러온다 (페이지를 빨리 열려고: jsQR 250KB, ExcelJS 950KB)
const loaded = {};
export const loadScript = name => (loaded[name] ??= new Promise((res, rej) => {
  const s = Object.assign(document.createElement('script'), { src: new URL('vendor/' + name, document.baseURI).href });
  s.onload = res;
  s.onerror = () => { delete loaded[name]; rej(new Error(`${name} 을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요`)); };
  document.head.append(s);
}));
export const loadJsQR = () => loadScript('jsQR.js'); // readFrame(카메라) 전에 기다린다
// 모두 화면(메인 스레드)에서 돌므로 일반 캔버스를 쓴다: 아이폰 사파리에서 OffscreenCanvas 는 iOS 16.4 부터이고 동영상 그리기도 확실치 않음
// 아주 옛 사파리는 createImageBitmap 도 없어서 <img> 로 대신한다
async function open(file) {
  try { if (self.createImageBitmap) return { img: await createImageBitmap(file), done() {} }; } catch {}
  const url = URL.createObjectURL(file), img = new Image(); // 사파리는 <img> 로 HEIC 도 열 수 있음
  img.src = url;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; }
  return { img, done: () => URL.revokeObjectURL(url) };
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// 사진의 (sx, sy, sw, sh) 부분을 k 배로 그려 픽셀을 꺼낸다
function pixels(img, sx, sy, sw, sh, k) {
  const c = canvas(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}

// 밝기 2%~98% 를 0~255 로 늘린 흑백 (어둡거나 빛이 번진 사진)
function stretch(d) {
  const a = d.data, h = new Uint32Array(256), Y = i => (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8;
  for (let i = 0; i < a.length; i += 4) h[Y(i)]++;
  const n = a.length / 4;
  let lo = 0, hi = 255, s = 0;
  for (; lo < 255 && (s += h[lo]) < n * 0.02; lo++);
  for (s = 0; hi > 0 && (s += h[hi]) < n * 0.02; hi--);
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = Math.max(0, Math.min(255, (Y(i) - lo) * k));
  return d;
}

const scan = (d, inv = 'dontInvert') => jsQR(d.data, d.width, d.height, { inversionAttempts: inv })?.data ?? null;

// 브라우저 내장 QR 인식(안드로이드 크롬 등, 구글 스캐너 계열이라 jsQR 보다 강함). 없으면(아이폰 사파리 등) null
const detector = (async () => {
  try {
    if (!self.BarcodeDetector || !(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return null;
    return new BarcodeDetector({ formats: ['qr_code'] });
  } catch { return null; }
})();
// ZXing(C++ 를 wasm 으로): 내장 인식이 없는 기기(아이폰 등)에서 모니터 줄무늬, 흐림에 jsQR 보다 강함
// 1MB 라 처음 필요할 때만 불러온다(vendor/zxing-reader.js + zxing_reader.wasm). 못 불러오면 null
let zx;
export function loadZX() {
  const base = new URL('vendor/', document.baseURI).href;
  return (zx ??= loadScript('zxing-reader.js').then(() => {
    ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => base + p } });
    return ZXingWASM;
  }).catch(() => null));
}
export async function readZX(src, W, H, max = 1600) {
  const Z = await loadZX();
  if (!Z) return null;
  try {
    const r = await Z.readBarcodes(pixels(src, 0, 0, W, H, Math.min(1, max / Math.max(W, H))), { formats: ['QRCode'], tryHarder: true, tryInvert: true, maxNumberOfSymbols: 1 });
    return r[0]?.text ?? null;
  } catch { return null; }
}

export const hasNative = () => detector.then(Boolean);
export async function readNative(src) {
  const d = await detector;
  if (!d) return null;
  try { return (await d.detect(src))[0]?.rawValue ?? null; } catch { return null; }
}

// 1) 사진 전체 (대부분 여기서 끝, 빠름) 2) 명암 늘려 전체 3) 사진을 겹쳐 잘라 확대해서 (기울어짐, 원근, 멀리서 찍은 사진)
// 못 읽는 사진에만 2), 3) 을 하고 3.5초 넘으면 그만 (사진 비교: 원격 PC ~/work/tools/inbody-e2e/qrbench.cjs, 19장 중 5 -> 11)
export async function readQR(file) {
  await loadJsQR();
  const { img, done } = await open(file); // 못 열면 예외
  try {
    const nat = await readNative(img);
    if (nat) return nat;
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, fit = m => Math.min(1, m / Math.max(W, H));
    for (const k of new Set([fit(2000), fit(4000), fit(1000)])) { // 1000: 작게 줄이면 화면을 찍은 사진의 줄무늬가 지워짐
      const q = scan(pixels(img, 0, 0, W, H, k));
      if (q) return q;
    }
    const z = (await readZX(img, W, H, 2000)) ?? (await readZX(img, W, H, 1000));
    if (z) return z;
    for (const max of [1200, 2000]) {
      const q = scan(stretch(pixels(img, 0, 0, W, H, fit(max))), 'attemptBoth');
      if (q) return q;
    }
    const wins = [];
    for (const f of [0.5, 0.35, 0.25]) for (let y = 0; y <= 1 - f + 1e-9; y += f / 2) for (let x = 0; x <= 1 - f + 1e-9; x += f / 2) wins.push([x, y, f]);
    const far = ([x, y, f]) => Math.hypot(x + f / 2 - 0.7, y + f / 2 - 0.58); // 결과지 QR 자리(오른쪽 가운데)부터
    wins.sort((a, b) => far(a) - far(b));
    const until = performance.now() + 3500;
    for (const [x, y, f] of wins) {
      if (performance.now() > until) break;
      const sw = W * f, sh = H * f, px = pixels(img, W * x, H * y, sw, sh, 900 / Math.max(sw, sh));
      const q = scan(px) ?? scan(stretch(px), 'attemptBoth');
      if (q) return q;
    }
    return null;
  } finally { done(); }
}

// 카메라 한 장면 읽기: 부를 때마다 방법을 하나씩 돌아가며 써서 한 번에 짧게 (가운데 70% 확대, 전체, 가운데 45% 더 확대, 명암 늘린 가운데)
// 카메라는 1초에 여러 번 부르므로 여러 장면에 걸쳐 모든 방법을 써 보게 된다
export function readFrame(src, W, H, n) {
  const k = n % 5, m = Math.min(W, H);
  if (k === 1) return scan(pixels(src, 0, 0, W, H, Math.min(1, 1280 / Math.max(W, H))));
  const s = m * (k === 2 ? 0.45 : 0.7), px = pixels(src, (W - s) / 2, (H - s) / 2, s, s, (k === 4 ? 480 : 900) / s); // 4: 작게 줄여 줄무늬 지움
  return k === 3 ? scan(stretch(px), 'attemptBoth') : scan(px);
}
