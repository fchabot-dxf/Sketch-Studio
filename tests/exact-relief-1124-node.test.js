// tests/exact-relief-1124-node.test.js — TASK 1124 (owner 2026-12-06: "I don't mind more loops, I want an exact model"; "It could be an adaptive height checkbox?"):
// a relief Contour's ADAPTIVE HEIGHTS with its LEFTOVER (#core/stepped-cut.js CONTOUR_LEFTOVER): the level step IS the leftover, each level's band gets FILL RINGS at
// its depth one stepover apart (contourStepover: twice the bit's radius at the leftover's height), the STL sliced every 0.05 mm (#core/stl-slice.js), a relief's
// Roughing starting no deeper than 0.5 mm (RELIEF_ROUGH), the Review's grid 512 points across and its contour centre paths one-sided. Parts built in the test.
//  1. the stepover formula (ball, tapered ball, end mill) and the leftover's defaults;
//  2. a flat-topped band: rings at its level's depth, a stepover apart, none nearer the material than the edge loop, the band covered within half a stepover;
//     the order: the edge loop, then the rings inside out;
//  3. a steep wall: no ring; Adaptive heights off (no leftover): the paths of before, exactly;
//  4. the leftover sets the level step and the stepover;
//  5. slicing finer changes the Contour's paths (an STL dome: levels 0.05 mm apart; read only every fifth (0.25 mm) the paths differ);
//  6. supports (1122) still stand with the fill on;
//  7. the app: a new Contour on a relief starts with Adaptive heights on (its rows on the card, Step depth greyed); off greys the Leftover; a Contour saved without the
//     field is off (its paths as before); the Roughing on a relief starts at 0.5 mm, a typed step wins;
//  8. the Review: the grid's cap, and a relief contour's drawn centre path never nearer the material than the Origin's;
//  9. an STL relief is identified by its source (the selection entry never hashes its levels): equal sources <=> equal identities.
import assert from 'node:assert';
import { levelsContour, contourStepover, contourLeftover, adaptiveHeights, CONTOUR_LEFTOVER, RELIEF_ROUGH, reliefRoughStep, outlineGap, readLevels, deriveCuts, supportedLevelsFor } from '#core/stepped-cut.js';
import { cutterReach } from '#core/cutter-profile.js';
import { sliceStl, STL_SLICE } from '#core/stl-slice.js';
import { CARVE_GRID, gridPoints } from '#core/heightmap-carve.js';
import { regionsArea, intersectRegions, offsetRegions, regionsFromRings, unionRegions, sweepPaths, offsetPolygonRound } from '#core/plot/clip.js';
import * as M from './helpers/stl-mesh.js';
import { open } from './helpers/node-app.js';
import { bitPickFields, DEFAULT_BITS } from '../apps/shaper/src/tool-table.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { CONTOUR_DEFAULTS, contourKeyOf, resolveEntry } from '../apps/shaper/src/cut-plan.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { regionSig, payloadSig, canonicalJson } from '../apps/shaper/src/selection-edit.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { pickBit } from './bits-1111.js'; // TASK 1148

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); n++; };
const sq = (cx, cy, w) => [cx - w, cy - w, cx + w, cy - w, cx + w, cy + w, cx - w, cy + w];
const ptsOfFlat = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push({ x: f[i], y: f[i + 1] }); return o; };
const segDist = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L)) : 0; return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
const polyDist = (p, poly) => { let d = Infinity; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(p, poly[j], poly[i])); return d; };
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const BALL = { toolDia: 3, shape: 'ballnose', angle: 90 };

// ── 1. the formula ──
{
  const R = 1.5;
  for (const h of [0.05, 0.1, 0.25]) near(contourStepover(BALL, h), 2 * Math.sqrt(2 * R * h - h * h), 1e-9, `a ball of radius ${R}, leftover ${h}: 2 sqrt(2 R h - h^2)`);
  const taper = { toolDia: 1.5875, shape: 'taperball', angle: 90, extra: { taperAngle: 5.4, shankDia: 6.35 } }, rt = 1.5875 / 2;
  near(contourStepover(taper, 0.05), 2 * Math.sqrt(2 * rt * 0.05 - 0.0025), 1e-9, 'a tapered ball, leftover within its tip: its tip ball\'s');
  near(contourStepover({ toolDia: 6.35, shape: 'endmill' }, 0.05), 6.35, 1e-12, 'a flat end mill: its full width (its floor is flat)');
  near(contourStepover(cutterReach('ballnose', 3, 90), 0.1), contourStepover(BALL, 0.1), 1e-12, 'a cutterReach or the cutter fields: the same');
  // TASK 1138 (advisor's ruling): the slicer back at 0.25 mm (an STL part's Contour reads its height map, not the levels); the Leftover's finest is its own 0.05
  eq([CONTOUR_LEFTOVER.defaultMm, CONTOUR_LEFTOVER.minMm, STL_SLICE.stepMm, CONTOUR_LEFTOVER.levels.map((l) => [l.label, l.mm])], [0.05, 0.05, 0.25, [['Fine', 0.05], ['Medium', 0.1], ['Coarse', 0.25]]], 'the Leftover: default 0.05 mm, its finest 0.05 mm (its own: the levels are sliced every 0.25 mm), Fine / Medium / Coarse');
  eq([contourLeftover({}), contourLeftover({ leftover: 0.1 }), adaptiveHeights({}), adaptiveHeights({ adaptiveHeights: true })], [0.05, 0.1, false, true], 'a record: its leftover or the default; Adaptive heights only when it says so');
  eq([reliefRoughStep(6.35), reliefRoughStep(0.3), RELIEF_ROUGH.stepMm], [0.5, 0.3, 0.5], 'a relief\'s Roughing step: the smaller of its bit\'s and 0.5 mm');
}

// ── 2. a flat-topped band: a 10 mm square plateau 1 mm deep on a 30 mm square 2 mm deep (the 1-2 mm band is FLAT: its ground is the 2 mm level's top) ──
const PLATEAU = [{ z: 1, loops: [sq(0, 0, 5)] }, { z: 2, loops: [sq(0, 0, 15)] }, { z: 3, loops: [sq(0, 0, 15)] }];
{
  const h = 0.05, over = contourStepover(BALL, h), r = 1.5;
  const C = levelsContour(PLATEAU, { step: h, leftover: h, depth: 3, cutter: BALL });
  const edge = C.paths.filter((p) => p.depth === 1 && !p.fill), rings = C.paths.filter((p) => p.fill);
  eq([edge.length, rings.every((p) => p.depth === 1), rings.length > 10], [1, true, true], `the plateau's edge loop and ${rings.length} fill rings, all at its level's depth (1 mm)`);
  eq(C.paths.map((p) => p.fill || 0).slice(0, rings.length + 1), [0, ...rings.map((_, i) => i + 1)], 'the order: the edge loop, then the rings one by one AWAY from the material (inside out)');
  const E = edge[0].polygon;
  rings.forEach((p, i) => {
    const gapToEdge = Math.min(...p.polygon.map((q) => polyDist(q, E)));
    ok(gapToEdge >= (i + 1) * over - 0.01 * (i + 1) - 1e-6 && p.polygon.every((q) => !inPoly(q, E)), `ring ${i + 1}: never nearer the material than the edge loop (${gapToEdge.toFixed(3)} mm out, ${((i + 1) * over).toFixed(3)} by the rule)`);
    const prev = i ? rings[i - 1].polygon : E;
    const g = outlineGap(prev, p.polygon);
    ok(g <= over + 1e-6 && g >= over - 0.03, `ring ${i + 1}: one stepover (never more; less by the offsets' round joins at most) (${over.toFixed(4)}) from the last (${g.toFixed(4)})`);
  });
  // the band covered: every point of the 30 mm square's top outside the plateau's bit band is within half a stepover (+ the offsets' 0.01 mm) of a centre path
  const centreDist = (p) => Math.min(...[edge[0], ...rings].map((x) => Math.abs(polyDist(p, x.polygon) - r)));
  let worst = 0;
  for (let x = 5 + r; x <= 15; x += 0.37) for (let y = -15; y <= 15; y += 0.41) worst = Math.max(worst, centreDist({ x, y }));
  ok(worst <= over / 2 + 0.011, `the band covered: no point of it farther than half a stepover from a pass's centre (worst ${worst.toFixed(4)}, half ${(over / 2).toFixed(4)})`);
}

// ── 3. a steep wall (the next level's edge 0.02 mm out): no ring; no leftover: exactly the paths of before ──
{
  const WALL = [{ z: 1, loops: [sq(0, 0, 5)] }, { z: 2, loops: [sq(0, 0, 5.02)] }, { z: 3, loops: [sq(0, 0, 15)] }];
  const C = levelsContour(WALL, { step: 0.05, leftover: 0.05, depth: 3, cutter: BALL });
  eq(C.paths.filter((p) => p.fill && p.depth < 2).length, 0, 'a steep wall (its band 0.02 mm wide, under a stepover): no fill ring at its levels');
  const off = levelsContour(PLATEAU, { step: 0.5, depth: 3, cutter: BALL }), zero = levelsContour(PLATEAU, { step: 0.5, leftover: 0, depth: 3, cutter: BALL });
  eq(zero.paths.map((p) => [p.depth, p.polygon]), off.paths.map((p) => [p.depth, p.polygon]), 'no leftover (Adaptive heights off): every `step`, no ring: the paths of before');
  ok(!off.paths.some((p) => p.fill), '... and no fill ring');
}

// ── 4. the leftover sets the level step and the stepover (a cone: a slope 1 mm per 10 mm, sections every 0.05 mm) ──
{
  const CONE = [];
  for (let k = 1; k <= 40; k++) { const z = Math.round(k * 0.05 * 1e6) / 1e6; CONE.push({ z, loops: [sq(0, 0, 2 + z * 10)] }); }
  for (const h of [0.05, 0.1]) {
    const C = levelsContour(CONE, { step: h, leftover: h, depth: 2, cutter: BALL });
    const depths = [...new Set(C.paths.map((p) => p.depth))].sort((a, b) => a - b);
    ok(depths.every((d) => Math.abs(d / h - Math.round(d / h)) < 1e-6) && depths.length >= Math.floor(2 / h) - 1, `leftover ${h}: a level every ${h} mm (${depths.length} levels)`);
    const over = contourStepover(BALL, h), band = h * 10; // the cone's band between two levels: 10 x the level step sideways
    const want = Math.max(0, Math.ceil((band - 1.5 - over / 2) / over - 1e-9));
    const mid = C.paths.filter((p) => Math.abs(p.depth - 1) < 1e-9);
    ok(mid.filter((p) => p.fill).length <= want + 1 && (band > over ? mid.some((p) => p.fill) : true), `leftover ${h}: its band ${band} mm wide, stepover ${over.toFixed(3)} mm: ${mid.filter((p) => p.fill).length} fill ring(s) at 1 mm`);
  }
}

// ── 5. slicing finer changes the Contour's paths (the polygon Contour: a part's levels without its mesh, a Fusion part's; TASK 1138: a 10 mm dome, was 20 mm: the same
// property on half the levels, 3 s instead of 14 s of the polygon engine, so the file is well inside the gate's limit) ──
{
  // TASK 1138 (advisor's ruling): an STL is sliced every 0.25 mm again; levels every 0.05 mm (a Fusion part's, finer than 0.25) are made here from the same dome 5 x
  // as tall, sliced every 0.25 mm, its heights divided by 5: the 10 mm dome's sections every 0.05 mm
  const dome = M.transformMesh(M.dome(10, 16, 48), (x, y, z) => [x, y, z * 5]);
  const s = sliceStl(dome, { name: 'dome.stl' });
  const L = readLevels(s.payload.regions[0].levels).map((l) => ({ ...l, z: l.z / 5 }));
  const zs = L.map((l) => l.z), gaps = zs.slice(1).map((z, i) => z - zs[i]).filter((g) => g > 0.02);
  ok(STL_SLICE.stepMm === 0.25 && gaps.every((g) => g <= STL_SLICE.stepMm / 5 + 1e-6) && L.length > 150, `the dome (10 mm tall) has a level every 0.05 mm: ${L.length} levels`);
  const coarse = L.filter((l) => Math.abs(l.z / 0.25 - Math.round(l.z / 0.25)) < 1e-6 || l === L[L.length - 1]); // the levels a 0.25 mm slice made (the same sections)
  const fine = levelsContour(L, { step: 0.05, leftover: 0.05, depth: zs.at(-1), cutter: BALL }), old = levelsContour(coarse, { step: 0.05, leftover: 0.05, depth: zs.at(-1), cutter: BALL });
  const offGrid = (C) => new Set(C.paths.map((p) => p.depth).filter((d) => Math.abs(d / 0.25 - Math.round(d / 0.25)) > 1e-6)).size;
  ok(offGrid(fine) > 20 && fine.paths.length !== old.paths.length, `the finer levels are read (sectionAt): ${offGrid(fine)} edge depths between the 0.25 mm levels (${fine.paths.length} paths; read every 0.25 mm: ${old.paths.length}, ${offGrid(old)} such depths with their own loops)`);
  // a tall part: its levels at most STL_SLICE.maxLevels (a wall is traced at every level). TASK 1138: a 550 mm tall, 10 mm wide dome (was the 482 mm block, 3 x 2 m:
  // 7 s of slicing its walls 2000 times): the same rule (taller than stepMm x maxLevels, 500 mm at 0.25 mm), the same count
  const tall = sliceStl(M.transformMesh(M.dome(5, 16, 48), (x, y, z) => [x, y, z * 110]), { name: 't.stl' });
  ok(tall.ok && tall.info.sizeMm.z > STL_SLICE.stepMm * STL_SLICE.maxLevels && tall.info.sections <= STL_SLICE.maxLevels + 3 && tall.info.sections >= STL_SLICE.maxLevels - 3, `a ${tall.info.sizeMm.z} mm tall part: ${tall.info.sections} levels (at most ${STL_SLICE.maxLevels} + its top / bottom / flat faces)`);
}

// ── 6. supports (1122) with the fill on: no pass's band crosses a column ──
{
  const LV = [{ z: 1, loops: [sq(50, 30, 5)] }, { z: 3, loops: [sq(50, 30, 20)] }, { z: 4, loops: [sq(50, 30, 20)] }];
  const outer = [{ x: 30, y: 10 }, { x: 70, y: 10 }, { x: 70, y: 50 }, { x: 30, y: 50 }];
  const cols = { levelsOp: 'roughing', levels: LV, stepDepth: 1, cutDepth: 4, toolDia: 3, cutterShape: 'endmill', supports: 'columns', columnDia: 4, supportSpacingX: 12, supportSpacingY: 12 };
  const ctr = { levelsOp: 'contour', levels: LV, baseDepth: 4, toolDia: 3, cutterShape: 'ballnose', supportsFrom: [cols] };
  const S = supportedLevelsFor(ctr, outer, null, [], {});
  ok(S.levels !== LV, 'the Contour reads its levels with the hand-cut columns joined');
  const C = levelsContour(S.levels, { step: 0.05, leftover: 0.05, depth: 4, cutter: BALL });
  // the columns: the first level's loops that are not the plateau (the 10 mm square)
  const cols0 = S.levels[0].loops.filter((f) => f.length !== 8 || Math.abs(f[2] - f[0] - 10) > 1e-6);
  const colRegion = regionsFromRings(cols0.map((f) => { const r = []; for (let i = 0; i < f.length; i += 2) r.push([f[i], f[i + 1]]); r.push([f[0], f[1]]); return r; }), 'nonzero');
  const rings = C.paths.filter((p) => p.fill);
  ok(colRegion.length > 4 && rings.length > 0, `the columns (${colRegion.length}) and fill rings (${rings.length})`);
  // a ring's band (its centre path, the line offset by the bit's radius, swept by its full radius: the widest it is) never crosses a column
  let hit = 0;
  for (const p of rings) {
    const band = unionRegions(sweepPaths(offsetPolygonRound(p.polygon.map((q) => [q.x, q.y]), (p.outer ? 1 : -1) * 1.5, 0.01).map((ring) => ({ points: ring, closed: true })), 1.5, 0.01));
    hit = Math.max(hit, regionsArea(intersectRegions(band, offsetRegions(colRegion, -0.02))));
  }
  ok(hit < 1e-6, `no fill ring's band reaches into a column (${hit.toExponential(2)} mm2)`);
  const off = levelsContour(S.levels, { step: 0.05, depth: 4, cutter: BALL });
  eq(C.paths.filter((p) => !p.fill).map((p) => [p.depth, p.polygon]).sort(), off.paths.map((p) => [p.depth, p.polygon]).sort(), 'the edge loops with the fill on: those of the same levels without fill (the placement round the supports unchanged)');
}

// ── 7. the app ──
{
  const app = await open({ host: 'shaper' });
  try {
    app.modes.showMode('prepare');
    app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
    eq([CONTOUR_DEFAULTS.adaptiveHeights, CONTOUR_DEFAULTS.leftover], [true, 0.05], 'a new Contour starts with Adaptive heights on at the default Leftover');
    const rough = addOnRelief(app, 'roughing');
    const contour = addOnRelief(app, 'contour');
    const rec = (id) => storeOps().find((o) => o.id === id).settings;
    const em = DEFAULT_BITS.find((b) => b.type === 'endmill' && b.diameter >= 6);
    eq([bitPickFields(em, 'roughing', { relief: true }).stepDepth, bitPickFields(em, 'roughing').stepDepth > 0.5], [0.5, true], 'a pick on a relief: the step no deeper than 0.5 mm; elsewhere the bit\'s own');
    eq([rec(contour.id).adaptiveHeights, rec(contour.id).leftover], [true, 0.05], 'the new Contour: Adaptive heights on, Leftover 0.05');
    const doc = app.document, q = (s) => doc.querySelector(s);
    const row = (name) => q(`.cut-row[data-row="${name}"]`);
    // the Roughing's Tool pick on the relief (the card): the 1/4 in end mill's step (its diameter, 6.35) becomes 0.5 mm; the next new Roughing starts with it too
    app.prepare.edit(rough.id); pickBit(app, em.id); app.prepare.ok(); // TASK 1148: the one picker, through the bit's tab
    eq(rec(rough.id).stepDepth, 0.5, `the relief's Roughing picks ${em.name}: its step 0.5 mm (its own: ${bitPickFields(em, 'roughing').stepDepth} mm)`);
    const rough2 = addOnRelief(app, 'roughing', undefined, { bit: false });
    eq([rec(rough2.id).bitId, rec(rough2.id).stepDepth], [em.id, 0.5], 'a new Roughing on the relief starts with that bit at 0.5 mm');
    app.prepare.edit(contour.id);
    eq([row('adaptiveHeights').style.display, row('leftover').style.display, row('leftover').classList.contains('is-off'), row('stepDepth').classList.contains('is-off')], ['', '', false, false], 'the card: Adaptive heights and Leftover shown, the Step depth live (TASK 1154: the widest spacing; it was greyed: the Leftover set the heights)');
    eq(q('.cut-adaptive-heights').checked, true, 'the checkbox is on');
    app.press(row('leftover').querySelector('.cut-preset[data-value="0.1"]'));
    eq(rec(contour.id).leftover, 0.1, 'the Medium preset: Leftover 0.1');
    const box = q('.cut-adaptive-heights'); box.checked = false; box.dispatchEvent(new app.window.Event('change'));
    eq([rec(contour.id).adaptiveHeights, row('leftover').classList.contains('is-off'), row('stepDepth').classList.contains('is-off')], [false, true, false], 'off: the Step depth in use again, the Leftover greyed');
    app.prepare.ok();
    // a typed Roughing step wins
    app.prepare.edit(rough.id);
    const stepIn = q('.cut-step-depth'); stepIn.value = '2'; stepIn.dispatchEvent(new app.window.Event('change'));
    app.prepare.ok();
    eq(rec(rough.id).stepDepth, 2, 'a typed Roughing step (2 mm) is kept');
    // the Contour's cuts as the export / Review derive them (resolveEntry + deriveCuts)
    const ck = contourKeyOf(reliefParts().at(-1));
    const cutsOf = () => { const e = resolveEntry(ck, V2_PLAN.get(ck)); return deriveCuts(e.target, effectiveCutRecord(e.rec), app.state); };
    const lines = (cuts) => cuts.map((c) => [c.rec.cutDepth, c.polygon.map((p) => [p.x, p.y])]);
    const offCuts = lines(cutsOf());
    delete V2_PLAN.get(ck).adaptiveHeights;
    eq(lines(cutsOf()), offCuts, 'a Contour saved without Adaptive heights (no field): off, its paths those of Adaptive heights off');
    V2_PLAN.get(ck).adaptiveHeights = true; V2_PLAN.get(ck).leftover = 0.1;
    const onCuts = cutsOf();
    ok(onCuts.length > offCuts.length, `on (Leftover 0.1): ${onCuts.length} paths, off: ${offCuts.length}`);
    // TASK 1124 (1123 E): a relief contour's DRAWN centre path (Prepare, the 3D Review) is never nearer the material than the Origin's own. TASK 1138 (re-pinned: a relief
    // Contour with its mesh writes the bit-CENTRE line, On line at offset 0, #core/relief-contour.js): its drawn centre path IS its written line, so it is the Origin's
    // own path exactly (tests/relief-contour-1138-node.test.js checks every such line keeps the bit out of the part)
    ok(onCuts.every((c) => c.cutType === 'online' && c.rec.cutOffset === 0 && c.centers.length === 1 && c.centers[0].points === c.polygon), 'every drawn centre path is its written line (On line, offset 0: the Origin centres the bit on it)');
  } finally { await app.close(); }
}

// ── 8. the Review ──
{
  // TASK 1146: the grid is CELLS (CARVE_GRID cells: true): 381 cells of 0.2 mm tile the coin's 76.2 mm (were 382 points 0.2 mm apart)
  eq([CARVE_GRID.maxCells, gridPoints(76.2, 72.4).nx, gridPoints(76.2, 72.4).dx], [512, 381, 76.2 / 381], 'the Review grid: 512 cells at most; the 3 in coin at its declared 0.2 mm cell (381 cells, was 256)');
}
// ── 9. an STL relief is identified by its SOURCE (selection-edit.js regionSig / payloadSig read the region's sourceSig): equal sources <=> equal identities ──
{
  const block = M.blockPocketHole(), dome = M.dome(10, 12, 32);
  const base = { name: 'b.stl', unit: 'mm', up: '+Z', scale: null, zMm: 0 };
  const sl = (m, o = {}) => sliceStl(m, { ...base, ...o }).payload;
  const a = sl(block), b = sl(block);
  ok(typeof a.regions[0].sourceSig === 'string' && a.regions[0].sourceSig.length > 0, 'the relief region says its source');
  eq([regionSig(a.regions[0]), payloadSig(a)], [regionSig(b.regions[0]), payloadSig(b)], 'two slices of the same source: the same identities');
  eq(canonicalJson(a), canonicalJson(b), '... and the same payload, byte for byte (the identity of before: equal)');
  for (const [what, o, m] of [['the mesh', {}, dome], ['the Up side', { up: '+X' }], ['the unit', { unit: 'in' }], ['the scale', { scale: { x: 2, y: 2, z: 2 } }], ['the Z position', { zMm: -1 }]]) {
    const c = sl(m || block, o);
    ok(regionSig(c.regions[0]) !== regionSig(a.regions[0]) && payloadSig(c) !== payloadSig(a), `${what} changed: another identity (region and payload)`);
    ok(canonicalJson(c.regions[0]) !== canonicalJson(a.regions[0]), `${what} changed: another relief too (the identity of before differed as well)`);
  }
  const fusionLike = { action: 'selection_data', regions: [{ id: 'r', label: 'L', outer: { closed: true, segments: [] }, holes: [], cutType: 'pocket' }] };
  eq(payloadSig(fusionLike), payloadSig({ ...fusionLike, action: 'other' }), 'a region without a source (a Fusion selection): identified by its body, as before');
  ok(regionSig({ ...fusionLike.regions[0], cutType: 'inside' }) !== regionSig(fusionLike.regions[0]), '... its body changed: another identity');
}
console.log(`exact-relief-1124-node: ${n} checks passed`);
