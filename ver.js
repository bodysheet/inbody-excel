// 판번호와 새 판 알림 (index.html, submit.html 이 같이 씀)
// 판번호 = GitHub Pages 가 올린 시각(Last-Modified, 올릴 때마다 모든 파일이 같은 시각). 빌드나 손으로 올리는 번호 없이 저절로 바뀜
// 서버에 더 새 판이 있으면 위쪽에 '새로 고침' 버튼. 누르면 이 페이지 파일을 브라우저에 남은 옛것 대신 새로 받고 다시 연다
const p2 = n => String(n).padStart(2, '0');
const stamp = d => `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;

export function watchVersion() {
  const mine = new Date(document.lastModified); // 지금 열린 페이지가 올라간 시각
  const foot = Object.assign(document.createElement('p'), { className: 'ver', textContent: `판 ${stamp(mine)}` });
  const bar = Object.assign(document.createElement('div'), { className: 'newver', hidden: true });
  bar.innerHTML = '<span></span><button type="button">새로 고침</button>';
  bar.querySelector('button').onclick = update;
  document.body.append(foot);
  document.body.prepend(bar);
  const check = async () => {
    let lm;
    try { lm = (await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' })).headers.get('last-modified'); } catch { return; }
    const srv = lm && new Date(lm);
    if (!srv || srv - mine < 1000) return;
    bar.querySelector('span').textContent = `새 판(${stamp(srv)})이 있습니다.`;
    bar.hidden = false;
  };
  check();
  document.addEventListener('visibilitychange', () => document.hidden || check()); // 오래 열어 둔 탭으로 돌아올 때도
}

// 이 페이지가 쓰는 파일(html, js, css, 라이브러리 빼고)을 새로 받아 브라우저 보관본을 바꾼 뒤 다시 열기
async function update() {
  const files = new Set([location.pathname, ...performance.getEntriesByType('resource').map(e => e.name)
    .filter(u => u.startsWith(location.origin) && !u.includes('/vendor/') && /\.(js|css|html)(\?|$)/.test(u))]);
  await Promise.all([...files].map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
  location.reload();
}
