// guide.html -> guide.pdf, manager.html -> manager.pdf (node tools/guide-pdf.cjs [guide|manager]). 브라우저 Ctrl+P -> PDF로 저장 으로 만들어도 된다
// 원격 개발 PC: NODE_PATH=~/work/bedorage-rpg/node_modules ~/work/node/bin/node tools/guide-pdf.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const WF = '/mnt/c/Windows/Fonts'; // WSL 에서 Windows 글꼴(맑은 고딕, Consolas)을 쓴다
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const name = process.argv[2] || 'guide';
  await p.goto('file://' + path.join(root, name + '.html'));
  if (fs.existsSync(WF)) await p.addStyleTag({ content: `
    @font-face { font-family: "Malgun Gothic"; src: url("file://${WF}/malgun.ttf"); }
    @font-face { font-family: "Malgun Gothic"; font-weight: 700; src: url("file://${WF}/malgunbd.ttf"); }
    @font-face { font-family: Consolas; src: url("file://${WF}/consola.ttf"); }` });
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({
    path: path.join(root, name + '.pdf'), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font-size:8pt;color:#888"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
  });
  await b.close();
})();
