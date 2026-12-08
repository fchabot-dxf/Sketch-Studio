// tests/top-margin-1089-live.test.js — TASK 1089 (owner 2026-12-01: "Ok"): THE STOCK TOP MARGIN APPLIES, in the BUILT Fusion panel (scripts/build-site.cjs shaper-fusion,
// served as the add-in serves it: the harness of fusion-no-op-1086-live.test.js, a window.adsk stub before load, the add-in's answers through
// window.fusionJavaScriptHandler). Desktop (1280 x 800, a real mouse) then a phone (390 x 844, real touch: tests/helpers/touch-gestures.js), each from an empty page:
//   pong -> Add selection -> selection_data (tests/fixtures/fusion-top-margin-1089.json: the add-in's 12 mm dome relief with an SA-42 stock: 14 mm thick, Top margin
//   2 mm) -> the board declares its top 2 mm above the part -> the dome picked, the toolbar's Roughing: its card's Depth "From model (14)" (mm: the dome's 12 + 2),
//   its note's levels from the 2 mm facing down to 14 mm, OK -> the same for its Contour (14 mm; its first level below the part's top) -> Export: the 3D board is 14 mm, its top at 0 beyond the work area, the dome's top carved to -2 mm (the Roughing's facing
//   at the margin: the board's top is the depth origin).
// No page exception / console error. Screenshots (legible, .evidence/1089/): <phase>-1-roughing-card.png, <phase>-2-contour-card.png, <phase>-3-3d.png,
// <phase>-4-3d-zoom.png.
import { cardNoteLive } from './op-row-1153-live.js'; // TASK 1153: the card's notes section is gone: its words are cut-plan.js's note functions'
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
const EVID = path.resolve('.evidence/1089');
fs.mkdirSync(EVID, { recursive: true });
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/fusion-top-margin-1089.json', import.meta.url), 'utf8'));
const PAYLOAD = { ...JSON.parse(fs.readFileSync(new URL(`./fixtures/${FIX.base}`, import.meta.url), 'utf8')).payload, selectionId: FIX.selectionId, stock: FIX.stock };
const M = PAYLOAD.stock.topOffsetMm, T = PAYLOAD.stock.thicknessMm, PART = PAYLOAD.regions[0].depthMm;
assert.deepStrictEqual([M, T, PART], [2, 14, 12], 'the fixture: a 12 mm dome, a 14 mm board, its top 2 mm above the dome');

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

const panelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-fusion-panel-1089-live-'));
buildFusionPanel(panelDir);
const panel = await servePanel(panelDir);
const cdp = await launchBrowser({ tag: '1089-panel', width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
const shot = async (name, clip) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  const file = path.join(EVID, name);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  console.log('screenshot ' + file);
};
const clipOf = (sel, scale = 2) => evalJs(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, b.left), y = Math.max(0, b.top); return { x, y, width: Math.min(b.right, innerWidth) - x, height: Math.min(b.bottom, innerHeight) - y, scale: ${scale} }; })()`);
const S = (m) => `import('./src/${m}.js')`; // the panel's modules (its page is at the top of its folder)
const pathsDone = `${S('op-paths')}.then((m) => m.generatingCount() === 0)`;
const openStage = async (id) => { // desktop: the header's stage tab; a phone: the drawer's stage button
  if (touch) { await press('.sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300); await press(`.sk-sidebar-stage[data-tab="${id}"]`); }
  else await press(`.sk-header-tab[data-tab="${id}"]`);
  await waitFor(`!document.getElementById('view-${id}').hidden`, `the ${id} stage`);
};

// the dome picked (Prepare's selection, as a press on it sets it), the operations toolbar's `type` (a phone: its dropdown row): its NEW operation, open; its card's Depth
// read and shot; OK, its paths generated
async function addOn(tag, type, partKey, n) {
  await evalJs(`(() => { const k = ${JSON.stringify(partKey)}, i = k.indexOf(':'); window.__prepareView.setSelection([{ kind: k.slice(0, i), id: k.slice(i + 1) }]); return true; })()`);
  await typeLive({ evalJs, waitFor, clickEl: press }, type);
  await waitFor(`(() => { const op = window.__prepareView.activeOp(); return !!op && op.type === ${JSON.stringify(type)} && !document.querySelector('#prepare-panel .cut-actions').hidden; })()`, `${tag}: the dome's new ${type}, open`, 60000);
  const depth = await evalJs(`${S('cut-plan')}.then((m) => { const op = window.__prepareView.activeOp(); return { stored: op.settings.cutDepth, reads: m.recordOf(op, op.geometry[0]).cutDepth }; })`);
  const field = await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-depth'); return i ? { value: i.value, placeholder: i.placeholder, unit: i.parentElement.querySelector('.cut-unit').textContent } : null; })()`);
  console.log(`${tag}: the ${type}'s Depth ${JSON.stringify(depth)}; its field ${JSON.stringify(field)}`);
  assert.deepStrictEqual(depth, { stored: 'model', reads: PART + M }, `${tag}: the ${type}'s Depth From model reads the dome's ${PART} mm + the ${M} mm margin`);
  const shown = field.unit === 'in' ? String(Number(((PART + M) / 25.4).toFixed(3))) : String(PART + M); // the document's unit (Length precision 3)
  assert.deepStrictEqual(field, { value: '', placeholder: `From model (${shown})`, unit: field.unit }, `${tag}: its card's Depth field shows From model (${shown} ${field.unit} = ${PART + M} mm)`);
  // the card's tab that holds the Depth row (its heights: the Depth's own tab), pressed as the user does, then the Depth row in view, and the levels note (its Roughing /
  // Contour line: the levels from the margin down)
  const depthTab = await evalJs(`(() => { const row = document.querySelector('#prepare-panel .cut-depth').closest('.cut-row'); const t = row && row.dataset.tab; return t || null; })()`);
  const tabs = await evalJs(`[...document.querySelectorAll('#prepare-panel .cut-tab')].map((b) => b.dataset.tab)`);
  for (const t of tabs) { // the tab whose rows show the Depth
    if (await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-depth'); return !!i && i.offsetParent !== null; })()`)) break;
    await press(`#prepare-panel .cut-tab[data-tab="${t}"]`); await sleep(250);
  }
  assert.ok(await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-depth'); return !!i && i.offsetParent !== null; })()`), `${tag}: the card's Depth row shown (tabs ${JSON.stringify(tabs)}, ${depthTab})`);
  await evalJs(`(() => { const r = document.querySelector('#prepare-panel .cut-depth'); if (r) r.scrollIntoView({ block: 'center' }); })()`);
  await sleep(200);
  // TASK 1142: the levels' words are read off the paths generated NOW (a peek: cut-plan.js levelsSummary with request:false), so they are empty until the open operation's paths exist: the
  // read before that gave "" (a race that failed this test in several merge gates, on main too). Wait for the words (the paths made), not a sleep.
  const src = await evalJs(`new URL('./src', location.href).pathname`);
  let words = [];
  for (const end = Date.now() + 60000; !(words = await cardNoteLive({ evalJs }, src)).join('').startsWith(type === 'roughing' ? 'Roughing:' : 'Contour:') && Date.now() < end;) await sleep(100);
  const note = words.join(''); // the panel's modules (S above) // TASK 1153: the card's notes section is gone: the levels' words are cut-plan.js levelsNoteItems'
  console.log(`${tag}: the ${type}'s note ${JSON.stringify(note)}`);
  const inU = (mm) => (field.unit === 'in' ? String(Number((mm / 25.4).toFixed(3))) : String(mm));
  const span = note.startsWith(type === 'roughing' ? 'Roughing:' : 'Contour:') ? note.match(/levels,\s+([0-9.]+)\s+to\s+([0-9.]+)\s/) : null; // (the note's spaces may be no-break ones: \s)
  assert.ok(span && span[2] === inU(PART + M), `${tag}: the ${type}'s levels run down to ${inU(PART + M)} ${field.unit}: ${note}`);
  if (type === 'roughing') assert.strictEqual(span[1], inU(M), `${tag}: the Roughing's first level is the facing at the ${M} mm margin (${inU(M)} ${field.unit})`);
  else assert.ok(Number(span[1]) > Number(inU(M)), `${tag}: the Contour's first level is below the part's top (${span[1]} > ${inU(M)} ${field.unit})`);
  await shot(`${tag}-${n}-${type}-card.png`, await clipOf('#prepare-panel .cut-card'));
  await press('#prepare-panel .cut-ok');
  await waitFor(pathsDone, `${tag}: the ${type}'s paths generated`, 120000);
}

async function phase(tag, { width, height, mobile }) {
  touch = mobile;
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
  await send('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: 'all' }); // each phase from an empty page (the panel's own origin)
  await navigate(`${ORIGIN}/index.html`);
  await waitForApp('design-canvas');
  await waitFor(`!!document.getElementById('btn-fusion-add-selection')`, tag + ': the Fusion bar');
  await evalJs(`window.fusionJavaScriptHandler.handle('pong', JSON.stringify({ action: 'pong', fusionVersion: '2.0.20256', documentName: 'test freeform mesh v3' }))`);
  await press('#btn-fusion-add-selection');
  await waitFor(`window.adsk._sent.some((m) => m.action === 'add_selection')`, tag + ': add_selection sent');
  await evalJs(`window.fusionJavaScriptHandler.handle('selection_data', ${JSON.stringify(JSON.stringify(PAYLOAD))})`);
  await waitFor(`${S('operations-store')}.then((m) => m.regionKeys().some((k) => Array.isArray((m.regionOf(k) || {}).levels)))`, `${tag}: the relief imported`, 30000);
  const board = await evalJs(`${S('stock')}.then((m) => m.resolveStock(window.__designController.state).board)`);
  console.log(`${tag}: the board ${JSON.stringify(board)}`);
  assert.deepStrictEqual(board, { kind: 'profile', key: null, thickness: T, thicknessFrom: 'model', topOffsetMm: M }, `${tag}: the selection board: the stock sketch, ${T} mm, its top ${M} mm above the part`);
  const partKey = await evalJs(`${S('selection-list')}.then((m) => m.getSelections().find((e) => e.id === ${JSON.stringify(PAYLOAD.selectionId)}).cutKeys[0])`);

  // 1-2. the cards' Depths
  await addOn(tag, 'roughing', partKey, 1);
  await addOn(tag, 'contour', partKey, 2);
  const ops = await evalJs(`${S('operations-store')}.then((m) => m.storeOps().map((o) => o.type))`);
  assert.deepStrictEqual(ops, ['roughing', 'contour'], `${tag}: the Roughing and its Contour`);
  const levels = await evalJs(`${S('cut-plan')}.then((m) => m.planEntries().map((e) => ({ type: e.rec.cutType, depth: e.rec.cutDepth, top: e.rec.partTop, first: e.rec.levels[0].z })))`);
  console.log(`${tag}: what the derivation is handed ${JSON.stringify(levels)}`);
  assert.deepStrictEqual(levels, [{ type: 'roughing', depth: T, top: M, first: M }, { type: 'contour', depth: T, top: M, first: M }], `${tag}: both cut the dome placed ${M} mm below the board's top (the level grid's origin ${M})`);

  // 3. Export: the 3D
  await openStage('review');
  await waitFor(`${S('fusion-main')}.then((m) => { const v = m.currentReviewView(); return !!(v && v.lastBuild && v.lastBuild.triangles > 0) && !document.getElementById('review-info').querySelector('.sk-wait-spin, .sk-wait-action'); })`, `${tag}: the 3D board built`, 240000);
  await sleep(1200);
  const view = await evalJs(`${S('fusion-main')}.then((m) => { const v = m.currentReviewView(); return { box: v.inspect().box, levels: v.lastBuild.levels, triangles: v.lastBuild.triangles }; })`);
  console.log(`${tag}: the 3D ${JSON.stringify(view)}`);
  assert.strictEqual(view.box.y, -T, `${tag}: the 3D board's underside at -${T} mm (its top at 0)`);
  // the carved wood the 3D draws (#core relief-model buildRelief's height grid, from the page's own plan items and stock: the Review's inputs; it covers the cuts'
  // reach + a margin, the board beyond it is its plain top): the grid's corner (beyond the work area) at 0, the dome's apex (its top, the part frame's (12, 12): world
  // (12, -12)) at -M: the facing cleared the margin above it
  const core = await evalJs(`performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\\/relief-model\\.js$/.test(n))`);
  assert.ok(core, `${tag}: the panel loaded #core relief-model.js`);
  const h = await evalJs(`Promise.all([${S('cut-plan')}, import(${JSON.stringify(core)}), ${S('stock')}]).then(([c, r, s]) => {
    const st = window.__designController.state, rel = r.buildRelief({ stock: s.resolveStock(st).stock, items: c.planReliefItems(st, { ticked: true }) }), g = rel.grid;
    const at = (x, y) => g.hc[g.idx(Math.round((x - g.x0) / g.dx), Math.round((y - g.y0) / g.dy))]; // (TASK 1146: the grid's CELLS, each its centre's exact carve (hc); a cells grid keeps no smooth field)
    return { corner: g.hc[g.idx(0, 0)], apex: at(12, -12), shallowest: Math.min(...rel.levels.map((l) => l.depth)), thickness: rel.stockBox.thickness }; })`);
  console.log(`${tag}: the carved heights ${JSON.stringify(h)}`);
  assert.strictEqual(h.thickness, T, `${tag}: the board ${T} mm`);
  assert.ok(Math.abs(h.corner) < 1e-9, `${tag}: the board's top (the carve grid's corner, beyond the work area) at 0: ${h.corner}`);
  assert.ok(Math.abs(h.apex + M) < 0.05, `${tag}: the dome's top at -${M} mm: ${h.apex}`);
  assert.strictEqual(h.shallowest, M, `${tag}: the shallowest cut is the facing at ${M} mm`);
  await shot(`${tag}-3-3d.png`, await clipOf('#view-review', 1));
  const apex = await evalJs(`${S('fusion-main')}.then((m) => { const v = m.currentReviewView(), r = document.getElementById('review-canvas-host').getBoundingClientRect(), p = v.screenOf([12, -${M}, -12]); return { x: r.left + p.x, y: r.top + p.y, w: r.width, h: r.height }; })`);
  const zw = Math.min(200, apex.w), zh = Math.min(140, apex.h);
  await shot(`${tag}-4-3d-zoom.png`, { x: Math.max(0, apex.x - zw / 2), y: Math.max(0, apex.y - zh / 2), width: zw, height: zh, scale: 4 });
}

try {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.adsk = { _sent: [], fusionSendData(action, data) { this._sent.push({ action, data }); return '{}'; } };
  })();` });
  await phase('desktop', { width: 1280, height: 800, mobile: false });
  await phase('phone', { width: 390, height: 844, mobile: true });
  assert.deepStrictEqual(problems, [], 'no page exception / console error');
  console.log('top-margin-1089-live: ok');
} finally {
  await close();
  await new Promise((r) => panel.server.close(r));
  fs.rmSync(panelDir, { recursive: true, force: true });
}
