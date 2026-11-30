// 여러 경우를 모은 시험 (node --test). 모든 값은 가짜. 실제 결과지 QR 에서 회원번호, 기기번호, 키, 나이, 날짜를 바꾼 글자를 바탕으로 만든다
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './lib.js';
import { appScript } from './appscript.js';
import { fakeDrive, server, LINK, ym } from './tools/gasmock.js';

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

test('응답 시트: 칸 순서가 달라도, 칸이 더 있어도, 시트 날짜 꼴도', () => {
  const csv = '인바디점수,동의,이름,골격근량(kg),비고,측정일,체지방률(%),타임스탬프\r\n84,동의합니다,"홍, 길동",39.8,,2026. 11. 4 오전 7:49:00,15.6,x\r\n71,동의합니다,김,30\r\n';
  const r = L.formRows(csv);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].name, r[0].date, r[0].pbf, r[0].smm, r[0].score], ['홍, 길동', '2026-11-04 07:49', '15.6', '39.8', '84']);
  assert.deepEqual([r[1].name, r[1].date, r[1].pbf], ['김', '', '']); // 모자란 칸은 빈 값
  assert.throws(() => L.formRows(''), /응답 시트 CSV/);
});

test('응답 시트: UTF-8, 엑셀에서 다시 저장한 CP949 둘 다', () => {
  const cp949 = Buffer.from('xbjA0726xcbHwSzAzLinLMP4waTAzyzDvMH2uea3/CglKSyw8bDdsdm3rihrZykswM652bXwwaG89g0KMjAyNi4gMTEuIDI5IL/AyMQgODoxNTozMizIq7Hmtb8sMjAyNi4gMTEuIDQgv8DA/CA3OjQ5OjAwLDE1LjYsMzkuOCw4NA0K', 'base64');
  for (const buf of [cp949, new TextEncoder().encode('﻿이름,측정일,체지방률,골격근량,인바디점수\n홍길동,2026-11-04 07:49,15.6,39.8,84\n')]) {
    const [r] = L.formRowsFromBytes(buf);
    assert.deepEqual([r.name, r.date, r.score], ['홍길동', '2026-11-04 07:49', '84']);
  }
  assert.throws(() => L.formRowsFromBytes(new TextEncoder().encode('a,b\n1,2')), /응답 시트 CSV/);
});

test('작업 파일: 여러 행 왕복, 다른 파일 거부, 긴 글자 자름', () => {
  const rows = Array.from({ length: 50 }, (_, i) => R({ file: `${i}.jpg`, from: 'QR', qr: `Q${i}`, name: `사람${i}`, date: '2026-07-01 08:00', pbf: 20 + i / 10 }));
  const d = L.loadData(L.saveData('제목', rows, ''));
  assert.equal(d.rows.length, 50);
  assert.equal(new Set(d.rows.map(L.rowKey)).size, 50);
  for (const bad of ['[]', '{}', '{"app":"other","rows":[]}', '{"app":"inbody-excel","rows":{}}']) assert.throws(() => L.loadData(bad), /작업 파일/, bad);
  assert.equal(L.loadData(JSON.stringify({ app: 'inbody-excel', rows: [{ name: 'x'.repeat(5000) }] })).rows[0].name.length, 2000);
});

test('사람 묶기: 같은 측정일 두 번 제출은 하나로 (나중 것), 한 번뿐이면 기준만', () => {
  const ps = L.people([
    R({ name: '김', date: '2026-09-20 08:00', pbf: '22', smm: '30', score: '70' }),
    R({ name: '김', date: '2026. 9. 20 오전 8:00:00', pbf: '22.5', smm: '30', score: '70' }), // 같은 측정을 고쳐서 다시 냄
  ]);
  assert.equal(ps[0].last, null);
  assert.equal(ps[0].base.pbf, 22.5);
});


test('제출 서버 주소 <-> 짧은 표시 (개인, 회사 구글 계정)', () => {
  const id = 'AKfycbx' + 'A1b2C3d4E5f6G7h8I9j0'.repeat(3);
  assert.equal(L.appSpec(`https://script.google.com/macros/s/${id}/exec`), id);
  assert.equal(L.appSpec(` https://script.google.com/a/macros/example.co.kr/s/${id}/exec `), `example.co.kr~${id}`);
  assert.equal(L.appUrl(id), `https://script.google.com/macros/s/${id}/exec`);
  assert.equal(L.appUrl(`example.co.kr~${id}`), `https://script.google.com/a/macros/example.co.kr/s/${id}/exec`);
  for (const bad of ['', 'abc', `https://script.google.com/macros/s/${id}/dev`, `http://script.google.com/macros/s/${id}/exec`, `https://evil.example/macros/s/${id}/exec`, 'short~abc'])
    assert.equal(L.appSpec(bad) || L.appUrl(bad), '', bad);
});

test('QR 글자에서 회원번호 지우기, 값 대조 (조작 감지)', () => {
  const q = L.stripId(mk({ id: '01012345678' }));
  assert.ok(!q.includes('01012345678'));
  assert.equal(L.parseIBData(q).id, '');
  assert.equal(L.parseIBData(q).pbf, 15.6); // 값은 그대로
  const row = { qr: q, date: '2026-07-01 08:00', pbf: '15.6', smm: '39.8', score: '84' };
  assert.equal(L.qrMismatch(row), '');
  assert.equal(L.qrMismatch({ ...row, pbf: '12.0', score: '90' }), 'QR 과 다름: 체지방률, 점수');
  assert.equal(L.qrMismatch({ ...row, date: '2026. 7. 1 오전 8:00:00' }), ''); // 시트 날짜 꼴도 같은 날로
  assert.equal(L.qrMismatch({ ...row, qr: 'https://example.com' }), 'QR 글자 이상');
  assert.equal(L.qrMismatch({ ...row, qr: '' }), '');
});

test('응답 시트: 입력 방법, 사진 링크, QR 확인 칸 -> 직접 입력과 고친 값 표시', () => {
  const q = L.stripId(mk());
  const csv = '제출 시각,이름,측정일,체지방률(%),골격근량(kg),인바디점수,입력 방법,사진,QR 확인,"개인정보 수집, 이용 동의",민감정보(건강정보) 처리 동의\n' +
    `1,가,2026-07-01 08:00,15.6,39.8,84,QR,https://drive.google.com/file/d/A/view,${q},동의합니다,동의합니다\n` +
    `2,나,2026-07-01 08:00,12.0,39.8,84,QR,https://drive.google.com/file/d/B/view,${q},동의합니다,동의합니다\n` +
    '3,다,2026-11-04,16,31,81,직접 입력,https://drive.google.com/file/d/C/view,,동의합니다,동의합니다\n';
  const r = L.formRows(csv);
  assert.deepEqual(r.map(x => [x.from, x.note, x.photo.slice(-7)]), [['제출(QR)', '', '/A/view'], ['제출(QR)', 'QR 과 다름: 체지방률', '/B/view'], ['', '직접 입력', '/C/view']]);
  assert.equal(r[0].qr, q);
});

const MEMBER = ['사번', '이름', '개인 코드', '개인 링크', '상태', '동의 일시'];
const OLD = ['제출 시각', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인', '개인정보 수집, 이용 동의', '민감정보(건강정보) 처리 동의'];
const jpg = Buffer.from('jpg').toString('base64');
// 회원 둘(1234 홍길동, 0012 김철수)을 넣고 홍길동은 동의까지
function ready(s = server()) {
  s.api.setup();
  const m = s.roster(['1234', '홍길동'], ['0012', '김철수']);
  const me = { id: '1234', k: m[1][2] }, kim = { id: '0012', k: m[2][2] };
  assert.equal(s.post({ op: 'agree', ...me, agree1: true, agree2: true }).ok, true);
  return { s, me, kim };
}

test('제출 서버: setup -> 한 폴더 안에 회원 명단 파일, 제출 기록 시트(인바디, 걸음수, 혈압, 혈당 탭), 사진 폴더, 두 번 해도 그대로', () => {
  const s = server();
  assert.equal(s.post({ op: 'me', id: '1', k: '2' }).ok, false); // setup 전
  s.api.setup();
  assert.equal(s.path(s.props.sheet), '/인바디 결과 제출/인바디 결과 제출 (응답)');
  assert.equal(s.path(s.props.folder), '/인바디 결과 제출/사진');
  assert.equal(s.path(s.props.members), '/인바디 결과 제출/회원 명단');
  assert.deepEqual(s.ss().tabs.map(t => t.name), ['인바디', '걸음수', '혈압', '혈당']); // 기록 시트에는 회원 탭 없음
  assert.deepEqual(s.ms().tabs.map(t => t.name), ['회원']);
  assert.deepEqual(s.rows('회원'), [MEMBER]);
  assert.deepEqual(s.rows('인바디')[0], ['제출 시각', '사번', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인']);
  assert.deepEqual(s.rows('혈압')[0], ['제출 시각', '사번', '이름', '측정일', '수축기(mmHg)', '이완기(mmHg)', '맥박(회/분)', '사진']);
  assert.deepEqual(s.api.doGet(), { ok: true, app: 'inbody', ver: 2, keep: '1년' });
  const count = s.drive.items.length, before = { ...s.props };
  s.api.setup();
  assert.equal(s.drive.items.length, count);
  assert.deepEqual(s.props, before);
  assert.equal(s.ss().tabs.length, 4);
  assert.equal(s.ms().tabs.length, 1);
});

test('제출 서버: 회원 탭 -> 개인 코드(10자, 헷갈리는 글자 없음)와 개인 링크, 같은 사번 뒤 줄은 건너뜀, 다시 해도 코드 그대로, 지우면 재발급', () => {
  const s = server(); s.api.setup();
  const m = s.roster(['1234', '홍길동'], ['0012', '김철수'], ['1234', '중복'], ['', '이름만'], ['5678', '']);
  const [a, b] = [m[1][2], m[2][2]];
  assert.match(a, /^[a-hjkmnp-z2-9]{10}$/); assert.match(b, /^[a-hjkmnp-z2-9]{10}$/); assert.notEqual(a, b);
  assert.equal(m[1][3], LINK + 'id=1234&k=' + a);
  assert.equal(m[2][3], LINK + 'id=0012&k=' + b); // 앞자리 0 그대로
  assert.deepEqual([m[3][2], m[4][2], m[5][2]].map(x => x ?? ''), ['', '', '']);
  s.api.setup();
  assert.deepEqual([s.rows('회원')[1][2], s.rows('회원')[2][2]], [a, b]);
  s.rows('회원')[1][2] = '';
  s.api.setup();
  assert.notEqual(s.rows('회원')[1][2], a);
  assert.match(s.rows('회원')[1][2], /^[a-hjkmnp-z2-9]{10}$/);
  const n = server(undefined, {}); n.api.setup(); // 웹 앱 주소를 모를 때(LINK 없음)는 링크 칸 비움
  assert.equal(n.roster(['1', '가'])[1][3] ?? '', '');
});

test('제출 서버: 로그인 - 맞으면 이름, 동의 여부, 항목. 틀리면 거절, 5번 틀리면 맞아도 막힘, 중지된 사번', () => {
  const s = server(); s.api.setup();
  const m = s.roster(['1234', '홍길동'], ['0012', '김철수']);
  const me = s.post({ op: 'me', id: ' 1234 ', k: m[1][2] });
  assert.equal(me.ok, true);
  assert.deepEqual([me.id, me.name, me.agreed, me.keep, Object.keys(me.items), me.photo], ['1234', '홍길동', false, '1년', ['인바디', '걸음수', '혈압', '혈당'], { 걸음수: true, 혈압: true, 혈당: true }]);
  assert.match(s.post({ op: 'me', id: '1234', k: m[2][2] }).error, /맞지 않습니다/); // 남의 코드
  assert.match(s.post({ op: 'me', id: '9999', k: m[1][2] }).error, /맞지 않습니다/);
  assert.match(s.post({ op: 'me', id: '', k: '' }).error, /넣어 주세요/);
  for (let i = 0; i < 4; i++) s.post({ op: 'me', id: '0012', k: 'x' });
  assert.equal(s.post({ op: 'me', id: '0012', k: m[2][2] }).ok, true); // 4번까지는 괜찮음
  s.post({ op: 'me', id: '0012', k: 'x' });
  assert.match(s.post({ op: 'me', id: '0012', k: m[2][2] }).error, /15분/);
  s.rows('회원')[1][4] = '중지';
  assert.match(s.post({ op: 'me', id: '1234', k: m[1][2] }).error, /중지/);
});

test('제출 서버: 동의 - 보유 기간이 비면 못 받음, 2개 모두, 동의 전에는 제출, 조회 안 됨', () => {
  const s = server(undefined, { link: LINK }, ''); s.api.setup();
  const k = s.roster(['1234', '홍길동'])[1][2];
  assert.match(s.post({ op: 'agree', id: '1234', k, agree1: true, agree2: true }).error, /보유 기간/);
  const t = server(); t.api.setup();
  const k2 = t.roster(['1234', '홍길동'])[1][2];
  assert.match(t.post({ op: 'add', id: '1234', k: k2, item: '인바디', date: '2026-07-01', vals: [15.6, 39.8, 84], how: 'QR' }).error, /동의가 먼저/);
  assert.match(t.post({ op: 'mine', id: '1234', k: k2 }).error, /동의가 먼저/);
  assert.match(t.post({ op: 'agree', id: '1234', k: k2, agree1: true, agree2: 'yes' }).error, /2개/);
  assert.equal(t.post({ op: 'agree', id: '1234', k: k2, agree1: true, agree2: true }).ok, true);
  assert.ok(t.rows('회원')[1][5] instanceof Date);
  assert.equal(t.post({ op: 'me', id: '1234', k: k2 }).agreed, true);
});

test('제출 서버: 항목별 제출 - 칸, 사진 폴더, 사진 필수, 범위, 고르는 값, 선택 칸', () => {
  const { s, me } = ready();
  const add = x => s.post({ op: 'add', ...me, ...x });
  assert.deepEqual(add({ item: '인바디', date: '2026-07-01 08:00', vals: [15.6, 39.8, 84], how: 'QR', qr: 'Q', photo: jpg }), { ok: true });
  const r = s.rows('인바디')[1], f = s.files()[0];
  assert.deepEqual(r.slice(1), ['1234', '홍길동', '2026-07-01 08:00', 15.6, 39.8, 84, 'QR', 'URL/' + f.id, 'Q']);
  assert.equal(s.path(f.id), `/인바디 결과 제출/사진/${ym()}/인바디/2026-07-01 08_00 1234 홍길동.jpg`); // 제출한 달 폴더 안
  assert.equal(add({ item: '인바디', date: '2026-07-02', vals: [15.6, 39.8, 84], how: 'QR' }).ok, true); // QR 은 사진 없어도
  assert.match(add({ item: '인바디', date: '2026-07-02', vals: [15.6, 39.8, 84], how: '직접 입력' }).error, /사진/);
  assert.match(add({ item: '인바디', date: '2026-07-02', vals: [15.6, 39.8, 84], how: '아무거나' }).error, /사진/);
  assert.match(add({ item: '걸음수', date: '2026-07-02', vals: [8000] }).error, /사진/);
  assert.equal(add({ item: '걸음수', date: '2026-07-02', vals: ['8000'], photo: jpg }).ok, true);
  assert.deepEqual(s.rows('걸음수')[1].slice(1), ['1234', '홍길동', '2026-07-02', 8000, 'URL/' + s.files().at(-1).id]);
  assert.equal(s.path(s.files().at(-1).id), `/인바디 결과 제출/사진/${ym()}/걸음수/2026-07-02 1234 홍길동.jpg`);
  assert.equal(s.drive.items.filter(i => i.kind === 'folder' && i.name === ym()).length, 1); // 달 폴더는 하나
  assert.equal(add({ item: '혈압', date: '2026-07-02', vals: [128, 82, ''], photo: jpg }).ok, true); // 맥박은 선택
  assert.deepEqual(s.rows('혈압')[1].slice(3, 7), ['2026-07-02', 128, 82, '']);
  for (const [x, why] of [
    [{ item: '혈압', vals: [300, 82, 70] }, /수축기.*60~260/], [{ item: '혈압', vals: [128] }, /이완기/], [{ item: '혈압', vals: [128, 82, true] }, /맥박/],
    [{ item: '혈당', vals: ['점심', 100] }, /측정 시점/], [{ item: '혈당', vals: ['공복', 'abc'] }, /혈당/], [{ item: '걸음수', vals: [0] }, /걸음수/],
    [{ item: '체중', vals: [70] }, /모르는 항목/], [{ item: '혈당', vals: ['공복', 100], date: '' }, /측정일/], [{ item: '혈당', vals: ['공복', 100], photo: 'x'.repeat(8000001) }, /너무 큽니다/],
  ]) assert.match(add({ date: '2026-07-02', photo: jpg, ...x }).error, why, JSON.stringify(x).slice(0, 80));
  assert.equal(add({ item: '혈당', date: '2026-07-02', vals: ['식후 2시간', 140], photo: jpg }).ok, true);
  assert.equal(s.rows('혈당').length, 2);
  assert.match(s.post({ op: '???', ...me }).error, /모르는 요청/);
  assert.equal(s.api.doPost({ postData: { contents: 'not json' } }).ok, false);
});

test('제출 서버: 본인 기록 조회는 자기 사번 줄만 (측정일, 값), 사진 링크 빠짐', () => {
  const { s, me, kim } = ready();
  s.post({ op: 'agree', ...kim, agree1: true, agree2: true });
  s.post({ op: 'add', ...me, item: '혈압', date: '2026-07-01', vals: [120, 80, 70], photo: jpg });
  s.post({ op: 'add', ...kim, item: '혈압', date: '2026-07-01', vals: [140, 90, 75], photo: jpg });
  s.post({ op: 'add', ...me, item: '걸음수', date: '2026-07-01', vals: [9000], photo: jpg });
  const r = s.post({ op: 'mine', ...me });
  assert.deepEqual(r.rows, { 인바디: [], 걸음수: [['2026-07-01', '9000']], 혈압: [['2026-07-01', '120', '80', '70']], 혈당: [] });
  assert.deepEqual(s.post({ op: 'mine', ...kim }).rows.혈압, [['2026-07-01', '140', '90', '75']]);
});

test('제출 서버: 수식 글자 이름은 막음, 회원 탭이 없는 예전 시트는 setup 다시 하라고 알림', () => {
  const s = server(); s.api.setup();
  const k = s.roster(['7', '=HYPERLINK("x")'])[1][2];
  s.post({ op: 'agree', id: '7', k, agree1: true, agree2: true });
  s.post({ op: 'add', id: '7', k, item: '인바디', date: '2026-07-01', vals: [15, 30, 80], how: 'QR', qr: '+1' });
  const raw = s.ss().tabs.find(t => t.name === '인바디').raw.at(-1);
  assert.equal(raw[2], "'=HYPERLINK(\"x\")");
  assert.equal(raw[9], "'+1");
  assert.equal(raw[1], "'7"); // 사번, 측정일은 글자로 (앞자리 0, 날짜 바뀜 막음)
  delete s.props.members; // 회원 명단을 모르는 예전 판 설정
  assert.match(s.post({ op: 'me', id: '7', k }).error, /setup을 다시/);
});

test('제출 서버: 예전 판 시트(내 드라이브 맨 위, 응답 탭)는 폴더로 옮겨 새 탭을 더하고 예전 줄은 그대로, 다른 프로젝트도 같은 시트', () => {
  const d = fakeDrive();
  const old = d.sheet('인바디 결과 제출 (응답)', d.root, [['응답', OLD, ['예전 줄']]]);
  const older = d.sheet('인바디 결과 제출 (응답)', d.root, [['응답', OLD]]);
  older.updated = 0; // 더 오래된 중복
  const form = d.sheet('인바디 결과 제출 (응답)', d.root, [['설문지 응답 시트1', ['타임스탬프', '이름']]]); // 예전 구글 설문 응답 시트
  const pics = d.add('folder', '인바디 결과 사진', d.root.id);
  const s = server(d); s.api.setup();
  assert.equal(s.props.sheet, old.id);
  assert.equal(s.path(old.id), '/인바디 결과 제출/인바디 결과 제출 (응답)');
  assert.deepEqual(old.tabs.map(t => t.name), ['응답', '인바디', '걸음수', '혈압', '혈당']);
  assert.deepEqual(old.tabs[0].rows, [OLD, ['예전 줄']]);
  assert.equal(s.path(pics.id), '/인바디 결과 제출/사진');
  assert.equal(form.parent, d.root.id);
  const s2 = server(d); s2.api.setup();
  assert.deepEqual(s2.props, s.props);
});

test('제출 서버: 담당자가 폴더를 지정하면 그 폴더에 따로 모음, 잘못된 주소는 setup 에서 알림', () => {
  const d = fakeDrive();
  const s0 = server(d); s0.api.setup();
  const q = d.add('folder', '2027 1분기', d.root.id);
  const s = server(d, { home: 'https://drive.google.com/drive/folders/' + q.id, link: LINK });
  s.api.setup();
  assert.equal(s.path(s.props.sheet), '/2027 1분기/인바디 결과 제출 (응답)');
  assert.equal(s.path(s.props.folder), '/2027 1분기/사진');
  assert.notEqual(s.props.sheet, s0.props.sheet);
  assert.throws(() => server(d, { home: 'abc' }).api.setup(), /모을 폴더 주소/);
  assert.match(appScript({ home: 'x"; evil(); "' }), /const HOME_URL = "x\\"; evil\(\); \\"";/); // 주소는 글자로만 들어감
  assert.match(appScript({ link: 'a"b' }), /const LINK = "a\\"b";/);
});

test('사번: 같은 사번은 이름이 달라도 한 사람, 동명이인은 사번으로 나눔, 표시는 이름(사번)', () => {
  const ps = L.people([
    R({ name: '홍길동', emp: '1234', date: '2026-07-01', pbf: '20', smm: '30', score: '70' }),
    R({ name: '홍길동', emp: '5678', date: '2026-07-01', pbf: '25', smm: '28', score: '65' }),
    R({ name: '홍 길동', emp: '1234', date: '2026-09-01', pbf: '18', smm: '31', score: '74' }),
  ]);
  assert.deepEqual(ps.map(p => [p.name, p.base.pbf, p.last?.pbf ?? null]), [['홍 길동(1234)', 20, 18], ['홍길동(5678)', 25, null]]);
});

test('시트 탭 표: 인바디 탭(사번 칸) -> 행, 걸음수 탭 -> 걸음수 줄 -> 달 합계', () => {
  const r = L.sheetRows([['제출 시각', '사번', '이름', '측정일', '체지방률(%)', '골격근량(kg)', '인바디점수', '입력 방법', '사진', 'QR 확인'],
    ['2026-07-01 9:00', '0012', '김철수', '2026-07-01', '20', '30', '70', '직접 입력', 'https://drive.google.com/file/d/A/view', '']]);
  assert.deepEqual([r[0].emp, r[0].name, r[0].note, r[0].photo.slice(-6)], ['0012', '김철수', '직접 입력', 'A/view']);
  const lines = L.stepLines([['제출 시각', '사번', '이름', '측정일', '걸음수', '사진'],
    ['t', '0012', '김 철수', '2026-07-01', '8000', 'x'], ['t', '0012', '김철수', '2026-07-03', '9,000', 'x'], ['t', '1', '이영희', '2026. 8. 2', '5000', ''], ['', '', '', '', '', '']]);
  assert.equal(lines, '김철수(0012)\t2026-07-01\t8000\n김철수(0012)\t2026-07-03\t9,000\n이영희(1)\t2026-08-02\t5000');
  const st = L.parseSteps(lines);
  assert.deepEqual(st.months, [7, 8]);
  assert.deepEqual(st.rows.map(p => [p.name, p.months[7] ?? null, p.dates.join()]), [['김철수(0012)', 17000, '7/1,7/3'], ['이영희(1)', null, '8/2']]);
  assert.throws(() => L.stepLines([['a', 'b']]), /걸음수 탭/);
});

test('혈압, 혈당: 시트 탭 -> 사람, 달마다 횟수와 평균 (빈 맥박은 평균에서 빠짐, 혈당은 시점별)', () => {
  const bp = L.vitalRecs([['제출 시각', '사번', '이름', '측정일', '수축기(mmHg)', '이완기(mmHg)', '맥박(회/분)', '사진'],
    ['t', '1234', '홍 길동', '2026-07-01', '120', '80', '70', ''], ['t', '1234', '홍길동', '2026-07-15', '131', '85', '', ''],
    ['t', '1234', '홍길동', '2026. 8. 2', '118', '78', '66', ''], ['t', '0012', '김철수', '2026-07-03', '140', '90', '80', ''], ['', '', '', '', '', '', '', '']], '혈압');
  assert.equal(bp.length, 4);
  assert.deepEqual(L.monthAvg(bp, L.VITALS.혈압).map(o => [o.name, o.month, o.n, ...o.avg]),
    [['김철수(0012)', '2026-07', 1, 140, 90, 80], ['홍길동(1234)', '2026-07', 2, 126, 83, 70], ['홍길동(1234)', '2026-08', 1, 118, 78, 66]]);
  const gl = L.vitalRecs([['제출 시각', '사번', '이름', '측정일', '측정 시점', '혈당(mg/dL)', '사진'],
    ['t', '1234', '홍길동', '2026-07-01', '공복', '100', ''], ['t', '1234', '홍길동', '2026-07-02', '공복', '111', ''], ['t', '1234', '홍길동', '2026-07-02', '식후 2시간', '150', '']], '혈당');
  assert.deepEqual(L.monthAvg(gl, L.VITALS.혈당).map(o => [o.month, o.n, ...o.avg]), [['2026-07', 3, 106, 150, null]]);
  assert.throws(() => L.vitalRecs([['이름', '측정일']], '혈압'), /혈압 탭이 아닙니다/);
});

test('제출 서버 코드: 맨 위 함수가 setup (Apps Script 함수 칸은 맨 위 함수가 처음에 골라져 있어 그냥 실행해도 setup)', () => {
  assert.equal(/^function (\w+)/m.exec(appScript())[1], 'setup');
});

test('제출 서버: 예전 판 기록 시트의 회원 탭은 회원 명단 파일로 옮기고 지움 (코드, 동의 그대로 로그인), 빈 탭은 그냥 지움, 양쪽에 명단이 있으면 남기고 알림', () => {
  const d = fakeDrive();
  const home = d.add('folder', '인바디 결과 제출', d.root.id);
  const when = new Date(2026, 10, 30);
  const book = d.sheet('인바디 결과 제출 (응답)', home, [['회원', MEMBER, ['0012', '김철수', 'abcdefghjk', 'L', '', when], ['1234', '홍길동', 'mnpqrstuvw', 'L2', '중지', '']], ['인바디', ['제출 시각', '사번']]]);
  const s = server(d); s.api.setup();
  assert.equal(s.props.sheet, book.id);
  assert.deepEqual(book.tabs.map(t => t.name), ['인바디', '걸음수', '혈압', '혈당']);
  const m = s.rows('회원');
  assert.deepEqual(m.slice(1).map(r => r.slice(0, 3).concat(r[4])), [['0012', '김철수', 'abcdefghjk', ''], ['1234', '홍길동', 'mnpqrstuvw', '중지']]);
  assert.equal(m[1][5], when);
  const me = s.post({ op: 'me', id: '0012', k: 'abcdefghjk' });
  assert.deepEqual([me.ok, me.name, me.agreed], [true, '김철수', true]);
  // 빈 회원 탭은 그냥 지움
  const d2 = fakeDrive(), b2 = d2.sheet('인바디 결과 제출 (응답)', d2.root, [['회원', MEMBER], ['인바디', ['제출 시각']]]);
  const s2 = server(d2); s2.api.setup();
  assert.deepEqual(b2.tabs.map(t => t.name), ['인바디', '걸음수', '혈압', '혈당']);
  assert.deepEqual(s2.rows('회원'), [MEMBER]);
  // 회원 명단 파일에 이미 사람이 있으면 옮기지 않고 예전 탭을 남김
  s2.roster(['9', '가']);
  b2.tabs.unshift({ name: '회원', rows: [MEMBER, ['8', '나']] });
  s2.api.setup();
  assert.equal(b2.tabs[0].name, '회원');
  assert.deepEqual(s2.rows('회원').slice(1).map(r => r[0]), ['9']);
});
