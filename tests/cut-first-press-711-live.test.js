// tests/cut-first-press-711-live.test.js — TASK 1096 (BUG-711) in the real Shaper page, desktop 1280 x 800 (a real mouse) and phone 390 x 844 (real touch,
// tests/helpers/touch-gestures.js): a dome (tests/helpers/stl-mesh.js) opened as an STL, its Roughing opened, the Passes tab.
//  * TYPED, THEN PRESSED: Step depth typed 4 (not committed), then ONE press on Layout's Nested: the press commits the typed value (its `change` fires when the
//    press takes the focus) AND sets Nested: stepDepth 4 and roughLayout 'nested' stored, Nested the active preset. Before (BUG-711): that first press did
//    nothing (desktop: the card's re-render rebuilt the pressed button, its release landed on a new one; phone: also the rows' scroll jumped under the finger).
//  * TYPED + ENTER, THEN PRESSED: Step depth typed 3 + Enter (a real key, its character with it), then one press on Terraces: set. Enter's commit leaves the rows'
//    scroll where it was (before, on the phone, it jumped).
// No console error / page exception. Evidence: .evidence/1096/press-711-<part>.png (the Layout and Step depth rows after the first press, 2x).
// TASK 1153 (owner's settings audit): the Layout row is gone. The same two checks run on the Roughing's Geometry tab instead: its Clear around part field
// (boundaryOffset) typed, then ONE press on Boundary's Bounding box (typed 4, not committed: the press commits 4 and sets Bounding box); then 3 + Enter, the rows'
// scroll kept, and one press on Silhouette sets it. Evidence: the Boundary and Clear around part rows.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { openOpLive } from './helpers/prepare-open-live.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1096');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1096-'));
const STL = path.join(tmp, 'dome.stl');
fs.writeFileSync(STL, M.binaryStl(M.dome(20, 16, 48)));
const failures = [];
const check = (ok, msg) => { if (!ok) { failures.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok ' + msg); };

async function phase(part) {
  const cdp = await launchBrowser({ tag: '1096-press-' + part, width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
  const { port, send, once, ws, evalJs, waitFor, navigate, close } = cdp;
  const problems = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
  });
  try {
    const touch = part === 'phone';
    if (touch) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    const finger = touchGestures(send, { id: 0 });
    const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const press = async (x, y) => {
      if (touch) await finger.tap({ x, y }, 40);
      else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, 1); await sleep(40); await mouse('mouseReleased', x, y); }
      await sleep(250);
    };
    const boxOf = (sel) => evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y); return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
    const clickEl = async (sel) => { const p = await boxOf(sel); assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`); await press(p.x, p.y); return p; };
    const t = { evalJs, waitFor, clickEl };
    const openDrawer = async () => {
      if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
      await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
    };
    // TASK 1153: Boundary's Silhouette and Bounding box presets (the Layout row they stand in for is gone) and the Clear around part field
    const layout = () => evalJs(`[...document.querySelectorAll('.cut-row[data-row="boundary"] .cut-preset')].filter((b) => b.dataset.value === 'silhouette' || b.dataset.value === 'box').map((b) => [b.dataset.value, b.classList.contains('is-active')])`);
    const stored = () => evalJs(`(() => { const op = window.__prepareView.activeOp(); return { boundary: op.settings.boundary ?? null, boundaryOffset: op.settings.boundaryOffset ?? null }; })()`);
    const scrollTop = () => evalJs(`document.querySelector('#prepare-panel .cut-rows').scrollTop`);
    const typeStep = async (text) => {
      await clickEl('.cut-boundary-offset');
      await evalJs(`(() => { document.querySelector('.cut-boundary-offset').select(); return true; })()`);
      await send('Input.insertText', { text });
      await sleep(200);
    };
    const shot = async (name) => {
      const clip = await evalJs(`(() => { const rs = ['.cut-row[data-row="boundary"]', '.cut-row[data-row="boundaryOffset"]'].map((q) => document.querySelector(q).getBoundingClientRect());
        const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 4), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 4);
        return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 4) - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 4) - y, scale: 2 }; })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
      const f = path.join(EVIDENCE_DIR, name); fs.writeFileSync(f, Buffer.from(data, 'base64')); return f;
    };

    await resetBufferLive(cdp);
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => { m.default.set('DOC_UNIT', 'mm'); m.default.set('LENGTH_PRECISION', null); })`);
    await evalJs('delete window.showOpenFilePicker');
    await send('DOM.getDocument', { depth: 0 });
    await send('Page.setInterceptFileChooserDialog', { enabled: true });
    await openDrawer();
    const chooser = once('Page.fileChooserOpened');
    await clickEl('[data-action="open-stl"]');
    const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
    assert.ok(ch, part + ': the file chooser opened');
    await send('DOM.setFileInputFiles', { files: [STL], backendNodeId: ch.backendNodeId });
    await waitFor(`!document.getElementById('view-prepare').hidden && import('/apps/shaper/src/operations-store.js').then((m) => m.regionKeys().some((k) => Array.isArray((m.regionOf(k) || {}).levels)))`, part + ': the dome in Prepare', 120000);
    await waitFor(`document.getElementById('prepare-notice').hidden`, part + ': the import notice gone', 15000);
    await addOnReliefLive(t, 'roughing'); await sleep(400);
    const opId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps().find((x) => x.type === 'roughing').id)`);
    await openOpLive(t, opId);
    await clickEl('.cut-tab[data-tab="geometry"]'); // TASK 1153: the Geometry tab (Boundary, Clear around part): the Passes tab has no Layout row any more
    await waitFor(`document.querySelector('.cut-tab[data-tab="geometry"]').classList.contains('is-active')`, part + ': the Geometry tab');

    // 1. typed, then pressed: the press commits the value and sets Bounding box
    check(JSON.stringify(await layout()) === JSON.stringify([['silhouette', true], ['box', false]]), `[${part}] Boundary: Silhouette in effect (${JSON.stringify(await layout())})`);
    await typeStep('4');
    await clickEl('.cut-row[data-row="boundary"] .cut-preset[data-value="box"]');
    await sleep(300);
    const l1 = await layout(), s1 = await stored();
    const f1 = await shot(`press-711-${part}.png`);
    console.log(`[${part}] after ONE press on Bounding box (Clear around part typed 4, not committed): boundary ${JSON.stringify(l1)}, stored ${JSON.stringify(s1)}; evidence ${f1}`);
    check(JSON.stringify(l1) === JSON.stringify([['silhouette', false], ['box', true]]), `[${part}] the first press set Bounding box (${JSON.stringify(l1)})`);
    check(s1.boundary === 'box' && s1.boundaryOffset === 4, `[${part}] the operation stores Bounding box and the typed Clear around part 4 (${JSON.stringify(s1)})`);

    // 2. typed + Enter (a real key), then pressed: Enter's commit keeps the rows' scroll, the press sets Silhouette
    await typeStep('3');
    const top0 = await scrollTop();
    await sendRealKey(send, 'Enter', 'Enter', 13, 0, String.fromCharCode(13));
    await sleep(300);
    const top1 = await scrollTop(), s2 = await stored();
    check(s2.boundaryOffset === 3, `[${part}] Enter committed Clear around part 3 (${JSON.stringify(s2)})`);
    check(top1 === top0, `[${part}] Enter's commit kept the rows' scroll (${top0} -> ${top1})`);
    await clickEl('.cut-row[data-row="boundary"] .cut-preset[data-value="silhouette"]');
    await sleep(300);
    const l2 = await layout(), s3 = await stored();
    check(JSON.stringify(l2) === JSON.stringify([['silhouette', true], ['box', false]]) && s3.boundary === 'silhouette', `[${part}] after Enter, the first press set Silhouette (${JSON.stringify(l2)}, ${JSON.stringify(s3)})`);
    check(problems.length === 0, `[${part}] no console error / page exception${problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''}`);
  } finally {
    await close();
  }
}

await phase('desktop');
await phase('phone');
assert.deepStrictEqual(failures, [], `${failures.length} check(s) failed`);
console.log('cut-first-press-711-live: PASS');
