// tests/relief-contour-1138-node.test.js — TASK 1138 (owner 2026-12-06: the relief toolpaths "take forever" on the phone): a relief CONTOUR computed from the part's
// HEIGHT MAP (#core/relief-contour.js): the tool-centre surface C (the map dilated by the bit), its lines (C = -depth) written as the bit-CENTRE path (On line, offset 0),
// the same outline once, extra heights / flat rings (Adaptive heights), the supports, the part's place in the board; the switch (stepped-cut.js: a part WITH its mesh).
//  1. the O(N K) dilation equals the brute stamp, every bit kind, offsets; C never lets the bit below the surface (erode(C) >= T, a property over random maps);
//     1b. the small pieces a Roughing on the grid can reuse: flat-disc max / min, the distance transform, the one-sided reduction, the free half, the same loop;
//  2. a dome (every bit kind, Smoothing on / off, an Offset + / -): every written line point keeps the bit out of the part (checked against the height map's nodes);
//  3. a staircase (vertical walls): a wall's loop is written once, at the deepest depth of its run;
//  4. a plateau: rings only on the flat ground, at its own height;
//  5. a slope: extra heights; every node between the levels has a line within half a stepover at a height that serves it;
//  6. supports standing (the bit never enters a hand-cut support), sunk / raised Z (the part's place in the board);
//  7. the app: a relief Contour (an STL) takes the height map and writes On line passes at offset 0; the same record without its mesh (a Fusion part's levels) = the
//     polygon path exactly; a drawn shape's Contour = its bytes of before (contour-offset-1075-node C pins them too).
import assert from 'node:assert';
import { dilateBrute, dilateRows, kernelRows, reliefContour, reliefHeightGrid, toolCentreSurface, fileDepthStepMm, RELIEF_CONTOUR, maxDisc, minDisc, distanceTransform, reduceOneSided, toFreeHalf, sameLoop, placedHeights, gridFrame } from '#core/relief-contour.js';
import { gridContoursAt } from '#core/height-map.js';
import { cutterSurface, cutterReach } from '#core/cutter-profile.js';
import { contourStepover, deriveCuts, levelsContour, adaptiveHeights, contourLeftover } from '#core/stepped-cut.js';
import { smoothingOf } from '#core/level-smooth.js';
import { regionsFromRings } from '#core/plot/clip.js';
import * as M from './helpers/stl-mesh.js';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { contourKeyOf, resolveEntry, keyOf, fileShape, planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { PICKED } from './bits-1111.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
let seed = 1138;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const BITS = [
  { shape: 'ballnose', toolDia: 3.175, angle: 90, extra: null },
  { shape: 'endmill', toolDia: 3.175, angle: 90, extra: null },
  { shape: 'vbit', toolDia: 6.35, angle: 60, extra: null },
  { shape: 'taperball', toolDia: 1.5875, angle: 90, extra: { taperAngle: 5.4, shankDia: 6.35 } },
  { shape: 'taperflat', toolDia: 1, angle: 90, extra: { taperAngle: 10, shankDia: 4 } },
  { shape: 'bowl', toolDia: 6.35, angle: 90, extra: { cornerRadius: 1.2 } },
];

// ── 1. the dilation ──
{
  for (const b of BITS) for (const [c, off] of [[0.1, 0], [0.23, 0.31]]) {
    const s = cutterSurface(b.shape, b.toolDia, b.angle, b.extra), rows = kernelRows((r) => s.heightAt(Math.max(0, r - off)), s.widest + off, c);
    const W = 41 + Math.floor(rnd() * 20), H = 37 + Math.floor(rnd() * 20), T = new Float64Array(W * H);
    for (let i = 0; i < T.length; i++) T[i] = rnd() < 0.2 ? -Infinity : -5 * rnd() - ((i % W) > W / 2 ? 0 : 3);
    const A = dilateRows(T, W, H, rows), B = dilateBrute(T, W, H, rows);
    let diff = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) diff++;
    eq(diff, 0, `${b.shape} cell ${c} offset ${off}: the O(N K) dilation = the brute stamp, value for value (${W} x ${H}, ${rows.length} kernel rows)`);
    // erode(C) >= T: from every node the bit may stand at (tip at C), its surface never under a node of the part
    let worst = -Infinity;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const t = T[j * W + i];
      if (t === -Infinity) continue;
      let low = Infinity;
      for (let dy = -(rows.length - 1); dy < rows.length; dy++) { const jj = j + dy; if (jj < 0 || jj >= H) continue; const { a, k } = rows[Math.abs(dy)]; for (let dx = -a; dx <= a; dx++) { const ii = i + dx; if (ii < 0 || ii >= W) continue; low = Math.min(low, A[jj * W + ii] + k[Math.abs(dx)]); } }
      worst = Math.max(worst, t - low);
    }
    ok(worst <= 1e-12, `${b.shape} cell ${c}: the bit's surface, tip on C anywhere, never below the part (worst ${worst})`);
  }
}

// ── 1b. the module's small pieces (TASK 1138: reusable by a Roughing on the grid): the flat-disc filters, the distance transform, the one-sided reduction, the free half,
// the same loop ──
{
  const W = 37, H = 29, c = 0.1, src = new Float64Array(W * H);
  for (let i = 0; i < src.length; i++) src[i] = rnd() < 0.1 ? -Infinity : 3 * rnd();
  for (const R of [0.1, 0.25, 0.4]) {
    const mx = maxDisc(src, W, H, R, c), mn = minDisc(src, W, H, R, c, -99);
    let bad = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let a = -Infinity, b = Infinity;
      for (let jj = 0; jj < H; jj++) for (let ii = 0; ii < W; ii++) if (Math.hypot(ii - i, jj - j) * c <= R + 1e-9) { const v = src[jj * W + ii]; a = Math.max(a, v); b = Math.min(b, v === -Infinity ? -99 : v); }
      if (a !== mx[j * W + i] || b !== mn[j * W + i]) bad++;
    }
    eq(bad, 0, `maxDisc / minDisc radius ${R}: the max / min over the disc at every node (a node with no part counted as the floor)`);
  }
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = rnd() < 0.85 ? 1 : 0;
  const d2 = distanceTransform(mask, W, H);
  let bad = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let b = Infinity; for (let jj = 0; jj < H; jj++) for (let ii = 0; ii < W; ii++) if (!mask[jj * W + ii]) b = Math.min(b, (ii - i) ** 2 + (jj - j) ** 2); if (b !== d2[j * W + i]) bad++; }
  eq(bad, 0, 'distanceTransform: the squared distance of every node to the nearest 0 node, exactly');
  // a wavy loop reduced one-sidedly: every dropped point on the free side within tol, on the part's side within safe
  const loop = []; for (let k = 0; k < 400; k++) { const t = (2 * Math.PI * k) / 400, r = 10 + 0.3 * Math.sin(7 * t) + 0.02 * Math.sin(91 * t); loop.push([r * Math.cos(t), r * Math.sin(t)]); }
  for (const partLeft of [true, false]) {
    const red = reduceOneSided(loop, 0.05, 0.001, partLeft);
    // the loop runs counter-clockwise: its inside is on its left. Each original point's signed distance to the reduced loop's chords: + toward its inside
    let worstFree = 0, worstPart = 0;
    for (const p of loop) {
      let best = Infinity, sgn = 0;
      for (let i = 0; i < red.length; i++) { const a = red[i], b = red[(i + 1) % red.length], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2)); const dd = Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); if (dd < best) { best = dd; sgn = vx * (p[1] - a[1]) - vy * (p[0] - a[0]) > 0 ? 1 : -1; } }
      // a point left of the reduced line (inside) when the part is inside: the line passed outside it (the free side)
      if ((sgn > 0) === partLeft) worstFree = Math.max(worstFree, best); else worstPart = Math.max(worstPart, best);
    }
    ok(red.length < loop.length / 3 && worstFree <= 0.05 + 1e-9 && worstPart <= 0.001 + 1e-9, `reduceOneSided (the part ${partLeft ? 'inside' : 'outside'}): ${loop.length} -> ${red.length} points, the line at most ${worstFree.toFixed(4)} mm off on the free side, ${worstPart.toFixed(5)} on the part's`);
  }
  // toFreeHalf: every point within half a cell of a node of its edge that is at or under the iso (a box 5 high on 0: its walls' crossings linear, 0.4 / 0.8 of the way)
  const field = new Float64Array(W * H);
  for (let j = 2; j < H - 2; j++) for (let i = 15; i < W - 2; i++) field[j * W + i] = 5;
  const freeHalf = (L, iso) => L.every(([x, y]) => { const fi = x / c + 0.5, fj = y / c + 0.5; const near = [[Math.floor(fi), Math.round(fj)], [Math.ceil(fi), Math.round(fj)], [Math.round(fi), Math.floor(fj)], [Math.round(fi), Math.ceil(fj)]];
    return near.some(([i, j]) => field[j * W + i] <= iso && Math.hypot(fi - i, fj - j) <= 0.5 + 1e-9); });
  const at2 = gridContoursAt({ W, H, h: field, cell: c }, [2])[0], at4 = gridContoursAt({ W, H, h: field, cell: c }, [4])[0];
  ok(at2.length === 1 && freeHalf(at2[0], 2) && !freeHalf(at4[0], 4), 'gridContoursAt: at 2 the crossings 0.4 of the way (the free half), at 4 0.8 of the way (the part’s half)');
  ok(freeHalf(toFreeHalf(at4[0].map((p) => p.slice()), field, W, c, 4), 4) && JSON.stringify(toFreeHalf(at2[0].map((p) => p.slice()), field, W, c, 2)) === JSON.stringify(at2[0]), 'toFreeHalf: every point moved onto the free half of its edge; a point already there stays');
  ok(sameLoop([[0, 0], [1, 0], [1, 1]], [[0.005, 0], [1, 0.009], [1, 1]], 0.01) && !sameLoop([[0, 0], [1, 0], [1, 1]], [[0.02, 0], [1, 0], [1, 1]], 0.01) && !sameLoop([[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0]], 0.01), 'sameLoop: the same points within the tolerance');
}

// ── a height-field mesh (n x n cells over size x size mm, top z = f(x, y), a base at 0) ──
function field(f, size, cells) {
  const out = [], P = (i, j) => [(i / cells) * size, (j / cells) * size, f((i / cells) * size, (j / cells) * size)], B = (x, y) => [x, y, 0];
  const tri = (a, b, c) => out.push(...a, ...b, ...c);
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); tri(a, b, c); tri(a, c, d); }
  tri(B(0, 0), B(size, size), B(size, 0)); tri(B(0, 0), B(0, size), B(size, size));
  return { tris: new Float32Array(out), rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unit: 'mm', scale: { x: 1, y: 1, z: 1 } };
}
const ID = [1, 0, 0, 1, 0, 0];
const TOL = RELIEF_CONTOUR.sameMm + 1e-9; // a line is the loop of C = its height + sameMm (heights within it are one: the map's float noise)
// how far the bit (tip at its depth, centre on a written point) enters the part, against the height map's nodes (+ supports: world regions standing to the top)
function overcut(mesh, place, steps, b, extra = 0, inSupport = null) {
  const g = reliefHeightGrid(mesh), c = g.cell, s = cutterSurface(b.shape, b.toolDia, b.angle, b.extra), R = s.widest, K = Math.ceil((R + extra) / c) + 1;
  const at = place.at || ID, det = at[0] * at[3] - at[1] * at[2];
  const gTab = new Float64Array(Math.ceil(R / 1e-3) + 2); for (let q = 0; q < gTab.length; q++) gTab[q] = s.heightAt(Math.min(R, q * 1e-3));
  // every point in the map's node coordinates, and the part's heights from the board's top (+ the supports) over their reach, made once
  const P = [];
  for (const st of steps) for (const l of st.loops) for (const p of l.polygon) { const X = p.x - at[4], Y = p.y - at[5], x = (at[3] * X - at[2] * Y) / det, y = -(-at[1] * X + at[0] * Y) / det; P.push([x, y, st.depth, p]); }
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const [x, y] of P) { i0 = Math.min(i0, Math.floor(x / c + 0.5) - K); i1 = Math.max(i1, Math.ceil(x / c + 0.5) + K); j0 = Math.min(j0, Math.floor(y / c + 0.5) - K); j1 = Math.max(j1, Math.ceil(y / c + 0.5) + K); }
  const TW = i1 - i0 + 1, TH = j1 - j0 + 1, T = new Float64Array(TW * TH).fill(-Infinity);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    let t = -Infinity;
    if (i >= 0 && j >= 0 && i < g.W && j < g.H && g.h[j * g.W + i] !== -Infinity) t = Math.min(0, g.h[j * g.W + i] - g.zTop - (place.drop || 0));
    if (inSupport) { const xq = (i - 0.5) * c, yq = (j - 0.5) * c; if (inSupport({ x: at[0] * xq - at[2] * yq + at[4], y: at[1] * xq - at[3] * yq + at[5] })) t = 0; }
    T[(j - j0) * TW + i - i0] = t;
  }
  let worst = 0, worstAt = null;
  for (const [x, y, d, p] of P) {
    const fi = x / c + 0.5, fj = y / c + 0.5;
    for (let j = Math.floor(fj) - K; j <= Math.ceil(fj) + K; j++) for (let i = Math.floor(fi) - K; i <= Math.ceil(fi) + K; i++) {
      const t = T[(j - j0) * TW + i - i0];
      if (!(t > -d)) continue; // the bit's surface is never below its tip: a node at or under the tip is never entered
      const xq = (i - 0.5) * c, yq = (j - 0.5) * c, r = Math.hypot(xq - x, yq - y);
      if (r > R + extra) continue;
      const re = Math.max(0, r - extra);
      if (t - (-d + gTab[Math.floor(re / 1e-3)]) <= 0) continue; // (the table: g at the radius rounded down, never more than g: a quick no)
      const o = t - (-d + s.heightAt(re));
      if (o > worst) { worst = o; worstAt = [p.x, p.y, d, xq, yq, t, r]; }
    }
  }
  return { worst, pts: P.length, worstAt };
}
const depthsOf = (step, D, top = 0) => { const o = []; for (let i = 1; top + i * step < D - 1e-9; i++) o.push(Math.round((top + i * step) * 1e9) / 1e9); o.push(D); return o; };
const run = (mesh, b, o = {}) => {
  const h = o.leftover ?? 0.05, reach = cutterReach(b.shape, b.toolDia, b.angle, b.extra);
  return reliefContour(mesh, o.place || { at: ID, drop: 0 }, { depths: depthsOf(h > 0 ? h : 0.25, o.D, o.top || 0), leftover: h, stepover: h > 0 ? contourStepover(reach, h) : 0, resolution: o.res || 0.001, smoothing: o.smoothing || 0, cutter: b, offset: o.offset || 0, supports: o.supports || null, top: o.top || 0 });
};

// ── 2. a dome: every bit, smoothing, offsets: the lines keep the bit out of the part ──
const DOME = field((x, y) => 1 + Math.max(0, 5 - ((x - 10) ** 2 + (y - 10) ** 2) / 12), 20, 80);
{
  for (const b of BITS) {
    const R = run(DOME, b, { D: 6 });
    const o = overcut(DOME, { at: ID, drop: 0 }, R.steps, b);
    ok(R.steps.length > 50 && o.worst <= TOL, `the dome, ${b.shape}: ${R.steps.length} heights, ${o.pts} line points, the bit never in the part (worst ${o.worst.toExponential(2)} mm)`);
    ok(R.steps.every((st) => st.loops.every((l) => l.polygon.length >= 3)), `${b.shape}: every line a closed loop`);
  }
  const b = BITS[0];
  for (const [smoothing, offset] of [[0.05, 0], [0, 0.4], [0, -0.3], [0.05, -0.3]]) {
    const R = run(DOME, b, { D: 6, smoothing, offset });
    const o = overcut(DOME, { at: ID, drop: 0 }, R.steps, b, offset);
    ok(o.worst <= TOL, `the dome, Smoothing ${smoothing}, Offset ${offset}: the bit widened by the Offset never in the part (worst ${o.worst.toExponential(2)})`);
    if (smoothing) ok(R.steps.some((st) => st.loops.some((l) => l.ring && l.ring.segs.length)), 'Smoothing: the lines are fitted curves');
  }
  // an Offset leaves more wood: the deepest level's line farther out
  const box = (R) => { const l = R.steps.at(-1).loops.filter((x) => x.outer)[0].polygon; return Math.max(...l.map((p) => p.x)) - Math.min(...l.map((p) => p.x)); };
  ok(box(run(DOME, b, { D: 6, offset: 0.4 })) > box(run(DOME, b, { D: 6 })) + 0.7, 'an Offset of 0.4 mm: the deepest line 0.4 mm farther out each side');
  ok(box(run(DOME, b, { D: 6, offset: -0.3 })) < box(run(DOME, b, { D: 6 })) - 0.5, 'an Offset of -0.3 mm: nearer');
  // the levels on the file's depth grid (inches: 0.001 in)
  const inch = run(DOME, b, { D: 6, res: fileDepthStepMm('in') });
  ok(inch.steps.every((st) => Math.abs(st.depth / 0.0254 - Math.round(st.depth / 0.0254)) < 1e-6), 'in an inch document every height is on the file\'s 0.001 in grid (the depth written is the depth the line was made for)');
  eq([fileDepthStepMm('mm'), fileDepthStepMm('in')], [0.001, 0.0254], 'the file\'s depth step: 0.001 of the unit (origin-rules.js paramFormat)');
}

// ── 3. a staircase: 3 square terraces, walls 2 mm tall (the ball's radius 1.59): each wall's lower loop once, at its deepest ──
const STAIR = field((x, y) => { const r = Math.max(Math.abs(x - 15), Math.abs(y - 15)); return r < 4 ? 7 : r < 8 ? 5 : r < 12 ? 3 : 1; }, 30, 300);
{
  const b = BITS[1]; // the end mill: its surface is flat, so below a wall's top C is a wall too: the same loop at every depth down to the next terrace
  const R = run(STAIR, b, { D: 6, leftover: 0 });
  const box = (l) => { const xs = l.polygon.map((p) => p.x); return Math.max(...xs) - Math.min(...xs); };
  const widths = R.steps.flatMap((st) => st.loops.filter((l) => l.outer).map((l) => [st.depth, +box(l).toFixed(2)]));
  const byWidth = new Map(); for (const [d, w] of widths) { if (!byWidth.has(w)) byWidth.set(w, []); byWidth.get(w).push(d); }
  const repeated = [...byWidth.entries()].filter(([, ds]) => ds.length > 1);
  ok(R.counts.merged > 10 && repeated.length === 0, `an end mill on the staircase: ${R.counts.merged} loops of the walls moved deeper, no outline written twice (${widths.length} outer loops)`);
  ok(widths.some(([d, w]) => Math.abs(d - 2) < 1e-9 && Math.abs(w - (8 + 3.175)) < 0.25) && widths.some(([d, w]) => Math.abs(d - 4) < 1e-9 && Math.abs(w - (16 + 3.175)) < 0.25), 'each terrace\'s wall cut at the depth of the terrace below it (2 and 4 mm), the bit\'s radius off it');
  const os = overcut(STAIR, { at: ID, drop: 0 }, R.steps, b); ok(os.worst <= TOL, `the staircase: the bit never in the part (worst ${os.worst} at ${os.worstAt})`);
}

// ── 4. a plateau: a 12 mm square 2 mm high on a flat 30 mm square (1 mm), Adaptive heights: rings only on the flat ground, at its own height ──
const PLATEAU = field((x, y) => (Math.max(Math.abs(x - 15), Math.abs(y - 15)) < 6 ? 3 : 1), 30, 300);
{
  const b = BITS[0], R = run(PLATEAU, b, { D: 2.5 });
  const rings = R.steps.flatMap((st) => st.loops.filter((l) => l.fill).map(() => st.depth));
  const depths = [...new Set(rings)].sort((a, c) => a - c);
  eq(depths, [0, 2].filter((d) => d > 0), `the rings (${rings.length}) all at the low flat ground's own height (2 mm deep): none on the plateau's top (the board's surface) nor its walls`);
  ok(rings.length >= 4 && R.counts.flatPatches >= 1, `${R.counts.flatPatches} flat patch(es), ${rings.length} rings`);
  ok(overcut(PLATEAU, { at: ID, drop: 0 }, R.steps, b).worst <= TOL, 'the plateau: the bit never in the part');
  // the flat ground covered: every node of it within half a stepover of a pass's centre at its height
  const s = contourStepover(cutterReach('ballnose', 3.175, 90), 0.05), lines = R.steps.filter((st) => Math.abs(st.depth - 2) < 1e-9).flatMap((st) => st.loops.map((l) => l.polygon));
  const segDist = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L)) : 0; return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
  const lineDist = (p) => { let d = Infinity; for (const l of lines) for (let i = 0, j = l.length - 1; i < l.length; j = i++) d = Math.min(d, segDist(p, l[j], l[i])); return d; };
  let far = 0;
  for (let x = 1; x < 29; x += 0.37) for (let y = 1; y < 29; y += 0.41) {
    if (Math.max(Math.abs(x - 15), Math.abs(y - 15)) < 6 + 1.6 + s / 2) continue; // the plateau and the band its wall's lines serve
    if (Math.max(Math.abs(x - 15), Math.abs(y - 15)) > 13.4) continue;
    const d = lineDist({ x, y: -y });
    far = Math.max(far, d);
  }
  ok(far <= s / 2 + 0.15, `the flat ground: no point farther than half a stepover (+ a cell and a half) from a pass at its height (worst ${far.toFixed(3)}, half ${(s / 2).toFixed(3)})`);
}

// ── 5. a slope (a 5 degree ramp): extra heights; every node between two levels has a written line within half a stepover at a height that serves it ──
const RAMP = field((x) => 1 + 4 + Math.tan((5 * Math.PI) / 180) * x, 30, 300);
{
  const b = BITS[0], h = 0.05, R = run(RAMP, b, { D: 5.5, leftover: h });
  const s = contourStepover(cutterReach('ballnose', 3.175, 90), h);
  ok(R.counts.extraHeights > 10 && !R.steps.some((st) => st.loops.some((l) => l.fill)), `a 5 degree ramp: ${R.counts.extraHeights} extra heights (lines that follow the slope), no ring (it is not flat)`);
  // the written lines' heights, sorted: on the ramp (slope tan 5 = 0.0875) two consecutive heights a stepover apart sideways are at most s x 0.0875 + a file step apart
  const ds = R.steps.map((st) => st.depth).filter((d) => d > 0.5 && d < 2.4).sort((a, c) => a - c);
  const gaps = ds.slice(1).map((d, i) => d - ds[i]);
  ok(Math.max(...gaps) <= s * Math.tan((5 * Math.PI) / 180) + 0.002 + 1e-9, `the heights across the ramp: at most a stepover apart sideways (largest gap ${Math.max(...gaps).toFixed(4)} mm in height = ${(Math.max(...gaps) / Math.tan((5 * Math.PI) / 180)).toFixed(3)} mm sideways, stepover ${s.toFixed(3)})`);
  const off = run(RAMP, b, { D: 5.5, leftover: 0 });
  ok(off.counts.extraHeights === 0 && off.steps.length < R.steps.length / 2, `Adaptive heights off: the levels alone (${off.steps.length} heights, ${R.steps.length} with the fill)`);
  ok(overcut(RAMP, { at: ID, drop: 0 }, R.steps, b).worst <= TOL, 'the ramp: the bit never in the part');
}

// ── 6. supports, the part's place in the board ──
{
  const b = BITS[0];
  // a hand-cut column (6 mm across) beside the dome, partly over it, placed with the part moved and turned (its levels' frame)
  const at = [Math.cos(0.4), Math.sin(0.4), -Math.sin(0.4), Math.cos(0.4), 50, 20];
  const ring = M.circle(at[4] + 2, at[5] - 3, 3, 40);
  const supports = { regions: regionsFromRings([[...ring, ring[0]]], 'nonzero'), key: 'col' };
  const inCol = (w) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if ((ay > w.y) !== (by > w.y) && w.x < ((bx - ax) * (w.y - ay)) / (by - ay) + ax) c = !c; } return c; }; // the column as drawn (its 40-gon)
  const R = run(DOME, b, { D: 6, place: { at, drop: 0 }, supports });
  const oc = overcut(DOME, { at, drop: 0 }, R.steps, b, 0, inCol); ok(oc.worst <= TOL, `(worst ${oc.worst} ${oc.worstAt}) a hand-cut column: the bit never enters it (nor the part), the part moved and turned`);
  const deep = Math.min(...R.steps.filter((st) => st.depth >= 1.6).flatMap((st) => st.loops.flatMap((l) => l.polygon.map((p) => Math.hypot(p.x - (at[4] + 2), p.y - (at[5] - 3))))));
  ok(deep >= 3 * Math.cos(Math.PI / 40) + 1.5875 - 0.1 * Math.SQRT1_2, `below the ball's radius every line at least the bit's radius off the column, to the grid (the column stands at the map's nodes: its edge within half a cell's diagonal of them) (nearest centre ${deep.toFixed(3)} mm from its axis)`);
  // sunk 2 mm: no line above the part's top, the bit out of the part placed there; raised 1 mm: its top cut at the board's surface
  const sunk = run(DOME, b, { D: 8, top: 2, place: { at: ID, drop: 2 } });
  ok(sunk.steps.every((st) => st.depth > 2) && overcut(DOME, { at: ID, drop: 2 }, sunk.steps, b).worst <= TOL, `sunk 2 mm: every height below the part's top (first ${sunk.steps[0].depth}), the bit out of the part`);
  const raised = run(DOME, b, { D: 5, place: { at: ID, drop: -1 } });
  ok(overcut(DOME, { at: ID, drop: -1 }, raised.steps, b).worst <= TOL && raised.steps[0].depth < 0.2, `raised 1 mm: its top cut flat at the surface (first height ${raised.steps[0].depth}), the bit out of the part`);
  // placedHeights: the heights from the board's top (raised: never above it), the column at the board's top, the grid grown to hold it and the pad
  const g = reliefHeightGrid(DOME), up = placedHeights(DOME, { at, drop: -1 }, { pad: 2, supports });
  let top = -Infinity, inside = 0, col = 0;
  for (let J = 0; J < up.H; J++) for (let I = 0; I < up.W; I++) {
    const t = up.T[J * up.W + I]; if (t === -Infinity) continue;
    top = Math.max(top, t);
    const w = up.frame.toWorld((I - up.ox - 0.5) * g.cell, (J - up.oy - 0.5) * g.cell);
    if (inCol(w)) { inside++; if (t === 0) col++; }
  }
  ok(top === 0 && inside > 2000 && col === inside, `placedHeights: raised 1 mm, nothing above the board's top; every node of the column (${inside}) at the board's top`);
  const s0 = toolCentreSurface(DOME, { at: ID, drop: 0 }, { cutter: b, extra: 0 }), s1 = toolCentreSurface(DOME, { at: ID, drop: 0 }, { cutter: b, extra: 0 });
  ok(s0 === s1, 'the tool-centre surface is made once per mesh, place, bit and offset');
}

// ── 7. the app ──
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
{
  const app = await open({ host: 'shaper' });
  try {
    app.modes.showMode('prepare');
    app.stl.openFile(M.binaryStl(M.dome(14, 16, 48)), 'dome.stl');
    addOnRelief(app, 'roughing'); addOnRelief(app, 'contour');
    const ck = contourKeyOf(reliefParts().at(-1));
    const e = resolveEntry(ck, V2_PLAN.get(ck));
    ok(e.rec.reliefMesh && e.rec.reliefMesh.tris instanceof Float32Array && e.rec.reliefPlace && e.rec.depthStepMm === 0.001, 'a relief Contour is handed its part\'s mesh, its place and the file\'s depth step');
    const cuts = deriveCuts(e.target, effectiveCutRecord(e.rec), app.state);
    ok(cuts.length > 50 && cuts.every((c) => c.cutType === 'online' && c.rec.cutType === 'online' && c.rec.cutOffset === 0 && c.offsetSide === 0), `its ${cuts.length} passes: On line cuts at offset 0 (the bit centre's path)`);
    ok(cuts.every((c) => c.centers.length === 1 && c.centers[0].points === c.polygon && c.room), 'each pass\'s centre path IS its line');
    // (TASK 1143: the part's Roughing writes On line loops too, cut on its height grid: the file of the Contour alone)
    const svg = shaperSvgOf(app.state, planEntries({ ticked: true }).filter((x) => x.planKey === ck));
    const contourEls = svg.split('\n').filter((l) => /shaper:cutType="online"/.test(l));
    ok(contourEls.length === cuts.length && contourEls.every((l) => /shaper:cutOffset="0mm"/.test(l) && /shaper:toolDia="/.test(l)), `the file: ${contourEls.length} On line paths, offset 0, the bit still named`);
    // the same record without its mesh (a part from no mesh: a Fusion part's levels): the polygon path, exactly
    const { reliefMesh, reliefPlace, depthStepMm, ...fusionLike } = e.rec; // eslint-disable-line no-unused-vars
    fusionLike.adaptiveHeights = false; // (its levels every Step depth: the polygon engine's fill rings on 280 levels take seconds, and are 1124's own test)
    const poly = deriveCuts(e.target, effectiveCutRecord(fusionLike), app.state);
    const R = effectiveCutRecord(fusionLike);
    const direct = levelsContour(R.levels, { step: R.stepDepth, leftover: adaptiveHeights(R) ? contourLeftover(R) : 0, depth: R.baseDepth, smoothing: smoothingOf('contour', R.smoothing), cutter: { toolDia: R.toolDia, shape: R.cutterShape, angle: R.cutterAngle, extra: R, offset: Number(R.cutOffset) || 0 }, top: R.partTop });
    ok(poly.length === direct.paths.length && poly.every((c, i) => c.cutType !== 'online' && c.polygon === direct.paths[i].polygon), `without its mesh: the polygon engine's ${poly.length} Outside / Inside passes, the same objects`);
  } finally { await app.close(); }
}
{
  const app = await open({ host: 'shaper' });
  try {
    const st = app.state;
    [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
    for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
    const K = keyOf('loop', findLoops(st)[0].id);
    fileShape(contourKeyOf(K), { cutType: 'contour', cutDepth: 5, toolDia: 3.175, cutterShape: 'ballnose', cutterAngle: 90, stepDepth: 0.25, ...PICKED }, st, { join: false });
    eq(shaperSvgOf(st, planEntries({ ticked: true })), [
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:shaper="http://www.shapertools.com/namespaces/shaper" width="40mm" height="40mm" viewBox="0 0 40 40">',
      '  <path d="M 0 0 L 40 0 L 40 40 L 0 40 Z" fill="#FFFFFF" stroke="#000000" shaper:cutType="inside" shaper:cutDepth="5.000 mm" shaper:cutOffset="0mm" shaper:toolDia="3.175 mm"/>',
      '</svg>',
    ].join('\n'), 'a drawn shape\'s Contour: its file byte for byte as before (the polygon path)');
  } finally { await app.close(); }
}
console.log(`relief-contour-1138-node: ${n} checks passed`);
