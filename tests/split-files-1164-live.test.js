// tests/split-files-1164-live.test.js — TASK 1164 live test: simple Split into files row ("One file every ___ mm/in") + collapsible depth-group sub-rows with ticks and tap-to-filter in Prepare & Simulation.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';
import { openOpLive, okLive } from './helpers/prepare-open-live.js';

const EVIDENCE_DIR = path.resolve('.evidence/1164');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1164-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(30, 32, 96)));

const cdp = await launchBrowser({ tag: '1164-split-files', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

const press = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
};
const clickEl = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  await press(p.x, p.y);
};

try {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'drawer opens');
  await sleep(250);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'STL imported', 60000);

  // Add a Contour on the relief and set One file every 10 mm on the Passes tab
  const t = { evalJs, waitFor, clickEl, phone: false };
  await addOnReliefLive(t, 'contour');
  const contourId = await evalJs(`import('/apps/shaper/src/operations-store.js').then((m) => m.storeOps()[0].id)`);
  await openOpLive(t, contourId);
  await clickEl('#prepare-panel .cut-tab[data-tab="passes"]');
  await waitFor(`!!document.querySelector('#prepare-panel .cut-split-depth') && document.querySelector('#prepare-panel .cut-split-depth').getClientRects().length > 0`, 'One file every row visible');
  await evalJs(`(() => { const i = document.querySelector('#prepare-panel .cut-split-depth'); i.value = '10'; i.dispatchEvent(new Event('change')); })()`);
  await okLive(t);

  // Collapsed by default in Prepare's Operations list
  assert.strictEqual(await evalJs(`document.querySelectorAll('#prepare-ops .ops-sublist').length`), 0, 'sub-list collapsed by default');
  await waitFor(`!!document.querySelector('#prepare-ops .ops-expand')`, 'expand button appears on split op');
  await clickEl('#prepare-ops .ops-expand');
  await waitFor(`document.querySelectorAll('#prepare-ops .ops-chunk-row').length === 3`, '3 depth groups shown when expanded');

  await clickEl('#prepare-ops .ops-row .ops-pick');
  await sleep(250);
  const fullPathCount = await evalJs(`document.querySelectorAll('#prepare-toolpath-group path').length`);
  await clickEl('#prepare-ops .ops-chunk-row:last-child .ops-chunk-pick');
  await sleep(250);
  const filteredPathCount = await evalJs(`document.querySelectorAll('#prepare-toolpath-group path').length`);
  assert.ok(filteredPathCount > 0 && filteredPathCount < fullPathCount, `tapping a depth group filters Prepare paths (${filteredPathCount} < ${fullPathCount})`);

  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'split-sublist.png'), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, 'split-sublist.png'));

  // Untick middle depth group and switch to Simulation (same list component)
  await clickEl('#prepare-ops .ops-chunk-row:nth-child(2) .ops-tick input');
  await sleep(250);
  assert.strictEqual(await evalJs(`document.querySelector('#prepare-ops .ops-chunk-row:nth-child(2)').classList.contains('is-off')`), true, 'unticked chunk row dimmed in Prepare');

  await clickEl('.sk-header-tab[data-tab="review"]');
  await waitFor(`!document.getElementById('view-review').hidden`, 'Simulation view open');
  await waitFor(`!!document.querySelector('#review-ops .ops-expand')`, 'Simulation Operations list shows split expand button');
  await clickEl('#review-ops .ops-expand');
  await waitFor(`document.querySelectorAll('#review-ops .ops-chunk-row').length === 3`, 'Simulation shows the same 3 depth-group sub-rows');
  assert.strictEqual(await evalJs(`document.querySelector('#review-ops .ops-chunk-row:nth-child(2)').classList.contains('is-off')`), true, 'unticked chunk state synced to Simulation Operations list');

  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log('split-files-1164-live: ok (' + net.blocked.length + ' non-local requests blocked)');
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
