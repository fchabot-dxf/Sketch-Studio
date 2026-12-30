// tests/trace-host-revision-1201-node.test.js — TASK 1201 (commit 2): Trace's document buffer provides hostRevision,
// so document-buffer-core's versionKey() is non-null and an idle Trace with a big design does NOT re-serialise on
// every 1.5 s poll, while real changes (trace params, imageName, imported staticShapeIds) still save immediately.
import assert from 'node:assert';
import fs from 'node:fs';
import { Window } from 'happy-dom';
import { createProjectStore, createMemoryAdapter } from '../packages/ui/project-store.js';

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
let hostRev = 0;
const hostState = { imageName: 'big-photo', params: { threshold: 128, blur: 0, colorMode: 'bw', simplify: 0, smooth: 0, outlineOnly: true } };

const { mountEdit, getEditBuffer, importToEdit } = await import('../apps/trace/src/edit-view.js');
const controller = mountEdit({
  isActive: () => true,
  getHostData: () => { hostReads++; return { imageName: hostState.imageName, params: { ...hostState.params } }; },
  hostRevision: () => `${hostRev}|${hostState.imageName}`,
  applyHost: (side) => {
    if (side && side.params) hostState.params = { ...hostState.params, ...side.params };
    if (side && side.imageName) hostState.imageName = side.imageName;
    hostRev++;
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
const lastSaved = saves[saves.length - 1];
assert.strictEqual(lastSaved.geometry.shapes.length, 2000, 'saved doc has all 2,000 shapes');

// 1. Idle over 12 poll ticks: MUST NOT call getHostData or re-serialise/save
const readsBeforeIdle = hostReads;
const savesBeforeIdle = saves.length;
await ticks(12);
assert.strictEqual(hostReads - readsBeforeIdle, 0, `idle big Trace design must not re-serialise on polls (got ${hostReads - readsBeforeIdle} reads in 12 ticks)`);
assert.strictEqual(saves.length - savesBeforeIdle, 0, 'idle big Trace design must not write saves');
console.log('PASS idle big design: 0 getHostData reads and 0 saves across 12 poll ticks');

// 2. Sidecar param change bumps hostRevision -> saved once, then idle again
hostState.params.threshold = 92;
hostRev++;
await ticks(6);
assert.ok(saves.length > savesBeforeIdle, 'param change triggered save');
assert.strictEqual(saves[saves.length - 1].hosts.trace.params.threshold, 92, 'saved sidecar has updated threshold');
const readsAfterParam = hostReads;
const savesAfterParam = saves.length;
await ticks(12);
assert.strictEqual(hostReads - readsAfterParam, 0, 'idle after param save: 0 reads across 12 ticks');
assert.strictEqual(saves.length - savesAfterParam, 0, 'idle after param save: 0 saves across 12 ticks');
console.log('PASS param change saves once then returns to 0 idle reads');

// 3. Import via importToEdit marks shapes static -> staticLayer.revision() bumps -> saves staticShapeIds, then idle
const svgText = fs.readFileSync(new URL('./fixtures/svg/import-basic.svg', import.meta.url), 'utf8');
const res = importToEdit(svgText, 'import-basic.svg');
assert(res.ok, 'importToEdit succeeded');
await ticks(6);
assert.ok(saves.length > savesAfterParam, 'import triggered save');
const afterImp = saves[saves.length - 1];
assert.ok(Array.isArray(afterImp.hosts.trace.staticShapeIds) && afterImp.hosts.trace.staticShapeIds.length === 10,
  'saved hosts.trace persists staticShapeIds (10): ' + JSON.stringify(afterImp.hosts.trace.staticShapeIds));
const readsAfterImport = hostReads;
await ticks(12);
assert.strictEqual(hostReads - readsAfterImport, 0, 'idle after import save: 0 reads across 12 ticks');
console.log('PASS import persists staticShapeIds then returns to 0 idle reads');

// 4. Static wiring check in apps/trace/src/app.js and edit-view.js
const appSrc = fs.readFileSync(new URL('../apps/trace/src/app.js', import.meta.url), 'utf8');
const editSrc = fs.readFileSync(new URL('../apps/trace/src/edit-view.js', import.meta.url), 'utf8');
assert(appSrc.includes('hostRevision: traceHostRevision'), 'apps/trace/src/app.js wires hostRevision into mountEdit');
assert(editSrc.includes('hostRevision:'), 'apps/trace/src/edit-view.js wires hostRevision into createDocumentBuffer');
console.log('PASS static wiring checks');

buf.stop();
await win.happyDOM.close();
process.exit(0);
