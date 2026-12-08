// tests/sim-wait-1157-live.test.js — TASK 1157, in the real Shaper page (a repo relief: the test dome, tests/helpers/stl-mesh.js; a Roughing and a Contour on it, saved in the
// buffer), desktop 1280 x 800 (a mouse) then PHONE 390 x 844 (touch): the page OPENED ON THE SIMULATION STAGE (a reload; the design restored from the buffer).
//  A. (owner: "Waiting for 1 operation to finish", the board uncut, while Prepare shows nothing calculating) once the paths are made the wait line is gone, nothing is
//     generating, no operation is pending, and the 3D board is the carved one: the same triangles as before the reload.
//  B. (owner: "Spinner should also be on the toolpath") while an operation generates for a while, its row in the Simulation stage's Operations card has the spinner (the same
//     ring as Prepare's); after the answers no row spins.
// Evidence: .evidence/1157/ (sim-wait-<viewport>-*.png), sim-wait-timeline.txt.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import * as M from './helpers/stl-mesh.js';
import { addOnReliefLive } from './helpers/relief-op-1078-live.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1157');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1157-'));
const DOME = path.join(tmp, 'dome.stl');
fs.writeFileSync(DOME, M.binaryStl(M.dome(60, 48, 128)));
const SRC = '/apps/shaper/src';
const SPIN_SEEN_AFTER_MS = 600; // an operation generating this long must show its spinner (the row spins after 150 ms)

const cdp = await launchBrowser({ tag: '1157-sim-wait', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
// no request leaves this machine (as tests/helpers/block-remote.js); and while slow3d is on, the three.js modules of the 3D view arrive late: a slow phone's load
// (the page opened on the Simulation stage enters it twice, the empty design first, then the restored one; the first is still loading three.js when the second begins)
const blocked = []; let slow3d = false;
const THREE_DELAY_MS = 3000;
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const local = /^(https?|wss?):[/][/](127[.]0[.]0[.]1|localhost)(:[0-9]+)?[/]/.test(request.url) || /^(data|blob|about|chrome|edge|devtools):/.test(request.url);
  if (!local) { blocked.push(request.url); send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return; }
  if (slow3d && request.url.includes('/vendor/three/')) setTimeout(() => send('Fetch.continueRequest', { requestId }), THREE_DELAY_MS);
  else send('Fetch.continueRequest', { requestId });
});
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
const net = { blocked: () => [...blocked] };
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
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  assert.ok(p, `${sel} is on the page`);
  await press(p.x, p.y);
};
const t = { evalJs, waitFor, clickEl };
const URL = `http://127.0.0.1:${port}/apps/shaper/index.html`;
const lines = [];
const log = (l) => { console.log(l); lines.push(l); };
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
// what the Simulation stage shows now
const look = () => evalJs(`Promise.all([import('${SRC}/op-paths.js'), import('${SRC}/operations.js'), import('${SRC}/main.js')]).then(([paths, ops, main]) => {
  const v = main.currentReviewView(), card = document.getElementById('review-ops');
  return { stage: (document.querySelector('.sk-sidebar-stage.active') || document.querySelector('.sk-header-tab.active') || {}).dataset?.tab || null,
    info: document.getElementById('review-info').textContent, generating: paths.generatingCount(),
    pending: ops.describeOperations(window.__designController.state).filter((o) => o.pending).map((o) => o.id),
    spins: card ? card.querySelectorAll('.ops-row.is-generating .ops-spin').length : -1,
    triangles: v && v.lastBuild ? v.lastBuild.triangles : null };
})`);
try {
  await resetBufferLive(cdp);
  await navigate(URL, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, 'the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [DOME], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /dome\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, 'the import notice', 60000);
  await sleep(500);
  await addOnReliefLive(t); // a Roughing
  await addOnReliefLive(t, 'contour'); // a Contour
  await clickEl('.sk-header-tab[data-tab="review"]');
  await waitFor(`import('${SRC}/main.js').then((m) => { const v = m.currentReviewView(); return !!v && !!v.lastBuild && v.lastBuild.triangles > 0 && document.getElementById('review-info').textContent === ''; })`, 'the carved board in the Simulation stage', 120000);
  const carved = (await look()).triangles;
  log(`before the reloads: the carved board has ${carved} triangles`);
  assert.ok(carved > 0, 'the carved board has triangles');
  await sleep(5000); // (the buffer saves the design on its tick)

  for (const phone of [false, true]) {
    const name = phone ? 'phone' : 'desktop';
    if (phone) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    }
    slow3d = true; await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); // (three.js is fetched again, late)
    await navigate(URL, 15000); // the page opened on the Simulation stage
    const t0 = Date.now();
    let generatingSince = null, spinChecked = 0, shotTaken = false, last = null;
    for (;;) {
      last = await look();
      const at = ((Date.now() - t0) / 1000).toFixed(1);
      if (last.stage === 'review') {
        if (last.generating > 0) {
          generatingSince = generatingSince ?? Date.now();
          if (Date.now() - generatingSince > SPIN_SEEN_AFTER_MS + 250) { // B: an operation has been generating a while: its row in the Simulation card spins
            spinChecked++;
            assert.ok(last.spins > 0, `${name} B: ${at} s: ${last.generating} job(s) generating for ${Date.now() - generatingSince} ms and no row spins in the Simulation card: ${JSON.stringify(last)}`);
            if (!shotTaken) { shotTaken = true; await shot(`sim-wait-${name}-spinner.png`); }
          }
        } else generatingSince = null;
      }
      lines.push(`${name} ${at} s ${JSON.stringify(last)}`);
      if (last.stage === 'review' && last.generating === 0 && last.pending.length === 0 && last.info === '' && last.triangles) break;
      if (Date.now() - t0 > 85000) break;
      await sleep(100);
    }
    log(`${name}: reloaded on the Simulation stage; after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${JSON.stringify(last)}; spinner checked ${spinChecked} times`);
    await shot(`sim-wait-${name}-after.png`);
    assert.strictEqual(last.stage, 'review', `${name}: the page opened on the Simulation stage`);
    assert.deepStrictEqual([last.generating, last.pending, last.spins], [0, [], 0], `${name} A: nothing generating, nothing pending, no row spins`);
    assert.ok(!/wait/i.test(last.info), `${name} A: no wait line: ${JSON.stringify(last.info)}`);
    assert.strictEqual(last.triangles, carved, `${name} A: the 3D board is the carved one (${carved} triangles), as before the reload`);
    assert.ok(spinChecked > 0, `${name} B: the generation lasted long enough to check the spinner (${SPIN_SEEN_AFTER_MS + 250} ms)`);
  }
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  log(`sim-wait-1157-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'sim-wait-timeline.txt'), lines.join('\n') + '\n');
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
