import { parseIBData, appUrl, stripId, num, normDate, VITALS, vitalRecs, monthAvg } from './lib.js';
import { readQR, readFrame, readNative, readZX, loadZX, hasNative, loadJsQR } from './qr.js';
import { APP as DEFAULT } from './config.js';
import { watchVersion } from './ver.js';
watchVersion(); // 아래쪽 판번호, 새 판이면 위쪽 새로 고침 버튼

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
// 안내: 문장마다 한 줄 (한글 문장이 중간에서 끊겨 이어지지 않게)
const sentences = t => String(t || '').split(/(?<=[.!?])\s+(?=\S)/).filter(Boolean);
const lines = list => list.map(x => `<span class="s">${esc(x)}</span>`).join('');
const msg = t => ($('#msg').innerHTML = lines(sentences(t)));

// 주소 # 뒤: 예전 꼴 '<웹앱번호>' 또는 개인 링크 'app=<웹앱번호>&id=<사번>&k=<개인 코드>'. 웹앱번호가 없으면 config.js 의 기본 서버
const H = location.hash.slice(1), P = new URLSearchParams(H.includes('=') ? H : '');
const SPEC = H.includes('=') ? P.get('app') || '' : H;
const APP = appUrl(SPEC || DEFAULT);
const STORE = 'inbody-login';
let cred = null, me = null; // cred: { id, k }, me: 서버가 알려 준 이름, 항목, 사진 필수 여부
if (P.get('id') && P.get('k')) {
  cred = { id: P.get('id'), k: P.get('k') };
  history.replaceState(null, '', location.pathname + location.search + (SPEC ? '#' + SPEC : '')); // 주소창, 화면 캡처에 코드가 남지 않게
} else {
  try { const c = JSON.parse(localStorage.getItem(STORE)); if (c?.app === APP) cred = { id: c.id, k: c.k }; } catch {}
}
addEventListener('hashchange', () => location.reload()); // 다른 링크를 붙여 열면 다시 읽게

async function call(op, body = {}) {
  let j;
  try { j = await (await fetch(APP, { method: 'POST', body: JSON.stringify({ op, ...cred, ...body }) })).json(); } // text/plain 이라 미리 묻기(preflight) 없이 감
  catch { throw Object.assign(new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.'), { net: true }); } // 연결 문제(서버가 거절한 것이 아님)
  if (!j?.ok) throw new Error(j?.error || '알 수 없는 오류');
  return j;
}

// ---- 시작: 서버를 기다리지 않고 화면부터. 로그인 칸은 바로, 이 기기에 저장해 둔 내 정보가 있으면 그 화면을 바로 그리고 서버 확인은 뒤에서
const CACHE = 'inbody-me'; // 서버가 알려 준 내 정보(이름, 항목, 동의 여부). 로그인 확인은 매번 서버가 다시 함
const OLD = '제출 서버가 예전 판입니다. 담당자에게 제출 서버 코드를 새로 붙여 넣어 달라고 알려 주세요.';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // 라이브러리, 글꼴 보관
(() => {
  if (!APP) return msg('제출 서버가 연결되지 않은 주소입니다. 담당자가 보내 준 주소로 다시 열어 주세요.');
  if (!cred) {
    $('#login').hidden = false;
    return isOld().then(old => old && (($('#login').hidden = true), msg(OLD)));
  }
  try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c?.app === APP && c.id === cred.id && c.me) { me = c.me; enter(); } } catch {}
  login(!!me);
})();

// 서버가 예전 판(ver 2 아님)인지. 연결이 안 되면 false (그 안내는 로그인 시도 때)
async function isOld() {
  try { const j = await (await fetch(APP)).json(); return !!j?.ok && j.ver !== 2; } catch { return false; }
}
const forget = () => { try { localStorage.removeItem(STORE); localStorage.removeItem(CACHE); } catch {} };

// 서버에 로그인 확인. quiet: 저장해 둔 화면이 이미 떠 있음(바뀐 것이 있을 때만 다시 그림)
async function login(quiet = false) {
  if (!quiet) msg('확인하는 중...');
  let fresh;
  try {
    fresh = await call('me');
  } catch (e) {
    if (e.net) { // 연결 문제: 기억한 로그인은 그대로 두고 안내만 (저장해 둔 화면이 떠 있으면 그대로)
      if (!quiet) $('#login').hidden = false;
      return msg(e.message);
    }
    forget();
    const old = await isOld();
    me = null;
    for (const el of [$('#tabs'), $('#agreeBox'), $('#done'), ...document.querySelectorAll('main section')]) el.hidden = true;
    $('#login').hidden = old;
    return msg(old ? OLD : e.message);
  }
  const key = x => JSON.stringify([x?.items, x?.photo, x?.keep, x?.agreed]);
  const changed = !quiet || key(me) !== key(fresh);
  me = fresh;
  try { localStorage.setItem(STORE, JSON.stringify({ app: APP, ...cred })); localStorage.setItem(CACHE, JSON.stringify({ app: APP, id: cred.id, me })); } catch {} // 이 기기에서 다음에 바로
  $('#who').textContent = `${me.name} (${me.id})`;
  if (changed) enter();
}

// 로그인된 화면: 동의 전이면 동의, 아니면 항목 탭
function enter() {
  msg('');
  $('#login').hidden = true;
  $('#who').textContent = `${me.name} (${me.id})`;
  $('#logout').hidden = false;
  if (me.agreed) { $('#agreeBox').hidden = true; return start(); }
  for (const el of [$('#tabs'), $('#done'), ...document.querySelectorAll('main section')]) el.hidden = true;
  // 동의: 항목 이름과 보유 기간은 서버(담당자 코드)에서
  const what = Object.entries(me.items).map(([t, fs]) => { const l = fs.map(f => f[0].replace(/\(.*\)$/, '')); return l.join() === t ? t : `${t}(${l.join(', ')})`; }).join(', ');
  const keep = me.keep || '(담당자가 아직 정하지 않음)';
  const why = '목적: 건강 관리 기록, 집계와 본인 조회';
  $('#a1').innerHTML = lines(['수집 항목: 사번, 이름, 측정일, 결과 사진(인바디 결과지의 회원번호처럼 다른 정보가 보일 수 있음)', why, `보유 기간: ${keep}`, '보관: 담당자의 구글 드라이브, 시트(구글 해외 서버)']);
  $('#a2').innerHTML = lines([`처리 항목: ${what}`, why, `보유 기간: ${keep}`]);
  $('#agreeBox').hidden = false;
  if (!me.keep) msg('담당자가 보유 기간을 아직 정하지 않아 지금은 시작할 수 없습니다.');
}

$('#l-go').onclick = e => {
  e.preventDefault();
  cred = { id: $('#l-id').value.trim(), k: $('#l-k').value.trim().toLowerCase() };
  if (!cred.id || !cred.k) return msg('사번과 개인 코드를 넣어 주세요.');
  login();
};
$('#logout').onclick = e => {
  e.preventDefault();
  forget();
  location.reload(); // 주소의 코드는 처음에 지웠으므로 다시 열면 로그인 화면
};

const agreeOk = () => ($('#a-go').disabled = !(me?.keep && $('#agree1').checked && $('#agree2').checked));
$('#agree1').onchange = $('#agree2').onchange = agreeOk;
$('#a-go').onclick = async () => {
  $('#a-go').disabled = true;
  try {
    await call('agree', { agree1: true, agree2: true });
    me.agreed = true;
    try { localStorage.setItem(CACHE, JSON.stringify({ app: APP, id: cred.id, me })); } catch {}
    enter();
  } catch (e) { msg(e.message); agreeOk(); }
};

// ---- 항목 탭: 인바디(QR)는 화면에 있고, 나머지는 서버 항목 정의로 만든다
const HINT = { 걸음수: '휴대폰 걸음수 앱에서 그날 화면을 캡처해 올려 주세요.', 혈압: '혈압계 화면이 보이게 찍어 주세요.', 혈당: '혈당계 화면이 보이게 찍어 주세요.' };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let cur = '';

function start() {
  const names = [...Object.keys(me.items), '내 기록'];
  $('#tabs').innerHTML = names.map(n => `<button type="button" data-tab="${esc(n)}">${esc(n)}</button>`).join('');
  $('#tabs').hidden = false;
  $('#forms').innerHTML = Object.entries(me.items).filter(([t]) => t !== '인바디').map(([t, fields]) => `
    <section data-tab="${esc(t)}" class="item" hidden><article>
      <h2>${esc(t)}</h2>
      <p class="note">${lines([HINT[t] || '측정 화면이나 결과 사진을 올려 주세요.', '담당자가 사진과 대조합니다.'])}</p>
      <label>${t === '걸음수' ? '날짜' : '측정일'}<input type="date" data-k="date" value="${today()}"></label>
      ${fields.map((f, i) => Array.isArray(f[1])
        ? `<label>${esc(f[0])}<select data-i="${i}"><option value="">고르세요</option>${f[1].map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`
        : `<label>${esc(f[0])}${f[3] ? ' (선택)' : ''}<input data-i="${i}" inputmode="${f[1] % 1 || f[2] <= 100 ? 'decimal' : 'numeric'}" placeholder="${esc(f[1])} ~ ${esc(f[2])}"></label>`).join('')}
      <label class="pick outline" role="button">사진 찍기 / 고르기${me.photo[t] ? ' (필수)' : ' (선택)'}<input type="file" data-k="photo" accept="image/*" hidden></label>
      <img class="thumb" alt="제출할 사진" hidden>
      <button class="go" disabled>제출</button>
    </article></section>`).join('');
  document.querySelectorAll('#forms section').forEach(itemForm);
  $('#tabs').onclick = e => e.target.dataset.tab && show(e.target.dataset.tab);
  show(names[0]);
}

function show(tab) {
  cur = tab;
  stopCam();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('main section').forEach(s => (s.hidden = s.dataset.tab !== tab));
  $('#done').hidden = true;
  msg('');
  if (tab === '내 기록') mine();
}

// 값 칸 검사: 고르는 값은 골라야, 숫자는 범위 안, 선택 칸은 비워도 됨. '-' 는 아직 안 넣음(안내 없이 막기만)
function check(f, v) {
  if (Array.isArray(f[1])) return v ? '' : '-';
  if (v === '') return f[3] ? '' : '-';
  const x = num(v);
  return x != null && x >= f[1] && x <= f[2] ? '' : `${f[0]}: ${f[1]} ~ ${f[2]} 사이로 넣어 주세요.`;
}

function itemForm(sec) {
  const t = sec.dataset.tab, fields = me.items[t], go = sec.querySelector('.go'), img = sec.querySelector('.thumb');
  let pic = null;
  const inputs = () => fields.map((_, i) => sec.querySelector(`[data-i="${i}"]`));
  const update = () => {
    const bad = inputs().map((el, i) => check(fields[i], el.value.trim()));
    inputs().forEach((el, i) => (bad[i] && bad[i] !== '-' ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid')));
    msg(bad.find(b => b && b !== '-') || '');
    go.disabled = bad.some(Boolean) || !sec.querySelector('[data-k="date"]').value || (me.photo[t] && !pic);
  };
  sec.addEventListener('input', update);
  sec.addEventListener('change', update);
  sec.querySelector('[data-k="photo"]').onchange = e => {
    pic = e.target.files[0] || null;
    if (pic) { URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(pic); }
    img.hidden = !pic;
    update();
  };
  go.onclick = () => send(go, async () => ({
    item: t,
    date: sec.querySelector('[data-k="date"]').value,
    vals: inputs().map((el, i) => (Array.isArray(fields[i][1]) || el.value.trim() === '' ? el.value.trim() : num(el.value))),
    photo: pic ? await jpeg64(pic, 1280) : '',
  }), () => {
    inputs().forEach(el => (el.value = ''));
    sec.querySelector('[data-k="photo"]').value = ''; pic = null; img.hidden = true;
    update();
  });
}

// 보내기 공통: 성공하면 '제출되었습니다', 실패하면 안내하고 그대로(다시 누를 수 있음)
async function send(go, body, reset) {
  go.disabled = true; go.textContent = '보내는 중...';
  try {
    let b;
    try { b = await body(); } catch { throw new Error('사진을 열 수 없습니다. 다른 사진(JPG)으로 골라 주세요.'); }
    try { await call('add', b); } catch (e) { throw new Error('제출하지 못했습니다: ' + e.message); }
    reset();
    document.querySelector(`section[data-tab="${cur}"]`).hidden = true;
    $('#done').hidden = false; msg('');
    $('#done').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    msg(e.message);
    go.disabled = false;
  } finally {
    go.textContent = '제출';
  }
}
$('#again').onclick = () => { show(cur); scrollTo({ top: 0, behavior: 'smooth' }); };

// ---- 내 기록: 서버가 내 사번 줄만 돌려줌. 최근 것이 위. 걸음수는 달마다 합계, 혈압, 혈당은 달마다 평균, 낱낱의 기록은 접어 둠
async function mine() {
  const box = $('#mine');
  box.innerHTML = '<article><p class="note">불러오는 중...</p></article>';
  let rows;
  try { rows = (await call('mine')).rows; } catch (e) { box.innerHTML = ''; return msg(e.message); }
  if (cur !== '내 기록') return;
  const card = (t, n, inner) => `<article><h2>${esc(t)}<small>${esc(n)}</small></h2><div class="overflow-auto">${inner}</div></article>`;
  const th = h => esc(h).replace(/\(([^)]*)\)$/, '<small class="u">($1)</small>'); // 단위는 아랫줄에 (좁은 화면에서 '(%' / ')' 로 끊기지 않게)
  const table = (head, body) => `<table><tr>${head.map(h => `<th>${th(h)}</th>`).join('')}</tr>${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
  const html = Object.entries(me.items).map(([t, fields]) => {
    const list = (rows[t] || []).map(r => [normDate(r[0]), ...r.slice(1)]).sort((a, b) => b[0].localeCompare(a[0]));
    if (!list.length) return '';
    const all = table([t === '걸음수' ? '날짜' : '측정일', ...fields.map(f => f[0])], list.map(r => [r[0].slice(0, 10), ...r.slice(1)])); // 화면이 좁아 날짜만
    const more = `<details class="more"><summary>전체 기록 보기</summary>${all}</details>`;
    if (t === '걸음수') {
      const m = new Map();
      for (const [d, n] of list) { const k = d.slice(0, 7), o = m.get(k) || { sum: 0, days: new Set() }; o.sum += num(String(n).replace(/,/g, '')) || 0; o.days.add(d.slice(0, 10)); m.set(k, o); }
      return card('걸음수', `${list.length}번`, table(['달', '걸음수 합계', '기록한 날'], [...m].map(([k, o]) => [k, o.sum.toLocaleString(), `${o.days.size}일`])) + more);
    }
    if (VITALS[t]) {
      const ms = monthAvg(vitalRecs([['사번', '이름', '측정일', ...fields.map(f => f[0])], ...list.map(r => ['', '나', ...r])], t), VITALS[t]).reverse();
      const keep = VITALS[t].map((_, i) => ms.some(o => o.avg[i] != null)); // 한 번도 안 넣은 칸(맥박, 그 밖)은 뺌
      const head = ['달', '횟수', ...VITALS[t].filter((_, i) => keep[i]).map(c => `${c.replace(/\(.*\)$/, '')} 평균`)];
      return card(t, `${list.length}번`, table(head, ms.map(o => [o.month, `${o.n}번`, ...o.avg.filter((_, i) => keep[i])])) + more);
    }
    return card(t, `${list.length}번`, all);
  }).join('');
  box.innerHTML = html || '<article><p class="note">아직 제출한 기록이 없습니다.</p></article>';
}

// ---- 인바디: 카메라로 비추기, 사진에서 QR, 직접 입력
const NOTQR = '인바디 270 결과지의 QR이 아닙니다.';
let v = null, pic = null, qrText = '', manual = false, fails = 0;
$('#camBtn').hidden = !navigator.mediaDevices?.getUserMedia; // https 가 아니거나 아주 옛 브라우저는 사진만

function setThumb(blob) {
  URL.revokeObjectURL($('#thumb').src);
  $('#thumb').src = URL.createObjectURL(blob);
  $('#thumb').hidden = false;
}

// 읽은 값 보여 주기 (카메라, 사진 둘 다). blob 은 함께 보낼 결과지 사진
function shown(got, blob, text) {
  v = got; pic = blob; qrText = stripId(text); manual = false;
  setThumb(blob);
  $('#v-date').textContent = v.date;
  $('#v-pbf').textContent = `${v.pbf} %`;
  $('#v-smm').textContent = `${v.smm} kg`;
  $('#v-score').textContent = `${v.score} 점`;
  $('#vals').hidden = false; $('#mform').hidden = true; $('#done').hidden = true; $('#card').hidden = false;
  if (!v.ok) fail('값이 이상합니다. 제출하지 말고 담당자에게 결과지를 보여 주세요.');
  else msg('');
  update();
  $('#card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 카메라: 장면마다 QR을 찾다가 읽히면 멈춤
let stream = null, timer = 0;
$('#camBtn').onclick = async () => {
  if (stream) return; // 이미 켜져 있음
  $('#card').hidden = true; $('#done').hidden = true;
  v = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch {
    return msg('카메라를 열 수 없습니다(권한을 거부했거나 이 앱 안에서는 안 됨). 아래 "결과지 사진 찍기 / 고르기"로 해 주세요.');
  }
  const video = $('#video');
  video.srcObject = stream;
  $('#cam').hidden = false;
  $('#camBtn').hidden = true;
  msg('');
  try { await video.play(); } catch {}
  const native = await hasNative();
  if (!native) loadZX(); // 내장 인식이 없으면(아이폰 등) ZXing을 미리 불러 둠
  try { await loadJsQR(); } catch (e) { stopCam(); return msg(e.message); }
  let n = 0, since = Date.now();
  const tick = async () => {
    if (!stream) return;
    if (video.readyState >= 2 && video.videoWidth) {
      // 내장 인식(안드로이드)이 있으면 그것 + jsQR, 없으면(아이폰) ZXing과 jsQR을 번갈아
      const W = video.videoWidth, H = video.videoHeight;
      const text = native ? (await readNative(video)) ?? readFrame(video, W, H, n) : (n % 2 ? await readZX(video, W, H, 1280) : null) ?? readFrame(video, W, H, n);
      n++;
      if (!stream) return;
      const got = text && parseIBData(text);
      if (got) {
        const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
        c.getContext('2d').drawImage(video, 0, 0);
        stopCam();
        navigator.vibrate?.(80);
        return c.toBlob(b => shown(got, b, text), 'image/jpeg', 0.85);
      }
      if (text) msg(NOTQR);
    }
    if (Date.now() - since > 15000) { // 15초마다 실패 1번 (3번이면 직접 입력 버튼이 커짐)
      since = Date.now();
      fail('아직 못 읽었습니다. QR을 네모 안에 크게, 흔들리지 않게, 빛이 반사되지 않게 비춰 주세요. 안 되면 아래 사진 찍기로 해 보세요.');
    }
    timer = setTimeout(tick, 80);
  };
  tick();
};

function stopCam() {
  clearTimeout(timer);
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  $('#video').srcObject = null;
  $('#cam').hidden = true;
  $('#camBtn').hidden = !navigator.mediaDevices?.getUserMedia;
}
$('#camClose').onclick = stopCam;
addEventListener('pagehide', stopCam);
document.addEventListener('visibilitychange', () => document.hidden && stopCam()); // 다른 앱으로 가면 카메라 끔

// 사진 찍기 / 고르기
$('#photo').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  stopCam();
  $('#card').hidden = true; $('#done').hidden = true;
  v = null;
  msg('읽는 중...');
  let got, text;
  try {
    text = await readQR(f);
    got = text && parseIBData(text);
    if (!got) return fail(text ? NOTQR : 'QR을 못 읽었습니다. QR만 화면 가득 나오게 가까이, 흔들림과 빛 반사 없이 다시 찍어 주세요.');
  } catch {
    return fail('사진을 열 수 없습니다. 아이폰은 사진 보관함에서 고르면 JPG로 바뀌어 열립니다.');
  }
  shown(got, f, text);
};

// 3번 실패하면 직접 입력 링크를 크게
function fail(text) {
  fails++;
  if (fails >= 3) {
    $('#manual').classList.add('strong');
    text += ' 계속 안 되면 아래 버튼으로 직접 입력해 제출하세요(결과지 사진 필요).';
  }
  msg(text);
}

// 직접 입력: 값 칸과 결과지 사진(필수)
$('#manual').onclick = e => {
  e.preventDefault();
  stopCam();
  manual = true; v = null; qrText = ''; pic = null;
  $('#mphoto').value = '';
  $('#thumb').hidden = true; $('#vals').hidden = true; $('#mform').hidden = false; $('#done').hidden = true; $('#card').hidden = false;
  if (!$('#m-date').value) $('#m-date').value = today();
  msg('');
  update();
  $('#card').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
$('#mphoto').onchange = e => {
  pic = e.target.files[0] || null;
  if (pic) setThumb(pic); else $('#thumb').hidden = true;
  update();
};
const mvals = () => ({ date: $('#m-date').value, pbf: num($('#m-pbf').value), smm: num($('#m-smm').value), score: num($('#m-score').value) });

function update() {
  const m = mvals();
  $('#go').disabled = !(manual ? pic && m.date && m.pbf > 0 && m.smm > 0 && m.score > 0 : v?.ok);
}
for (const id of ['#m-date', '#m-pbf', '#m-smm', '#m-score']) $(id).addEventListener('input', update);

// 사진을 max px 이하 JPEG 로 줄여 base64 로
async function jpeg64(blob, max) {
  const url = URL.createObjectURL(blob), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, max / Math.max(W, H));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(W * k), height: Math.round(H * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

// 인바디 제출: 값, 결과지 사진, 회원번호 지운 QR 글자
$('#go').onclick = () => send($('#go'), async () => {
  const x = manual ? mvals() : v;
  return { item: '인바디', date: x.date, vals: [x.pbf, x.smm, x.score], how: manual ? '직접 입력' : 'QR', qr: manual ? '' : qrText, photo: await jpeg64(pic, 1600) };
}, () => {
  v = null; pic = null; qrText = ''; manual = false;
  for (const id of ['#m-pbf', '#m-smm', '#m-score', '#mphoto']) $(id).value = '';
  $('#card').hidden = true; $('#thumb').hidden = true;
  update();
});
