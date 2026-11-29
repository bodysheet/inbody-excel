import { parseIBData, formReady, formLink } from './lib.js';
import { readQR } from './qr.js';
// 설문 주소는 제출 페이지 주소의 #f= 뒤에 (설문 만들기 코드가 만들어 줌)

const $ = s => document.querySelector(s);
let FORM = '';
try { FORM = decodeURIComponent((/[#&]f=([^&]*)/.exec(location.hash) || [])[1] || ''); } catch {} // 주소가 깨졌으면 안내만
const ready = formReady(FORM);
const msg = t => ($('#msg').textContent = t);
const NOFORM = '설문이 연결되지 않은 주소입니다. 담당자가 보내 준 주소로 다시 열어 주세요.';
let v = null;

try { $('#name').value = localStorage.getItem('inbody-name') || ''; } catch {} // 다음에 또 넣지 않게 이 기기에만
if (!ready) msg(NOFORM);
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
    if (!v) return msg(text ? '인바디 270 결과지의 QR 이 아닙니다.' : 'QR 을 못 읽었습니다. 결과지 오른쪽 QR 이 크고 또렷하게 나오게 다시 찍어 주세요.');
  } catch {
    return msg('사진을 열 수 없습니다. 아이폰은 사진 보관함에서 고르면 JPG 로 바뀌어 열립니다.');
  }
  URL.revokeObjectURL($('#thumb').src);
  $('#thumb').src = URL.createObjectURL(f);
  $('#v-date').textContent = v.date;
  $('#v-pbf').textContent = `${v.pbf} %`;
  $('#v-smm').textContent = `${v.smm} kg`;
  $('#v-score').textContent = `${v.score} 점`;
  $('#card').hidden = false;
  msg(!v.ok ? '값이 이상합니다. 보내지 말고 담당자에게 결과지를 보여 주세요.' : ready ? '' : NOFORM);
  update();
};

function update() {
  const name = $('#name').value.trim();
  try { localStorage.setItem('inbody-name', name); } catch {}
  $('#go').disabled = !(ready && v?.ok && name);
}
$('#name').oninput = update;

// 값이 채워진 구글 설문으로 이동 (동의 체크와 제출은 설문에서)
$('#go').onclick = () => { location.href = formLink(FORM, { ...v, name: $('#name').value.trim() }); };
