// tests/trace-host-revision-1201-node.test.js — TASK 1201 / 1201b: Trace's document buffer provides hostRevision
// via createTraceSidecar (apps/trace/src/trace-sidecar.js), so document-buffer-core's versionKey() is non-null:
//   1. An idle Trace with a big design does NOT re-serialise on every 1.5 s poll (0 getHostData reads, 0 saves).
//   2. A colour merge (mergeManyInto), a separate (separateGroup), and a reconcile (reconcileMerges) each cause
//      EXACTLY ONE save holding the new colorMerges, then return to 0 idle reads; a no-op reconcile writes nothing.
//   3. A param change and an import (staticShapeIds) each save once then return to 0 idle reads.
import assert from 'node:assert';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { createProjectStore, createMemoryAdapter } from '../packages/ui/project-store.js';
import { createTraceSidecar } from '../apps/trace/src/trace-sidecar.js';
import { mergeManyInto, separateGroup, reconcileMerges } from '../packages/core/trace/index.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = 25;
const ticks = (n) => sleep(POLL * n + 15);

const win = new Window({ url: 'http://127.0.0.1/apps/trace/index.html', width: 1280, height: 800 });
win.requestAnimationFrame = () => 1;
win.cancelAnimationFrame = () => {};
for (const k of ['document', 'window', 'HTMLElement', 'SVGElement', 'Node', 'navigator', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'Event', 'CustomEvent', 'DOMParser', 'XMLSerializer']) {
  try { Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true }); } catch (_) {}
}
globalThis.window = win;
globalThis.document = win.document;
win.document.body.innerHTML = `
  <div id="tab-edit">
    <div id="edit-empty"></div>
    <div id="design-ribbon" hidden></div>
    <div id="design-body" hidden>
      <svg id="design-canvas" viewBox="-300 -200 600 400"></svg>
    </div>
  </div>`;

let t = 5000;
let seq = 0;
const baseStore = createProjectStore({
  adapter: createMemoryAdapter(),
  legacySource: async () => null,
  idFn: () => 'tr_' + (++seq),
  now: () => ++t,
  channel: null,
});
const saves = [];
const store = { ...baseStore, save: async (d, o) => { saves.push(d); return baseStore.save(d, o); } };

// Pre-create a named design with 2,000 shapes (4,000 joints) so re-serialisation would be expensive
const created = await baseStore.newDesign('BigTrace');
await baseStore.open(created.id);

let hostReads = 0;
const sidecar = createTraceSidecar();
sidecar.setImageName('big-photo');

const { mountEdit, getEditBuffer, importToEdit } = await import('../apps/trace/src/edit-view.js');
const controller = mountEdit({
  isActive: () => true,
  getHostData: () => { hostReads++; return sidecar.getHostData(); },
  hostRevision: sidecar.revision,
  applyHost: (side) => {
    sidecar.setColorMerges(side && side.colorMerges);
    if (side && side.params) sidecar.setParams(side.params);
    if (side && side.imageName) sidecar.setImageName(side.imageName);
  },
  bufferSeams: { store, pollMs: POLL, doc: win.document, win },
});

const buf = getEditBuffer();
await buf.ready;

// Populate 2,000 shapes / 4,000 joints in one step and let autosave settle
controller.state.saveState('seed big trace');
for (let i = 0; i < 2000; i++) {
  const a = controller.engine.genJ();
  const b = controller.engine.genJ();
  controller.engine.addJoint(a, i * 2, 0, false);
  controller.engine.addJoint(b, i * 2 + 1, 1, false);
  controller.engine.addShape({ id: 'tr_big_' + i, type: 'line', joints: [a, b] });
}
await ticks(6);
assert.ok(saves.length >= 1, 'initial big design saved');
assert.strictEqual(saves[saves.length - 1].geometry.shapes.length, 2000, 'saved doc has all 2,000 shapes');

const assertIdle = async (label, n = 12) => {
  const r0 = hostReads, s0 = saves.length;
  await ticks(n);
  assert.strictEqual(hostReads - r0, 0, `${label}: ${n} idle ticks must read sidecar 0 times (got ${hostReads - r0})`);
  assert.strictEqual(saves.length - s0, 0, `${label}: ${n} idle ticks must write 0 saves (got ${saves.length - s0})`);
};

// 1. Idle over 12 poll ticks: MUST NOT call getHostData or re-serialise/save
await assertIdle('1: idle big design');
console.log('PASS idle big design: 0 getHostData reads and 0 saves across 12 poll ticks');

// 2. Colour merge (mergeManyInto via sidecar setter): EXACTLY ONE save holding the new colorMerges, then idle
{
  const s0 = saves.length;
  sidecar.colorMerges = mergeManyInto(sidecar.colorMerges, ['#e02828', '#8e1018'], '#ff7a6b');
  await ticks(6);
  assert.strictEqual(saves.length - s0, 1, `merge must trigger exactly 1 save (got ${saves.length - s0})`);
  assert.deepStrictEqual(
    saves[saves.length - 1].hosts.trace.colorMerges,
    [{ target: '#ff7a6b', members: ['#ff7a6b', '#e02828', '#8e1018'] }],
    'saved sidecar holds merged colorMerges'
  );
  await assertIdle('2: after colour merge');
  console.log('PASS colour merge: exactly 1 save with new colorMerges, then 0 idle reads');
}

// 3. Colour separate (separateGroup via sidecar setter): EXACTLY ONE save holding empty colorMerges, then idle
{
  const s0 = saves.length;
  sidecar.colorMerges = separateGroup(sidecar.colorMerges, '#ff7a6b');
  await ticks(6);
  assert.strictEqual(saves.length - s0, 1, `separate must trigger exactly 1 save (got ${saves.length - s0})`);
  assert.deepStrictEqual(saves[saves.length - 1].hosts.trace.colorMerges, [], 'saved sidecar cleared separated group');
  await assertIdle('3: after colour separate');
  console.log('PASS colour separate: exactly 1 save with updated colorMerges, then 0 idle reads');
}

// 4. Re-trace reconcile (reconcileMerges via sidecar setter):
//    first establish a merge, let it save, then reconcile against a slightly drifted palette -> EXACTLY ONE save
{
  sidecar.colorMerges = mergeManyInto(sidecar.colorMerges, ['#e02828'], '#ff7a6b');
  await ticks(6);
  await assertIdle('4a: before reconcile');

  const s0 = saves.length;
  const driftedPalette = [
    { hex: '#fe7869', share: 40, area: 400, pathCount: 2 },
    { hex: '#de2a2a', share: 30, area: 300, pathCount: 2 },
    { hex: '#1e48d8', share: 30, area: 300, pathCount: 2 },
  ];
  sidecar.colorMerges = reconcileMerges(driftedPalette, sidecar.colorMerges);
  await ticks(6);
  assert.strictEqual(saves.length - s0, 1, `reconcile with drifted colours must trigger exactly 1 save (got ${saves.length - s0})`);
  assert.deepStrictEqual(
    saves[saves.length - 1].hosts.trace.colorMerges,
    [{ target: '#fe7869', members: ['#fe7869', '#de2a2a'] }],
    'saved sidecar holds reconciled colorMerges'
  );
  await assertIdle('4b: after reconcile');

  // Reconciling again against the exact same palette is a no-op -> 0 reads, 0 saves
  const rNoop = hostReads, sNoop = saves.length;
  sidecar.colorMerges = reconcileMerges(driftedPalette, sidecar.colorMerges);
  await ticks(8);
  assert.strictEqual(hostReads - rNoop, 0, 'no-op reconcile causes 0 reads');
  assert.strictEqual(saves.length - sNoop, 0, 'no-op reconcile causes 0 saves');
  console.log('PASS reconcile: exactly 1 save on change, 0 saves on no-op, then 0 idle reads');
}

// 5. Sidecar param change bumps revision -> exactly 1 save, then idle again
{
  const s0 = saves.length;
  sidecar.setParams({ threshold: 92 });
  await ticks(6);
  assert.strictEqual(saves.length - s0, 1, `param change must trigger exactly 1 save (got ${saves.length - s0})`);
  assert.strictEqual(saves[saves.length - 1].hosts.trace.params.threshold, 92, 'saved sidecar has updated threshold');
  await assertIdle('5: after param change');
  console.log('PASS param change: 1 save then 0 idle reads');
}

// 6. Import via importToEdit marks shapes static -> staticLayer.revision() bumps -> saves staticShapeIds, then idle
{
  const s0 = saves.length;
  const svgText = fs.readFileSync(new URL('./fixtures/svg/import-basic.svg', import.meta.url), 'utf8');
  const res = importToEdit(svgText, 'import-basic.svg');
  assert(res.ok, 'importToEdit succeeded');
  await ticks(6);
  assert.ok(saves.length > s0, 'import triggered save');
  const afterImp = saves[saves.length - 1];
  assert.ok(Array.isArray(afterImp.hosts.trace.staticShapeIds) && afterImp.hosts.trace.staticShapeIds.length === 4,
    'saved hosts.trace persists staticShapeIds (4 whole artwork shapes): ' + JSON.stringify(afterImp.hosts.trace.staticShapeIds));
  await assertIdle('6: after import');
  console.log('PASS import persists staticShapeIds then returns to 0 idle reads');
}

// 7. Static wiring check in apps/trace/src/app.js and edit-view.js
const appSrc = fs.readFileSync(new URL('../apps/trace/src/app.js', import.meta.url), 'utf8');
const editSrc = fs.readFileSync(new URL('../apps/trace/src/edit-view.js', import.meta.url), 'utf8');
assert(appSrc.includes('createTraceSidecar'), 'apps/trace/src/app.js uses createTraceSidecar');
assert(appSrc.includes('set colorMerges(v) { sidecar.setColorMerges(v); }'), 'all state.colorMerges writes go through sidecar.setColorMerges');
assert(appSrc.includes('hostRevision: sidecar.revision'), 'apps/trace/src/app.js wires sidecar.revision into mountEdit');
assert(editSrc.includes('hostRevision:'), 'apps/trace/src/edit-view.js wires hostRevision into createDocumentBuffer');
console.log('PASS static wiring checks');

buf.stop();
await win.happyDOM.close();
process.exit(0);
