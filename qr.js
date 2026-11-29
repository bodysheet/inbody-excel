// 사진에서 QR 글자 읽기 (index.html, submit.html 이 같이 씀, jsQR 은 vendor/jsQR.js 로 먼저 불러옴)
// 오래된 사파리(iOS 16.4 전)는 OffscreenCanvas 가 없고, 더 오래되면 createImageBitmap 도 없어서 일반 캔버스와 <img> 로 대신한다
async function open(file) {
  try { if (self.createImageBitmap) return { img: await createImageBitmap(file), done() {} }; } catch {}
  const url = URL.createObjectURL(file), img = new Image(); // 사파리는 <img> 로 HEIC 도 열 수 있음
  img.src = url;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; }
  return { img, done: () => URL.revokeObjectURL(url) };
}
const canvas = (w, h) => (self.OffscreenCanvas ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));

export async function readQR(file) {
  const { img, done } = await open(file); // 못 열면 예외
  try {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    for (const max of [2000, 4000]) { // 큰 사진은 줄여서 먼저(빠름), 못 읽으면 크게
      const k = Math.min(1, max / Math.max(W, H));
      const c = canvas(Math.round(W * k), Math.round(H * k));
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, c.width, c.height);
      const q = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
      if (q) return q.data;
      if (k === 1) break;
    }
    return null;
  } finally { done(); }
}
