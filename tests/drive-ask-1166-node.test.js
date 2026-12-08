// tests/drive-ask-1166-node.test.js — TASK 1166: when another device changed a Drive design this device has an unsaved edit of, the store ASKS (Overwrite with my
// version / Keep both / Open the other version) instead of silently keeping a conflicted copy. FAKE Drive only (tests/harness/fake-drive.js, no Google call), fake clock
// and timers. Cases: 1 ask, nothing written until the answer; 2 a second conflict while asking = ONE question; 3 Overwrite = one write over Drive; 4 Keep both = the copy,
// later saves go on into it without asking; 5 Open the other version (buffer) = copy + Drive's version, a fresh undo history; 6 the times in the question; 7 two questions
// at once: the second answer is applied against the NEW version (asked again); 8 rename / move on one device is no conflict; 9 deleted on one device, edited on the other
// = the plain notice; 10 a recovered shadow of a design that is not open names it; 11 refresh and return-to-page: same / newer-clean / newer-dirty, no write when clean;
// 12 the same design in two tabs of one device.
import assert from 'node:assert';
import { createFakeDrive } from './harness/fake-drive.js';
import { createDriveAdapter } from '../packages/ui/cloud/drive-adapter.js';
import { createRouterAdapter } from '../packages/ui/cloud/router-adapter.js';
import { createProjectStore, createMemoryAdapter, emptyDocument } from '../packages/ui/project-store.js';
import { createDocumentBuffer } from '../packages/ui/document-buffer.js';
import { parseProjectFile } from '../packages/ui/project-file.js';

let clock = Date.UTC(2026, 11, 8, 9, 0, 0);
let timers = []; let seq = 0;
const setTimer = (fn, ms) => { const t = { fn, at: clock + ms, id: ++seq }; timers.push(t); return t; };
const clearTimer = (t) => { timers = timers.filter((x) => x !== t); };
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
async function advance(ms) {
  const end = clock + ms;
  for (;;) {
    await settle();
    const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!due) { clock = end; await settle(); return; }
    timers = timers.filter((t) => t !== due); clock = Math.max(clock, due.at); due.fn();
  }
}
const doc = (marker) => ({ ...emptyDocument(), geometry: { joints: [['j1', { x: marker, y: 0 }]], shapes: [], constraints: [] }, hosts: {} });
const fileOf = (drive, id) => drive.files.get(id.replace(/^drive:/, ''));
const fileX = (drive, id) => parseProjectFile(fileOf(drive, id).content).document.geometry.joints[0][1].x;
const names = (drive) => [...drive.files.values()].filter((f) => !f.trashed && /\.sketch\.json$/.test(f.name)).map((f) => f.name);
const copies = (drive) => names(drive).filter((n) => /conflicted copy/.test(n));
const writes = (drive) => drive.requests.filter((r) => r.method !== 'GET').length;

function device(drive, { local = createMemoryAdapter() } = {}) {
  const dev = { local, offline: false };
  const account = { authedFetch: (url, opts = {}) => {
    if (dev.offline) return Promise.reject(new TypeError('network unreachable'));
    return drive.fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + drive.token, ...(opts.headers || {}) } });
  } };
  const remote = createDriveAdapter({ account, meta: local });
  const router = createRouterAdapter({ local, getRemote: () => remote, signedIn: () => true });
  dev.store = createProjectStore({ adapter: router, now: () => clock, channel: null, setTimer, clearTimer });
  return dev;
}
/** A and B have design "Door" at Drive version V1 (x = 1); B saves x = 50 (V2); then A edits (x = 2) and its write is HELD: the question is open on A. */
async function conflict() {
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  await B.store.open(d.id);
  await advance(3 * 3600_000); // hours pass: the other device saves, much later than A's open
  await B.store.save(doc(50), { id: d.id, app: 'sketchstudio' }); await B.store.flushDrive(d.id);
  const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
  await advance(60_000);
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await advance(6000);
  return { drive, A, B, d, p, asked };
}

// ---- 1: the store asks; nothing is written until the answer ----
{
  const { drive, A, d, asked } = await conflict();
  assert.deepStrictEqual(asked, [d.id], '1: ONE question was opened for the design');
  assert.strictEqual(A.store.questions().length, 1);
  assert.strictEqual(fileX(drive, d.id), 50, '1: Drive still holds the other device\'s version');
  assert.deepStrictEqual(copies(drive), [], '1: no conflicted copy yet');
  assert.notStrictEqual(A.store.status(d.id).state, 'failed', '1: a held write is not a failure');
  assert.strictEqual(await A.local.getMeta('driveShadow:' + d.id).then((s) => s.document.geometry.joints[0][1].x), 2, '1: the local edit is held safely on this device');
  // 2: a second conflict on the same design while asking: ONE question, still nothing written
  const w = writes(drive);
  await A.store.save(doc(3), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(70_000);
  await A.store.save(doc(4), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  assert.deepStrictEqual(asked, [d.id], '2: still ONE question');
  assert.strictEqual(A.store.questions().length, 1);
  assert.strictEqual(writes(drive), w, '2: no write while the question is open (autosave paused)');
  assert.strictEqual(await A.local.getMeta('driveShadow:' + d.id).then((s) => s.document.geometry.joints[0][1].x), 4, '2: the newest edit is what is held');
  // 6: the question says WHEN each version was saved
  const [q] = A.store.questions();
  assert.strictEqual(q.name, 'Door'); assert.strictEqual(q.driveApp, 'sketchstudio');
  assert.ok(q.localAt > q.driveAt && q.localAt - q.driveAt >= 60_000, `6: the times differ and are the versions' own: drive ${q.driveAt}, mine ${q.localAt}`);
  // 3: Overwrite = ONE write of my version over Drive's
  const before = drive.requests.length;
  assert.strictEqual(await A.store.resolveConflict(d.id, 'overwrite'), 'done');
  assert.strictEqual(fileX(drive, d.id), 4, '3: my newest version is on Drive');
  assert.deepStrictEqual(copies(drive), [], '3: no copy');
  assert.strictEqual(drive.requests.slice(before).filter((r) => r.method === 'PATCH' && /upload/.test(r.url)).length, 1, '3: ONE content write');
  assert.strictEqual(A.store.questions().length, 0);
  await A.store.save(doc(5), { id: d.id, app: 'shaper' }); await advance(70_000);
  assert.strictEqual(fileX(drive, d.id), 5, '3: the next autosave is a plain overwrite');
  assert.deepStrictEqual(asked, [d.id], '3: and asks nothing more');
}

// ---- 4: Keep both = today's copy; later saves against the same Drive version go on into it ----
{
  const { drive, A, d, asked } = await conflict();
  await A.store.resolveConflict(d.id, 'both');
  assert.strictEqual(copies(drive).length, 1, '4: one conflicted copy'); assert.strictEqual(fileX(drive, d.id), 50, '4: Drive\'s version stays the design');
  const cf = [...drive.files.values()].find((f) => /conflicted copy/.test(f.name));
  assert.strictEqual(parseProjectFile(cf.content).document.geometry.joints[0][1].x, 2, '4: the copy holds my edit');
  await A.store.save(doc(7), { id: d.id, app: 'shaper' }); await advance(70_000);
  assert.strictEqual(copies(drive).length, 1, '4: still one copy'); assert.strictEqual(parseProjectFile(cf.content).document.geometry.joints[0][1].x, 7, '4: updated');
  assert.deepStrictEqual(asked, [d.id], '4: not asked again for the same Drive version');
  assert.match(A.store.status(d.id).notice, /Another device changed this design/);
}

// ---- 7: two questions at once: every answer is applied against the version it was asked about ----
{
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive); const C = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  await B.store.open(d.id); await C.store.open(d.id);
  await C.store.save(doc(50), { id: d.id, app: 'shaper' }); await C.store.flushDrive(d.id);
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  await B.store.save(doc(3), { id: d.id, app: 'shaper' }); await B.store.flushDrive(d.id);
  assert.strictEqual(A.store.questions().length, 1); assert.strictEqual(B.store.questions().length, 1, '7: both devices show the question');
  const asked = A.store.questions()[0].driveAt;
  await A.store.resolveConflict(d.id, 'overwrite'); assert.strictEqual(fileX(drive, d.id), 2, '7: A overwrote');
  const w = writes(drive);
  await advance(60_000);
  assert.strictEqual(await B.store.resolveConflict(d.id, 'overwrite'), 'again', '7: B\'s answer meets a newer Drive version: asked again');
  assert.strictEqual(writes(drive), w, '7: nothing written'); assert.strictEqual(fileX(drive, d.id), 2);
  assert.strictEqual(B.store.questions().length, 1, '7: the question stays open'); assert.ok(B.store.questions()[0].driveAt >= asked, '7: with the new version\'s time');
  assert.strictEqual(await B.store.resolveConflict(d.id, 'both'), 'done', '7: asked again, answered against the new version');
  assert.strictEqual(copies(drive).length, 1); assert.strictEqual(fileX(drive, d.id), 2);
}

// ---- 8: a rename or a move on one device is no conflict ----
{
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const p2 = await A.store.createProject('Q'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  await B.store.open(d.id); const v = fileOf(drive, d.id).version;
  await B.store.rename(d.id, 'Gate'); await B.store.moveDesign(d.id, p2.id);
  assert.ok(fileOf(drive, d.id).version > v, '8: a rename / move DOES move Drive\'s version (fake Drive: every mutation bumps it, as the real API)');
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  assert.strictEqual(A.store.questions().length, 0, '8: no question: the content is the one A put there');
  assert.strictEqual(fileX(drive, d.id), 2, '8: A\'s edit is written'); assert.deepStrictEqual(names(drive), ['Gate.sketch.json'], '8: B\'s name stays');
}

// ---- 9: deleted on one device, edited on the other ----
{
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  await B.store.open(d.id); await B.store.remove(d.id);
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(6000);
  assert.strictEqual(A.store.questions().length, 0);
  const nid = A.store.resolveId(d.id); assert.notStrictEqual(nid, d.id, '9: saved again as a new design');
  assert.strictEqual(A.store.status(nid).notice, 'This design was deleted on another device; your copy was saved again as a new file.');
  assert.strictEqual(fileX(drive, nid), 2);
}

// ---- 10: a shadow sent at start names its design and does not touch the open one ----
{
  const { drive, A, d } = await conflict();
  await A.store.setCurrent(null);
  const A2 = device(drive, { local: A.local }); const asked = []; A2.store.subscribeQuestion((id) => asked.push(id));
  assert.strictEqual(await A2.store.loadCurrent({ app: 'shaper' }), null, '10: no design is open');
  await settle(); await advance(6000);
  assert.deepStrictEqual(A2.store.questions().map((q) => q.name), ['Door'], '10: the question names the design: ' + JSON.stringify(A2.store.questions()));
  assert.strictEqual(fileX(drive, d.id), 50, '10: nothing written');
}

// ---- buffer cases: Open the other version (5), refresh / return (11), two tabs (12) ----
const mkBuffer = async (dev, id, { visible = { v: 'visible' } } = {}) => {
  const st = { joints: new Map(), shapes: [], constraints: [], history: [], redoStack: [] };
  const handlers = {}; const fdoc = { get visibilityState() { return visible.v; }, addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener: () => {} };
  const buf = createDocumentBuffer({ state: st, app: 'shaper', store: dev.store, pollMs: 1e9, doc: fdoc, win: null });
  await dev.store.open(id); await buf.restore(); buf.start();
  return { st, buf, back: async () => { visible.v = 'hidden'; handlers.visibilitychange(); await settle(); visible.v = 'visible'; handlers.visibilitychange(); await settle(); await settle(); } };
};
{ // 5: Open the other version: the copy first, then Drive's version; a fresh undo history; nothing is written over Drive afterwards
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  const { st, buf } = await mkBuffer(A, d.id);
  await B.store.open(d.id); await B.store.save(doc(50), { id: d.id, app: 'shaper' }); await B.store.flushDrive(d.id);
  st.history = [{ snap: 'before my edit' }]; st.redoStack = [];
  st.joints.set('mine', { x: 5, y: 5 }); await buf.flush();
  assert.strictEqual(A.store.questions().length, 1, '5: asked'); assert.strictEqual(buf.driveChanged(), false, '5: nothing offered yet');
  await A.store.resolveConflict(d.id, 'both'); await settle();
  assert.strictEqual(copies(drive).length, 1, '5: the local edit is kept as the copy first'); assert.strictEqual(buf.driveChanged(), true);
  await buf.loadDriveVersion(); await settle();
  assert.ok(st.joints.has('j1') && st.joints.get('j1').x === 50 && !st.joints.has('mine'), '5: Drive\'s version is shown');
  assert.deepStrictEqual([st.history.length, st.redoStack.length], [0, 0], '5: the load starts a FRESH undo history (Undo cannot step back into the replaced state)');
  const w = writes(drive); await buf.flush(); await advance(70_000);
  assert.strictEqual(writes(drive), w, '5: nothing is written over the newer version'); assert.strictEqual(fileX(drive, d.id), 50);
  buf.stop();
}
for (const via of ['refresh', 'return']) { // 11
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  const { st, buf, back } = await mkBuffer(A, d.id);
  const check = async () => { if (via === 'refresh') return buf.refreshFromDrive(); await back(); return null; };
  // same version: nothing changes, nothing written
  let w = writes(drive);
  const r1 = await check(); if (via === 'refresh') assert.strictEqual(r1, 'same', `${via}: same version`);
  assert.strictEqual(writes(drive), w, `${via}/same: no write`); assert.ok(st.joints.get('j1').x === 1 && A.store.questions().length === 0);
  // newer, no unsaved local edit: loaded in place, no write
  await B.store.open(d.id); await B.store.save(doc(50), { id: d.id, app: 'shaper' }); await B.store.flushDrive(d.id);
  w = writes(drive);
  const r2 = await check(); if (via === 'refresh') assert.strictEqual(r2, 'updated', `${via}: newer and clean`);
  assert.strictEqual(st.joints.get('j1').x, 50, `${via}/newer-clean: Drive's version is shown`); assert.strictEqual(writes(drive), w, `${via}/newer-clean: no write`);
  assert.strictEqual(A.store.questions().length, 0);
  if (via === 'return') assert.strictEqual(A.store.status(d.id).notice, 'Updated to the version saved on another device.', 'return: the one-line note');
  // newer AND an unsaved local edit: the question, nothing written
  await advance(70_000);
  await B.store.save(doc(60), { id: d.id, app: 'shaper' }); await B.store.flushDrive(d.id);
  st.joints.set('mine', { x: 9, y: 9 }); w = writes(drive);
  const r3 = await check(); if (via === 'refresh') assert.strictEqual(r3, 'asked', `${via}: newer and dirty`);
  assert.strictEqual(A.store.questions().length, 1, `${via}/newer-dirty: the question opens`); assert.strictEqual(writes(drive), w, `${via}/newer-dirty: nothing written`);
  assert.ok(st.joints.has('mine'), `${via}/newer-dirty: my edit stays on screen`); assert.strictEqual(fileX(drive, d.id), 60);
  buf.stop();
}
{ // 12: the same design open twice on one device (two tabs share the local storage): the one that did not write finds out on return
  const drive = createFakeDrive(); const T1 = device(drive); const T2 = device(drive, { local: T1.local });
  const p = await T1.store.createProject('P'); const d = await T1.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await T1.store.save(doc(1), { id: d.id, app: 'shaper' }); await T1.store.flushDrive(d.id);
  const b2 = await mkBuffer(T2, d.id);
  await T1.store.save(doc(10), { id: d.id, app: 'shaper' }); await T1.store.flushDrive(d.id);
  await b2.back();
  assert.strictEqual(b2.st.joints.get('j1').x, 10, '12: tab 2 shows tab 1\'s version when it is back'); assert.strictEqual(T2.store.questions().length, 0);
  b2.buf.stop();
}
console.log('drive-ask-1166-node: ok');
