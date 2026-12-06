// tests/cam-logs-1135-live.test.js — TASK 1135, in the real page on a PHONE (390 x 844, touch): a Roughing generated on a repo test relief (tests/helpers/stl-mesh.js, built in the
// test, opened through the drawer's Open 3D mesh) writes its "job posted" / "job answered" lines in the Diagnostic Log (the Log panel), and the report's JSON ("Copy Report":
// the compact report, built the way the button builds it) has the cam section: the operation, the relief's facts, the worker's state, no mesh bytes, small.
// Evidence: .evidence/1135/live-phone-log.png (the panel, legible).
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

const EVIDENCE_DIR = path.resolve('.evidence/1135');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1135-'));
const BLOCK = path.join(tmp, 'block.stl');
fs.writeFileSync(BLOCK, M.binaryStl(M.blockPocketHole()));

const cdp = await launchBrowser({ tag: '1135-stl-pending', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
const { port, send, once, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
const net = await blockRemote(cdp);
const problems = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + JSON.stringify(m.params.args.map((a) => a.value ?? a.description)).slice(0, 400));
});

let touch = false;
const press = async (x, y) => {
  if (touch) { await touchGestures(send, { id: 0 }).tap({ x, y }, 40); await sleep(150); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(80);
};
// where an element's centre is on screen (scrolled into its box first), after checking nothing covers it there
const spot = async (sel) => {
  const p = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2); const hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)), hit: hit ? hit.tagName + '.' + hit.className : null }; })()`);
  assert.ok(p && p.onTop, `${sel} is on screen and not covered: ${JSON.stringify(p)}`);
  return p;
};
const clickEl = async (sel) => { const p = await spot(sel); await press(p.x, p.y); };
const t = { evalJs, waitFor, clickEl };
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const openStl = async (what) => {
  await evalJs('delete window.showOpenFilePicker'); // the <input type=file> path (as on a phone): the chooser can be intercepted
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl(touch ? '.sk-sidebar-chevron' : '.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, what + ': the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, what + ': the file chooser opened');
  await send('DOM.setFileInputFiles', { files: [BLOCK], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && /block\\.stl: a relief, /.test(document.getElementById('prepare-notice').textContent)`, what + ': the import notice', 30000);
  await sleep(500);
};

const logText = () => evalJs(`[...document.querySelectorAll('.sk-diag-entry')].map((e) => e.textContent).join('|')`);
try {
  await resetBufferLive(cdp);
  touch = true;
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('DOC_UNIT', 'mm'))`);
  await openStl('phone');
  await addOnReliefLive(t); // a Roughing on the relief: OK, its paths generated (the job)
  await clickEl('.sk-sidebar-chevron');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  await clickEl('.sk-sidebar [data-action="log"]');
  await waitFor(`!document.querySelector('.sk-diag-panel').classList.contains('sk-hidden')`, 'the Diagnostic Log opens');
  const text = await logText();
  console.log(text.split('|').filter((l) => /\[dbg\/cam\]/.test(l)).join('\n'));
  assert.ok(/\[dbg\/cam\] relief sliced: block\.stl, \d+ triangles, 120 x 80 x 19 mm, \d+ levels, \d+ ms/.test(text), 'the slice line');
  assert.ok(/\[dbg\/cam\] job p\d+ posted: roughing \s*\S+ bit \S+ part \S+ sig \S+; \d+ in flight/.test(text), 'the posted line');
  assert.ok(/\[dbg\/cam\] job p\d+ answered in \d+ ms: roughing \s*\S+: \d+ cuts?/.test(text), 'the answered line');
  await evalJs(`document.querySelector('.sk-diag-body').scrollTop = 0`);
  await shot('live-phone-log.png');
  // the report, as the Copy Report button builds it
  const rep = await evalJs(`import('/packages/ui/diagnostic-log.js').then((m) => m.reportToText(m.buildCompactReportFor({ appId: 'shaper', getState: () => window.__designController.state })))`);
  const j = JSON.parse(rep), cam = j.sections && j.sections.cam;
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'live-phone-report-cam.json'), JSON.stringify(cam, null, 1));
  assert.ok(cam, 'the report has the cam section');
  assert.deepStrictEqual(cam.operations.map((o) => [o.type, o.on]), [['roughing', true]], 'its operation');
  assert.ok(cam.reliefs.length === 1 && cam.reliefs[0].file === 'block.stl' && cam.reliefs[0].levels.count > 1, 'the relief facts');
  assert.ok(cam.paths.outcomes.some((o) => o.outcome === 'ok' && o.ms >= 0), 'the worker outcomes');
  assert.strictEqual(cam.paths.port, 'worker', "the page's port is the worker");
  const camBytes = JSON.stringify(cam).length;
  assert.ok(camBytes < 6000, 'the cam section is small: ' + camBytes);
  const meshText = await evalJs(`import('/apps/shaper/src/shaper-doc.js').then((m) => m.captureShaperDoc().stl[0].mesh.slice(0, 80))`);
  assert.ok(!rep.includes(meshText), 'no mesh bytes in the report');
  await clickEl('.sk-diag-panel .sk-diag-btn-primary'); // the button itself: it says what it copied (a headless page may refuse the clipboard: then it says so)
  await sleep(400);
  console.log('status: ' + await evalJs(`document.querySelector('.sk-diag-status').textContent`));
  console.log(`report ${rep.length} bytes, cam section ${camBytes} bytes`);
  assert.deepStrictEqual(problems, [], 'no console error / page exception');
  console.log(`cam-logs-1135-live: ok (${net.blocked().length} non-local requests blocked)`);
} finally {
  await close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
