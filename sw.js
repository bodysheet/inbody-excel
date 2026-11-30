// 서비스 워커: vendor/(라이브러리, 글꼴)는 한 번 받으면 휴대폰에 두고 바로 쓴다 (GitHub Pages 는 파일 보관을 10분만 하라고 해서 매번 다시 확인함)
// 나머지 파일(html, js)과 구글 제출 서버 요청은 건드리지 않는다. vendor 파일을 바꾸면 V 를 올린다
const V = 'vendor-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.includes('/vendor/')) return;
  e.respondWith(caches.open(V).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => {
    if (r.ok) c.put(e.request, r.clone());
    return r;
  })));
});
