// tests/fusion-no-op-1086-node.test.js — TASK 1086 (owner 2026-11-30: "yes even fusion", after task 1078): a FUSION selection brings in GEOMETRY ONLY: no operation is
// filed for its regions or chains. On the Shaper node page (tests/helpers/node-app.js); the payloads are the add-in's own output (tests/fixtures/sa7-slope, the
// multibody tests/fixtures/fusion-multibody-891.json) or built here, never an owner's design.
//  1. A Fusion 2.5D payload (an Outline outside, a Pocket, an Inside, a sloped pocket, an On line and a Guide path; Add selection: its selectionId): NO cut operation;
//     every region / chain keeps its model on its region (source = the payload's cut type and depth, the slope rings); the notice names no operation
//     ("Added <name>: N regions, M paths", the import's message: fusion-bridge.js shows it as the Prepare notice; the live test reads that notice). Each cut type then added from the operations toolbar on its shape cuts exactly what today's automatic operation cut:
//     the Shaper SVG byte for byte against the records the import filed before 1086 (fusion-import.js buildCutRecord + fileShape: the default record, the payload's
//     cut type and depth, the region's slope).
//  2. The add-in's sloped payloads (sa7-slope 02-drafted-pocket, 06-countersink: an Outline + a drafted Pocket / a countersunk Inside): the same, byte for byte.
//  3. The MULTIBODY payload (its Relief region and its Outline outside region): no cut operation (the Outline too); the Outline's Outside added: byte for byte.
//  4. The Fusion same-id update and SA-16 assign (they rename keys / set an EXISTING operation's shapes) still do what they did: an operation the user added on a
//     region keeps its id and settings across an update of the same selection, holding the region's new key; an assign puts the payload's shapes in the
//     targeted operation (its settings kept) and makes no other operation.
//  5. THE SELECTION BOARD (advisor ruling, owner 2026-12-01, option 3): no Stock operation comes in, and the board is the one the automatic Stock gave (byte for byte
//     with the toolbar's Stock, = today's automatic one); the add-in's SA-42 stock outline / top offset; Open / Insert STL keep their declared board.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import SettingsManager from '#core/settings-manager.js';
import { open } from './helpers/node-app.js';
import { storeOps, regionOf, captureStore, applyStore, opById } from '../apps/shaper/src/operations-store.js';
import { applyPrepare } from '../apps/shaper/src/shaper-doc.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { fileImportedOps } from './fusion-op-1086.js'; // today's automatic operations (the import's own call before 1086), the one definition the other tests use
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { importFusionSelection, mapFusionCutType } from '../apps/shaper/src/fusion-import.js';
import { getSelections, setSelections } from '../apps/shaper/src/selection-list.js';
import { forget as forgetPaths } from '../apps/shaper/src/op-paths.js';
import { resolveStock, getStock, setStock } from '../apps/shaper/src/stock.js';
import { planStock, partTopDepth, planReliefItems } from '../apps/shaper/src/cut-plan.js';
import { buildRelief } from '#core/relief-model.js';
import { drawingExtent } from '#core/geometry-bounds.js';
import { addOnRelief } from './relief-op-1078.js';
import { rect } from '#core/tool-ops.js';
import * as M from './helpers/stl-mesh.js';
import { pickOpen } from './bits-1111.js'; // TASK 1111: a new operation picks a bit (the test's subject is not the bit)

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const J = (v) => JSON.stringify(v);
const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
// a 40 x 30 x 12 block with a 20 x 14 x 4 pocket (tests/no-auto-op-1078-node.test.js's), built here
const SMALL = M.binaryStl(M.lofted({
  outer: [{ z: 12, pts: M.rect(0, 0, 40, 30) }, { z: 0, pts: M.rect(0, 0, 40, 30) }],
  cavities: [{ rings: [{ z: 12, pts: M.rect(8, 8, 28, 22) }, { z: 8, pts: M.rect(8, 8, 28, 22) }] }],
}));
const EVIDENCE = '.evidence/1086';
fs.mkdirSync(EVIDENCE, { recursive: true });

const line = (x1, y1, x2, y2) => ({ type: 'line', x1, y1, x2, y2 });
const rectSegs = (x, y, w, h) => [line(x, y, x + w, y), line(x + w, y, x + w, y + h), line(x + w, y + h, x, y + h), line(x, y + h, x, y)];
const region = (id, label, cutType, depthMm, segs, extra = {}) => ({ id, label, cutType, depthMm, outer: { closed: true, segments: segs }, holes: [], ...extra });
// a 2.5D selection as the add-in sends it (shaper-addin docs/SELECTION-BRIDGE.md 3.2): an Outline, a Pocket, a round Inside, a sloped pocket (SA-7 rings, top-down), two
// pocket regions alike (one operation before 1086: the import joined them), an On line path and a Guide path; Add selection (its selectionId)
const FLAT = {
  action: 'selection_data', version: 1, units: 'mm', coordSystem: { yAxis: 'up', frame: 'plane-2d' }, selectionId: 'sel-1086-flat',
  source: { kind: 'sketch', name: 'Panel', documentName: 'panel v3' }, stock: { thicknessMm: 12 },
  regions: [
    region('r0', 'Outline', 'outside', 12, rectSegs(0, 0, 120, 80)),
    region('r1', 'Pocket A', 'pocket', 4, rectSegs(10, 10, 30, 20)),
    region('r2', 'Pocket B', 'pocket', 4, rectSegs(10, 45, 30, 20)),
    region('r3', 'Hole', 'inside', 12, [{ type: 'circle', cx: 60, cy: 40, r: 6 }]),
    region('r4', 'Drafted', 'pocket', 6, rectSegs(80, 20, 30, 40), { slope: [
      { zFromTopMm: 0, segments: rectSegs(80, 20, 30, 40) },
      { zFromTopMm: 6, segments: rectSegs(83, 23, 24, 34) },
    ] }),
  ],
  chains: [
    { id: 'c0', label: 'Groove', cutType: 'online', depthMm: 2, segments: [line(10, 72, 110, 72)] },
    { id: 'c1', label: 'Mark', cutType: 'guide', depthMm: null, segments: [line(10, 76, 110, 76)] },
  ],
  warnings: [],
};

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const pv = () => app.prepare.view();
  const fresh = () => { app.modes.showMode('design'); app.prepare.ok(); st.clearDocument(); applyPrepare(null); app.modes.showMode('prepare'); };
  const cutOps = () => storeOps().filter((op) => op.type !== 'stock');
  const svg = () => { forgetPaths(); return shaperSvgOf(st, planEntries()); };
  const importIt = (p) => importFusionSelection(JSON.parse(J(p)), { controller: app.controller, prepare: app.prepare });
  // the operations toolbar's button with the shape picked (a NEW operation, open), its fields set, OK: the user's own operation
  const add = (key, type, fields = {}) => {
    app.prepare.ok();
    const i = key.indexOf(':');
    pv().setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1), ...(type === 'exterior' ? { pick: 'outline' } : {}) }]);
    app.prepare.addOperation(type); pickOpen(app); // TASK 1111: its bit
    for (const [f, v] of Object.entries(fields)) pv().setOpField(f, v);
    app.prepare.ok();
    return storeOps().filter((op) => op.type === type && op.geometry.some((r) => r.key === key)).pop();
  };
  // the payload item (region / chain) of each of the selection's keys, from what the import kept on its region (its source: the payload's type and depth)
  const typed = (keys) => keys.map((key) => ({ key, type: (regionOf(key).source || {}).cutType })).filter((k) => k.type);
  // TODAY'S AUTOMATIC OPERATIONS: the one call the import made per region / chain before 1086 (fusion-import.js buildCutRecord + fileShape, join on): tests/fusion-op-1086.js
  const autoFile = (keys) => fileImportedOps(st, keys);
  // the user's operations (one per shape, toolbar) vs today's automatic ones, from the store as the import left it
  const compare = (keys, what) => {
    const before = captureStore();
    const list = typed(keys);
    ok(list.length > 0, `${what}: the selection has typed shapes`);
    for (const { key, type } of list) ok(add(key, type), `${what}: a ${type} added on ${key}`);
    const user = svg();
    applyStore(before);
    autoFile(keys);
    const auto = svg();
    ok(auto.length > 200, `${what}: today's automatic operations cut`);
    eq(user, auto, `${what}: each cut type added from the toolbar cuts exactly what today's automatic operation cut (Shaper SVG, byte for byte)`);
    applyStore(before);
    return user;
  };

  // 1. a Fusion 2.5D selection
  {
    fresh();
    const res = importIt(FLAT);
    ok(res.ok, `2.5D: ${res.message}`);
    eq(cutOps().map((op) => op.type), [], '2.5D: NO cut operation (the regions and the paths come in in none)');
    eq(res.cutKeys.length, 7, '2.5D: its 5 regions and 2 paths came in');
    const want = [...FLAT.regions, ...FLAT.chains].map((it) => ({ cutType: mapFusionCutType(it.cutType), cutDepth: it.depthMm > 0 ? it.depthMm : 'unset' }));
    eq(res.cutKeys.map((k) => regionOf(k).source), want, '2.5D: every region / path keeps its model on its region (source: the payload\'s cut type and depth)');
    const drafted = regionOf(res.cutKeys[4]);
    eq([drafted.slope.kind, drafted.slope.rings.length], ['pocket', 2], '2.5D: the sloped pocket keeps its slope rings on its region');
    eq(res.message, 'Added Panel: 5 regions, 2 paths', '2.5D: the notice says what came in, no operation named');
    const entry = getSelections().find((e) => e.id === FLAT.selectionId);
    eq(entry.thicknessMm, 12, '2.5D: the selection keeps its stock thickness as its DATA (its entry: the parts\' thickness a Stock "From model" reads)');
    const user = compare(res.cutKeys, '2.5D');
    fs.writeFileSync(`${EVIDENCE}/flat-user-ops.svg`, user);
  }

  // 2. the add-in's sloped payloads
  for (const name of ['02-drafted-pocket', '06-countersink']) {
    fresh();
    const res = importIt({ ...fixture(`sa7-slope/${name}.json`), selectionId: `sel-1086-${name}` });
    ok(res.ok, `${name}: ${res.message}`);
    eq(cutOps().map((op) => op.type), [], `${name}: NO cut operation`);
    ok(res.cutKeys.some((k) => regionOf(k).slope), `${name}: its sloped region keeps its slope rings`);
    ok(!/pocket|outside|inside|exterior|interior/i.test(res.message), `${name}: the notice names no operation: ${res.message}`);
    compare(res.cutKeys, name);
  }

  // 3. the multibody payload: its Outline outside region too
  {
    fresh();
    const P = fixture('fusion-multibody-891.json').payload;
    const res = importIt(P);
    ok(res.ok, `multibody: ${res.message}`);
    eq(cutOps().map((op) => op.type), [], 'multibody: NO cut operation (neither the relief nor the Outline)');
    const outlineKey = res.cutKeys[1];
    eq(regionOf(outlineKey).source, { cutType: 'exterior', cutDepth: 5, through: true }, 'multibody: the Outline keeps its model (Outside, 5 mm; TASK 1089: through, as the payload says) on its region');
    ok(Array.isArray(regionOf(res.cutKeys[0]).levels), 'multibody: the Relief keeps its levels');
    compare([outlineKey], 'multibody Outline');
  }

  // 4. the same-id update and the SA-16 assign
  {
    fresh();
    const first = importIt(FLAT);
    const pocketKey = first.cutKeys[1];
    const mine = add(pocketKey, 'pocket', { cutDepth: 3 });
    const id = mine.id;
    // the same selection again, the Outline moved (a new signature) and the pockets as they were: the user's Pocket keeps its id and settings on the new key
    const moved = JSON.parse(J(FLAT));
    moved.regions[0].outer.segments = rectSegs(-5, -5, 130, 90);
    const upd = importIt(moved);
    ok(upd.ok && /^Updated Panel/.test(upd.message), `same-id update: ${upd.message}`);
    eq(cutOps().map((op) => op.id), [id], 'same-id update: the user\'s Pocket is the one operation (none filed for the update)');
    eq(opById(id).settings.cutDepth, 3, 'same-id update: its settings kept');
    eq(opById(id).geometry.map((r) => r.key), [upd.cutKeys[1]], 'same-id update: it holds the pocket region\'s new key');
    // SA-16 assign: the targeted operation gets the payload's shapes of the tokens; no other operation is made
    const tok = JSON.parse(J(FLAT));
    tok.regions[2].sources = ['tok-B'];
    tok.regions[1].sources = ['tok-A'];
    tok.assign = { opKey: id, tokens: ['tok-B'] };
    const asg = importIt(tok);
    ok(asg.ok, `assign: ${asg.message}`);
    eq(cutOps().map((op) => op.id), [id], 'assign: still the one operation');
    eq(opById(id).geometry.map((r) => r.key), [asg.cutKeys[2]], 'assign: it holds the assigned region (Pocket B)');
    eq(opById(id).settings.cutDepth, 3, 'assign: its settings kept');
  }

  // 5. THE SELECTION BOARD (owner ruling 2026-12-01: "the sim in Fusion needs a stock to realistically cut into"): no Stock operation comes in, and the design is cut from
  //    the board the automatic EMPTY Stock gave (cut-plan.js selectionBoard); the operations toolbar's Stock (nothing selected) makes exactly that Stock (= today's
  //    automatic one: an EMPTY Stock, Thickness From model): with it, every reading is byte for byte the same.
  const boardNow = () => J({
    board: resolveStock(st).board, stock: resolveStock(st).stock, planStock: planStock(st),
    drops: planEntries().filter((e) => e.rec.levels).map((e) => partTopDepth(e.planKey)),
    entries: planEntries().map((e) => ({ key: e.planKey, depth: e.rec.cutDepth, top: e.rec.levels ? e.rec.levels[0].z : null, n: e.rec.levels ? e.rec.levels.length : null })),
    svg: svg(),
  });
  const toolbarStock = () => { app.prepare.ok(); pv().setSelection([]); app.prepare.addOperation('stock'); app.prepare.ok(); return storeOps().find((op) => op.type === 'stock'); };
  for (const [name, payload, relief, board, drops] of [
    ['02-drafted-pocket', { ...fixture('sa7-slope/02-drafted-pocket.json'), selectionId: 'sel-1086-board' }, false, { kind: 'bounds', key: null, thickness: 19, thicknessFrom: 'model' }, []],
    ['multibody', fixture('fusion-multibody-891.json').payload, true, { kind: 'bounds', key: null, thickness: 19.05, thicknessFrom: 'default' }, [7.050002]],
  ]) {
    fresh();
    const res = importIt(payload);
    ok(res.ok, `board ${name}: ${res.message}`);
    eq(storeOps().map((op) => op.type), [], `board ${name}: NO operation at all (no Stock row)`);
    if (relief) addOnRelief(app); else fileImportedOps(st);
    const without = boardNow();
    eq(resolveStock(st).board, board, `board ${name}: the selection board (the one the automatic Stock gave: ${J(board)})`);
    eq(JSON.parse(without).drops.map((d) => +d.toFixed(6)), drops, `board ${name}: a relief sits on the Floor of that board as before (partTopDepth ${J(drops)})`);
    const s = toolbarStock();
    eq([s.geometry.length, s.settings.cutDepth], [0, 'model'], `board ${name}: the toolbar's Stock proposes the selection board (EMPTY, Thickness From model)`);
    eq(boardNow(), without, `board ${name}: with that Stock (= today's automatic one) every reading is byte for byte the same (board, stock, drops, depths, the Shaper SVG)`);
  }
  // the add-in's SA-42 stock (mode 'sketch': a picked sketch profile as the stock outline + thicknessMm + topOffsetMm): the selection board IS that outline (a profile,
  // in world coordinates: Y-up negated like the regions), its thickness thicknessMm, its top offset told with it; kept by the entry through a save (selection-list.js
  // sane); a Stock the user adds replaces it
  {
    fresh();
    const p = JSON.parse(J(FLAT));
    p.selectionId = 'sel-1086-sa42';
    p.stock = { mode: 'sketch', thicknessMm: 12, topOffsetMm: 2, sourceName: 'Stock sketch', outline: [{ closed: true, segments: rectSegs(-10, -10, 140, 100) }] };
    const res = importIt(p);
    ok(res.ok, `SA-42 stock: ${res.message}`);
    eq(storeOps().map((op) => op.type), [], 'SA-42 stock: NO operation');
    eq(resolveStock(st).board, { kind: 'profile', key: null, thickness: 12, thicknessFrom: 'model', topOffsetMm: 2 }, 'SA-42 stock: the board is the declared outline, 12 mm (From the parts), 2 mm above the part\'s top');
    const outer = resolveStock(st).stock.profile.outer;
    eq(outer.slice(0, -1).map(([x, y]) => `${x},${y}`).sort(), ['-10,-90', '-10,10', '130,-90', '130,10'], 'SA-42 stock: its outline in world coordinates (the payload frame, Y-up negated like the regions)');
    eq(outer[0], outer.at(-1), 'SA-42 stock: a closed ring');
    fileImportedOps(st);
    const rel = buildRelief({ stock: resolveStock(st).stock, items: planReliefItems(st, { ticked: true }), bounds: drawingExtent(st) });
    eq([rel.stockBox.minX, rel.stockBox.maxX, rel.stockBox.minY, rel.stockBox.maxY, rel.stockBox.thickness], [-10, 130, -90, 10, 12], 'SA-42 stock: the 3D board is that outline (no bounds margin), 12 mm thick');
    const e = getSelections().find((x) => x.id === 'sel-1086-sa42');
    eq(e.board.topOffsetMm, 2, 'SA-42 stock: the selection keeps it as its DATA');
    setSelections(getSelections());
    eq(resolveStock(st).board.topOffsetMm, 2, 'SA-42 stock: kept through the selection list\'s own read (a save / reload)');
    const s = toolbarStock();
    eq([s.settings.cutDepth, resolveStock(st).board], ['model', { kind: 'bounds', key: null, thickness: 12, thicknessFrom: 'model' }], 'SA-42 stock: a Stock the user adds replaces the selection board (its own, EMPTY: the bounds form, From the parts)');
    // an outline that does not close: said, and the board is the design's bounds
    fresh();
    const q = JSON.parse(J(p)); q.selectionId = 'sel-1086-open'; q.stock.outline = [{ closed: false, segments: rectSegs(-10, -10, 140, 100).slice(0, 3) }];
    const r2 = importIt(q);
    ok(r2.warnings.some((w) => /stock outline does not close/.test(w)), `an open stock outline is said: ${J(r2.warnings)}`);
    eq(resolveStock(st).board, { kind: 'bounds', key: null, thickness: 12, thicknessFrom: 'model', topOffsetMm: 2 }, 'an open stock outline: the bounds form, the top offset kept');
  }
  // a design with no Fusion selection keeps its declared board: Open STL (its height), Insert STL into a drawn plate (the declared record, untouched)
  {
    fresh();
    app.stl.openFile(SMALL, 'small.stl');
    eq(resolveStock(st).board, { kind: 'bounds', key: null, thickness: 12, thicknessFrom: 'default' }, 'Open STL: its board is the declared record (its height, 12 mm), as before');
    addOnRelief(app);
    eq(planEntries().filter((e) => e.rec.levels).map((e) => partTopDepth(e.planKey)), [0], 'Open STL: no board operation: the part\'s top at the stock\'s top, as before');
    fresh();
    setStock({ ...getStock(), thickness: 30 });
    app.modes.showMode('design');
    rect(st, -200, -120, -100, -40);
    app.engine.solve(500);
    app.modes.showMode('prepare');
    app.stl.insertFile(SMALL, 'small.stl');
    eq(resolveStock(st).board, { kind: 'bounds', key: null, thickness: 30, thicknessFrom: 'default' }, 'Insert STL: the design\'s board is its declared stock exactly as before (30 mm, untouched)');
    addOnRelief(app);
    eq(planEntries().filter((e) => e.rec.levels).map((e) => partTopDepth(e.planKey)), [0], 'Insert STL: no board operation: the part\'s top at the stock\'s top, as before');
    const s = toolbarStock();
    eq(s.settings.cutDepth, 'unset', 'Insert STL design: the toolbar\'s Stock starts as before (no selection board to propose)');
  }
} finally { await app.close(); }

console.log(`fusion-no-op-1086-node: ${checks} checks passed`);
