// tests/contour-offset-1075-live.test.js — TASK 1075 (owner ruling 2026-11-30) in the real Shaper page: desktop 1280 x 800 (a real mouse) and phone 390 x 844 (real
// touch, tests/helpers/touch-gestures.js):
//  * a drawn 40 x 40 mm square: its Contour (the operations toolbar's Contour = a NEW operation, open): the Geometry tab shows the OFFSET row (the field Roughing has)
//    beside Wall side, both live; Wall side offers Inside | On line | Outside;
//  * typing 0.5 in the Offset field + the card's Preview: the preview's band (the bit's sweep) moves 0.5 mm further in on every side (Inside: wood left on the wall);
//  * On line pressed + Preview: the band centred on the outline; OK: the operation stores wallSide 'online', and the file writes cutType online;
//  * an STL relief (tests/fixtures/mesh-897/cube.stl, the drawer's Open STL): its Contour's Wall side row is GREYED (the STL's levels say the side): no On line to press.
// No console error / page exception. Screenshots (.evidence/1075/).
// TASK 1153 (owner's settings audit, (h)): a Contour is REFUSED on a drawn shape (it finishes a 3D part; a drawn shape's cut is Inside, On line or Outside), and a
// saved one is read as that plain cut: the drawn square's Contour (its Offset, Wall side, On line band and file: the first three bullets above) is RETIRED; what is
// kept is the STL relief's Contour: its Wall side greyed (TASK 1154: its Offset row is gone: Stock to leave: sides, on the Tool tab).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { CARD_TYPE_JS } from './helpers/card-type.js'; // TASK 1105: the card's title names the type (no cut type row)
import { pickOpenLive } from './bits-1111.js'; // TASK 1111: a new operation picks a bit

const EVIDENCE_DIR = path.resolve('.evidence/1075');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const STL = fileURLToPath(new URL('./fixtures/mesh-897/cube.stl', import.meta.url));

const cdp = await launchBrowser({ tag: '1075-contour', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, navigate, close } = cdp;
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

try {
  let touch = false;
  const finger = touchGestures(send, { id: 0 });
  const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async (x, y) => {
    if (touch) await finger.tap({ x, y }, 40);
    else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
    await sleep(250);
  };
  const shot = async (name, sels, scale = 2) => { // a crop of the elements at twice their size (legible)
    const clip = await evalJs(`(() => { const rs = ${JSON.stringify([].concat(sels))}.map((q) => document.querySelector(q)).filter((e) => e && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect());
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 4), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 4);
      return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 4) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 4) - y, scale: ${scale} }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
  };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
  const openDrawer = async () => {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  };
  const pressType = async (id) => { // the operations toolbar's button, or (not in the bar: a phone) its row in the Operations dropdown
    if (await evalJs(`!document.getElementById('op-type-${id}').hidden`)) { await clickEl(`#op-type-${id}`); await pickOpenLive({ evalJs }); return; } // TASK 1111: its bit
    await clickEl('#prepare-ribbon .sk-ribbon-group[data-section="operations"] button.sk-ribbon-group-label');
    await clickEl(`.sk-ribbon-sect-menu.show .sk-ribbon-sect-item[data-id="op-type-${id}"]`);
    await pickOpenLive({ evalJs }); // TASK 1111: its bit
  };
  const tab = async (id) => { await clickEl(`.cut-tab[data-tab="${id}"]`); await waitFor(`document.querySelector('.cut-tab[data-tab="${id}"]').classList.contains('is-active')`, `the ${id} tab`); };
  // the rows the Geometry tab shows: [row, 'live' | 'greyed'] in their order on the card
  const geometryRows = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-rows .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset) && r.getBoundingClientRect().height > 0)
    .map((r) => [r.dataset.row || r.dataset.param, 'off' in r.dataset ? 'greyed' : 'live'])`);
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
  };
  const openStl = async (D) => {
    await evalJs('delete window.showOpenFilePicker');
    await send('DOM.getDocument', { depth: 0 });
    await send('Page.setInterceptFileChooserDialog', { enabled: true });
    await openDrawer();
    const chooser = once('Page.fileChooserOpened');
    await clickEl('[data-action="open-stl"]');
    const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
    assert.ok(ch, D + ': the file chooser opened');
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && import('/apps/shaper/src/operations-store.js').then((m) => m.regionKeys().some((k) => Array.isArray((m.regionOf(k) || {}).levels)))`, D + ': the STL part in Prepare (TASK 1078: its levels, in no operation)', 120000);
    assert.deepStrictEqual(await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => o.type))`), [], D + ': TASK 1078: the STL comes in in no operation');
    await waitFor(`document.getElementById('prepare-notice').hidden`, D + ': the import notice gone', 15000);
    await sleep(400);
  };

  const phase = async (D) => {
    await resetBufferLive(cdp); await load();
    // (TASK 1153: the drawn square's Contour retired: a Contour is refused on a drawn shape; its Offset / Wall side / On line checks were that Contour's)
    // an STL relief: its Contour's Wall side greyed (its levels say the side): no On line
    await openStl(D);
    const pickOutline = () => evalJs(`Promise.all([import('/tests/helpers/plan-v2.js'), import('/apps/shaper/src/operations-store.js')]).then(([m, O]) => { const k = O.regionKeys().find((x) => Array.isArray((O.regionOf(x) || {}).levels)); // TASK 1078: the part's region (no operation)
      const { loops } = m.loopsWithPolygons(window.__designController.state); const l = loops.find((x) => 'loop:' + x.id === k); const poly = l.polygon;
      const svg = document.getElementById('prepare-canvas');
      const findPt = () => { const M = svg.getScreenCTM();
        for (const q of [...poly].sort((a, b) => a.y - b.y)) { const pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y; const s = pt.matrixTransform(M); const x = Math.round(s.x), y = Math.round(s.y);
          const hit = document.elementFromPoint(x, y); if (hit && svg.contains(hit) && x > 60 && y > 60 && x < innerWidth - 60 && y < innerHeight - 60) return { x, y }; }
        return null; };
      let pt = findPt();
      // TASK 1185b: on a narrow screen the open card overlays the centered drawing; pan/zoom left of #prepare-panel (as a user moves the view) until an outline point is uncovered.
      if (!pt) { const pv = window.__prepareView, pr = document.getElementById('prepare-panel')?.getBoundingClientRect();
        if (pv && pr && pr.width > 0) { const sr = svg.getBoundingClientRect();
          const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
          const left = Math.max(sr.left + 60, 60) + 10, right = pr.left - 10, targetW = Math.max(24, right - left), targetX = (left + right) / 2;
          const newW = Math.max(pv.view.w, Math.max(1e-3, maxX - minX) * sr.width / targetW, Math.max(1e-3, maxY - minY) * sr.width / (sr.height * 0.55));
          pv.setView({ x: (minX + maxX) / 2 + (0.5 - (targetX - sr.left) / sr.width) * newW, y: (minY + maxY) / 2, w: newW, h: newW * sr.height / sr.width });
          pt = findPt(); } }
      return pt; })`);
    const outline = await pickOutline();
    assert.ok(outline, D + ': a point of the STL outline on the canvas');
    await press(outline.x, outline.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1`, D + ': the STL outline selected'); // TASK 1078: in no operation: no list row to light
    await pressType('contour');
    await waitFor(`${CARD_TYPE_JS} === 'Contour' && !document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the STL\'s Contour operation, open', 60000);
    await tab('geometry');
    const srows = await geometryRows();
    console.log(`${D}: the STL Contour's Geometry tab ${JSON.stringify(srows)}`);
    assert.deepStrictEqual(srows.filter(([k]) => k === 'cutOffset' || k === 'wallSide'), [['wallSide', 'greyed']], D + ': an STL relief: Wall side GREYED (its levels say the side): On line not offered; TASK 1154: no Offset row (its Stock to leave: sides, on the Tool tab, is the offset)');
    await evalJs(`(() => { document.querySelector('.cut-row[data-row="wallSide"]').scrollIntoView({ block: 'end' }); return true; })()`); await sleep(200); // its Wall side row in view
    await shot(`${D}-stl-contour-geometry.png`, '#prepare-panel .cut-card');
    await clickEl('#prepare-panel .cut-cancel');
  };

  await phase('desktop');
  touch = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await phase('phone');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('contour-offset-1075-live.test.js: ok');
} finally {
  await close();
}
