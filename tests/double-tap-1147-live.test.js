// tests/double-tap-1147-live.test.js — TASK 1147 (live, phone 390 x 844, REAL touch through tests/helpers/touch-gestures.js): a double TAP does what a double click does,
// with the page's `dblclick` SUPPRESSED (a capture-phase listener that stops it: the test's stand-in for iOS WebKit, which sends no dblclick for a double tap):
//  * Shaper, Prepare: a double tap on an Operations row opens its card; a single tap only selects; the held-row menu (long press) still opens;
//  * Shaper, Design: a double tap on a sketch's name starts its rename (an input);
//  * Pen Plotter, Toolpath stage: a double tap on a toolpath row enters its target editing.
// Drag-to-reorder and the row menu keep their own tests (op-list-743-live.test.js, list-menu-1106-live.test.js, sketch-layers-live.test.js).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { CARD_TYPE_JS } from './helpers/card-type.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1147');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const cdp = await launchBrowser({ tag: '1147-dbltap', width: 390, height: 844 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, evalJs, waitFor, navigate, close } = cdp;
try {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // iOS stand-in: the page never sees a dblclick (installed before any page script; capture phase, stops it for every listener)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__dblclicksSeen = 0; window.addEventListener('dblclick', (e) => { window.__dblclicksSeen++; e.stopImmediatePropagation(); e.preventDefault(); }, true);` });
  const finger = touchGestures(send, { id: 0 });
  const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64')); console.log('screenshot ' + name); };
  const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y); return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  const tapEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await finger.tap({ x: p.x, y: p.y }, 40); await sleep(300); return p; };
  const dtapEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await finger.tap({ x: p.x, y: p.y }, 40); await sleep(150); await finger.tap({ x: p.x, y: p.y }, 40); await sleep(400); return p; }; // two real taps 150 ms apart (the list re-renders on the first: the second lands on the new row)
  const activeStage = () => evalJs(`(() => { const e = document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active'); return e ? e.dataset.tab : null; })()`);
  const openMode = async (mode) => {
    for (let i = 0; i < 5; i++) {
      if (await activeStage() === mode) return;
      if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await tapEl('.sk-sidebar-chevron');
      await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
      await tapEl(`.sk-sidebar-stage[data-tab="${mode}"]`);
      await sleep(400);
    }
    assert.fail('could not open the ' + mode + ' stage');
  };

  // ---- Shaper
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'shaper app ready (phone)');
  await openMode('design');
  await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
  // two sketches, a plate and a hole, and a pocket cut plan on the plate (as op-list-743-live.test.js)
  const keys = await evalJs(`Promise.all([import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([L, C]) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    [[0, 0], [100, 0], [100, 60], [0, 60]].forEach(([x, y], i) => st.joints.set('Pj' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'Ps' + i, type: 'line', joints: ['Pj' + i, 'Pj' + ((i + 1) % 4)] });
    [[20, 20], [50, 20], [50, 40], [20, 40]].forEach(([x, y], i) => st.joints.set('Qj' + i, { x, y }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: 'Qs' + i, type: 'line', joints: ['Qj' + i, 'Qj' + ((i + 1) % 4)] });
    const loops = L.findLoops(st);
    C.V2_PLAN.clear();
    C.V2_PLAN.set('loop:' + loops.find((l) => l.edges.includes('Ps0')).id, { cutType: 'exterior', cutDepth: 19.05, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutterAngle: 90 });
    C.V2_PLAN.set('loop:' + loops.find((l) => l.edges.includes('Qs0')).id, { cutType: 'pocket', cutDepth: 6.35, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutterAngle: 90 });
    return [...C.V2_PLAN.keys()];
  })`);
  assert.strictEqual(keys.length, 2);

  // Design: a double tap on the sketch's name renames it. The Sketches button shows the floating card on a phone.
  await tapEl('.sk-browser-corner-btn');
  await waitFor(`document.querySelector('.sk-browser').classList.contains('sk-browser-open')`, 'the sketches card opens');
  assert.strictEqual(await evalJs(`document.querySelectorAll('.sk-sketch-rename').length`), 0, 'no rename input before');
  await tapEl('.sk-sketch-node .sk-sketch-name');
  assert.strictEqual(await evalJs(`document.querySelectorAll('.sk-sketch-rename').length`), 0, 'a single tap on the name does not start the rename');
  await sleep(700);
  await dtapEl('.sk-sketch-node .sk-sketch-name');
  assert.strictEqual(await evalJs(`document.querySelectorAll('.sk-sketch-rename').length`), 1, 'a double tap on the name starts the rename');
  await shot('shaper-sketch-rename.png');
  await evalJs(`document.querySelector('.sk-sketch-rename').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(200);

  // Prepare: the Operations list
  await openMode('prepare');
  await waitFor(`document.querySelectorAll('#prepare-ops .ops-row').length === 2`, '2 operations listed');
  if (await evalJs(`document.querySelector('#prepare-ops .ops-body').hidden`)) await tapEl('#prepare-ops .ops-head');
  await waitFor(`!document.querySelector('#prepare-ops .ops-body').hidden`, 'the list opens');
  const pick = '#prepare-ops .ops-row:nth-of-type(1) .ops-pick';
  const openCard = () => evalJs(`document.querySelector('#prepare-ops').hidden`); // an open operation hides the list (opfirst-ui-s2-node: "Operations list is hidden while an operation is open")
  assert.strictEqual(await openCard(), false);
  await tapEl(pick);
  assert.strictEqual(await openCard(), false, 'a single tap on a row only selects: no card');
  assert.strictEqual(await evalJs(`document.querySelectorAll('#prepare-ops .ops-row.is-selected').length`), 1, 'the single tap selected the row');
  await sleep(700); // past the pairing window: the single tap above is not the first half of this double tap
  await dtapEl(pick);
  assert.strictEqual(await openCard(), true, 'a double tap on a row opens its operation (the list gives way to the card)');
  assert.notStrictEqual(await evalJs(CARD_TYPE_JS), null, 'the operation card is showing');
  await shot('shaper-op-double-tapped.png');
  await tapEl('.cut-cancel');
  await waitFor(`!document.querySelector('#prepare-ops').hidden`, 'Cancel brings the list back');
  // the row's long press still opens its menu
  const rp = await boxOf('#prepare-ops .ops-row:nth-of-type(2) .ops-name');
  await finger.longPress({ x: rp.x, y: rp.y }, { holdMs: 650 });
  await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-edit"]')`, 'the row menu opens on a hold');
  await shot('shaper-op-long-press-menu.png');
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  assert.strictEqual(await evalJs(`window.__dblclicksSeen`), 0, 'the page never saw a dblclick (the stand-in held)');

  // ---- Pen Plotter
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/penplotter/index.html`, 8000);
  await waitFor(`!!document.querySelector('.sk-sidebar-chevron')`, 'penplotter ready (phone)');
  await openMode('toolpath');
  await waitFor(`document.querySelectorAll('#toolpathLayers .tp-layer-row').length > 0`, 'a toolpath row');
  const tpState = () => evalJs(`import('/apps/penplotter/src/state.js').then((m) => m.state.targetEditingToolpathId || null)`);
  assert.strictEqual(await tpState(), null);
  await tapEl('#toolpathLayers .tp-layer-row .tp-layer-name');
  assert.strictEqual(await tpState(), null, 'a single tap on a toolpath row does not enter target editing');
  await dtapEl('#toolpathLayers .tp-layer-row .tp-layer-name');
  assert.ok(await tpState(), 'a double tap on a toolpath row enters its target editing');
  await shot('penplotter-toolpath-double-tapped.png');
  assert.strictEqual(await evalJs(`window.__dblclicksSeen`), 0, 'the page never saw a dblclick (the stand-in held)');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  console.log('double-tap-1147-live: ok');
} finally { await close(); }
