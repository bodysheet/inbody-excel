// node --test   (실제 결과지 QR 에서 회원번호, 기기번호, 키, 나이, 날짜만 가짜로 바꾼 글자)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIBData, people, quarterTitle, parseSteps, RATE, saveData, loadData, rowKey, parseCSV, formRows } from './lib.js';

const QR = 'https://qrcode.inbody.com?IBData=270-00000000000001000000000!!!!!!!!!!!!!!!!!17500400M20260701080000013901160142048304000489012800920185051004330529069708250654088410720398107901111023601560840820-0005-0005!0000187500830080009005120841072905000000000000000000003254328202372497252728592882020521742209PASS00129004450115048103690769022000200150008511121001111221111100820270-2DM-0416!!!!0185023000000100020010700';

test('QR 값 (결과지 인쇄 값과 같음)', () => {
  assert.deepEqual(parseIBData(QR), { id: '01000000000', date: '2026-07-01 08:00', fat: 12.8, weight: 82.5, smm: 39.8, pbf: 15.6, score: 84, ok: true });
  assert.equal(parseIBData('https://example.com'), null);
  assert.equal(parseIBData(QR.replace('270-', '570-')), null);
  assert.equal(parseIBData(QR.replace('01560840', '01990840')).ok, false); // 체지방률이 체지방량/체중 과 안 맞으면 확인 표시
});

test('사람별 기준, 최근, 변화', () => {
  const r = (name, id, date, pbf, smm, score) => ({ file: date, name, id, date, pbf, smm, score });
  const ps = people([
    r('', '010A', '2026-09-20 08:00', '27.3', '33', '70'),
    r('', '010A', '2026-07-01 08:00', '26.7', '32.9', '70'),
    r('김', '', '2026-07-02 08:00', 33.8, 32.1, 60),
    r('', '', '', '', '', ''), // 못 읽은 사진은 빠짐
  ]);
  assert.equal(ps.length, 2);
  assert.equal(ps[0].name, '김'); // 이름 있는 사람 먼저
  assert.equal(ps[0].last, null);
  assert.equal(ps[1].base.pbf, 26.7); // 이른 날짜가 기준
  assert.deepEqual(ps[1].d, RATE ? { pbf: -2.25, smm: 0.3, score: 0 } : { pbf: -0.6, smm: 0.1, score: 0 });
});

test('분기 제목', () => {
  assert.equal(quarterTitle(['2026-04-02 08:00', '2026-08-30 08:00']), '3분기(7월~9월)');
  assert.equal(quarterTitle(['2026-11-04 07:49']), '4분기(10월~12월)');
});

test('걸음수 임시 형식', () => {
  const { months, rows } = parseSteps('홍길동\t4/3\t12,345\n홍길동 2026-06-01 100\n홍길동 4/3\n이몽룡\t5/5\n\n아무 글자');
  assert.deepEqual(months, [4, 5, 6]);
  assert.deepEqual(rows[0], { name: '홍길동', months: { 4: 12345, 6: 100 }, dates: ['4/3', '6/1'] });
  assert.deepEqual(rows[1], { name: '이몽룡', months: {}, dates: ['5/5'] });
});

test('작업 파일 저장, 불러오기', () => {
  const rows = [{ file: 'a.jpg', from: 'QR', qr: 'Q1', name: '김', id: '010', date: '2026-07-01 08:00', pbf: 25, smm: 30, score: 70, note: '', url: 'blob:x' }];
  const d = loadData(saveData('3분기(7월~9월)', rows, '김 4/3'));
  assert.equal(d.title, '3분기(7월~9월)');
  assert.equal(d.steps, '김 4/3');
  assert.deepEqual(d.rows[0], { file: 'a.jpg', from: 'QR', qr: 'Q1', name: '김', emp: '', id: '010', date: '2026-07-01 08:00', pbf: '25', smm: '30', score: '70', note: '', photo: '' }); // url(올린 사진)은 안 들어감
  assert.equal(rowKey(d.rows[0]), 'Q1');
  assert.throws(() => loadData('{"rows":[]}'), /작업 파일/);
  assert.throws(() => loadData('not json'));
  const odd = loadData('{"app":"inbody-excel","rows":[null,{"name":{"x":1},"pbf":"<b>"}]}'); // 이상한 값은 글자로
  assert.equal(odd.rows.length, 1);
  assert.equal(odd.rows[0].name, '[object Object]');
});


test('응답 시트 CSV', () => {
  assert.deepEqual(parseCSV('a,"b,c","d""e"\r\n1,"줄\n바꿈",3'), [['a', 'b,c', 'd"e'], ['1', '줄\n바꿈', '3']]);
  const r = formRows('\uFEFF제출 시각,이름,측정일,체지방률(%),골격근량(kg),인바디점수\n2026. 11. 4 오전 8:00:00,홍길동,2026-11-04 07:49,15.6,39.8,84\n,,,,,\n');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].file, r[0].from, r[0].name, r[0].date, r[0].pbf], ['제출 2026. 11. 4 오전 8:00:00', '제출', '홍길동', '2026-11-04 07:49', '15.6']);
  assert.throws(() => formRows('a,b\n1,2'), /응답 시트 CSV/);
});
