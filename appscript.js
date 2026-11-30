// 담당자가 script.new 에 붙여 넣는 제출 서버 코드(Apps Script)를 만들어 준다
// setup: 모을 폴더(지정 안 하면 내 드라이브의 '인바디 결과 제출') 안의 응답 시트와 '사진' 폴더를 찾거나 만든다. 몇 번, 어느 프로젝트에서 실행해도 한 곳에 모임
// 웹 앱으로 배포하면 제출 페이지가 여기로 값과 사진을 보낸다
// 주의: 아래 글자는 템플릿 문자열이라 만들어지는 코드에 역슬래시와 달러-중괄호를 쓰지 않는다
export function appScript({ home = '' } = {}) {
  return `// 인바디 결과 제출 서버 (인바디 엑셀 페이지에서 복사한 코드)
// 1) 저장(Ctrl+S)  2) 위쪽 함수 칸에서 setup 을 고르고 실행, 권한 허용
// 3) 처음이면: 배포 -> 새 배포 -> 유형 웹 앱, 실행: 나, 액세스 권한: 모든 사용자 -> 배포 -> 웹 앱 URL 을 인바디 엑셀 페이지에 붙여 넣기
// 모을 곳(HOME_URL)만 바꿀 때는 저장하고 setup 다시 실행. 다시 배포할 필요 없음 (KEEP 등 다른 곳을 고치면 배포 관리 -> 수정 -> 새 버전)
const HOME_URL = ${JSON.stringify(home)}; // 모을 폴더 주소(드라이브 폴더 링크). 비우면 내 드라이브의 '인바디 결과 제출' 폴더. 바꾸면 저장하고 setup 다시 실행
const KEEP = '분기 결과 정리 후 삭제'; // 보유 기간: 고친 뒤 저장하고 배포 (제출 페이지 동의 문구에 보임)
const NAMES = { home: '인바디 결과 제출', sheet: '인바디 결과 제출 (응답)', photos: '사진', oldPhotos: '인바디 결과 사진', tab: '응답' };
const COLS = ['제출 시각', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인', '개인정보 수집, 이용 동의', '민감정보(건강정보) 처리 동의'];

function setup() {
  // 지정한 폴더: 그 안의 시트, 사진 폴더를 쓰고 없으면 새로. 지정 안 함: '인바디 결과 제출' 폴더, 예전에 내 드라이브에 바로 만든 시트와 사진 폴더는 이 안으로 옮겨 이어 씀
  const root = DriveApp.getRootFolder();
  const home = HOME_URL ? DriveApp.getFolderById(idOf(HOME_URL)) : first(root.getFoldersByName(NAMES.home)) || DriveApp.createFolder(NAMES.home);
  let ss = sheetIn(home.getFilesByName(NAMES.sheet)) || (!HOME_URL && sheetIn(root.getFilesByName(NAMES.sheet)));
  if (!ss) {
    ss = SpreadsheetApp.create(NAMES.sheet);
    const t = ss.getSheets()[0].setName(NAMES.tab);
    t.appendRow(COLS);
    t.setFrozenRows(1);
  }
  DriveApp.getFileById(ss.getId()).moveTo(home);
  const photos = first(home.getFoldersByName(NAMES.photos)) || (!HOME_URL && first(root.getFoldersByName(NAMES.oldPhotos))) || home.createFolder(NAMES.photos);
  photos.moveTo(home);
  photos.setName(NAMES.photos);
  PropertiesService.getScriptProperties().setProperties({ sheet: ss.getId(), folder: photos.getId() });
  console.log('모을 폴더 (이 안에 응답 시트와 사진 폴더): ' + home.getUrl());
  console.log('응답 시트 (파일 > 다운로드 > CSV 로 받아 인바디 엑셀 페이지에 놓기): ' + ss.getUrl());
  console.log('처음이면 이제 배포 -> 새 배포 -> 웹 앱. 이미 배포했으면 그대로 됩니다');
}

// 제출 페이지가 열릴 때 연결 확인과 동의 문구용
function doGet() {
  return json({ ok: true, app: 'inbody', keep: KEEP });
}

// 제출 받기: 값은 응답 시트 한 줄, 사진은 사진 폴더에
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
    const ss = SpreadsheetApp.openById(props.getProperty('sheet'));
    const sh = ss.getSheetByName(NAMES.tab) || ss.getSheets()[0];
    sh.appendRow([new Date(), cell(name), "'" + date].concat(nums, [how, link, cell(text(d.qr, 1500)), '동의합니다', '동의합니다']));
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function idOf(url) { const m = /[-_A-Za-z0-9]{25,}/.exec(String(url || '')); if (!m) throw new Error('모을 폴더 주소가 이상합니다: ' + url); return m[0]; }
function first(it) { while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) return f; } return null; }
// 같은 이름 파일 중 제출 서버 칸 모양('응답' 탭 첫 줄)인 시트, 여러 개면 가장 최근에 고친 것 (예전 구글 설문 응답 시트는 빠짐)
function sheetIn(it) {
  let best = null, when = 0;
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    try {
      const s = SpreadsheetApp.openById(f.getId()), t = s.getSheetByName(NAMES.tab);
      if (t && String(t.getRange(1, 1, 1, COLS.length).getValues()[0]) === String(COLS) && f.getLastUpdated().getTime() > when) { best = s; when = f.getLastUpdated().getTime(); }
    } catch (x) {}
  }
  return best;
}
function text(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
function cell(s) { return /^[=+@-]/.test(s) ? "'" + s : s; } // 시트가 수식으로 읽지 않게
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// ---- 코드 끝 (이 줄까지 붙어 있어야 합니다) ----
`;
}
