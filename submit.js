import { parseIBData, formReady, formLink, formSpec } from './lib.js';
import { readQR } from './qr.js';
import { FORM as DEFAULT } from './config.js';

const $ = s => document.querySelector(s);
// 설문: 주소 # 뒤의 짧은 표시(설문번호.칸번호...), 예전 긴 주소(#f=사전 입력 링크), 없으면 config.js 의 기본 설문
const hash = location.hash.slice(1);
let FORM = '';
try { FORM = /^f=/.test(hash) ? decodeURIComponent((/^f=([^&]*)/.exec(hash) || [])[1]) : formSpec(hash || DEFAULT); } catch {} // 깨진 주소면 안내만
const ready = formReady(FORM);
const msg = t => ($('#msg').textContent = t);
const NOFORM = '설문이 연결되지 않은 주소입니다. 담당자가 보내 준 주소로 다시 열어 주세요.';
let v = null, fails = 0;

try { $('#name').value = localStorage.getItem('inbody-name') || ''; } catch {} // 다음에 또 넣지 않게 이 기기에만
if (!ready) msg(NOFORM);
$('#manual').hidden = !ready;
addEventListener('hashchange', () => location.reload()); // 주소의 #f= 만 바뀌어도 다시 읽게

$('#photo').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  $('#card').hidden = true;
  v = null;
  msg('읽는 중...');
  try {
    const text = await readQR(f);
    v = text && parseIBData(text);
    if (!v) return fail(text ? '인바디 270 결과지의 QR 이 아닙니다.' : 'QR 을 못 읽었습니다. QR 만 화면 가득 나오게 가까이, 흔들림과 빛 반사 없이 다시 찍어 주세요.');
  } catch {
    return fail('사진을 열 수 없습니다. 아이폰은 사진 보관함에서 고르면 JPG 로 바뀌어 열립니다.');
  }
  URL.revokeObjectURL($('#thumb').src);
  $('#thumb').src = URL.createObjectURL(f);
  $('#v-date').textContent = v.date;
  $('#v-pbf').textContent = `${v.pbf} %`;
  $('#v-smm').textContent = `${v.smm} kg`;
  $('#v-score').textContent = `${v.score} 점`;
  $('#card').hidden = false;
  if (!v.ok) fail('값이 이상합니다. 보내지 말고 담당자에게 결과지를 보여 주세요.');
  else msg(ready ? '' : NOFORM);
  update();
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
