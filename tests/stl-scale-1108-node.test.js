// gate: exclusive
// tests/stl-scale-1108-node.test.js — TASK 1108 (owner 2026-12-03: "Can we scale stl in shaper?" ... "Exactly yes"): the Mesh card's SIZE is editable.
// Every mesh is BUILT IN THE TEST (tests/helpers/stl-mesh.js), never a stored binary.
//  1. the slicer (#core/stl-slice.js), pure: a part's per-axis SCALE ({ x, y, z }, in the turned frame) is applied in the ONE place the unit is
//     (orientedBounds / orientMesh): a slice at scale (2, 0.5, 4) is exactly the slice of the same mesh scaled by those factors (powers of two: the scaled
//     float32 mesh is exact), its bounds exact; a factor of 1.5 on one axis: that axis alone, bounds exact; scaleForSize: linked (all three by one ratio) vs
//     one axis alone; Units in x a scale; no scale = scale 1, 1, 1 = the slicer's output BEFORE this task, byte for byte (hashes of its payload and turned mesh
//     taken from the code before the change); a factor that is not a finite number above 0 is 1.
//  2. the app (Shaper through tests/helpers/node-app.js): the card shows Width / Length / Height fields; a typed Width with the link on scales the three in
//     proportion, the part's levels follow, its Roughing is kept (BUG-720's path), ONE undo step; Undo restores the size; unlinked, the Height alone; Units
//     and Up keep the factors; save + reopen keeps the size (the document entry says `scale` only when it is not 1, 1, 1: a part never resized is stored as
//     before, its keys unchanged; a document entry without one reads as 1, 1, 1).
//  3. the size fields' stepper: TASK 1126, each step (a hold's too) is a PENDING change of the card, nothing re-sliced, the release adds nothing; the card's OK re-slices
//     ONCE at the value shown; a stepper WITHOUT preview (every caller now) commits each step of a hold. (Each card change above is followed by the card's OK.)
//     On a fake clock (node:test mock.timers), as number-stepper-730-node.
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { mock } from 'node:test';
import { sliceStl, orientMesh, orientedBounds, scaleForSize, scaleOf, STL_SCALE_ONE } from '#core/stl-slice.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { getStlSource, onStlSourceChange } from '../apps/shaper/src/stl-source.js';
import { attachStepper, HOLD_DELAY_MS, HOLD_REPEAT_MS } from '../apps/shaper/src/number-stepper.js';
import { getStock } from '../apps/shaper/src/stock.js';
import { storeOps, regionOf } from '../apps/shaper/src/operations-store.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
// TASK 1124: the relief itself (its region's sourceSig names its own source: a scaled mesh and a scale are two sources of one relief)
const untimed = (r) => JSON.stringify({ payload: { ...r.payload, regions: r.payload.regions.map(({ sourceSig, ...g }) => g) }, info: { ...r.info, ms: 0, grid: { ...r.info.grid, ms: 0 } } });

const block = M.blockPocketHole(); // 120 x 80 x 19, a pocket and a through hole
const small = M.lofted({ outer: [{ z: 1, pts: M.rect(0, 0, 4, 3) }, { z: 0, pts: M.rect(0, 0, 4, 3) }], cavities: [{ rings: [{ z: 1, pts: M.rect(1, 1, 2, 2) }, { z: 0.5, pts: M.rect(1, 1, 2, 2) }] }] }); // 4 x 3 x 1 (inches)

// ── 1. the slicer ──
{
  // no scale = the slicer before TASK 1108, byte for byte (the hashes: JSON of the payload, the turned mesh's Float64 bytes, from the code before the change). TASK 1124:
  // the payloads re-taken (were 9a39dbf2f760459a, 1c7111b79069a438, b2c75a944ef8cf5a): the levels are sliced every 0.05 mm (#core/stl-slice.js STL_SLICE.stepMm) and the relief says its source (sourceSig); the
  // turned meshes unchanged
  // TASK 1138 (advisor's ruling): re-pinned: an STL is sliced every 0.25 mm again (#core/stl-slice.js STL_SLICE.stepMm; its Contour reads its height map) (the payloads were, 1124's 0.05 mm: de3d84ff4e654834, 54dd883ea4876f8c, ea24104ca780b986; the meshes unchanged)
  const OLD = [
    ['block', block, 'mm', '+Z', 'bf71d76791ce4f53', 'da3c555742e42459'],
    ['block', block, 'mm', '+X', 'e5aa0d4aed733bae', '79fcd48f41a0940e'],
    ['small', small, 'in', '+Z', '011d04f4c7af9c66', 'e510a9e546d2406e'],
  ];
  for (const [name, m, unit, up, payloadHash, meshHash] of OLD) {
    for (const scale of [undefined, null, { x: 1, y: 1, z: 1 }, STL_SCALE_ONE]) {
      const r = sliceStl(m, { name: 'p.stl', unit, up, scale });
      eq([hash(JSON.stringify(r.payload)), hash(Buffer.from(orientMesh(m, { unit, up, scale }).P.buffer))], [payloadHash, meshHash], `${name} ${unit} ${up}, scale ${JSON.stringify(scale)}: the output before TASK 1108, byte for byte`);
    }
  }

  // a scale of powers of two = the mesh scaled by them (float32-exact), sliced: the same slice exactly
  const k = { x: 2, y: 0.5, z: 4 };
  const scaledMesh = M.transformMesh(block, (x, y, z) => [x * k.x, y * k.y, z * k.z]);
  const a = sliceStl(block, { name: 'p.stl', scale: k }), b = sliceStl(scaledMesh, { name: 'p.stl' });
  eq(untimed(a), untimed(b), 'scale (2, 0.5, 4) = the mesh scaled by (2, 0.5, 4), sliced: the same payload and info, exactly');
  eq(a.info.sizeMm, { x: 240, y: 40, z: 76 }, 'its size: 120 x 2, 80 x 0.5, 19 x 4');
  eq([a.payload.stock.thicknessMm, a.payload.regions[0].depthMm], [76, 76], 'the part height (the depth and the stock) is the scaled one');
  eq(orientedBounds(block, { scale: k }), { minX: 0, minY: 0, minZ: 0, maxX: 240, maxY: 40, maxZ: 76 }, 'its bounds, exact');

  // one axis alone (x 1.5): that axis only, bounds exact
  const wide = sliceStl(block, { name: 'p.stl', scale: { x: 1.5, y: 1, z: 1 } });
  eq(wide.info.sizeMm, { x: 180, y: 80, z: 19 }, 'x 1.5 alone: 180 x 80 x 19');
  const plain = sliceStl(block, { name: 'p.stl' });
  eq(wide.payload.regions[0].levels.map((l) => l.zFromTopMm), plain.payload.regions[0].levels.map((l) => l.zFromTopMm), 'a plan scale leaves the levels\' depths as they were');

  // Up turns first, the scale is in the turned frame: +X up, x 2 = the turned part's width (the file's y) doubled
  eq(sliceStl(block, { name: 'p.stl', up: '+X', scale: { x: 2, y: 1, z: 1 } }).info.sizeMm, { x: 160, y: 19, z: 120 }, '+X up, x 2: the turned width (80) doubled');

  // Units x scale: the small part in inches (101.6 x 76.2 x 25.4 mm), scale (0.5, 0.5, 0.25)
  eq(sliceStl(small, { name: 'p.stl', unit: 'in', scale: { x: 0.5, y: 0.5, z: 0.25 } }).info.sizeMm, { x: 50.8, y: 38.1, z: 6.35 }, 'in x (0.5, 0.5, 0.25): 50.8 x 38.1 x 6.35 mm');

  // scaleForSize: linked (all three by one ratio) vs one axis alone
  const o = { rotation: null, up: '+Z', unit: 'mm' };
  eq(scaleForSize(block, { ...o, scale: null }, 'x', 60, { linked: true }), { x: 0.5, y: 0.5, z: 0.5 }, 'Width 60 linked: half of everything');
  eq(scaleForSize(block, { ...o, scale: null }, 'z', 38, { linked: false }), { x: 1, y: 1, z: 2 }, 'Height 38 alone: z 2, the plan kept');
  eq(scaleForSize(block, { ...o, scale: { x: 1, y: 1, z: 2 } }, 'x', 240, { linked: true }), { x: 2, y: 2, z: 4 }, 'Width 240 linked from (1, 1, 2): all doubled, the height stays twice as deep');
  eq(scaleForSize(block, { ...o, unit: 'in', scale: null }, 'y', 1016, { linked: false }), { x: 1, y: 0.5, z: 1 }, 'in: the size at scale 1 is the file read in inches (2032 mm long)');
  eq(scaleForSize(block, { ...o, up: '+X', scale: null }, 'z', 60, { linked: false }), { x: 1, y: 1, z: 0.5 }, '+X up: the turned height (the file\'s x, 120)');
  eq([scaleForSize(block, o, 'x', 0), scaleForSize(block, o, 'x', -5), scaleForSize(block, o, 'x', NaN), scaleForSize(block, o, 'w', 10)], [null, null, null, null], 'not a size above 0, or no such axis: null');
  const s60 = sliceStl(block, { name: 'p.stl', scale: scaleForSize(block, o, 'x', 60) });
  eq(s60.info.sizeMm, { x: 60, y: 40, z: 9.5 }, 'sliced at Width 60 linked: 60 x 40 x 9.5');

  // a factor that is not a finite number above 0 is 1
  eq(scaleOf({ x: 0, y: -2, z: NaN }), { x: 1, y: 1, z: 1 }, 'scaleOf: 0, -2, NaN -> 1');
  eq(scaleOf({ x: 2 }), { x: 2, y: 1, z: 1 }, 'scaleOf: a missing axis -> 1');
  eq(scaleOf('3'), { x: 1, y: 1, z: 1 }, 'scaleOf: not an object -> 1, 1, 1');
}

// ── 2. the app ──
const card = (app) => {
  const c = app.document.querySelector('#prepare-panel .stl-card');
  if (!c || c.hidden) return null;
  const v = (a) => c.querySelector(`.stl-dim[data-axis="${a}"] .cut-num`).value;
  return { x: v('x'), y: v('y'), z: v('z'), unit: c.querySelector('.stl-size-unit').textContent, linked: c.querySelector('.stl-link').getAttribute('aria-pressed') };
};
const typeSize = (app, axis, text) => {
  const input = app.document.querySelector(`#prepare-panel .stl-dim[data-axis="${axis}"] .cut-num`);
  app.press(input); input.select(); app.type(text); app.enter(); input.blur(); // a change: the typed size
};
// TASK 1126: a change of the card is pending until its OK (one slice, one undo step)
const okCard = (app) => { app.press(app.document.querySelector('#prepare-panel .stl-card .stl-ok')); const c = app.document.querySelector('#prepare-panel .stl-card'); if (c.dataset.open === 'false') app.press(c.querySelector('.stl-head')); }; // TASK 1153: OK folds the card: unfolded again for the next change, as the user does
// the relief part's levels (operations-store.js region: [{ z: depth from its top, loops: [[x, y, ...]] }]): the deepest, and the box round every level's loops
const levels = () => regionOf(reliefParts().at(-1)).levels;
const deepest = () => Math.max(...levels().map((l) => l.z));
const outerBox = () => {
  const pts = levels().flatMap((l) => l.loops.flat()), xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
{
  V2_PLAN.clear();
  SettingsManager.set('DOC_UNIT', 'mm');
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1108');
  {
    const app = await open({ host: 'shaper', profile });
    try {
      const st = app.state;
      const res = app.stl.openFile(M.binaryStl(block), 'block.stl');
      ok(res.ok, 'Open STL');
      const op = addOnRelief(app); // TASK 1078: the user's Roughing on the relief
      eq(card(app), { x: '120', y: '80', z: '19', unit: 'mm', linked: 'true' }, 'the card: Width / Length / Height 120 / 80 / 19 mm, linked');
      eq(app.document.querySelectorAll('#prepare-panel .stl-dim[data-axis] .cut-step').length, 6, 'each size field has the one − / + stepper');
      eq([...app.document.querySelectorAll('.stl-card .cut-field-label')].map((b) => b.textContent), ['Up', 'Units', 'Size', 'Z position'], 'the row labels as before (TASK 1121: + Z position, under the sizes)');
      eq([deepest(), getStock().thickness], [19, 19], 'the relief: 19 deep, the stock 19');

      // Width 60, linked: all three in proportion, the levels follow, the Roughing kept, one undo step
      const steps = st.history.length;
      typeSize(app, 'x', '60');
      eq(card(app), { x: '60', y: '40', z: '9.5', unit: 'mm', linked: 'true' }, 'Width 60 linked: 60 x 40 x 9.5');
      eq([st.history.length, deepest()], [steps, 19], 'TASK 1126: pending: nothing sliced yet');
      okCard(app);
      eq(card(app), { x: '60', y: '40', z: '9.5', unit: 'mm', linked: 'true' }, 'OK: 60 x 40 x 9.5');
      eq(st.history.length, steps + 1, 'ONE undo step');
      eq(getStlSource().scale, { x: 0.5, y: 0.5, z: 0.5 }, 'the source: scale 0.5, 0.5, 0.5');
      eq(deepest(), 9.5, 'the relief\'s levels follow: 9.5 deep');
      const b60 = outerBox();
      near(b60.w, 60, 0.11, 'the part\'s work area follows: 60 wide'); near(b60.h, 40, 0.11, '40 long');
      eq(storeOps().map((x) => [x.id, x.type]), [[op.id, 'roughing']], 'its Roughing is kept (BUG-720\'s path)');
      eq(getStock().thickness, 9.5, 'an opened part: the stock thickness is its height, as a Units change sets it');

      // Undo: the previous size in one step; Redo
      st.undo();
      eq([card(app).x, card(app).y, card(app).z, deepest()], ['120', '80', '19', 19], 'Undo: 120 x 80 x 19 again');
      st.redo();
      eq([card(app).x, card(app).z, deepest()], ['60', '9.5', 9.5], 'Redo: 60 x 40 x 9.5');

      // the stepper: + on the Width (linked) = the next whole mm (61), all three follow
      app.press(app.document.querySelector('#prepare-panel .stl-dim[data-axis="x"] .cut-step[data-d="1"]'));
      okCard(app);
      eq([card(app).x, card(app).y], ['61', String(Math.round(40 * 61 / 60 * 1000) / 1000)], 'Width + (linked): 61, the length in proportion');
      st.undo();

      // unlinked: the Height alone
      app.press(app.document.querySelector('#prepare-panel .stl-link'));
      eq(card(app).linked, 'false', 'the link toggle: off');
      typeSize(app, 'z', '38'); okCard(app);
      eq(card(app), { x: '60', y: '40', z: '38', unit: 'mm', linked: 'false' }, 'unlinked, Height 38: only the height');
      eq(getStlSource().scale, { x: 0.5, y: 0.5, z: 2 }, 'scale 0.5, 0.5, 2');
      eq(deepest(), 38, 'the levels follow: 38 deep');
      eq(storeOps().map((x) => x.id), [op.id], 'the Roughing still kept');

      // a value that is not a size: put back, nothing changes
      const before = st.history.length;
      typeSize(app, 'y', 'abc');
      eq([card(app).y, st.history.length], ['40', before], 'not a size: the field shows 40 again, no undo step');
      typeSize(app, 'y', '0');
      eq([card(app).y, st.history.length], ['40', before], '0: put back');

      // Units / Up keep the factors (relative)
      app.press(app.document.querySelector('.stl-units .cut-preset[data-value="in"]')); okCard(app);
      eq(card(app), { x: '1524', y: '1016', z: '965.2', unit: 'mm', linked: 'false' }, 'Units in: the factors kept (120 in x 0.5 = 1524 mm; 19 in x 2 = 965.2 mm)');
      st.undo();
      app.press(app.document.querySelector('.stl-ups .cut-preset[data-value="+X"]')); okCard(app);
      eq(card(app), { x: '40', y: '9.5', z: '240', unit: 'mm', linked: 'false' }, 'Up +X: the factors stay on the turned axes (80 x 0.5, 19 x 0.5, 120 x 2)');
      st.undo();
      eq([card(app).x, card(app).z], ['60', '38'], 'undo: 60 x 40 x 38');

      // the document unit: the fields show inches, a typed inch size is read in inches
      SettingsManager.set('DOC_UNIT', 'in');
      eq(card(app).unit, 'in', 'the unit beside the fields follows the document');
      typeSize(app, 'z', '1'); okCard(app);
      near(getStlSource().sizeMm.z, 25.4, 1e-6, 'Height 1 (in): 25.4 mm');
      SettingsManager.set('DOC_UNIT', 'mm');
      st.undo();

      const d = await app.storedDoc();
      const [s] = d.hosts.shaper.stl;
      eq(s.scale, { x: 0.5, y: 0.5, z: 2 }, 'the document stores the scale');
      eq(Object.keys(s), ['part', 'name', 'up', 'rotation', 'unit', 'scale', 'triangles', 'sizeMm', 'mesh', 'meshHash', 'relief', 'opened'], '... beside the other fields');
    } finally { await app.close(); }
  }
  {
    const app = await open({ host: 'shaper', profile });
    try {
      app.modes.showMode('prepare');
      eq(card(app), { x: '60', y: '40', z: '38', unit: 'mm', linked: 'true' }, 'reopened: 60 x 40 x 38 (the link toggle starts on)');
      eq(getStlSource().scale, { x: 0.5, y: 0.5, z: 2 }, 'reopened: the scale');
      app.press(app.document.querySelector('.stl-ups .cut-preset[data-value="-Z"]')); okCard(app);
      eq([card(app).x, card(app).y, card(app).z], ['60', '40', '38'], 'reopened, Up -Z slices the stored mesh at the stored scale');
    } finally { await app.close(); }
  }
}
{
  // a part never resized is stored as before (no `scale`); an entry without one reads as 1, 1, 1 and is written back the same
  V2_PLAN.clear();
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1108 plain');
  let saved = null;
  {
    const app = await open({ host: 'shaper', profile });
    try {
      app.stl.openFile(M.binaryStl(block), 'block.stl');
      saved = (await app.storedDoc()).hosts.shaper.stl;
      eq(Object.keys(saved[0]), ['part', 'name', 'up', 'rotation', 'unit', 'triangles', 'sizeMm', 'mesh', 'meshHash', 'relief', 'opened'], 'never resized: the entry as before TASK 1108 (no scale)');
    } finally { await app.close(); }
  }
  {
    const app = await open({ host: 'shaper', profile });
    try {
      app.modes.showMode('prepare');
      eq(getStlSource().scale, { x: 1, y: 1, z: 1 }, 'an entry without a scale: 1, 1, 1');
      eq(card(app), { x: '120', y: '80', z: '19', unit: 'mm', linked: 'true' }, 'it opens as before: 120 x 80 x 19');
      eq((await app.storedDoc()).hosts.shaper.stl, saved, 'written back: the same entry');
    } finally { await app.close(); }
  }
}

// ── 3. the stepper (TASK 1126: a step is a pending change of the card) ──
{
  V2_PLAN.clear();
  SettingsManager.set('DOC_UNIT', 'mm');
  const app = await open({ host: 'shaper' });
  const win = app.document.defaultView;
  const ptr = (el, type) => el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerType: 'touch' }));
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    // a stepper WITHOUT preview (the cut card's, the stock card's, the Review's): each step of a hold is committed, as before
    const wrap = app.document.createElement('div'), input = app.document.createElement('input'); wrap.appendChild(input); app.document.body.appendChild(wrap);
    let value = 5;
    const commits = [];
    attachStepper(input, { step: { mm: 1, in: 1 / 16 }, positive: true }, { unit: () => 'mm', toDoc: (n) => n, read: () => value, commit: (n) => { commits.push(n); value = n; } }, { label: 'plain' });
    const plus = input.parentNode.querySelector('.cut-step[data-d="1"]');
    ptr(plus, 'pointerdown'); mock.timers.tick(HOLD_DELAY_MS); for (let k = 0; k < 4; k++) mock.timers.tick(HOLD_REPEAT_MS);
    eq(commits, [6, 7, 8, 9, 10], 'no preview: a hold commits each step (the press + 4 repeats), unchanged');
    ptr(app.document, 'pointerup');
    eq(commits.length, 5, 'no preview: the release commits nothing more');
    wrap.remove();

    const st = app.state;
    app.stl.openFile(M.binaryStl(block), 'block.stl');
    const op = addOnRelief(app);
    let changes = 0;
    const off = onStlSourceChange(() => { changes++; });
    const zPlus = app.document.querySelector('#prepare-panel .stl-dim[data-axis="z"] .cut-step[data-d="1"]');
    const zField = app.document.querySelector('#prepare-panel .stl-dim[data-axis="z"] .cut-num');
    // TASK 1126: a hold on Height + steps the card's PENDING size at each step (no slice: nothing to wait for), the release adds nothing; OK = ONE re-slice at it
    const h0 = st.history.length;
    ptr(zPlus, 'pointerdown');
    eq([zField.value, getStlSource().sizeMm.z, changes, st.history.length], ['20', 19, 0, h0], 'the press: 20 shown, nothing re-sliced');
    mock.timers.tick(HOLD_DELAY_MS); for (let k = 0; k < 4; k++) mock.timers.tick(HOLD_REPEAT_MS);
    eq([zField.value, getStlSource().sizeMm.z, changes, st.history.length], ['24', 19, 0, h0], 'held: 24 shown (the press + 4 repeats), still nothing re-sliced');
    ptr(app.document, 'pointerup');
    mock.timers.tick(10 * HOLD_REPEAT_MS);
    eq([zField.value, changes, st.history.length], ['24', 0, h0], 'the release: 24 pending, no more steps, nothing re-sliced');
    okCard(app);
    eq([changes, st.history.length, getStlSource().sizeMm.z, zField.value], [1, h0 + 1, 24, '24'], 'OK: ONE re-slice (one source change, one undo step) at 24');
    eq(card(app).x, String(Math.round(120 * 24 / 19 * 1000) / 1000), 'linked: the width followed (120 x 24 / 19)');
    eq(storeOps().map((x) => x.id), [op.id], 'the Roughing kept');
    // a single tap: pending; OK: one re-slice
    app.press(zPlus);
    eq([changes, zField.value], [1, '25'], 'a tap: 25 pending, no re-slice');
    okCard(app);
    eq([changes, getStlSource().sizeMm.z], [2, 25], 'OK: one re-slice, 25');
    off();
  } finally { mock.timers.reset(); await app.close(); }
}

console.log(`stl-scale-1108-node: ok (${checks} checks)`);
