# 인바디 엑셀 이어 가기

날짜 절, 맨 위가 최신. 쓰는 법, 배포, 계산 방식은 README.md.

## 2026-11-29 밤 작업 저장(JSON), 구글 설문 제출, 주소 변경 준비

- 작업 저장: 머리 버튼 -> 인바디작업_날짜_시각.json(값만, 사진 없음). 사진 자리에 놓으면 이어서. rowKey(QR 글자 또는 값 묶음)로 중복 건너뜀
- 사용자 결정(11/29): 개인 입력은 A안(지금 페이지 + 구글 설문, 서버 없음). 담당자는 "설문 만들기 코드 복사" -> script.new 실행 -> 로그의 제출 페이지 주소 공유
  - 제출 페이지 submit.html#f=<설문 사전 입력 링크>. 휴대폰에서 QR 읽고 이름 -> 값 채운 설문으로 이동(회원번호, 사진은 안 보냄)
  - 응답 시트 CSV 를 사진 자리에 놓으면 '설문' 행으로 들어옴(질문 이름에 이름, 측정일, 체지방률, 골격근량, 인바디점수 낱말로 칸 찾음)
  - Apps Script 는 이 PC 에서 못 돌려 봄. lib.test.js 에 FormApp 흉내로 호출 순서와 링크 모양만 확인. 담당자가 처음 실행할 때 결과 확인 필요
  - 동의 문구의 보유 기간 기본값 '분기 결과 정리 후 삭제'(코드 맨 위 KEEP) -> 사용자 확인 필요
- 브라우저 시험 ~/work/tools/inbody-e2e/e2e2.cjs (15항목 통과)
- 공동 개발자 parcae0411-sys 쓰기 권한 초대 보냄(11/29)
- 주소 변경: 사용자가 GitHub 조직 bodysheet 를 만들면 저장소를 옮기고 https://bodysheet.github.io/inbody-excel/ 로. 그때 README, guide.html(주소, 스크린샷 g04, g16, g19, g21 의 goormigrm), CLAUDE.md, 메모리 같이 바꿈

## 2026-11-29 저녁 가이드를 실제 VS Code 화면으로

- 사용자 요청: VS Code 실제 화면 스크린샷 넣은 PDF, 공동 개발자는 VS Code 가 이미 있으니 GitHub 연동부터
- 원격 PC 에 리눅스 VS Code 1.148 압축판(~/work/tools/vscode, 1.1GB, C: 여유 적음) + Xvfb + Playwright 로 실제 조작해 찍음. 다시 찍는 스크립트 ~/work/tools/vscode/shoot (README.txt)
- 해 보고 고친 것: 한국어 판에서 Git: Clone = "Git: 클론"(바로 위 "Git: 복제(재귀)" 아님), 연 폴더는 제한 모드 -> 띠의 관리 -> 신뢰, 풀 = "풀", 충돌 해결 뒤 버튼은 "계속"
- `git config --global pull.rebase false` 없으면 둘이 고친 뒤 동기화가 divergent branches 오류로 멈춤 -> 가이드 1-5 에 넣음
- Live Server 는 끼워 넣는 스크립트가 CSP 에 막힘 -> `npm start`(tools/serve.js, 127.0.0.1:8000) 로 바꿈
- 화면을 찍지 못한 것: GitHub 로그인 뒤 저장소 목록, Windows 폴더 선택 창, 처음 올릴 때 로그인 창(Git Credential Manager)

## 2026-11-29 오후 공개, 가이드

- 사용자 결정: 저장소 공개 + GitHub Pages(https://goormigrm.github.io/inbody-excel/). Cloudflare 안 씀
- 공동 개발자는 AI 없이 VS Code 로 작업 -> guide.html, guide.pdf(사이트 머리 오른쪽에서 받음). PDF 는 tools/guide-pdf.cjs(WSL 에서 /mnt/c/Windows/Fonts 맑은 고딕)
- 기다리는 것(사용자가 알려 줌): 변화 계산 방식, 걸음수 입력 형태, 공동 개발자 GitHub 아이디(받으면 `gh api -X PUT repos/goormigrm/inbody-excel/collaborators/<아이디> -f permission=push`)

## 2026-11-29 시작

한 일
- 인바디 결과지 QR(`IBData=270-...`)에 측정값이 다 들어 있음을 확인. OCR(Tesseract) 시험은 사진 한 장에서도 값이 들쭉날쭉해서 버림
- QR 위치: 날짜 14자리 뒤 4자리씩. 24 체지방량, 52 체중, 68 골격근량, 81 BMI, 85 체지방률, 89 점수(3자리). 80 은 뜻 모르는 한 글자. 64 체중 표준대비 %, 72 골격근 %, 76 체지방 % 로 보임
- 페이지: 사진 여러 장 끌어 놓기 -> 사진 표(모두 고칠 수 있음, 이름은 같은 회원번호로 전파) -> 사람 표 -> 엑셀(ExcelJS, 변화 칸 수식, 초록/빨강)
- 걸음수 탭: 임시. `이름 날짜 [걸음수]` 줄을 붙이면 달별 합 + 운동인증 날짜 나열
- 시험: `npm test` 4건, 브라우저 끝까지 시험(실제 결과지 1장, 중복, QR 없는 그림, 가짜 회원 QR 2장 -> 엑셀 내용 확인, 외부 요청 0, 콘솔 오류 0, 390 폭 넘침 없음). 브라우저 시험 스크립트는 저장소에 없음(실제 결과지 사진이 필요해서)

정할 것
- 변화 계산: 2분기 표는 비율(감소율 %), 3분기 표는 차이. 지금은 3분기 방식(`RATE = false`), 머리글은 단위를 맞춰 `체지방률 감소(%p)`, `골격근량 변화량(kg)` 로 씀
- 걸음수: 운동인증을 무엇으로 받는지(걸음수 화면 캡처, 날짜 목록 등) 확인되면 `parseSteps` 와 걸음수 탭을 바꿈

주의
- 결과지 사진에 회원번호(전화번호)가 있다. 사진, 엑셀은 저장소에 올리지 않는다
- 다른 기종 결과지가 오면 "값 확인" 이 뜬다. 그 QR 글자로 위치를 더 찾는다
