// 제출 서버 코드(appscript.js)를 구글 기능(드라이브, 시트, 캐시 등) 흉내 위에서 돌린다. node 시험(cases.test.js)과 브라우저 시험이 같이 씀
import { randomUUID } from 'node:crypto';
import { appScript } from '../appscript.js';

// 제출 서버 코드를 구글 기능 흉내로 실행 (드라이브는 폴더, 시트, 파일 목록 하나. 여러 프로젝트가 같은 드라이브를 쓸 수 있음)
export function fakeDrive() {
  const items = [];
  let n = 0;
  const add = (kind, name, parent, extra = {}) => { const it = { id: kind.toUpperCase() + String(++n).padStart(30, '0'), kind, name, parent, trashed: false, updated: n, ...extra }; items.push(it); return it; };
  const root = add('folder', 'ROOT', null);
  const sheet = (name, parent, tabs) => add('sheet', name, parent.id, { tabs: tabs.map(([t, ...rows]) => ({ name: t, rows })) });
  return { items, root, add, sheet, find: id => items.find(i => i.id === id) };
}
// 사진 달 폴더 이름 (시험 PC 시간대 기준, yyyy-MM)
export const ym = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const LINK = 'https://site/submit.html#app=APP&';
export function server(drive = fakeDrive(), opt = { link: LINK }, keep = '1년') {
  const props = {}, cache = {}, d = drive;
  const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const kids = (it, kind, name) => d.items.filter(x => x.parent === it.id && x.kind === kind && x.name === name);
  const base = it => ({ getId: () => it.id, getUrl: () => 'URL/' + it.id, isTrashed: () => it.trashed, getLastUpdated: () => new Date(it.updated), moveTo: f => { it.parent = f.getId(); }, setName: nm => { it.name = nm; } });
  const folder = it => ({
    ...base(it),
    getFoldersByName: nm => iter(kids(it, 'folder', nm).map(folder)),
    getFilesByName: nm => iter([...kids(it, 'sheet', nm), ...kids(it, 'file', nm)].map(base)),
    createFolder: nm => folder(d.add('folder', nm, it.id)),
    createFile: blob => base(d.add('file', blob.name, it.id, { blob })),
  });
  const put = v => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v); // 시트처럼 앞 ' 는 글자 표시
  const tab = (ss, t) => {
    const touch = () => { ss.updated = d.items.length + 1000; };
    const set = (r, c, vals) => { vals.forEach((row, i) => { while (t.rows.length < r + i) t.rows.push([]); row.forEach((v, j) => { t.rows[r - 1 + i][c - 1 + j] = put(v); }); }); touch(); };
    const at = (r, c) => ({ setValue: v => { while (t.rows.length < r) t.rows.push([]); t.rows[r - 1][c - 1] = put(v); touch(); }, getValues: () => [[t.rows[r - 1]?.[c - 1] ?? '']] });
    return {
      _t: t, setName: nm => ((t.name = nm), tab(ss, t)), setFrozenRows() {},
      appendRow: r => { (t.raw ??= []).push(r); t.rows.push(r.map(put)); touch(); }, // raw: 서버가 넘긴 그대로
      getLastRow: () => t.rows.length,
      getRange: (r, c, nr, nc) => typeof r === 'string' ? { setNumberFormat() {} } : nc ? { getValues: () => [Array.from({ length: nc }, (_, k) => t.rows[r - 1]?.[c - 1 + k] ?? '')], setValues: v => set(r, c, v) } : at(r, c),
      getDataRange: () => {
        const w = Math.max(1, ...t.rows.map(x => x.length)), v = t.rows.map(x => Array.from({ length: w }, (_, k) => x[k] ?? ''));
        return { getValues: () => v, getDisplayValues: () => v.map(x => x.map(c => (c instanceof Date ? 'DATE' : String(c)))) };
      },
    };
  };
  const book = it => ({ getId: () => it.id, getUrl: () => 'URL/' + it.id, getSheets: () => it.tabs.map(t => tab(it, t)),
    getSheetByName: nm => { const t = it.tabs.find(x => x.name === nm); return t ? tab(it, t) : null; },
    insertSheet: nm => { const t = { name: nm, rows: [] }; it.tabs.push(t); return tab(it, t); },
    deleteSheet: w => { it.tabs.splice(it.tabs.indexOf(w._t), 1); } });
  const must = (id, kind) => { const it = d.find(id); if (!it || (kind && it.kind !== kind)) throw new Error('없음 ' + id); return it; };
  const g = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperties: o => Object.assign(props, o) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    SpreadsheetApp: { create: nm => book(d.sheet(nm, d.root, [['시트1']])), openById: id => book(must(id, 'sheet')) },
    DriveApp: { getRootFolder: () => folder(d.root), getFolderById: id => folder(must(id, 'folder')), getFileById: id => base(must(id)), createFolder: nm => folder(d.add('folder', nm, d.root.id)) },
    Utilities: { base64Decode: s => Buffer.from(s, 'base64'), newBlob: (bytes, type, name) => ({ bytes, type, name }), getUuid: () => randomUUID(), formatDate: d => ym(d) },
    Session: { getScriptTimeZone: () => 'Asia/Seoul' },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }) },
    console: { log() {} },
  };
  const code = appScript(opt).replace(/const KEEP = '[^']*';/, `const KEEP = ${JSON.stringify(keep)};`);
  const api = new Function(...Object.keys(g), code + '\nreturn { setup, doGet, doPost };')(...Object.values(g));
  const post = x => api.doPost({ postData: { contents: JSON.stringify(x) } });
  const ss = () => d.find(props.sheet);
  const ms = () => d.find(props.members); // 회원 명단 파일
  const rows = (t = '인바디') => (t === '회원' ? ms() : ss()).tabs.find(x => x.name === t).rows;
  const roster = (...list) => { rows('회원').push(...list.map(r => [...r])); api.setup(); return rows('회원'); };
  const files = () => d.items.filter(i => i.kind === 'file');
  const path = id => { const it = d.find(id); return it.parent ? path(it.parent) + '/' + it.name : ''; };
  return { api, post, rows, roster, files, props, drive: d, path, ss, ms, cache };
}
