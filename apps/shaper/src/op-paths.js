// apps/shaper/src/op-paths.js — TASK 817 (owner turns 2745-2748): the operations' GENERATED PATHS, on the main thread. Toolpaths are generated on OK, in the
// BACKGROUND (paths-worker.js, a module worker running op-derive.js: the same derivation code), while the page stays usable; the row of an operation that is
// generating shows a spinner; the views draw a result when it is there. This module is the one place that knows what has been generated:
//   * CONTENT-ADDRESSED: a result is filed under the signature of EVERYTHING its derivation reads (the target, the effective record with its levels / slope by their
//     content hash, the owned loops, the sketch geometry). A view asks for the signature of its inputs NOW, so it can only ever get the paths of exactly those inputs:
//     a stale result is never shown (an edit, a moved shape, an Undo change the signature), and coming back to earlier inputs (an Undo) finds their result again.
//   * ASKED BY READING: lookup() files a request for a signature it does not have (unless asked not to: a peek), so every reader of the plan (the list, Prepare's look,
//     the 3D Review, the notes) gets its paths generated without a list to keep; hold(opId) holds the requests of the OPEN operation (a reader names the operation it
//     reads for: its edits are not generated until OK, owner turn 2745; its Preview asks explicitly: request()).
//   * SUPERSEDED: retain(sigs) (the stage, after every change: the signatures the plan has now) drops the queued jobs of any other signature; a job already running
//     finishes and its result is filed by its signature (shown only if those inputs come back), UNLESS another job waits behind it (TASK 1140: see REPLACED).
//   * REPLACED (TASK 1140, owner 2026-12-06: a deleted Contour kept his worker busy for minutes, the 2D view and the animation waited behind it): the worker runs
//     jobs one at a time, in post order, and tells the page as each one STARTS (op-derive.js 'started'). When the job it is RUNNING is no longer wanted (dropped:
//     its signature left the plan: its operation deleted, its inputs changed) and another job waits (a wanted paths job, an export), the port is RESTARTED (a new
//     worker, port.restart()) and the waiting jobs are posted to it again under new ids with their inputs (the new server knows nothing). What was generated stays
//     (the cache, `generated`), the waiting callers keep their promises (an export resolves once, from the new worker); an answer of the old worker that still
//     arrives names an old id: ignored. setPathsPort is the other thing (another port: everything generated is forgotten).
//   * WAITED FOR: idle() resolves when nothing is generating (the export and the 3D Review wait for it: never a stale or partial file).
//   * OUT OF DATE (TASK S3 addition, owner turns 3046-3047, "Fusion style"): a plan ITEM (a membership, '<op id>|<geometry key>') remembers the signature it was last
//     generated for (`generated`). A reader names the item it reads: its inputs' result is there = up to date; never generated (a document opened, an import, a new
//     operation's first reading) = asked for, as before; the inputs it was asked for = still generating; ANY OTHER inputs (a Design edit, an operation's inputs changed
//     while it is closed) = OUT OF DATE: nothing is asked for (no job), its last result stays readable (staleOf: drawn faint), until recalculate() (the Recalculate
//     button, OK of its edit session) asks for its inputs now. A result already filed for the inputs now (an Undo back) is up to date at once. forget() = another
//     document (nothing of it was generated here: shaper-doc.js applyShaperDoc, an import). A read that names no item asks as before (see mayAsk).
// THE PORT (how jobs reach op-derive.js createPathsServer): the page sets a WORKER port (main.js); without one (the node test kit, the node tests) the in-process
// localPort serves every job at once, on a structured COPY of the job and of the answer, exactly what crossing to the worker does. Same server, same derivation.
import { createPathsServer, packRec, unpackResult, REF_FIELDS } from './op-derive.js';
import { arcSamplesOf } from '../../../packages/core/curve-kinds.js'; // the sketch's arcs sampled here (the page's SVG DOM) for the worker, which has none
import { dbg } from '#core/debug.js'; // TASK 1135: the generator's own lines in the shared Diagnostic Log (category 'cam')

// ── TASK 1135: what the generator is doing, for the Diagnostic Log and its report. ONE line per event (category 'cam', times from performance.now): a job POSTED, its
// ANSWER (ms, cuts, level facts) or ERROR, jobs DROPPED (superseded), the port REPLACED, the worker FAILED, an export POSTED / ANSWERED. The last JOB_OUTCOMES outcomes are
// kept for the report (pathsState). A job is described by what the page knows of it: its kind, its operation (the plan item '<op id>|<geometry key>' it was asked for), its
// record's type and bit, its signature's short form.
const cam = (line) => dbg.log('cam', line);
const JOB_OUTCOMES = 20;
const outcomes = [];
const noteOutcome = (o) => { outcomes.push(o); if (outcomes.length > JOB_OUTCOMES) outcomes.shift(); };
const shortSig = (sig) => String(sig).slice(0, 8);
const typeOf = (rec) => (rec && (rec.levelsOp || rec.cutType)) || '?';
const bitOf = (rec) => (rec && rec.toolDia != null ? rec.toolDia : null);
const opOf = (item) => (item && String(item).includes('|') ? String(item).split('|')[0] : null); // a plan item is '<op id>|<geometry key>'
const partOf = (t) => (t ? `${t.kind || '?'}${t.id != null ? ':' + String(t.id).slice(0, 24) : ''}` : '?'); // the target, short
const ms = (t0) => Math.round(performance.now() - t0);
const bytesOf = (r) => (r ? (typeof r.svg === 'string' ? r.svg.length : 0) + (Array.isArray(r.files) ? r.files.reduce((n, f) => n + (f && typeof f.svg === 'string' ? f.svg.length : 0), 0) : 0) : 0);

// FNV-1a of a string: the signatures (equal text = equal inputs)
function hashText(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36) + '.' + str.length.toString(36); }

/** The in-process port: the worker's server (op-derive.js) run here on structured copies of each message (`async`: answers come in a later turn, as from a worker).
 *  restart() (TASK 1140) models a worker replaced: a new server; the old one's turns and answers still pending are never run / delivered (a derivation already
 *  running cannot be stopped in-process: the sync port runs each job inside its post, so the page never sees one running). */
export function localPort({ async = false } = {}) {
  let deliver = () => {}, server = null, gen = 0;
  const later = (fn) => setTimeout(fn, 0);
  const make = () => {
    const mine = ++gen, live = (fn) => () => { if (mine === gen) fn(); };
    server = createPathsServer({ post: (m) => { const c = structuredClone(m), send = live(() => deliver(c)); if (async) later(send); else send(); }, schedule: async ? (fn) => later(live(fn)) : (fn) => fn() });
  };
  make();
  return { kind: async ? 'local-async' : 'local', post: (m) => server.receive(structuredClone(m)), listen: (fn) => { deliver = fn; }, restart: make, close() {} };
}
/** The page's port: a module Worker running paths-worker.js, made by `makeWorker()` (TASK 1140: called again by restart(): the running worker terminated, a new one
 *  started, the page's listeners on it).
 *  TASK 1157 (owner, phone: after a failed module fetch every row spun for good, 35 minutes, and the Simulation waited for it): a worker that FAILED is never kept.
 *  The worker says 'ready' once its script and its imports have loaded. It has FAILED when it raises an `error` event (its script or an import did not load), or when it
 *  is not ready within LOAD_MS (a load that hangs: 30 s, a module worker on a slow link fetches some twenty files; a failure that comes as an event is at once). A failed
 *  worker is terminated and the port's jobs all end with an error (`onFail`); the NEXT job is posted to a fresh worker (one per failure: no retry loop). If a worker
 *  fails before it was ever ready twice in a row the port is `broken`: it makes no more workers and posts nothing (op-paths.js fails the job at once) until restart()
 *  (Recalculate) tries again. */
export const LOAD_MS = 30000;
export function workerPort(makeWorker, { loadMs = LOAD_MS } = {}) {
  let worker = null, onAnswer = null, onFail = null, ready = false, timer = null, neverReady = 0, broken = false;
  const fail = (w, message) => {
    if (w !== worker) return; // (a worker already replaced)
    clearTimeout(timer); timer = null;
    worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = null;
    if (ready) neverReady = 0; else if (++neverReady >= 2) broken = true;
    onFail(message);
  };
  const wire = (w) => {
    w.onmessage = (e) => {
      if (w !== worker) return;
      if (!ready) { ready = true; neverReady = 0; clearTimeout(timer); timer = null; }
      if (e.data && e.data.type === 'ready') return;
      onAnswer(e.data);
    };
    w.onerror = (e) => { console.error('paths worker failed', e && e.message); fail(w, e && e.message ? e.message : 'the paths worker failed'); };
    timer = setTimeout(() => fail(w, `the paths worker did not load in ${Math.round(loadMs / 1000)} s`), loadMs);
  };
  const start = () => { ready = false; worker = makeWorker(); wire(worker); };
  return {
    kind: 'worker',
    get broken() { return broken; },
    post: (m) => { if (!worker && (broken || m.type === 'drop')) return; if (!worker) start(); worker.postMessage(m); }, // (nothing to drop on a worker that is gone; a given-up port makes none)
    listen: (fn, failFn) => { onAnswer = fn; onFail = failFn; start(); },
    restart: () => { clearTimeout(timer); timer = null; if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = null; } broken = false; neverReady = 0; start(); },
    close: () => { clearTimeout(timer); timer = null; if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); } worker = null; },
  };
}

let port = null;
const cache = new Map();     // sig -> { result } (result = op-derive.js deriveItem's { paths, levels }; + error: the derivation threw)
const inflight = new Map();  // sig -> job id (a paths job not answered yet)
const jobs = new Map();      // job id -> { kind, sig, msg, ids, resolve, reject, dropped }, in POST order (TASK 1140: the order the worker runs them in)
const listeners = new Set();
let current = new Set();     // the signatures the plan has now (retain): never evicted
const EXTRA = 48;            // results kept beyond the current ones (an Undo finds them)
let held = null, delivering = 0, nextId = 1, idleWaiters = [];
let running = null;          // TASK 1140: the id of the job the worker said it STARTED and has not answered yet

function usePort() {
  if (!port) setPathsPort(localPort());
  return port;
}
/** Set the port (main.js: a worker port; tests: a localPort({ async: true })). Everything generated so far is dropped (a new server knows nothing). */
export function setPathsPort(p) {
  if (port) port.close();
  cam(`port replaced: ${port ? port.kind : 'none'} -> ${p.kind}; ${jobs.size} job${jobs.size === 1 ? '' : 's'} dropped, ${cache.size} result${cache.size === 1 ? '' : 's'} forgotten`);
  port = p;
  cache.clear(); inflight.clear(); sent.clear(); lastUse.clear(); generated.clear(); running = null; // (TASK S3: nothing generated by this port yet)
  for (const j of jobs.values()) if (j.reject) j.reject(new Error('the paths port was replaced'));
  jobs.clear();
  port.listen(receive, failAll);
}

// ── the big inputs, sent once (op-derive.js packRec): a levels list / slope by identity, the sketch by its geometry signature, the encoding by its text ──
const valueIds = new WeakMap(); let refN = 0;
const refValues = new Map(); // id -> value (the main thread's own object; a result's records are given these back)
const sent = new Set();      // ids the port's server has
const refId = (v) => { let id = valueIds.get(v); if (!id) { id = 'v' + (++refN); valueIds.set(v, id); refValues.set(id, v); } return id; };
const refValue = (id) => { if (!refValues.has(id)) throw new Error(`paths: unknown input ${id}`); return refValues.get(id); };
function refsFor(ids) {
  const out = [];
  for (const id of ids) if (!sent.has(id)) { out.push([id, refValues.get(id)]); sent.add(id); }
  return out;
}
const recIds = (rec) => REF_FIELDS.map((f) => rec && rec[f] && typeof rec[f] === 'object' ? refId(rec[f]) : null).filter(Boolean);

// ── signatures ──
const CONTENT = new WeakMap(); // a levels list / slope (never mutated) -> its content hash, made once
const contentSig = (v) => { let h = CONTENT.get(v); if (!h) { h = hashText(typeof v.sig === 'string' ? v.sig : JSON.stringify(v)); CONTENT.set(v, h); } return h; }; // TASK 1138: a value that names what it is (`sig`: a relief mesh, stl-source.js reliefMeshOf) is signed by that, not by its megabytes
const recSigText = (rec) => JSON.stringify(rec, (k, v) => (REF_FIELDS.includes(k) && v && typeof v === 'object' ? { content: contentSig(v) } : v));
/** The geometry signature of a solved sketch: what a derivation reads of it (its joints, shapes, constraints: #core findLoops merges coincident joints, and combined
 *  profiles). */
export function geometrySig(state) {
  return hashText(JSON.stringify([[...(state.joints || new Map()).entries()], state.shapes || [], state.constraints || [], state.profiles || []]));
}
/** The sketch as a job carries it (a copy is made where it crosses): joints, shapes, constraints, profiles, filed under its geometry signature, and its arcs
 *  sampled HERE (#core curve-kinds arcSamplesOf: the browser's SVG path API on the page; the worker derives with exactly these points, withArcSamples). */
function sketchRef(ctx) {
  const id = 's:' + ctx.geomSig;
  if (!refValues.has(id)) refValues.set(id, { joints: new Map(ctx.state.joints), shapes: [...(ctx.state.shapes || [])], profiles: [...(ctx.state.profiles || [])], constraints: [...(ctx.state.constraints || [])], arcSamples: arcSamplesOf(ctx.state) }); // plain arrays (the sketch's shapes array carries its own push)
  return id;
}
/** A reading context: ONE pass over the plan (the geometry signature and the owned loops are worked out once). `owned` = the plan's owned loop ids (a Set). */
export function pathsContext(state, { loops, loopPolys, owned }) {
  return { state, loops, loopPolys, owned, ownedSig: [...owned].sort().join(' '), geomSig: geometrySig(state) };
}
/** The signature of one plan item's derivation: `target` + `rec` = the EFFECTIVE record (cut-plan.js resolveEntry + effectiveCutRecord). */
export const pathsSig = (ctx, target, rec) => hashText(JSON.stringify([target, recSigText(rec), ctx.ownedSig, ctx.geomSig]));

// the inputs the worker keeps are bounded: the sketches of the last KEEP_SKETCHES geometries and the last KEEP_INPUTS other inputs (levels lists, slopes, the
// encoding) it was sent, never one a job still waiting names; the others are forgotten on both sides (sent again when a job needs them again)
const KEEP_SKETCHES = 4, KEEP_INPUTS = 24;
const lastUse = new Map(); let useN = 0;
function staleRefs() {
  const busy = new Set();
  for (const j of jobs.values()) for (const id of j.ids || []) busy.add(id);
  const out = [];
  for (const [sketch, cap] of [[true, KEEP_SKETCHES], [false, KEEP_INPUTS]]) {
    const mine = [...sent].filter((id) => id.startsWith('s:') === sketch).sort((a, b) => lastUse.get(a) - lastUse.get(b));
    let n = mine.length;
    for (const id of mine) { if (n <= cap) break; if (busy.has(id)) continue; out.push(id); n--; }
  }
  for (const id of out) forgetRef(id);
  return out;
}
function forgetRef(id) { sent.delete(id); lastUse.delete(id); const v = refValues.get(id); if (id.startsWith('v') && v) valueIds.delete(v); refValues.delete(id); }
function post(msg, ids) {
  const p = usePort();
  if (p.broken) { const id = msg.id; queueMicrotask(() => { if (jobs.has(id)) failAll('the paths worker did not load'); }); return; } // TASK 1157: given up (workerPort): the job ends at once, and says so
  const refs = refsFor(ids);
  for (const id of ids) lastUse.set(id, ++useN);
  const forget = staleRefs();
  p.post({ ...msg, ...(refs.length ? { refs } : {}), ...(forget.length ? { forget } : {}) });
  replaceDeadWorker(); // TASK 1140: a job now waits: behind a running job nobody wants?
}

// ── TASK 1140: the worker REPLACED when the job it runs is no longer wanted and another waits (see the header) ──
// THE INVARIANT it reads: the worker runs the jobs one at a time in post order (`jobs` keeps that order) and posts 'started' as each begins, then its answer; a
// 'drop' takes queued jobs off its queue (never answered, never started). So 'started' for job J means every job posted before J has been answered or taken off
// the queue, and `running` (J until its answer) is exactly the job the worker is busy with.
function started(id) {
  if (!jobs.has(id)) { cam(`started for unknown job ${id}: ignored`); return; } // (a replaced worker's)
  for (const [k, j] of [...jobs]) { if (k === id) break; if (j.dropped) jobs.delete(k); } // dropped before they started: taken off the queue, never answered
  running = id;
  replaceDeadWorker();
}
function replaceDeadWorker() {
  const dead = running && jobs.get(running);
  if (!dead || !dead.dropped) return;
  const waiting = [...jobs].filter(([, j]) => !j.dropped);
  if (!waiting.length) return;
  const was = running;
  running = null;
  port.restart();
  jobs.clear();
  const busy = new Set(waiting.flatMap(([, j]) => j.ids));
  for (const id of [...sent]) { sent.delete(id); if (!busy.has(id)) forgetRef(id); } // the new server has none of them; the ones no waiting job names are forgotten here too
  const again = waiting.map(([, j]) => { const id = (j.kind === 'paths' ? 'p' : j.kind === 'carve' ? 'c' : 'x') + (nextId++); jobs.set(id, j); if (j.kind === 'paths') inflight.set(j.sig, id); return [id, j]; });
  cam(`worker replaced: job ${was} (${dead.type} ${dead.op || dead.part}) was running and no longer wanted; ${again.length} job${again.length === 1 ? '' : 's'} re-posted`);
  for (const [id, j] of again) post({ ...j.msg, id }, j.ids);
}
function want(sig, ctx, target, rec, item = null, opId = null) {
  if (cache.has(sig) || inflight.has(sig)) return;
  usePort(); // (made before the job is filed: a new port starts from nothing)
  const id = 'p' + (nextId++);
  const sid = sketchRef(ctx), ids = [sid, ...recIds(rec)];
  inflight.set(sig, id);
  const msg = { type: 'paths', target, rec: packRec(rec, refId), state: { $ref: sid }, owned: [...ctx.owned] }; // (TASK 1140: kept: posted again to a new worker)
  jobs.set(id, { kind: 'paths', sig, msg, ids, t0: performance.now(), op: opId || opOf(item), type: typeOf(rec), part: partOf(target) });
  cam(`job ${id} posted: ${typeOf(rec)} ${opId || opOf(item) || '-'} bit ${bitOf(rec) ?? '-'} part ${partOf(target)} sig ${shortSig(sig)}; ${inflight.size} in flight`);
  post({ ...msg, id }, ids);
}
function file(sig, entry) {
  cache.delete(sig); cache.set(sig, entry);
  let extra = 0;
  for (const k of cache.keys()) if (!current.has(k)) extra++;
  for (const k of [...cache.keys()]) { if (extra <= EXTRA) break; if (!current.has(k) && k !== sig) { cache.delete(k); extra--; } }
}
// TASK 1157: the WORKER failed (it did not load / died): every job it held ends with an outcome, none stays in flight. A paths job's item is OUT OF DATE (TASK S3: nothing
// is asked for until Recalculate; the result is not filed: a worker failure says nothing about the derivation), an export job rejects. Then the page is told (onFailure).
const FAILED = 'worker-failed:'; // an item's last signature when its worker failed: never equal to a signature, so the item reads OUT OF DATE
const failureListeners = new Set();
function failAll(message) {
  const n = jobs.size;
  dbg.error('cam', `paths worker failed: ${message}; ${n} job${n === 1 ? '' : 's'} failed`);
  running = null;
  for (const [id, j] of [...jobs]) {
    jobs.delete(id);
    const took = ms(j.t0);
    if (j.kind === 'paths') {
      if (inflight.get(j.sig) === id) inflight.delete(j.sig);
      for (const [item, s] of [...generated]) if (s === j.sig) generated.set(item, FAILED + s);
      cam(`job ${id} FAILED after ${took} ms: ${j.type} ${j.op || j.part}: ${message}`);
      noteOutcome({ id, kind: 'paths', op: j.op, type: j.type, ms: took, outcome: 'error', message: String(message) });
    } else {
      cam(`export ${id} FAILED after ${took} ms: ${message}`);
      noteOutcome({ id, kind: 'export', ms: took, outcome: 'error', message: String(message) });
      j.reject(new Error(message));
    }
  }
  inflight.clear(); // (a paths job answered by nobody: none left)
  sent.clear(); // the fresh worker knows none of the inputs the failed one was sent (they are sent again with the next job)
  if (idleWaiters.length) { const w = idleWaiters; idleWaiters = []; for (const f of w) f(); }
  for (const fn of [...failureListeners]) fn(message);
  if (!delivering) for (const fn of [...listeners]) fn();
}
/** TASK 1157: fn(message) when the paths worker failed (its jobs ended: their operations read out of date, Recalculate asks again with a fresh worker). Returns the unsubscribe. */
export function onFailure(fn) { failureListeners.add(fn); return () => failureListeners.delete(fn); }
function receive(msg) {
  if (msg.type === 'started') { started(msg.id); return; }
  if (running === msg.id) running = null;
  const j = jobs.get(msg.id);
  jobs.delete(msg.id);
  if (!j) { cam(`answer for unknown job ${msg.id} (${msg.type}): ignored`); return; }
  const took = ms(j.t0), what = j.kind === 'paths' ? `${j.type} ${j.op || j.part}` : 'export';
  if (j.kind === 'paths') {
    if (msg.type === 'error') {
      console.error(`generating paths failed: ${msg.message}`, msg.stack || '');
      cam(`job ${msg.id} ERROR after ${took} ms: ${what}: ${msg.message}`);
      noteOutcome({ id: msg.id, kind: 'paths', op: j.op, type: j.type, ms: took, outcome: 'error', message: String(msg.message) });
      file(j.sig, { result: { paths: null, levels: null, error: msg.message } });
    } else {
      const result = unpackResult(msg.result, refValue), cuts = result.paths ? result.paths.cuts.length : 0, lv = result.levels;
      cam(`job ${msg.id} answered in ${took} ms: ${what}: ${cuts} cut${cuts === 1 ? '' : 's'}${lv ? `, levels ${lv.bandEmpty ? 'band empty' : 'ok'}${lv.thin ? `, ${lv.thin} thin` : ''}${lv.roughingError ? `, ${lv.roughingError}` : ''}` : ''}`);
      noteOutcome({ id: msg.id, kind: 'paths', op: j.op, type: j.type, ms: took, outcome: 'ok', cuts });
      file(j.sig, { result });
    }
    if (inflight.get(j.sig) === msg.id) inflight.delete(j.sig);
  } else if (msg.type === 'error') {
    cam(`${j.kind} ${msg.id} ERROR after ${took} ms: ${msg.message}`);
    noteOutcome({ id: msg.id, kind: j.kind, ms: took, outcome: 'error', message: String(msg.message) });
    j.reject(new Error(msg.message));
  } else if (j.kind === 'carve') { // TASK 1146: the 3D Review's grid
    cam(`carve ${msg.id} answered in ${took} ms (carving ${Math.round(msg.result.carveMs)} ms, its steps ${Math.round(msg.result.stepsMs)} ms): ${msg.result.nx} x ${msg.result.ny} cells`);
    noteOutcome({ id: msg.id, kind: 'carve', ms: took, carveMs: Math.round(msg.result.carveMs), outcome: 'ok', cells: msg.result.nx * msg.result.ny });
    j.resolve(msg.result);
  } else {
    const files = Array.isArray(msg.result && msg.result.files) ? msg.result.files.length : 1;
    cam(`export ${msg.id} generated in ${took} ms: ${files} file${files === 1 ? '' : 's'}, ${bytesOf(msg.result)} bytes`);
    noteOutcome({ id: msg.id, kind: 'export', ms: took, outcome: 'ok', files, bytes: bytesOf(msg.result) });
    j.resolve(msg.result);
  }
  if (!inflight.size && idleWaiters.length) { const w = idleWaiters; idleWaiters = []; for (const f of w) f(); }
  if (!delivering && j.kind === 'paths') for (const fn of [...listeners]) fn();
}

/**
 * lookup(ctx, target, rec, { request = true }) — the generated derivation of one plan item for exactly these inputs: { paths, levels } (op-derive.js deriveItem,
 * copied across; paths null when the target derives to nothing, both null when the derivation failed: told on the console), or UNDEFINED while it is not there
 * (generating; or not asked for: a peek, a pause).
 * A miss files the request (unless `request` is false, or `opId` = the operation held: open); the in-process port answers at once, so the node tests read it here.
 */
export function lookup(ctx, target, rec, { request = true, opId = null, item = null } = {}) {
  const sig = pathsSig(ctx, target, rec);
  let hit = cache.get(sig);
  if (hit && item && !(held && opId === held)) fileAsked(item, sig); // TASK S3: up to date (an Undo back to generated inputs too)
  if (!hit && request && !(held && opId === held) && mayAsk(item, sig)) { delivering++; try { want(sig, ctx, target, rec, item, opId); } finally { delivering--; } hit = cache.get(sig); }
  if (!hit) return undefined;
  cache.delete(sig); cache.set(sig, hit); // most recently used
  return hit.result;
}
// ── TASK S3: OUT OF DATE (see the header) ──
const generated = new Map(); // item id -> the signature it was last generated (asked) for
const fileAsked = (item, sig) => { generated.set(item, sig); };
// may a read of `item` ask for `sig`? Never generated: yes, and it is filed as asked for; asked for these inputs: yes; else: out of date. A read that names no item
// (the 3D Review's items and notes: read after the Export step's wait, whenGenerated, which waits while a ticked operation is out of date) asks as before.
function mayAsk(item, sig) {
  if (!item) return true;
  const last = generated.get(item);
  if (last === undefined) { fileAsked(item, sig); return true; }
  return last === sig;
}
const outOfDateSig = (sig, item) => { const last = generated.get(item); return last !== undefined && last !== sig && !cache.has(sig); };
/** TASK S3: a Design edit renamed shapes' keys (cut-plan.js followDesign: Map(old key -> new key | [keys], a shape split in pieces)): each membership under its new key is
 *  what it was under the old one (generated for the old inputs: out of date, its last paths drawn faint), never a new, never-generated one. */
export function followRenames(rename) {
  for (const [item, sig] of [...generated]) {
    const i = item.indexOf('|'), key = item.slice(i + 1);
    if (!rename.has(key)) continue;
    for (const k of [].concat(rename.get(key))) { const moved = item.slice(0, i + 1) + k; if (!generated.has(moved)) generated.set(moved, sig); }
  }
}
/** TASK S3: whether `item` is OUT OF DATE for these inputs: it was generated for other inputs and these have no result (the open operation, held, never is). */
export function isOutOfDate(ctx, target, rec, item, opId = null) {
  if (held && opId === held) return false;
  return outOfDateSig(pathsSig(ctx, target, rec), item);
}
/** TASK S3: whether `item` is up to date for these inputs (their result is there, or they are what it was last asked for). */
export function isUpToDate(ctx, target, rec, item) {
  const sig = pathsSig(ctx, target, rec);
  return cache.has(sig) || generated.get(item) === sig;
}
/** TASK S3: the signature an out-of-date item was last generated for (its paths are drawn faint: resultOf), or null. */
export function staleOf(item) { return generated.get(item) || null; }
/** TASK S3: RECALCULATE: ask for these items' inputs now ([{ item, target, rec }]: the Recalculate button, OK of an edit session); returns their signatures. */
export function recalculate(ctx, items) {
  const sigs = [];
  if (port && port.broken) port.restart(); // TASK 1157: Recalculate tries the worker again
  delivering++;
  try { for (const { item, target, rec } of items) { const sig = pathsSig(ctx, target, rec); sigs.push(sig); fileAsked(item, sig); want(sig, ctx, target, rec, item); } } finally { delivering--; }
  for (const fn of [...recalcListeners]) fn();
  return sigs;
}
const recalcListeners = new Set();
/** TASK S3: fn() after every recalculate() (the Export step's wait for out-of-date operations goes on). Returns the unsubscribe. */
export function onRecalculate(fn) { recalcListeners.add(fn); return () => recalcListeners.delete(fn); }
/** TASK S3: another document: nothing of it has been generated here (opening it generates it, as before). */
export function forget() { generated.clear(); }
/** TASK S3: the signatures these plan items were last generated for (kept: an out-of-date item's last paths are drawn faint). TASK 1140: the plan's items only (`items` =
 *  their ids): a deleted operation's last signature is no longer wanted, its job is dropped (it kept the worker busy for minutes). */
export const generatedSigs = (items) => [...new Set(items.map((it) => generated.get(it)).filter((s) => s !== undefined))];
/** Ask for these items even for the operation held (an open operation's Preview, TASK 817 addendum): [{ target, rec }]; returns their signatures. */
export function request(ctx, items) {
  const sigs = [];
  delivering++;
  try { for (const { target, rec } of items) { const sig = pathsSig(ctx, target, rec); sigs.push(sig); want(sig, ctx, target, rec); } } finally { delivering--; }
  return sigs;
}
/** Hold the requests read for this operation (it is open: its edits are generated on OK or by its Preview), or none (null). */
export function hold(opId) { held = opId || null; }
/** The signatures the plan has now: the queued jobs of any other signature are dropped (superseded: the last change wins), and these results are never evicted. */
export function retain(sigs) {
  current = new Set(sigs);
  const drop = [];
  for (const [sig, id] of [...inflight]) if (!current.has(sig)) { inflight.delete(sig); drop.push(id); }
  if (drop.length) {
    cam(`dropped ${drop.length} superseded job${drop.length === 1 ? '' : 's'}: ${drop.join(' ')}; ${inflight.size} in flight`);
    for (const id of drop) { const j = jobs.get(id); if (j) j.dropped = true; noteOutcome({ id, kind: 'paths', op: j ? j.op : null, type: j ? j.type : null, ms: j ? ms(j.t0) : null, outcome: 'dropped' }); }
    usePort().post({ type: 'drop', ids: drop });
    replaceDeadWorker(); // TASK 1140: the running job may be one of them
  }
  if (!inflight.size && idleWaiters.length) { const w = idleWaiters; idleWaiters = []; for (const f of w) f(); }
}
/** The result filed under this signature (a peek: nothing is asked for), or undefined. */
export function resultOf(sig) { const hit = cache.get(sig); return hit ? hit.result : undefined; }
/** Whether this signature is being generated / has a result. */
export const isGenerating = (sig) => inflight.has(sig);
export const hasResult = (sig) => cache.has(sig);
/** How many plan items are being generated now. */
export const generatingCount = () => inflight.size;
/** Resolves when nothing is being generated. */
export function idle() { return inflight.size ? new Promise((res) => idleWaiters.push(res)) : Promise.resolve(); }
/** Told after each result that arrives LATER (from the worker): the views redraw. Returns the unsubscribe. */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** TASK 817: the Shaper file made in the background (op-derive.js svgOf + bitCentrePaths with `preview`): `args` = { state, entries, frame, encoding, docUnit, preview }
 *  (the sketch as svgOf takes it). Resolves { svg, bitPaths }. Queued after the paths jobs already asked for (the worker's memo caches are warm from them). */
export function exportJob({ state, entries, frame = null, encoding, docUnit, preview = false, split = null }) { // TASK 888: `split` = the chunk files' plan (op-derive.js exportFilesOf)
  const ctx = { state, geomSig: geometrySig(state) };
  const sid = sketchRef(ctx), eid = 'e:' + hashText(JSON.stringify(encoding));
  if (!refValues.has(eid)) refValues.set(eid, encoding);
  const packEntries = (list) => list.map((e) => ({ ...e, rec: packRec(e.rec, refId) }));
  const ids = [sid, eid, ...entries.flatMap((e) => recIds(e.rec)), ...(frame || []).flatMap((e) => recIds(e.rec))];
  const id = 'x' + (nextId++);
  usePort();
  return new Promise((resolve, reject) => {
    const msg = { type: 'export', args: { state: { $ref: sid }, encoding: { $ref: eid }, entries: packEntries(entries), frame: frame ? packEntries(frame) : null, docUnit, preview, split } };
    jobs.set(id, { kind: 'export', msg, resolve, reject, ids, t0: performance.now() });
    cam(`export ${id} posted: ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}${preview ? ', preview' : ''}${split ? ', split' : ''}; ${inflight.size} paths in flight`);
    post({ ...msg, id }, ids);
  });
}

/**
 * TASK 1146 (advisor round 3): THE 3D REVIEW'S CARVE in the background (op-derive.js 'carve': #core relief-model carveRelief on the worker, or on the in-process port:
 * the same code), so the page never waits on it. `args` = a build's job (#core relief-model buildRelief's `carve`, plain data: copied across). Resolves the carved
 * grid's parts (#core heightmap-carve gridParts; carvedGrid makes the grid of them), or NULL when a later carve SUPERSEDED it: posting a carve drops the carve jobs
 * still waiting (taken off the worker's queue) and, when the one the worker is running is no longer wanted, the worker is replaced (TASK 1140: replaceDeadWorker,
 * the new carve waits behind it).
 */
export function carveJob(args) {
  usePort();
  const drop = [];
  for (const [id, j] of jobs) if (j.kind === 'carve' && !j.dropped) { j.dropped = true; drop.push(id); j.resolve(null); noteOutcome({ id, kind: 'carve', ms: ms(j.t0), outcome: 'dropped' }); }
  if (drop.length) { cam(`carve superseded: ${drop.join(' ')}`); port.post({ type: 'drop', ids: drop }); }
  const id = 'c' + (nextId++);
  return new Promise((resolve, reject) => {
    const msg = { type: 'carve', args };
    jobs.set(id, { kind: 'carve', msg, resolve, reject, ids: [], t0: performance.now() });
    cam(`carve ${id} posted: ${args.plans.length} plan${args.plans.length === 1 ? '' : 's'}`);
    post({ ...msg, id }, []);
  });
}

/** TASK 1135: the generator's state NOW, for the Diagnostic report (cam-report.js): the jobs in flight (their place in the queue, how long ago each was posted), the
 *  results kept, the last JOB_OUTCOMES outcomes with their ms. Jobs are asked for in order and the worker runs them one at a time in that order. */
export function pathsState() {
  const flight = [...inflight.values()].map((id, i) => { const j = jobs.get(id); return { id, queue: i + 1, op: j ? j.op : null, type: j ? j.type : null, part: j ? j.part : null, postedAgoMs: j ? ms(j.t0) : null }; });
  const exporting = [...jobs].filter(([, j]) => j.kind === 'export' || j.kind === 'carve').map(([id, j]) => ({ id, kind: j.kind, postedAgoMs: ms(j.t0) }));
  return { port: port ? port.kind : null, inFlight: [...flight, ...exporting], cacheSize: cache.size, held, outcomes: outcomes.map((o) => ({ ...o })) };
}
