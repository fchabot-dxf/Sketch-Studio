// tests/undo-fix-1058-live.test.js — TASK 1058 (live headless, REAL mouse / keys / touch): the undo fixes of the undo / redo audit (task 1057) in the
// real page. The node cases are tests/undo-fix-1058-node.test.js; here the browser's own focus and event order:
//   F-1 SketchStudio desktop: a line END dragged, Ctrl+Z with the button held, more moves, release: the line is where it was, the next Ctrl+Z
//       removes the line (the previous step), Ctrl+Y brings it back where it was (audit row L-03-desktop)
//   F-6 SketchStudio desktop + Pen Plotter phone (the shared Design tab): the Dimension tool's value box open (a placement pending): a real Ctrl+Z (desktop) and a real click / tap
//       on the footer Undo cancel the placement: no label, nothing to redo
//   F-3 Pen Plotter desktop, Design (the shared key handler): a click on the Fill: None checkbox, a real Ctrl+Z undoes the line
//   F-3 Pen Plotter desktop, Toolpath stage: the "Draw outline" checkbox clicked (the focus stays on it), a real Ctrl+Z undoes it (audit row L-09)
//   F-4 Pen Plotter desktop: + Outline, then a page RELOAD: the toolpaths are back, the footer Undo is disabled, Ctrl+Z does nothing (audit row L-08)
// Screenshots in .evidence/1058 (local only).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';

const EVID = path.resolve('.evidence/1058'); fs.mkdirSync(EVID, { recursive: true });
const cdp = await launchBrowser({ tag: '1058-undo', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, navigate, waitForApp, flushAutosave } = cdp;
const HOSTS = {
  sketchstudio: { url: '/apps/sketchstudio/index.html', canvas: '#svgCanvas', canvasId: 'svgCanvas', show: null },
  penplotter: { url: '/apps/penplotter/index.html', canvas: '#design-canvas', canvasId: 'design-canvas', show: `document.querySelector('.sk-header-tab[data-tab="design"]').click()` },
};
let H = HOSTS.sketchstudio, phone = false;
const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const T = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: i + 1, radiusX: 1, radiusY: 1, force: 1 })) });
const tap = async (p) => { await T('touchStart', [p]); await sleep(70); await T('touchEnd', []); await sleep(450); };
const click = async (p) => { await mouse('mouseMoved', p.x, p.y, 0); await sleep(40); await mouse('mousePressed', p.x, p.y, 1); await sleep(40); await mouse('mouseReleased', p.x, p.y, 0); await sleep(300); };
const press = (p) => (phone ? tap(p) : click(p));
const key = (k, code, vk, mods = 0) => sendRealKey(send, k, code, vk, mods).then(() => sleep(350));
const K = { undo: () => key('z', 'KeyZ', 90, 2), redoY: () => key('y', 'KeyY', 89, 2), esc: () => key('Escape', 'Escape', 27) };
const centre = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: !!e.disabled, shown: r.width > 0 && getComputedStyle(e).display !== 'none' }; })()`);
const footerBtn = async (which) => { const b = await centre('#btn-' + which); assert(b && b.shown, 'the footer ' + which + ' shows'); assert(!b.disabled, 'the footer ' + which + ' is enabled'); await press(b); };
const disabled = async (which) => (await centre('#btn-' + which)).disabled;
const ribbon = (id) => pressRibbonTool(evalJs, press, id);
/** the drawing on the canvas: every [data-shape-id] element with its geometry, and the dimension labels' text */
const sig = () => evalJs(`(() => {
  const svg = document.querySelector('${H.canvas}');
  const shapes = [...svg.querySelectorAll('[data-shape-id]')].map((e) => e.dataset.shapeId + ':' + e.tagName + ':' + ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'd', 'points'].map((a) => e.getAttribute(a)).filter((v) => v != null).map((v) => v.replace(/-?\\d+\\.\\d+/g, (m) => (+m).toFixed(3))).join(',')).sort();
  const labels = [...svg.querySelectorAll('.dim-label')].map((e) => e.textContent.trim()).sort();
  return JSON.stringify({ shapes, labels });
})()`);
const labels = async () => JSON.parse(await sig()).labels.length;
const boxOpen = () => evalJs(`(() => { const d = document.getElementById('dimInput'); return !!d && d.getBoundingClientRect().width > 0 && getComputedStyle(d).display !== 'none' && !d.classList.contains('hidden'); })()`);
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(EVID, name), Buffer.from(r.data, 'base64')); };
async function openPage(hostName, isPhone, { reset = true } = {}) {
  H = HOSTS[hostName]; phone = isPhone;
  await installFakeDriveSession(cdp);
  if (phone) { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  else { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); }
  if (reset) await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}${H.url}`, 15000);
  if (H.show) { await sleep(500); await evalJs(H.show); }
  await waitForApp(H.canvasId); await sleep(600);
}
/** a line drawn with the Line tool, 160 px long, 60 px above the canvas centre: its ends A, B (screen px) */
async function drawLine() {
  const r = await centre(H.canvas);
  const A = { x: r.x - 80, y: r.y - 60 }, B = { x: r.x + 80, y: r.y - 40 };
  await ribbon('tool-line'); await press(A); await press(B);
  if (!phone) { await K.esc(); await K.esc(); }
  await ribbon('tool-select'); await sleep(250);
  return { A, B };
}

try {
  // ---- F-1: SketchStudio desktop, Ctrl+Z with the mouse button held on a dragged line end
  await openPage('sketchstudio', false);
  {
    const empty = await sig();
    const { B } = await drawLine();
    const before = await sig();
    assert.notStrictEqual(before, empty, 'F-1: the line is drawn');
    await mouse('mouseMoved', B.x, B.y, 0); await sleep(60); await mouse('mousePressed', B.x, B.y, 1); await sleep(60);
    for (let i = 1; i <= 5; i++) { await mouse('mouseMoved', B.x + i * 8, B.y + i * 6, 1); await sleep(40); }
    assert.notStrictEqual(await sig(), before, 'F-1: the drag moves the line end');
    await K.undo();
    assert.strictEqual(await sig(), before, 'F-1: Ctrl+Z mid-drag puts the line back where it was');
    for (let i = 6; i <= 10; i++) { await mouse('mouseMoved', B.x + i * 8, B.y + i * 6, 1); await sleep(40); }
    await mouse('mouseReleased', B.x + 80, B.y + 60, 0); await sleep(300);
    assert.strictEqual(await sig(), before, 'F-1: moving on and releasing moves nothing');
    await shot('F-1-desktop-after-release.png');
    assert.strictEqual(await disabled('redo'), true, 'F-1: no stale Redo entry');
    await K.undo();
    assert.strictEqual(await sig(), empty, 'F-1: the next Ctrl+Z undoes the previous step (the line goes)');
    await K.redoY();
    assert.strictEqual(await sig(), before, 'F-1: Ctrl+Y brings the line back where it was before the drag');
    console.log('  ok: F-1 desktop: Ctrl+Z mid-drag cancels the drag');
  }

  // ---- F-6: the Dimension tool's value box, desktop (Ctrl+Z, the footer Undo) and phone (the footer Undo)
  // (the phone case in Pen Plotter's Design tab, the same shared Dimension tool: in SketchStudio on a phone the tap-placed dimension of this line is
  // born a reference, so no box opens, on origin/main too; reported in TASK 1058, not this test's subject)
  for (const [host, isPhone, way] of [['sketchstudio', false, 'Ctrl+Z'], ['sketchstudio', false, 'footer Undo'], ['penplotter', true, 'footer Undo']]) {
    const P = (isPhone ? 'phone' : 'desktop') + ' ' + host;
    await openPage(host, isPhone);
    const { A, B } = await drawLine();
    const before = await sig();
    const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    await ribbon('tool-dim'); await press(M); await sleep(150); await press({ x: M.x, y: M.y + 50 }); await sleep(400);
    assert.strictEqual(await boxOpen(), true, `F-6 ${P}: the value box opens on the placed dimension`);
    if (way === 'Ctrl+Z') await K.undo(); else await footerBtn('undo');
    await sleep(300);
    await shot(`F-6-${P.replace(' ', '-')}-${way === 'Ctrl+Z' ? 'ctrlz' : 'footer'}-after-undo.png`);
    assert.strictEqual(await boxOpen(), false, `F-6 ${P} ${way}: the box is closed`);
    assert.strictEqual(await labels(), 0, `F-6 ${P} ${way}: the dimension is gone`);
    assert.strictEqual(await sig(), before, `F-6 ${P} ${way}: the drawing is as before the placement`);
    assert.strictEqual(await disabled('redo'), true, `F-6 ${P} ${way}: nothing to redo (no dimension comes back)`);
    assert.strictEqual(await disabled('undo'), false, `F-6 ${P} ${way}: the line's step is still there to undo`);
    console.log(`  ok: F-6 ${P}: ${way} with the value box open cancels the placement`);
  }

  // ---- F-3 / F-4: Pen Plotter desktop, the Toolpath stage
  await openPage('penplotter', false);
  {
    const empty = await sig();
    const { A, B } = await drawLine();
    const drawn = await sig();
    // ---- F-3 (owner ruling "keep it consistent"): the shared Design tab's key handler (input-manager): the line selected, a click on the Style
    // panel's "Fill: None" CHECKBOX (a style edit: no undo step), the focus stays on it, a real Ctrl+Z undoes the line, Ctrl+Y brings it back.
    // (SketchStudio's Design tab has no field outside an overlay: its Settings panel is one, where Ctrl+Z belongs to the panel, TASK 783.)
    await click({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }); await sleep(300);
    const fill = await centre('#fillNone');
    assert(fill && fill.shown && !fill.disabled, 'F-3: the Fill: None checkbox is enabled for the selected line');
    await click(fill);
    assert.strictEqual(await evalJs(`document.activeElement && document.activeElement.id`), 'fillNone', 'F-3: the checkbox keeps the focus after the click');
    await K.undo();
    assert.strictEqual(await sig(), empty, 'F-3: Ctrl+Z with the checkbox focused undoes the line');
    await shot('F-3-penplotter-design-checkbox-ctrlz.png');
    await K.redoY();
    assert.strictEqual(await sig(), drawn, 'F-3: Ctrl+Y with the checkbox focused brings it back');
    console.log('  ok: F-3 Pen Plotter Design (input-manager): Ctrl+Z after a checkbox click is the sketch Undo');
    const tps = () => evalJs(`(async () => { const m = await import('/apps/penplotter/src/state.js'); return JSON.stringify(m.state.toolpaths.map((t) => ({ id: t.id, outline: t.drawOutline !== false }))); })()`);
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`); await sleep(500);
    const t0 = await tps();
    await click(await centre('#addOutlineTp')); await sleep(300);
    const t1 = await tps();
    assert.notStrictEqual(t1, t0, 'F-3: + Outline adds a toolpath');
    const boxAt = await evalJs(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Draw outline'); const b = l && l.parentElement.querySelector('input[type="checkbox"]'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    assert(boxAt, 'F-3: the Draw outline checkbox');
    await click(boxAt);
    const t2 = await tps();
    assert.notStrictEqual(t2, t1, 'F-3: the tick changes the toolpath');
    assert.strictEqual(await evalJs(`document.activeElement && document.activeElement.type`), 'checkbox', 'F-3: the focus stays on the checkbox');
    await K.undo();
    assert.strictEqual(await tps(), t1, 'F-3: Ctrl+Z with the checkbox focused undoes the tick');
    console.log('  ok: F-3 desktop: Ctrl+Z after a checkbox click is the Toolpath Undo');

    await K.redoY(); // the tick back: the toolpaths as the user left them
    const kept = await tps();
    assert.strictEqual(await disabled('undo'), false, 'F-4: before the reload the Toolpath history holds steps');
    await flushAutosave();
    await openPage('penplotter', false, { reset: false });
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`); await sleep(500);
    assert.strictEqual(await tps(), kept, 'F-4: after the reload the toolpaths are back exactly');
    assert.strictEqual(await disabled('undo'), true, 'F-4: after the reload the footer Undo is disabled');
    assert.strictEqual(await disabled('redo'), true, 'F-4: and the footer Redo');
    await shot('F-4-penplotter-after-reload.png');
    await K.undo();
    assert.strictEqual(await tps(), kept, 'F-4: Ctrl+Z after the reload changes nothing');
    console.log('  ok: F-4 desktop: a reload keeps the toolpaths and starts an empty Toolpath history');
  }
  console.log('undo-fix-1058-live: ok');
} finally {
  await cdp.close();
}
