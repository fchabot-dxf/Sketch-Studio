// tests/stl-scale-1108-live.test.js — TASK 1108 (owner 2026-12-03: "Can we scale stl in shaper?" ... "Exactly yes"): the Mesh card's SIZE is editable, in the
// real page. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: the 120 x 80 x 19 block with a pocket and a through hole), written to a temp file and
// opened through the drawer's Open 3D mesh (never the owner's files).
//  DESKTOP 1280 x 800 (mouse): a Roughing on the relief (as the user adds it); a typed Width 60 with the link on -> 60 x 40 x 9.5: the part on the canvas (its
//    outline's box) and the relief's levels follow (9.5 deep), the Roughing is kept (the same operation); Undo (the footer's button) -> 120 x 80 x 19 in one
//    step; the link off, Height 38 -> 120 x 80 x 38 (only the height; the levels 38 deep); save (a named design: autosaved) + reopen -> 120 x 80 x 38.
//  PHONE 390 x 844 (touch: tests/helpers/touch-gestures.js; resetBufferLive first): the card opened by a tap, a Roughing added, Width 60 typed (link on) ->
//    60 x 40 x 9.5, the Roughing kept; the link tapped off, the Height's + tapped -> 60 x 40 x 10 (only the height); a 1 s finger hold on the Height's +, then the
//    lift: while held each step is shown and nothing is re-sliced, nor at the lift; the card's OK re-slices EXACTLY ONCE (the source's change count, one undo step)
//    at the shown value (TASK 1126: every change of the Mesh card is pending until its OK); a screenshot of the card.
// TASK 1126: every typed size / stepper press is followed by the card's OK (a change of the card is applied by it).
// Evidence: .evidence/1108/live-desktop-card.png, live-desktop-prepare.png, live-phone-card.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { CREATE_NAMED_DESIGN } from './helpers/named-design.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js'; // a named design lives in the (fake, in-memory) Drive, as for a signed-in user
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js'; // TASK 1078: a relief part's Roughing added as the user does

const EVIDENCE_DIR = path.resolve('.evidence/1108');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1108-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1108-stl-scale', width: 1280, height: 800 });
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
// a real press (mouse or finger) on the element's centre, scrolled into its box first, after checking nothing covers it there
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
const DIM = (axis) => `#prepare-panel .stl-dim[data-axis="${axis}"]`;
// the card's three size fields and the link toggle
const card = () => evalJs(`(() => { const c = document.querySelector('#prepare-panel .stl-card'); if (!c || c.hidden || c.querySelector('.stl-body').hidden) return null;
  const v = (a) => c.querySelector('.stl-dim[data-axis="' + a + '"] .cut-num').value;
  return { x: v('x'), y: v('y'), z: v('z'), unit: c.querySelector('.stl-size-unit').textContent, linked: c.querySelector('.stl-link').getAttribute('aria-pressed') }; })()`);
const cardIs = (want, what) => waitFor(`(() => { const c = document.querySelector('#prepare-panel .stl-card'); if (!c || c.hidden) return false; const v = (a) => c.querySelector('.stl-dim[data-axis="' + a + '"] .cut-num').value;
  return v('x') === ${JSON.stringify(want.x)} && v('y') === ${JSON.stringify(want.y)} && v('z') === ${JSON.stringify(want.z)}; })()`, what, 30000);
// the relief part now: its levels' deepest depth, the box of its outline on the Design canvas (the sketch shapes of its selection), the operations (id, type)
const part = () => evalJs(`Promise.all([import('/apps/shaper/src/operations-store.js'), import('/apps/shaper/src/selection-list.js'), import('/packages/core/geometry-bounds.js')]).then(([o, sl, gb]) => {
  const k = o.regionKeys().filter((x) => Array.isArray((o.regionOf(x) || {}).levels)).pop();
  const st = window.__designController.state, e = sl.getSelections().filter((x) => x.kind === 'stl').pop(), ids = new Set(e.shapeIds);
  const b = gb.computeGeometryBounds(Object.create(st, { shapes: { value: st.shapes.filter((s) => ids.has(s.id)) } }), { construction: false });
  return { deepest: Math.max(...o.regionOf(k).levels.map((l) => l.z)), w: Math.round((b.maxX - b.minX) * 1000) / 1000, h: Math.round((b.maxY - b.minY) * 1000) / 1000,
    ops: o.storeOps().map((op) => op.id + ':' + op.type) }; })`);
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`);
// a size typed in a field: a press on it, its text selected, the digits, Enter (the field's change)
const typeSize = async (axis, text) => {
  await clickEl(`${DIM(axis)} .cut-num`);
  await waitFor(`document.activeElement === document.querySelector(${JSON.stringify(DIM(axis) + ' .cut-num')})`, `the ${axis} field focused`);
  await evalJs(`document.activeElement.select()`);
  await send('Input.insertText', { text });
  await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
  await sleep(300);
  await clickEl('#prepare-panel .stl-card .stl-ok'); // TASK 1126: a change of the Mesh card is applied by its OK
  await sleep(300);
  // TASK 1153 PART 6 (owner: "Ok should close the card"): the Mesh card's OK folds it; its title unfolds it again, as the user does for the next change
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`, 'the OK folded the Mesh card');
  await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'the Mesh card unfolded');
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
  await send('DOM.setFileInputFiles', { files: [BLOCK], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /block\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};
const openCard = async () => {
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`)) await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'the Mesh card open');
  await sleep(300);
};

try {
  await installFakeDriveSession(cdp);
  // ── DESKTOP 1280 x 800, mouse ──
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await evalJs(CREATE_NAMED_DESIGN('shaper', 'STL 1108')); // save + reopen: a named design autosaves
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(600);
  await openStl('desktop');
  await addOnReliefLive(t); // the user's Roughing on the relief
  await openCard();
  assert.deepStrictEqual(await card(), { x: '120', y: '80', z: '19', unit: 'mm', linked: 'true' }, 'desktop: the card: 120 x 80 x 19 mm, linked');
  const p0 = await part();
  console.log('desktop as opened: ' + JSON.stringify(p0));
  assert.strictEqual(p0.deepest, 19, 'desktop: the relief 19 deep');
  near(p0.w, 120, 0.11, 'desktop: the part on the canvas 120 wide'); near(p0.h, 80, 0.11, '80 long');
  assert.deepStrictEqual(p0.ops.map((o) => o.split(':')[1]), ['roughing'], 'desktop: one Roughing');

  // Width 60, linked: all three in proportion
  await typeSize('x', '60');
  await cardIs({ x: '60', y: '40', z: '9.5' }, 'desktop: Width 60 linked -> 60 x 40 x 9.5');
  const p1 = await part();
  console.log('desktop Width 60: ' + JSON.stringify(p1));
  assert.strictEqual(p1.deepest, 9.5, 'desktop: the relief\'s levels follow: 9.5 deep');
  near(p1.w, 60, 0.11, 'desktop: the part on the canvas follows: 60 wide'); near(p1.h, 40, 0.11, '40 long');
  assert.deepStrictEqual(p1.ops, p0.ops, 'desktop: the Roughing is kept (the same operation)');
  await shot('live-desktop-card.png', '#prepare-panel .stl-card');
  await shot('live-desktop-prepare.png', '#view-prepare');

  // Undo: the footer's button, ONE step back to 120 x 80 x 19
  await clickEl('#btn-undo');
  await cardIs({ x: '120', y: '80', z: '19' }, 'desktop: Undo -> 120 x 80 x 19 in one step');
  const p2 = await part();
  assert.deepStrictEqual([p2.deepest, p2.ops], [19, p0.ops], 'desktop: Undo: 19 deep, the Roughing');

  // the link off, the Height alone
  await clickEl('#prepare-panel .stl-link');
  await waitFor(`document.querySelector('#prepare-panel .stl-link').getAttribute('aria-pressed') === 'false'`, 'desktop: the link off');
  await typeSize('z', '38');
  await cardIs({ x: '120', y: '80', z: '38' }, 'desktop: unlinked, Height 38 -> 120 x 80 x 38');
  const p3 = await part();
  console.log('desktop Height 38: ' + JSON.stringify(p3));
  assert.strictEqual(p3.deepest, 38, 'desktop: the levels follow: 38 deep');
  near(p3.w, 120, 0.11, 'desktop: the plan unchanged: 120 wide'); near(p3.h, 80, 0.11, '80 long');
  assert.deepStrictEqual(p3.ops, p0.ops, 'desktop: the Roughing still kept');

  // save + reopen
  await waitFor(`import('/packages/ui/project-store.js').then(async (m) => { const d = await m.getProjectStore().loadCurrent(); const h = d && d.document && d.document.hosts; const s = h && h.shaper && h.shaper.stl && h.shaper.stl[0];
    return !!s && JSON.stringify(s.scale) === '{"x":1,"y":1,"z":2}'; })`, 'desktop: autosaved with its scale', 20000);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  if (await evalJs(`document.getElementById('view-prepare').hidden`)) { await clickEl('.sk-header-tab[data-tab="prepare"]'); await waitFor(`!document.getElementById('view-prepare').hidden`, 'the prepare stage'); }
  await waitFor(`!document.querySelector('#prepare-panel .stl-card').hidden`, 'desktop: the card after the reload');
  await openCard();
  await cardIs({ x: '120', y: '80', z: '38' }, 'desktop: reopened: 120 x 80 x 38');
  assert.strictEqual((await part()).deepest, 38, 'desktop: reopened: 38 deep');

  // ── PHONE 390 x 844, touch ──
  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl('phone');
  await addOnReliefLive(t);
  await openCard();
  assert.deepStrictEqual(await card(), { x: '120', y: '80', z: '19', unit: 'mm', linked: 'true' }, 'phone: the card: 120 x 80 x 19 mm, linked');
  const h = await evalJs(`(() => [...document.querySelectorAll('#prepare-panel .stl-dim, #prepare-panel .stl-dim .cut-step, #prepare-panel .stl-link')].map((e) => Math.round(e.getBoundingClientRect().height)))()`);
  assert.ok(h.every((v) => v >= 44), 'phone: the size fields, their steppers and the link are 44 px tall: ' + h);
  const q0 = await part();
  await typeSize('x', '60');
  await cardIs({ x: '60', y: '40', z: '9.5' }, 'phone: Width 60 linked -> 60 x 40 x 9.5');
  const q1 = await part();
  assert.deepStrictEqual([q1.deepest, q1.ops], [9.5, q0.ops], 'phone: 9.5 deep, the Roughing kept');
  near(q1.w, 60, 0.11, 'phone: the part 60 wide');
  await clickEl('#prepare-panel .stl-link');
  await waitFor(`document.querySelector('#prepare-panel .stl-link').getAttribute('aria-pressed') === 'false'`, 'phone: the link off');
  await clickEl(`${DIM('z')} .cut-step[data-d="1"]`);
  await clickEl('#prepare-panel .stl-card .stl-ok'); // TASK 1126: a change of the Mesh card is applied by its OK
  // TASK 1153 PART 6: the OK folds the Mesh card; its title unfolds it again for the next change
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`, 'phone: the OK folded the Mesh card');
  await clickEl('#prepare-panel .stl-head');
  await waitFor(`document.querySelector('#prepare-panel .stl-card').dataset.open !== 'false'`, 'phone: the Mesh card unfolded');
  await cardIs({ x: '60', y: '40', z: '10' }, 'phone: unlinked, Height + -> 60 x 40 x 10');
  const q2 = await part();
  assert.deepStrictEqual([q2.deepest, q2.ops], [10, q0.ops], 'phone: 10 deep, the Roughing kept');
  near(q2.w, 60, 0.11, 'phone: the plan unchanged');
  // a 1 s hold on Height +, then the lift: nothing re-sliced (TASK 1126: each step is a pending change of the card); OK: ONE re-slice (the test counts the source's
  // changes: stl-source.js onStlSourceChange, one per re-slice)
  await evalJs(`import('/apps/shaper/src/stl-source.js').then((m) => { window.__t1108Reslices = 0; m.onStlSourceChange(() => { window.__t1108Reslices++; }); })`);
  const hist = () => evalJs(`window.__designController.state.history.length`);
  const h0 = await hist();
  const zPlus = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(DIM('z') + ' .cut-step[data-d="1"]')}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2), hit = document.elementFromPoint(x, y); return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(zPlus.onTop, 'phone: the Height + is on screen: ' + JSON.stringify(zPlus));
  const whileHeld = await touchGestures(send, { id: 0 }).longPress({ x: zPlus.x, y: zPlus.y }, { holdMs: 1000,
    whileHeld: () => evalJs(`({ shown: document.querySelector(${JSON.stringify(DIM('z') + ' .cut-num')}).value, reslices: window.__t1108Reslices, hist: window.__designController.state.history.length })`) });
  console.log('phone: while held ' + JSON.stringify(whileHeld));
  assert.ok(Number(whileHeld.shown) > 11, `phone: held 1 s, the field shows the steps (${whileHeld.shown}, from 10)`);
  assert.deepStrictEqual([whileHeld.reslices, whileHeld.hist], [0, h0], 'phone: while held, nothing re-sliced, no undo step');
  await sleep(800);
  assert.deepStrictEqual(await evalJs(`[window.__t1108Reslices, window.__designController.state.history.length]`), [0, h0], 'phone: the lift: still nothing re-sliced (pending)');
  await clickEl('#prepare-panel .stl-card .stl-ok'); // TASK 1126: a change of the Mesh card is applied by its OK
  await waitFor(`window.__t1108Reslices >= 1`, 'phone: OK re-slices', 30000); await sleep(1500);
  const after = await evalJs(`import('/apps/shaper/src/stl-source.js').then((m) => ({ reslices: window.__t1108Reslices, hist: window.__designController.state.history.length, z: m.getStlSource().sizeMm.z,
    shown: document.querySelector(${JSON.stringify(DIM('z') + ' .cut-num')}).value }))`);
  console.log('phone: after the lift ' + JSON.stringify(after));
  assert.deepStrictEqual([after.reslices, after.hist], [1, h0 + 1], 'phone: OK: EXACTLY ONE re-slice, one undo step');
  assert.deepStrictEqual([after.z, after.shown], [Number(whileHeld.shown), whileHeld.shown], 'phone: re-sliced at the value shown, the field shows it');
  assert.deepStrictEqual((await part()).ops, q0.ops, 'phone: the Roughing kept');
  await clickEl('#btn-undo');
  await cardIs({ x: '60', y: '40', z: '10' }, 'phone: Undo -> 60 x 40 x 10 (the hold was one step)');
  if (await evalJs(`document.querySelector('#prepare-panel .stl-card').dataset.open === 'false'`)) await clickEl('#prepare-panel .stl-head'); // TASK 1153 PART 6: the OK folded it
  await evalJs(`document.querySelector('#prepare-panel .stl-body').scrollTop = 0`);
  await shot('live-phone-card.png', '#prepare-panel .stl-card');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`stl-scale-1108-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
