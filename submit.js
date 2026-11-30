import { parseIBData, appUrl, stripId, num } from './lib.js';
import { readQR, readFrame, readNative, readZX, loadZX, hasNative } from './qr.js';
import { APP as DEFAULT } from './config.js';

const $ = s => document.querySelector(s);
// 제출 서버: 주소 # 뒤의 짧은 표시(웹 앱 번호), 없으면 config.js 의 기본 서버
const APP = appUrl(location.hash.slice(1) || DEFAULT);
const ready = !!APP;
const msg = t => ($('#msg').textContent = t);
const NOAPP = '제출 서버가 연결되지 않은 주소입니다. 담당자가 보내 준 주소로 다시 열어 주세요.';
const NOTQR = '인바디 270 결과지의 QR 이 아닙니다.';
let v = null, pic = null, qrText = '', manual = false, fails = 0;

try { $('#name').value = localStorage.getItem('inbody-name') || ''; } catch {} // 다음에 또 넣지 않게 이 기기에만
if (!ready) msg(NOAPP);
$('#manual').hidden = !ready;
$('#camBtn').hidden = !navigator.mediaDevices?.getUserMedia; // https 가 아니거나 아주 옛 브라우저는 사진만
addEventListener('hashchange', () => location.reload()); // 주소의 # 만 바뀌어도 다시 읽게

// 서버 연결 확인 + 동의 문구의 보유 기간 (담당자가 코드에서 정한 값)
if (ready) fetch(APP).then(r => r.json()).then(j => {
  if (j?.keep) document.querySelectorAll('.keep').forEach(e => (e.textContent = String(j.keep).slice(0, 100)));
}).catch(() => msg('제출 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고, 계속 안 되면 담당자에게 알려 주세요.'));

function setThumb(blob) {
  URL.revokeObjectURL($('#thumb').src);
  $('#thumb').src = URL.createObjectURL(blob);
  $('#thumb').hidden = false;
}

// 읽은 값 보여 주기 (카메라, 사진 둘 다). blob 은 함께 보낼 결과지 사진
function show(got, blob, text) {
  v = got; pic = blob; qrText = stripId(text); manual = false;
  setThumb(blob);
  $('#v-date').textContent = v.date;
  $('#v-pbf').textContent = `${v.pbf} %`;
  $('#v-smm').textContent = `${v.smm} kg`;
  $('#v-score').textContent = `${v.score} 점`;
  $('#vals').hidden = false; $('#mform').hidden = true; $('#done').hidden = true; $('#card').hidden = false;
  if (!v.ok) fail('값이 이상합니다. 제출하지 말고 담당자에게 결과지를 보여 주세요.');
  else msg(ready ? '' : NOAPP);
  update();
  $('#card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- 카메라로 비추기: 장면마다 QR 을 찾다가 읽히면 멈춤
let stream = null, timer = 0;
$('#camBtn').onclick = async () => {
  if (stream) return; // 이미 켜져 있음
  $('#card').hidden = true; $('#done').hidden = true;
  v = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch {
    return msg('카메라를 열 수 없습니다(권한을 거부했거나 이 앱 안에서는 안 됨). 아래 "결과지 사진 찍기 / 고르기" 로 해 주세요.');
  }
  const video = $('#video');
  video.srcObject = stream;
  $('#cam').hidden = false;
  $('#camBtn').hidden = true;
  msg('');
  try { await video.play(); } catch {}
  const native = await hasNative();
  if (!native) loadZX(); // 내장 인식이 없으면(아이폰 등) ZXing 을 미리 불러 둠
  let n = 0, since = Date.now();
  const tick = async () => {
    if (!stream) return;
    if (video.readyState >= 2 && video.videoWidth) {
      // 내장 인식(안드로이드)이 있으면 그것 + jsQR, 없으면(아이폰) ZXing 과 jsQR 을 번갈아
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
        return c.toBlob(b => show(got, b, text), 'image/jpeg', 0.85);
      }
      if (text) msg(NOTQR);
    }
    if (Date.now() - since > 15000) { // 15초마다 실패 1번 (3번이면 직접 입력 버튼이 커짐)
      since = Date.now();
      fail('아직 못 읽었습니다. QR 을 네모 안에 크게, 흔들리지 않게, 빛이 반사되지 않게 비춰 주세요. 안 되면 아래 사진 찍기로 해 보세요.');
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

// ---- 사진 찍기 / 고르기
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
    if (!got) return fail(text ? NOTQR : 'QR 을 못 읽었습니다. QR 만 화면 가득 나오게 가까이, 흔들림과 빛 반사 없이 다시 찍어 주세요.');
  } catch {
    return fail('사진을 열 수 없습니다. 아이폰은 사진 보관함에서 고르면 JPG 로 바뀌어 열립니다.');
  }
  show(got, f, text);
};

// 3번 실패하면 직접 입력 링크를 크게 (카메라가 안 되는 경우는 처음부터 작은 링크로)
function fail(text) {
  fails++;
  if (fails >= 3 && ready) {
    $('#manual').classList.add('strong');
    text += ' 계속 안 되면 아래 버튼으로 직접 입력해 제출하세요(결과지 사진 필요).';
  }
  msg(text);
}

// ---- 직접 입력: 값 칸과 결과지 사진(필수)
$('#manual').onclick = e => {
  e.preventDefault();
  stopCam();
  manual = true; v = null; qrText = ''; pic = null;
  $('#mphoto').value = '';
  $('#thumb').hidden = true; $('#vals').hidden = true; $('#mform').hidden = false; $('#done').hidden = true; $('#card').hidden = false;
  if (!$('#m-date').value) $('#m-date').value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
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
  const name = $('#name').value.trim();
  try { localStorage.setItem('inbody-name', name); } catch {}
  const m = mvals();
  const vals = manual ? !!(pic && m.date && m.pbf > 0 && m.smm > 0 && m.score > 0) : !!v?.ok;
  $('#go').disabled = !(ready && vals && name && $('#agree1').checked && $('#agree2').checked);
}
for (const id of ['#name', '#m-date', '#m-pbf', '#m-smm', '#m-score']) $(id).addEventListener('input', update);
for (const id of ['#agree1', '#agree2']) $(id).addEventListener('change', update);

// 사진을 1600px 이하 JPEG 로 줄여 base64 로
async function jpeg64(blob, max = 1600) {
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

// ---- 제출: 담당자의 웹 앱으로 값, 사진, 회원번호 지운 QR 글자를 보냄
$('#go').onclick = async () => {
  const go = $('#go');
  go.disabled = true; go.textContent = '보내는 중...';
  try {
    const vals = manual ? mvals() : { date: v.date, pbf: v.pbf, smm: v.smm, score: v.score };
    let photo;
    try { photo = await jpeg64(pic); } catch { throw new Error('사진을 열 수 없습니다. 다른 사진(JPG)으로 골라 주세요.'); }
    const body = { ...vals, name: $('#name').value.trim(), how: manual ? '직접 입력' : 'QR', qr: manual ? '' : qrText, photo, agree1: true, agree2: true };
    let j;
    try { j = await (await fetch(APP, { method: 'POST', body: JSON.stringify(body) })).json(); } // text/plain 이라 미리 묻기(preflight) 없이 감
    catch { throw new Error('제출하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }
    if (!j?.ok) throw new Error('제출하지 못했습니다: ' + (j?.error || '알 수 없는 오류'));
    $('#card').hidden = true; $('#done').hidden = false; msg('');
    $('#done').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    msg(e.message);
  } finally {
    go.textContent = '제출';
    update();
  }
};

$('#again').onclick = () => {
  v = null; pic = null; qrText = ''; manual = false;
  for (const id of ['#agree1', '#agree2']) $(id).checked = false;
  for (const id of ['#m-pbf', '#m-smm', '#m-score', '#mphoto']) $(id).value = '';
  $('#done').hidden = true; $('#card').hidden = true; $('#thumb').hidden = true;
  scrollTo({ top: 0, behavior: 'smooth' });
};
