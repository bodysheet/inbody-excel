import { parseIBData, formReady, formLink, formSpec } from './lib.js';
import { readQR, readFrame, readNative, readZX, loadZX, hasNative } from './qr.js';
import { FORM as DEFAULT } from './config.js';

const $ = s => document.querySelector(s);
// 설문: 주소 # 뒤의 짧은 표시(설문번호.칸번호...), 예전 긴 주소(#f=사전 입력 링크), 없으면 config.js 의 기본 설문
const hash = location.hash.slice(1);
let FORM = '';
try { FORM = /^f=/.test(hash) ? decodeURIComponent((/^f=([^&]*)/.exec(hash) || [])[1]) : formSpec(hash || DEFAULT); } catch {} // 깨진 주소면 안내만
const ready = formReady(FORM);
const msg = t => ($('#msg').textContent = t);
const NOFORM = '설문이 연결되지 않은 주소입니다. 담당자가 보내 준 주소로 다시 열어 주세요.';
const NOTQR = '인바디 270 결과지의 QR 이 아닙니다.';
let v = null, fails = 0;

try { $('#name').value = localStorage.getItem('inbody-name') || ''; } catch {} // 다음에 또 넣지 않게 이 기기에만
if (!ready) msg(NOFORM);
$('#manual').hidden = !ready;
$('#camBtn').hidden = !navigator.mediaDevices?.getUserMedia; // https 가 아니거나 아주 옛 브라우저는 사진만
addEventListener('hashchange', () => location.reload()); // 주소의 # 만 바뀌어도 다시 읽게

// 읽은 값 보여 주기 (카메라, 사진 둘 다). pic 은 확인용 그림(Blob)
function show(got, pic) {
  v = got;
  URL.revokeObjectURL($('#thumb').src);
  $('#thumb').src = URL.createObjectURL(pic);
  $('#v-date').textContent = v.date;
  $('#v-pbf').textContent = `${v.pbf} %`;
  $('#v-smm').textContent = `${v.smm} kg`;
  $('#v-score').textContent = `${v.score} 점`;
  $('#card').hidden = false;
  if (!v.ok) fail('값이 이상합니다. 보내지 말고 담당자에게 결과지를 보여 주세요.');
  else msg(ready ? '' : NOFORM);
  update();
  $('#card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- 카메라로 비추기: 장면마다 QR 을 찾다가 읽히면 멈춤
let stream = null, timer = 0;
$('#camBtn').onclick = async () => {
  if (stream) return; // 이미 켜져 있음
  $('#card').hidden = true;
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
        const c = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
        c.getContext('2d').drawImage(video, 0, 0);
        stopCam();
        navigator.vibrate?.(80);
        return c.toBlob(b => show(got, b), 'image/jpeg', 0.8);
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
  $('#card').hidden = true;
  v = null;
  msg('읽는 중...');
  let got;
  try {
    const text = await readQR(f);
    got = text && parseIBData(text);
    if (!got) return fail(text ? NOTQR : 'QR 을 못 읽었습니다. QR 만 화면 가득 나오게 가까이, 흔들림과 빛 반사 없이 다시 찍어 주세요.');
  } catch {
    return fail('사진을 열 수 없습니다. 아이폰은 사진 보관함에서 고르면 JPG 로 바뀌어 열립니다.');
  }
  show(got, f);
};

// 3번 실패하면 직접 입력 링크를 크게 (카메라가 안 되는 경우는 처음부터 작은 링크로)
function fail(text) {
  fails++;
  if (fails >= 3 && ready) {
    $('#manual').classList.add('strong');
    text += ' 계속 안 되면 아래 버튼으로 설문에 직접 입력해 제출하세요.';
  }
  msg(text);
}

// 빈 설문 열기: 자리 표시 글자(이름, 측정일 등)가 칸에 남지 않게 값을 비우고, 이 기기에 기억된 이름만 넣음
$('#manual').onclick = e => {
  e.preventDefault();
  stopCam();
  location.href = formLink(FORM, { name: $('#name').value.trim(), date: '', pbf: '', smm: '', score: '', how: '직접 입력' });
};

function update() {
  const name = $('#name').value.trim();
  try { localStorage.setItem('inbody-name', name); } catch {}
  $('#go').disabled = !(ready && v?.ok && name);
}
$('#name').oninput = update;

// 값이 채워진 구글 설문으로 이동 (동의 체크와 제출은 설문에서)
$('#go').onclick = () => { location.href = formLink(FORM, { ...v, name: $('#name').value.trim(), how: 'QR' }); };
