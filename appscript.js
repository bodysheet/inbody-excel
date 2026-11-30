// 담당자가 script.new 에 붙여 넣는 제출 서버 코드(Apps Script)를 만들어 준다
// setup 을 한 번 실행하면 응답 시트와 사진 폴더가 생기고, 웹 앱으로 배포하면 제출 페이지가 여기로 값과 사진을 보낸다
// 주의: 아래 글자는 템플릿 문자열이라 만들어지는 코드에 역슬래시와 달러-중괄호를 쓰지 않는다
export function appScript() {
  return `// 인바디 결과 제출 서버 (인바디 엑셀 페이지에서 복사한 코드)
// 1) 저장(Ctrl+S)  2) 위쪽 함수 칸에서 setup 을 고르고 실행, 권한 허용
// 3) 배포 -> 새 배포 -> 유형 웹 앱, 실행: 나, 액세스 권한: 모든 사용자 -> 배포 -> 웹 앱 URL 을 인바디 엑셀 페이지에 붙여 넣기
const KEEP = '분기 결과 정리 후 삭제'; // 보유 기간: 고친 뒤 저장하고 배포 (제출 페이지 동의 문구에 보임)
const COLS = ['제출 시각', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인', '개인정보 수집, 이용 동의', '민감정보(건강정보) 처리 동의'];

function setup() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('sheet')) {
    console.log('이미 만들었습니다. 응답 시트: ' + SpreadsheetApp.openById(props.getProperty('sheet')).getUrl());
    return;
  }
  const ss = SpreadsheetApp.create('인바디 결과 제출 (응답)');
  const sh = ss.getSheets()[0].setName('응답');
  sh.appendRow(COLS);
  sh.setFrozenRows(1);
  const folder = DriveApp.createFolder('인바디 결과 사진');
  props.setProperties({ sheet: ss.getId(), folder: folder.getId() });
  console.log('1. 응답 시트 (파일 > 다운로드 > CSV 로 받아 인바디 엑셀 페이지에 놓기): ' + ss.getUrl());
  console.log('2. 사진 폴더: ' + folder.getUrl());
  console.log('3. 이제 위쪽 배포 -> 새 배포 -> 유형 웹 앱, 실행: 나, 액세스 권한: 모든 사용자 -> 배포 -> 웹 앱 URL 을 인바디 엑셀 페이지에 붙여 넣기');
}

// 제출 페이지가 열릴 때 연결 확인과 동의 문구용
function doGet() {
  return json({ ok: true, app: 'inbody', keep: KEEP });
}

// 제출 받기: 값은 시트 한 줄, 사진은 사진 폴더에
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('sheet')) return json({ ok: false, error: '담당자가 setup 을 아직 실행하지 않았습니다' });
    const d = JSON.parse(e.postData.contents);
    if (d.agree1 !== true || d.agree2 !== true) return json({ ok: false, error: '동의 2개가 모두 있어야 제출됩니다' });
    const name = text(d.name, 30);
    if (!name) return json({ ok: false, error: '이름이 없습니다' });
    const date = text(d.date, 20);
    const nums = [d.pbf, d.smm, d.score].map(Number);
    if (!date || nums.some(n => !isFinite(n) || n <= 0 || n > 300)) return json({ ok: false, error: '측정일이나 숫자 값이 이상합니다' });
    const how = d.how === 'QR' ? 'QR' : '직접 입력';
    const photo = String(d.photo || '');
    if (how !== 'QR' && !photo) return json({ ok: false, error: '직접 입력은 결과지 사진이 있어야 합니다' });
    if (photo.length > 8000000) return json({ ok: false, error: '사진이 너무 큽니다' });
    let link = '';
    if (photo) {
      const fname = (date + ' ' + name + '.jpg').replace(/[/:*?"<>|]/g, '_');
      link = DriveApp.getFolderById(props.getProperty('folder')).createFile(Utilities.newBlob(Utilities.base64Decode(photo), 'image/jpeg', fname)).getUrl();
    }
    const sh = SpreadsheetApp.openById(props.getProperty('sheet')).getSheets()[0];
    sh.appendRow([new Date(), cell(name), "'" + date].concat(nums, [how, link, cell(text(d.qr, 1500)), '동의합니다', '동의합니다']));
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function text(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
function cell(s) { return /^[=+@-]/.test(s) ? "'" + s : s; } // 시트가 수식으로 읽지 않게
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// ---- 코드 끝 (이 줄까지 붙어 있어야 합니다) ----
`;
}
