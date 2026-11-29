// 사진에서 QR 글자 읽기 (index.html, submit.html 이 같이 씀, jsQR 은 vendor/jsQR.js 로 먼저 불러옴)
export async function readQR(file) {
  const bmp = await createImageBitmap(file); // 크롬은 HEIC 를 못 연다 -> 예외
  for (const max of [2000, 4000]) { // 큰 사진은 줄여서 먼저(빠름), 못 읽으면 크게
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const q = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    if (q) return q.data;
    if (k === 1) break;
  }
  return null;
}
