// tests/contour-offset-1075-live.test.js — TASK 1075 (owner ruling 2026-11-30) in the real Shaper page: desktop 1280 x 800 (a real mouse) and phone 390 x 844 (real
// touch, tests/helpers/touch-gestures.js):
//  * a drawn 40 x 40 mm square: its Contour (the operations toolbar's Contour = a NEW operation, open): the Geometry tab shows the OFFSET row (the field Roughing has)
//    beside Wall side, both live; Wall side offers Inside | On line | Outside;
//  * typing 0.5 in the Offset field + the card's Preview: the preview's band (the bit's sweep) moves 0.5 mm further in on every side (Inside: wood left on the wall);
//  * On line pressed + Preview: the band centred on the outline; OK: the operation stores wallSide 'online', and the file writes cutType online;
//  * an STL relief (tests/fixtures/mesh-897/cube.stl, the drawer's Open STL): its Contour's Wall side row is GREYED (the STL's levels say the side): no On line to press.
// No console error / page exception. Screenshots (.evidence/1075/).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive, previewLive } from './helpers/prepare-open-live.js';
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
  const t = { evalJs, waitFor, clickEl };
  const screenOf = (x, y) => evalJs(`(() => { const svg = document.getElementById('prepare-canvas'); const pt = svg.createSVGPoint(); pt.x = ${x}; pt.y = ${y}; const s = pt.matrixTransform(svg.getScreenCTM());
    const h = document.elementFromPoint(s.x, s.y); return { x: Math.round(s.x), y: Math.round(s.y), free: !!h && !!h.closest('#prepare-canvas') }; })()`);
  const clickWorld = async (x, y) => { const p = await screenOf(x, y); assert.ok(p.free, `the world point ${x},${y} is on the canvas, uncovered: ${JSON.stringify(p)}`); await press(p.x, p.y); };
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openDrawer = async () => {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  };
  const openMode = async (mode) => {
    for (let i = 0; i < 5; i++) {
      if (await activeStage() === mode) return;
      if (await evalJs(`!!document.querySelector('.sk-header-tab[data-tab="${mode}"]') && document.querySelector('.sk-header-tab[data-tab="${mode}"]').getBoundingClientRect().width > 0`)) await clickEl(`.sk-header-tab[data-tab="${mode}"]`);
      else { await openDrawer(); await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`); }
      await sleep(400);
    }
    assert.fail('could not open the ' + mode + ' stage');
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
  const sides = () => evalJs(`[...document.querySelectorAll('.cut-row[data-row="wallSide"] .cut-preset')].map((b) => [b.dataset.value, b.textContent, b.classList.contains('is-active')])`);
  // the preview's band (the bit's sweep: .sk-band) of the open operation, in world mm
  const band = () => evalJs(`(() => { const bs = [...document.querySelectorAll('#prepare-canvas .sk-band')].map((p) => p.getBBox()); if (!bs.length) return null;
    const r = (v) => Math.round(v * 1000) / 1000; return [r(Math.min(...bs.map((b) => b.x))), r(Math.min(...bs.map((b) => b.y))), r(Math.max(...bs.map((b) => b.x + b.width))), r(Math.max(...bs.map((b) => b.y + b.height)))]; })()`);
  const nearBox = (b, e, m) => { assert.ok(b && b.every((v, i) => Math.abs(v - e[i]) <= 0.05), `${m}: ${JSON.stringify(b)} vs ${JSON.stringify(e)}`); };
  const typeInto = async (sel, text) => { // a press on the field, its value selected, the text typed, Enter
    await clickEl(sel);
    await evalJs(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.select(); return true; })()`);
    await send('Input.insertText', { text });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(300);
  };
  const draw = () => evalJs(`import('/tests/helpers/plan-v2.js').then((C) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set('Aj' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'As' + i, type: 'line', joints: ['Aj' + i, 'Aj' + ((i + 1) % 4)] });
    st.saveState('draw'); C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear(); return st.shapes.length; })`);
  const contourOp = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const o = m.storeOps().find((x) => x.type === 'contour'); return o ? { id: o.id, wallSide: o.settings.wallSide ?? null, cutOffset: o.settings.cutOffset ?? null } : null; })`);
  const exported = () => evalJs(`Promise.all([import('/apps/shaper/src/export-payload.js'), import('/apps/shaper/src/cut-plan.js')]).then(([E, C]) => E.shaperSvgOf(window.__designController.state, C.planEntries({ ticked: true })))`);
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
    await openMode('design');
    assert.strictEqual(await draw(), 4, D + ': the square drawn');
    await openMode('prepare');
    // the square selected, the toolbar's Contour: a NEW Contour operation, open
    await clickWorld(0, 20);
    await pressType('contour');
    await waitFor(`${CARD_TYPE_JS} === 'Contour' && !document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the new Contour operation, open', 60000);
    await tab('heights');
    await typeInto('.cut-depth', '5');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-depth').value`), '5', D + ': its depth 5 mm');
    await tab('geometry');
    const rows = await geometryRows();
    console.log(`${D}: the Contour's Geometry tab ${JSON.stringify(rows)}`);
    assert.deepStrictEqual(rows, [['wallSide', 'live'], ['cutOffset', 'live']], D + ': the Geometry tab: Wall side, the Offset row beside it, both live (a drawn shape)');
    assert.deepStrictEqual(await sides(), [['inside', 'Inside', true], ['online', 'On line', false], ['outside', 'Outside', false]], D + ': Wall side: Inside | On line | Outside (Inside in effect)');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-offset').value`), '0', D + ': the offset starts at 0');
    await previewLive(t, D + ': the preview at offset 0');
    const r = 3.175 / 2, b0 = await band();
    nearBox(b0, [0, 0, 40, 40], D + ': offset 0: the band from the wall in (an Inside pass, the bit\'s sweep touching the outline)');
    await shot(`${D}-contour-geometry-offset0.png`, '#prepare-panel .cut-card');
    await shot(`${D}-contour-preview-offset0.png`, '#prepare-canvas', 1);
    // typing an offset changes the preview path
    await typeInto('.cut-offset', '0.5');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-offset').value`), '0.5', D + ': the offset typed');
    await previewLive(t, D + ': the preview at offset 0.5');
    const b1 = await band();
    console.log(`${D}: band at offset 0 ${JSON.stringify(b0)}, at 0.5 ${JSON.stringify(b1)}`);
    nearBox(b1, [0.5, 0.5, 39.5, 39.5], D + ': offset 0.5: the band 0.5 mm further in on every side (0.5 mm of wood left on the wall)');
    await shot(`${D}-contour-geometry-offset05.png`, '#prepare-panel .cut-card');
    await shot(`${D}-contour-preview-offset05.png`, '#prepare-canvas', 1);
    // On line: selectable on a drawn shape; the band centred on the outline
    await clickEl('.cut-row[data-row="wallSide"] .cut-preset[data-value="online"]');
    await waitFor(`document.querySelector('.cut-row[data-row="wallSide"] .cut-preset[data-value="online"]').classList.contains('is-active')`, D + ': On line in effect');
    await previewLive(t, D + ': the preview On line');
    nearBox(await band(), [-r, -r, 40 + r, 40 + r], D + ': On line: the band centred on the outline (the offset does not move an on-line pass, as on the plain On line cut)');
    await shot(`${D}-contour-online.png`, '#prepare-panel .cut-card');
    await okLive(t);
    assert.deepStrictEqual(await contourOp().then((o) => [o.wallSide, o.cutOffset]), ['online', 0.5], D + ': OK: the operation stores On line and its offset');
    const svg = await exported();
    const types = [...svg.matchAll(/shaper:cutType="([^"]+)"/g)].map((m) => m[1]);
    assert.deepStrictEqual(types, ['online'], D + ': the file: the Contour\'s pass as an On line cut: ' + svg);

    // an STL relief: its Contour's Wall side greyed (its levels say the side): no On line
    await openStl(D);
    const outline = await evalJs(`Promise.all([import('/tests/helpers/plan-v2.js'), import('/apps/shaper/src/operations-store.js')]).then(([m, O]) => { const k = O.regionKeys().find((x) => Array.isArray((O.regionOf(x) || {}).levels)); // TASK 1078: the part's region (no operation)
      const { loops } = m.loopsWithPolygons(window.__designController.state); const l = loops.find((x) => 'loop:' + x.id === k); const poly = l.polygon;
      const svg = document.getElementById('prepare-canvas'), M = svg.getScreenCTM();
      for (const q of [...poly].sort((a, b) => a.y - b.y)) { const pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y; const s = pt.matrixTransform(M); const x = Math.round(s.x), y = Math.round(s.y);
        const hit = document.elementFromPoint(x, y); if (hit && svg.contains(hit) && x > 60 && y > 60 && x < innerWidth - 60 && y < innerHeight - 60) return { x, y }; }
      return null; })`);
    assert.ok(outline, D + ': a point of the STL outline on the canvas');
    await press(outline.x, outline.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1`, D + ': the STL outline selected'); // TASK 1078: in no operation: no list row to light
    await pressType('contour');
    await waitFor(`${CARD_TYPE_JS} === 'Contour' && !document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the STL\'s Contour operation, open', 60000);
    await tab('geometry');
    const srows = await geometryRows();
    console.log(`${D}: the STL Contour's Geometry tab ${JSON.stringify(srows)}`);
    assert.deepStrictEqual(srows.filter(([k]) => k === 'cutOffset' || k === 'wallSide'), [['wallSide', 'greyed'], ['cutOffset', 'live']], D + ': an STL relief: the Offset live, Wall side GREYED (its levels say the side): On line not offered');
    await evalJs(`(() => { document.querySelector('.cut-row[data-param="cutOffset"]').scrollIntoView({ block: 'end' }); return true; })()`); await sleep(200); // its Wall side and Offset rows in view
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
