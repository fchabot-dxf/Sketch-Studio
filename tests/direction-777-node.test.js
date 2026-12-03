// tests/direction-777-node.test.js — TASK 777: clearer cutting direction marks on every determined toolpath.
// Pure node checks covering:
//  1. Single declaration (TRAVEL_STYLE -> TRAVEL_MIN_GAP_PX & CSS --sk-travel-* tokens, sparse slow parameters)
//  2. Conventional closed walls (outside CCW, inside CW, freehand/programmed pocket walls CW & islands CCW, split wall, stepped terraces)
//  3. Programmed clearing lines (Spiral rings + outward links, Raster zigzag passes + cleanup ring, Morphed spiral, Loop on + last finish turn)
//  4. (TASK 836: the On-line lead-in legs removed with the lead-in)
//  5. On-line tab strokes (each open stroke in its exported order)
//  6. Plain On-line (operator chooses on Origin), Guide, Stock, held gap strips -> no direction marks
//  7. Open-path AutoPass note (added on Loop-off programmed clearing only)
//  8. arrowsAlongPath (open & closed paths, spacing, minLen, zero-length segments, tangent alignment)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { deriveCutFootprint, deriveCutTravel, arrowsAlongPath } from '#core/profile-model.js';
import { deriveCuts } from '#core/stepped-cut.js';
import { findLoops } from '#core/loop-finder.js';
import { loopPolygon } from '#core/loop-geometry.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { clearingSummary, clearingNoteItems, OPEN_PATH_AUTOPASS_NOTE, keyOf } from '../apps/shaper/src/cut-plan.js';
import { TRAVEL_STYLE, TRAVEL_MIN_GAP_PX } from '../apps/shaper/src/prepare-view.js';
import { PICKED } from './bits-1111.js'; // TASK 1111: a record of a cut type picked a bit (else it makes no toolpath)

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };

const screenDir = (poly) => {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  return a > 0 ? 'cw' : 'ccw';
};
const nearPt = (a, b, tol = 1e-4) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const assertArrowsOnPath = (t, label) => {
  ok(t.arrows.length >= 1, `${label}: has at least 1 arrow`);
  const segCount = t.closed ? t.path.length : t.path.length - 1;
  for (const a of t.arrows) {
    let bestAng = Infinity;
    for (let i = 0; i < segCount; i++) {
      const p = t.path[i], q = t.path[(i + 1) % t.path.length];
      const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
      if (l2 <= 1e-12) continue;
      const u = Math.max(0, Math.min(1, ((a.x - p.x) * dx + (a.y - p.y) * dy) / l2));
      if (Math.hypot(p.x + dx * u - a.x, p.y + dy * u - a.y) < 1e-5) {
        bestAng = Math.min(bestAng, angleDiff(Math.atan2(dy, dx), a.angle));
      }
    }
    ok(bestAng < 1e-5, `${label}: arrow (${a.x.toFixed(2)},${a.y.toFixed(2)}) lies on path and points along travel`);
  }
};

// Build a clean sketch state helper
function makeState(rects) {
  const joints = new Map(), shapes = [];
  let n = 0;
  const J = (x, y) => { const id = 'j' + (++n); joints.set(id, { x, y }); return id; };
  const line = (a, b) => { const id = 's' + (++n); shapes.push({ id, type: 'line', joints: [a, b] }); return id; };
  const firstEdges = rects.map(([x, y, w, h]) => {
    const p = [J(x, y), J(x + w, y), J(x + w, y + h), J(x, y + h)];
    return [0, 1, 2, 3].map((i) => line(p[i], p[(i + 1) % 4]))[0];
  });
  const state = { joints, shapes, constraints: [] };
  const shapeById = new Map(shapes.map((s) => [s.id, s]));
  const loops = findLoops(state).map((l) => ({ ...l, polygon: loopPolygon(l, state, shapeById) }));
  const loopPolys = Object.fromEntries(loops.map((l) => [l.id, l.polygon]));
  const loopFor = (idx) => loops.find((l) => l.edges.includes(firstEdges[idx]));
  return { state, loops, loopPolys, loopFor };
}
const travelFor = (g, loopIdx, rawRec) => {
  const rec = effectiveCutRecord(rawRec);
  const loop = g.loopFor(loopIdx);
  const cuts = deriveCuts({ kind: 'loop', id: loop.id }, rec, g.state, g.loops, g.loopPolys, new Set());
  const fps = deriveCutFootprint(cuts, rec, g.state);
  return { rec, cuts, fps, travel: deriveCutTravel(fps) };
};

// ── 1. Single declaration & CSS contract ──
{
  const period = TRAVEL_STYLE.dashPx + TRAVEL_STYLE.gapPx;
  const speed = period / TRAVEL_STYLE.durationSec;
  eq(TRAVEL_MIN_GAP_PX, 2 * TRAVEL_STYLE.dashPx, '1: TRAVEL_MIN_GAP_PX = 2 * dashPx (one constant)');
  ok(TRAVEL_STYLE.dashPx >= 8 && TRAVEL_STYLE.dashPx <= 10, `1: dash ${TRAVEL_STYLE.dashPx} px in 8-10`);
  ok(TRAVEL_STYLE.gapPx >= 28 && TRAVEL_STYLE.gapPx <= 36, `1: gap ${TRAVEL_STYLE.gapPx} px in 28-36`);
  ok(speed >= 6 && speed <= 8, `1: speed ${speed} px/s in 6-8`);
  ok(TRAVEL_STYLE.durationSec >= 4 && TRAVEL_STYLE.durationSec <= 6, `1: period duration ${TRAVEL_STYLE.durationSec} s`);
  const html = readFileSync(new URL('../apps/shaper/index.html', import.meta.url), 'utf8');
  ok(html.includes('stroke-dasharray: calc(var(--sk-travel-dash) * 1px) calc(var(--sk-travel-gap) * 1px);'), '1: .sk-travel dasharray reads CSS tokens');
  ok(html.includes('stroke-dashoffset: calc(var(--sk-travel-period) * -1px);'), '1: @keyframes sk-march reads --sk-travel-period');
  ok(html.includes('@media (prefers-reduced-motion: no-preference) { .sk-travel { animation: sk-march var(--sk-travel-duration) linear infinite; } }'), '1: opt-in motion under no-preference');
  ok(!/\.sk-travel-arrows\s*\{[^}]*display:\s*none/.test(html), '1: arrowheads always visible (not hidden)');
}

// ── 2. Conventional closed walls + stepped terraces ──
{
  const g = makeState([[0, 0, 80, 50], [25, 15, 20, 20]]);
  const out = travelFor(g, 0, { cutType: 'exterior', cutDepth: 10, cutOffset: 0, toolDia: 6 });
  eq(out.travel.map((t) => [t.role, t.direction, screenDir(t.path), t.closed]), [['inside', 'cw', 'cw', true], ['outside', 'ccw', 'ccw', true]], '2: outside frame: hole CW, outer CCW');
  for (const t of out.travel) assertArrowsOnPath(t, 'outside frame ' + t.role);

  const pock = travelFor(g, 0, { cutType: 'pocket', cutDepth: 10, cutOffset: 0, toolDia: 6, clearing: 'freehand' });
  eq(pock.travel.map((t) => [t.role, t.direction, screenDir(t.path)]), [['wall', 'cw', 'cw'], ['island', 'ccw', 'ccw']], '2: freehand pocket: wall CW, island CCW');

  // Stepped pocket (no island): every terrace carries conventional CW wall travel
  const gStep = makeState([[0, 0, 80, 50]]);
  const rings = [0, 2, 4, 6].map((z) => ({ z, segments: [{ type: 'circle', cx: 40, cy: 25, r: 20 - z * 0.5 }] }));
  const stepped = travelFor(gStep, 0, { cutType: 'roughing', cutDepth: 6, cutOffset: 0, toolDia: 6, stepDepth: 2, slope: { kind: 'pocket', label: 'Dish', rings } });
  ok(stepped.travel.length >= 3, '2: stepped pocket produces terrace travel entries: ' + stepped.travel.length);
  ok(stepped.travel.every((t) => t.role === 'wall' && t.direction === 'cw' && screenDir(t.path) === 'cw'), '2: every stepped terrace is CW wall');
}

// ── 3. Programmed clearing lines: Raster, Spiral, Morphed, Loop ──
{
  const g = makeState([[0, 0, 80, 50]]);
  const base = { cutType: 'pocket', cutDepth: 10, cutOffset: 0, toolDia: 6, stepover: 50, finishAllowance: 0.5, rasterAngle: 0 };

  // Raster (Loop OFF): alternating zigzag passes + CW cleanup ring + CW finish wall
  const rast = travelFor(g, 0, { ...base, clearing: 'raster', loop: false });
  const passes = rast.travel.filter((t) => t.role === 'raster');
  const cleanups = rast.travel.filter((t) => t.role === 'cleanup');
  const walls = rast.travel.filter((t) => t.role === 'wall');
  // TASK 835e (owner turn 3153): Loop off = ONE open zigzag per area (the passes joined end to end)
  eq(passes.length, 1, '3 raster: one open zigzag (the rectangle: one area): ' + passes.length);
  eq([cleanups.length, walls.length], [1, 1], '3 raster: 1 cleanup ring + 1 wall');
  ok(passes.every((p) => !p.closed && p.direction === 'forward'), '3 raster: the zigzag is an open forward path');
  assertArrowsOnPath(passes[0], 'raster zigzag');
  // Verify alternating zigzag direction (+X then -X then +X ...): its passes = its segments along X longer than a stepover
  const runs = passes[0].path.slice(1).map((q, i) => [passes[0].path[i], q]).filter(([a, b]) => Math.abs(b.y - a.y) < 1e-6 && Math.abs(b.x - a.x) > base.toolDia * base.stepover / 100);
  ok(runs.length >= 4, '3 raster: the zigzag holds several passes: ' + runs.length);
  for (let i = 0; i < runs.length; i++) {
    const dx = runs[i][1].x - runs[i][0].x;
    ok(i % 2 === 0 ? dx > 0 : dx < 0, `3 raster pass ${i}: zigzag dx=${dx.toFixed(2)}`);
  }
  eq(screenDir(cleanups[0].path), 'cw', '3 raster cleanup ring: CW');
  eq(screenDir(walls[0].path), 'cw', '3 raster finish wall: CW');

  // Spiral (Loop OFF): inside-out rings + outward links + CW finish wall
  const spir = travelFor(g, 0, { ...base, clearing: 'linked', loop: false });
  const linked = spir.travel.filter((t) => t.role === 'linked');
  eq(linked.length, 1, '3 spiral: 1 linked line');
  ok(!linked[0].closed && linked[0].path.length > 20, '3 spiral: open polyline');
  // Verify inside-out: start is closer to pocket center (40, 25) than end!
  const center = { x: 40, y: 25 };
  const dStart = Math.hypot(linked[0].path[0].x - center.x, linked[0].path[0].y - center.y);
  const dEnd = Math.hypot(linked[0].path.at(-1).x - center.x, linked[0].path.at(-1).y - center.y);
  ok(dStart < dEnd, `3 spiral: runs inside-out (start dist ${dStart.toFixed(1)} < end dist ${dEnd.toFixed(1)})`);
  // Verify link segments step outward (first link in clearing cut)
  const linkIdx = [];
  for (let i = 0; i + 1 < linked[0].path.length; i++) {
    const a = linked[0].path[i], b = linked[0].path[i + 1];
    // On an axis-aligned rectangle pocket, links step perpendicular to the ring edge by ~stepover (3 mm)
    if (Math.abs(a.x - 40) < 1e-3 && Math.abs(b.x - 40) < 1e-3 && Math.abs(b.y - a.y) > 1) linkIdx.push(i);
  }
  ok(linkIdx.length >= 1, '3 spiral: found outward link segments: ' + linkIdx.length);
  for (const li of linkIdx) {
    const a = linked[0].path[li], b = linked[0].path[li + 1];
    ok(Math.hypot(b.x - center.x, b.y - center.y) > Math.hypot(a.x - center.x, a.y - center.y), `3 spiral link ${li}: moves outward`);
  }
  assertArrowsOnPath(linked[0], 'spiral linked');

  // Morphed spiral (Loop OFF)
  const morph = travelFor(g, 0, { ...base, clearing: 'morphed', loop: false });
  const mLine = morph.travel.filter((t) => t.role === 'morphed');
  eq(mLine.length, 1, '3 morphed: 1 open spiral path');
  ok(!mLine[0].closed && Math.hypot(mLine[0].path[0].x - center.x, mLine[0].path[0].y - center.y) < Math.hypot(mLine[0].path.at(-1).x - center.x, mLine[0].path.at(-1).y - center.y), '3 morphed: spirals inside-out');
  assertArrowsOnPath(mLine[0], 'morphed spiral');

  // Loop ON: closed loop travel + native inside finish wall (TASK 850)
  const lp = travelFor(g, 0, { ...base, clearing: 'linked', loop: true });
  eq(lp.travel.map((t) => [t.role, t.closed]), [['loop', true], ['wall', true]], '3 loop ON: closed loop + native finish wall travel');
  assertArrowsOnPath(lp.travel[0], 'pocket loop');
}

// ── 5. On-line Tab strokes ──
{
  const g = makeState([[0, 0, 80, 60]]);
  const tabs = travelFor(g, 0, { cutType: 'online', cutDepth: 6, toolDia: 3.175, holdPart: 'tabs', tabCount: 3, tabWidth: 10 });
  eq(tabs.travel.length, 3, '5 online tabs: 3 strokes get travel marks');
  ok(tabs.travel.every((t) => t.role === 'stroke' && !t.closed && t.direction === 'forward'), '5 online tabs: open forward strokes');
  for (let i = 0; i < 3; i++) {
    const fpPts = tabs.fps[i].toolPaths[0].points;
    ok(nearPt(tabs.travel[i].path[0], fpPts[0]) && nearPt(tabs.travel[i].path.at(-1), fpPts.at(-1)), `5 online tab stroke ${i}: matches exported stroke order`);
    assertArrowsOnPath(tabs.travel[i], `tab stroke ${i}`);
  }
}

// ── 6. Plain On-line, Guide, Stock, held gap strips -> no direction marks ──
{
  const g = makeState([[0, 0, 60, 40]]);
  eq(travelFor(g, 0, { cutType: 'online', cutDepth: 6, toolDia: 4 }).travel, [], '6 plain closed On-line: no travel (operator chooses)');
  eq(travelFor(g, 0, { cutType: 'guide', cutDepth: 'unset', toolDia: 4 }).travel, [], '6 Guide: no travel');
  eq(travelFor(g, 0, { cutType: 'stock', cutDepth: 19, toolDia: 4 }).travel, [], '6 Stock: no travel');
  const heldOut = travelFor(g, 0, { cutType: 'exterior', cutDepth: 12, toolDia: 6, holdPart: 'tabs', tabCount: 3, tabWidth: 10, holdThickness: 2 });
  eq(heldOut.travel.map((t) => t.role), ['outside'], '6 held Outside with tabs: pass 1 gets travel, gap strips do not');
}

// ── 7. Open-path AutoPass note ──
{
  const g = makeState([[0, 0, 80, 50]]);
  const k = keyOf('loop', g.loopFor(0).id);
  const owned = new Set();
  for (const pat of ['linked', 'raster', 'morphed']) {
    const recOff = { cutType: 'pocket', cutDepth: 10, cutOffset: 0, toolDia: 6, ...PICKED, clearing: pat, stepover: 50, finishAllowance: 0.5, rasterAngle: 0, loop: false };
    const notesOff = clearingNoteItems(recOff, clearingSummary(k, recOff, g.state, g.loops, g.loopPolys, owned)).map((i) => i.text);
    eq(notesOff.filter((t) => t === OPEN_PATH_AUTOPASS_NOTE).length, 1, `7 ${pat} Loop off: includes AutoPass reverse line once`);

    const recOn = { ...recOff, loop: true };
    const notesOn = clearingNoteItems(recOn, clearingSummary(k, recOn, g.state, g.loops, g.loopPolys, owned)).map((i) => i.text);
    eq(notesOn.filter((t) => t === OPEN_PATH_AUTOPASS_NOTE).length, 0, `7 ${pat} Loop on (closed): no open-path AutoPass reverse line`);

  }
}

// ── 8. arrowsAlongPath edge cases ──
{
  const seg = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 }]; // leading duplicate point
  const a1 = arrowsAlongPath(seg, false, { spacing: 40, minLen: 10 });
  eq(a1.length, 2, '8 open path 100 with spacing 40 -> 2 arrows');
  ok(a1.every((a) => Math.abs(a.angle) < 1e-9 && a.x > 0 && a.x < 100), '8 open path arrows point +X and stay inside segment');
  eq(arrowsAlongPath([{ x: 0, y: 0 }, { x: 5, y: 0 }], false, { spacing: 40, minLen: 10 }), [], '8 path shorter than minLen -> 0 arrows');
  const shortMid = arrowsAlongPath([{ x: 0, y: 0 }, { x: 15, y: 0 }], false, { spacing: 72, minLen: 10 });
  eq(shortMid.length, 1, '8 short path >= minLen -> 1 arrow at midpoint');
  ok(Math.abs(shortMid[0].x - 7.5) < 1e-6, '8 short path arrow sits at midpoint');
}

console.log(`direction-777-node: ok (${checks} checks)`);
