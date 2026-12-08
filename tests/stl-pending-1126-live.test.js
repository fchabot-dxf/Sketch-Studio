// tests/stl-pending-1126-live.test.js — TASK 1126 (owner 2026-12-06, on his phone: "App froze when I tried changing the stl size"; ruling: "the stepper changes a preview
// of the stl not the actual thing and an OK button confirms"), in the real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: the 120 x 80 x 19 block with a
// pocket and a through hole), written to a temp file and opened through the drawer's Open 3D mesh (never the owner's files). Its Roughing (Supports: Lines) and Contour
// are added as the user adds them.
//  DESKTOP 1280 x 800 (mouse), then PHONE 390 x 844 (touch; resetBufferLive first): the Mesh card's Width + pressed 10 times -> 0 slices (the test counts the STL
//   sources' changes: stl-source.js onStlSourceChange, one per slice) and 0 undo steps; the card shows 130 and its "Not applied yet" line, Cancel / OK (a phone: 44 px
//   tall); Prepare's canvas draws the preview (#prepare-mesh-preview-group: the outline 130 / 120 as wide); OK -> EXACTLY 1 slice, 1 undo step, the part 130 wide,
//   the preview gone, the operations kept. Then + 3 times, Cancel -> 0 slices, the card shows 130 again. A phone: a 1 s finger hold on the Width + steps the preview
//   LIVE (its width grows while held), nothing sliced. Screenshots before / preview / after (Prepare) for each device.
// No console error / page exception. Evidence: .evidence/1126/live-<device>-{before,preview,after}.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1126');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1126-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1126-stl-pending', width: 1280, height: 800 });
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
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(150); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(80);
};
// where an element's centre is on screen (scrolled into its box first), after checking nothing covers it there
const spot = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  return p;
};
const clickEl = async (sel) => { const p = await spot(sel); await press(p.x, p.y); };
const t = { evalJs, waitFor, clickEl };
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const PLUS = '#prepare-panel .stl-dim[data-axis="x"] .cut-step[data-d="1"]';
// the card, the slices so far (the sources' changes), the undo steps, the canvas preview's box (world) and the part's outline box now
const now = () => evalJs(`Promise.all([import('/apps/shaper/src/stl-source.js'), import('/apps/shaper/src/operations-store.js')]).then(([s, o]) => {
  const c = document.querySelector('#prepare-panel .stl-card'), st = window.__designController.state;
  const pts = (els) => els.flatMap((e) => [...e.getAttribute('d').matchAll(/[ML](-?[\\d.e+-]+) (-?[\\d.e+-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  const boxOf = (p) => (p.length ? { w: Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), h: Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1])) } : null);
  const pv = [...document.querySelectorAll('#prepare-mesh-preview-group path.sk-mesh-preview')];
  const js = [...new Set(st.shapes.filter((x) => !x.isConstruction).flatMap((x) => x.joints || []))].map((id) => st.joints.get(id)).filter(Boolean).map((j) => [j.x, j.y]);
  return { x: c.querySelector('.stl-dim[data-axis="x"] .cut-num').value, pending: c.querySelector('.stl-apply').dataset.pending === 'true', line: c.querySelector('.stl-pending').textContent,
    actions: c.querySelector('.stl-ok').classList.contains('is-lit'), slices: window.__t1126Slices, hist: st.history.length, preview: boxOf(pts(pv)), paths: pv.length, part: boxOf(js),
    width: s.getStlSource().sizeMm.x, ops: o.storeOps().map((op) => op.id + ':' + op.type) }; })`);
const r3 = (v) => Math.round(v * 1000) / 1000;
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
  await send('DOM.setFileInputFiles', { files: [BLOCK], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /block\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};
const openCard = async () => {
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`)) await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'the Mesh card open');
  await sleep(300);
};

async function phase(dev) {
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl(dev);
  await addOnReliefLive(t);
  const roughId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((o) => o.storeOps().find((x) => x.type === 'roughing').id)`);
  await openOpLive(t, roughId);
  await clickEl('#prepare-panel .cut-tab[data-tab="supports"]');
  await clickEl('#prepare-panel .cut-row[data-row="supports"] .cut-preset[data-value="lines"]');
  await sleep(200);
  await clickEl('#prepare-panel .cut-card .cut-ok');
  await waitFor(`!window.__prepareView.activeOp()`, dev + ': the Roughing closed (OK)');
  await addOnReliefLive(t, 'contour');
  await evalJs(`import('/apps/shaper/src/stl-source.js').then((m) => { window.__t1126Slices = 0; m.onStlSourceChange(() => { window.__t1126Slices++; }); })`);
  await openCard();
  const n0 = await now();
  console.log(`${dev} before: ${JSON.stringify(n0)}`);
  assert.deepStrictEqual([n0.x, n0.pending, n0.actions, n0.paths], ['120', false, false, 0], dev + ': 120, nothing pending, OK not lit (TASK 1158: Cancel / OK stay laid out), no preview');
  assert.deepStrictEqual(n0.ops.map((o) => o.split(':')[1]), ['roughing', 'contour'], dev + ': the Roughing and the Contour');
  await shot(`live-${dev}-before.png`);

  // the Width's + pressed 10 times: pending, nothing sliced
  const plus = await spot(PLUS);
  for (let i = 0; i < 10; i++) await press(plus.x, plus.y);
  await waitFor(`document.querySelector(${JSON.stringify('#prepare-panel .stl-dim[data-axis="x"] .cut-num')}).value === '130'`, dev + ': 130 shown', 10000);
  const n1 = await now();
  console.log(`${dev} 10 steps: ${JSON.stringify(n1)}`);
  assert.deepStrictEqual([n1.x, n1.pending, n1.actions, n1.slices, n1.hist, n1.width], ['130', true, true, 0, n0.hist, 120], dev + ': 10 steps: 130 pending, 0 slices, 0 undo steps, the part still 120');
  assert.ok(/^Not applied yet/.test(n1.line), dev + ': the line says it is not applied: ' + n1.line);
  await spot('#prepare-panel .stl-card .stl-pending'); // on screen, not covered (kept in view with Cancel / OK)
  assert.ok(n1.paths > 3 && Math.abs(n1.preview.w - n0.part.w * 130 / 120) < 1e-6 && Math.abs(n1.preview.h - n0.part.h * 130 / 120) < 1e-6, dev + ': the canvas preview: the outline 130 / 120 as large: ' + JSON.stringify(n1.preview));
  if (touch) {
    const h = await evalJs(`[...document.querySelectorAll('#prepare-panel .stl-actions button')].map((b) => Math.round(b.getBoundingClientRect().height))`);
    assert.ok(h.length === 2 && h.every((v) => v >= 44), dev + ': Cancel / OK 44 px tall: ' + h);
  }
  await shot(`live-${dev}-preview.png`);

  // OK: ONE slice, ONE undo step
  await clickEl('#prepare-panel .stl-card .stl-ok');
  await waitFor(`window.__t1126Slices >= 1`, dev + ': OK slices', 30000);
  await waitFor(`import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0)`, dev + ': the paths generated', 120000);
  await sleep(500);
  const n2 = await now();
  console.log(`${dev} OK: ${JSON.stringify(n2)}`);
  assert.deepStrictEqual([n2.x, n2.pending, n2.actions, n2.paths, n2.slices, n2.hist, r3(n2.width)], ['130', false, false, 0, 1, n0.hist + 1, 130], dev + ': OK: EXACTLY 1 slice, 1 undo step, the part 130 wide, the preview gone');
  assert.ok(Math.abs(n2.part.w - n1.preview.w) < 0.11, dev + ': the part on the canvas: as the preview said');
  assert.deepStrictEqual(n2.ops, n0.ops, dev + ': the operations kept');
  await shot(`live-${dev}-after.png`);
  // TASK 1153 PART 6 (owner: "Ok should close the card"): the Mesh card's OK folds it; its title unfolds it again, as the user does for the next change
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`, 'the OK folded the Mesh card');
  await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'the Mesh card unfolded');

  // + 3 times, Cancel: nothing sliced
  for (let i = 0; i < 3; i++) await press(plus.x, plus.y);
  await waitFor(`document.querySelector(${JSON.stringify('#prepare-panel .stl-dim[data-axis="x"] .cut-num')}).value === '133'`, dev + ': 133 shown', 10000);
  await clickEl('#prepare-panel .stl-card .stl-cancel');
  const n3 = await now();
  assert.deepStrictEqual([n3.x, n3.pending, n3.paths, n3.slices, n3.hist], ['130', false, 0, 1, n2.hist], dev + ': Cancel: 0 slices, 130 shown again, the preview gone');

  if (touch) { // a 1 s finger hold on the Width +: the preview grows WHILE held, nothing sliced
    const p = await spot(PLUS);
    const held = await touchGestures(send, { id: 0 }).longPress({ x: p.x, y: p.y }, { holdMs: 1000,
      whileHeld: () => evalJs(`({ x: document.querySelector('#prepare-panel .stl-dim[data-axis="x"] .cut-num').value, slices: window.__t1126Slices, paths: document.querySelectorAll('#prepare-mesh-preview-group path').length })`) });
    console.log(`${dev} while held: ${JSON.stringify(held)}`);
    assert.ok(Number(held.x) > 131 && held.paths > 3 && held.slices === 1, dev + ': held 1 s: the steps shown and previewed, nothing sliced: ' + JSON.stringify(held));
    await sleep(300);
    const n4 = await now();
    assert.deepStrictEqual([n4.slices, n4.pending], [1, true], dev + ': the lift: still nothing sliced, pending');
    await clickEl('#prepare-panel .stl-card .stl-cancel');
  }
}

try {
  // ── DESKTOP 1280 x 800, mouse ──
  await resetBufferLive(cdp);
  await phase('desktop');
  // ── PHONE 390 x 844, touch ──
  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await phase('phone');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`stl-pending-1126-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
