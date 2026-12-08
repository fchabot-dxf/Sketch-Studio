// tests/paths-worker-failed-1157-live.test.js — TASK 1157, in the real Shaper page, desktop 1280 x 800: the paths worker's script fails to LOAD (its request is refused, as the
// owner's phone lost a module fetch). Before: every job was posted to the dead worker for good, rows spun for good, nothing calculated until a reload. Now: the failed jobs end,
// no row spins, Prepare says plainly that the paths could not be worked out, the operations read out of date; the connection back, Recalculate makes a fresh worker and the
// paths come (the rows say what they cut), with no reload.
// Evidence: .evidence/1157/worker-failed-*.png
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.resolve('.evidence/1157');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const SRC = '/apps/shaper/src';
const cdp = await launchBrowser({ tag: '1157-worker-failed', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, send, ws, evalJs, waitFor, waitForApp, navigate, close } = cdp;
// no request leaves this machine; while `refuse` is on, the paths worker's script is refused
let refuse = true;
const blocked = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const local = /^(https?|wss?):[/][/](127[.]0[.]0[.]1|localhost)(:[0-9]+)?[/]/.test(request.url) || /^(data|blob|about|chrome|edge|devtools):/.test(request.url);
  if (!local) { blocked.push(request.url); send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return; }
  if (refuse && request.url.includes('/paths-worker.js')) send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' });
  else send('Fetch.continueRequest', { requestId });
});
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), Buffer.from(data, 'base64'));
  console.log('screenshot ' + path.join(EVIDENCE_DIR, name));
};
const look = () => evalJs(`Promise.all([import('${SRC}/op-paths.js'), import('${SRC}/operations.js')]).then(([paths, ops]) => ({
  generating: paths.generatingCount(), inFlight: paths.pathsState().inFlight.length,
  ops: ops.describeOperations(window.__designController.state).map((o) => ({ pending: !!o.pending, outOfDate: !!o.outOfDate })),
  spins: document.querySelectorAll('#prepare-ops .ops-row.is-generating').length,
  notice: document.getElementById('prepare-notice').hidden ? '' : document.getElementById('prepare-notice').textContent,
  rows: [...document.querySelectorAll('#prepare-ops .ops-row .ops-sub')].map((e) => e.textContent) }))`);
try {
  await resetBufferLive(cdp);
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000); await waitForApp('design-canvas'); await sleep(800);
  await evalJs(`Promise.all([import('/packages/core/loop-finder.js'), import('/tests/helpers/plan-v2.js')]).then(([L, C]) => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0;
    const rect = (name, x0, y0, x1, y1) => { [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(name + 'j' + i, { x, y })); for (let i = 0; i < 4; i++) st.shapes.push({ id: name + 's' + i, type: 'line', joints: [name + 'j' + i, name + 'j' + ((i + 1) % 4)] }); };
    rect('SB', 0, 0, 160, 100); rect('PK', 35, 35, 75, 65);
    const loops = L.findLoops(st);
    const loopKey = (shapeId) => 'loop:' + loops.find((l) => l.edges.includes(shapeId)).id;
    const rec = (cutType, cutDepth, toolDia) => ({ cutType, cutDepth, cutOffset: 0, toolDia, cutterShape: 'endmill', cutterAngle: 90 });
    C.V2_PLAN.use(st); C.V2_PLAN.setOrder([]); C.V2_PLAN.clear();
    C.V2_PLAN.set(loopKey('SBs0'), rec('stock', 19.05, 6.35));
    C.V2_PLAN.set(loopKey('PKs0'), rec('pocket', 6.35, 6.35));
    return true;
  })`);
  await evalJs(`document.querySelector('.sk-header-tab[data-tab="prepare"]').click()`);
  await waitFor(`!document.getElementById('view-prepare').hidden`, 'Prepare shows');
  // the worker's script is refused: the jobs end, nothing spins, it is said
  await waitFor(`import('${SRC}/op-paths.js').then((m) => m.pathsState().outcomes.some((o) => o.outcome === 'error'))`, 'the failed jobs have their outcome', 20000);
  await sleep(400);
  let s = await look();
  console.log('worker refused: ' + JSON.stringify(s));
  await shot('worker-failed-1-said.png');
  assert.deepStrictEqual([s.generating, s.inFlight, s.spins], [0, 0, 0], 'nothing in flight, no row spins');
  assert.ok(s.ops.length === 2 && s.ops.every((o) => !o.pending && o.outOfDate), 'both operations read out of date: ' + JSON.stringify(s.ops));
  assert.ok(/Could not work out the paths/.test(s.notice), 'Prepare says it plainly: ' + JSON.stringify(s.notice));
  // the connection is back: Recalculate makes a fresh worker, the paths come, no reload
  refuse = false;
  await evalJs(`document.getElementById('op-recalculate').click()`);
  await waitFor(`import('${SRC}/op-paths.js').then((m) => m.generatingCount() === 0 && m.pathsState().outcomes.some((o) => o.outcome === 'ok'))`, 'the paths made by the fresh worker', 30000);
  await sleep(500);
  s = await look();
  console.log('recalculated: ' + JSON.stringify(s));
  await shot('worker-failed-2-recalculated.png');
  assert.ok(s.ops.every((o) => !o.pending && !o.outOfDate) && s.spins === 0, 'the operations are generated, nothing spins: ' + JSON.stringify(s));
  assert.ok(s.rows.some((r) => /region/.test(r)), 'a row says what it cuts: ' + JSON.stringify(s.rows));
  console.log(`paths-worker-failed-1157-live: ok (${blocked.length} non-local requests blocked)`);
} finally { await close(); }
