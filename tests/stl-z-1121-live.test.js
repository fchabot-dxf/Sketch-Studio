// tests/stl-z-1121-live.test.js — TASK 1121 (owner 2026-12-05: "Below zero cuts it yes, above board cuts it too yes, but it also raises its bottom"): an STL part's
// Z POSITION on the Mesh card, in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: a hemisphere dome, R 30 mm, so 30 high: opened, the board is
// 30 thick), written to a temp file and opened through the drawer's Open 3D mesh (never the owner's files).
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch: tests/helpers/touch-gestures.js; resetBufferLive before each phase):
//   the dome opened, its Roughing added as the user does; the card's Z position row: 0 mm, its − / + stepper; the 3D Review (flush);
//   Z -5 typed: the part sunk (the source and the region say -5; the Roughing kept; the board still 30); what the derivation is handed (cut-plan.js planEntries):
//     no level deeper than the board, the deepest AT 30, the Roughing's depth 30; the export's deepest cut 30; the 3D Review (sunk: the dome's lowest 5 mm cut through);
//   Z 10 typed: raised: no level above the board's top, the top one at 0, the deepest at 20, the Roughing's depth 20, the export's deepest 20; the 3D Review (raised:
//     the dome's top cut flat, the floor round it at 20);
//   Undo (the footer's button) twice: -5, then 0 again (the part's own levels).
// No console error / page exception. Evidence: .evidence/1121/live-<device>-card-<state>.png, live-<device>-review-<state>.png.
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

const EVIDENCE_DIR = path.resolve('.evidence/1121');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1121-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: '1121-stl-z', width: 1280, height: 800 });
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
    return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16, scale: 1 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const Z = '#prepare-panel .stl-card [data-row="stlZ"]';
const openStage = async (id) => { // desktop: the header's stage tab; a phone: the drawer's stage button
  if (touch) { await clickEl('.sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300); await clickEl(`.sk-sidebar-stage[data-tab="${id}"]`); }
  else await clickEl(`.sk-header-tab[data-tab="${id}"]`);
  await waitFor(`!document.getElementById('view-${id}').hidden`, `the ${id} stage`);
};
const openStl = async (what) => {
  await evalJs('delete window.showOpenFilePicker'); // the <input type=file> path (as on a phone): the chooser can be intercepted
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
const openCard = async () => {
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`)) await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'the Mesh card open');
  await sleep(300);
};
const typeZ = async (text) => {
  await clickEl(`${Z} .cut-num`);
  await waitFor(`document.activeElement === document.querySelector(${JSON.stringify(Z + ' .cut-num')})`, 'the Z field focused');
  await evalJs(`document.activeElement.select()`);
  await send('Input.insertText', { text });
  await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
  await sleep(300);
  await clickEl('#prepare-panel .stl-card .stl-ok'); // TASK 1126: a change of the Mesh card is applied by its OK
  await sleep(300);
};
// the part now: the card's field, the source's and the region's zMm, the board, the operations, what the Roughing is handed (its levels' depths, its depth), the export's depths
const state = () => evalJs(`Promise.all([import('/apps/shaper/src/operations-store.js'), import('/apps/shaper/src/stl-source.js'), import('/apps/shaper/src/stock.js'),
    import('/apps/shaper/src/cut-plan.js'), import('/apps/shaper/src/export-payload.js')]).then(([o, s, k, C, E]) => {
  const key = o.regionKeys().filter((x) => Array.isArray((o.regionOf(x) || {}).levels)).pop();
  const e = C.planEntries().find((x) => x.rec.cutType === 'roughing' && x.planKey === key);
  const zs = e.rec.levels.map((l) => l.z);
  const svg = E.shaperSvgOf(window.__designController.state, C.planEntries({ ticked: true }));
  const depths = [...svg.matchAll(/shaper:cutDepth="([\\d.]+) ?mm"/g)].map((m) => Number(m[1]));
  return { field: document.querySelector(${JSON.stringify(Z + ' .cut-num')}).value, unit: document.querySelector(${JSON.stringify(Z + ' .stl-size-unit')}).textContent,
    src: s.getStlSource().zMm, region: o.regionOf(key).zMm ?? null, board: k.boardThickness(), ops: o.storeOps().map((op) => op.id + ':' + op.type),
    top: zs[0], deepest: zs[zs.length - 1], minZ: Math.min(...zs), maxZ: Math.max(...zs), depth: e.rec.cutDepth, exportMax: Math.max(...depths) }; })`);
const settled = (z) => waitFor(`import('/apps/shaper/src/stl-source.js').then((s) => s.getStlSource().zMm === ${z}).then((ok) => ok && import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0))`, `the part at z ${z}, its paths made`, 60000);
const review = async (name) => {
  await openStage('review');
  await waitFor(REVIEW_BUILT, name + ': the Review built', 180000);
  await sleep(800);
  // zoomed onto the part (the board is the part + its margin all round): the wheel at the canvas's centre, where the view puts the part
  const c = await evalJs(`(() => { const r = document.getElementById('review-canvas-host').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', clickCount: 0 });
  for (let i = 0; i < 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -300 }); await sleep(150); }
  await sleep(600);
  await shot(name, '#review-canvas-host');
  await openStage('prepare');
  await sleep(300);
};

async function phase(dev) {
  await openStl(dev);
  await addOnReliefLive(t); // the user's Roughing on the relief
  await openCard();
  await waitFor(`!!document.querySelector(${JSON.stringify(Z)})`, dev + ': the Z position row');
  const s0 = await state();
  console.log(`${dev} flush: ${JSON.stringify(s0)}`);
  assert.deepStrictEqual([s0.field, s0.unit, s0.src, s0.region, s0.board], ['0', 'mm', 0, null, 30], dev + ': Z position 0 mm, the board 30');
  assert.deepStrictEqual([s0.deepest, s0.depth, s0.exportMax], [30, 30, 30], dev + ': flush: the deepest level, the Roughing and the export at 30');
  assert.strictEqual(await evalJs(`document.querySelectorAll(${JSON.stringify(Z + ' .cut-step')}).length`), 2, dev + ': the field has the one − / + stepper');
  if (touch) {
    const h = await evalJs(`[...document.querySelectorAll(${JSON.stringify(Z + ' .stl-dim, ' + Z + ' .cut-step')})].map((e) => Math.round(e.getBoundingClientRect().height))`);
    assert.ok(h.every((v) => v >= 44), dev + ': the Z field and its steppers 44 px tall: ' + h);
  }
  await evalJs(`document.querySelector(${JSON.stringify(Z)}).scrollIntoView({ block: 'nearest' })`);
  await shot(`live-${dev}-card-flush.png`, '#prepare-panel .stl-card');
  await review(`live-${dev}-review-flush.png`);

  // SUNK -5
  await openCard();
  await typeZ('-5');
  await settled(-5);
  const s1 = await state();
  console.log(`${dev} sunk -5: ${JSON.stringify(s1)}`);
  assert.deepStrictEqual([s1.field, s1.src, s1.region, s1.board, s1.ops], ['-5', -5, -5, 30, s0.ops], dev + ': sunk: -5 on the card, the source and the region; the board 30; the Roughing kept');
  assert.ok(s1.maxZ <= 30 + 1e-9, dev + ': sunk: no level deeper than the board');
  assert.deepStrictEqual([s1.top, s1.deepest, s1.depth, s1.exportMax], [5, 30, 30, 30], dev + ': sunk: the part\'s top 5 down (an empty level), the deepest level, the Roughing and the export at the board\'s bottom (30)');
  await evalJs(`document.querySelector(${JSON.stringify(Z)}).scrollIntoView({ block: 'nearest' })`);
  await shot(`live-${dev}-card-sunk.png`, '#prepare-panel .stl-card');
  await review(`live-${dev}-review-sunk.png`);

  // RAISED +10
  await openCard();
  await typeZ('10');
  await settled(10);
  const s2 = await state();
  console.log(`${dev} raised 10: ${JSON.stringify(s2)}`);
  assert.deepStrictEqual([s2.field, s2.src, s2.region, s2.board, s2.ops], ['10', 10, 10, 30, s0.ops], dev + ': raised: 10; the board still 30; the Roughing kept');
  assert.ok(s2.minZ >= 0, dev + ': raised: no level above the board\'s top');
  assert.deepStrictEqual([s2.top, s2.deepest, s2.depth, s2.exportMax], [0, 20, 20, 20], dev + ': raised: the top level at the surface, the deepest, the Roughing and the export at the risen bottom (30 - 10)');
  await evalJs(`document.querySelector(${JSON.stringify(Z)}).scrollIntoView({ block: 'nearest' })`);
  await shot(`live-${dev}-card-raised.png`, '#prepare-panel .stl-card');
  await review(`live-${dev}-review-raised.png`);

  // Undo twice (the footer's button): -5, then 0
  await clickEl('#btn-undo');
  await settled(-5);
  assert.deepStrictEqual((({ field, region, deepest }) => [field, region, deepest])(await state()), ['-5', -5, 30], dev + ': Undo: -5 again');
  await clickEl('#btn-undo');
  await settled(0);
  const s3 = await state();
  assert.deepStrictEqual([s3.field, s3.region, s3.top, s3.deepest, s3.depth], ['0', null, 0, 30, 30], dev + ': Undo: 0 again, the part\'s own levels');
}

try {
  // ── DESKTOP 1280 x 800, mouse ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('desktop');

  // ── PHONE 390 x 844, touch ──
  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await phase('phone');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`stl-z-1121-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
