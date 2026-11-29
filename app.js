import { parseIBData, people, quarterTitle, parseSteps, RATE } from './lib.js';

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
  if (!$('#inbody').hidden) add([...e.dataTransfer.files]);
});

async function readQR(file) {
  const bmp = await createImageBitmap(file); // 크롬은 HEIC 를 못 연다 -> 예외
  for (const max of [2000, 4000]) { // 큰 사진은 줄여서 먼저(빠름), 못 읽으면 크게
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const q = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    if (q) return q.data;
    if (k === 1) break;
  }
  return null;
}

async function add(files) {
  for (const file of files) {
    const row = { file: file.name, url: URL.createObjectURL(file), qr: '', name: '', id: '', date: '', pbf: '', smm: '', score: '', note: '' };
    try {
      const text = await readQR(file);
      if (text && seen.has(text)) { URL.revokeObjectURL(row.url); continue; }
      const v = text && parseIBData(text);
      if (v) {
        seen.add(text);
        Object.assign(row, { qr: text, id: v.id, date: v.date, pbf: v.pbf, smm: v.smm, score: v.score, note: v.ok ? '' : '값 확인' });
      } else row.note = text ? 'QR 형식 다름' : 'QR 못 읽음';
    } catch {
      row.note = '사진 못 엶 (HEIC 면 JPG 로)';
    }
    row.name = rows.find(r => r.id && r.id === row.id && r.name)?.name || '';
    rows.push(row);
    render();
  }
}

// ---- 사진 표 (모든 칸 고칠 수 있음)
const COLS = [['name', '이름', 'l', 8], ['id', '회원번호', 'l', 11], ['date', '검사일시', 'l', 15], ['pbf', '체지방률(%)', '', 5], ['smm', '골격근량(kg)', '', 5], ['score', '인바디점수', '', 4]];

function render() {
  $('#photos').innerHTML = !rows.length ? '' :
    `<tr><th>사진</th>${COLS.map(c => `<th>${c[1]}</th>`).join('')}<th>상태</th><th></th></tr>` +
    rows.map((r, i) => `<tr class="${r.note ? 'warn' : ''}">
      <td><a href="${r.url}" target="_blank" title="${esc(r.file)}"><img src="${r.url}" alt="${esc(r.file)}"></a></td>
      ${COLS.map(([k, , cl, size]) => `<td class="${cl}"><input size="${size}" data-i="${i}" data-k="${k}" value="${esc(r[k])}" aria-label="${k}"${cl ? '' : ' inputmode="decimal"'}></td>`).join('')}
      <td class="l">${esc(r.note || 'QR')}</td><td><button class="x" data-del="${i}" title="이 사진 빼기">×</button></td></tr>`).join('');
  if (!$('#title').dataset.touched) $('#title').value = quarterTitle(rows.map(r => r.date));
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

function renderPeople() {
  const ps = people(rows);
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

$('#xlsx').onclick = () => {
  const title = $('#title').value.trim();
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('인바디');
  ws.columns = HEAD.map((_, j) => ({ width: j ? 18 : 10 }));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow(HEAD).eachCell(blueHead);
  for (const p of people(rows)) {
    const v = line(p), r = ws.rowCount + 1, row = ws.addRow(v.slice(0, 7));
    // 변화 칸은 수식(결과값도 같이 넣어 미리보기에서도 보임)
    const f = [RATE ? `ROUND((B${r}-E${r})/B${r}*100,2)` : `ROUND(B${r}-E${r},1)`, RATE ? `ROUND((F${r}-C${r})/C${r}*100,2)` : `ROUND(F${r}-C${r},1)`, `G${r}-D${r}`];
    f.forEach((formula, j) => { if (v[7 + j] != null) row.getCell(8 + j).value = { formula, result: v[7 + j] }; });
  }
  [8, 9].forEach(c => (ws.getColumn(c).numFmt = '[Color10]General;[Red]-General;General')); // 늘면 초록, 줄면 빨강
  grid(ws, 2, ws.rowCount, HEAD.length);
  save(wb, `인바디_${title}.xlsx`);
};

// ---- 걸음수 (임시)
$('#stepText').oninput = () => {
  const { months, rows: rs } = parseSteps($('#stepText').value);
  $('#stepXlsx').disabled = !rs.length;
  $('#stepTable').innerHTML = !rs.length ? '' :
    `<tr>${months.map(m => `<th>${m}월 걸음수</th>`).join('')}<th>이름</th><th colspan="${Math.max(...rs.map(p => p.dates.length))}">운동인증</th></tr>` +
    rs.map(p => `<tr>${months.map(m => `<td>${p.months[m]?.toLocaleString() ?? ''}</td>`).join('')}<td class="l">${esc(p.name)}</td>${p.dates.map(d => `<td>${d}</td>`).join('')}</tr>`).join('');
};

$('#stepXlsx').onclick = () => {
  const { months, rows: rs } = parseSteps($('#stepText').value);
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
