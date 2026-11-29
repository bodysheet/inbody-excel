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

// 사진 행들 -> 사람 행. 이름(없으면 회원번호)으로 묶고, 가장 이른 검사 = 기준, 가장 늦은 검사 = 최근. 값이 하나도 없는 행(못 읽은 사진)은 뺀다
export function people(rows) {
  const g = new Map();
  for (const r of rows) {
    if (num(r.pbf) == null && num(r.smm) == null && num(r.score) == null) continue;
    const k = r.name.replace(/\s+/g, '') || r.id || rowKey(r);
    g.set(k, [...(g.get(k) || []), r]);
  }
  const vals = r => r && { pbf: num(r.pbf), smm: num(r.smm), score: num(r.score), date: r.date };
  return [...g.values()]
    .map(list => {
      // 같은 측정일이 두 번 들어오면(같은 결과지를 두 번 제출) 하나로, 나중 것을 씀
      list = [...new Map(list.map(r => [normDate(r.date) || rowKey(r), r])).values()];
      list.sort((a, c) => normDate(a.date).localeCompare(normDate(c.date)));
      const base = vals(list[0]), last = list.length > 1 ? vals(list.at(-1)) : null;
      return { name: list[0].name.trim(), id: list[0].id, base, last, d: last ? change(base, last) : null };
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

// ---- 작업 파일(JSON): 중간에 저장했다가 불러와 이어서 한다. 사진은 넣지 않는다(값만)
const FIELDS = ['file', 'from', 'qr', 'name', 'id', 'date', 'pbf', 'smm', 'score', 'note'];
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

// ---- 구글 설문 연동
// 설문 '사전 입력 링크'를 만들 때 각 칸에 질문 이름(이름, 측정일, 체지방률, 골격근량, 인바디점수)을 그대로 써 두면
// 그 자리를 찾아 값으로 바꾼다. 응답 CSV 도 같은 이름이 들어간 칸을 찾는다
export const FORM_KEYS = { name: '이름', date: '측정일', pbf: '체지방률', smm: '골격근량', score: '인바디점수' };
// 있으면 채우는 칸: 입력 방법(QR 로 채움 / 직접 입력). 이 칸이 없는 예전 설문도 그대로 동작
export const FORM_OPT = { how: '입력 방법' };
const ALL_KEYS = { ...FORM_KEYS, ...FORM_OPT };

// 짧은 설문 표시 '설문번호.이름칸.측정일칸.체지방칸.골격근칸.점수칸[.입력방법칸]' -> 사전 입력 링크. 모양이 틀리면 ''
export function formSpec(spec) {
  const [id, ...e] = String(spec ?? '').trim().split('.');
  if (!/^[\w-]{20,}$/.test(id) || e.length < 5 || e.length > 6 || !e.every(x => /^\d{3,}$/.test(x))) return '';
  const keys = Object.values(ALL_KEYS);
  return `https://docs.google.com/forms/d/e/${id}/viewform?usp=pp_url` + e.map((x, i) => `&entry.${x}=${encodeURIComponent(keys[i])}`).join('');
}

export function formReady(template) {
  try {
    const u = new URL(template);
    const vals = [...u.searchParams.values()];
    return u.protocol === 'https:' && u.hostname === 'docs.google.com' && Object.values(FORM_KEYS).every(p => vals.includes(p));
  } catch { return false; }
}

export function formLink(template, v) {
  const u = new URL(template);
  for (const [k, p] of [...u.searchParams]) {
    const f = Object.keys(ALL_KEYS).find(f => ALL_KEYS[f] === p);
    if (f) u.searchParams.set(k, String(v[f] ?? ''));
  }
  return u.href;
}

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

// 설문 응답 CSV -> 사진 표 행. 첫 칸(타임스탬프)을 파일 칸에 넣어 응답마다 다르게
export function formRows(text) {
  const [head = [], ...body] = parseCSV(text.replace(/^﻿/, ''));
  const col = Object.fromEntries(Object.entries(FORM_KEYS).map(([k, p]) => [k, head.findIndex(h => h.includes(p))]));
  if (Object.values(col).some(i => i < 0)) throw new Error('설문 응답 CSV 가 아닙니다 (이름, 측정일, 체지방률, 골격근량, 인바디점수 칸이 있어야 합니다)');
  const how = head.findIndex(h => h.includes(FORM_OPT.how)); // 예전 설문은 없음
  return body.filter(r => r.some(c => c.trim())).map(r => {
    const manual = how >= 0 && (r[how] ?? '').trim() !== 'QR';
    return {
      file: `설문 ${r[0] ?? ''}`, from: how < 0 ? '설문' : manual ? '' : '설문(QR)', qr: '', id: '', note: manual ? '직접 입력' : '',
      ...Object.fromEntries(Object.entries(col).map(([k, i]) => [k, (r[i] ?? '').trim()])),
      date: normDate(r[col.date]),
    };
  });
}

// 파일 바이트 -> 응답 행. 구글 시트 CSV 는 UTF-8, 엑셀에서 열었다 저장하면 CP949 라 둘 다 해 본다
export function formRowsFromBytes(buf) {
  try { return formRows(new TextDecoder().decode(buf)); }
  catch (e) {
    try { return formRows(new TextDecoder('euc-kr').decode(buf)); } catch { throw e; }
  }
}
