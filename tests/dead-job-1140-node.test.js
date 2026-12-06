// gate: exclusive
// tests/dead-job-1140-node.test.js — TASK 1140 (owner 2026-12-06 on his phone: a detailed relief, a Roughing generated and a Contour that took minutes; he DELETED the
// Contour, and the Simulation's 2D view stayed empty, "Waiting for 1 operation to finish", the animation greyed: "I deleted the contour.. why do you think there is
// one"). The paths worker runs jobs one at a time; a deleted operation's job kept it busy (its signature was even kept wanted: generatedSigs kept a deleted operation's
// last signature) and every job asked after it (the 2D view's export, the Roughing) waited behind it.
// THE RULE (apps/shaper/src/op-paths.js REPLACED): when the job the worker is RUNNING (it posts 'started', op-derive.js) is no longer wanted (its signature left the plan)
// and another job waits, the page replaces the worker (port.restart) and posts the waiting jobs to the new one under new ids; results kept, waiters kept.
//  A. a deleted Contour, running, nothing else waiting: no replacement (it may finish); an export asked: the worker is REPLACED, the export posted again and resolved
//     ONCE; the Roughing's finished result kept; the old worker's late answer (the Contour) is ignored (never filed); the log line.
//  B. the owner's words: a Roughing QUEUED behind the running Contour; the Contour deleted: the worker is replaced at once, the Roughing re-posted; "Waiting for 1
//     operation to finish" counts the Roughing only (an operation that exists and is wanted), the wait ends with the Roughing's answer, every waiter resolved once.
//  C. a dropped job that never STARTED (taken off the queue) never replaces the worker (the invariant: only 'started' says what runs).
//  D. the in-process ports: localPort({ async: true }).restart() delivers nothing more from the old server; the sync localPort never shows the page a running job.
//  E. the REAL worker (a node worker thread running apps/shaper/src/paths-worker.js, tests/helpers/node-paths-worker.js): a slow Contour (a 120 mm dome) deleted 1.5 s
//     into its run, then the 2D view's file asked for: it comes within BUDGET_MS (before 1140: after the whole Contour, ~21 s on the advisor's PC), never saying it waits.
import assert from 'node:assert/strict';
import { setDebugSink } from '#core/debug.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open } from './helpers/node-app.js';
import { createPathsServer } from '../apps/shaper/src/op-derive.js';
import { setPathsPort, localPort, pathsState, resultOf, generatingCount, idle } from '../apps/shaper/src/op-paths.js';
import { planMemberItems, pathsSigOf } from '../apps/shaper/src/cut-plan.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { exportWhenGenerated, exportFileOf } from '../apps/shaper/src/export-payload.js';
import { nodeWorkerPort } from './helpers/node-paths-worker.js';
import { addOnRelief } from './relief-op-1078.js';
import { rowMenuAction } from './helpers/prepare-open.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BUDGET_MS = 10000; // E: the 2D view's file after the deletion (the Contour alone runs ~21 s on the advisor's PC, the Roughing's re-derivation in a new worker ~2 s)

// a paths port whose worker the test drives: the page's server (op-derive.js); step() = the worker starts its next job (its 'started' reaches the page at once, its answer
// is HELD: the job is running), answer() = the held answers reach the page, in the worker's order (an old worker's too: late); restart() = a new server (the old one's
// queue gone, as a terminated worker's)
function heldPort() {
  const held = [];
  let server = null, turns = [], deliver = () => {}, restarts = 0;
  const make = () => { const t = []; turns = t; server = createPathsServer({ post: (m) => { if (m.type === 'started') deliver(structuredClone(m)); else held.push(structuredClone(m)); }, schedule: (fn) => t.push(fn) }); };
  make();
  return {
    kind: 'held', post: (m) => server.receive(structuredClone(m)), listen: (fn) => { deliver = fn; }, close() {},
    restart() { restarts++; make(); },
    step() { const t = turns; if (t.length) t.shift()(); },
    answer() { const list = held.splice(0); for (const a of list) deliver(a); return list.map((a) => a.id); },
    queued: () => server.queued(), restarts: () => restarts,
  };
}

V2_PLAN.clear();
SettingsManager.set('DOC_UNIT', 'mm');
const lines = [];
const since = (n) => lines.slice(n);
const count = (list, re) => list.filter((l) => re.test(l)).length;
let port = heldPort();
setPathsPort(port);
const app = await open({ host: 'shaper' });
try {
  setDebugSink(({ category, args }) => { if (category === 'cam') lines.push(String(args[0])); });
  app.modes.showMode('prepare');
  const st = app.state;
  const sigOf = (opId) => { const ctx = app.prepare.view().pathsContext(); return planMemberItems().filter((it) => it.opId === opId).map((it) => pathsSigOf(it.planKey, it.rec, ctx))[0]; };
  const settle = () => wait(5);
  app.stl.openFile(M.binaryStl(M.blockPocketHole()), 'block.stl');

  // ── A. a deleted Contour, running; then an export ──
  const rough = addOnRelief(app);
  port.step(); port.answer(); await settle();
  const roughSig = sigOf(rough.id), roughResult = resultOf(roughSig);
  ok(roughResult && roughResult.paths, 'A: the Roughing generated');
  let n0 = lines.length;
  const contour = addOnRelief(app, 'contour');
  const contourSig = sigOf(contour.id);
  port.step(); // the Contour's job STARTS (running: its answer held)
  eq([pathsState().inFlight.map((j) => j.op), port.queued()], [[contour.id], 0], 'A: the Contour runs, nothing queued');
  rowMenuAction(app, contour.id, 'ops-del');
  eq([generatingCount(), port.restarts()], [0, 0], 'A: deleted: its job is DROPPED (no longer wanted: generatedSigs keeps the plan\'s operations only); nothing else waits: no replacement');
  ok(count(since(n0), /^dropped 1 superseded job: p\d+; 0 in flight$/) === 1, 'A: the dropped line: ' + JSON.stringify(since(n0)));
  const said = [];
  let resolved = 0, rejected = 0, file = null;
  n0 = lines.length;
  const exporting = exportWhenGenerated(st, { preview: true, say: (t) => said.push(t) }).then((f) => { resolved++; file = f; }, () => { rejected++; });
  await settle();
  eq(port.restarts(), 1, 'A: an export asked behind the dead Contour: the worker is REPLACED');
  const replaced = since(n0).filter((l) => l.startsWith('worker replaced'));
  ok(replaced.length === 1 && new RegExp(`^worker replaced: job p\\d+ \\(contour ${contour.id}\\) was running and no longer wanted; 1 job re-posted$`).test(replaced[0]), 'A: the log line: ' + JSON.stringify(replaced));
  eq([port.queued(), said], [1, []], 'A: the export waits in the new worker; nothing is said (no operation is generating)');
  port.step(); port.answer(); await settle(); // the new worker: the export; then (held since) the old worker's Contour answer arrives LATE
  await exporting;
  eq([resolved, rejected, Boolean(file && file.svg)], [1, 0, true], 'A: the export resolved ONCE, never rejected');
  eq([resultOf(contourSig), resultOf(roughSig) === roughResult], [undefined, true], 'A: the old worker\'s late Contour answer is IGNORED (never filed); the Roughing\'s finished result is KEPT (the same object)');
  ok(count(since(n0), /^answer for unknown job p\d+ \(paths\): ignored$/) === 1, 'A: the late answer\'s line: ' + JSON.stringify(since(n0)));
  eq(count(since(n0), /^export x\d+ generated in/), 1, 'A: one export answer (no double answer)');
  const again = exportWhenGenerated(st, { preview: true });
  await settle(); port.step(); port.answer();
  eq(file.svg, (await again).svg, 'A: the file = the one the page makes now (a second export, same inputs)');

  // ── B. the owner's words: the Roughing QUEUED behind the running Contour, the Contour deleted ──
  rowMenuAction(app, rough.id, 'ops-del');
  port = heldPort(); setPathsPort(port); // a new page's worker: nothing generated yet
  const contour2 = addOnRelief(app, 'contour');
  port.step(); // the Contour runs
  const rough2 = addOnRelief(app); // the Roughing asked behind it
  eq([pathsState().inFlight.map((j) => j.op), port.queued()], [[contour2.id, rough2.id], 1], 'B: the Contour runs, the Roughing queued behind it');
  let idles = 0;
  idle().then(() => idles++);
  n0 = lines.length;
  rowMenuAction(app, contour2.id, 'ops-del');
  eq(port.restarts(), 1, 'B: the Contour deleted while the Roughing waits: the worker is REPLACED at once');
  ok(new RegExp(`^worker replaced: job p\\d+ \\(contour ${contour2.id}\\) was running and no longer wanted; 1 job re-posted$`).test(since(n0).find((l) => l.startsWith('worker replaced')) || ''), 'B: the log line: ' + JSON.stringify(since(n0)));
  eq([pathsState().inFlight.map((j) => j.op), port.queued()], [[rough2.id], 1], 'B: the Roughing (re-posted under a new id) is next in the new worker: it does not wait for the Contour');
  const said2 = [];
  let resolved2 = 0, rejected2 = 0, file2 = null;
  const exporting2 = exportWhenGenerated(st, { preview: true, say: (t) => said2.push(t) }).then((f) => { resolved2++; file2 = f; }, () => { rejected2++; });
  await settle();
  eq([said2, describeOperations(st).filter((o) => o.pending).map((o) => o.id)], [['Waiting for 1 operation to finish'], [rough2.id]], 'B: the words count the Roughing only (it exists and is wanted), never the deleted Contour');
  port.step(); port.answer(); await settle(); // the new worker's Roughing (and the old worker's Contour answer, late: ignored)
  eq([idles, Boolean(resultOf(sigOf(rough2.id))), resultOf(contourSig)], [1, true, undefined], 'B: the Roughing filed, the idle waiter resolved ONCE; the Contour never filed');
  port.step(); port.answer(); await settle(); // the export
  await exporting2;
  eq([resolved2, rejected2, Boolean(file2 && file2.svg), idles], [1, 0, true, 1], 'B: the 2D view\'s file resolved ONCE, never rejected');
  eq(count(since(n0), /^job p\d+ answered in \d+ ms: roughing /), 1, 'B: one Roughing answer (no double answer)');

  // ── C. a dropped job that never started (taken off the queue) never replaces the worker ──
  port = heldPort(); setPathsPort(port);
  const contour3 = addOnRelief(app, 'contour'); // the Roughing (never generated on this worker) and the Contour asked, in the list's order
  eq(pathsState().inFlight.map((j) => j.op), [rough2.id, contour3.id], 'C: the Roughing first, the Contour queued');
  port.step(); // the Roughing runs (wanted)
  n0 = lines.length;
  rowMenuAction(app, contour3.id, 'ops-del');
  eq([port.restarts(), port.queued(), pathsState().inFlight.map((j) => j.op)], [0, 0, [rough2.id]], 'C: the queued Contour dropped (taken off the queue); the RUNNING job is wanted: no replacement');
  port.answer(); await settle();
  eq([generatingCount(), Boolean(resultOf(sigOf(rough2.id))), count(since(n0), /unknown job|worker replaced/)], [0, true, 0], 'C: the Roughing answered as usual');

  // ── D. the in-process ports ──
  {
    const got = [];
    const lp = localPort({ async: true });
    lp.listen((m) => got.push(`${m.type} ${m.id}`));
    lp.post({ type: 'paths', id: 'j1', target: null, rec: null, state: { $ref: 'none' }, owned: [] });
    lp.restart(); // before its turn: the old server's job never runs, nothing of it is delivered
    lp.post({ type: 'paths', id: 'j2', target: null, rec: null, state: { $ref: 'none' }, owned: [] });
    await wait(20);
    eq(got, ['started j2', 'error j2'], 'D: localPort({ async: true }).restart(): only the new server\'s messages');
    const got2 = [];
    const sp = localPort();
    sp.listen((m) => got2.push(`${m.type} ${m.id}`));
    sp.post({ type: 'paths', id: 'k1', target: null, rec: null, state: { $ref: 'none' }, owned: [] });
    eq(got2, ['started k1', 'error k1'], 'D: the sync localPort: started AND answered inside the post (the page never sees a job running)');
  }

  // ── E. the REAL worker thread: a slow Contour deleted mid-run, then the 2D view's file ──
  setPathsPort(nodeWorkerPort());
  app.stl.openFile(M.binaryStl(M.dome(60, 48, 128)), 'dome.stl');
  addOnRelief(app); await idle();
  n0 = lines.length;
  const contour4 = addOnRelief(app, 'contour');
  await wait(1500); // the Contour runs (~21 s alone on the advisor's PC)
  rowMenuAction(app, contour4.id, 'ops-del');
  const said4 = [], t0 = performance.now();
  const file4 = await exportWhenGenerated(st, { preview: true, say: (t) => said4.push(t) });
  const took = Math.round(performance.now() - t0);
  console.log(`E: the 2D view's file came ${took} ms after the Contour was deleted (budget ${BUDGET_MS} ms); said ${JSON.stringify(said4)}`);
  for (const l of since(n0)) console.log('   cam: ' + l);
  ok(file4 && file4.svg && took < BUDGET_MS, `E: the file within the budget: ${took} ms`);
  eq(said4, [], 'E: it never says it waits for an operation');
  eq([count(since(n0), /^worker replaced: job p\d+ \(contour /), count(since(n0), /answered in \d+ ms: contour /)], [1, 0], 'E: the worker replaced; the Contour never answered');
} finally {
  setDebugSink(null);
  await app.close();
  setPathsPort(localPort());
}
console.log(`dead-job-1140-node: ok (${checks} checks)`);
