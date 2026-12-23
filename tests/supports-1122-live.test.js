// tests/supports-1122-live.test.js — TASK 1122 (owner 2026-12-05: "a column support system for 3d carving ... custom grid in form, allow override per column, allow to move
// the whole grid as a whole" -> "column is a tab in roughing"): a Roughing's SUPPORTS in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: a hemisphere
// dome, R 30 mm), written to a temp file and opened through the drawer's Open 3D mesh (never the owner's files).
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch: tests/helpers/touch-gestures.js; resetBufferLive before each phase):
//   the dome opened, its Roughing and Contour added as the user does; the Roughing opened (its list row's Edit), Supports tab (TASK 1131): Supports = Columns, Spacing X / Y 25,
//   Column diameter 6 typed: the canvas draws the columns (hand-cut look) and ONE grid handle; a phone: every support's and the handle's hit area 44 px at least;
//   the GRID HANDLE dragged: Grid X / Y take the drag (in mm) and every column moves by it; ONE COLUMN dragged: only its edit (dx / dy) and its place change;
//   TASK 1125 (owner 2026-12-06: "make width a global param not per line"): a size stored in a support's edit (TASK 1122's size handle; put in the store as a saved
//   design holds it) is not drawn (the column has the Column diameter), the selected column has NO size handle, and dragging it writes its edit without the size;
//   one column REMOVED (desktop: clicked, then the Delete key; a phone: a finger held on it, its menu's Remove); one set WITH THE SHAPER through its menu (desktop: a
//   right click; a phone: held): its dashed look; OK (its paths made); the card's note counts them; the 3D Review shows them (built; screenshot).
// No console error / page exception. Evidence: .evidence/1122/live-<device>-prepare-<step>.png, live-<device>-review.png.
import { cardNoteLive, cardNoteWarnLive, rowWordsLive } from './op-row-1153-live.js'; // TASK 1153: the card's notes section is gone: its words are the note functions' (or the operation's row)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import { REVIEW_BUILT } from './helpers/review-built.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1122');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1122-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: '1122-supports', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

let touch = false;
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(350); return; }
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
const shot = async (name, sel) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth - Math.max(0, r.left)), height: Math.min(r.height, innerHeight - Math.max(0, r.top)), scale: 1 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const openStage = async (id) => {
  if (touch) { await clickEl('.sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300); await clickEl(`.sk-sidebar-stage[data-tab="${id}"]`); }
  else await clickEl(`.sk-header-tab[data-tab="${id}"]`);
  await waitFor(`!document.getElementById('view-${id}').hidden`, `the ${id} stage`);
};
const openStl = async (what) => {
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, what + ': the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, what + ': the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};
const typeRow = async (row, text) => {
  const sel = `#prepare-panel .cut-row[data-row="${row}"] .cut-num`;
  await clickEl(sel);
  await waitFor(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`, `${row} focused`);
  await evalJs(`document.activeElement.select()`);
  await send('Input.insertText', { text });
  await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
  await sleep(300);
};
// the open Roughing's supports as drawn: each one's id, kind, world centre (its body's cx / cy), its screen centre, its hit size; the grid handle's screen centre; its settings
// and edits in the store
const supports = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => {
  const op = o.storeOps().find((x) => x.type === 'roughing');
  const els = [...document.querySelectorAll('#prepare-support-group .sk-support')].map((g) => { const b = g.querySelector('.sk-support-body'), h = g.querySelector('.sk-support-hit'), r = b.getBoundingClientRect(), hr = h ? h.getBoundingClientRect() : r;
    return { id: g.dataset.sup, by: g.dataset.supBy, cls: g.getAttribute('class'), r: Number(b.getAttribute('r')), cx: Number(b.getAttribute('cx')), cy: Number(b.getAttribute('cy')), sx: Math.round(r.left + r.width / 2), sy: Math.round(r.top + r.height / 2), hit: Math.round(Math.min(hr.width, hr.height)) }; });
  const gh = document.querySelector('#prepare-support-group .sk-support-grid .sk-lead-hit'), gr = gh ? gh.getBoundingClientRect() : null;
  return { els, grid: gr ? { x: Math.round(gr.left + gr.width / 2), y: Math.round(gr.top + gr.height / 2), hit: Math.round(Math.min(gr.width, gr.height)) } : null,
    settings: Object.fromEntries(Object.entries(op.settings).filter(([k]) => /^support|^column/.test(k))), edits: op.geometry[0].supportEdits || null }; })`).then(async (c) => ({ ...c, note: await cardNoteLive({ evalJs }) })); // TASK 1153: the note's words are cut-plan.js's note functions' (the card's notes section is gone)
const byId = (s, id) => s.els.find((e) => e.id === id);
const drag = async (a, b) => {
  if (touch) { await touchGestures(send, { id: 0 }).drag(a, b, { steps: 10 }); await sleep(400); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10, button: 'left', buttons: 1, clickCount: 0 }); await sleep(20); }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
};
// a support's menu: a right click (desktop) or a finger held still (a phone), then its item
const menuPick = async (p, item) => {
  if (touch) await touchGestures(send, { id: 0 }).longPress(p, { holdMs: 800 });
  else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', clickCount: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'right', buttons: 2, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'right', buttons: 0, clickCount: 1 });
  }
  await waitFor(`!!document.querySelector('.sk-context-menu [data-id="${item}"]')`, `the support's menu: ${item}`);
  await sleep(200);
  await clickEl(`.sk-context-menu [data-id="${item}"]`);
  await sleep(300);
};
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`);

async function phase(dev) {
  await openStl(dev);
  await addOnReliefLive(t); // the user's Roughing, then the part's Contour
  await addOnReliefLive(t, 'contour');
  const roughId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => o.storeOps().find((x) => x.type === 'roughing').id)`);
  // TASK 1125: c:0,1 holds a size of its own, as a design saved with TASK 1122's size handle does: put in the store BEFORE the Roughing is opened (as a document is
  // loaded; written inside an open session it would bypass the session's carry of the other operations' paths, prepare-stage.js withCarry)
  await evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => { const op = o.storeOps().find((x) => x.type === 'roughing'); o.setRefSupportEdits(op.geometry[0], { 'c:0,1': { size: 14 } }); })`);
  await openOpLive(t, roughId);
  await clickEl('#prepare-panel .cut-tab[data-tab="supports"]');
  await clickEl('#prepare-panel .cut-row[data-row="supports"] .cut-preset[data-value="columns"]');
  await typeRow('supportSpacingX', '25'); await typeRow('supportSpacingY', '25'); await typeRow('columnDia', '6');
  // TASK 1185b: on a narrow screen the open card covers the centered dome's grid handle and supports; pan/zoom the view left of #prepare-panel until uncovered.
  const movedView = await evalJs(`(() => {
    const pv = window.__prepareView, svg = document.getElementById('prepare-canvas'), panel = document.getElementById('prepare-panel');
    const grid = document.querySelector('#prepare-support-group .sk-support-grid .sk-lead-hit');
    if (!pv || !svg || !panel || !grid) return false;
    const pr = panel.getBoundingClientRect(), sr = svg.getBoundingClientRect();
    const targets = [grid, ...document.querySelectorAll('#prepare-support-group .sk-support .sk-support-body')];
    const uncovered = targets.every((el) => { const r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y); return hit && svg.contains(hit); });
    if (uncovered) return false;
    const gr = grid.getBoundingClientRect();
    const pt = svg.createSVGPoint(); pt.x = gr.left + gr.width / 2; pt.y = gr.top + gr.height / 2;
    const gw = pt.matrixTransform(svg.getScreenCTM().inverse());
    const freeW = pr.left - sr.left;
    const pxPerMm = Math.max(1.5, Math.min(2.2, (freeW - 42) / 55));
    const newW = sr.width / pxPerMm, targetX = sr.left + (freeW - 10) / 2;
    pv.setView({ x: gw.x + (0.5 - (targetX - sr.left) / sr.width) * newW, y: gw.y, w: newW, h: newW * sr.height / sr.width });
    return true;
  })()`);
  if (movedView) await sleep(150);
  const s0 = await supports();
  console.log(`${dev} grid: ${JSON.stringify({ settings: s0.settings, n: s0.els.length, ids: s0.els.map((e) => e.id), grid: s0.grid, note: s0.note })}`);
  assert.deepStrictEqual([s0.settings.supports, s0.settings.supportSpacingX, s0.settings.supportSpacingY, s0.settings.columnDia], ['columns', 25, 25, 6], dev + ': Columns, every 25 mm, 6 mm across (typed on the card)');
  assert.ok(s0.els.length >= 5 && s0.els.every((e) => e.by === 'hand' && /sk-support-hand/.test(e.cls)), dev + ': the columns drawn, all by hand: ' + s0.els.length);
  assert.ok(s0.grid, dev + ': ONE grid handle');
  assert.deepStrictEqual(s0.edits, { 'c:0,1': { size: 14 } }, dev + ' 1125: the stored size is in the store');
  assert.ok(s0.els.every((e) => e.r === 3), dev + ' 1125: every column drawn at the Column diameter (r 3), c:0,1 too (its stored 14 not read): ' + s0.els.map((e) => e.id + ' r' + e.r).join(', '));
  const c00 = byId(s0, 'c:0,0'), c10 = byId(s0, 'c:1,0'), cm0 = byId(s0, 'c:-1,0'), c0m = byId(s0, 'c:0,-1');
  assert.ok(c00 && c10 && cm0 && c0m, dev + ': the columns round the centre');
  near(c10.cx - c00.cx, 25, 1e-6, dev + ': 25 mm apart');
  const pxPerMm = (c10.sx - c00.sx) / 25;
  assert.ok(pxPerMm > 1, dev + ': px per mm ' + pxPerMm);
  if (touch) assert.ok(s0.grid.hit >= 44 && s0.els.every((e) => e.hit >= 44), dev + ': 44 px targets: the handle ' + s0.grid.hit + ', the columns ' + s0.els.map((e) => e.hit));
  assert.ok(s0.note.some((x) => new RegExp(`^Supports: ${s0.els.length} columns, cut off by hand afterwards$`).test(x)), dev + ': the note: ' + s0.note);
  await shot(`live-${dev}-prepare-grid.png`, '#prepare-canvas');

  // the GRID dragged by its handle: Grid X / Y take it, every column moves by it
  const tolMm = 1.5 / pxPerMm; // a drag lands to the screen pixel
  const gd = { x: Math.max(Math.round(5 * pxPerMm), 10), y: -Math.max(Math.round(4 * pxPerMm), 10) };
  await drag(s0.grid, { x: s0.grid.x + gd.x, y: s0.grid.y + gd.y });
  const s1 = await supports();
  console.log(`${dev} grid moved: ${JSON.stringify(s1.settings)}`);
  near(s1.settings.supportX, gd.x / pxPerMm, tolMm, dev + ': Grid X took the drag (mm)'); near(s1.settings.supportY, gd.y / pxPerMm, tolMm, dev + ': Grid Y took the drag (mm)');
  const dx = s1.settings.supportX, dy = s1.settings.supportY;
  for (const e of s0.els) { const f = byId(s1, e.id); if (f) { near(f.cx, e.cx + dx, 1e-6, `${dev} ${e.id}: moved with the grid (x)`); near(f.cy, e.cy + dy, 1e-6, `${dev} ${e.id}: moved with the grid (y)`); } }
  assert.strictEqual(await evalJs(`document.querySelector('#prepare-panel .cut-row[data-row="supportX"] .cut-num').value`), String(Math.round(dx * 1000) / 1000).replace(/\.?0+$/, '') || '0', dev + ': the card\'s Grid X shows it');
  await shot(`live-${dev}-prepare-grid-moved.png`, '#prepare-canvas');

  // ONE column dragged: only its edit and its place change
  const a = byId(s1, 'c:1,0');
  const cdy = Math.max(Math.round(3 * pxPerMm), 14); // past the hold-still circle (8 px) a finger on a support has before it drags
  await drag({ x: a.sx, y: a.sy }, { x: a.sx, y: a.sy + cdy });
  const s2 = await supports();
  console.log(`${dev} column moved: ${JSON.stringify(s2.edits)}`);
  assert.deepStrictEqual(Object.keys(s2.edits || {}).sort(), ['c:0,1', 'c:1,0'], dev + ': one new edit, c:1,0\'s (c:0,1 keeps its stored size)');
  near(s2.edits['c:1,0'].dy, cdy / pxPerMm, tolMm, dev + ': c:1,0 moved down by the drag (mm)'); assert.ok(!s2.edits['c:1,0'].dx || Math.abs(s2.edits['c:1,0'].dx) < tolMm, dev + ': ... not across');
  for (const e of s1.els) { const f = byId(s2, e.id); assert.ok(f, `${dev} ${e.id} still there`); if (e.id !== 'c:1,0') assert.deepStrictEqual([f.cx, f.cy], [e.cx, e.cy], `${dev} ${e.id}: not moved`); }
  near(byId(s2, 'c:1,0').cy, a.cy + s2.edits['c:1,0'].dy, 1e-6, dev + ': c:1,0 drawn where its edit says');
  // TASK 1125: c:0,1 (its stored size 14) pressed: selected, NO size handle; dragged: its edit = the move only (the size dropped), still the Column diameter
  const r0 = byId(s2, 'c:0,1');
  await press(r0.sx, r0.sy);
  const sel = await supports();
  assert.ok(/is-selected/.test(byId(sel, 'c:0,1').cls), dev + ' 1125: c:0,1 selected');
  assert.strictEqual(await evalJs(`document.querySelectorAll('#prepare-support-group .sk-support-size').length`), 0, dev + ' 1125: no size handle on the selected column');
  await shot(`live-${dev}-prepare-selected-no-size-handle.png`, '#prepare-canvas');
  await drag({ x: r0.sx, y: r0.sy }, { x: r0.sx, y: r0.sy + cdy });
  const s2b = await supports();
  console.log(`${dev} 1125 c:0,1 moved: ${JSON.stringify(s2b.edits['c:0,1'])}`);
  assert.deepStrictEqual(Object.keys(s2b.edits['c:0,1']), ['dy'], dev + ' 1125: c:0,1 moved: its edit holds the move only (the stored size dropped)');
  near(s2b.edits['c:0,1'].dy, cdy / pxPerMm, tolMm, dev + ' 1125: ... by the drag (mm)');
  assert.strictEqual(byId(s2b, 'c:0,1').r, 3, dev + ' 1125: ... at the Column diameter');
  assert.deepStrictEqual(Object.keys(s2b.edits).sort(), ['c:0,1', 'c:1,0'], dev + ': two edits now (both moved)');

  // one REMOVED (desktop: clicked, then Delete; a phone: its menu's Remove), one WITH THE SHAPER through its menu
  const b = byId(s2, 'c:-1,0');
  if (touch) await menuPick({ x: b.sx, y: b.sy }, 'support-remove');
  else { await press(b.sx, b.sy); assert.ok(/is-selected/.test(byId(await supports(), 'c:-1,0').cls), dev + ': c:-1,0 selected'); await sendRealKey(send, 'Delete', 'Delete', 46, 0); await sleep(300); }
  const s3 = await supports();
  assert.ok(!byId(s3, 'c:-1,0') && s3.edits['c:-1,0'] && s3.edits['c:-1,0'].removed === true, dev + ': c:-1,0 removed: ' + JSON.stringify(s3.edits));
  assert.strictEqual(s3.els.length, s2.els.length - 1, dev + ': one fewer');
  const c = byId(s3, 'c:0,-1');
  await menuPick({ x: c.sx, y: c.sy }, 'support-shaper');
  const s4 = await supports();
  assert.ok(byId(s4, 'c:0,-1').by === 'shaper' && /sk-support-shaper/.test(byId(s4, 'c:0,-1').cls) && s4.edits['c:0,-1'].by === 'shaper', dev + ': c:0,-1 with the Shaper: its dashed look, its edit');
  assert.ok(s4.note.some((x) => new RegExp(`^Supports: ${s4.els.length} columns, 1 cut last by this Roughing$`).test(x)), dev + ': the note: ' + s4.note);
  await shot(`live-${dev}-prepare-edited.png`, '#prepare-canvas');
  await okLive(t);
  const s5 = await supports();
  assert.deepStrictEqual(s5.edits, s4.edits, dev + ': OK keeps the edits');

  // the 3D Review: built with the supports (screenshot)
  await openStage('review');
  await waitFor(REVIEW_BUILT, dev + ': the Review built', 240000);
  await sleep(800);
  const cc = await evalJs(`(() => { const r = document.getElementById('review-canvas-host').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc.x, y: cc.y, button: 'none', clickCount: 0 });
  for (let i = 0; i < 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cc.x, y: cc.y, deltaX: 0, deltaY: -300 }); await sleep(150); }
  await sleep(800);
  await shot(`live-${dev}-review.png`, '#review-canvas-host');
  await openStage('prepare');
}

try {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('desktop');

  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('phone');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`supports-1122-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
