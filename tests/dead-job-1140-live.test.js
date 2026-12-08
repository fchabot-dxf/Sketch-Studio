// tests/dead-job-1140-live.test.js — TASK 1140, in the real page on a PHONE (390 x 844, touch, CPU throttled x4): the owner's steps. A relief (a repo test dome, built in
// the test: tests/helpers/stl-mesh.js) opened through the drawer; a Roughing generated; a Contour (slow: ~20 s alone in the worker on the advisor's PC; TASK 1154: its Step depth 0.05 mm, the levels it had) OK'd and,
// while its job RUNS, deleted by its row's hold menu; then the Simulation stage, 2D view. Before 1140 the view stayed empty behind the deleted Contour's job (the
// owner: "Waiting for 1 operation to finish", the animation bar greyed); now the worker running the dead job is replaced: the 2D view shows within BUDGET_MS, never
// says it waits for an operation, the animation bar's Preview all is enabled, and the Diagnostic Log has the "worker replaced" line.
// Evidence: .evidence/1140/live-phone-2d.png (the 2D view drawn), live-phone-anim.png (the 3D Review's animation bar), live-phone-timings.txt.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';

const BUDGET_MS = 8000; // the 2D view after the Contour is deleted, on the throttled phone (measured: 2.1-3.0 s; before 1140: 15.0 s, the rest of the Contour's ~19 s run)
const RUNNING_MS = 2500;  // the Contour's job runs this long before it is deleted
const EVIDENCE_DIR = path.resolve('.evidence/1140');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1140-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(60, 48, 128)));
const SRC = '/apps/shaper/src';

const cdp = await launchBrowser({ tag: '1140-dead-job', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});
const finger = touchGestures(send, { id: 0 });
const spot = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  return p;
};
const clickEl = async (sel) => { const p = await spot(sel); await finger.tap({ x: p.x, y: p.y }, 40); await sleep(150); };
const t = { evalJs, waitFor, clickEl };
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const drawer = async () => {
  if (!await evalJs(`document.querySelector('.sk-sidebar').classList.contains('open')`)) await clickEl('.sk-sidebar-chevron');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
};
const openStage = async (mode) => {
  await drawer();
  await clickEl(`.sk-sidebar-stage[data-tab="${mode}"]`);
  await waitFor(`!document.getElementById('view-${mode}').hidden`, `the ${mode} stage`);
  await sleep(300);
};
const generating = () => evalJs(`import('${SRC}/op-paths.js').then((m) => m.pathsState().inFlight.map((j) => j.type + ' ' + (j.op || j.kind)))`);

const lines = [];
const log = (l) => { console.log(l); lines.push(l); };
try {
  await resetBufferLive(cdp);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  // the relief, through the drawer's Open 3D mesh (the <input type=file> path, as on a phone)
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await drawer();
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'the import notice', 60000);
  await sleep(500);
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await addOnReliefLive(t); // a Roughing: OK, its paths generated
  await evalJs(`import('${SRC}/cut-plan.js').then((m) => { m.rememberContour('stepDepth', 0.05); return true; })`); // TASK 1154: the new Contour's levels every 0.05 mm (its Step depth is the widest spacing now: at the default 0.25 it is done before it can be deleted)
  await addOnReliefLive(t, 'contour', null, { wait: false }); // a Contour: OK; its job starts
  const contourId = await evalJs(`import('${SRC}/operations-store.js').then((m) => m.storeOps().find((o) => o.type === 'contour').id)`);
  await sleep(RUNNING_MS);
  const before = await generating();
  log(`generating ${RUNNING_MS} ms after the Contour's OK: ${JSON.stringify(before)}`);
  assert.ok(before.length === 1 && before[0].startsWith('contour '), 'the Contour is generating (its job named by the operation it was first asked for: the new operation\'s placement, operations.js newOpPlace)');
  // delete it: the Operations list opened (folded on a phone), the row's hold menu, Delete (the phone's way)
  if (await evalJs(`document.getElementById('prepare-ops').dataset.open !== 'true'`)) {
    await clickEl('#prepare-ops .ops-head');
    await waitFor(`document.getElementById('prepare-ops').dataset.open === 'true'`, 'the Operations list opened');
  }
  const row = await spot(`#prepare-ops .ops-row[data-id="${contourId}"] .ops-pick`);
  await finger.longPress({ x: row.x, y: row.y }, { holdMs: 650 });
  await waitFor(`!!document.querySelector('.sk-context-menu [data-id="ops-del"]')`, 'the row menu');
  await clickEl('.sk-context-menu [data-id="ops-del"]');
  await waitFor(`import('${SRC}/operations-store.js').then((m) => !m.storeOps().some((o) => o.id === ${JSON.stringify(contourId)}))`, 'the Contour deleted');
  const t0 = Date.now();
  log(`deleted; generating now: ${JSON.stringify(await generating())}`);
  // the Simulation stage, 2D view: watched every 100 ms until it is drawn
  await openStage('review');
  if (await evalJs(`document.getElementById('review-view-2d').getAttribute('aria-pressed')`) !== 'true') await clickEl('#review-view-2d');
  const said = new Set();
  let drawn = false, took = null, stillWaiting = false;
  while (Date.now() - t0 < 180000) {
    const s = await evalJs(`({ info: document.getElementById('review-2d-info').textContent, sim: document.getElementById('sim-label').textContent, n: document.querySelectorAll('#review-2d-canvas .rv2d-doc path').length })`);
    for (const x of [s.info, s.sim]) if (x && /wait/i.test(x)) said.add(x);
    if (s.n > 0) { drawn = true; took = Date.now() - t0; break; }
    if (!stillWaiting && Date.now() - t0 > 8000) { stillWaiting = true; await shot('live-phone-2d-still-empty-8s.png'); log(`8 s after the deletion the 2D view is still empty: ${JSON.stringify(s)}`); } // (only a page that waits behind the dead job gets here)
    await sleep(100);
  }
  log(`the 2D view drawn ${took} ms after the deletion (budget ${BUDGET_MS} ms); waiting words seen: ${JSON.stringify([...said])}`);
  assert.ok(drawn && took < BUDGET_MS, `the 2D view within the budget: ${took} ms`);
  assert.deepStrictEqual([...said], [], 'it never says it waits for an operation');
  await shot('live-phone-2d.png');
  // the 3D Review's animation bar: Preview all enabled
  await clickEl('#review-view-3d');
  await sleep(500);
  if (await evalJs(`document.getElementById('review-sim').hidden || getComputedStyle(document.getElementById('review-sim')).display === 'none'`)) await clickEl('#review-sim-toggle'); // the animation card (the top-right play button)
  await waitFor(`!document.getElementById('sim-preview-all').disabled`, 'the animation bar: Preview all enabled', 60000);
  await sleep(500);
  await shot('live-phone-anim.png');
  const sim = await evalJs(`({ previewAll: document.getElementById('sim-preview-all').disabled, label: document.getElementById('sim-label').textContent })`);
  log(`animation bar: Preview all disabled=${sim.previewAll}, label ${JSON.stringify(sim.label)}`);
  // the Diagnostic Log's line
  await drawer();
  await clickEl('.sk-sidebar [data-action="log"]');
  await waitFor(`!document.querySelector('.sk-diag-panel').classList.contains('sk-hidden')`, 'the Diagnostic Log opens');
  const camLines = (await evalJs(`[...document.querySelectorAll('.sk-diag-entry')].map((e) => e.textContent).join('|')`)).split('|').filter((l) => /\[dbg\/cam\]/.test(l));
  for (const l of camLines) log('  ' + l);
  assert.ok(camLines.some((l) => /worker replaced: job p\d+ \(contour [^)]*\) was running and no longer wanted; \d+ jobs? re-posted/.test(l)), 'the log line');
  assert.ok(!camLines.some((l) => /answered in \d+ ms: contour /.test(l)), 'the Contour never answered');
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  log(`dead-job-1140-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'live-phone-timings.txt'), lines.join('\n') + '\n');
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
