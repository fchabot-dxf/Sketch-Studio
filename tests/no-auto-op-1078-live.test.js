// tests/no-auto-op-1078-live.test.js — TASK 1078 (owner 2026-11-30: "I dont want any automatic op added") in the real Shaper page: desktop 1280 x 800 (a real mouse)
// and phone 390 x 844 (real touch, tests/helpers/touch-gestures.js), each from an empty design (resetBufferLive):
//  1. the drawer's Open 3D mesh… with tests/fixtures/mesh-897/cube.stl: the notice "Added cube.stl: a relief, N levels" (no operation named); the Operations list holds
//     NO cut operation (the store: none; the list: no row);
//     Prepare already shows the part's HEIGHT MAP (advisor ruling, task 1078: read from the part's levels);
//  2. a click on the part's outline selects it; the operations toolbar's Roughing (a phone: its dropdown row) makes its NEW Roughing, open: the card shows the rows of a
//     part with levels (Layout) and, after its Preview, the note "Roughing: N levels, ..."; OK: the list holds that ONE Roughing, holding the part.
// No console error / page exception. Screenshots (.evidence/1078/): <phase>-1-ops-empty.png (the Operations list after the open), <phase>-2-roughing-card.png (the new
// Roughing's card with its levels note), <phase>-3-ops-roughing.png (the list after OK), <phase>-1b-heightmap-at-open.png / <phase>-4-heightmap.png (the canvas: the height map at the open /
// with the Roughing).
// TASK 1153: the card has no Layout row any more: the row of a part with levels logged is its Boundary row.
import { cardNoteLive } from './op-row-1153-live.js'; // TASK 1153: the card's notes section is gone: its words are cut-plan.js's note functions'
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { okLive, previewLive, typeLive } from './helpers/prepare-open-live.js';
import { CARD_TYPE_JS } from './helpers/card-type.js'; // TASK 1105: the card's title names the type (no cut type row)

const EVIDENCE_DIR = path.resolve('.evidence/1078');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const STL = fileURLToPath(new URL('./fixtures/mesh-897/cube.stl', import.meta.url));

const cdp = await launchBrowser({ tag: '1078-no-auto-op', width: 1280, height: 800 });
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
  const openDrawer = async () => {
    if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
    await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  };
  const load = async () => {
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"], .sk-sidebar-chevron')`, 'shaper app ready');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
  };
  const ops = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().map((o) => ({ type: o.type, keys: o.geometry.map((r) => r.key) })))`);
  const heightMaps = () => evalJs(`document.querySelectorAll('#prepare-heightmap-group image.sk-heightmap').length`);
  const listRows = () => evalJs(`[...document.querySelectorAll('#prepare-ops .ops-row')].map((r) => r.textContent.trim())`);
  const reliefKey = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.regionKeys().find((k) => Array.isArray((m.regionOf(k) || {}).levels)) || null)`);
  // the Operations list shown (a phone's folded sheet opened for it), then folded back as it was (its open sheet would cover the card)
  const listShown = async (fn) => {
    const folded = await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`);
    if (folded) { await clickEl('#prepare-ops .ops-head'); await sleep(300); }
    const out = await fn();
    if (folded) { await clickEl('#prepare-ops .ops-head'); await sleep(300); }
    return out;
  };

  const phase = async (D) => {
    await resetBufferLive(cdp); await load();
    // 1. Open 3D mesh… (the drawer): the chooser answered with the cube
    await evalJs('delete window.showOpenFilePicker');
    await send('DOM.getDocument', { depth: 0 });
    await send('Page.setInterceptFileChooserDialog', { enabled: true });
    await openDrawer();
    const chooser = once('Page.fileChooserOpened');
    await clickEl('[data-action="open-stl"]');
    const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
    assert.ok(ch, D + ': the file chooser opened');
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && document.getElementById('prepare-notice').textContent.includes('cube.stl: a relief, ')`, D + ': the import notice', 120000);
    const notice = await evalJs(`document.getElementById('prepare-notice').textContent`);
    console.log(`${D}: notice ${JSON.stringify(notice)}`);
    assert.ok(/^Added cube\.stl: a relief, \d+ levels?$/.test(notice), D + ': the notice names no operation: ' + notice);
    const key = await reliefKey();
    assert.ok(key, D + ': the part came in with its levels (its region)');
    assert.deepStrictEqual(await ops(), [], D + ': NO operation');
    assert.deepStrictEqual(await heightMaps(), 1, D + ': Prepare shows the part’s height map at once (advisor ruling: read from the part, in no operation)');
    const rows0 = await listShown(async () => { await shot(`${D}-1-ops-empty.png`, '#prepare-ops'); return listRows(); });
    console.log(`${D}: the Operations list after the open ${JSON.stringify(rows0)}`);
    await shot(`${D}-1b-heightmap-at-open.png`, '#prepare-canvas', 1);
    assert.deepStrictEqual(rows0, [], D + ': the Operations list shows no operation');
    await waitFor(`document.getElementById('prepare-notice').hidden`, D + ': the import notice gone', 15000);

    // 2. a click on the part's outline selects it; the toolbar's Roughing: its new Roughing, open
    const outline = await evalJs(`import('/tests/helpers/plan-v2.js').then((m) => { const k = ${JSON.stringify(key)};
      const { loops } = m.loopsWithPolygons(window.__designController.state); const l = loops.find((x) => 'loop:' + x.id === k); const poly = l.polygon;
      const svg = document.getElementById('prepare-canvas');
      const findPt = () => { const M = svg.getScreenCTM();
        for (const q of [...poly].sort((a, b) => a.y - b.y)) { const pt = svg.createSVGPoint(); pt.x = q.x; pt.y = q.y; const s = pt.matrixTransform(M); const x = Math.round(s.x), y = Math.round(s.y);
          const hit = document.elementFromPoint(x, y); if (hit && svg.contains(hit) && x > 60 && y > 60 && x < innerWidth - 60 && y < innerHeight - 60) return { x, y }; }
        return null; };
      let pt = findPt();
      // TASK 1185b: on a narrow screen the open card overlays the centered drawing; pan/zoom left of #prepare-panel until an outline point is uncovered.
      if (!pt) { const pv = window.__prepareView, pr = document.getElementById('prepare-panel')?.getBoundingClientRect();
        if (pv && pr && pr.width > 0) { const sr = svg.getBoundingClientRect();
          const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
          const left = Math.max(sr.left + 60, 60) + 10, right = pr.left - 10, targetW = Math.max(24, right - left), targetX = (left + right) / 2;
          const newW = Math.max(pv.view.w, Math.max(1e-3, maxX - minX) * sr.width / targetW, Math.max(1e-3, maxY - minY) * sr.width / (sr.height * 0.55));
          pv.setView({ x: (minX + maxX) / 2 + (0.5 - (targetX - sr.left) / sr.width) * newW, y: (minY + maxY) / 2, w: newW, h: newW * sr.height / sr.width });
          pt = findPt(); } }
      return pt; })`);
    assert.ok(outline, D + ': a point of the part\'s outline on the canvas, uncovered');
    await press(outline.x, outline.y);
    await waitFor(`window.__prepareView.selectedTargets().length === 1 && 'loop:' + window.__prepareView.selectedTargets()[0].id === ${JSON.stringify(key)}`, D + ': the part selected');
    await typeLive(t, 'roughing');
    await waitFor(`${CARD_TYPE_JS} === 'Roughing' && !document.querySelector('#prepare-panel .cut-actions').hidden`, D + ': the part\'s new Roughing, open', 60000);
    const layoutRow = await evalJs(`(() => { const r = document.querySelector('#prepare-panel .cut-row[data-row="boundary"]'); return !!r && r.style.display !== 'none' && !('off' in r.dataset); })()`); // TASK 1153: the Boundary row (a part with levels; the Layout row is gone)
    await previewLive(t, D + ': the Roughing preview');
    const note = await cardNoteLive({ evalJs }); // TASK 1153: the card's notes section is gone: the levels' words are cut-plan.js levelsNoteItems'
    console.log(`${D}: the Roughing's levels note ${JSON.stringify(note)}; Boundary row ${layoutRow}`);
    assert.ok(note.some((n) => /^Roughing: \d+ levels?, /.test(n)), D + ': the Roughing has the part\'s levels: ' + JSON.stringify(note));
    await shot(`${D}-2-roughing-card.png`, '#prepare-panel .cut-card');
    await okLive(t);
    assert.deepStrictEqual(await ops(), [{ type: 'roughing', keys: [key] }], D + ': OK: ONE Roughing, holding the part');
    assert.deepStrictEqual(await heightMaps(), 1, D + ': the same one height map with its Roughing');
    await shot(`${D}-4-heightmap.png`, '#prepare-canvas', 1);
    const rows1 = await listShown(async () => { await shot(`${D}-3-ops-roughing.png`, '#prepare-ops'); return listRows(); });
    console.log(`${D}: the Operations list after OK ${JSON.stringify(rows1)}`);
    assert.ok(rows1.length === 1 && /Roughing/.test(rows1[0]), D + ': the list shows the one Roughing');
  };

  await phase('desktop');
  touch = true;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await phase('phone');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('no-auto-op-1078-live.test.js: ok');
} finally {
  await close();
}
