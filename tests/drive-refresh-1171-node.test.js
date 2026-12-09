// tests/drive-refresh-1171-node.test.js — TASK 1171: getting Drive's newer version into a tab (the Refresh menu, the return to the page, "Open the other
// version") must never make that version this page's base unless the tab really shows it: an edit made while Drive was read keeps the tab as it is, Drive's
// version is NOT adopted, and the edit meets the version rule at its write (the question / the kept copy), never a silent write over the other device's work.
// FAKE Drive only (tests/harness/fake-drive.js: no Google call, no token file), fake clock and timers for the store; the REAL sketch state in the buffer.
// Cases:
//   S1 store: a read of Drive's version the caller did NOT show (show() refused) adopts nothing: the next save asks, Drive keeps the other device's version
//      (the reviewer's reproduction, .evidence/1171/rev1166/busy.mjs: "questions asked: 0 Drive x now: 2");
//   S2 store: a read the caller showed adopts it: the next save is a plain write, no question;
//   P  store, every other read (get = the Projects thumbnail / the tabs check / the sidebar, duplicate, exportFile, saveAs's source read, the first save of a
//      design whose older base this device knows): adopts NOTHING, the next save of the older document asks;
//   O  the reads that load what they read into a tab still adopt it (open, loadCurrent, the first save of a design this device has no base for, the buffer's
//      restore of a tab of the shared buffer): an edit of what they show is a plain write, no needless question;
//   B1 buffer, refreshFromDrive / the return to the page, an edit made during Drive's read (the check's read, or the load's read): 'busy', the edit stays on
//      screen, the next write asks, Drive keeps the other device's version, the edit is held on this device;
//   B2 buffer, loadDriveVersion ("Open the other version" / "Load the Drive version") with an edit made during its read: the edit is never dropped (on screen,
//      then in the conflicted copy), Drive's version stays offered;
//   C6 a Drive version loaded over the tab clears the undo history through the state's declared clearHistory (the history listeners hear it: the Undo button);
//   C7 the reload race of e8b98fbb: a write whose content reached Drive but whose answer never came (the page reloaded) is OURS on the next page: no question,
//      no conflicted copy, the next save goes on; and the in-memory adapter's update is atomic again (two at once: both kept).
import assert from 'node:assert';
import { createFakeDrive } from './harness/fake-drive.js';
import { createDriveAdapter } from '../packages/ui/cloud/drive-adapter.js';
import { createRouterAdapter } from '../packages/ui/cloud/router-adapter.js';
import { createProjectStore, createMemoryAdapter, emptyDocument } from '../packages/ui/project-store.js';
import { createDocumentBuffer } from '../packages/ui/document-buffer.js';
import { parseProjectFile } from '../packages/ui/project-file.js';
import { createSketchState } from '../packages/core/sketch-state.js';
import { createEngine } from '../packages/core/constraint-solver.js';

let checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const failed = [];
/** One case: its first failed check is printed and the next case still runs (each case's own red is seen); any failure fails the file at the end. */
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${String(e.message).split(/\r?\n/)[0]}`); }
}
let clock = Date.UTC(2026, 11, 9, 9, 0, 0);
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
const doc = (marker) => ({ ...emptyDocument(), geometry: { joints: [['j_origin', { x: 0, y: 0, fixed: true }], ['j1', { x: marker, y: 0 }]], shapes: [], constraints: [] }, hosts: {} });
const fileOf = (drive, id) => drive.files.get(id.replace(/^drive:/, ''));
const jointsOf = (drive, id) => new Map(parseProjectFile(fileOf(drive, id).content).document.geometry.joints);
const fileX = (drive, id) => jointsOf(drive, id).get('j1').x;
const copyFiles = (drive) => [...drive.files.values()].filter((f) => !f.trashed && /conflicted copy/.test(f.name));
const writes = (drive) => drive.requests.filter((r) => r.method !== 'GET').length;
const shadowJoints = async (dev, id) => { const s = await dev.local.getMeta('driveShadow:' + id); return s ? new Map(s.document.geometry.joints) : new Map(); };

/** A device (a page): its own local storage (or a shared one: a reload / a second tab), its store on the fake Drive. `onFetch(url, opts)` runs before a request
 *  reaches Drive (an edit made while Drive is read); `dropAnswer(url, opts)` = the request reaches Drive but its answer never comes back (the page went away). */
function device(drive, { local = createMemoryAdapter(), editor = 'page-' + (++seq) } = {}) {
  const dev = { local, editor, onFetch: null, dropAnswer: null };
  const account = { authedFetch: (url, opts = {}) => {
    if (dev.onFetch) dev.onFetch(url, opts);
    const p = drive.fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + drive.token, ...(opts.headers || {}) } });
    if (dev.dropAnswer && dev.dropAnswer(url, opts)) return new Promise(() => {});
    return p;
  } };
  const remote = createDriveAdapter({ account, meta: local });
  const router = createRouterAdapter({ local, getRemote: () => remote, signedIn: () => true });
  dev.store = createProjectStore({ adapter: router, now: () => clock, channel: null, setTimer, clearTimer, editorId: editor });
  const fd = dev.store.flushDrive; dev.store.flushDrive = async (id) => { await fd(id); await dev.store.releaseControl(); }; // a turn of a device ends with its page in the background: its editor marks go
  return dev;
}
/** A (x = 1, on Drive) and B; B saves x = 50 over it. */
async function twoDevices() {
  const drive = createFakeDrive(); const A = device(drive); const B = device(drive);
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  return { drive, A, B, d };
}
async function bSaves(B, d, x) { await B.store.open(d.id); await B.store.save(doc(x), { id: d.id, app: 'sketchstudio' }); await B.store.flushDrive(d.id); }
/** The n-th read of the design's CONTENT on Drive from now on (alt=media) runs `fn` first: the user's edit lands while Drive is read. */
function onContentRead(dev, d, n, fn) {
  let count = 0; const fileId = d.id.replace(/^drive:/, '');
  dev.onFetch = (url, opts) => {
    if ((opts.method || 'GET') !== 'GET' || !url.includes(`/files/${fileId}?alt=media`)) return;
    if (++count === n) { dev.onFetch = null; fn(); }
  };
}

// ---- S1 / S2: the store adopts Drive's version only when the caller showed it ----
await test('S1', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
  eq(await A.store.checkDrive(d.id), 'newer', 'S1: Drive holds a newer version (B\'s)');
  let offered = null;
  await A.store.get(d.id, { show: (rec) => { offered = rec; return false; } }); // the tab refuses it: an edit landed while it was read
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(10_000); // the tab's OLD document + the edit
  eq(fileX(drive, d.id), 50, `S1: Drive still holds B's version (x = 50), not A's old-based document: x = ${fileX(drive, d.id)}`);
  eq(asked, [d.id], 'S1: A was ASKED (the conflict question), not written over B');
  eq(offered && new Map(offered.document.geometry.joints).get('j1').x, 50, 'S1: Drive\'s version was offered to the caller (show)');
  eq((await shadowJoints(A, d.id)).get('j1').x, 2, 'S1: A\'s edit is held on this device');
  ok(A.store.isNewer(d.id), 'S1: the Refresh button still says "not up to date"');
});
await test('S2', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
  eq(await A.store.checkDrive(d.id), 'newer', 'S2: newer');
  await A.store.get(d.id, { show: () => true }); // the tab shows it
  ok(!A.store.isNewer(d.id), 'S2: shown = up to date');
  await A.store.save(doc(51), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(10_000);
  eq([fileX(drive, d.id), asked.length], [51, 0], 'S2: an edit of the shown version is a plain write, nobody asked');
});

// ---- P: THE adopt rule for every other read: a read no tab shows adopts NOTHING (the reviewer's route through a plain read: .evidence/1171/plainread.mjs) ----
const plainReads = {
  'get (Projects thumbnail project-manager.js, tabs check document-tabs.js, sidebar)': (s, id) => s.get(id),
  'duplicate': (s, id) => s.duplicate(id, 'Door copy'),
  'exportFile': (s, id) => s.exportFile(id, { save: async () => ({ name: 'x' }) }),
  'saveAs (the source read)': async (s, id) => { await s.saveAs('Door 2', { fromId: id }); },
};
for (const [what, read] of Object.entries(plainReads)) {
  await test(`P ${what}`, async () => {
    const { drive, A, B, d } = await twoDevices();
    await bSaves(B, d, 50);
    const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
    await read(A.store, d.id); // A's tab still shows x = 1
    await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(10_000);
    eq(fileX(drive, d.id), 50, `P ${what}: Drive still holds B's version, never A's old-based edit (x = ${fileX(drive, d.id)})`);
    eq(asked, [d.id], `P ${what}: A is ASKED`);
  });
}
// ---- O: the reads that DO load what they read into a tab still adopt it (no needless question afterwards) ----
await test('O open', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
  eq(new Map((await A.store.open(d.id)).document.geometry.joints).get('j1').x, 50, 'O open: opens B\'s version');
  await A.store.save(doc(51), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id); await advance(10_000);
  eq([fileX(drive, d.id), asked.length], [51, 0], 'O open: an edit of the opened version is a plain write');
});
await test('O loadCurrent', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const A2 = device(drive, { local: A.local }); const asked = []; A2.store.subscribeQuestion((id) => asked.push(id)); // A's page reloaded: the current design comes back
  eq(new Map((await A2.store.loadCurrent({ app: 'shaper' })).document.geometry.joints).get('j1').x, 50, 'O loadCurrent: B\'s version');
  await A2.store.save(doc(51), { id: d.id, app: 'shaper' }); await A2.store.flushDrive(d.id); await advance(10_000);
  eq([fileX(drive, d.id), asked.length], [51, 0], 'O loadCurrent: an edit of it is a plain write');
});
await test('O learn (no base known on this device)', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const C = device(drive); const asked = []; C.store.subscribeQuestion((id) => asked.push(id)); // a page of a device that never read it (as a design just moved to Drive)
  await C.store.save(doc(51), { id: d.id, app: 'shaper' }); await C.store.flushDrive(d.id); await advance(10_000);
  eq([fileX(drive, d.id), asked.length], [51, 0], 'O learn: its version is learnt once, the save is a plain write');
});
await test('P learn (this device knows an older base)', async () => {
  const { drive, A, B, d } = await twoDevices();
  await bSaves(B, d, 50);
  const A2 = device(drive, { local: A.local }); const asked = []; A2.store.subscribeQuestion((id) => asked.push(id)); // a reloaded page whose restore did not read it (offline then)
  await A2.store.save(doc(2), { id: d.id, app: 'shaper' }); await A2.store.flushDrive(d.id); await advance(10_000);
  eq(fileX(drive, d.id), 50, `P learn: Drive still holds B's version (x = ${fileX(drive, d.id)})`);
  eq(asked, [d.id], 'P learn: asked');
});

// ---- buffer cases (the REAL sketch state) ----
const engine = createEngine(null);
const mkState = () => { engine.init(); return createSketchState(engine, { x: 0, y: 0, w: 100, h: 80 }); };
async function mkBuffer(dev, id) {
  const st = mkState();
  const visible = { v: 'visible' };
  const handlers = {}; const fdoc = { get visibilityState() { return visible.v; }, addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener: () => {} };
  const buf = createDocumentBuffer({ state: st, app: 'shaper', store: dev.store, pollMs: 1e9, doc: fdoc, win: null });
  await dev.store.open(id); await buf.restore(); buf.start(); await settle();
  return {
    st, buf,
    hide: async () => { visible.v = 'hidden'; handlers.visibilitychange(); await settle(); },
    show: async () => { visible.v = 'visible'; handlers.visibilitychange(); await settle(); await settle(); },
  };
}
const edit = (st, id) => { st.saveState('line'); st.joints.set(id, { x: 9, y: 9 }); }; // the app's order: the undo step, then the change

for (const via of ['refresh', 'return']) {
  for (const [when, n] of [['check-read', 1], ['load-read', 2]]) await test(`B1 ${via}/${when}`, async () => { // B1
    const tag = `B1 ${via}/${when}`;
    const { drive, A, B, d } = await twoDevices();
    const b = await mkBuffer(A, d.id);
    eq(b.st.joints.get('j1').x, 1, `${tag}: A shows x = 1`);
    await bSaves(B, d, 50);
    const asked = []; A.store.subscribeQuestion((id) => asked.push(id));
    let r = null;
    if (via === 'refresh') { onContentRead(A, d, n, () => edit(b.st, 'mine')); r = await b.buf.refreshFromDrive(); }
    else { await b.hide(); onContentRead(A, d, n, () => edit(b.st, 'mine')); await b.show(); }
    if (via === 'refresh') eq(r, 'busy', `${tag}: an edit landed while Drive was read: busy`);
    ok(b.st.joints.has('mine') && b.st.joints.get('j1').x === 1, `${tag}: the tab still shows A's document and the edit (nothing replaced)`);
    await b.buf.flush(); await advance(70_000); await b.buf.flush();
    eq(fileX(drive, d.id), 50, `${tag}: Drive still holds B's version, never A's old-based document (x = ${fileX(drive, d.id)})`);
    ok(!jointsOf(drive, d.id).has('mine'), `${tag}: A's edit was not written over B's version`);
    eq(asked, [d.id], `${tag}: A is ASKED (the conflict question)`);
    eq(A.store.questions().map((q) => q.kind), ['conflict'], `${tag}: a conflict question`);
    ok((await shadowJoints(A, d.id)).has('mine'), `${tag}: A's edit is held on this device`);
    b.buf.stop();
  });
}
await test('B1 control', async () => { // no edit during the read: the newer version loads in place, nothing written, and an edit after it is a plain write
  const { drive, A, B, d } = await twoDevices();
  const b = await mkBuffer(A, d.id);
  await bSaves(B, d, 50);
  const w = writes(drive);
  eq(await b.buf.refreshFromDrive(), 'updated', 'B1 control: newer and clean = updated');
  eq([b.st.joints.get('j1').x, writes(drive) - w], [50, 0], 'B1 control: Drive\'s version shown, nothing written');
  edit(b.st, 'after'); await b.buf.flush(); await advance(10_000);
  ok(jointsOf(drive, d.id).has('after') && A.store.questions().length === 0, 'B1 control: an edit of the shown version is written without a question');
  b.buf.stop();
});

await test('B2', async () => { // "Open the other version" with an edit made while Drive's version is read: never dropped
  const { drive, A, B, d } = await twoDevices();
  const b = await mkBuffer(A, d.id);
  await bSaves(B, d, 50);
  edit(b.st, 'mine'); await b.buf.flush();
  eq(A.store.questions().length, 1, 'B2: asked');
  await A.store.resolveConflict(d.id, 'both'); await settle();
  eq(copyFiles(drive).length, 1, 'B2: the edit was kept as the conflicted copy'); ok(b.buf.driveChanged(), 'B2: Drive\'s version is offered');
  onContentRead(A, d, 1, () => edit(b.st, 'mine2'));
  const out = await b.buf.loadDriveVersion();
  eq(out, null, 'B2: nothing loaded');
  ok(b.st.joints.has('mine2') && b.st.joints.has('mine') && b.st.joints.get('j1').x === 1, 'B2: the edit made during the read is still on screen');
  ok(b.buf.driveChanged(), 'B2: Drive\'s version is still offered');
  await b.buf.flush(); await advance(70_000);
  const cf = copyFiles(drive);
  eq(cf.length, 1, 'B2: still ONE conflicted copy');
  ok(new Map(parseProjectFile(cf[0].content).document.geometry.joints).has('mine2'), 'B2: the edit made during the read is in the conflicted copy (never lost)');
  eq(fileX(drive, d.id), 50, 'B2: Drive\'s design keeps B\'s version');
  b.buf.stop();
});

await test('O restore (a tab of the shared buffer that is not current)', async () => {
  const { drive, A, B, d } = await twoDevices();
  const e = await A.store.newDesign('Gate', { app: 'shaper' }); await A.store.save(doc(7), { id: e.id, app: 'shaper' }); await A.store.flushDrive(e.id);
  const b = await mkBuffer(A, d.id); await b.buf.openTab(e.id); await b.buf.flush(); b.buf.stop(); // tabs Door + Gate, Gate current
  await bSaves(B, d, 50);
  const A2 = device(drive, { local: A.local }); const asked = []; A2.store.subscribeQuestion((id) => asked.push(id)); // A's page reloaded
  const st = mkState(); const fdoc = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} };
  const buf = createDocumentBuffer({ state: st, app: 'shaper', store: A2.store, pollMs: 1e9, doc: fdoc, win: null });
  await buf.restore(); buf.start();
  const door = buf.tabs().find((t) => t.designId === d.id); ok(door, 'O restore: the Door tab came back');
  await buf.activate(door.key);
  eq(st.joints.get('j1').x, 50, 'O restore: it shows B\'s version');
  edit(st, 'after'); await buf.flush(); await advance(10_000);
  ok(jointsOf(drive, d.id).has('after') && asked.length === 0, 'O restore: an edit of the version it shows is a plain write');
  buf.stop();
});

await test('C6', async () => { // a Drive version loaded over the tab: the state's declared clearHistory (the Undo button hears it; no stale redo slot)
  const { A, B, d } = await twoDevices();
  const b = await mkBuffer(A, d.id);
  edit(b.st, 'k1'); b.st.undo(); edit(b.st, 'k2'); await b.buf.flush();
  ok(b.st.history.length > 0 && b.st._clearedRedo, 'C6: (before: an undo history and a cleared-redo slot)');
  await bSaves(B, d, 50);
  let heard = 0; const off = b.st.addHistoryListener(() => { heard++; });
  eq(await b.buf.refreshFromDrive(), 'updated', 'C6: newer and clean = updated');
  off();
  eq([b.st.history.length, b.st.redoStack.length, b.st.canUndo()], [0, 0, false], 'C6: a fresh undo history');
  eq(b.st._clearedRedo, null, 'C6: no old redo can come back (task 1030 slot cleared)');
  ok(heard > 0, `C6: the history listeners were told (the Undo button refreshes): ${heard}`);
  b.buf.stop();
});

await test('C7 reload race', async () => { // the reload race (e8b98fbb): the content reached Drive, the answer never came (the page reloaded): the next page knows the content is its own
  const drive = createFakeDrive(); const A = device(drive, { editor: 'tab-1' });
  const p = await A.store.createProject('P'); const d = await A.store.newDesign('Door', { app: 'shaper', projectId: p.id });
  await A.store.save(doc(1), { id: d.id, app: 'shaper' }); await A.store.flushDrive(d.id);
  A.dropAnswer = (url, opts) => opts.method === 'PATCH' && url.includes('/upload/');
  await A.store.save(doc(2), { id: d.id, app: 'shaper' }); await advance(10_000); // the write goes; its content lands on Drive; the page is gone before the answer
  eq(fileX(drive, d.id), 2, 'C7: (the content reached Drive)');
  const A2 = device(drive, { local: A.local, editor: 'tab-1' }); // the same tab reloaded: the same local storage and page id
  const asked = []; A2.store.subscribeQuestion((id) => asked.push(id));
  const got = await A2.store.open(d.id);
  eq(new Map(got.document.geometry.joints).get('j1').x, 2, 'C7: the reloaded page opens its own last edit');
  await A2.store.flushDrive(d.id); await advance(10_000);
  eq([asked.length, copyFiles(drive).length], [0, 0], 'C7: its own write is not "another device\'s": no question, no conflicted copy');
  await A2.store.save(doc(3), { id: d.id, app: 'shaper' }); await A2.store.flushDrive(d.id);
  eq([fileX(drive, d.id), asked.length], [3, 0], 'C7: the next save goes on as a plain write');
});
await test('C7 memory adapter', async () => { // the in-memory adapter's update is ONE step (two at once: both kept), like the IndexedDB adapter's transaction
  const m = createMemoryAdapter();
  await m.putDesign({ id: 'x', projectId: 'p', name: 'X', app: null, updatedAt: 1, document: emptyDocument() });
  await Promise.all([m.updateDesign('x', (r) => ({ ...r, name: r.name + '-a' })), m.updateDesign('x', (r) => ({ ...r, name: r.name + '-b' }))]);
  eq((await m.getDesign('x')).name, 'X-a-b', 'C7: two updates at once: neither is lost');
});
if (failed.length) { console.log(`drive-refresh-1171-node: FAILED ${failed.length} case(s): ${failed.join(', ')}`); process.exit(1); }
console.log(`drive-refresh-1171-node: ${checks} checks passed`);
