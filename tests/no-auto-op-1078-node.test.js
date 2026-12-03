// tests/no-auto-op-1078-node.test.js — TASK 1078 (owner 2026-11-30: "I dont want any automatic op added"): a part that comes in makes NO operation. On the Shaper
// node page (tests/helpers/node-app.js); every mesh is built in the test (tests/helpers/stl-mesh.js) or is the add-in's own output (tests/fixtures), never an owner's file.
//  1. OPEN STL: no operation; the part (its region) keeps its levels; the notice names no operation ("Added <file>: a relief, N levels"). A Roughing then added on
//     the part (the operations toolbar) cuts exactly what today's automatic one cut: the Shaper SVG byte for byte against the record the import filed before 1078
//     (fusion-import.js: fileShape(key, buildCutRecord(region)) = the default record, the payload's cut type and depth, the region's levels); a Contour added after
//     it, the same.
//  2. INSERT STL into a design with a plate in an Outside: the operations unchanged (no new one); the inserted part keeps its levels; a Roughing added on it: byte
//     for byte against today's (its own operation: join false).
//  3. The FUSION RELIEF payload (tests/fixtures/fusion-body-relief-887.json, the add-in's): no operation (TASK 1086: not even a Stock row); the levels on the
//     part; a Roughing added: byte for byte against today's. A Fusion 2.5D region (a pocket, no levels): TASK 1086 ("yes even fusion"): no Pocket filed either.
//  4. BUG-720 (advisor ruling, task 1078): a RE-SLICE (the STL card's Up) KEEPS the part's operations: a user Roughing (its step depth set) + a Contour on an STL
//     part, Up -Z: both still there, the same ids and settings, holding the new part; their paths are the new levels' (byte for byte against the same two
//     operations added on a part opened and turned -Z first). Before 1078 the re-slice dropped the Contour and reset the Roughing to a fresh automatic one.
//  Prepare's height map of a relief shows as soon as it comes in (advisor ruling, task 1078: read from the part's levels, not from the operations' records).
//  5. A design SAVED with an automatic Roughing (before 1078) keeps it: opened again, its operations are the saved ones, byte for byte.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import SettingsManager from '#core/settings-manager.js';
import { rect } from '#core/tool-ops.js';
import { findLoops } from '#core/loop-finder.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import { storeOps, regionOf, captureStore, applyStore } from '../apps/shaper/src/operations-store.js';
import { applyPrepare } from '../apps/shaper/src/shaper-doc.js';
import { keyOf, planEntries, fileShape } from '../apps/shaper/src/cut-plan.js';
import { defaultCutRecord } from '../apps/shaper/src/shaper.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { importFusionSelection } from '../apps/shaper/src/fusion-import.js';
import { getSelections } from '../apps/shaper/src/selection-list.js';
import { forget as forgetPaths } from '../apps/shaper/src/op-paths.js';
import { pickOpen, PICKED } from './bits-1111.js'; // TASK 1111: a new operation picks a bit (the test's subject is not the bit)

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const J = (v) => JSON.stringify(v);
// a 40 x 30 x 12 block with a 20 x 14 x 4 pocket off centre (Up -Z gives other levels)
const SMALL = M.binaryStl(M.lofted({
  outer: [{ z: 12, pts: M.rect(0, 0, 40, 30) }, { z: 0, pts: M.rect(0, 0, 40, 30) }],
  cavities: [{ rings: [{ z: 12, pts: M.rect(8, 8, 28, 22) }, { z: 8, pts: M.rect(8, 8, 28, 22) }] }],
}));
const BODY = JSON.parse(fs.readFileSync(new URL('./fixtures/fusion-body-relief-887.json', import.meta.url), 'utf8')).payload;
const EVIDENCE = '.evidence/1078';
fs.mkdirSync(EVIDENCE, { recursive: true });

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const pv = () => app.prepare.view();
  const notice = () => app.document.getElementById('prepare-notice').textContent;
  const fresh = () => { app.modes.showMode('design'); app.prepare.ok(); st.clearDocument(); applyPrepare(null); };
  // the operations toolbar's button with the part picked (a NEW operation, open), its fields set, OK: the user's own Roughing / Contour
  const add = (key, type, fields = {}) => {
    app.prepare.ok();
    const i = key.indexOf(':');
    pv().setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1) }]);
    app.prepare.addOperation(type);
    pickOpen(app); // TASK 1111: its bit
    for (const [f, v] of Object.entries(fields)) pv().setOpField(f, v);
    app.prepare.ok();
    return storeOps().find((op) => op.type === type && op.geometry.some((r) => r.key === key));
  };
  // TODAY'S AUTOMATIC ROUGHING: the one call the import made for a relief region before 1078 (fusion-import.js buildCutRecord + fileShape)
  const autoRoughing = (key, depth, join = true) => fileShape(key, { ...defaultCutRecord(), ...PICKED, cutType: 'roughing', cutDepth: depth, levels: regionOf(key).levels }, st, { join }); // TASK 1111: with the same bit as the added one (PICKED)
  const svg = () => { forgetPaths(); return shaperSvgOf(st, planEntries()); };
  const partKey = (kind) => getSelections().filter((e) => e.kind === kind).pop().cutKeys[0];
  const cutOps = () => storeOps().filter((op) => op.type !== 'stock');
  const maps = () => app.document.querySelectorAll('#prepare-heightmap-group image.sk-heightmap').length; // Prepare's height maps (TASK 792)
  // the user's Roughing (+ Contour) vs today's automatic Roughing (+ the user's Contour) on the part `key`, from the store as the import left it
  const compare = (key, depth, what, join = true) => {
    const before = captureStore();
    add(key, 'roughing');
    const userR = svg();
    add(key, 'contour');
    const userRC = svg();
    applyStore(before);
    autoRoughing(key, depth, join);
    const autoR = svg();
    add(key, 'contour');
    const autoRC = svg();
    ok(/shaper:cutType="pocket"/.test(userR), `${what}: the added Roughing cuts (pocket paths)`);
    eq(userR, autoR, `${what}: the Roughing added on the part cuts exactly what today's automatic one cut (Shaper SVG, byte for byte)`);
    eq(userRC, autoRC, `${what}: + a Contour: byte for byte`);
    applyStore(before);
    return { userR, userRC };
  };

  // 1. OPEN STL
  {
    fresh();
    const res = app.stl.openFile(SMALL, 'small.stl');
    const n = res.info.sections;
    ok(res.ok, `Open STL: ${res.message}`);
    eq(storeOps().map((op) => op.type), [], 'Open STL: NO operation');
    const key = partKey('stl');
    eq(regionOf(key).levels.length, n, `Open STL: the part (its region) keeps its ${n} levels`);
    eq(notice(), `Added small.stl: a relief, ${n} levels`, 'the notice names no operation');
    eq(maps(), 1, 'Open STL: Prepare shows the part height map at once (advisor ruling: read from the part, in no operation)');
    const r = compare(key, 12, 'Open STL');
    add(key, 'roughing');
    eq(maps(), 1, 'Open STL: the same one height map with its Roughing added');
    fs.writeFileSync(`${EVIDENCE}/open-user-roughing.svg`, r.userR);
  }

  // 2. INSERT STL into a design with a plate in an Outside
  {
    fresh();
    app.modes.showMode('design');
    const plate = rect(st, -200, -120, -100, -40);
    app.engine.solve(500);
    const plateKey = keyOf('loop', findLoops(st).find((l) => plate.lines.every((e) => l.edges.includes(e))).id);
    app.modes.showMode('prepare');
    add(plateKey, 'exterior', { cutDepth: 6 });
    const opsBefore = J(storeOps());
    const res = app.stl.insertFile(SMALL, 'small.stl');
    ok(res.ok, `Insert STL: ${res.message}`);
    eq(J(storeOps()), opsBefore, 'Insert STL: the operations unchanged (no new one)');
    const key = partKey('stl');
    eq(regionOf(key).levels.length, res.info.sections, 'Insert STL: the part keeps its levels');
    ok(notice().startsWith(`Inserted small.stl: a relief, ${res.info.sections} levels`), `the notice: ${notice()}`);
    compare(key, 12, 'Insert STL', false);
  }

  // 3. THE FUSION RELIEF payload; a Fusion 2.5D region unchanged
  {
    fresh();
    app.modes.showMode('prepare');
    const res = importFusionSelection(JSON.parse(J(BODY)), { controller: app.controller, prepare: app.prepare });
    ok(res.ok, `Fusion relief: ${res.message}`);
    eq(storeOps().map((op) => op.type), [], 'Fusion relief: no operation (TASK 1086: no Stock row either; its board is the selection board)');
    const key = partKey('body');
    eq(regionOf(key).levels.length, BODY.regions[0].levels.length, 'Fusion relief: the part keeps its levels');
    eq(maps(), 1, 'Fusion relief: Prepare shows its height map at once');
    const r = compare(key, BODY.regions[0].depthMm, 'Fusion relief');
    fs.writeFileSync(`${EVIDENCE}/fusion-user-roughing.svg`, r.userR);

    fresh();
    const seg = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
    const pocket = { action: 'selection_data', version: 1, units: 'mm', selectionId: 'sel-1078-flat', source: { kind: 'sketch', name: 'Flat', documentName: 'flat v1' },
      regions: [{ id: 'r1', label: 'Pocket', cutType: 'pocket', depthMm: 4, outer: { closed: true, segments: [seg(0, 0, 30, 0), seg(30, 0, 30, 20), seg(30, 20, 0, 20), seg(0, 20, 0, 0)] }, holes: [] }],
      chains: [], stock: { thicknessMm: 12 } };
    const flat = importFusionSelection(pocket, { controller: app.controller, prepare: app.prepare });
    ok(flat.ok, `Fusion 2.5D: ${flat.message}`);
    eq(storeOps().map((op) => op.type).sort(), [], 'TASK 1086 ("yes even fusion"): a Fusion 2.5D region files no Pocket either, and no Stock (tests/fusion-no-op-1086-node.test.js)');
  }

  // 4. BUG-720: a RE-SLICE keeps the part's operations
  {
    fresh();
    app.stl.openFile(SMALL, 'small.stl');
    const key0 = partKey('stl');
    const rough = add(key0, 'roughing', { stepDepth: 0.5 });
    const cont = add(key0, 'contour');
    eq(rough.settings.stepDepth, 0.5, 'the user Roughing: its step depth set');
    const opsBefore = cutOps().map((op) => ({ id: op.id, type: op.type, settings: op.settings }));
    const svgBefore = svg();
    const rs = app.stl.reslice({ up: '-Z' });
    ok(rs.ok, `re-slice Up -Z: ${rs.message}`);
    const key1 = partKey('stl');
    ok(key1 !== key0, 'the re-sliced part is a new shape');
    eq(cutOps().map((op) => ({ id: op.id, type: op.type, settings: op.settings })), opsBefore, 'BUG-720: both operations still there, the same ids and settings');
    eq(cutOps().map((op) => op.geometry.map((r) => r.key)), [[key1], [key1]], 'BUG-720: each holds the re-sliced part');
    eq(planEntries().find((e) => e.planKey === key1).rec.levels, regionOf(key1).levels, 'the Roughing reads the new levels');
    const svgAfter = svg();
    ok(svgAfter !== svgBefore, 'their paths changed with the levels');
    // the reference: the part opened and turned -Z first, then the same two operations added on it
    fresh();
    app.stl.openFile(SMALL, 'small.stl');
    app.stl.reslice({ up: '-Z' });
    const keyR = partKey('stl');
    add(keyR, 'roughing', { stepDepth: 0.5 });
    add(keyR, 'contour');
    eq(svgAfter, svg(), 'BUG-720: their paths are the new levels\' (byte for byte against the same operations on a part turned -Z first)');
    fs.writeFileSync(`${EVIDENCE}/reslice-kept.svg`, svgAfter);
  }
} finally { await app.close(); }

// 5. A design saved with an automatic Roughing keeps it
{
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'Auto 1078');
  let saved = null;
  {
    const a = await open({ host: 'shaper', profile });
    try {
      a.stl.openFile(SMALL, 'small.stl');
      const key = getSelections()[0].cutKeys[0];
      if (!storeOps().some((op) => op.type === 'roughing')) fileShape(key, { ...defaultCutRecord(), cutType: 'roughing', cutDepth: 12, levels: regionOf(key).levels }, a.state); // today's automatic Roughing (before 1078 the import made it)
      saved = await a.storedDoc();
    } finally { await a.close(); }
  }
  eq(saved.hosts.shaper.operations.map((op) => op.type), ['roughing'], 'the saved design has its automatic Roughing');
  const p2 = await createProfile();
  await createNamedDesign(p2, 'shaper', 'Saved 1078', saved);
  const b = await open({ host: 'shaper', profile: p2 });
  try {
    b.modes.showMode('prepare');
    eq(J(storeOps()), J(saved.hosts.shaper.operations), 'opened again: its operations are the saved ones, byte for byte (the Roughing is now the user\'s)');
  } finally { await b.close(); }
}

console.log(`no-auto-op-1078-node: ${checks} checks passed`);
