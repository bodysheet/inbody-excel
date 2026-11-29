// 여러 경우를 모은 시험 (node --test). 모든 값은 가짜. 실제 결과지 QR 에서 회원번호, 기기번호, 키, 나이, 날짜를 바꾼 글자를 바탕으로 만든다
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './lib.js';
import { formScript } from './formscript.js';

const BASE = 'https://qrcode.inbody.com?IBData=270-00000000000001000000000!!!!!!!!!!!!!!!!!17500400M20260701080000013901160142048304000489012800920185051004330529069708250654088410720398107901111023601560840820-0005-0005!0000187500830080009005120841072905000000000000000000003254328202372497252728592882020521742209PASS00129004450115048103690769022000200150008511121001111221111100820270-2DM-0416!!!!0185023000000100020010700';

// QR 글자 만들기: 위치 24 체지방량, 52 체중, 68 골격근량, 85 체지방률(4자리, 10배), 89 점수(3자리)
function mk({ id = '01000000000', sex = 'M', date = '20260701080000', fat = '0128', weight = '0825', smm = '0398', pbf = '0156', score = '084' } = {}) {
  const [, pre, b] = /^(.*?)M20\d{12}(\d+.*)$/.exec(BASE.replace('01000000000!!!!!!!!!!!!!!!!!', id.padEnd(28, '!')));
  const body = b.slice(0, 24) + fat + b.slice(28, 52) + weight + b.slice(56, 68) + smm + b.slice(72, 85) + pbf + score + b.slice(92);
  return pre + sex + date + body;
}

test('QR: 기본, 여성, 100kg 넘음, 점수 100', () => {
  assert.deepEqual(L.parseIBData(mk()), { id: '01000000000', date: '2026-07-01 08:00', fat: 12.8, weight: 82.5, smm: 39.8, pbf: 15.6, score: 84, ok: true });
  assert.equal(L.parseIBData(mk({ sex: 'F' })).ok, true);
  const big = L.parseIBData(mk({ fat: '0160', weight: '1025', pbf: '0156', score: '100' }));
  assert.deepEqual([big.weight, big.fat, big.pbf, big.score, big.ok], [102.5, 16, 15.6, 100, true]);
});

test('QR: 회원번호 없음, 글자 섞인 회원번호, 자정, 뒤에 붙은 주소', () => {
  assert.equal(L.parseIBData(mk({ id: '' })).id, '');
  assert.equal(L.parseIBData(mk({ id: 'AB-12' })).id, 'AB-12');
  assert.equal(L.parseIBData(mk({ date: '20261231235900' })).date, '2026-12-31 23:59');
  assert.equal(L.parseIBData(mk() + '&lang=ko').score, 84);
});

test('QR: 못 쓰는 글자는 null, 어긋난 값은 ok=false', () => {
  for (const t of ['', undefined, null, 'https://example.com', mk().slice(0, 150), mk().replace('270-', '570-'), 'IBData=270-abc']) assert.equal(L.parseIBData(t), null, String(t));
  assert.equal(L.parseIBData(mk({ pbf: '0300' })).ok, false); // 체지방률 30 인데 체지방량/체중은 15.5
  assert.equal(L.parseIBData(mk({ score: '010' })).ok, false); // 점수 범위 밖
});

// 사용자가 준 실제 분기 엑셀(이름 가림)의 숫자를 그대로 재현하는지
const Q2 = [ // 2분기: 기준 pbf smm score, 최근 pbf smm score, 감소율, 변화율, 점수 변화 (비율 방식)
  [26.7, 32.9, 70, 27.3, 33, 70, -2.25, 0.3, 0], [29.4, 34.9, 73, 29.3, 34.8, 73, 0.34, -0.29, 0], [26.1, 37, 72, 27.9, 36.9, 70, -6.9, -0.27, -2],
  [20.9, 32.6, 76, 19.7, 32.9, 77, 5.74, 0.92, 1], [28.7, 35.2, 72, 27.9, 36.3, 74, 2.79, 3.12, 2], [33.6, 38.4, 68, 32, 38.9, 71, 4.76, 1.3, 3],
  [25.4, 32.7, 67, 27.3, 31.8, 64, -7.48, -2.75, -3], [19.6, 31.4, 79, 20.1, 30.9, 77, -2.55, -1.59, -2], [29.4, 36.6, 75, 29.9, 35.2, 73, -1.7, -3.83, -2],
  [20.8, 30.3, 75, 19.4, 29.7, 75, 6.73, -1.98, 0], [33.2, 44.1, 75, 33.1, 43.1, 74, 0.3, -2.27, -1], [24, 37.6, 78, 22.8, 37.5, 79, 5, -0.27, 1],
  [37.6, 33.8, 58, 35.4, 33.5, 61, 5.85, -0.89, 3], [27.4, 37.1, 79, 22.4, 35.5, 82, 18.25, -4.31, 3], [29.4, 36.9, 66, 25.2, 38.1, 73, 14.29, 3.25, 7],
  [19.5, 39.5, 82, 18, 39.9, 85, 7.69, 1.01, 3], [26.7, 35.4, 71, 23.1, 37.8, 79, 13.48, 6.78, 8], [33.2, 28.1, 59, 33.8, 27.8, 58, -1.81, -1.07, -1],
  [31.7, 30.5, 61, 30.4, 30.5, 63, 4.1, 0, 2],
];
const Q3 = [ // 3분기: 차이 방식
  [33.8, 32.1, 60, 32, 30.4, 61, 1.8, -1.7, 1], [27.3, 31.8, 64, 25.6, 32, 66, 1.7, 0.2, 2], [2.5, 18.7, 75, 24.3, 33.4, 72, -21.8, 14.7, -3], [27.9, 36.3, 74, 25.3, 36.5, 78, 2.6, 0.2, 4],
];
const chg = (r, rate) => L.change({ pbf: r[0], smm: r[1], score: r[2] }, { pbf: r[3], smm: r[4], score: r[5] }, rate);
test('변화 계산: 2분기 엑셀(비율 방식) 19명 그대로', () => { for (const r of Q2) assert.deepEqual(chg(r, true), { pbf: r[6], smm: r[7], score: r[8] }, String(r)); });
test('변화 계산: 3분기 엑셀(차이 방식) 4명 그대로', () => { for (const r of Q3) assert.deepEqual(chg(r, false), { pbf: r[6], smm: r[7], score: r[8] }, String(r)); });
test('변화 계산: 빈 값은 그 칸만 비움', () => {
  assert.deepEqual(L.change({ pbf: 20, smm: null, score: 70 }, { pbf: 19, smm: 30, score: null }, false), { pbf: 1, smm: null, score: null });
});

test('날짜 맞추기', () => {
  const cases = {
    '2026-11-04 07:49': '2026-11-04 07:49', '2026. 11. 4 오전 7:49:00': '2026-11-04 07:49', '2026. 11. 4 오후 7:49:00': '2026-11-04 19:49',
    '2026. 11. 4 오후 12:05:00': '2026-11-04 12:05', '2026. 11. 4 오전 12:05:00': '2026-11-04 00:05', '2026.11.4': '2026-11-04', '2026. 11. 4.': '2026-11-04',
    '2026/11/04 19:49:00': '2026-11-04 19:49', '11/4/2026 7:49:00 PM': '2026-11-04 19:49', '11/4/2026': '2026-11-04', ' 2026-1-5 ': '2026-01-05', 'abc': 'abc', '': '',
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(L.normDate(a), b, a);
});

test('분기 제목: 끝 날짜의 분기, 시트 날짜 꼴도', () => {
  assert.equal(L.quarterTitle(['2026-01-15']), '1분기(1월~3월)');
  assert.equal(L.quarterTitle(['2026-03-31 23:59']), '1분기(1월~3월)');
  assert.equal(L.quarterTitle(['2026-04-01']), '2분기(4월~6월)');
  assert.equal(L.quarterTitle(['2026-02-01', '2026. 11. 4 오전 7:49:00']), '4분기(10월~12월)');
  const q = Math.ceil((new Date().getMonth() + 1) / 3);
  assert.equal(L.quarterTitle(['', 'abc']), `${q}분기(${q * 3 - 2}월~${q * 3}월)`);
});

const R = (o) => ({ file: '', name: '', id: '', date: '', pbf: '', smm: '', score: '', ...o });
test('사람 묶기: 3번 잰 사람은 처음이 기준, 마지막이 최근', () => {
  const ps = L.people([
    R({ name: '김', date: '2026-09-30 08:00', pbf: '20', smm: '30', score: '75' }),
    R({ name: '김', date: '2026-07-01 08:00', pbf: '22', smm: '29', score: '72' }),
    R({ name: '김', date: '2026-08-15 08:00', pbf: '21', smm: '29.5', score: '73' }),
  ]);
  assert.equal(ps.length, 1);
  assert.deepEqual([ps[0].base.pbf, ps[0].last.pbf], [22, 20]);
});

test('사람 묶기: 띄어쓰기 다른 이름, 이름 없으면 회원번호, 날짜 꼴 섞임', () => {
  const ps = L.people([
    R({ name: '홍 길동', date: '2026. 11. 4 오전 7:49:00', pbf: '18', smm: '35', score: '80' }), // 설문(시트가 날짜로 바꾼 꼴)
    R({ name: '홍길동', date: '2026-09-20 08:00', pbf: '20', smm: '34', score: '78' }),         // 사진
    R({ id: '010', date: '2026-07-01 08:00', pbf: '25', smm: '30', score: '70' }),
    R({ id: '010', date: '2026-09-01 08:00', pbf: '24', smm: '31', score: '71' }),
    R({ name: '', id: '', date: '', pbf: '', smm: '', score: '' }), // 값 없는 행(못 읽은 사진)은 빠짐
  ]);
  assert.equal(ps.length, 2);
  const hong = ps.find(p => p.name.startsWith('홍'));
  assert.deepEqual([hong.base.pbf, hong.last.pbf, hong.d.pbf], [20, 18, L.RATE ? 10 : 2]); // 9/20 사진이 기준, 11/4 설문이 최근
  assert.equal(ps[1].name, ''); // 이름 없는 사람은 뒤로
  assert.equal(ps[1].id, '010');
});

test('사람 묶기: 이름 가나다순, 사진 한 장이면 기준만', () => {
  const ps = L.people(['다', '가', '나'].map((name, i) => R({ name, date: `2026-07-0${i + 1}`, pbf: '20', smm: '30', score: '70' })));
  assert.deepEqual(ps.map(p => p.name), ['가', '나', '다']);
  assert.equal(ps[0].last, null);
  assert.equal(ps[0].d, null);
});

test('걸음수: 여러 꼴, 달 합계, 같은 날짜 한 번, 빈 달 채움', () => {
  const { months, rows } = L.parseSteps([
    '김철수\t2026.4.3.\t10,000', '김철수 4/3 5000', '김철수 2026-06-30 1', '이영희\t5/5', '제목 줄', '', '박 4-7 300',
  ].join('\n'));
  assert.deepEqual(months, [4, 5, 6]);
  assert.deepEqual(rows.find(r => r.name === '김철수'), { name: '김철수', months: { 4: 15000, 6: 1 }, dates: ['4/3', '6/30'] });
  assert.deepEqual(rows.find(r => r.name === '박').dates, ['4/7']);
  assert.equal(L.parseSteps('').rows.length, 0);
});

test('CSV 읽기: 따옴표, 칸 안 쉼표, 줄바꿈, 빈 칸, 끝 줄바꿈 없음', () => {
  assert.deepEqual(L.parseCSV('a,b\n"x, y","말""했다"\n,\n"여러\r\n줄",z'), [['a', 'b'], ['x, y', '말"했다'], ['', ''], ['여러\r\n줄', 'z']]);
  assert.deepEqual(L.parseCSV('only'), [['only']]);
});

test('설문 응답: 칸 순서가 달라도, 칸이 더 있어도, 시트 날짜 꼴도', () => {
  const csv = '인바디점수,동의,이름,골격근량(kg),비고,측정일,체지방률(%),타임스탬프\r\n84,동의합니다,"홍, 길동",39.8,,2026. 11. 4 오전 7:49:00,15.6,x\r\n71,동의합니다,김,30\r\n';
  const r = L.formRows(csv);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].name, r[0].date, r[0].pbf, r[0].smm, r[0].score], ['홍, 길동', '2026-11-04 07:49', '15.6', '39.8', '84']);
  assert.deepEqual([r[1].name, r[1].date, r[1].pbf], ['김', '', '']); // 모자란 칸은 빈 값
  assert.throws(() => L.formRows(''), /설문 응답 CSV/);
});

test('설문 응답: UTF-8, 엑셀에서 다시 저장한 CP949 둘 다', () => {
  const cp949 = Buffer.from('xbjA0726xcbHwSzAzLinLMP4waTAzyzDvMH2uea3/CglKSyw8bDdsdm3rihrZykswM652bXwwaG89g0KMjAyNi4gMTEuIDI5IL/AyMQgODoxNTozMizIq7Hmtb8sMjAyNi4gMTEuIDQgv8DA/CA3OjQ5OjAwLDE1LjYsMzkuOCw4NA0K', 'base64');
  for (const buf of [cp949, new TextEncoder().encode('﻿이름,측정일,체지방률,골격근량,인바디점수\n홍길동,2026-11-04 07:49,15.6,39.8,84\n')]) {
    const [r] = L.formRowsFromBytes(buf);
    assert.deepEqual([r.name, r.date, r.score], ['홍길동', '2026-11-04 07:49', '84']);
  }
  assert.throws(() => L.formRowsFromBytes(new TextEncoder().encode('a,b\n1,2')), /설문 응답 CSV/);
});

test('작업 파일: 여러 행 왕복, 다른 파일 거부, 긴 글자 자름', () => {
  const rows = Array.from({ length: 50 }, (_, i) => R({ file: `${i}.jpg`, from: 'QR', qr: `Q${i}`, name: `사람${i}`, date: '2026-07-01 08:00', pbf: 20 + i / 10 }));
  const d = L.loadData(L.saveData('제목', rows, ''));
  assert.equal(d.rows.length, 50);
  assert.equal(new Set(d.rows.map(L.rowKey)).size, 50);
  for (const bad of ['[]', '{}', '{"app":"other","rows":[]}', '{"app":"inbody-excel","rows":{}}']) assert.throws(() => L.loadData(bad), /작업 파일/, bad);
  assert.equal(L.loadData(JSON.stringify({ app: 'inbody-excel', rows: [{ name: 'x'.repeat(5000) }] })).rows[0].name.length, 2000);
});

const TPL = 'https://docs.google.com/forms/d/e/ID/viewform?usp=pp_url&entry.1=' + ['이름', '측정일', '체지방률', '골격근량', '인바디점수'].map((p, i) => (i ? `&entry.${i + 1}=` : '') + encodeURIComponent(p)).join('');
test('설문 링크: 특수 글자 이름, 빈 값(직접 입력), https 만', () => {
  assert.equal(L.formReady(TPL), true);
  assert.equal(L.formReady(TPL.replace('https:', 'http:')), false);
  assert.equal(L.formReady('not a url'), false);
  const name = '김&이=박#1 + 😀';
  const u = new URL(L.formLink(TPL, { name, date: '2026-11-04 07:49', pbf: 15.6, smm: 39.8, score: 84 }));
  assert.equal(u.searchParams.get('entry.1'), name);
  assert.equal(u.searchParams.get('usp'), 'pp_url');
  const blank = new URL(L.formLink(TPL, { name: '', date: '', pbf: '', smm: '', score: '' }));
  assert.deepEqual([1, 2, 3, 4, 5].map(i => blank.searchParams.get(`entry.${i}`)), ['', '', '', '', '']); // 자리 표시 글자가 남지 않음
});

test('설문 만들기 코드: 주소 검사, 자리 표시 글자, 보유 기간 줄', () => {
  const code = formScript('https://bodysheet.github.io/inbody-excel/submit.html');
  assert.match(code, /const P = \{"name":"이름","date":"측정일","pbf":"체지방률","smm":"골격근량","score":"인바디점수","how":"입력 방법"\}/);
  assert.match(code, /const KEEP = /);
  for (const bad of ['https://bodysheet.github.io/inbody-excel/submit.html로', 'submit.html', 'https://x/index.html'])
    assert.throws(() => new Function('FormApp', 'SpreadsheetApp', 'console', formScript(bad) + '\nmakeForm();')(), /SUBMIT_PAGE/, bad);
});

test('사람 묶기: 같은 측정일 두 번 제출은 하나로 (나중 것), 한 번뿐이면 기준만', () => {
  const ps = L.people([
    R({ name: '김', date: '2026-09-20 08:00', pbf: '22', smm: '30', score: '70' }),
    R({ name: '김', date: '2026. 9. 20 오전 8:00:00', pbf: '22.5', smm: '30', score: '70' }), // 같은 측정을 고쳐서 다시 냄
  ]);
  assert.equal(ps[0].last, null);
  assert.equal(ps[0].base.pbf, 22.5);
});

test('짧은 설문 표시 -> 사전 입력 링크', () => {
  const id = '1FAIpQLSf6nenN90jEVHi5hAHG2Rn22b2ZfT96HDT0HpUnZSeCeqZQzA';
  const t5 = L.formSpec(`${id}.1991326198.103372913.1604050995.596560532.138390771`);
  assert.equal(L.formReady(t5), true);
  assert.equal(new URL(L.formLink(t5, { name: '김', how: 'QR' })).searchParams.has('entry.0'), false); // 입력 방법 칸 없는 설문은 how 무시
  const t6 = L.formSpec(`${id}.1.2.3.4.5.6`.replace(/\.(\d)/g, '.10$1'));
  assert.equal(new URL(L.formLink(t6, { name: '김', date: '', pbf: '', smm: '', score: '', how: '직접 입력' })).searchParams.get('entry.106'), '직접 입력');
  for (const bad of ['', 'abc', `${id}.1`, `${id}.1001.1002.1003.1004`, `${id}.1001.1002.1003.1004.x005`, `short.1001.1002.1003.1004.1005`, `${id}.1001.1002.1003.1004.1005.1006.1007`])
    assert.equal(L.formSpec(bad), '', bad);
});

test('설문 응답: 입력 방법 칸이 있으면 직접 입력 행 표시', () => {
  const r = L.formRows('타임스탬프,이름,측정일,체지방률,골격근량,인바디점수,입력 방법\n1,가,2026-11-04 07:49,15,30,80,QR\n2,나,2026-11-04,16,31,81,직접 입력\n3,다,2026-11-04,17,32,82,\n');
  assert.deepEqual(r.map(x => [x.from, x.note]), [['설문(QR)', ''], ['', '직접 입력'], ['', '직접 입력']]);
});
