import { FORM_KEYS, FORM_OPT } from './lib.js';

// 담당자가 script.new 에 붙여 넣고 실행하면 구글 설문(질문 + 동의 2개 + 응답 시트)을 만들고
// 사람들에게 보낼 제출 페이지 주소(설문 사전 입력 링크를 #f= 로 붙인 것)를 실행 로그에 찍는 Apps Script
export function formScript(submitPage) {
  const P = JSON.stringify({ ...FORM_KEYS, ...FORM_OPT });
  return `// 인바디 결과 제출 설문 만들기 (인바디 엑셀 페이지에서 복사한 코드)
// 위쪽 실행 버튼을 누르고 권한을 허용하면 내 구글 드라이브에 설문과 응답 시트가 생깁니다
const SUBMIT_PAGE = ${JSON.stringify(submitPage)};
const KEEP = '분기 결과 정리 후 삭제'; // 보유 기간: 필요하면 고친 뒤 실행
const P = ${P};

function makeForm() {
  if (!/^https?:[/][/][^ ]+[/]submit[.]html$/.test(SUBMIT_PAGE)) throw new Error('3번 줄 SUBMIT_PAGE 는 submit.html 로 끝나야 합니다. 인바디 엑셀 페이지에서 코드를 다시 복사해 붙여 넣으세요');
  const form = FormApp.create('인바디 결과 제출');
  form.setDescription('인바디 측정 결과를 분기별로 모아 변화를 집계합니다.\\n' +
    '제출 페이지에서 결과지를 찍으면 값이 채워진 채로 이 설문이 열립니다. 아래 두 동의에 체크하고 제출하세요.\\n' +
    '동의하지 않을 수 있으며, 그 경우 집계에서 빠집니다.');
  form.setConfirmationMessage('제출되었습니다. 감사합니다.');
  try { form.setRequireLogin(false); } catch (e) {} // 회사 구글 계정이면 회사 밖 사람도 낼 수 있게 (개인 계정은 해당 없음)

  const titles = { name: '이름', date: '측정일', pbf: '체지방률(%)', smm: '골격근량(kg)', score: '인바디점수' };
  const items = {};
  for (const k of Object.keys(titles)) items[k] = form.addTextItem().setTitle(titles[k]).setRequired(true);
  form.addCheckboxItem().setTitle('개인정보 수집, 이용 동의').setRequired(true).setChoiceValues(['동의합니다'])
    .setHelpText('수집 항목: 이름, 측정일 / 목적: 분기별 인바디 변화 집계 / 보유 기간: ' + KEEP);
  form.addCheckboxItem().setTitle('민감정보(건강정보) 처리 동의').setRequired(true).setChoiceValues(['동의합니다'])
    .setHelpText('처리 항목: 체지방률, 골격근량, 인바디점수 / 목적: 분기별 인바디 변화 집계 / 보유 기간: ' + KEEP);
  items.how = form.addTextItem().setTitle('입력 방법').setHelpText('제출 페이지가 채우는 칸입니다. 고치지 마세요');

  // 사전 입력 링크: 각 칸에 자리 표시 글자를 넣어 두면 제출 페이지가 그 자리에 값을 넣는다
  let res = form.createResponse();
  for (const k of Object.keys(items)) res = res.withItemResponse(items[k].createResponse(P[k]));
  const prefill = res.toPrefilledUrl();

  // 숫자 칸은 숫자만 받게 (사전 입력 링크를 만든 뒤에 건다)
  for (const k of ['pbf', 'smm', 'score']) items[k].setValidation(FormApp.createTextValidation().setHelpText('숫자만 넣어 주세요').requireNumber().build());

  const ss = SpreadsheetApp.create('인바디 결과 제출 (응답)');
  const blank = ss.getSheets()[0];
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  if (ss.getSheets().length > 1) ss.deleteSheet(blank); // 빈 시트를 지워 CSV 다운로드가 응답 시트가 되게

  // 짧은 주소: 설문 번호와 칸 번호만 (제출 페이지가 사전 입력 링크를 다시 만든다)
  const id = /[/]forms[/]d[/]e[/]([^/]+)[/]/.exec(prefill)[1], ent = {};
  prefill.replace(/entry[.]([0-9]+)=([^&]*)/g, (m, e, v) => { ent[decodeURIComponent(v.replace(/[+]/g, ' '))] = e; });
  const spec = [id].concat(['name', 'date', 'pbf', 'smm', 'score', 'how'].map(k => ent[P[k]]));
  console.log('1. 사람들에게 보낼 제출 페이지 주소:\\n' + SUBMIT_PAGE + '#' + spec.join('.'));
  console.log('2. 설문 고치기: ' + form.getEditUrl());
  console.log('3. 응답 시트 (파일 > 다운로드 > CSV 로 받아 인바디 엑셀 페이지에 놓기): ' + ss.getUrl());
}
// ---- 코드 끝 (이 줄까지 붙어 있어야 합니다) ----
`;
}
