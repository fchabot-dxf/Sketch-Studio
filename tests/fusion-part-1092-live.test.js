// tests/fusion-part-1092-live.test.js — TASK 1092: the BUILT Fusion panel (scripts/build-site.cjs shaper-fusion, served as the add-in serves it, SA-32) SENDS the
// machined part to the add-in (apps/shaper/src/fusion-part.js; D:/APPS/shaper-addin SELECTION-BRIDGE 10.1 / 10.3). The fake Fusion bridge of the Fusion-mode
// tests (a window.adsk stub before load, recording every message; the add-in's answers through window.fusionJavaScriptHandler):
//   boot (Show in Fusion on, nothing to show) -> selection_data (a 120 x 80 tray: Outline, an 8 mm Pocket, a through Hole; the add-in's SA-42 stock outline 130 x 90)
//   -> ONE finished-part transfer (the contract's keys, the grid at the 0.2 mm default); untick the Pocket -> ONE more; toggle off -> hide_machined_part; on -> ONE
//   finished-part transfer; Export -> Simulate -> Preview all (Play) -> the run's steps (each operation's end, at most one send every 2 s), the run's end -> the
//   finished part again; off -> hide.
//   TASK 1094: that fake add-in has no mesh form (it answers the mesh's actions 'Unknown action'): the grid form, the mesh tried once; then an add-in WITH it:
//   ONE mesh transfer (begin, pieces of vertices then triangles, end, each <= 1 MB), no grid message.
//   The website in Fusion mode (?host=fusion) and the plain website: no Show in Fusion, no machined-part message.
// Screenshots (legible) to .evidence/1092/: the Simulate panel with its Show in Fusion toggle (1280 x 800, zoomed) and its More fold's Fusion part detail.
import assert from 'node:assert';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { fileImportedOpsLive } from './fusion-op-1086.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const require = createRequire(import.meta.url);
const { buildFusionPanel, PANEL_MIME } = require('../scripts/build-site.cjs');

const EVIDENCE_DIR = path.resolve('.evidence/1092');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const MACHINED = ['show_machined_part', 'show_machined_part_begin', 'show_machined_part_piece', 'show_machined_part_end', 'hide_machined_part'];
const PART_FIELDS = ['action', 'frame', 'originMm', 'cellMm', 'cols', 'rows', 'heights', 'stockThicknessMm', 'visible', 'floors'];
const BEGIN_FIELDS = ['action', 'id', 'frame', 'originMm', 'cellMm', 'cols', 'rows', 'stockThicknessMm', 'pieces', 'visible'];

const rectSegs = (x0, y0, x1, y1) => [
  { type: 'line', x1: x0, y1: y0, x2: x1, y2: y0 }, { type: 'line', x1: x1, y1: y0, x2: x1, y2: y1 },
  { type: 'line', x1: x1, y1: y1, x2: x0, y2: y1 }, { type: 'line', x1: x0, y1: y1, x2: x0, y2: y0 },
];
const FRAME = { units: 'mm', yAxis: 'up', originMm: [0, 0, 19], uAxis: [1, 0, 0], vAxis: [0, 1, 0], normal: [0, 0, 1], topHeightMm: 19 };
const PAYLOAD = {
  action: 'selection_data', version: 1, selectionId: 'sel-1092',
  summary: { mode: 'Single Solid Body', items: [{ kind: 'body', count: 1, names: ['Tray'] }], text: 'Tray · top face' },
  units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' }, frame: FRAME,
  source: { kind: 'face', name: 'Tray', documentName: 'TrayDoc v1' },
  stock: { mode: 'sketch', thicknessMm: 19, topOffsetMm: 0, outline: [{ closed: true, segments: rectSegs(-5, -5, 125, 85) }], sourceName: 'StockSketch' },
  regions: [
    { id: 'reg_0', label: 'Outline', cutType: 'outside', depthMm: 19, through: true, outer: { closed: true, segments: rectSegs(0, 0, 120, 80) }, holes: [] },
    { id: 'reg_1', label: 'Pocket 1 (8mm)', cutType: 'pocket', depthMm: 8, through: false, outer: { closed: true, segments: rectSegs(15, 15, 75, 65) }, holes: [] },
    { id: 'reg_2', label: 'Through Hole 1', cutType: 'inside', depthMm: 19, through: true, outer: { closed: true, segments: [{ type: 'circle', cx: 98, cy: 40, r: 8 }] }, holes: [] },
  ],
  chains: [], warnings: [],
};

function servePanel(root) {
  const server = http.createServer(async (req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    const file = path.join(root, url === '/' ? 'index.html' : url.slice(1));
    try {
      if (!path.resolve(file).startsWith(path.resolve(root))) throw new Error('outside');
      const data = await fsp.readFile(file);
      res.writeHead(200, { 'content-type': PANEL_MIME[path.extname(file).toLowerCase()] });
      res.end(data);
    } catch (e) { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

const panelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-fusion-panel-1092-live-'));
buildFusionPanel(panelDir);
const panel = await servePanel(panelDir);
const cdp = await launchBrowser({ tag: '1092-part', width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (!cdp) { panel.server.close(); console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, waitForApp, close, ws } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
const shotClip = async (name, sel, scale = 2) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left - 6), y: Math.max(0, r.top - 6), width: r.width + 12, height: r.height + 12, scale: ${scale} }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot', path.join(EVIDENCE_DIR, name));
};
// the machined-part messages the page sent so far (heights etc. dropped: their sizes kept), and the transfers among them
const machined = () => evalJs(`window.adsk._sent.filter((m) => ${JSON.stringify(MACHINED)}.includes(m.action)).map((m) => { const p = JSON.parse(m.data); return { action: m.action, keys: Object.keys(p).sort(), cols: p.cols, rows: p.rows, cellMm: p.cellMm, pieces: p.pieces, index: p.index, row0: p.row0, rowCount: p.rowCount, frame: p.frame, len: m.data.length, originMm: p.originMm, stockThicknessMm: p.stockThicknessMm }; })`);
const transfers = (ms) => ms.filter((m) => m.action === 'show_machined_part' || m.action === 'show_machined_part_begin');
const clearSent = () => evalJs(`window.adsk._sent.length = 0`);
const MOD = './src/fusion-main.js';
const partLog = () => evalJs(`import('${MOD}').then((m) => m.currentFusionPart().inspect())`);
const idle = (label) => waitFor(`import('${MOD}').then((m) => { const s = m.currentFusionPart().inspect(); return !s.busy; })`, label, 60000);

try {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { localStorage.setItem('shaper-mode', 'prepare'); } catch (e) {}
    // TASK 1094: the fake add-in answers as Fusion does (a promise of its returnData); without the mesh form (SA-44's add-in) it answers the mesh's actions
    // 'Unknown action' (the sender then sends the grid form); with it (sessionStorage 'fake-addin-mesh', phase 7) it takes them
    const mesh = sessionStorage.getItem('fake-addin-mesh') === '1';
    window.adsk = { _sent: [], _meshBegins: 0, fusionSendData(action, data) { this._sent.push({ action, data }); if (action === 'show_machined_mesh_begin') this._meshBegins++; return Promise.resolve(!mesh && action.startsWith('show_machined_mesh') ? JSON.stringify({ action: 'error', message: "Unknown action: '" + action + "'", receivedAction: action }) : '{}'); } };
  })();` });
  await resetBufferLive(cdp);

  // 1. the built panel: Show in Fusion on at first, nothing to show before a selection
  await navigate(`http://127.0.0.1:${panel.port}/index.html`);
  await waitForApp('design-canvas');
  await waitFor(`!!document.getElementById('btn-fusion-add-selection') && !!document.getElementById('sim-show-fusion')`, 'the panel: the Fusion bar and Show in Fusion');
  assert.strictEqual(await evalJs(`document.getElementById('sim-show-fusion').checked`), true, 'Show in Fusion is on at first');
  assert.strictEqual(await evalJs(`document.getElementById('sim-fusion-detail').value`), '0.008', 'Fusion part detail: 0.2 mm by default, shown in the document unit (the panel starts in inches: 0.008)');
  await evalJs(`window.fusionJavaScriptHandler.handle('pong', JSON.stringify({ action: 'pong', fusionVersion: '2.0.20256', documentName: 'TrayDoc v1', lengthUnits: 'mm' }))`);
  assert.strictEqual(await evalJs(`document.getElementById('sim-fusion-detail').value`), '0.2', 'a mm Fusion document: 0.2');
  await sleep(1500);
  assert.deepStrictEqual(await machined(), [], 'an empty design: nothing sent');

  // 2. a selection: ONE finished-part transfer
  await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(PAYLOAD))})`);
  await fileImportedOpsLive(evalJs, './src');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'show_machined_part' || m.action === 'show_machined_part_end')`, 'the finished part sent', 60000);
  await sleep(2500); await idle('the sender idle');
  let ms = await machined();
  assert.strictEqual(transfers(ms).length, 1, `ONE finished-part transfer after the selection: ${ms.map((m) => m.action).join(', ')}`);
  const first = transfers(ms)[0];
  assert.deepStrictEqual([first.cols, first.rows, first.cellMm], [651, 451, 0.2], 'the grid: the 130 x 90 stock at 0.2 mm, 651 x 451');
  assert.deepStrictEqual(first.frame, FRAME, 'the selection\'s frame');
  assert.strictEqual(first.stockThicknessMm, 19, 'the board\'s thickness');
  if (first.action === 'show_machined_part') assert.deepStrictEqual(first.keys, [...PART_FIELDS].sort(), 'show_machined_part: the contract\'s keys');
  else {
    assert.deepStrictEqual(first.keys, [...BEGIN_FIELDS].sort(), 'begin: the contract\'s keys');
    const pcs = ms.filter((m) => m.action === 'show_machined_part_piece');
    assert.strictEqual(pcs.length, first.pieces, 'every piece sent');
    let row = 0; pcs.forEach((p, n) => { assert.deepStrictEqual([p.index, p.row0], [n, row], `piece ${n} in order`); row += p.rowCount; });
    assert.strictEqual(row, first.rows, 'the pieces tile the rows');
    assert.strictEqual(ms[ms.length - 1].action, 'show_machined_part_end', 'then end');
  }
  assert.ok(ms.every((m) => m.len <= 1000000 + 64), `every message within the piece limit (the longest ${Math.max(...ms.map((m) => m.len))} characters)`);
  const kinds1 = (await partLog()).sent.map((s) => s.kind);
  assert.deepStrictEqual(kinds1, ['finished'], 'the sender: one finished part');
  assert.deepStrictEqual((await partLog()).sent.map((s) => s.form), ['grid'], 'TASK 1094: an add-in without the mesh form: the grid form');

  // 3. an operation changes: ONE more
  await clearSent();
  const pocketId = await evalJs(`import('./src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'pocket').id)`);
  await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${pocketId}"] .ops-tick').click()`);
  await waitFor(`window.adsk._sent.some((m) => m.action === 'show_machined_part' || m.action === 'show_machined_part_end')`, 'the part sent again after the untick', 60000);
  await sleep(2500); await idle('the sender idle');
  ms = await machined();
  assert.strictEqual(transfers(ms).length, 1, `an operation unticked: ONE more transfer (${ms.map((m) => m.action).join(', ')})`);
  await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${pocketId}"] .ops-tick').click()`); // ticked again
  await waitFor(`window.adsk._sent.filter((m) => m.action === 'show_machined_part' || m.action === 'show_machined_part_begin').length === 2`, 'the part with the Pocket again', 60000);
  await sleep(1500); await idle('the sender idle');

  // 4. off -> hide; on -> ONE finished-part transfer
  await press('.sk-header-tab[data-tab="review"]');
  await waitFor(`!document.getElementById('view-review').hidden`, 'the Export stage');
  await press('#review-sim-toggle');
  await waitFor(`!document.getElementById('review-sim').hidden`, 'the Simulate panel open');
  await waitFor(`import('${MOD}').then((m) => !m.currentExportSim().inspect().disabled.previewSel)`, 'the simulation ready', 60000);
  await sleep(300);
  await shotClip('simulate-show-in-fusion-1280.png', '#review-sim');
  await shotClip('show-in-fusion-toggle-zoom.png', '.sim-fusion', 3);
  await shotClip('fusion-part-detail-zoom.png', '.sim-fusion-detail', 3);
  await clearSent();
  await press('#sim-show-fusion');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'hide_machined_part')`, 'off: hide');
  await sleep(1500);
  assert.deepStrictEqual((await machined()).map((m) => m.action), ['hide_machined_part'], 'Show in Fusion off: hide_machined_part, nothing else');
  await clearSent();
  await press('#sim-show-fusion');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'show_machined_part' || m.action === 'show_machined_part_end')`, 'on: the part', 60000);
  await sleep(2500); await idle('the sender idle');
  assert.strictEqual(transfers(await machined()).length, 1, 'Show in Fusion on: ONE finished-part transfer');

  // 5. Play: the run's steps, then the finished part
  await clearSent();
  const before = (await partLog()).sent.length;
  await evalJs(`(() => { const s = document.getElementById('sim-speed'); s.value = '4'; s.dispatchEvent(new Event('change')); })()`);
  await press('#sim-preview-all');
  await waitFor(`import('${MOD}').then((m) => m.currentExportSim().inspect().playing)`, 'the run plays');
  const t0 = Date.now();
  await waitFor(`import('${MOD}').then((m) => { const v = m.currentExportSim().inspect(); return !v.playing && v.t >= v.total && v.total > 0; })`, 'the run at its end', 120000);
  const runMs = Date.now() - t0;
  await sleep(3000); await idle('the sender idle');
  const played = (await partLog()).sent.slice(before);
  const run = await evalJs(`import('${MOD}').then((m) => m.currentExportSim().inspect().run.map((o) => o.label))`);
  console.log('the run:', run.join(', '), `${runMs} ms;`, 'sent:', played.map((s) => (s.kind === "step" ? `step[${s.key.split("|").pop()}]` : s.kind)).join(" "));
  const steps = played.filter((s) => s.kind === 'step');
  assert.ok(steps.length >= 2, `Play: Fusion steps through the run (${steps.length} step sends)`);
  assert.ok(steps.length <= Math.ceil(runMs / 2000) + 1, `at most one send every 2 s (${steps.length} in ${runMs} ms)`);
  const sizes = steps.map((s) => (s.key.split('|').pop() ? s.key.split('|').pop().split(',').length : 0));
  assert.ok(sizes.every((n, i) => i === 0 || n > sizes[i - 1]), `each step cuts more (items: ${sizes.join(' -> ')})`);
  assert.strictEqual(played[played.length - 1].kind, 'finished', 'the run\'s end: the finished part again');
  ms = await machined();
  assert.strictEqual(transfers(ms).length, played.length, 'each send one transfer');

  // 6. off -> hide
  await clearSent();
  await press('#sim-show-fusion');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'hide_machined_part')`, 'off: hide');
  assert.deepStrictEqual((await machined()).map((m) => m.action), ['hide_machined_part'], 'off again: hide_machined_part');

  assert.strictEqual(await evalJs(`window.adsk._meshBegins`), 1, 'TASK 1094: the mesh form tried once only over every part sent (its Unknown action remembered)');

  // 7. TASK 1094: an add-in WITH the mesh form (SELECTION-BRIDGE 10.4, proposed): the part goes as the palette's adaptive mesh, in pieces
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${panel.port}/index.html`);
  await evalJs(`sessionStorage.setItem('fake-addin-mesh', '1')`); // (the panel's origin), then the panel again with it
  await navigate(`http://127.0.0.1:${panel.port}/index.html`);
  await waitForApp('design-canvas');
  await waitFor(`!!document.getElementById('sim-show-fusion')`, 'the panel again');
  await evalJs(`window.fusionJavaScriptHandler.handle('pong', JSON.stringify({ action: 'pong', fusionVersion: '2.0.20256', documentName: 'TrayDoc v1', lengthUnits: 'mm' }))`);
  await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(PAYLOAD))})`);
  await fileImportedOpsLive(evalJs, './src');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'show_machined_mesh_end')`, 'the mesh sent', 60000);
  await sleep(2500); await idle('the sender idle');
  const meshMsgs = await evalJs(`window.adsk._sent.filter((m) => m.action.startsWith('show_machined')).map((m) => { const p = JSON.parse(m.data); return { action: m.action, keys: Object.keys(p).sort(), kind: p.kind, index: p.index, first: p.first, count: p.count, pieces: p.pieces, vertexCount: p.vertexCount, triangleCount: p.triangleCount, frame: p.frame, len: m.data.length }; })`);
  console.log('the mesh form:', meshMsgs.map((m) => m.action.replace('show_machined_mesh_', '') + (m.kind ? ':' + m.kind : '')).join(' '));
  const mb = meshMsgs.filter((m) => m.action === 'show_machined_mesh_begin');
  assert.strictEqual(mb.length, 1, 'ONE mesh transfer');
  assert.ok(!meshMsgs.some((m) => m.action.startsWith('show_machined_part')), 'no grid-form message');
  assert.deepStrictEqual(mb[0].keys, ['action', 'frame', 'id', 'pieces', 'stockThicknessMm', 'triangleCount', 'vertexCount', 'visible'], 'the begin: its proposed keys');
  assert.deepStrictEqual(mb[0].frame, FRAME, 'the frame of the selection');
  const mp = meshMsgs.filter((m) => m.action === 'show_machined_mesh_piece');
  assert.strictEqual(mp.length, mb[0].pieces, 'every piece sent');
  let nv = 0, nt = 0;
  mp.forEach((p, n) => { assert.strictEqual(p.index, n, `piece ${n} in order`); if (p.kind === 'vertices') { assert.strictEqual(nt, 0, 'the vertices first'); assert.strictEqual(p.first, nv); nv += p.count; } else { assert.strictEqual(p.first, nt); nt += p.count; } });
  assert.deepStrictEqual([nv, nt], [mb[0].vertexCount, mb[0].triangleCount], 'the pieces tile the vertices and the triangles');
  assert.strictEqual(meshMsgs.at(-1).action, 'show_machined_mesh_end', 'then end');
  assert.ok(meshMsgs.every((m) => m.len <= 1000000 + 64), `every message within the piece limit (the longest ${Math.max(...meshMsgs.map((m) => m.len))} characters)`);
  assert.ok(mb[0].triangleCount < 2 * 650 * 450, `lighter: ${mb[0].triangleCount} triangles vs the 651 x 451 grid's ${2 * 650 * 450} on top alone`);
  assert.deepStrictEqual((await partLog()).sent.map((s) => s.form), ['mesh'], 'the sender: the mesh form');
  await evalJs(`sessionStorage.removeItem('fake-addin-mesh')`);

  // 8. the website, in Fusion mode and plain: no Show in Fusion, no machined part
  for (const url of [`http://127.0.0.1:${port}/apps/shaper/index.html?host=fusion`, `http://127.0.0.1:${port}/apps/shaper/index.html`]) {
    await resetBufferLive(cdp);
    await navigate(url);
    await waitForApp('design-canvas');
    await sleep(800);
    assert.strictEqual(await evalJs(`!!document.getElementById('sim-show-fusion') || !!document.getElementById('sim-fusion-detail')`), false, `${url}: no Show in Fusion`);
    if (url.includes('host=fusion')) {
      await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(PAYLOAD))})`);
      await fileImportedOpsLive(evalJs);
      await sleep(3000);
      assert.ok(await evalJs(`window.adsk._sent.some((m) => m.action === 'toolpaths')`), 'the website in Fusion mode: its toolpaths as before');
    }
    assert.deepStrictEqual(await machined(), [], `${url}: no machined-part message`);
  }

  assert.deepStrictEqual(problems, [], 'no console errors or uncaught exceptions');
  console.log('fusion-part-1092-live: ok');
} finally {
  await close();
  await new Promise((r) => panel.server.close(r));
  fs.rmSync(panelDir, { recursive: true, force: true });
}

async function press(sel) {
  const c = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { x, y, hit: !!h && (h === e || e.contains(h) || h.contains(e)) }; })()`);
  assert.ok(c && c.hit, sel + ' is there to press ' + JSON.stringify(c));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(250);
}
