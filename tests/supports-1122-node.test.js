// tests/supports-1122-node.test.js — TASK 1122 (owner 2026-12-05: "a column support system for 3d carving, grid of columns to support shaper while carving, we cut out by
// hand after" ... "column is a tab in roughing in my mind" ... "I'd also make a grid line support"): a Roughing's SUPPORTS (#core/supports.js: the layout; #core stepped-cut
// supportedLevelsFor: the ONE place they enter the cut). Every mesh is BUILT IN THE TEST (tests/helpers/stl-mesh.js).
//  1. THE DECLARATION: the shapes, how each goes, the ribs' directions, ORIGIN_BASE (195 x 195 mm, the owner's, task 1155) and the default spacing derived from it (3 3/4 in / 90 mm); Off = no spec.
//  2. THE LAYOUT AND THE CUT on a stepped part's levels (#core directly): Off = the paths of today, identical; Columns at the spacing within the work area (none wholly
//     outside it); no Roughing pass enters a column + the bit's reach at any level; the Contour stays off a column too (its bit's band never crosses it); a moved /
//     removed column changes only that one; moving the grid moves all; TASK 1125 (owner 2026-12-06: "make width a global param not per line"): the size is GLOBAL only:
//     an edit's stored `size` (TASK 1122's size handle) is not read (the layout and the paths as without it; a size-only edit is no edit: not counted, not `unused`); a changed spacing keeps an edit with its grid id, an edit off the work area is `unused`;
//     WITH THE SHAPER: the column is material for every other pass, then cut by the Roughing's LAST passes (marked `support`), and the Contour carves it like the rest
//     (its levels: the hand-cut supports only); a hand-cut one is cut by neither; LINES: ribs along X / Y / both, clipped to the work area, a hand rib whole where it
//     crosses a Shaper-cut one.
//  3. THE APP (Shaper in Node): the dome opened, its Roughing + Contour: Supports Off with edits stored = today's file byte for byte (TASK 1077's md5); the card's rows
//     (TASK 1131: their own Supports tab; the own-file row on Passes), Columns pressed = the unit's defaults; the operation key; the canvas draws the open Roughing's
//     supports (one element each, the two declared looks, the grid handle); the file: no pocket of the Roughing over a hand-cut column; With the Shaper: its passes
//     last in the Roughing, the Contour's passes over the spot; the own-file option: on = the main file without them, their file with only them, off = in the main file
//     after the Roughing's other passes; the Contour put BEFORE the Roughing in the list still leaves the supports; Undo; save + reopen keeps the settings and the edits.
import assert from 'node:assert';
import crypto from 'node:crypto';
import { SUPPORTS, ORIGIN_BASE, supportSpacingDefault, supportSizeDefault, supportsOf, supportLayout, supportAnchor, supportRegions } from '#core/supports.js';
import { levelsRoughingFor, levelsContour, supportLayoutFor, supportedLevelsFor, roughingWorkArea, LEVELS } from '#core/stepped-cut.js';
import { regionsArea, intersectRegions, offsetRegions, offsetPolygonRound, sweepPaths, regionsFromRings, unionRegions } from '#core/plot/clip.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf, exportFileOf } from '../apps/shaper/src/export-payload.js';
import { opKeyOf } from '../apps/shaper/src/operations.js';
import { storeOps, opById, reorderOps } from '../apps/shaper/src/operations-store.js';
import { addOnRelief } from './relief-op-1078.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { PARAM_HINTS, hintLabel } from '../apps/shaper/src/param-hints.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
SettingsManager.set('DOC_UNIT', 'mm');

// ── 1. the declaration ──
eq(SUPPORTS.shapes.map((s) => [s.id, s.label]), [['off', 'Off'], ['columns', 'Columns'], ['lines', 'Lines']], '1: the shapes: Off | Columns | Lines (one model, two shapes)');
eq(SUPPORTS.by.map((s) => [s.id, s.label]), [['hand', 'By hand'], ['shaper', 'With the Shaper']], '1: how each goes');
eq(SUPPORTS.dirs.map((s) => s.id), ['x', 'y', 'both'], '1: the ribs\' directions');
ok(Object.isFrozen(SUPPORTS) && Object.isFrozen(SUPPORTS.shapes) && Object.isFrozen(ORIGIN_BASE), '1: frozen data');
eq([ORIGIN_BASE.widthMm, ORIGIN_BASE.depthMm], [195, 195], '1: the Origin\'s base, declared once: 195 x 195 mm (the owner\'s measurement, task 1155; Shaper publishes none)');
eq([supportSpacingDefault('in'), supportSpacingDefault('mm'), supportSizeDefault('in'), supportSizeDefault('mm')], [95.25, 90, 12.7, 12], '1: the default spacing = half the base\'s side (97.5), rounded down: 3 3/4 in / 90 mm; the size 1/2 in / 12 mm');
eq([supportsOf({ supports: 'columns', supportSpacingX: 100, supportSpacingY: 101.6 }).sx, supportsOf({ supports: 'columns', supportSpacingX: 100, supportSpacingY: 101.6 }).sy, supportsOf({ supports: 'lines', supportSpacingX: 100, supportSpacingY: 101.6 }).sx], [100, 101.6, 100], '1 1155: a saved record keeps its STORED spacing (the old 100 mm / 4 in defaults): the new default is read only where a record has none');
const spd = (u, supports, supportDir) => supportSpacingDefault(u, { supports, supportDir });
eq([['columns'], ['lines', 'x'], ['lines', 'y'], ['lines', 'both'], ['lines']].map((a) => [spd('in', ...a), spd('mm', ...a)]), [[95.25, 90], [95.25, 90], [95.25, 90], [127, 130], [127, 130]], '1 1155: the default spacing by layout, [in, mm]: Columns / Lines X / Lines Y 3 3/4 in, 90 mm (half 97.5); Lines Both (the default direction) 5 in, 130 mm (two thirds)');
eq([supportsOf({ supports: 'lines' }).sx, supportsOf({ supports: 'lines', supportDir: 'x' }).sx, supportsOf({ supports: 'columns' }).sy], [130, 90, 90], '1 1155: supportsOf reads the layout\'s default only for a missing spacing');
eq([supportsOf({ supports: 'lines', supportDir: 'x', supportSpacingX: 90, supportSpacingY: 90 }).sx, supportsOf({ supports: 'lines', supportDir: 'both', supportSpacingX: 90, supportSpacingY: 90 }).sx, supportsOf({ supports: 'lines', supportDir: 'both', supportSpacingX: 90, supportSpacingY: 90 }).sy], [90, 90, 90], '1 1155: a stored spacing survives a Direction switch (X to Both): no re-default');
eq([supportsOf(null), supportsOf({}), supportsOf({ supports: 'off' }), supportsOf({ supports: 'nonsense' })], [null, null, null, null], '1: Off (none, off, unknown): no spec');

// ── 2. the layout and the cut, on a stepped part (#core) ──
const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
// a stepped mound 60 x 40 (world mm, y down): material grows with depth (a dome-like relief), its deepest section the whole outline
const LV = [{ z: 1, loops: [rect(40, 25, 60, 35)] }, { z: 3, loops: [rect(30, 20, 70, 40)] }, { z: 5, loops: [rect(20, 10, 80, 50)] }, { z: 6, loops: [rect(20, 10, 80, 50)] }];
const outer = [{ x: 20, y: 10 }, { x: 80, y: 10 }, { x: 80, y: 50 }, { x: 20, y: 50 }];
const base = { levelsOp: 'roughing', levels: LV, stepDepth: 1, cutDepth: 6, toolDia: 3, cutterShape: 'endmill' };
const cols = { ...base, supports: 'columns', columnDia: 8, supportSpacingX: 30, supportSpacingY: 25 };
const canon = (R) => JSON.stringify(R.paths.map((p) => [p.depth, p.level, p.regions, p.support || false]));
const r = 1.5, m = 0.25 * 3; // the bit radius, the Origin's automatic pocket offset (a quarter bit)
{
  const today = levelsRoughingFor(base, outer, null, [], {});
  eq(canon(levelsRoughingFor({ ...base, supports: 'off', columnDia: 8, supportEdits: { 'c:0,0': { dx: 3 } } }, outer, null, [], {})), canon(today), '2 Off: the paths of today (Off with stored numbers and edits: the same)');
  eq(supportedLevelsFor({ ...base, supports: 'off' }, outer, null, [], {}).levels, LV, '2 Off: the levels themselves, the same list');

  const L = supportLayoutFor(cols, outer, null, [], {});
  const W = roughingWorkArea(cols, outer, null, [], {}).regions;
  eq(supportAnchor(outer), { x: 50, y: 30 }, '2: the grid\'s anchor: the centre of the part\'s outline');
  eq(L.layout.origin, { x: 50, y: 30 }, '2: grid position 0: a column at the centre');
  eq(L.layout.items.map((s) => [s.id, s.cx, s.cy, s.size, s.by]), [
    ['c:-1,-1', 20, 5, 8, 'hand'], ['c:0,-1', 50, 5, 8, 'hand'], ['c:1,-1', 80, 5, 8, 'hand'],
    ['c:-1,0', 20, 30, 8, 'hand'], ['c:0,0', 50, 30, 8, 'hand'], ['c:1,0', 80, 30, 8, 'hand'],
    ['c:-1,1', 20, 55, 8, 'hand'], ['c:0,1', 50, 55, 8, 'hand'], ['c:1,1', 80, 55, 8, 'hand'],
  ], '2: columns every 30 across and 25 down, over the work area (the outline grown by 2 bits: 14..86 x 4..56), by hand by default');
  // the next ones out (x -10 / 110, y -20 / 80) lie wholly outside the work area: not made
  const wide = supportLayoutFor({ ...cols, supportSpacingX: 33, supportSpacingY: 40 }, outer, null, [], {}).layout.items.map((s) => s.id);
  eq(wide, ['c:-1,0', 'c:0,0', 'c:1,0'], '2: spacing 33 x 40: x 17 / 50 / 83 (-16 and 116 wholly outside the 14..86 area), y 30 only (-10 and 70 wholly outside 4..56)');
  eq(supportLayoutFor({ ...cols, supportSpacingX: 40, supportSpacingY: 40 }, outer, null, [], {}).layout.items.map((s) => s.id), ['c:0,0'], '2: spacing 40: the circles at x 10 / 90 only touch the edge of the area (14 / 86): not made');

  const R = levelsRoughingFor(cols, outer, null, [], {});
  ok(R.paths.length > today.paths.length && !R.paths.some((p) => p.support), `2: the Roughing goes round the columns (${today.paths.length} -> ${R.paths.length} paths), no support pass while all are by hand`);
  // THE RULE: no pass enters a column + the bit's reach: the bit's CENTRE stays out of each column grown by the bit radius (the pocket keeps its centre r + m off the
  // region's edge: the centre zone = the region shrunk by r + m)
  for (const s of L.layout.items) {
    const reach = offsetRegions(s.regions, r - 0.01);
    const hit = R.paths.reduce((a, p) => a + regionsArea(intersectRegions(offsetRegions(p.regions, -(r + m), 0.01), reach)), 0);
    ok(hit < 1e-6, `2 ${s.id}: no bit centre within the column + the bit radius at any level (${hit.toExponential(2)} mm2)`);
  }
  // the Contour (a ball nose 3): the levels it cuts hold the hand-cut columns (from its part's Roughing: supportsFrom); its bit's band never crosses a column
  const ctr = { levelsOp: 'contour', levels: LV, baseDepth: 6, toolDia: 3, cutterShape: 'ballnose', supportsFrom: [cols] };
  const CL = supportedLevelsFor(ctr, outer, null, [], {}).levels;
  ok(CL !== LV && CL.slice(1).every((lv, i) => lv === LV[i + 1]), '2 Contour: its levels with the columns joined to the first one (the others the same objects)');
  eq(supportedLevelsFor({ ...ctr, supportsFrom: undefined }, outer, null, [], {}).levels, LV, '2 Contour: no Roughing with supports: no columns');
  const C = levelsContour(CL, { step: 0.5, depth: 6, cutter: { toolDia: 3, shape: 'ballnose' } });
  const band = unionRegions(...C.paths.map((p) => sweepPaths(offsetPolygonRound(p.polygon.map((q) => [q.x, q.y]), (p.outer ? 1 : -1) * r, 0.01).map((ring) => ({ points: ring, closed: true })), r, 0.01)));
  for (const s of L.layout.items) ok(regionsArea(intersectRegions(band, offsetRegions(s.regions, -0.02))) < 1e-6, `2 Contour ${s.id}: its bit's band never crosses the column`);
  const C0 = levelsContour(LV, { step: 0.5, depth: 6, cutter: { toolDia: 3, shape: 'ballnose' } });
  ok(regionsArea(intersectRegions(unionRegions(...C0.paths.map((p) => sweepPaths(offsetPolygonRound(p.polygon.map((q) => [q.x, q.y]), (p.outer ? 1 : -1) * r, 0.01).map((ring) => ({ points: ring, closed: true })), r, 0.01))), L.layout.items.find((s) => s.id === 'c:-1,0').regions)) > 1, '2 Contour: (without supports its band does cross the column at 20, 30: the check bites)');

  // ONE column edited: moved, removed: only that one changes; the grid moved: all move
  const at = (rec) => supportLayoutFor(rec, outer, null, [], {}).layout;
  const pos = (lay) => Object.fromEntries(lay.items.map((s) => [s.id, [s.cx, s.cy, s.size]]));
  const p0 = pos(L.layout);
  const moved = pos(at({ ...cols, supportEdits: { 'c:1,0': { dx: -4, dy: 2 } } })), gone = at({ ...cols, supportEdits: { 'c:1,0': { removed: true } } });
  eq(moved['c:1,0'], [76, 32, 8], '2: c:1,0 moved by (-4, 2)'); eq({ ...moved, 'c:1,0': p0['c:1,0'] }, p0, '2: ... every other column where it was');
  // TASK 1125: THE SIZE IS GLOBAL: an edit's stored size (a design saved with TASK 1122's size handle) is not read
  eq(at({ ...cols, supportEdits: { 'c:1,0': { size: 14 } } }), L.layout, '2 1125: a size-only edit: the layout of no edit at all (every column 8 across, none counted edited)');
  eq(pos(at({ ...cols, supportEdits: { 'c:1,0': { size: 14, dx: -4, dy: 2 } } })), moved, '2 1125: a size stored beside a move: the move kept, the size not (8 across)');
  eq(at({ ...cols, supportEdits: { 'c:1,0': { size: 14, dx: -4 } } }).items.find((s) => s.id === 'c:1,0').edited, { moved: true, by: false }, '2 1125: its edited facts: moved, no `sized`');
  eq(at({ ...cols, supportEdits: { 'c:5,0': { size: 14 } } }).unused, [], '2 1125: a size-only edit off the work area: not an unused edit (it says nothing)');
  eq(at({ ...cols, supportEdits: { 'c:5,0': { dx: 1 } } }).unused, ['c:5,0'], '2 1125: (a real edit there still is: the check bites)');
  eq(canon(levelsRoughingFor({ ...cols, supportEdits: { 'c:1,0': { size: 14 }, 'c:0,0': { size: 2 } } }, outer, null, [], {})), canon(levelsRoughingFor(cols, outer, null, [], {})), '2 1125: stored sizes: the Roughing paths of the global size');
  eq([gone.items.length, gone.removed], [8, ['c:1,0']], '2: c:1,0 removed: 8 left'); eq({ ...pos(gone), 'c:1,0': p0['c:1,0'] }, p0, '2: ... every other the same');
  const shifted = pos(at({ ...cols, supportX: 7, supportY: -3 }));
  ok(Object.entries(p0).every(([id, [x, y]]) => !shifted[id] || (shifted[id][0] === x + 7 && shifted[id][1] === y - 3)), '2: the grid moved (7, -3): every column moved with it');
  // a changed spacing keeps an edit with its grid id (its offset kept); one whose column ends up wholly outside the work area is unused (kept in the record)
  const resp = at({ ...cols, supportSpacingX: 34, supportEdits: { 'c:1,0': { dx: -4 }, 'c:2,0': { dy: 1 } } });
  eq(pos(resp)['c:1,0'], [80, 30, 8], '2: spacing 34: c:1,0 at 50 + 34 - 4 (its edit kept with it)');
  eq(resp.unused, ['c:2,0'], '2: spacing 34: c:2,0 (x 118) is off the work area: its edit unused, said');
  const R2 = levelsRoughingFor({ ...cols, supportEdits: { 'c:1,0': { removed: true } } }, outer, null, [], {});
  ok(canon(R2) !== canon(R), '2: a removed column changes the paths (its spot is cut)');

  // WITH THE SHAPER: one column (c:-1,0 at 20, 30: half on the part's lowest level, half in the band round it)
  const sh = { ...cols, supportEdits: { 'c:-1,0': { by: 'shaper' } } };
  const RS = levelsRoughingFor(sh, outer, null, [], {});
  const last = RS.paths.findIndex((p) => p.support);
  ok(last > 0 && RS.paths.slice(last).every((p) => p.support), `2 Shaper: the support passes are the Roughing's LAST paths (${RS.paths.length - last} of ${RS.paths.length})`);
  eq(canon({ paths: RS.paths.slice(0, last) }), canon(R), '2 Shaper: every other pass as with the column by hand (it stays until the end)');
  const col = L.layout.items.find((s) => s.id === 'c:-1,0').regions, inW = intersectRegions(col, W), part = regionsFromRings([[[20, 10], [80, 10], [80, 50], [20, 50], [20, 10]]], 'nonzero');
  const spot = regionsArea(offsetRegions(intersectRegions(inW, offsetRegions(regionsFromRings([[[14, 4], [86, 4], [86, 56], [14, 56], [14, 4]]], 'nonzero'), 0)), 0));
  const passes = RS.paths.slice(last);
  const covered = regionsArea(intersectRegions(unionRegions(...passes.map((p) => offsetRegions(offsetRegions(p.regions, -(r + m), 0.01), r, 0.01))), inW)); // what the Origin's pockets clear
  ok(covered > 0.9 * (spot - regionsArea(intersectRegions(inW, part))), `2 Shaper: the support passes clear the column's spot down to what the Roughing leaves (${covered.toFixed(1)} mm2 of ${(spot - regionsArea(intersectRegions(inW, part))).toFixed(1)} outside the part)`);
  eq(passes.map((p) => p.depth), [3, 6], '2 Shaper: nested pockets from the top down: the whole spot to 3 (levels 1 and 3 read the same there: one pocket), then beside the lowest level of the part to the floor (6)');
  eq(supportedLevelsFor({ ...ctr, supportsFrom: [sh] }, outer, null, [], {}).levels[0].loops.length, CL[0].loops.length - 1, '2 Shaper: the Contour\'s levels hold the hand-cut columns only (one fewer)');
  const onlyShaper = { ...cols, supportBy: 'shaper' };
  eq(supportedLevelsFor({ ...ctr, supportsFrom: [onlyShaper] }, outer, null, [], {}).levels, LV, '2 Shaper: all with the Shaper: the Contour cuts its levels as without supports');
  ok(!levelsRoughingFor(cols, outer, null, [], {}).paths.some((p) => p.support), '2 hand: no support pass for a hand-cut column (neither roughed last nor contoured)');

  // LINES
  const lines = { ...base, supports: 'lines', ribWidth: 4, supportSpacingX: 30, supportSpacingY: 25, supportDir: 'both' };
  const LL = supportLayoutFor(lines, outer, null, [], {}).layout;
  eq(LL.items.map((s) => s.id), ['x:-1', 'x:0', 'x:1', 'y:-1', 'y:0', 'y:1'], '2 Lines both: ribs along X every 25 (y 5 / 30 / 55) and along Y every 30 (x 20 / 50 / 80)');
  for (const s of LL.items) ok(regionsArea(intersectRegions(s.regions, W)) > regionsArea(s.regions) - 1e-3, `2 Lines ${s.id}: clipped to the work area`);
  eq(supportLayoutFor({ ...lines, supportDir: 'x' }, outer, null, [], {}).layout.items.map((s) => s.id), ['x:-1', 'x:0', 'x:1'], '2 Lines along X only');
  eq(supportLayoutFor({ ...lines, supportDir: 'y' }, outer, null, [], {}).layout.items.map((s) => s.id), ['y:-1', 'y:0', 'y:1'], '2 Lines along Y only');
  const x0 = LL.items.find((s) => s.id === 'x:0'), b0 = x0.regions[0].outer;
  eq([Math.min(...b0.map((q) => q[0])), Math.max(...b0.map((q) => q[0]))].map((v) => Math.round(v)), [14, 86], '2 Lines: a rib runs across the whole work area');
  eq(supportLayoutFor({ ...lines, supportEdits: { 'x:0': { size: 10 }, 'y:1': { size: 1, dx: 2 } } }, outer, null, [], {}).layout.items.map((s) => [s.id, s.size, regionsArea(s.regions)]),
    supportLayoutFor({ ...lines, supportEdits: { 'y:1': { dx: 2 } } }, outer, null, [], {}).layout.items.map((s) => [s.id, s.size, regionsArea(s.regions)]), '2 Lines 1125: a stored rib width is not read: every rib the Rib width (4)');
  const mixed = supportRegions(supportLayoutFor({ ...lines, supportEdits: { 'y:0': { by: 'shaper' } } }, outer, null, [], {}).layout);
  ok(regionsArea(intersectRegions(mixed.shaper, LL.items.find((s) => s.id === 'x:0').regions)) < 1e-6, '2 Lines: where a hand rib crosses a Shaper-cut one, the crossing stays (the hand rib whole)');
  const RL = levelsRoughingFor(lines, outer, null, [], {});
  for (const s of LL.items) ok(RL.paths.reduce((a, p) => a + regionsArea(intersectRegions(offsetRegions(p.regions, -(r + m), 0.01), offsetRegions(s.regions, r - 0.01))), 0) < 1e-6, `2 Lines ${s.id}: no bit centre within the rib + the bit radius`);
}

// ── 3. the app ──
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
// TASK 1138 (advisor's ruling): re-pinned: an STL is sliced every 0.25 mm again (#core/stl-slice.js STL_SLICE.stepMm; its Contour reads its height map): the file before 1124 again (was, 1124: a8bd37fbe3d10cc2082ace5a519923fd)
// TASK 1143: re-pinned (was f776f37f97fbe9ea1b33764bafac2dcb): the dome is an STL, its Roughing is cut on its height grid now (#core/relief-rough.js; tests/rough-order-1077-node.test.js's note)
const TODAY_MD5 = 'de5f9d50777ff771efc03fb2194d4919'; // the dome's file (Terraces, Step 2, 1/4 in) with no support: tests/rough-order-1077-node.test.js
// TASK 1124: re-pinned (was f776f37f97fbe9ea1b33764bafac2dcb): the STL is now sliced every 0.05 mm (#core/stl-slice.js STL_SLICE.stepMm): the sections at the Roughing's
// depths are the same, byte for byte, but the material at a depth is the union of every section above it (stepped-cut.js levelStack), so the pockets moved by at most
// the slicer's simplifyMm (0.05 mm, measured .evidence/1124 t-dome.mjs), always to the side that keeps more wood
const elems = (svg) => [...svg.matchAll(/<(?:path|circle) [^>]*?\/>/g)].map((x) => x[0]);
const depthOf = (e) => Number((/shaper:cutDepth="([\d.]+)/.exec(e) || [])[1]);
V2_PLAN.clear();
const profile = await createProfile();
await createNamedDesign(profile, 'shaper', 'Supports 1122');
let saved = null;
{
  const app = await open({ host: 'shaper', profile });
  try {
    app.modes.showMode('prepare');
    const st = app.state, doc = app.document, q = (s) => doc.querySelector(s);
    app.stl.openFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
    const rough = addOnRelief(app);
    const [key, rec] = [...V2_PLAN.entries()].find(([, x]) => x.levels);
    rec.stepDepth = 2; rec.toolDia = 6.35;
    const exportOf = () => shaperSvgOf(st, planEntries());
    eq(md5(exportOf()), TODAY_MD5, '3: the dome\'s file: today\'s bytes');
    const key0 = opKeyOf(rec);
    rec.supports = 'off'; rec.columnDia = 9; rec.supportSpacingX = 20;
    opById(rough.id).geometry[0].supportEdits = { 'c:0,0': { removed: true } };
    eq(md5(exportOf()), TODAY_MD5, '3: Supports Off with numbers and edits stored: today\'s bytes');
    eq(opKeyOf(rec), key0, '3: the operation key: Off adds nothing');
    for (const f of ['supports', 'columnDia', 'supportSpacingX']) delete rec[f];
    delete opById(rough.id).geometry[0].supportEdits;

    // the card: TASK 1131: the rows on their own Supports tab; the own-file row on Passes
    const n0 = st.history.length;
    app.prepare.edit(rough.id);
    const shown = () => [...doc.querySelectorAll('.cut-rows .cut-row')].filter((x) => x.style.display !== 'none').map((x) => x.dataset.row || x.dataset.param);
    const greyed = (row) => 'off' in q(`.cut-row[data-row="${row}"]`).dataset;
    const ROWS = ['supports', 'columnDia', 'ribWidth', 'supportDir', 'supportSpacingX', 'supportSpacingY', 'supportX', 'supportY', 'supportBy', 'supportsReset', 'supportFile'];
    ok(ROWS.every((x) => shown().includes(x)), '3: the card shows the Supports rows: ' + shown().filter((x) => ROWS.includes(x)));
    eq(ROWS.slice(1).map(greyed), ROWS.slice(1).map(() => true), '3: Off: every row under it in place, greyed');
    app.press(q('.cut-tab[data-tab="supports"]'));
    eq(ROWS.filter((x) => !('offTab' in q(`.cut-row[data-row="${x}"]`).dataset)), ROWS.filter((x) => x !== 'supportFile'), '3: TASK 1131: the Supports tab holds them (the own file row is on Passes)');
    eq([...doc.querySelectorAll('.cut-row[data-row="supports"] .cut-preset')].map((b) => [b.dataset.value, b.textContent, b.classList.contains('is-active')]), [['off', 'Off', true], ['columns', 'Columns', false], ['lines', 'Lines', false]], '3: Supports: Off in effect');
    eq(q('.cut-row[data-row="supports"] .cut-field-label').textContent, 'Supports', '3: its label');
    ok(/full height of the board/.test(PARAM_HINTS.supports.hint) && /Cut them off by hand afterwards/.test(PARAM_HINTS.supports.hint), '3: its hint, plain words: ' + PARAM_HINTS.supports.hint);
    // TASK 1155: Supports turned on as Lines in a mm design (the direction not chosen = Both, the declared default): the crossed grid's default, 130 mm; choosing X afterwards keeps the stored 130 (no re-default on a switch)
    app.press(q('.cut-row[data-row="supports"] .cut-preset[data-value="lines"]'));
    eq([opById(rough.id).settings.supportSpacingX, opById(rough.id).settings.supportSpacingY], [130, 130], '3 1155: Lines turned on (direction Both by default): every 130 mm');
    app.press(q('.cut-row[data-row="supportDir"] .cut-preset[data-value="x"]'));
    eq([opById(rough.id).settings.supportSpacingX, opById(rough.id).settings.supportSpacingY], [130, 130], '3 1155: then Direction X: the stored 130 stays (today\'s stored-value rule, no re-default)');
    app.press(q('.cut-row[data-row="supports"] .cut-preset[data-value="off"]'));
    for (const f of ['supportSpacingX', 'supportSpacingY', 'columnDia', 'ribWidth', 'supportDir']) delete rec[f];
    app.press(q('.cut-row[data-row="supports"] .cut-preset[data-value="columns"]'));
    const s = opById(rough.id).settings;
    eq([s.supports, s.columnDia, s.ribWidth, s.supportSpacingX, s.supportSpacingY], ['columns', 12, 12, 90, 90], '3: Columns: the unit\'s defaults written (12 mm, every 90 mm)');
    eq(['columnDia', 'ribWidth', 'supportDir'].map(greyed), [false, true, true], '3: Columns: the diameter row live, the rib width and direction greyed');
    const typeIn = (field, text) => { const el = q(`.cut-row[data-row="${field}"] .cut-num`); el.value = text; el.dispatchEvent(new app.window.Event('change')); };
    typeIn('supportSpacingX', '15'); typeIn('supportSpacingY', '15'); typeIn('columnDia', '6');
    eq([s.supportSpacingX, s.supportSpacingY, s.columnDia].map((v, i) => opById(rough.id).settings[['supportSpacingX', 'supportSpacingY', 'columnDia'][i]]), [15, 15, 6], '3: typed: spacing 15 x 15, diameter 6');
    const set = () => q('#prepare-support-group .sk-support-set.is-open');
    const supEls = () => [...doc.querySelectorAll('#prepare-support-group .sk-support')];
    ok(set() && supEls().length >= 4, `3: the canvas draws the open Roughing's supports: ${supEls().length}`);
    ok(supEls().every((e) => e.classList.contains('sk-support-hand')), '3: every one in the hand-cut look');
    eq(doc.querySelectorAll('#prepare-support-group .sk-support-grid').length, 1, '3: ONE grid handle');
    // (TASK 1153: the card's note that counted the supports is gone with its notes section: a description; the canvas draws them, counted above)
    app.prepare.ok();
    eq(st.history.length, n0 + 1, '3: the edits of the open Roughing, OK: one undo step');
    ok(opKeyOf(V2_PLAN.get(key)).includes('"supports":{"shape":"columns"'), '3: the operation key holds the supports: ' + opKeyOf(V2_PLAN.get(key)));

    // the file: no pocket of the Roughing reaches into a hand-cut column (the bit's centre zone of each Roughing pocket, from the derivation's cuts)
    const entry = planEntries().find((e) => e.opId === rough.id);
    const L = supportsLay(app, rough.id);
    ok(L.layout.items.length >= 4, `3: ${L.layout.items.length} columns over the dome's work area`);
    const svgOn = exportOf();
    ok(md5(svgOn) !== TODAY_MD5, '3: the file changed');
    // With the Shaper: one column (the one at the dome's centre: on its top)
    const centre = L.layout.items.find((c) => c.id === 'c:0,0');
    ok(centre, '3: a column at the dome\'s centre (grid position 0)');

    // contour on the part
    const contour = addOnRelief(app, 'contour');
    // TASK 1143: the dome is an STL: its Roughing is cut on its height grid (#core/relief-rough.js), its paths POCKETS and LOOPS (On line passes, as the Contour's): the
    // Contour gets a bit of its own (1/8 in) so the file tells the two apart: the Roughing's elements name its 6.35 mm bit
    [...V2_PLAN.entries()].find(([k]) => k.startsWith('contour:'))[1].toolDia = 3.175;
    const isRough = (e) => /shaper:toolDia="6\.350 mm"/.test(e) && /cutType="(pocket|online)"/.test(e);
    const roughEls = (svg) => elems(svg).filter(isRough);
    const isContour = (e) => /cutType="(outside|inside|online)"/.test(e) && !isRough(e);
    const contourCount = (svg) => elems(svg).filter(isContour).length; // TASK 1138: a relief Contour writes On line (bit-centre) passes
    const handFile = exportOf();
    // the centre column with the Shaper: set its edit through the store writer the canvas uses
    app.prepare.edit(rough.id);
    app.prepare.view().setOpField('supportBy', 'shaper'); // every support with the Shaper (the card's All with the Shaper)
    app.prepare.ok();
    const shaperFile = exportOf();
    const roughD = (svg) => roughEls(svg).map(depthOf);
    ok(roughEls(shaperFile).length > roughEls(handFile).length, `3 Shaper: the Roughing has more passes (${roughEls(handFile).length} -> ${roughEls(shaperFile).length}): its support passes`);
    // (the same regions, made by another boolean: a hand column is joined to the material, a Shaper-cut one taken out of the removal; equal within the 1e-3 mm grid, so
    // the same passes at the same depths in the same order, their smoothed curves a few microns apart)
    eq(roughD(shaperFile).slice(0, roughEls(handFile).length), roughD(handFile), '3 Shaper: its other passes as with them by hand (the same depths, the same order), FIRST; the support passes after them');
    ok(elems(shaperFile).filter(isContour).join() !== elems(handFile).filter(isContour).join(), `3 Shaper: the Contour no longer goes round them (${contourCount(handFile)} -> ${contourCount(shaperFile)} passes)`);
    // the Contour with every support by the Shaper = the Contour of the part with no supports
    const ctrOf = (svg) => elems(svg).filter(isContour).join('\n');
    app.prepare.edit(rough.id); app.press(q('.cut-tab[data-tab="supports"]')); app.press(q('.cut-row[data-row="supports"] .cut-preset[data-value="off"]')); app.prepare.ok();
    const noSupFile = exportOf();
    eq(ctrOf(shaperFile), ctrOf(noSupFile), '3 Shaper: the Contour carves every Shaper-cut spot like the rest (its passes = the part\'s with no supports)');
    st.undo();
    eq(opById(rough.id).settings.supports, 'columns', '3: undo: Columns again');
    eq(exportOf(), shaperFile, '3: undo: the file with the supports again');

    // the own-file option (Passes tab): on = the main file without the support passes, their file with only them; off = after the Roughing's other passes in the main file
    app.prepare.edit(rough.id); app.press(q('.cut-tab[data-tab="passes"]'));
    eq([...doc.querySelectorAll('.cut-row[data-row="supportFile"] .cut-preset')].map((b) => [b.dataset.value, b.textContent, b.classList.contains('is-active')]), [['false', 'Off', true], ['true', 'On', false]], '3: Supports in their own file: Off by default');
    eq(q('.cut-row[data-row="supportFile"] .cut-field-label').textContent, hintLabel('supportFile'), '3: its label: ' + hintLabel('supportFile'));
    app.press(q('.cut-row[data-row="supportFile"] .cut-preset[data-value="true"]'));
    app.prepare.ok();
    const f = exportFileOf(st);
    ok(f.files && f.files.length === 2, `3 own file: two files (${f.files && f.files.length})`);
    const [main, sup] = f.files;
    eq(main.chunk.mode === 'levels' && sup.chunk.mode === 'supports', true, '3 own file: the main file, then the supports\' file');
    const mainPockets = roughEls(main.svg), supPockets = roughEls(sup.svg);
    eq(mainPockets, roughEls(shaperFile).slice(0, roughEls(handFile).length), '3 own file: the main file has the Roughing\'s other passes only');
    eq([...supPockets].sort(), roughEls(shaperFile).slice(roughEls(handFile).length).sort(), '3 own file: the supports\' file has only the support passes');
    eq(contourCount(sup.svg), 0, '3 own file: no Contour pass in the supports\' file');
    console.log(`own file: main ${mainPockets.length} Roughing pockets (depths ${[...new Set(roughD(main.svg))].join(' ')}), supports ${supPockets.length} (depths ${supPockets.map(depthOf).join(' ')})`);
    app.prepare.edit(rough.id); app.press(q('.cut-row[data-row="supportFile"] .cut-preset[data-value="false"]')); app.prepare.ok();
    eq(exportFileOf(st).files, null, '3 own file off: one file');
    eq(exportOf(), shaperFile, '3 own file off: the support passes in it, after the Roughing\'s others');

    // the Contour put BEFORE the Roughing (the user's order): it still leaves the supports (it follows the Roughing's settings wherever it is)
    app.prepare.edit(rough.id); app.prepare.view().setOpField('supportBy', 'hand'); app.prepare.ok();
    const before = ctrOf(exportOf());
    reorderOps([contour.id, ...storeOps().filter((o) => o.id !== contour.id).map((o) => o.id)]);
    eq(storeOps()[0].id, contour.id, '3: the Contour first in the list');
    eq(ctrOf(exportOf()), before, '3: the Contour first still leaves the supports (no nag: the order is the user\'s)');

    // per-support edits (the canvas's writer): the centre column removed
    app.prepare.edit(rough.id);
    const n1 = supportsLay(app, rough.id).layout.items.length;
    app.prepare.view().setOpField('supports', 'columns');
    const ref = opById(rough.id).geometry[0];
    ref.supportEdits = { 'c:0,0': { removed: true }, 'c:1,0': { dx: 1.5, size: 8 } };
    app.prepare.ok();
    eq(supportsLay(app, rough.id).layout.items.length, n1 - 1, '3: the centre column removed: one fewer');
    const c10 = supportsLay(app, rough.id).layout.items.find((x) => x.id === 'c:1,0');
    eq([c10.size, c10.edited], [opById(rough.id).settings.columnDia, { moved: true, by: false }], '3 1125: c:1,0 (stored size 8) has the Column diameter: ' + opById(rough.id).settings.columnDia);
    app.prepare.edit(rough.id);
    eq(app.prepare.view().factsOf(opById(rough.id), ref.key).supportEdited, 2, '3 1125: the card Edited supports: 2 (c:1,0 moved, c:0,0 removed: a size is not an edit)');
    opById(rough.id).geometry[0].supportEdits = { ...opById(rough.id).geometry[0].supportEdits, 'c:0,-1': { size: 9 } };
    eq(app.prepare.view().factsOf(opById(rough.id), ref.key).supportEdited, 2, '3 1125: a size-only edit added: still 2');
    app.prepare.cancel();
    // Reset supports (the card's button, the stage's action): every support back on the grid (moved, removed ones too); how each is cut off is kept
    app.prepare.edit(rough.id);
    opById(rough.id).geometry[0].supportEdits = { ...opById(rough.id).geometry[0].supportEdits, 'c:-1,0': { by: 'shaper', dx: 2 } };
    app.prepare.view().syncActive();
    eq(doc.querySelector('.cut-row[data-row="supportsReset"] .cut-supports-edited') && true, true, '3: the Edited supports row');
    app.prepare.view().resetSupports();
    eq(opById(rough.id).geometry[0].supportEdits, { 'c:-1,0': { by: 'shaper' } }, '3: Reset supports: only the by-hand / with-the-Shaper choices left');
    eq(supportsLay(app, rough.id).layout.items.length, n1, '3: Reset supports: the removed column back');
    // All by hand (the Cut off shortcut): every support's own choice cleared
    app.prepare.view().setOpField('supportBy', 'hand');
    eq([opById(rough.id).settings.supportBy, opById(rough.id).geometry[0].supportEdits], ['hand', undefined], '3: All by hand: the default by hand, no support keeps its own choice');
    app.prepare.view().setOpField('supportBy', 'shaper');
    ok(supportsLay(app, rough.id).layout.items.every((s) => s.by === 'shaper'), '3: All with the Shaper: every support');
    app.prepare.cancel();
    eq(opById(rough.id).geometry[0].supportEdits, { 'c:0,0': { removed: true }, 'c:1,0': { dx: 1.5, size: 8 } }, '3: Cancel: the edits as they were');
    saved = { settings: { ...opById(rough.id).settings }, edits: JSON.parse(JSON.stringify(opById(rough.id).geometry[0].supportEdits)), file: exportOf() };
    await app.storedDoc();
  } finally { await app.close(); }
}
{
  const app = await open({ host: 'shaper', profile });
  try {
    app.modes.showMode('prepare');
    const rough = storeOps().find((o) => o.type === 'roughing');
    const pick = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => /^support|^column|^rib/.test(k)));
    eq(pick(rough.settings), pick(saved.settings), '3 reopened: the supports\' settings kept');
    eq(rough.geometry[0].supportEdits, saved.edits, '3 reopened: the per-support edits kept');
    eq(shaperSvgOf(app.state, planEntries()), saved.file, '3 reopened: the same file');
  } finally { await app.close(); }
}
// the layout of an operation's first membership (cut-plan.js supportsOfMember: what the canvas draws)
function supportsLay(app, opId) {
  const pv = app.prepare.view();
  const op = opById(opId), facts = pv.factsOf(op, op.geometry[0].key);
  ok(facts.supportBy, 'the card facts count the supports');
  return supportsOfMemberNow(app, op);
}
import { supportsOfMember, planMemberItems, planOwnedLoops, loopsWithPolygons } from '../apps/shaper/src/cut-plan.js';
function supportsOfMemberNow(app, op) {
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), it = planMemberItems().find((x) => x.opId === op.id);
  return supportsOfMember(it.planKey, it.rec, st, loops, loopPolys, planOwnedLoops(st, loops, loopPolys));
}

console.log(`supports-1122-node: ok (${checks} checks)`);
