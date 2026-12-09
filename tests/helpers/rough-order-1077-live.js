// tests/helpers/rough-order-1077-live.js — TASK 1077 (TASK 1088: was tests/rough-order-1077-live.test.js, ~55 s alone; now tests/rough-order-1077-desktop-live.test.js
// and -phone-live.test.js, every check unchanged) (owner, 2026-11-30) in the real Shaper page: Roughing's ORDER (Shallow first | Deepest first). Desktop 1280 x 800
// (a real mouse) and phone 390 x 844 (real touch, tests/helpers/touch-gestures.js):
//  * a DOME (R 20 mm, built here: tests/helpers/stl-mesh.js) opened as an STL (the drawer's Open STL): ONE Roughing; its operation opened, Step depth 4 mm: the
//    Passes tab shows the Order row right after Layout: Shallow first | Deepest first, Shallow first in effect;
//  * Prepare's preview (the card's Preview): the terraces' bands in their cutting order: Shallow first = from the apex out (the dome's terraces: the shallowest the
//    ring at the apex, the deepest the outer ring); Deepest first pressed + Preview: the same bands, reversed (the outer, deepest ring first);
//  * OK: the operation stores roughOrder 'deepest', its list row says "deepest first"; the file writes the same pockets, the deepest first;
//  * DESKTOP: the Export step's Simulate (3D, Show passes, Preview all, scrubbed to the middle) for Shallow first and for Deepest first: screenshots, the label
//    along the run printed (which level the simulation cuts when).
// No console error / page exception. Screenshots (.evidence/1077/).
// TASK 1153 (owner's settings audit): the card has no Layout or Order row any more (a new Roughing is Shallow first); Deepest first is a SAVED design's value: it is
// set in the store as a document holds it (the operation closed), then the operation opened again and previewed: the same checks of the bands, the store, the row and
// the file. The Order row's own checks (its place after Layout, its two buttons, its screenshots) are retired with it.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './cdp-browser.js';
import { touchGestures } from './touch-gestures.js';
import { resetBufferLive } from './reset-buffer.js';
import { okLive, previewLive, openOpLive } from './prepare-open-live.js';
import * as M from './stl-mesh.js';
import { assertPassesFirst } from '../passes-first-1172.js'; // TASK 1172: Step depth, Stock to leave first on Passes
import { addOnReliefLive } from './relief-op-1078-live.js'; // TASK 1078: a relief part's Roughing added as the user does

const EVIDENCE_DIR = path.resolve('.evidence/1077');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1077-'));
const STL = path.join(tmp, 'dome.stl');
fs.writeFileSync(STL, M.binaryStl(M.dome(20, 16, 48)));

/** ONE phase, `part` 'desktop' (1280 x 800, a mouse; the Simulate check) or 'phone' (390 x 844, touch), in its own browser. */
export async function roughOrderPhase(part) {
  const cdp = await launchBrowser({ tag: '1077-order-' + part, width: 1280, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return false; }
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
    const shot = async (name, sels, scale = 2) => { // a crop of the elements (scale 2: legible)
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
    const tab = async (id) => { await clickEl(`.cut-tab[data-tab="${id}"]`); await waitFor(`document.querySelector('.cut-tab[data-tab="${id}"]').classList.contains('is-active')`, `the ${id} tab`); };
    const passesRows = () => evalJs(`[...document.querySelectorAll('#prepare-panel .cut-rows .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset) && r.getBoundingClientRect().height > 0).map((r) => r.dataset.row || r.dataset.param)`);
    // Prepare's bands (the bit's sweep of each terrace, .sk-band) in the order Prepare draws them (the derivation's): each one's width (mm)
    const bandWidths = () => evalJs(`[...document.querySelectorAll('#prepare-canvas .sk-band')].map((p) => Math.round(p.getBBox().width * 10) / 10)`);
    const typeInto = async (sel, text) => {
      await clickEl(sel);
      await evalJs(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.select(); return true; })()`);
      await send('Input.insertText', { text });
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(300);
    };
    const roughOp = () => evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const o = m.storeOps().find((x) => x.type === 'roughing'); return o ? { id: o.id, roughOrder: o.settings.roughOrder ?? null, stepDepth: o.settings.stepDepth ?? null } : null; })`);
    const exported = () => evalJs(`Promise.all([import('/apps/shaper/src/export-payload.js'), import('/apps/shaper/src/cut-plan.js')]).then(([E, C]) => E.shaperSvgOf(window.__designController.state, C.planEntries({ ticked: true })))`);
    // TASK 1143: the dome is an STL: its Roughing is cut on its height grid (#core/relief-rough.js): each level's paths are its pockets AND its loops (On line passes
    // along the thin terraces of the dome's steep foot), several per level: the order is read off the file's levels (each run of one depth once)
    const pocketDepths = (svg) => [...svg.matchAll(/<(?:path|circle) [^>]*?\/>/g)].map((m) => m[0]).filter((e) => /cutType="(?:pocket|online)"/.test(e)).map((e) => Number(/shaper:cutDepth="([\d.]+)/.exec(e)[1])).filter((d, i, a) => i === 0 || d !== a[i - 1]);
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
      await waitFor(`!document.getElementById('view-prepare').hidden && import('/apps/shaper/src/operations-store.js').then((m) => m.regionKeys().some((k) => Array.isArray((m.regionOf(k) || {}).levels)))`, D + ': the dome in Prepare', 120000);
      assert.strictEqual(await roughOp(), null, D + ': TASK 1078: the dome comes in in no operation');
      await waitFor(`document.getElementById('prepare-notice').hidden`, D + ': the import notice gone', 15000);
      await addOnReliefLive(t, 'roughing'); // TASK 1078: its Roughing added as the user does
      await sleep(400);
    };
    // ── the Export step's Simulate (desktop): 3D, Preview all, paused, Show passes, scrubbed to the middle ──
    const sim = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentExportSim().inspect())`);
    const view3d = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView() && m.currentReviewView().inspect().sim)`);
    const scrubTo = async (f) => {
      const r = await evalJs(`(() => { const e = document.getElementById('sim-scrub'); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; })()`);
      const x0 = Math.round(r.x + r.w * 0.05), x1 = Math.round(r.x + 8 + (r.w - 16) * f), y = Math.round(r.y);
      await mouse('mouseMoved', x0, y); await mouse('mousePressed', x0, y, 1);
      for (let i = 1; i <= 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x0 + ((x1 - x0) * i) / 6), y, button: 'left', buttons: 1 }); await sleep(30); }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(500);
    };
    const setMore = async (open) => {
      if ((await evalJs(`!document.getElementById('sim-more').hidden`)) === open) return;
      await clickEl('#sim-more-toggle');
      await waitFor(`!document.getElementById('sim-more').hidden === ${open}`, `the "more" fold ${open ? 'opens' : 'closes'}`);
    };
    const simulate = async (name) => {
      await evalJs(`localStorage.setItem('shaper-review-view', '3d')`);
      await openMode('review');
      await waitFor(`!document.getElementById('view-review').hidden`, 'the Export step');
      if (await evalJs(`document.getElementById('review-view-3d').getAttribute('aria-pressed')`) !== 'true') await clickEl('#review-view-3d');
      await waitFor(`!document.getElementById('sim-preview-sel').disabled && document.getElementById('sim-op').options.length > 0`, 'the Simulate panel is ready', 120000);
      if (await evalJs(`document.getElementById('review-sim').hidden`)) { await clickEl('#review-sim-toggle'); await waitFor(`!document.getElementById('review-sim').hidden`, 'the panel opens'); }
      await clickEl('#sim-reset'); await sleep(300);
      await clickEl('#sim-preview-all'); await sleep(300);
      if ((await sim()).playing) await clickEl('#sim-play'); // paused: the scrubber sets the time
      await setMore(true);
      if (!await evalJs(`document.getElementById('sim-passes').checked`)) await clickEl('#sim-passes');
      await setMore(false);
      const along = [];
      for (const f of [0.05, 0.25, 0.75, 0.5]) { await scrubTo(f); const s = await sim(); along.push(`${f}: step ${s.step} "${s.label}"`); }
      await sleep(800);
      const s = await sim(), v = await view3d();
      console.log(`${name}: the simulation along the run: ${along.join(' | ')}`);
      console.log(`${name}: at the middle t/total ${(s.t / s.total).toFixed(3)}, passes ${JSON.stringify(v && v.passes)}`);
      assert.ok(Math.abs(s.t / s.total - 0.5) < 0.05, `${name}: scrubbed to the middle: ${s.t} / ${s.total}`);
      assert.ok(v && v.passes && v.passes.length && v.passes.every((p) => p.visible), `${name}: Show passes drawn`);
      await shot(`${name}.png`, '#review-stage', 1);
      // zoomed in on the dome (the wheel zooms toward the cursor: the stage's centre, where the default camera shows the part)
      const c = await evalJs(`(() => { const r = document.getElementById('review-stage').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      await mouse('mouseMoved', c.x, c.y);
      for (let i = 0; i < 14; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -240 }); await sleep(120); }
      await sleep(800);
      await shot(`${name}-zoom.png`, '#review-stage', 1);
      await clickEl('#review-reset'); await sleep(400);
      return { along, step: s.step, label: s.label };
    };

    const phase = async (D) => {
      await resetBufferLive(cdp); await load();
      await openStl(D);
      await openMode('prepare');
      const op = await roughOp();
      assert.ok(op, D + ': the dome is ONE Roughing operation');
      await openOpLive(t, op.id);
      await tab('passes'); // TASK 1172 (owner ruling): the Step depth is the Passes tab's first row (then Stock to leave: sides, floor); 1153 PART 3 had it on the Tool tab
      await assertPassesFirst(evalJs, D + ': the Roughing Passes tab');
      await typeInto('.cut-step-depth', '4');
      assert.strictEqual(await evalJs(`document.querySelector('.cut-step-depth').value`), '4', D + ': Step depth 4 mm');
      const rows = await passesRows();
      console.log(`${D}: the Passes tab ${JSON.stringify(rows)}`);
      // (TASK 1153: the Layout and Order rows retired (owner's settings audit): their place and buttons are not checked; Shallow first is in effect)
      assert.ok([null, 'shallow'].includes((await roughOp()).roughOrder), D + ': Shallow first in effect (the default)');
      await previewLive(t, D + ': the preview, Shallow first');
      const wS = await bandWidths();
      console.log(`${D}: Prepare's bands in order, Shallow first: ${wS.join(' ')}`);
      // TASK 1143: the relief Roughing's order is read from its levels in the file (the bands' widths are no longer monotonic on the height grid)
      const dS = pocketDepths(await exported());
      assert.ok(wS.length >= 4 && dS.length >= 4 && dS.every((d, i) => i === 0 || d > dS[i - 1]), D + ': Shallow first: the bands drawn (' + wS.length + '), the levels from the apex out: ' + dS);
      // (TASK 1153: the Order row's screenshot retired with the row)
      await okLive(t);
      assert.strictEqual((await roughOp()).stepDepth, 4, D + ': OK: Step depth 4 mm stored');
      if (D === 'desktop') { await simulate('sim-shallow-first-desktop'); await openMode('prepare'); }
      // Deepest first: TASK 1153: no Order row; set as a saved design holds it (the operation closed), then the operation opened again
      await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => { const o = m.storeOps().find((x) => x.id === ${JSON.stringify(op.id)}); m.setOpSettings(o, { ...o.settings, roughOrder: 'deepest' }); return true; })`);
      assert.strictEqual((await roughOp()).roughOrder, 'deepest', D + ': Deepest first stored, as a saved design holds it');
      await openOpLive(t, op.id); await tab('passes');
      await previewLive(t, D + ': the preview, Deepest first');
      const wD = await bandWidths();
      console.log(`${D}: Prepare's bands in order, Deepest first: ${wD.join(' ')}`);
      assert.deepStrictEqual([...wD].sort((a, b) => a - b), [...wS].sort((a, b) => a - b), D + ': Deepest first: the same bands');
      assert.deepStrictEqual(pocketDepths(await exported()), [...dS].reverse(), D + ': Deepest first: the levels in the reverse order (the outer, deepest ring first)'); // TASK 1143
      // (TASK 1153: the Order row's screenshot retired with the row)
      await shot(`${D}-card-deepest.png`, '#prepare-panel .cut-card', 1);
      await okLive(t);
      const after = await roughOp();
      assert.deepStrictEqual([after.roughOrder, after.stepDepth], ['deepest', 4], D + ': OK: the operation keeps the saved Deepest first (TASK 1153: no row to drop it)');
      const rowText = await evalJs(`document.querySelector('#prepare-ops .ops-row[data-id="${op.id}"]').textContent`);
      console.log(`${D}: the operation's row: ${rowText}`);
      assert.ok(/deepest first/.test(rowText), D + ': its list row says deepest first');
      const depths = pocketDepths(await exported());
      console.log(`${D}: the file's pockets, Deepest first: ${depths.join(' ')}`);
      assert.deepStrictEqual(depths, [20, 16, 12, 8, 4], D + ': the file: the deepest level first, up to the shallowest');
      if (D === 'desktop') await simulate('sim-deepest-first-desktop');
    };

    if (part === 'desktop') await phase('desktop');
    if (part === 'phone') {
      touch = true;
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await phase('phone');
    }
    assert.deepStrictEqual(problems, [], 'no console error / page exception');
    console.log(`rough-order-1077-${part}-live.test.js: ok`);
  } finally {
    await close();
  }
  return true;
}
