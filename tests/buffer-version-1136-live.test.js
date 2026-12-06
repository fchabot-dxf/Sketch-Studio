// tests/buffer-version-1136-live.test.js — TASK 1136 (owner 2026-12-06, on his phone, a detailed STL relief in Shaper: toolpaths "taking forever", the page reloaded
// by itself, a card's OK that ignored taps): the document buffer read the WHOLE document (the mesh text, the relief's levels) two or three times per tick on a design
// nobody touched. In the REAL page, a NAMED design on the fake Drive (tests/helpers/fake-drive-session.js: no real Google call), an STL BUILT IN THE TEST
// (tests/helpers/stl-mesh.js: a dome, opened through the drawer's Open 3D mesh):
//   1. idle: over 6 s (4 ticks of the buffer, 12 refreshes of the tab strip) the page reads the document NOT ONCE (CDP precise coverage, call counts: the Shaper
//      sidecar's capture captureShaperDoc and the buffer's change signature docChangeSig called 0 times);
//   2. every change is still saved (the stored design read back from the page's project store): a Roughing added on the relief (the card's OK), the Mesh card's Z
//      position applied by its OK, the design's unit; idle again after them (0 reads);
//   3. the stored document carries the mesh text WITH its hash (meshHash) and the relief's levels with theirs (levelsHash: #core/document.js BLOB_HASH_SUFFIX);
//   4. a reload: the design comes back (its STL card's source, its Roughing, its unit), and it is not saved again (the save count of the fake Drive unchanged).
// No console error / page exception.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { CREATE_NAMED_DESIGN } from './helpers/named-design.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1136-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: '1136-buffer', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, navigate, close } = cdp;
const net = await blockRemote(cdp);
await installFakeDriveSession(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
const press = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};
const t = { evalJs, waitFor, clickEl };
const URL = `http://127.0.0.1:${port}/apps/shaper/index.html`;
const NAME = 'Relief 1136';
// the stored design, as the page's project store reads it
const stored = () => evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const s = m.getProjectStore(); const id = await s.currentId(); const d = id && await s.get(id);
  if (!d) return null; const sh = (d.document.hosts || {}).shaper || {}; const regions = Object.values(sh.regions || {}).filter((r) => Array.isArray(r.levels));
  return { unit: d.document.unit || null, ops: (sh.operations || []).map((o) => o.type), stl: (sh.stl || []).map((e) => ({ meshChars: typeof e.mesh === 'string' ? e.mesh.length : 0, meshHash: typeof e.meshHash === 'string', zMm: e.zMm ?? 0 })),
    levels: regions.map((r) => ({ n: r.levels.length, levelsHash: typeof r.levelsHash === 'string' })) }; })`);
const settledSave = (what) => waitFor(`document.getElementById('design-canvas').dataset.saveState === 'saved'`, what + ': saved', 30000);
// the calls of the functions that READ the document, over `ms` of nothing happening (CDP precise coverage: call counts since the last take)
const READERS = [['shaper-doc.js', 'captureShaperDoc'], ['document-buffer-core.js', 'docChangeSig'], ['document-buffer-core.js', 'readDoc']];
async function readsOver(ms) {
  await send('Profiler.takePreciseCoverage'); // the counts start now
  await sleep(ms);
  const { result } = await send('Profiler.takePreciseCoverage');
  const out = {};
  for (const [file, fn] of READERS) {
    const s = result.find((x) => x.url.endsWith('/' + file));
    const f = s && s.functions.find((x) => x.functionName === fn);
    out[fn] = f ? f.ranges[0].count : 0;
  }
  return out;
}
const idleZero = async (what) => {
  await sleep(2500); // the change's own follow-up ticks
  const r = await readsOver(6000);
  console.log(`${what}: reads over 6 s idle ${JSON.stringify(r)}`);
  assert.deepStrictEqual(r, { captureShaperDoc: 0, docChangeSig: 0, readDoc: 0 }, `${what}: 6 s idle read the document 0 times`);
};

try {
  await send('Profiler.enable');
  await send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
  await resetBufferLive(cdp);
  await navigate(URL, 15000);
  await evalJs(CREATE_NAMED_DESIGN('shaper', NAME));
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await navigate(URL, 15000);
  await waitFor(`(document.querySelector('.sk-doctab.active .sk-doctab-name') || {}).textContent === ${JSON.stringify(NAME)}`, 'the named design restored');
  await idleZero('the empty named design');

  // the dome, opened
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'the import notice', 60000);
  await settledSave('the opened STL');
  await waitFor(`import('/apps/shaper/src/stl-source.js').then((m) => !!m.getStlSource())`, 'the STL source');
  let s;
  assert.strictEqual((await evalJs(`(document.querySelector('.sk-doctab.active .sk-doctab-name') || {}).textContent`)), NAME, 'the STL opened into the named design');
  await waitFor(`import('/packages/ui/project-store.js').then(async (m) => { const st = m.getProjectStore(); const d = await st.get(await st.currentId()); return !!(d && d.document.hosts && d.document.hosts.shaper && d.document.hosts.shaper.stl); })`, 'the STL saved', 30000);
  s = await stored();
  console.log('stored after the import: ' + JSON.stringify(s));
  assert.ok(s.stl.length === 1 && s.stl[0].meshChars > 1000 && s.stl[0].meshHash, '3: the mesh saved WITH its text and its hash: ' + JSON.stringify(s.stl));
  assert.ok(s.levels.length >= 1 && s.levels.every((l) => l.n > 0 && l.levelsHash), "3: the relief's levels saved with their hash: " + JSON.stringify(s.levels));
  await idleZero('1: the relief design');

  // 2. a Roughing on the relief (its card's OK)
  await addOnReliefLive(t);
  await waitFor(`import('/packages/ui/project-store.js').then(async (m) => { const st = m.getProjectStore(); const d = await st.get(await st.currentId()); return ((d.document.hosts.shaper || {}).operations || []).some((o) => o.type === 'roughing'); })`, '2: the Roughing saved', 30000);
  await idleZero('2: after the Roughing');

  // 2. the Mesh card's Z position, applied by its OK
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`)) await clickEl('#prepare-panel .stl-head');
  const Z = '#prepare-panel .stl-card [data-row="stlZ"] .cut-num';
  await waitFor(`!!document.querySelector(${JSON.stringify(Z)})`, 'the Z position field');
  await clickEl(Z);
  await waitFor(`document.activeElement === document.querySelector(${JSON.stringify(Z)})`, 'the Z field focused');
  await evalJs(`document.activeElement.select()`);
  await send('Input.insertText', { text: '-2' });
  await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
  await sleep(300);
  await clickEl('#prepare-panel .stl-card .stl-ok');
  await waitFor(`import('/packages/ui/project-store.js').then(async (m) => { const st = m.getProjectStore(); const d = await st.get(await st.currentId()); return (((d.document.hosts.shaper || {}).stl || [])[0] || {}).zMm === -2; })`, "2: the Mesh card's Z saved", 60000);
  await waitFor(`import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0)`, 'the paths made again', 120000);
  await idleZero("2: after the Mesh card's OK");

  // 2. the design's unit
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'in'))`);
  await waitFor(`import('/packages/ui/project-store.js').then(async (m) => { const st = m.getProjectStore(); const d = await st.get(await st.currentId()); return d.document.unit === 'in'; })`, '2: the unit saved', 30000);
  await idleZero('2: after the unit');
  s = await stored();
  assert.deepStrictEqual([s.unit, s.ops.includes('roughing'), s.stl[0].zMm, s.stl[0].meshHash], ['in', true, -2, true], '2: everything saved: ' + JSON.stringify(s));

  // 4. a reload: the design back, not saved again
  await navigate(URL, 15000);
  await waitFor(`(document.querySelector('.sk-doctab.active .sk-doctab-name') || {}).textContent === ${JSON.stringify(NAME)}`, '4: the design restored');
  await waitFor(`import('/apps/shaper/src/stl-source.js').then((m) => !!m.getStlSource() && m.getStlSource().zMm === -2)`, "4: its STL card's source back", 30000);
  const back = await evalJs(`Promise.all([import('/apps/shaper/src/operations-store.js'), import('/packages/core/settings-manager.js')]).then(([o, sm]) => ({ ops: o.storeOps().map((x) => x.type), unit: sm.docUnit() }))`);
  assert.deepStrictEqual([back.ops.includes('roughing'), back.unit], [true, 'in'], '4: its Roughing and unit back: ' + JSON.stringify(back));
  const saves = () => evalJs(`import('/packages/ui/project-store.js').then(async (m) => { const st = m.getProjectStore(); const d = await st.get(await st.currentId()); return d.updatedAt; })`);
  const before = await saves();
  await idleZero('4: the reloaded design');
  assert.strictEqual(await saves(), before, '4: the reloaded design is not saved again');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`buffer-version-1136-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
