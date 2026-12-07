// tests/buffer-version-1136-node.test.js — TASK 1136 (owner 2026-12-06, on his phone, a detailed STL relief in Shaper: toolpaths "taking forever", the page
// reloaded by itself, a card's OK that ignored taps): the document buffer (packages/ui/document-buffer-core.js) read the WHOLE document (the STL mesh text
// included) two or three times per tick, on a document nobody touched. THE DOCUMENT VERSION: it reads the document only when something says it may have
// changed. Correctness is the risk: every way a document changes must still be seen, and the autosave / the save prompt fire as before:
//   1. idle: a running buffer on an unchanged design reads it NOT ONCE over many ticks (the host's getHostData is the read: counted) and saves nothing;
//   2. an edit (an undo step + its change, the step taken BEFORE the change, in the same task): saved once, then idle again (no read);
//   3. Undo, Redo: each saved, the stored document as the state is;
//   4. a Shaper operation edit, a support edit, a Mesh card's OK (a new source sliced: the stores change WITHOUT a history step or an input): saved (the host's
//      revision: shaperDocRevision);
//   5. a ShaperHub send's answer (the targets set long after any input): saved;
//   6. the design's unit (Settings > Units): saved with it;
//   7. a change made with no history step and no host mark, after the user's input (a press): saved (the input is a signal);
//   8. an Untitled: no prompt; an edit asks at once (same task) and after the ticks; Undo back to empty asks nothing; its rename is in the open-tabs buffer;
//   9. a tab switch: each tab's prompt follows its own document; switching saves nothing that did not change;
//  10. a Drive conflict: Drive's version loaded on the user's choice writes nothing back (its baseline), an edit after it is saved;
//  11. a restore (a new page): an unchanged design is not saved again;
//  12. the large immutable value (#core/document.js BLOB_HASH_SUFFIX): a document compared by its hash, never its text (a text change with the same hash is not a
//      change; a hash change is), and still SAVED with its text.
// Runs on the in-memory store adapter, the REAL sketch state and the REAL Shaper stores (no browser).
import assert from 'node:assert';
import { createProjectStore, createMemoryAdapter, emptyDocument } from '../packages/ui/project-store.js';
import { createDocumentBuffer, docChangeSig } from '../packages/ui/document-buffer-core.js';
import { createSketchState } from '../packages/core/sketch-state.js';
import { createEngine } from '../packages/core/constraint-solver.js';
import SettingsManager from '../packages/core/settings-manager.js';
import { captureShaperDoc, shaperDocRevision, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { insertOp, setOpSettings, setRefSupportEdits, storeOps } from '../apps/shaper/src/operations-store.js';
import { rememberMesh, putStlSource } from '../apps/shaper/src/stl-source.js';
import { meshToBase64 } from '../packages/core/stl-slice.js';
import { setHubTarget } from '../apps/shaper/src/shaperhub-target.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = 25;
const ticks = (n) => sleep(POLL * n + 10);
let t = 5000;
const mkStore = (adapter = createMemoryAdapter()) => { let n = 0; return createProjectStore({ adapter, legacySource: async () => null, idFn: () => 'd' + (++n), now: () => ++t, channel: null }); };
const engine = createEngine(null);
const mkState = () => { engine.init(); return createSketchState(engine, { x: 0, y: 0, w: 100, h: 80 }); };
const step = (st, id, x = 1) => { st.saveState('line'); st.joints.set(id, { x, y: 2 }); }; // the app's order: the undo step, then the change (same task)
const jointIds = (d) => d.geometry.joints.map((j) => j[0]).filter((k) => k !== 'j_origin').sort();

/** A counting store (its saves) and a counting Shaper host (its reads: getHostData). */
function rig({ store = mkStore(), win = new EventTarget() } = {}) {
  const st = mkState();
  const saves = [];
  const counted = { ...store, save: async (d, o) => { saves.push(d); return store.save(d, o); } };
  let reads = 0;
  const buf = createDocumentBuffer({
    state: st, app: 'shaper', store: counted, pollMs: POLL, doc: null, win,
    hostName: 'shaper', getHostData: () => { reads++; return captureShaperDoc(); }, hostRevision: shaperDocRevision,
    onRestored: ({ hosts }) => { applyShaperDoc(hosts && hosts.shaper, st); },
  });
  return { st, buf, store, saves, win, reads: () => reads };
}
/** `n` ticks with nothing happening: no read, no save. */
async function idle(r, what, n = 12) {
  const r0 = r.reads(), s0 = r.saves.length;
  await ticks(n);
  eq([r.reads() - r0, r.saves.length - s0], [0, 0], `${what}: ${n} idle ticks read the document 0 times and save nothing`);
}
/** After a change: the ticks save it (once or more: as before, a save per tick while it moves), the last save is the state's document; then idle again. */
async function saved(r, what, check) {
  const s0 = r.saves.length;
  await ticks(6);
  assert.ok(r.saves.length > s0, `${what}: saved`); checks++;
  check(r.saves[r.saves.length - 1]);
  await idle(r, `${what}, then`);
}

// ---- a stored (named) design: the autosave -------------------------------------------------------------------------------------------
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
{
  const store = mkStore();
  const d = await store.newDesign('Relief');
  await store.open(d.id);
  const r = rig({ store });
  await r.buf.restore();
  r.buf.start();
  await ticks(4); // the start's own follow-up: the document read once, unchanged
  eq(r.saves.length, 0, '1: showing the stored design writes nothing');
  await idle(r, '1: an unchanged design');

  step(r.st, 'j1');
  await saved(r, '2: an edit', (doc) => eq(jointIds(doc), ['j1'], '2: the saved document has the edit'));

  r.st.undo();
  await saved(r, '3: Undo', (doc) => eq(jointIds(doc), [], '3: the saved document is the undone one'));
  r.st.redo();
  await saved(r, '3: Redo', (doc) => eq(jointIds(doc), ['j1'], '3: the saved document is the redone one'));

  const op = insertOp(0, { type: 'pocket', settings: { cutDepth: 3 }, geometry: [{ key: 'loop:a', seq: 1 }] });
  await saved(r, '4: a new operation', (doc) => eq(doc.hosts.shaper.operations.map((o) => o.id), [op.id], '4: the saved sidecar has the operation'));
  setOpSettings(storeOps()[0], { cutDepth: 5 });
  await saved(r, '4: an operation setting', (doc) => eq(doc.hosts.shaper.operations[0].settings.cutDepth, 5, '4: the saved setting'));
  setRefSupportEdits(storeOps()[0].geometry[0], { g1: { dx: 2, dy: 0 } });
  await saved(r, '4: a support edit', (doc) => eq(doc.hosts.shaper.operations[0].geometry[0].supportEdits, { g1: { dx: 2, dy: 0 } }, '4: the saved support edit'));

  const tris = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 5]);
  const key = rememberMesh(tris);
  putStlSource({ part: 'stl-1', name: 'part.stl', up: '+Z', unit: 'mm', triangles: 2, sizeMm: { x: 10, y: 10, z: 5 }, key, opened: true });
  await saved(r, "4: a Mesh card's OK (a source sliced)", (doc) => {
    const e = doc.hosts.shaper.stl[0];
    eq([e.part, e.name, typeof e.mesh, e.mesh.length > 0], ['stl-1', 'part.stl', 'string', true], '4: the source is saved WITH its mesh text');
  });

  setHubTarget('set-a', { filename: 'Relief.svg', remotePath: '/' });
  await saved(r, "5: a ShaperHub send's answer", (doc) => eq(Object.keys(doc.hosts.shaper.hubTargets || {}), ['set-a'], '5: the saved targets'));

  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  await saved(r, '6: the unit', (doc) => eq(doc.unit, 'in', '6: the saved unit'));
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  await saved(r, '6: the unit back', (doc) => eq(doc.unit, 'mm', '6: the saved unit'));

  r.win.dispatchEvent(new Event('pointerdown'));
  r.st.sketches[0].name = 'Renamed sketch'; // no undo step, no host mark: only the press says it
  await saved(r, '7: a change after an input', (doc) => eq(doc.geometry.sketches[0].name, 'Renamed sketch', '7: the saved sketch name'));

  // 11. a restore (a new page): the same design, unchanged, is not saved again
  r.buf.stop();
  await r.buf.flush();
  const r2 = rig({ store });
  await r2.buf.restore();
  r2.buf.start();
  await ticks(4);
  eq(r2.saves.length, 0, '11: a restored design is not saved again');
  await idle(r2, '11: a restored design');
  r2.buf.stop();
}

// ---- an Untitled: the save prompt, a rename, a tab switch ------------------------------------------------------------------------------
{
  const store = mkStore();
  const r = rig({ store });
  await r.buf.restore();
  r.buf.start();
  await ticks(4);
  eq(r.buf.needsSavePrompt(), null, '8: an empty Untitled asks nothing');
  await idle(r, '8: an empty Untitled');
  step(r.st, 'u1');
  eq(r.buf.needsSavePrompt(), 'unsaved', '8: an edit asks at once (the same task as its undo step)');
  await ticks(4);
  eq(r.buf.needsSavePrompt(), 'unsaved', '8: and after the ticks');
  await idle(r, '8: an Untitled with content');
  r.st.undo();
  eq(r.buf.needsSavePrompt(), null, '8: Undo back to empty asks nothing');
  r.st.redo();
  await r.buf.rename('Sketchy');
  eq((await store.readBuffer({})).tabs.map((x) => x.name), ['Sketchy'], '8: the rename is in the open-tabs buffer');
  eq(r.saves.length, 0, '8: an Untitled is never autosaved (the save rule)');

  // 9. a tab switch: a new tab (empty), then back: each tab's prompt is its own
  await r.buf.newTab();
  await ticks(3);
  eq(r.buf.tabs().map((x) => [x.name, x.needsSavePrompt]), [['Sketchy', 'unsaved'], ['Untitled', null]], '9: the new tab is empty, the other keeps its content');
  step(r.st, 'u2');
  eq(r.buf.tabs()[1].needsSavePrompt, 'unsaved', '9: an edit in the new tab asks');
  r.st.undo();
  await ticks(3);
  eq(r.buf.tabs()[1].needsSavePrompt, null, '9: and its Undo does not');
  await r.buf.activate(r.buf.tabs()[0].key);
  await ticks(3);
  eq(r.buf.tabs().map((x) => [x.name, x.needsSavePrompt, x.active]), [['Sketchy', 'unsaved', true], ['Untitled', null, false]], '9: back on the first tab: its content, its prompt');
  eq(jointIds({ geometry: { joints: [...r.st.joints.entries()] } }), ['u1'], '9: the first tab shows its own drawing');
  await idle(r, '9: after a switch');
  r.buf.stop();
}

// ---- 10. a Drive conflict: Drive's version loaded on the user's choice ----------------------------------------------------------------
{
  const store = mkStore();
  const d = await store.newDesign('Shared');
  await store.open(d.id);
  const fire = new Set();
  const conflicting = { ...store, subscribeConflict: (fn) => { fire.add(fn); return () => fire.delete(fn); } };
  const r = rig({ store: conflicting });
  await r.buf.restore();
  r.buf.start();
  await ticks(4);
  const other = emptyDocument(); other.geometry.joints = [['j_origin', { x: 0, y: 0, fixed: true }], ['jDrive', { x: 5, y: 5 }]];
  await store.save(other, { app: 'shaper', id: d.id }); // another device's version, now the stored one
  for (const fn of fire) fn(d.id);
  eq(r.buf.driveChanged(), true, '10: the conflict is offered');
  const s0 = r.saves.length;
  await r.buf.loadDriveVersion();
  await ticks(4);
  eq([jointIds({ geometry: { joints: [...r.st.joints.entries()] } }), r.saves.length - s0], [['jDrive'], 0], "10: Drive's version shown, nothing written back");
  await idle(r, "10: Drive's version");
  step(r.st, 'jMine');
  await saved(r, '10: an edit after it', (doc) => eq(jointIds(doc), ['jDrive', 'jMine'], '10: saved'));
  r.buf.stop();
}

// ---- 12. a large immutable value by its hash ---------------------------------------------------------------------------------------
{
  const big = 'A'.repeat(20000), other = 'B'.repeat(20000);
  const docOf = (mesh, meshHash) => ({ ...emptyDocument(), hosts: { shaper: { stl: [{ name: 'p.stl', mesh, ...(meshHash ? { meshHash } : {}) }] } } });
  const sig = (d) => docChangeSig(d);
  eq(sig(docOf(big, 'h1')).length < 2000, true, '12: the signature holds the hash, not the 20000-char text');
  eq(sig(docOf(big, 'h1')) === sig(docOf(other, 'h1')), true, '12: the same hash: the same signature (the text is not read)');
  eq(sig(docOf(big, 'h1')) === sig(docOf(big, 'h2')), false, '12: another hash: another signature');
  eq(sig(docOf(big)) === sig(docOf(other)), false, '12: a value without its hash (a document saved before task 1136) is compared by its text');
  eq(sig(docOf('short', 'h1')) === sig(docOf('shorT', 'h1')), false, '12: a short value is compared as it is');
  eq(JSON.parse(JSON.stringify(docOf(big, 'h1'))).hosts.shaper.stl[0].mesh.length, 20000, '12: what is saved has the text');
  const lv = (n) => Array.from({ length: 50 }, (_, i) => ({ z: i, loops: [[[n, i], [i, n]]] }));
  const regionDoc = (levels, levelsHash) => ({ ...emptyDocument(), hosts: { shaper: { regions: { 'loop:a': { levels, ...(levelsHash ? { levelsHash } : {}) } } } } });
  eq(sig(regionDoc(lv(1), 'L1')) === sig(regionDoc(lv(2), 'L1')), true, '12: an array (a relief levels) with its hash: by the hash');
  eq(sig(regionDoc(lv(1), 'L1')).includes('loops'), false, '12: its content is not in the signature');
  eq(sig(regionDoc(lv(1))) === sig(regionDoc(lv(2))), false, '12: without its hash: by its content');
}

// ---- 13. an open-tabs buffer and a design written by the build BEFORE task 1136 (no meshHash, no levelsHash) -----------------------------------
// (the signatures were never stored: lastSig / emptySig live in the page; what an old buffer holds is its documents, read here as they were)
{
  const tris = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 0, 10, 0, 0, 0, 5]);
  const oldSidecar = (part) => ({
    version: 4, operations: [{ id: 'op-1', type: 'roughing', on: true, settings: {}, geometry: [{ key: 'loop:r', seq: 1 }] }], nextSeq: 2, listOrder: 'default',
    regions: { 'loop:r': { levels: [{ z: 1, loops: [[[0, 0], [10, 0], [0, 10]]] }, { z: 2, loops: [[[1, 1], [9, 1], [1, 9]]] }] } },
    stock: { thickness: 5 }, stl: [{ part, name: 'old.stl', up: '+Z', unit: 'mm', triangles: 2, sizeMm: { x: 10, y: 10, z: 5 }, mesh: meshToBase64(tris), relief: true, opened: true }],
  });
  const oldDoc = (part, joint) => ({ ...emptyDocument(), geometry: { joints: [['j_origin', { x: 0, y: 0, fixed: true }], [joint, { x: 3, y: 4 }]], shapes: [], constraints: [] }, hosts: { shaper: oldSidecar(part) } });
  const store = mkStore();
  const d = await store.newDesign('Old design');
  await store.save(oldDoc('stl-1', 'jOld'), { app: 'shaper', id: d.id });
  await store.open(d.id);
  const untitled = oldDoc('stl-2', 'jUnsaved');
  await store.updateBuffer(() => ({ v: 2, activeKey: 'k1-old', currentId: d.id, tabs: [
    { key: 'k1-old', designId: d.id, name: 'Old design', content: false, saveOk: true, doc: oldDoc('stl-1', 'jOld'), view: null, hostSessions: {}, file: null },
    { key: 'k2-old', designId: null, name: 'Untitled', content: true, saveOk: true, doc: untitled, view: null, hostSessions: {}, file: null },
  ] }));
  const r = rig({ store });
  await r.buf.restore();
  r.buf.start();
  await ticks(4);
  eq(r.buf.tabs().map((x) => [x.name, x.stored, x.needsSavePrompt]), [['Old design', true, null], ['Untitled', false, 'unsaved']],
    '13: both tabs back: the stored one asks nothing (no false prompt), the unsaved Untitled asks as it did');
  eq([jointIds({ geometry: { joints: [...r.st.joints.entries()] } }), captureShaperDoc().stl.map((e) => e.name)], [['jOld'], ['old.stl']], '13: the old design shown, its STL source with it');
  eq(r.saves.length, 0, '13: showing it writes nothing');
  await idle(r, '13: the old design');
  step(r.st, 'jNew');
  await saved(r, '13: an edit (a real save is not skipped)', (doc) => {
    eq(jointIds(doc), ['jNew', 'jOld'], '13: saved');
    const e = doc.hosts.shaper.stl[0], reg = doc.hosts.shaper.regions['loop:r'];
    eq([typeof e.mesh, e.mesh === meshToBase64(tris), typeof e.meshHash, typeof reg.levelsHash, reg.levels.length], ['string', true, 'string', 'string', 2], '13: saved with its text AND the hashes now');
  });
  await r.buf.activate('k2-old');
  await ticks(3);
  eq([jointIds({ geometry: { joints: [...r.st.joints.entries()] } }), r.buf.tabs()[1].needsSavePrompt], [['jUnsaved'], 'unsaved'], '13: the old Untitled: its drawing, it still asks');
  const s0 = r.saves.length;
  await r.buf.activate('k1-old');
  await ticks(3);
  eq([jointIds({ geometry: { joints: [...r.st.joints.entries()] } }), r.saves.length - s0], [['jNew', 'jOld'], 0], '13: back on the stored design: nothing saved again');
  r.buf.stop();
}
console.log(`buffer-version-1136-node: ${checks} checks passed`);
process.exit(0);
