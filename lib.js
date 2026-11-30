// 화면과 상관없는 계산: QR 해석, 사람별 묶기, 변화 계산, 걸음수 집계 (node --test 로 시험)

// true: 2분기 표 방식(감소율, 변화율 %), false: 3분기 표 방식(기준 - 최근 차이)
export const RATE = false;

const n4 = (s, i, div) => Number(s.slice(i, i + 4)) / div;

// InBody 270 결과지 QR 글자(https://qrcode.inbody.com?IBData=270-...)를 값으로 바꾼다. 270 이 아니면 null
// shortcut: 위치는 270 결과지 1장(2026-11)의 인쇄 값과 맞춰 찾은 것, 다른 기종(370, 570 등)이 나오면 그 결과지로 위치를 더 찾는다
export function parseIBData(text) {
  const d = /IBData=(270-[^&\s]*)/.exec(text)?.[1];
  const m = d && /([MF])(20\d{12})(\d{92})/.exec(d);
  if (!m) return null;
  const [, , t, b] = m;
  const r = {
    id: /^270-.{12}([^!]*)/.exec(d)[1],
    date: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)} ${t.slice(8, 10)}:${t.slice(10, 12)}`,
    fat: n4(b, 24, 10),     // 체지방량 kg
    weight: n4(b, 52, 10),  // 체중 kg
    smm: n4(b, 68, 10),     // 골격근량 kg
    pbf: n4(b, 85, 10),     // 체지방률 % (80 은 뜻 모르는 한 글자, 81 BMI)
    score: Number(b.slice(89, 92)), // 인바디점수
  };
  // 위치가 어긋나면 체지방률 = 체지방량 / 체중 이 안 맞는다
  r.ok = Math.abs(r.fat / r.weight * 100 - r.pbf) < 0.5 && r.score >= 30 && r.score <= 120;
  return r;
}

// 측정일을 2026-11-04 07:49 꼴로 맞춘다. 구글 시트가 날짜로 바꿔 저장한 값(2026. 11. 4 오전 7:49:00, 11/4/2026 7:49:00)이나
// 손으로 친 2026.11.4 도 같은 순서로 정렬되게. 모르는 꼴은 그대로 둔다
export function normDate(s) {
  const t = String(s ?? '').trim();
  let y, mo, d, h, mi, ap, m;
  if ((m = /^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?:\s*(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?$/i.exec(t))) [, y, mo, d, ap, h, mi] = m, (ap = ap || m[7]);
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?$/i.exec(t))) [, mo, d, y, h, mi, ap] = m;
  else return t;
  const p2 = n => String(n).padStart(2, '0');
  const date = `${y}-${p2(mo)}-${p2(d)}`;
  if (h == null) return date;
  let hh = +h;
  if (/오후|PM/i.test(ap || '') && hh < 12) hh += 12;
  if (/오전|AM/i.test(ap || '') && hh === 12) hh = 0;
  return `${date} ${p2(hh)}:${mi}`;
}

export const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
const round = (x, k) => Math.round((x + Number.EPSILON) * 10 ** k) / 10 ** k;
const diff = (a, b, f) => (a == null || b == null ? null : f(a, b));

// 기준 b, 최근 l 의 변화 (엑셀 수식과 같은 계산)
export function change(b, l, rate = RATE) {
  return rate
    ? { pbf: diff(b.pbf, l.pbf, (x, y) => round((x - y) / x * 100, 2)), smm: diff(b.smm, l.smm, (x, y) => round((y - x) / x * 100, 2)), score: diff(b.score, l.score, (x, y) => y - x) }
    : { pbf: diff(b.pbf, l.pbf, (x, y) => round(x - y, 1)), smm: diff(b.smm, l.smm, (x, y) => round(y - x, 1)), score: diff(b.score, l.score, (x, y) => y - x) };
}

// 사진 행들 -> 사람 행. 사번(없으면 이름, 그것도 없으면 회원번호)으로 묶고, 가장 이른 검사 = 기준, 가장 늦은 검사 = 최근. 값이 하나도 없는 행(못 읽은 사진)은 뺀다
export function people(rows) {
  const g = new Map();
  for (const r of rows) {
    if (num(r.pbf) == null && num(r.smm) == null && num(r.score) == null) continue;
    const k = r.emp ? `#${r.emp.trim()}` : r.name.replace(/\s+/g, '') || r.id || rowKey(r);
    g.set(k, [...(g.get(k) || []), r]);
  }
  const vals = r => r && { pbf: num(r.pbf), smm: num(r.smm), score: num(r.score), date: r.date };
  return [...g.values()]
    .map(list => {
      // 같은 측정일이 두 번 들어오면(같은 결과지를 두 번 제출) 하나로, 나중 것을 씀
      list = [...new Map(list.map(r => [normDate(r.date) || rowKey(r), r])).values()];
      list.sort((a, c) => normDate(a.date).localeCompare(normDate(c.date)));
      const base = vals(list[0]), last = list.length > 1 ? vals(list.at(-1)) : null;
      const r0 = list.at(-1), name = r0.emp ? `${r0.name.trim()}(${r0.emp.trim()})` : list[0].name.trim(); // 사번이 있으면 동명이인 구별
      return { name, id: list[0].id, base, last, d: last ? change(base, last) : null };
    })
    .sort((a, c) => (!a.name - !c.name) || a.name.localeCompare(c.name, 'ko'));
}

// 검사일 중 가장 늦은 날의 분기 -> "3분기(7월~9월)"
export function quarterTitle(dates) {
  const d = dates.map(normDate).filter(t => /^\d{4}-\d{2}/.test(t)).sort().at(-1);
  const m = d ? Number(d.slice(5, 7)) : new Date().getMonth() + 1;
  const q = Math.ceil(m / 3);
  return `${q}분기(${q * 3 - 2}월~${q * 3}월)`;
}

// 걸음수 임시 입력: 한 줄에 "이름 날짜 [걸음수]" (탭이나 띄어쓰기, 날짜는 4/3, 2026-04-03, 2026.4.3.)
// shortcut: 운동인증 입력 방식이 정해지기 전 임시 형식, 정해지면 이 함수만 바꾼다
export function parseSteps(text) {
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\S+)\s+(?:\d{4}[.\-/]\s*)?(\d{1,2})[.\-/]\s*(\d{1,2})\.?(?:\s+([\d,]+))?\s*$/.exec(line);
    if (!m) continue;
    const [, name, mo, day, steps] = m;
    const p = map.get(name) || { name, months: {}, dates: [] };
    if (steps) p.months[+mo] = (p.months[+mo] || 0) + Number(steps.replace(/,/g, ''));
    p.dates.push([+mo, +day]);
    map.set(name, p);
  }
  const rows = [...map.values()].map(p => ({
    ...p,
    dates: [...new Set(p.dates.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([mo, d]) => `${mo}/${d}`))],
  }));
  const all = rows.flatMap(p => p.dates.map(s => +s.split('/')[0]));
  const months = all.length ? Array.from({ length: Math.max(...all) - Math.min(...all) + 1 }, (_, i) => Math.min(...all) + i) : [];
  return { months, rows };
}

// ---- 작업 파일(JSON): 중간에 저장했다가 불러와 이어서 한다. 사진 자체는 넣지 않는다(값과 사진 링크만)
const FIELDS = ['file', 'from', 'qr', 'name', 'emp', 'id', 'date', 'pbf', 'smm', 'score', 'note', 'photo'];
export const rowKey = r => r.qr || [r.file, r.name, r.id, r.date, r.pbf, r.smm, r.score].join('|');

export function saveData(title, rows, steps) {
  const pick = r => Object.fromEntries(FIELDS.map(k => [k, String(r[k] ?? '')]));
  return JSON.stringify({ app: 'inbody-excel', v: 1, saved: new Date().toISOString(), title, steps, rows: rows.map(pick) }, null, 1);
}

// 남이 준 파일일 수도 있으니 모양을 확인하고 아는 칸만 글자로 받는다
export function loadData(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'inbody-excel' || !Array.isArray(d.rows)) throw new Error('인바디 엑셀 작업 파일(JSON)이 아닙니다');
  const rows = d.rows.filter(r => r && typeof r === 'object')
    .map(r => Object.fromEntries(FIELDS.map(k => [k, String(r[k] ?? '').slice(0, 2000)])));
  return { title: String(d.title ?? ''), steps: String(d.steps ?? ''), rows };
}

// ---- 제출 서버: 담당자가 만든 Apps Script 웹 앱 (appscript.js 의 코드)
// 웹 앱 주소 https://script.google.com/macros/s/<번호>/exec (회사 구글 계정이면 /a/macros/<도메인>/s/<번호>/exec)
// 제출 페이지 주소에는 짧게 '<번호>' 또는 '<도메인>~<번호>' 만 붙인다
export function appSpec(url) {
  const m = /^https:\/\/script\.google\.com\/(?:a\/macros\/([\w.-]+)\/|macros\/)s\/([\w-]{20,})\/exec\/?(?:\?.*)?$/.exec(String(url ?? '').trim());
  return !m ? '' : m[1] ? `${m[1]}~${m[2]}` : m[2];
}
export function appUrl(spec) {
  const m = /^(?:([\w.-]+)~)?([\w-]{20,})$/.exec(String(spec ?? '').trim());
  return !m ? '' : m[1] ? `https://script.google.com/a/macros/${m[1]}/s/${m[2]}/exec` : `https://script.google.com/macros/s/${m[2]}/exec`;
}

// QR 글자에서 회원번호(전화번호)를 지운다: 담당자가 값을 대조하는 데는 필요 없음
export const stripId = qr => String(qr ?? '').replace(/(IBData=270-.{12})[^!]*/, '$1');

// 제출된 값이 함께 온 QR 글자와 다르면 무엇이 다른지 (참가자가 숫자를 고쳐 보낸 경우)
export function qrMismatch(r) {
  if (!r.qr) return '';
  const v = parseIBData(r.qr);
  if (!v) return 'QR 글자 이상';
  const bad = [['측정일', normDate(r.date) === v.date], ['체지방률', num(r.pbf) === v.pbf], ['골격근량', num(r.smm) === v.smm], ['점수', num(r.score) === v.score]]
    .filter(([, same]) => !same).map(([k]) => k);
  return bad.length ? `QR 과 다름: ${bad.join(', ')}` : '';
}

// 응답 시트 CSV 의 칸 이름 (이 낱말이 들어간 칸을 찾음)
export const FORM_KEYS = { name: '이름', date: '측정일', pbf: '체지방률', smm: '골격근량', score: '인바디점수' };

// 따옴표, 칸 안 쉼표, 줄바꿈을 지키는 CSV 읽기 (구글 시트 "CSV 로 다운로드" 기준)
export function parseCSV(text) {
  const out = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else q = false;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); out.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

// 응답 시트 CSV(인바디 탭이나 예전 응답 탭) -> 사진 표 행
export const formRows = text => sheetRows(parseCSV(text.replace(/^\uFEFF/, '')));

// 시트 표(첫 줄 = 칸 이름) -> 사진 표 행. 첫 칸(제출 시각)을 파일 칸에 넣어 응답마다 다르게
// 사번, 입력 방법, 사진(드라이브 링크), QR 확인(회원번호 지운 QR 글자) 칸은 있으면 쓴다(예전 판, 구글 설문 응답에는 없음)
export function sheetRows([head = [], ...body]) {
  const col = Object.fromEntries(Object.entries(FORM_KEYS).map(([k, p]) => [k, head.findIndex(h => h.includes(p))]));
  if (Object.values(col).some(i => i < 0)) throw new Error('응답 시트 CSV 가 아닙니다 (이름, 측정일, 체지방률, 골격근량, 인바디점수 칸이 있어야 합니다)');
  const at = w => head.findIndex(h => h.includes(w)), how = at('입력 방법'), pic = at('사진'), qr = at('QR'), emp = at('사번');
  return body.filter(r => r.some(c => c.trim())).map(r => {
    const get = i => (i >= 0 ? (r[i] ?? '').trim() : '');
    const row = {
      file: `제출 ${r[0] ?? ''}`, qr: get(qr), id: '', photo: get(pic), emp: get(emp),
      ...Object.fromEntries(Object.entries(col).map(([k, i]) => [k, get(i)])),
      date: normDate(r[col.date]),
    };
    const manual = how >= 0 && get(how) !== 'QR', diff = qrMismatch(row);
    row.from = how < 0 ? '제출' : manual ? '' : '제출(QR)';
    row.note = diff || (manual ? '직접 입력' : '');
    return row;
  });
}

// 파일 바이트 -> 응답 행. 구글 시트 CSV 는 UTF-8, 엑셀에서 열었다 저장하면 CP949 라 둘 다 해 본다
export function formRowsFromBytes(buf) {
  try { return formRows(new TextDecoder().decode(buf)); }
  catch (e) {
    try { return formRows(new TextDecoder('euc-kr').decode(buf)); } catch { throw e; }
  }
}

// 시트 걸음수 탭(제출 시각, 사번, 이름, 측정일, 걸음수 ...) -> 걸음수 화면 글자 줄 "이름(사번) 날짜 걸음수"
export function stepLines([head = [], ...body]) {
  const at = w => head.findIndex(h => h.includes(w)), [e, n, d, s] = [at('사번'), at('이름'), at('측정일'), at('걸음수')];
  if ([n, d, s].some(i => i < 0)) throw new Error('걸음수 탭이 아닙니다 (이름, 측정일, 걸음수 칸이 있어야 합니다)');
  return body.filter(r => String(r[n] ?? '').trim() && String(r[d] ?? '').trim())
    .map(r => `${String(r[n]).replace(/\s+/g, '')}${e >= 0 && String(r[e] ?? '').trim() ? `(${String(r[e]).trim()})` : ''}\t${normDate(r[d]).slice(0, 10)}\t${String(r[s] ?? '').trim()}`).join('\n');
}

// ---- 혈압, 혈당: 사람(사번)마다 달마다 횟수와 평균. 혈당은 측정 시점별 평균
// shortcut: 칸 이름은 appscript.js ITEMS 와 맞춘 것, ITEMS 의 혈압, 혈당 칸 이름을 바꾸면 여기도
export const VITALS = { 혈압: ['수축기(mmHg)', '이완기(mmHg)', '맥박(회/분)'], 혈당: ['공복', '식후 2시간', '그 밖'] };

// 시트 혈압, 혈당 탭(또는 같은 칸 이름의 표) -> 기록 [{ who, name, date, v: { 칸: 값 } }]
export function vitalRecs([head = [], ...body], kind) {
  const at = w => head.findIndex(h => String(h).includes(w)), e = at('사번'), n = at('이름'), d = at('측정일');
  const cols = kind === '혈당' ? [at('측정 시점'), at('혈당(')] : VITALS.혈압.map(c => at(c.replace(/\(.*$/, '')));
  if (n < 0 || d < 0 || cols.some(i => i < 0)) throw new Error(`${kind} 탭이 아닙니다 (이름, 측정일, ${kind} 칸이 있어야 합니다)`);
  return body.filter(r => String(r[n] ?? '').trim() && String(r[d] ?? '').trim()).map(r => {
    const g = i => String(r[i] ?? '').trim(), emp = e >= 0 ? g(e) : '', name = g(n).replace(/\s+/g, '');
    const v = kind === '혈당' ? { [g(cols[0])]: g(cols[1]) } : Object.fromEntries(VITALS.혈압.map((c, j) => [c, g(cols[j])]));
    return { who: emp || name, name: emp ? `${name}(${emp})` : name, date: normDate(g(d)), v };
  });
}

// 기록 -> [{ who, name, month, n, avg: [칸마다 평균(정수) 또는 null] }], 이름, 달 순
export function monthAvg(recs, keys) {
  const g = new Map();
  for (const r of recs) {
    const month = normDate(r.date).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const k = `${r.who}|${month}`, o = g.get(k) || { who: r.who, name: r.name, month, n: 0, sum: keys.map(() => 0), cnt: keys.map(() => 0) };
    o.n++;
    keys.forEach((c, i) => { const x = num(String(r.v[c] ?? '').replace(/,/g, '')); if (x != null && r.v[c] !== '') { o.sum[i] += x; o.cnt[i]++; } });
    g.set(k, o);
  }
  return [...g.values()]
    .map(o => ({ who: o.who, name: o.name, month: o.month, n: o.n, avg: o.sum.map((s, i) => (o.cnt[i] ? Math.round(s / o.cnt[i]) : null)) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.who.localeCompare(b.who) || a.month.localeCompare(b.month));
}
