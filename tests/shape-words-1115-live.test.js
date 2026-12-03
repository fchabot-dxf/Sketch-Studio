// tests/shape-words-1115-live.test.js — TASK 1115 in the real Shaper page, desktop 1280 x 800 (mouse) and phone 390 x 844 (touch), each phase from an empty design (resetBufferLive):
// a rectangle and a circle drawn (tool-ops), a mesh (tests/fixtures/mesh-897/cube.stl, inserted through the drawer / toolbar and the real file chooser); a Pocket on the
// rectangle + circle and the part's Roughing: the operation card's shapes list says WHAT each shape is, then its size ("Rectangle 100 × 60 mm", "Circle Ø 20 mm",
// "3D model 10 × 10 mm · cube.stl"); the same words are in the X's aria-label and the row's title; a row fits the phone's 390 px (no horizontal overflow).
// Screenshots (EVIDENCE_DIR, default .evidence/1115/): <phase>-shapes-pocket.png, <phase>-shapes-roughing.png.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { okLive, openOpLive, typeLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1115');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const CUBE = path.resolve('tests/fixtures/mesh-897/cube.stl');
const cdp = await launchBrowser({ tag: '1115-words', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
let touch = false;
const shot = async (name, sel) => {
  const clip = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); const x = Math.max(0, r.left - 4), y = Math.max(0, r.top - 4);
    return { x, y, width: Math.min(innerWidth, r.right + 4) - x, height: Math.min(innerHeight, r.bottom + 4) - y, scale: 2 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(350); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(150);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};
const t = { get phone() { return touch; }, evalJs, send, waitFor, clickEl };
const openDrawer = async (what) => {
  await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, what + ': the drawer opens'); await sleep(300);
};
const openStage = async (id) => {
  if (touch) { await openDrawer('stage ' + id); await clickEl(`.sk-sidebar-stage[data-tab="${id}"]`); } else await clickEl(`.sk-header-tab[data-tab="${id}"]`);
  await waitFor(`!document.getElementById(${JSON.stringify(id === 'design' ? 'design-view' : `view-${id}`)}).hidden`, `the ${id} stage`);
  await sleep(300);
};
const pressToolbar = async (id, section) => {
  if (await evalJs(`!document.getElementById(${JSON.stringify(id)}).hidden`)) { await clickEl('#' + id); return; }
  await clickEl(`#prepare-ribbon .sk-ribbon-group[data-section="${section}"] button.sk-ribbon-group-label`);
  await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="${id}"]`);
};
const rowsOf = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-geo-shape')].map((r) => ({ text: r.querySelector('.cut-geo-name').textContent, title: r.querySelector('.cut-geo-name').title,
  aria: r.querySelector('.cut-geo-x').getAttribute('aria-label'), fits: r.scrollWidth <= r.clientWidth + 1 }))`);
const keyOfShape = (id) => evalJs(`(() => { const l = window.__prepareView.loops.find((x) => x.edges.includes(${JSON.stringify(id)})); return l ? 'loop:' + l.id : null; })()`);

async function phase(name) {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStage('design');
  await waitFor('!!(window.__designController && window.__designController.state)', name + ': design controller ready');
  const ids = await evalJs(`import('/packages/core/tool-ops.js').then((m) => { const st = window.__designController.state; st.saveState('draw');
    const before = new Set(st.shapes.map((s) => s.id)); m.rect(st, 0, -60, 100, 0); const rectIds = st.shapes.filter((s) => !before.has(s.id)).map((s) => s.id);
    m.circle(st, 150, -30, 10); const circ = st.shapes.find((s) => s.type === 'circle').id; window.__designController.engine.solve(500); return { rect: rectIds[0], circ }; })`);
  await openStage('prepare');
  await waitFor(`!!window.__prepareView && window.__prepareView.loops.length >= 2`, name + ': Prepare reads both loops (shapes ' + await evalJs('window.__designController.state.shapes.length') + ')'); await sleep(300);
  const keys = [await keyOfShape(ids.rect), await keyOfShape(ids.circ)];
  assert.ok(keys.every(Boolean), name + ': both drawn shapes are loops in Prepare: ' + JSON.stringify(keys));
  await evalJs(`window.__prepareView.setSelection(${JSON.stringify(keys)}.map((k) => ({ kind: k.slice(0, k.indexOf(':')), id: k.slice(k.indexOf(':') + 1) })))`);
  await typeLive(t, 'pocket');
  await waitFor(`!document.querySelector('#prepare-panel .cut-card').hidden && !!document.querySelector('#prepare-panel .cut-ok')`, name + ': the Pocket, open');
  const pocketId = await evalJs(`window.__prepareView.activeOp().id`);
  const drawn = await rowsOf();
  await shot(`${name}-shapes-pocket.png`, '#prepare-panel .cut-geo');
  assert.deepStrictEqual(drawn.map((r) => r.text).sort(), ['Circle \u00d8 20 mm', 'Rectangle 100 \u00d7 60 mm'], name + ': drawn shapes say what they are, then their size');
  for (const r of drawn) assert.ok(r.title === r.text && r.aria === `Take ${r.text} out of this operation` && r.fits, `${name}: ${r.text}: the title, the X's aria-label and a row that fits: ${JSON.stringify(r)}`);
  await okLive(t);
  // the mesh, inserted through the real file chooser (Insert STL…)
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const chooser = once('Page.fileChooserOpened');
  if (touch) { await openDrawer(name); await clickEl('[data-action="insert-stl"]'); } else await pressToolbar('prepare-insert-stl', 'insert');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, name + ': the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [CUBE], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /^Inserted cube\\.stl/.test(document.getElementById('prepare-notice').textContent)`, name + ': the insert notice');
  await sleep(500);
  await addOnReliefLive(t, 'roughing');
  const roughId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'roughing').id)`);
  await openOpLive(t, roughId);
  const mesh = await rowsOf();
  await shot(`${name}-shapes-roughing.png`, '#prepare-panel .cut-geo');
  assert.strictEqual(mesh.length, 1, name + ': the part is one shape of the Roughing');
  assert.ok(/^3D model [\d.]+ \u00d7 [\d.]+ mm \u00b7 cube\.stl$/.test(mesh[0].text), name + ': the mesh part says "3D model", its size, its file name: ' + mesh[0].text);
  assert.ok(mesh[0].title === mesh[0].text && mesh[0].aria === `Take ${mesh[0].text} out of this operation` && mesh[0].fits, name + ': title, aria-label, fits: ' + JSON.stringify(mesh[0]));
  console.log(`${name}: ${JSON.stringify(drawn.map((r) => r.text))} ${JSON.stringify(mesh.map((r) => r.text))}`);
  await okLive(t);
}

try {
  await phase('desktop');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  touch = true;
  await phase('phone');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('shape-words-1115-live: ALL CHECKS PASSED');
} finally { await close(); }
