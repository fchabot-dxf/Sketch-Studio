// tests/fusion-no-op-1086-live.test.js — TASK 1086 (owner 2026-11-30: "yes even fusion"): a FUSION selection brings in GEOMETRY ONLY, in the BUILT Fusion panel
// (scripts/build-site.cjs shaper-fusion, served as the add-in serves it: the harness of stock-placement-898-live.test.js, a window.adsk stub before load, the add-in's
// answers through window.fusionJavaScriptHandler). Desktop (1280 x 800, a real mouse) then a phone (390 x 844, real touch: tests/helpers/touch-gestures.js), each from
// an empty page:
//   pong -> Add selection -> selection_data (the add-in's own 2.5D payload tests/fixtures/sa7-slope/02-drafted-pocket.json: an Outline outside 19 mm + a drafted
//   Pocket 8 mm; with a selectionId, as Add selection sends it) -> the notice "Added Body1: 2 regions (<the add-in's warnings>)" (no operation named); the Operations list is EMPTY
//   (no Stock row: the board is the selection's, 19 mm) -> a press inside the pocket selects it; the operations toolbar's Pocket (a phone: its dropdown row) makes its NEW Pocket, open: its Depth from the
//   model (8 mm, the region's) -> OK: the list holds that ONE Pocket.
// No console error / page exception. Screenshots (legible, .evidence/1086/): <phase>-1-ops-after-add.png (the Operations list after Add selection),
// <phase>-2-pocket-card.png (the new Pocket's card, its Depth), <phase>-3-ops-pocket.png (the list after OK).
import assert from 'node:assert';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { typeLive } from './helpers/prepare-open-live.js';

const require = createRequire(import.meta.url);
const { buildFusionPanel, PANEL_MIME } = require('../scripts/build-site.cjs');
const EVID = path.resolve('.evidence/1086');
fs.mkdirSync(EVID, { recursive: true });
const PAYLOAD = { ...JSON.parse(fs.readFileSync(new URL('./fixtures/sa7-slope/02-drafted-pocket.json', import.meta.url), 'utf8')), selectionId: 'sel-1086-live' };
const POCKET = PAYLOAD.regions[1];
assert.deepStrictEqual([PAYLOAD.regions[0].cutType, POCKET.cutType, POCKET.depthMm], ['outside', 'pocket', 8], 'the fixture: an Outline and an 8 mm Pocket');
// the pocket's middle in world mm (the payload is Y-up: the sketch's y is negated, fusion-import.js)
const pts = POCKET.outer.segments.flatMap((s) => (s.type === 'line' ? [[s.x1, s.y1], [s.x2, s.y2]] : s.type === 'arc' ? [[s.x1, s.y1], [s.x2, s.y2]] : []));
const MID = { x: (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2, y: -(Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2 };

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

const panelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-fusion-panel-1086-live-'));
buildFusionPanel(panelDir);
const panel = await servePanel(panelDir);
const cdp = await launchBrowser({ tag: '1086-panel', width: 1280, height: 800 });
if (!cdp) { panel.server.close(); console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { send, ws, evalJs, waitFor, navigate, waitForApp, close } = cdp;
const ORIGIN = `http://127.0.0.1:${panel.port}`;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

let touch = false;
const finger = touchGestures(send, { id: 0 });
const tapAt = async (x, y) => {
  if (touch) await finger.tap({ x, y }, 40);
  else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(40);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(250);
};
const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const h = document.elementFromPoint(x, y); return { x, y, hit: !!h && (h === e || e.contains(h)) }; })()`);
const press = async (sel) => { const c = await centre(sel); assert.ok(c && c.hit, sel + ' is there to press ' + JSON.stringify(c)); await tapAt(c.x, c.y); };
const shot = async (name, sel) => { // a crop of the element at twice its size (legible)
  const clip = await evalJs(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, b.left), y = Math.max(0, b.top); return { x, y, width: Math.min(b.right, innerWidth) - x, height: Math.min(b.bottom, innerHeight) - y, scale: 2 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  const file = path.join(EVID, name);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  console.log('screenshot ' + file);
  return file;
};
const M = (m) => `import('./src/${m}.js')`; // the panel's modules (its page is at the top of its folder)
const ops = () => evalJs(`${M('operations-store')}.then((m) => m.storeOps().map((o) => ({ type: o.type, keys: o.geometry.map((r) => r.key), cutDepth: o.settings.cutDepth })))`);
const listRows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.textContent.trim())`);
const pathsDone = `${M('op-paths')}.then((m) => m.generatingCount() === 0)`;
// the Operations list shown (a phone's folded sheet opened for it), then folded back as it was (its open sheet would cover the canvas and the card)
const listShown = async (fn) => {
  const folded = await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`);
  if (folded) { await press('#prepare-ops .ops-head'); await sleep(300); }
  const out = await fn();
  if (folded) { await press('#prepare-ops .ops-head'); await sleep(300); }
  return out;
};

async function phase(tag, { width, height, mobile }) {
  touch = mobile;
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
  await send('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: 'all' }); // each phase from an empty page (the panel's own origin)
  await navigate(`${ORIGIN}/index.html`);
  await waitForApp('design-canvas');
  await waitFor(`!!document.getElementById('btn-fusion-add-selection')`, tag + ': the Fusion bar');
  await evalJs(`window.fusionJavaScriptHandler.handle('pong', JSON.stringify({ action: 'pong', fusionVersion: '2.0.20256', documentName: 'Tray v3' }))`);
  await press('#btn-fusion-add-selection');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'add_selection')`, tag + ': add_selection sent');
  await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(PAYLOAD))})`);
  await waitFor(`!document.getElementById('view-prepare').hidden && /^Added Body1/.test(document.getElementById('prepare-notice').textContent)`, tag + ': the selection notice');
  const notice = await evalJs(`document.getElementById('prepare-notice').textContent`);
  console.log(`${tag}: notice ${JSON.stringify(notice)}`);
  assert.strictEqual(notice, `Added Body1: 2 regions (${PAYLOAD.warnings.join('; ')})`, `${tag}: the notice says what came in (+ the add-in's own warnings), no operation named`);

  // 1. no cut operation
  const ops0 = await ops();
  console.log(`${tag}: the operations after Add selection ${JSON.stringify(ops0)}`);
  assert.deepStrictEqual(ops0, [], `${tag}: NO operation at all (no Stock row either: the board is the selection's)`);
  const board = await evalJs(`${M('stock')}.then((m) => m.resolveStock(window.__designController.state).board)`);
  console.log(`${tag}: the board ${JSON.stringify(board)}`);
  assert.deepStrictEqual(board, { kind: 'bounds', key: null, thickness: 19, thicknessFrom: 'model' }, `${tag}: the selection board: the body's 19 mm (as the automatic Stock gave)`);
  const rows0 = await listShown(async () => { await shot(`${tag}-1-ops-after-add.png`, '#prepare-ops'); return listRows(); });
  console.log(`${tag}: the Operations list after Add selection ${JSON.stringify(rows0)}`);
  assert.deepStrictEqual(rows0, [], `${tag}: the Operations list is empty`);

  // 2. a press inside the pocket selects it; the toolbar's Pocket: its new Pocket, open, its Depth from the model
  const pocketKey = await evalJs(`${M('selection-list')}.then((m) => m.getSelections().find((e) => e.id === ${JSON.stringify(PAYLOAD.selectionId)}).cutKeys[1])`);
  const at = await evalJs(`(() => { const svg = document.getElementById('prepare-canvas'), pt = svg.createSVGPoint(); pt.x = ${MID.x}; pt.y = ${MID.y}; const s = pt.matrixTransform(svg.getScreenCTM());
    const x = Math.round(s.x), y = Math.round(s.y), h = document.elementFromPoint(x, y); return { x, y, onCanvas: !!h && svg.contains(h) }; })()`);
  assert.ok(at.onCanvas, `${tag}: the pocket's middle is on the canvas, uncovered ${JSON.stringify(at)}`);
  await tapAt(at.x, at.y);
  await waitFor(`window.__prepareView.selectedTargets().length === 1 && (window.__prepareView.selectedTargets()[0].kind + ':' + window.__prepareView.selectedTargets()[0].id) === ${JSON.stringify(pocketKey)}`, `${tag}: the pocket selected`);
  await typeLive({ evalJs, waitFor, clickEl: press }, 'pocket');
  await waitFor(`(() => { const op = window.__prepareView.activeOp(); return !!op && op.type === 'pocket' && !document.querySelector('#prepare-panel .cut-actions').hidden; })()`, `${tag}: the pocket's new Pocket, open`, 60000);
  const depth = await evalJs(`${M('cut-plan')}.then((m) => { const op = window.__prepareView.activeOp(); return { stored: op.settings.cutDepth, reads: m.recordOf(op, op.geometry[0]).cutDepth }; })`);
  const field = await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-depth'); return i ? { value: i.value, placeholder: i.placeholder } : null; })()`);
  console.log(`${tag}: the new Pocket's Depth ${JSON.stringify(depth)}; its field ${JSON.stringify(field)}`);
  assert.deepStrictEqual(depth, { stored: 'model', reads: 8 }, `${tag}: its Depth from the model (the region's 8 mm)`);
  await shot(`${tag}-2-pocket-card.png`, '#prepare-panel .cut-card');
  await press('#prepare-panel .cut-ok');
  await waitFor(pathsDone, `${tag}: its paths generated`, 120000);
  const ops1 = await ops();
  assert.deepStrictEqual(ops1, [{ type: 'pocket', keys: [pocketKey], cutDepth: 'model' }], `${tag}: OK: ONE Pocket, holding the pocket (the only operation)`);
  const rows1 = await listShown(async () => { await shot(`${tag}-3-ops-pocket.png`, '#prepare-ops'); return listRows(); });
  console.log(`${tag}: the Operations list after OK ${JSON.stringify(rows1)}`);
  assert.ok(rows1.length === 1 && /Pocket/.test(rows1[0]), `${tag}: the list shows the one Pocket: ${JSON.stringify(rows1)}`);
}

try {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.adsk = { _sent: [], fusionSendData(action, data) { this._sent.push({ action, data }); return '{}'; } };
  })();` });
  await phase('desktop', { width: 1280, height: 800, mobile: false });
  await phase('phone', { width: 390, height: 844, mobile: true });
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('fusion-no-op-1086-live: ok');
} finally {
  await close();
  await new Promise((r) => panel.server.close(r));
  fs.rmSync(panelDir, { recursive: true, force: true });
}
