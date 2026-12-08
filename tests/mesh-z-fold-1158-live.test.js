// tests/mesh-z-fold-1158-live.test.js — TASK 1158 (owner, phone: "If I change the Z offset in the Mesh card it won't let me change something else: it will 'press OK' after one press of Z"):
// a change of any field of the Mesh card never folds it; ONLY its OK does (TASK 1153). In the real page, desktop 1280 x 800 (mouse) then phone 390 x 844 (touch), on a dome
// mesh BUILT IN THE TEST (tests/helpers/stl-mesh.js, written to a temp file and opened through the drawer's Open 3D mesh; never the owner's files):
//   the Z position's + pressed TWICE: the card stays open, Z 2 pending (the source still at 0: nothing sliced); then the Width's + pressed: still open, both pending;
//   OK: ONE slice (Z 2 and the new Width land together), the card folds; ONE Undo step takes both back;
//   Z + pressed then Cancel (the card unfolded again): Z back to 0, nothing sliced; a refused OK (Z typed 100, clear of the board) keeps the card open, its change pending.
// No console error / page exception. Evidence: .evidence/1158/live-<device>-*.png.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';

const EVIDENCE_DIR = path.resolve('.evidence/1158');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1158-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: '1158-mesh-z', width: 1280, height: 800 });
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
const shot = async (name, sel) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16, scale: 1 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const CARD = '#prepare-panel .stl-card';
const Z = `${CARD} [data-row="stlZ"]`;
const W = `${CARD} .stl-dim[data-axis="x"]`;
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
const openCard = async () => {
  if (await evalJs(`document.querySelector('${CARD}').dataset.open === 'false'`)) await clickEl(`${CARD} .stl-head`);
  await waitFor(`document.querySelector('${CARD}').dataset.open !== 'false'`, 'the Mesh card open');
  await sleep(300);
};
// the card now: open?, the Z / Width fields, the source's Z and scale (what is SLICED), what is pending
const state = () => evalJs(`import('/apps/shaper/src/stl-source.js').then((s) => ({ open: document.querySelector('${CARD}').dataset.open, z: document.querySelector('${Z} .cut-num').value,
  w: document.querySelector('${W} .cut-num').value, srcZ: s.getStlSource().zMm, scale: JSON.stringify(s.getStlSource().scale), pending: document.querySelector('${CARD} .stl-apply').dataset.pending === 'true' }))`);
const settled = () => waitFor(`import('/apps/shaper/src/op-paths.js').then((m) => m.generatingCount() === 0)`, 'the paths made', 60000);

async function phase(dev) {
  await openStl(dev);
  await openCard();
  const s0 = await state();
  assert.deepStrictEqual([s0.open, s0.z, s0.srcZ, s0.pending], ['true', '0', 0, false], dev + ': the card open, Z 0, nothing pending: ' + JSON.stringify(s0));
  // the Z + pressed TWICE, then the Width +: no press of them folds the card
  await clickEl(`${Z} .cut-step[data-d="1"]`);
  const s1 = await state();
  assert.deepStrictEqual([s1.open, s1.z, s1.srcZ, s1.pending], ['true', '1', 0, true], dev + ': Z + once: the card stays OPEN, 1 pending, nothing sliced: ' + JSON.stringify(s1));
  await clickEl(`${Z} .cut-step[data-d="1"]`);
  const s2 = await state();
  assert.deepStrictEqual([s2.open, s2.z, s2.srcZ, s2.pending], ['true', '2', 0, true], dev + ': Z + twice: still open, 2 pending: ' + JSON.stringify(s2));
  await clickEl(`${W} .cut-step[data-d="1"]`);
  const s3 = await state();
  assert.strictEqual(s3.open, 'true', dev + ': the Width + after the Z: still open: ' + JSON.stringify(s3));
  assert.ok(s3.z === '2' && s3.w !== s2.w && s3.srcZ === 0 && s3.scale === s0.scale, dev + ': Z 2 and the new Width both pending, nothing sliced: ' + JSON.stringify(s3));
  await evalJs(`document.querySelector('${CARD} .stl-apply').scrollIntoView({ block: 'nearest' })`);
  await shot(`live-${dev}-pending.png`, CARD);
  // OK: ONE slice, both land, the card folds
  await clickEl(`${CARD} .stl-ok`);
  await waitFor(`document.querySelector('${CARD}').dataset.open === 'false'`, dev + ': OK folded the card');
  await settled();
  const s4 = await state();
  assert.deepStrictEqual([s4.srcZ, s4.scale === s0.scale], [2, false], dev + ': OK: Z 2 and the new size sliced together: ' + JSON.stringify(s4));
  // ONE undo step takes both back
  await clickEl('#btn-undo');
  await waitFor(`import('/apps/shaper/src/stl-source.js').then((s) => s.getStlSource().zMm === 0)`, dev + ': Undo: Z 0 again', 60000);
  await settled();
  const s5 = await state();
  assert.deepStrictEqual([s5.srcZ, s5.scale], [0, s0.scale], dev + ': ONE Undo took the Z and the size back: ' + JSON.stringify(s5));
  // Cancel after a Z change restores Z
  await openCard();
  await clickEl(`${Z} .cut-step[data-d="1"]`);
  assert.strictEqual((await state()).z, '1', dev + ': Z 1 pending');
  await clickEl(`${CARD} .stl-cancel`);
  const s6 = await state();
  assert.deepStrictEqual([s6.open, s6.z, s6.srcZ, s6.pending], ['true', '0', 0, false], dev + ': Cancel: Z back to 0, nothing pending: ' + JSON.stringify(s6));
  // a refused OK keeps the card open with its change pending (Z typed 100: raised clear of the board)
  await clickEl(`${Z} .cut-num`);
  await evalJs(`document.activeElement.select()`);
  await send('Input.insertText', { text: '100' });
  await sendRealKey(send, 'Enter', 'Enter', 13, 0, '\r');
  await sleep(300);
  await clickEl(`${CARD} .stl-ok`);
  await sleep(500);
  const s7 = await state();
  assert.deepStrictEqual([s7.open, s7.z, s7.srcZ, s7.pending], ['true', '100', 0, true], dev + ': a refused OK: the card open, Z 100 still pending: ' + JSON.stringify(s7));
  await clickEl(`${CARD} .stl-cancel`);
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
  console.log(`mesh-z-fold-1158-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
