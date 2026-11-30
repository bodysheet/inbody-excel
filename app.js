import { parseIBData, people, quarterTitle, parseSteps, RATE, saveData, loadData, formRowsFromBytes, rowKey, appSpec, sheetRows, stepLines, normDate, VITALS, vitalRecs, monthAvg } from './lib.js';
import { readQR, loadScript } from './qr.js';
const excel = () => loadScript('exceljs.min.js'); // 엑셀을 읽거나 만들 때만 (950KB)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // 라이브러리, 글꼴 보관
import { appScript } from './appscript.js';
import { watchVersion } from './ver.js';
watchVersion(); // 아래쪽 판번호, 새 판이면 위쪽 새로 고침 버튼

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const rows = [];        // 사진 한 장 = 한 행
const seen = new Set(); // 같은 결과지(QR 글자)를 두 번 올리면 건너뜀

// ---- 탭
document.querySelectorAll('nav button').forEach(b => (b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('main section').forEach(s => (s.hidden = s.id !== b.dataset.tab));
}));

// ---- 사진 받기: 눌러서 고르기, 페이지 어디든 끌어 놓기
$('#files').onchange = e => { add([...e.target.files]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('#drop').classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('#drop').classList.remove('over'); });
addEventListener('drop', e => {
  e.preventDefault(); $('#drop').classList.remove('over');
  add([...e.dataTransfer.files]);
});

const kind = f => (/\.json$/i.test(f.name) ? 'json' : /\.csv$/i.test(f.name) ? 'csv' : /\.xlsx$/i.test(f.name) ? 'xlsx'
  : f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name) ? 'image' : 'other');

// 시트를 통째로 받은 엑셀(.xlsx) -> 탭 이름별 표(글자). 날짜 칸은 2026-07-01 09:00 꼴, 링크 칸은 글자
const cellText = v => v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ')
  : typeof v === 'object' ? String(typeof v.text === 'string' ? v.text : v.hyperlink ?? v.result ?? v.richText?.map(t => t.text).join('') ?? '') : String(v);
async function sheetTabs(file) {
  await excel();
  const wb = new ExcelJS.Workbook(), out = {};
  await wb.xlsx.load(await file.arrayBuffer());
  wb.eachSheet(ws => {
    const t = [];
    ws.eachRow(row => t.push(Array.from(row.values.slice(1), cellText)));
    out[ws.name] = t;
  });
  return out;
}

// 사진, 작업 파일(JSON), 응답 시트(CSV, 엑셀)를 같은 자리에서 받는다
async function add(files) {
  for (const file of files) {
    try {
      if (kind(file) === 'json') { merge(loadData(await file.text())); continue; }
      if (kind(file) === 'csv') { merge({ rows: formRowsFromBytes(await file.arrayBuffer()) }); continue; }
      if (kind(file) === 'xlsx') { // 인바디(예전 판은 응답) 탭 -> 사진 표, 걸음수 탭 -> 걸음수 화면. 혈압, 혈당은 시트에서 봄
        const t = await sheetTabs(file), got = [];
        for (const n of ['인바디', '응답']) if (t[n]?.length > 1) { merge({ rows: sheetRows(t[n]) }); got.push(n); }
        if (t.걸음수?.length > 1) { merge({ steps: stepLines(t.걸음수) }); got.push('걸음수'); }
        for (const k of ['혈압', '혈당']) if (t[k]?.length > 1) { addVitals(k, vitalRecs(t[k], k)); got.push(k); }
        if (!got.length) throw new Error('인바디, 걸음수, 혈압, 혈당 기록이 있는 시트가 아닙니다');
        continue;
      }
      if (kind(file) === 'other') throw new Error('사진, 작업 파일(JSON), 응답 시트(CSV, 엑셀)만 넣을 수 있습니다');
    } catch (e) {
      alert(`${file.name}: ${e.message}`);
      continue;
    }
    $('nav button[data-tab="inbody"]').click();
    const row = { file: file.name, from: '', url: URL.createObjectURL(file), qr: '', name: '', id: '', date: '', pbf: '', smm: '', score: '', note: '' };
    try {
      const text = await readQR(file);
      if (text && seen.has(text)) { URL.revokeObjectURL(row.url); continue; }
      const v = text && parseIBData(text);
      if (v) {
        seen.add(text);
        Object.assign(row, { from: 'QR', qr: text, id: v.id, date: v.date, pbf: v.pbf, smm: v.smm, score: v.score, note: v.ok ? '' : '값 확인' });
      } else row.note = text ? 'QR 형식 다름' : 'QR 못 읽음';
    } catch {
      row.note = '사진 못 엶 (HEIC 면 JPG 로)';
    }
    row.name = rows.find(r => r.id && r.id === row.id && r.name)?.name || '';
    rows.push(row);
    render();
  }
}

// 불러온 행을 뒤에 붙인다. 이미 있는 행(같은 QR, 같은 값)은 건너뛰어 두 번 불러와도 겹치지 않음
function merge({ title, rows: add = [], steps }) {
  const have = new Set(rows.map(rowKey));
  for (const r of add) {
    if (have.has(rowKey(r))) continue;
    have.add(rowKey(r));
    if (r.qr) seen.add(r.qr);
    rows.push({ ...r, url: '' });
  }
  if (title && !$('#title').dataset.touched) { $('#title').value = title; $('#title').dataset.touched = 1; }
  const t = $('#stepText');
  if (steps && !t.value.includes(steps)) { t.value = t.value ? `${t.value.trimEnd()}\n${steps}` : steps; t.oninput(); }
  render();
}

// 작업 저장: 표의 값, 제목, 걸음수 글자를 JSON 으로 (사진은 빠짐)
$('#save').onclick = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const blob = new Blob([saveData($('#title').value, rows, $('#stepText').value)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `인바디작업_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// 제출 서버 코드 복사(모을 폴더, 개인 링크 앞부분을 넣어서). 클립보드가 막히면 글상자에 보여 줌
$('#copyForm').onclick = async () => {
  const v = $('#homeUrl').value.trim(), id = /^https:\/\/drive\.google\.com\/.*folders\/([-\w]{25,})/.exec(v)?.[1];
  $('#homeOut').textContent = v && !id ? ' 드라이브 폴더 주소가 아닙니다 (https://drive.google.com/drive/folders/...)' : '';
  if (v && !id) return;
  const spec = appSpec($('#appUrl').value); // 웹 앱 URL 을 모르면 개인 링크는 비워 둠(서버 로그가 알려 줌)
  const code = appScript({ home: id ? 'https://drive.google.com/drive/folders/' + id : '', link: spec ? `${new URL('submit.html', location.href).href}#app=${spec}&` : '' });
  try {
    await navigator.clipboard.writeText(code);
    $('#copyForm').textContent = '복사했습니다';
  } catch {
    Object.assign($('#formCode'), { hidden: false, value: code }).select();
  }
};

// 웹 앱 URL -> 사람들에게 보낼 제출 주소 (submit.html#웹앱번호)
$('#appUrl').oninput = e => {
  const spec = appSpec(e.target.value), out = $('#appOut');
  if (!e.target.value.trim()) return (out.textContent = '');
  if (!spec) return (out.textContent = ' 웹 앱 URL 이 아닙니다 (https://script.google.com/macros/s/.../exec)');
  const link = new URL('submit.html', location.href).href + '#' + spec;
  out.innerHTML = `<br>제출 주소: <a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a> <button class="main" id="copyLink">주소 복사</button>`;
  $('#copyLink').onclick = async () => { try { await navigator.clipboard.writeText(link); $('#copyLink').textContent = '복사했습니다'; } catch { prompt('복사해 쓰세요', link); } };
};

// ---- 사진 표 (모든 칸 고칠 수 있음)
const COLS = [['name', '이름', 'l', 8], ['emp', '사번', 'l', 6], ['id', '회원번호', 'l', 11], ['date', '검사일시', 'l', 15], ['pbf', '체지방률(%)', '', 5], ['smm', '골격근량(kg)', '', 5], ['score', '인바디점수', '', 4]];

function render() {
  $('#photos').innerHTML = !rows.length ? '' :
    `<tr><th>사진</th>${COLS.map(c => `<th>${c[1]}</th>`).join('')}<th>상태</th><th></th></tr>` +
    rows.map((r, i) => `<tr class="${r.note ? 'warn' : ''}">
      <td>${r.url ? `<a href="${r.url}" target="_blank" title="${esc(r.file)}"><img src="${r.url}" alt="${esc(r.file)}"></a>` : /^https:\/\//.test(r.photo || '') ? `<a href="${esc(r.photo)}" target="_blank" rel="noopener">사진 보기</a>` : `<span title="${esc(r.file)}">-</span>`}</td>
      ${COLS.map(([k, label, cl, size]) => `<td class="${cl}"><input size="${size}" data-i="${i}" data-k="${k}" value="${esc(r[k])}" aria-label="${label}"${cl ? '' : ' inputmode="decimal"'}></td>`).join('')}
      <td class="l">${esc(r.note || r.from)}</td><td><button class="x" data-del="${i}" title="이 사진 빼기">×</button></td></tr>`).join('');
  renderPeople();
}

$('#photos').addEventListener('input', e => {
  const { i, k } = e.target.dataset;
  if (!k) return;
  const r = rows[i];
  r[k] = e.target.value;
  if (k === 'name' && r.id) rows.forEach((o, j) => {
    if (j != i && o.id === r.id) { o.name = r.name; $(`#photos input[data-i="${j}"][data-k="name"]`).value = r.name; }
  });
  renderPeople();
});
$('#photos').addEventListener('click', e => {
  const i = e.target.dataset.del;
  if (i == null) return;
  URL.revokeObjectURL(rows[i].url); seen.delete(rows[i].qr); rows.splice(i, 1); render();
});
$('#title').oninput = e => (e.target.dataset.touched = 1);

// ---- 사람별 결과 (엑셀과 같은 모양)
const HEAD = ['이름', '기준 체지방률(%)', '기준 골격근량(kg)', '기준 인바디점수', '최근 체지방률(%)', '최근 골격근량(kg)', '최근 인바디점수',
  RATE ? '체지방률 감소율(%)' : '체지방률 감소(%p)', RATE ? '골격근량 변화율(%)' : '골격근량 변화량(kg)', '인바디점수 변화'];
const line = p => [p.name || p.id, p.base.pbf, p.base.smm, p.base.score, p.last?.pbf, p.last?.smm, p.last?.score, p.d?.pbf, p.d?.smm, p.d?.score];
const sign = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');

// 기간: 시트에 여러 분기가 쌓이므로 엑셀에 넣을 측정일 범위 (비우면 전부)
const inPeriod = d => { const t = normDate(d).slice(0, 10), a = $('#from').value, b = $('#to').value; return (!a || t >= a) && (!b || t <= b); };
const picked = () => rows.filter(r => inPeriod(r.date));
$('#from').oninput = $('#to').oninput = () => { renderPeople(); $('#stepText').oninput(); renderVitals(); };

function renderPeople() {
  if (!$('#title').dataset.touched) $('#title').value = quarterTitle(picked().map(r => r.date));
  const ps = people(picked());
  $('#xlsx').disabled = !ps.length;
  $('#people').innerHTML = !ps.length ? '' :
    `<tr>${HEAD.map(h => `<th>${h}</th>`).join('')}</tr>` +
    ps.map(p => `<tr>${line(p).map((v, j) => `<td class="${j === 0 ? 'l' : j === 7 || j === 8 ? sign(v) : ''}">${esc(v)}</td>`).join('')}</tr>`).join('');
}

// ---- 엑셀
const thin = { style: 'thin', color: { argb: 'FFBFBFBF' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const blueHead = c => {
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0055A6' } };
  c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  c.alignment = { horizontal: 'center', vertical: 'middle' };
};
function grid(ws, r1, r2, c2) {
  for (let r = r1; r <= r2; r++) for (let c = 1; c <= c2; c++) ws.getCell(r, c).border = box;
}
async function save(wb, name) {
  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name.replace(/[\\/:*?"<>|]/g, '_') });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('#xlsx').onclick = async () => {
  await excel();
  const title = $('#title').value.trim();
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('인바디');
  ws.columns = HEAD.map((_, j) => ({ width: j ? 18 : 10 }));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow(HEAD).eachCell(blueHead);
  for (const p of people(picked())) {
    const v = line(p), r = ws.rowCount + 1, row = ws.addRow(v.slice(0, 7));
    // 변화 칸은 수식(결과값도 같이 넣어 미리보기에서도 보임)
    const f = [RATE ? `ROUND((B${r}-E${r})/B${r}*100,2)` : `ROUND(B${r}-E${r},1)`, RATE ? `ROUND((F${r}-C${r})/C${r}*100,2)` : `ROUND(F${r}-C${r},1)`, `G${r}-D${r}`];
    f.forEach((formula, j) => { if (v[7 + j] != null) row.getCell(8 + j).value = { formula, result: v[7 + j] }; });
  }
  [8, 9].forEach(c => (ws.getColumn(c).numFmt = '[Color10]General;[Red]-General;General')); // 늘면 초록, 줄면 빨강
  grid(ws, 2, ws.rowCount, HEAD.length);
  save(wb, `인바디_${title}.xlsx`);
};

// ---- 걸음수: 글자 줄(시트 걸음수 탭에서 오거나 직접 붙여 넣음). 연도까지 있는 줄은 위 기간으로 거름
// shortcut: 달은 숫자만 봄(연도 무시), 기간을 한 해 안으로 잡아 쓴다. 해를 넘겨 보려면 parseSteps 가 연-월로 묶게 바꾼다
const stepText = () => $('#stepText').value.split('\n').filter(l => { const d = /\d{4}-\d{2}-\d{2}/.exec(l)?.[0]; return !d || inPeriod(d); }).join('\n');
$('#stepText').oninput = () => {
  const { months, rows: rs } = parseSteps(stepText());
  $('#stepXlsx').disabled = !rs.length;
  $('#stepTable').innerHTML = !rs.length ? '' :
    `<tr>${months.map(m => `<th>${m}월 걸음수</th>`).join('')}<th>이름</th><th colspan="${Math.max(...rs.map(p => p.dates.length))}">운동인증</th></tr>` +
    rs.map(p => `<tr>${months.map(m => `<td>${p.months[m]?.toLocaleString() ?? ''}</td>`).join('')}<td class="l">${esc(p.name)}</td>${p.dates.map(d => `<td>${d}</td>`).join('')}</tr>`).join('');
};

$('#stepXlsx').onclick = async () => {
  await excel();
  const { months, rows: rs } = parseSteps(stepText());
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('걸음수');
  const nm = months.length, nd = Math.max(1, ...rs.map(p => p.dates.length));
  ws.addRow([...months.map(m => `${m}월`), '이름', '운동인증']).font = { bold: true };
  ws.addRow(['걸음수']).font = { bold: true };
  ws.mergeCells(1, nm + 1, 2, nm + 1);
  ws.getCell(1, nm + 1).alignment = { horizontal: 'center', vertical: 'middle' };
  for (const p of rs) ws.addRow([...months.map(m => p.months[m] ?? null), p.name, ...p.dates]);
  months.forEach((_, j) => (ws.getColumn(j + 1).numFmt = '#,##0'));
  for (let c = nm + 2; c <= nm + 1 + nd; c++) ws.getColumn(c).alignment = { horizontal: 'right' };
  grid(ws, 1, ws.rowCount, nm + 1 + nd);
  save(wb, '걸음수.xlsx');
};

// ---- 혈압, 혈당: 시트 엑셀의 혈압, 혈당 탭 -> 사람, 달마다 횟수와 평균 (위 기간으로 거름). 같은 파일을 두 번 놓아도 겹치지 않음
// shortcut: 작업 저장(JSON)에는 들어가지 않음, 이어 할 때는 시트 엑셀을 다시 놓는다
const vit = { 혈압: [], 혈당: [] }, vitSeen = new Set();
function addVitals(kind, recs) {
  for (const r of recs) { const k = kind + JSON.stringify(r); if (!vitSeen.has(k)) { vitSeen.add(k); vit[kind].push(r); } }
  renderVitals();
}
const vHead = kind => ['이름(사번)', '달', '횟수', ...VITALS[kind].map(c => `${c.replace(/\(.*\)$/, '')} 평균`)];
const vRows = kind => monthAvg(vit[kind].filter(r => inPeriod(r.date)), VITALS[kind]).map(o => [o.name, o.month, o.n, ...o.avg]);
function renderVitals() {
  for (const [kind, id] of [['혈압', '#bpTable'], ['혈당', '#glTable']]) {
    const rs = vRows(kind);
    $(id).innerHTML = !rs.length ? '' : `<tr>${vHead(kind).map(h => `<th>${h}</th>`).join('')}</tr>` +
      rs.map(r => `<tr>${r.map((v, j) => `<td class="${j < 2 ? 'l' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('');
  }
  $('#vitalXlsx').disabled = !vRows('혈압').length && !vRows('혈당').length;
}
$('#vitalXlsx').onclick = async () => {
  await excel();
  const wb = new ExcelJS.Workbook();
  for (const kind of ['혈압', '혈당']) {
    const ws = wb.addWorksheet(kind), head = vHead(kind);
    ws.columns = head.map((_, j) => ({ width: j ? 12 : 16 }));
    ws.addRow(head).eachCell(blueHead);
    for (const r of vRows(kind)) ws.addRow(r);
    grid(ws, 1, ws.rowCount, head.length);
  }
  save(wb, `혈압혈당_${$('#title').value.trim()}.xlsx`);
};
