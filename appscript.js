// 담당자가 script.new 에 붙여 넣는 제출 서버 코드(Apps Script)를 만들어 준다
// setup: 모을 폴더(지정 안 하면 내 드라이브의 '인바디 결과 제출') 안의 '회원 명단' 파일, 제출 기록 시트(인바디, 걸음수, 혈압, 혈당 탭), '사진' 폴더를
//        찾거나 만들고, 회원 명단의 사번마다 개인 코드와 개인 링크를 채운다. 몇 번, 어느 프로젝트에서 실행해도 한 곳에 모임
// 웹 앱: 개인은 사번 + 개인 코드로 로그인해 동의, 기록 제출, 본인 기록 조회 (op: me, agree, add, mine)
// 주의: 아래 글자는 템플릿 문자열이라 만들어지는 코드에 역슬래시와 달러-중괄호를 쓰지 않는다
export function appScript({ home = '', link = '' } = {}) {
  return `// 건강 기록 제출 서버 (인바디 엑셀 페이지에서 복사한 코드)
// 1) 저장(Ctrl+S)  2) 위쪽 함수 칸이 setup 인지 보고 실행, 권한 허용 (setup 이 맨 위 함수라 처음부터 골라져 있음)
// 3) 처음이면: 배포 -> 새 배포 -> 유형 웹 앱, 실행: 나, 액세스 권한: 모든 사용자 -> 배포 -> 웹 앱 URL을 인바디 엑셀 페이지에 넣고 코드를 다시 복사해 붙여 넣기
//    코드를 바꿔 붙였으면: 배포 -> 배포 관리 -> 연필(수정) -> 버전: 새 버전 -> 배포 (웹 앱 URL은 그대로)
// 4) 폴더 안 '회원 명단' 파일에 사번, 이름을 넣거나 고친 뒤 setup을 다시 실행하면 개인 코드와 개인 링크가 채워짐 (재발급: 개인 코드 칸을 지우고 setup)
const HOME_URL = ${JSON.stringify(home)}; // 모을 폴더 주소(드라이브 폴더 링크). 비우면 내 드라이브의 '인바디 결과 제출' 폴더
const LINK = ${JSON.stringify(link)}; // 개인 링크 앞부분 (엑셀 페이지가 넣음)
const KEEP = '1년'; // 보유 기간 (동의 문구에 보임). 비우면 동의를 받지 않아 아무도 제출할 수 없음. 고친 뒤 저장하고 배포 관리 -> 새 버전
const PHOTO = { 걸음수: true, 혈압: true, 혈당: true }; // 사진 필수(true) / 선택(false). 인바디는 QR을 못 읽어 직접 입력할 때만 필수
// 항목: 탭 이름 -> 값 칸 [이름, 최소, 최대, '선택'(비워도 됨)] 또는 [이름, [고르는 값]]
const ITEMS = {
  인바디: [['체지방률(%)', 1, 80], ['골격근량(kg)', 5, 80], ['인바디점수', 30, 120]],
  걸음수: [['걸음수', 1, 100000]],
  혈압: [['수축기(mmHg)', 60, 260], ['이완기(mmHg)', 30, 160], ['맥박(회/분)', 30, 220, '선택']],
  혈당: [['측정 시점', ['공복', '식후 2시간', '그 밖']], ['혈당(mg/dL)', 20, 600]],
};
const NAMES = { home: '인바디 결과 제출', sheet: '인바디 결과 제출 (응답)', roster: '회원 명단', photos: '사진', oldPhotos: '인바디 결과 사진', members: '회원', old: '응답' };
const MEMBER = ['사번', '이름', '개인 코드', '개인 링크', '상태', '동의 일시'];
const OLD = ['제출 시각', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인', '개인정보 수집, 이용 동의', '민감정보(건강정보) 처리 동의'];

function setup() {
  // 지정한 폴더: 그 안의 시트, 사진 폴더를 쓰고 없으면 새로. 지정 안 함: '인바디 결과 제출' 폴더, 예전에 내 드라이브에 바로 만든 시트와 사진 폴더는 이 안으로 옮겨 이어 씀
  const root = DriveApp.getRootFolder();
  const home = HOME_URL ? DriveApp.getFolderById(idOf(HOME_URL)) : first(root.getFoldersByName(NAMES.home)) || DriveApp.createFolder(NAMES.home);
  // 제출 기록 시트: 항목마다 탭 하나
  let ss = bookIn(home.getFilesByName(NAMES.sheet), records) || (!HOME_URL && bookIn(root.getFilesByName(NAMES.sheet), records));
  if (!ss) { ss = SpreadsheetApp.create(NAMES.sheet); ss.getSheets()[0].setName('인바디'); }
  DriveApp.getFileById(ss.getId()).moveTo(home);
  for (const t in ITEMS) tabOf(ss, t, cols(t));
  // 회원 명단 파일: 담당자가 사번, 이름을 넣는 곳. 예전 판처럼 기록 시트 안에 회원 탭이 있으면 이 파일로 옮기고 그 탭은 지움
  let ms = bookIn(home.getFilesByName(NAMES.roster), function (s) { return s.getSheetByName(NAMES.members); });
  if (!ms) { ms = SpreadsheetApp.create(NAMES.roster); ms.getSheets()[0].setName(NAMES.members); DriveApp.getFileById(ms.getId()).moveTo(home); }
  const mt = tabOf(ms, NAMES.members, MEMBER);
  mt.getRange('A:A').setNumberFormat('@'); // 사번 앞자리 0 지킴
  const old = ss.getSheetByName(NAMES.members);
  if (old) {
    const rows = old.getDataRange().getValues().slice(1).filter(r => r.some(c => c !== ''));
    if (rows.length && mt.getLastRow() > 1) console.log('기록 시트에 예전 회원 탭이 남아 있습니다. 회원 명단 파일과 비교한 뒤 그 탭을 지우세요');
    else {
      if (rows.length) mt.getRange(2, 1, rows.length, MEMBER.length).setValues(rows.map(r => MEMBER.map((_, i) => (r[i] == null ? '' : r[i]))));
      ss.deleteSheet(old);
    }
  }
  const photos = first(home.getFoldersByName(NAMES.photos)) || (!HOME_URL && first(root.getFoldersByName(NAMES.oldPhotos))) || home.createFolder(NAMES.photos);
  photos.moveTo(home);
  photos.setName(NAMES.photos);
  PropertiesService.getScriptProperties().setProperties({ sheet: ss.getId(), members: ms.getId(), folder: photos.getId() });
  const n = issue(ms);
  console.log('모을 폴더 (이 안에 회원 명단, 제출 기록, 사진 폴더): ' + home.getUrl());
  console.log('회원 명단 (여기에 사번, 이름을 넣고 setup을 다시 실행하면 개인 코드, 개인 링크가 채워짐): ' + ms.getUrl());
  console.log('제출 기록 (인바디, 걸음수, 혈압, 혈당): ' + ss.getUrl());
  console.log('개인 코드 새로 발급: ' + n + '명' + (LINK ? '' : ' / 개인 링크는 비어 있음: 웹 앱 URL을 엑셀 페이지에 넣고 코드를 다시 복사해 붙여 넣으면 채워짐'));
  if (!KEEP) console.log('KEEP(보유 기간)이 비어 있어 아직 동의를 받을 수 없습니다. 코드 위쪽 KEEP 줄에 넣고 저장, 배포');
}

// 회원 명단: 사번과 이름이 있고 개인 코드가 빈 줄에 새 코드, 개인 링크 칸 채움. 같은 사번이 또 나오면 뒤 줄은 로그인 안 됨(로그로 알림)
function issue(ms) {
  const sh = ms.getSheetByName(NAMES.members), v = sh.getDataRange().getValues(), seen = {};
  let n = 0;
  for (let i = 1; i < v.length; i++) {
    const id = String(v[i][0]).trim();
    if (!id || !String(v[i][1]).trim()) continue;
    if (seen[id]) { console.log('같은 사번이 두 줄입니다(뒤 줄은 로그인 안 됨): ' + id + ', ' + (i + 1) + '번째 줄'); continue; }
    seen[id] = 1;
    let k = String(v[i][2]).trim();
    if (!k) { k = newCode(); sh.getRange(i + 1, 3).setValue(k); n++; }
    const url = LINK ? LINK + 'id=' + encodeURIComponent(id) + '&k=' + encodeURIComponent(k) : '';
    if (String(v[i][3]) !== url) sh.getRange(i + 1, 4).setValue(url);
  }
  return n;
}
function newCode() { // 헷갈리는 글자(0 o 1 l i) 뺀 10자. UUID 앞 12자리(무작위 부분)를 씀
  const a = 'abcdefghjkmnpqrstuvwxyz23456789', h = [1, 2].map(() => Utilities.getUuid().split('-').join('').slice(0, 12)).join('');
  let s = '';
  for (let i = 0; i < 10; i++) s += a.charAt(parseInt(h.substr(i * 2, 2), 16) % a.length);
  return s;
}

// 제출 페이지가 열릴 때 연결 확인 (ver 2: 사번 로그인 판)
function doGet() {
  return json({ ok: true, app: 'inbody', ver: 2, keep: KEEP });
}

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('sheet')) return json({ ok: false, error: '담당자가 setup을 아직 실행하지 않았습니다' });
    const d = JSON.parse(e.postData.contents);
    const me = who(props, d);
    if (d.op === 'me') return json({ ok: true, id: me.id, name: me.name, agreed: me.agreed, keep: KEEP, items: ITEMS, photo: PHOTO });
    if (d.op === 'agree') {
      if (!KEEP) throw new Error('담당자가 보유 기간을 아직 정하지 않아 동의를 받을 수 없습니다');
      if (d.agree1 !== true || d.agree2 !== true) throw new Error('동의 2개가 모두 있어야 합니다');
      me.sh.getRange(me.row, 6).setValue(new Date());
      return json({ ok: true });
    }
    if (!me.agreed) throw new Error('동의가 먼저 필요합니다');
    const ss = SpreadsheetApp.openById(props.getProperty('sheet'));
    if (d.op === 'mine') return json({ ok: true, rows: mine(ss, me.id) });
    if (d.op === 'add') { add(ss, props, me, d); return json({ ok: true }); }
    throw new Error('모르는 요청입니다');
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  }
}

// 사번 + 개인 코드 확인(회원 명단 파일). 5번 틀리면 그 사번은 15분 막음
function who(props, d) {
  const id = text(d.id, 40), k = text(d.k, 40);
  if (!id || !k) throw new Error('사번과 개인 코드를 넣어 주세요');
  const cache = CacheService.getScriptCache(), key = 'fail ' + id, n = Number(cache.get(key) || 0);
  if (n >= 5) throw new Error('개인 코드를 여러 번 틀려 15분 동안 막혔습니다. 잠시 뒤 다시 하거나 담당자에게 물어 주세요');
  const sh = props.getProperty('members') && SpreadsheetApp.openById(props.getProperty('members')).getSheetByName(NAMES.members);
  if (!sh) throw new Error('담당자가 새 코드로 setup을 다시 실행해야 합니다');
  const v = sh.getDataRange().getValues(), i = v.findIndex((r, j) => j > 0 && String(r[0]).trim() === id); // 같은 사번이 여럿이면 첫 줄만
  if (i > 0 && String(v[i][2]).trim() === k) {
    if (String(v[i][4]).trim() === '중지') throw new Error('이용이 중지된 사번입니다. 담당자에게 물어 주세요');
    return { sh: sh, row: i + 1, id: id, name: String(v[i][1]).trim(), agreed: v[i][5] !== '' };
  }
  cache.put(key, String(n + 1), 900);
  throw new Error('사번이나 개인 코드가 맞지 않습니다');
}

// 기록 한 줄 + 사진(사진 폴더 안 제출한 달 폴더, 그 안 항목별 폴더: 사진/2026-11/혈압 -> 달마다 통째로 지우기 쉽게). 값은 항목 칸 정의로 검사
function add(ss, props, me, d) {
  const tab = String(d.item || ''), fields = ITEMS[tab];
  if (!fields) throw new Error('모르는 항목입니다');
  const date = text(d.date, 20);
  if (!date) throw new Error('측정일이 없습니다');
  const got = Array.isArray(d.vals) ? d.vals : [];
  const vals = fields.map((f, i) => {
    const v = got[i];
    if (Array.isArray(f[1])) { if (f[1].indexOf(v) < 0) throw new Error(f[0] + ': 골라 주세요'); return v; }
    if ((v === '' || v == null) && f[3]) return '';
    const x = Number(v);
    if (v === '' || v == null || typeof v === 'boolean' || !isFinite(x) || x < f[1] || x > f[2]) throw new Error(f[0] + ' 값이 이상합니다 (' + f[1] + '~' + f[2] + ')');
    return x;
  });
  const qr = tab === '인바디' && d.how === 'QR', photo = String(d.photo || '');
  if (!photo && (tab === '인바디' ? !qr : PHOTO[tab])) throw new Error('사진이 있어야 제출됩니다');
  if (photo.length > 8000000) throw new Error('사진이 너무 큽니다');
  let link = '';
  if (photo) {
    const top = DriveApp.getFolderById(props.getProperty('folder')), ym = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
    const month = first(top.getFoldersByName(ym)) || top.createFolder(ym), dir = first(month.getFoldersByName(tab)) || month.createFolder(tab);
    const fname = (date + ' ' + me.id + ' ' + me.name + '.jpg').replace(/[/:*?"<>|]/g, '_');
    link = dir.createFile(Utilities.newBlob(Utilities.base64Decode(photo), 'image/jpeg', fname)).getUrl();
  }
  const row = [new Date(), "'" + me.id, cell(me.name), "'" + date].concat(vals, tab === '인바디' ? [qr ? 'QR' : '직접 입력', link, cell(text(d.qr, 1500))] : [link]);
  tabOf(ss, tab, cols(tab)).appendRow(row);
}

// 본인 기록: 항목마다 [측정일, 값...] (사진 링크는 담당자 드라이브라 빼고)
// shortcut: 탭을 통째로 읽어 거름, 탭마다 수만 줄을 넘으면 사번 칸 TextFinder 로
function mine(ss, id) {
  const out = {};
  for (const tab in ITEMS) {
    const sh = ss.getSheetByName(tab);
    out[tab] = !sh ? [] : sh.getDataRange().getDisplayValues().slice(1).filter(r => String(r[1]).trim() === id).map(r => r.slice(3, 4 + ITEMS[tab].length));
  }
  return out;
}

function cols(tab) { return ['제출 시각', '사번', '이름', '측정일'].concat(ITEMS[tab].map(f => f[0]), tab === '인바디' ? ['입력 방법', '사진', 'QR 확인'] : ['사진']); }
function tabOf(ss, name, head) {
  const t = ss.getSheetByName(name) || ss.insertSheet(name);
  if (t.getLastRow() === 0) { t.appendRow(head); t.setFrozenRows(1); }
  return t;
}
function idOf(url) { const m = /[-_A-Za-z0-9]{25,}/.exec(String(url || '')); if (!m) throw new Error('모을 폴더 주소가 이상합니다: ' + url); return m[0]; }
function first(it) { while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) return f; } return null; }
// 같은 이름 파일 중 test 에 맞는 시트, 여러 개면 가장 최근에 고친 것
function bookIn(it, test) {
  let best = null, when = 0;
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    try {
      const s = SpreadsheetApp.openById(f.getId());
      if (test(s) && f.getLastUpdated().getTime() > when) { best = s; when = f.getLastUpdated().getTime(); }
    } catch (x) {}
  }
  return best;
}
// 이 서버의 제출 기록 시트인지: 인바디 탭, 예전 판의 회원 탭, 더 예전 판의 '응답' 탭 첫 줄 (예전 구글 설문 응답 시트는 빠짐)
function records(s) {
  const t = s.getSheetByName(NAMES.old);
  return !!(s.getSheetByName('인바디') || s.getSheetByName(NAMES.members) || (t && String(t.getRange(1, 1, 1, OLD.length).getValues()[0]) === String(OLD)));
}
function text(s, n) { return String(s == null ? '' : s).trim().slice(0, n); }
function cell(s) { return /^[=+@-]/.test(s) ? "'" + s : s; } // 시트가 수식으로 읽지 않게
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// ---- 코드 끝 (이 줄까지 붙어 있어야 합니다) ----
`;
}
