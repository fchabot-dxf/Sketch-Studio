// tests/paths-worker-failed-1157-node.test.js — TASK 1157 (owner, phone: one module fetch failed, the paths worker with it; every row spun for good, an export waited 35
// minutes, the Simulation said "Waiting for 1 operation to finish"; "I edit the path to be valid but it won't calculate either, but a refresh loads"): the page kept posting
// jobs to a worker that would never answer. Now (op-paths.js workerPort / failAll):
//  1. a worker that raises `error` is discarded (terminated); every job it held ENDS (none stays in flight), its operation reads OUT OF DATE (the row's mark: Recalculate
//     asks again), no row spins, the page is told once (onFailure: Prepare's one-line notice, said plainly); a worker failure is no derivation result: nothing is filed;
//  2. Recalculate goes to a FRESH worker (one per failure) and the paths come; no spinner after;
//  3. a worker that never says 'ready' within the bound fails the same way (LOAD_MS; here 40 ms); the next job goes to one fresh worker;
//  4. a worker that fails twice before it was ever ready: the port is given up (no third worker, no retry loop), a job ends at once and says so; restart() (Recalculate) tries again;
//  5. an export job waiting on a failed worker rejects (it never waits for good).
// Fails on main: the failed worker stays the port's worker, its jobs get an error result filed for good, the next jobs are never answered.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { createPathsServer } from '../apps/shaper/src/op-derive.js';
import { setPathsPort, localPort, workerPort, onFailure, generatingCount, pathsState, exportJob } from '../apps/shaper/src/op-paths.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { remakeAs } from './helpers/prepare-open.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a Worker the test scripts: mode 'ok' (says ready, serves jobs with the page's server), 'error' (raises an error event), 'silent' (never ready, never answers)
const made = [];
let modes = [];
function fakeWorker() {
  const mode = modes.shift() || 'ok';
  const w = { mode, terminated: false, onmessage: null, onerror: null, server: null };
  made.push(w);
  const say = (data) => { if (!w.terminated && w.onmessage) w.onmessage({ data: structuredClone(data) }); };
  w.postMessage = (m) => { if (w.server) w.server.receive(structuredClone(m)); };
  w.terminate = () => { w.terminated = true; };
  if (mode === 'ok') { w.server = createPathsServer({ post: (m) => setTimeout(() => say(m), 0), schedule: (fn) => setTimeout(fn, 0) }); setTimeout(() => say({ type: 'ready' }), 0); }
  if (mode === 'error') setTimeout(() => { if (!w.terminated && w.onerror) w.onerror({ message: '' }); }, 5);
  return w;
}
const newPort = (...m) => { made.length = 0; modes = m; setPathsPort(workerPort(fakeWorker, { loadMs: 40 })); };

const failures = [];
const off = onFailure((m) => failures.push(m));
const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document;
  [[0, 0], [60, 0], [60, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  app.modes.showMode('prepare');
  const pc = doc.getElementById('prepare-canvas'), p = worldToScreen(pc, { x: 0, y: 20 });
  const row = () => doc.querySelector('#prepare-ops .ops-row');
  const opState = () => describeOperations(st).map((o) => [Boolean(o.pending), Boolean(o.outOfDate)]);
  const notice = () => doc.getElementById('prepare-notice');
  const askExport = () => exportJob({ state: st, entries: [], encoding: { type: 'none' }, docUnit: 'mm' }).then(() => 'answered', (e) => e.message);

  // 1. the first worker fails when the first job is asked for
  newPort('error', 'ok');
  app.click(Math.round(p.x), Math.round(p.y), { target: pc });
  remakeAs(app, 'pocket'); app.press(doc.querySelector('.cut-ok')); // the operation's paths are asked for
  eq(generatingCount(), 1, '1: the job is in flight');
  await wait(60);
  eq([generatingCount(), pathsState().inFlight.length], [0, 0], '1: the worker failed: nothing stays in flight');
  eq(failures.length, 1, '1: the page was told once');
  eq(opState(), [[false, true]], '1: the operation reads OUT OF DATE (not pending: nothing is generating it)');
  ok(row() && !row().classList.contains('is-generating'), '1: no row spins');
  ok(!notice().hidden && /Could not work out the paths/.test(notice().textContent), `1: Prepare says it plainly (${notice().textContent})`);
  ok(pathsState().outcomes.some((o) => o.outcome === 'error' && /paths worker failed/.test(o.message)), '1: the job has its outcome (error)');
  ok(made[0].terminated, '1: the failed worker was terminated (never kept)');

  // 2. Recalculate: a FRESH worker, the paths come
  app.prepare.recalculate();
  eq(opState(), [[true, false]], '2: Recalculate asked again: generating');
  await wait(60);
  eq([made.length, opState()], [2, [[false, false]]], '2: ONE fresh worker; the paths are there');
  ok(pathsState().outcomes.some((o) => o.outcome === 'ok' && o.cuts > 0), '2: the fresh worker job answered with cuts (an answer, not an error)');
  ok(!row().classList.contains('is-generating'), '2: no spinner');

  // 5. an export asked for while a worker fails rejects
  newPort('error');
  eq(await askExport(), 'the paths worker failed', '5: the export ends with the failure');
  eq(generatingCount(), 0, '5: nothing in flight');

  // 4 (op-paths). two workers that fail before they were ever ready: given up, the job ends at once
  newPort('error', 'error', 'ok');
  const r1 = askExport(); await wait(30);
  const r2 = askExport(); await wait(30);
  eq([await r1, await r2, made.length], ['the paths worker failed', 'the paths worker failed', 2], '4: two workers made, both failed before they were ever ready');
  eq([await askExport(), made.length, generatingCount()], ['the paths worker did not load', 2, 0], '4: given up: no third worker, the job ends at once, nothing in flight');
} finally { off(); await app.close(); setPathsPort(localPort()); }

// 3. + 4. the port alone
{
  made.length = 0; modes = ['silent', 'ok'];
  const fails = [], port = workerPort(fakeWorker, { loadMs: 40 });
  port.listen(() => {}, (m) => fails.push(m));
  await wait(80);
  eq([fails.length, /did not load/.test(fails[0]), made[0].terminated, port.broken], [1, true, true, false], '3: never ready within the bound: failed, terminated, not given up (once)');
  port.post({ type: 'paths' });
  eq([made.length, made[1].mode], [2, 'ok'], '3: the next job goes to ONE fresh worker');
  port.close();
  made.length = 0; modes = ['error', 'error', 'ok'];
  const f2 = [], p2 = workerPort(fakeWorker, { loadMs: 40 });
  p2.listen(() => {}, (m) => f2.push(m)); await wait(20);
  p2.post({ type: 'paths' }); await wait(20);
  eq([f2.length, p2.broken, made.length], [2, true, 2], '4: failed twice before ready: given up');
  p2.post({ type: 'paths' });
  eq(made.length, 2, '4: a given-up port makes no worker');
  p2.restart();
  eq([p2.broken, made.length, made[2].mode], [false, 3, 'ok'], '4: restart() (Recalculate): a fresh worker');
  p2.close();
}
console.log(`paths-worker-failed-1157-node: ${checks} checks passed`);
