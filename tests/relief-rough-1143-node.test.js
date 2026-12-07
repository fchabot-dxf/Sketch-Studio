// tests/relief-rough-1143-node.test.js — TASK 1143 (owner 2026-12-06: his Roughing on a relief takes 30+ s on the phone; task 1145: a spot whose own level's piece was
// dropped was left at the full board height, a POST): the relief ROUGHING on the part's height grid (#core/relief-rough.js), checked by an INDEPENDENT simulator
// (tests/helpers/rough-sim.js: its own rasteriser and flat-disc max, the Origin's offset by Clipper) on synthetic parts:
//  1. the pieces: the flat-disc max = relief-contour.js dilateBrute's stamp; the level map; the components; contoursInCells = gridContoursAt; the wide parts; the open
//     line's one-sided reduction; the regions by containment;
//  2. SAFE (the bit never below the model + allowance) and COMPLETE (no spot the bit could reach, by the Origin's own rule, left more than one level step above that
//     level, to within the grid's slack: a node is cut to within a cell by its loop or a deeper pocket beside it, a pocket's outline lies up to half a cell + its
//     one-sided reduction inside its nodes' reach) on a dome, a steep cone, a stepped part, a narrow trench (the post case: no spot left at the board's height, every terrace node cut), an allowance and an
//     Offset; NOTHING DROPPED: every point is cut at least as deep as the deepest terrace node within r - that slack (a loop sweeps what a pocket over its nodes
//     would, within a cell: the owner's rule);
//  3. a vertical wall = one path, at its foot; a wide floor stays a pocket; the steep cone's terraces are loops (counted);
//  4. supports: the bit never enters a hand-cut support; the Shaper-cut ones are kept by the main passes and cut by the support passes (marked, after them);
//  5. memo, the area boxes, the `left` report (a hole narrower than the bit: counted, its wood said).
import assert from 'node:assert';
import { reliefRoughing, discMax, levelMap, labelComponents, wideNodes, reduceOneSidedOpen, regionsOfLoops, maskOfRegions, roughHeights, RELIEF_ROUGH } from '#core/relief-rough.js';
import { dilateBrute, kernelRows, reliefHeightGrid } from '#core/relief-contour.js';
import { gridContoursAt, contoursInCells } from '#core/height-map.js';
import { regionsFromRings, offsetRegions, unionRegions } from '#core/plot/clip.js';
import { modelGrid, simulateCuts, measure, simDiscMax } from './helpers/rough-sim.js';
import { STL_SLICE } from '#core/stl-slice.js';
import * as M from './helpers/stl-mesh.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
let seed = 1143;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// a part as a HEIGHT FIELD mesh: z(x, y) (mm, >= 0) over [0, X] x [0, Y] every `step` mm, two triangles a quad (the top surface is what the height map reads)
function fieldMesh(X, Y, step, z) {
  const nx = Math.round(X / step), ny = Math.round(Y / step), out = [];
  const P = (i, j) => [i * step, j * step, z(i * step, j * step)];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); out.push(...a, ...b, ...c, ...a, ...c, ...d); }
  return { tris: new Float32Array(out), rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unit: 'mm', scale: null };
}
const ringOf = (pts) => { const r = pts.map(([x, y]) => [x, y]); r.push(r[0].slice()); return r; };
const depthsTo = (step, D) => { const d = []; for (let k = 1; k * step < D - 1e-9; k++) d.push(+(k * step).toFixed(9)); d.push(D); return d; };
// the engine's items as the plain cuts the Origin gets (stepped-cut.js writes them so: a pocket's region, a loop's line at its depth)
const cutsOf = (items) => items.map((it) => (it.kind === 'pocket'
  ? { cutType: 'pocket', outerPoly: it.region.outer.slice(0, -1).map(([x, y]) => ({ x, y })), holePolys: it.region.holes.map((h) => h.slice(0, -1).map(([x, y]) => ({ x, y }))), rec: { cutDepth: it.depth }, support: Boolean(it.support) }
  : { cutType: 'online', polygon: it.line.polygon, centers: [{ closed: it.line.closed }], rec: { cutDepth: it.depth }, support: Boolean(it.support) }));
// the part's world outline (the payload frame (x, y) -> world (x, -y): relief-contour.js gridFrame with no placement)
const worldRect = (x0, y0, x1, y1) => regionsFromRings([ringOf([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]])]);

// ── 1. the pieces ──
{
  // the flat-disc max = the brute stamp of a flat kernel, value for value (-Infinity = no part)
  for (const [c, R] of [[0.1, 0.35], [0.2, 1.3], [0.1, 0]]) {
    const W = 33 + Math.floor(rnd() * 9), H = 27 + Math.floor(rnd() * 9), src = new Float64Array(W * H);
    for (let i = 0; i < src.length; i++) src[i] = rnd() < 0.15 ? -Infinity : -4 * rnd();
    const A = discMax(src, W, H, R, c), B = dilateBrute(src, W, H, kernelRows(() => 0, R, c));
    let diff = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) diff++;
    eq(diff, 0, `discMax cell ${c} radius ${R}: the brute stamp's value at every node (${W} x ${H})`);
    const S = simDiscMax(src, W, H, R, c);
    let diff2 = 0; for (let i = 0; i < A.length; i++) if (A[i] !== S[i]) diff2++;
    eq(diff2, 0, `the simulator's own flat-disc max = the engine's (radius ${R})`);
  }
  // the level map: the count of levels a surface reaches (a prefix)
  eq([...levelMap(Float64Array.from([0, -0.4, -0.5, -0.5000005, -1.2, -Infinity, 5]), [0.5, 1, 1.5])], [0, 0, 1, 1, 2, 3, 0], 'levelMap: C <= -d (a millionth of float noise counts as reaching)');
  // components: 8-connected, by value
  const km = Uint8Array.from([1, 1, 0, 2, 0, 0, 1, 0, 2, 2, 0, 0, 0, 0, 0, 1]); // 4 x 4
  const L = labelComponents(km, 4, 4);
  eq(L.comps.map((cp) => [cp.k, cp.n]), [[1, 3], [2, 1], [2, 2], [1, 1]], 'labelComponents: the 8-connected pieces of each value');
  // contoursInCells: the same loops as gridContoursAt when the cells hold every crossed cell
  const W = 40, H = 30, h = new Float64Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = Math.hypot(i - 18, j - 14) < 9 ? 2 - 0.1 * Math.hypot(i - 18, j - 14) : -1;
  const all = gridContoursAt({ W, H, h, cell: 0.1 }, [0.5])[0], cells = [];
  for (let j = 2; j < 28; j++) for (let i = 6; i < 32; i++) cells.push(j * W + i);
  eq(JSON.stringify(contoursInCells({ W, H, h, cell: 0.1 }, 0.5, cells)), JSON.stringify(all), 'contoursInCells: the loops gridContoursAt finds, from the cells round them alone');
  // the wide parts: a node whose disc of two cells is all its value, and that disc
  const K = new Uint8Array(15 * 9);
  for (let j = 1; j < 8; j++) for (let i = 1; i < 13; i++) K[j * 15 + i] = i < 9 ? 1 : 2;
  const wd = wideNodes(K, 15, 9);
  ok(wd[4 * 15 + 4] && wd[2 * 15 + 4] && wd[1 * 15 + 4] && !wd[1 * 15 + 1] && !wd[4 * 15 + 10] && !wd[4 * 15 + 12], 'wideNodes: an 8 x 7 block is wide round its core (five across), not at its corners; a band four across is not');
  // the open line's one-sided reduction: a dropped point never on the part's side by more than `safe`
  const line = []; for (let k = 0; k <= 200; k++) { const x = k * 0.05; line.push([x, 0.3 * Math.sin(x) + 0.02 * Math.sin(13 * x)]); }
  for (const partLeft of [true, false]) {
    const red = reduceOneSidedOpen(line, 0.05, 0.001, partLeft);
    let worstPart = 0;
    for (const p of line) { let best = Infinity, sgn = 0; for (let i = 0; i + 1 < red.length; i++) { const a = red[i], b = red[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy))), dd = Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); if (dd < best) { best = dd; sgn = vx * (p[1] - a[1]) - vy * (p[0] - a[0]) > 0 ? 1 : -1; } } if ((sgn > 0) !== partLeft) worstPart = Math.max(worstPart, best); }
    ok(red.length < line.length / 4 && red[0] === line[0] && red[red.length - 1] === line[line.length - 1] && worstPart <= 0.001 + 1e-9, `reduceOneSidedOpen (part ${partLeft ? 'left' : 'right'}): ${line.length} -> ${red.length} points, ends kept, ${worstPart.toFixed(5)} mm on the part's side`);
  }
  // the regions of a level's loops by containment: a free square with an island, a free square inside the island
  const sq = (x0, x1, cw) => { const p = [[x0, x0], [x1, x0], [x1, x1], [x0, x1]]; return cw ? p.reverse() : p; };
  const regs = regionsOfLoops([sq(0, 10, true), sq(2, 8, false), sq(4, 6, true)]);
  eq(regs.map((g) => [g.outer[0], g.holes.length]).sort(), [[[0, 10], 1], [[4, 6], 0]].sort(), 'regionsOfLoops: each free outer (clockwise) with the islands directly in it');
}

// ── 2.-3. the parts ──
const BIT = 6.35, r = BIT / 2, m = BIT / 4;
// THE GRID'S SLACK (relief-rough.js header 4-5): a node is cut to within a cell by its loop or by the deeper pocket beside it, and a pocket's outline lies up to half
// a cell (the free half of its grid edge) + its one-sided reduction (STL_SLICE.simplifyMm) + its Smoothing inside its nodes' reach
const slackOf = (cell, smoothing = 0) => // `cell` = the engine's grid cell (RELIEF_ROUGH.cellMm or coarser: its counts.cell)
  1.5 * cell + STL_SLICE.simplifyMm + smoothing;
function run(name, mesh, { X, Y, D, step = 0.5, allowance = 0, offset = 0, margin = 2 * BIT, hand = null, keep = null, smoothing = 0 }) {
  const work = offsetRegions(worldRect(0, 0, X, Y), margin);
  const opts = { depths: depthsTo(step, D), r, keepBack: m + offset, allowance, smoothing, workArea: work, hand, keep, supportKey: hand || keep ? name : '' };
  const t0 = Date.now(), R = reliefRoughing(mesh, { at: null, drop: 0 }, opts), ms = Date.now() - t0;
  const model = modelGrid(mesh, { at: null, drop: 0 }, margin + 2);
  if (hand) { const M = maskOfRegions(hand, { W: model.W, H: model.H, cell: model.cell, X0: 0, Y0: 0, frame: { toPayload: (X1, Y1) => { const [fi, fj] = model.toNode(X1, Y1); return [fi * model.cell, fj * model.cell]; } } }); for (let p = 0; p < M.length; p++) if (M[p]) model.z[p] = 0; }
  // the centre's legal area by the Origin's rule (the work area kept back rho; a cell more: the engine's pocket line is half a cell inside the work area, never past it)
  const rho = r + m + offset, inC = new Uint8Array(model.W * model.H), cr = offsetRegions(work, -(rho + model.cell), 0.01);
  for (let j = 0; j < model.H; j++) {
    const xs = [];
    for (const g of cr) for (const ring of [g.outer, ...g.holes]) { const q = ring.map(([X1, Y1]) => model.toNode(X1, Y1)); for (let k = 0; k + 1 < q.length; k++) { const [xa, ya] = q[k], [xb, yb] = q[k + 1]; if ((ya > j) !== (yb > j)) xs.push(xa + ((j - ya) * (xb - xa)) / (yb - ya)); } }
    xs.sort((p, q) => p - q);
    for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil(xs[s])); i <= Math.min(model.W - 1, Math.floor(xs[s + 1])); i++) inC[j * model.W + i] = 1;
  }
  const cuts = cutsOf(R.items);
  const sim = simulateCuts(model, cuts, { r, keepBack: m + offset });
  const f = measure(model, sim, { allowance, depths: opts.depths, r, rho, inCentre: inC, slack: slackOf(R.counts.cell, smoothing) + (model.cell * Math.SQRT2) / 2 }); // COMPLETE to within the grid's slack (header 4-5) and the simulator's own (a centre on its nearest node)
  return { R, cuts, model, sim, f, opts, inC, ms, work };
}
// NOTHING DROPPED (header 3-5): every point is cut at least as deep as the deepest terrace node within r - the grid's slack of it (the terrace map rebuilt here by the
// simulator's own dilation of the model by the engine's declared reach rho + a, inside the work area kept back rho)
function nothingDropped({ R, model, sim, opts, inC }, { allowance = 0, offset = 0, smoothing = 0 } = {}) {
  const { W, H, cell: c, z } = model, N = W * H, rho = r + m + offset;
  const C = simDiscMax(z, W, H, rho + allowance, c), kd = new Float64Array(N);
  for (let p = 0; p < N; p++) { if (!inC[p]) continue; let k = 0; while (k < opts.depths.length && C[p] <= -opts.depths[k] + 1e-6) k++; kd[p] = k ? opts.depths[k - 1] : 0; }
  const want = simDiscMax(kd, W, H, r - slackOf(R.counts.cell, smoothing) - (c * Math.SQRT2) / 2, c); // (and the simulator's own: it puts a centre on its nearest node)
  let short = 0, worst = 0;
  for (let p = 0; p < N; p++) if (sim.depth[p] < want[p] - 1e-9) { short++; worst = Math.max(worst, want[p] - sim.depth[p]); }
  return { short, worst, R };
}
const step = 0.5;
{
  // a dome (R 18 on a 44 x 44 floor 18 deep)
  const mesh = fieldMesh(44, 44, 0.25, (x, y) => { const d = Math.hypot(x - 22, y - 22); return d < 18 ? Math.sqrt(18 * 18 - d * d) : 0; });
  const A = run('dome', mesh, { X: 44, Y: 44, D: 18, step });
  eq(A.f.safe.cells, 0, `dome: SAFE: no node cut below the model (${A.R.counts.pockets} pockets, ${A.R.counts.loops} loops, ${A.R.ms.total} ms)`);
  eq(A.f.complete.cells, 0, `dome: COMPLETE: no node the bit could reach left more than one step above its level (leftover max ${A.f.leftover.maxMm.toFixed(2)} mm, mean ${A.f.leftover.meanMm.toFixed(3)})`);
  const D0 = nothingDropped(A);
  eq(D0.short, 0, `dome: nothing dropped: every point cut as deep as the deepest terrace node within r - a cell of it (worst ${D0.worst})`);
  eq(A.f.posts.length, 0, 'dome: no post (task 1145\'s rule: a small spot > 2 mm over the model and its surroundings)');
  ok(A.R.items.filter((it) => it.kind === 'pocket' && it.depth === 18).length >= 1 && A.R.counts.loops > 0, `dome: the wide floor at its depth is a pocket; its steep flanks loops (${A.R.counts.loops})`);
  ok(reliefRoughing(mesh, { at: null, drop: 0 }, A.opts) === A.R, 'the same inputs: the same result (memo)');
  ok(A.R.areas.length === 1 && A.R.areas[0][0] < -BIT && A.R.areas[0][2] > 44 + BIT, 'the cutting areas: the first level\'s reach, one area round the dome');
  // Smoothing: the pocket outlines fitted one-sided (the part grown by its share): still SAFE, COMPLETE within its tolerance
  const S = run('dome-smooth', mesh, { X: 44, Y: 44, D: 18, step, smoothing: 0.1 });
  ok(S.f.safe.cells === 0 && S.R.items.some((it) => it.kind === 'pocket' && it.rings.some(Boolean)), `dome, Smoothing 0.1: SAFE, the pockets' rings fitted (curves kept for the file)`);
  // an allowance and an Offset: SAFE against the model grown by the allowance
  const Al = run('dome-allow', mesh, { X: 44, Y: 44, D: 18, step, allowance: 0.5, offset: 0.3 });
  eq([Al.f.safe.cells, Al.f.complete.cells], [0, 0], 'dome, allowance 0.5 mm + Offset 0.3 mm: SAFE (model + allowance) and COMPLETE');
}
{
  // a steep cone (75 degrees) on a floor: its terraces are thin bands, written as loops
  const tan = Math.tan((75 * Math.PI) / 180);
  const mesh = fieldMesh(40, 40, 0.2, (x, y) => Math.max(0, 14 - Math.hypot(x - 20, y - 20) * tan));
  const A = run('cone', mesh, { X: 40, Y: 40, D: 14, step });
  eq([A.f.safe.cells, A.f.complete.cells, A.f.posts.length], [0, 0, 0], `cone 75 deg: SAFE, COMPLETE, no post (${A.R.counts.pockets} pockets, ${A.R.counts.loops} loops)`);
  const D0 = nothingDropped(A);
  eq(D0.short, 0, 'cone: nothing dropped (the loops sweep their terraces to within a cell)');
  // its flank: the levels 1 to 12.5 mm (0.5: the bit's reach flattens the tip into a disc; 13, 13.5: where the flank meets the floor, beside the floor's pocket:
  // pieces of loops)
  const flank = A.R.items.filter((it) => it.depth >= 1 && it.depth <= 12.5);
  ok(flank.length === 24 && flank.every((it) => it.kind === 'line' && it.line.closed), `cone: every flank level is ONE closed loop (${flank.length} levels, no pocket: the owner's rule fires)`);
  ok(A.R.items.some((it) => it.depth === 14 && it.kind === 'pocket'), 'cone: the floor is a pocket');
}
{
  // vertical walls: a block 16 x 12 x 8 (its walls exactly vertical) in a 40 x 30 work area: every path at the block's foot (a vertical wall is cut once, at its foot)
  const mesh = { tris: M.lofted({ outer: [{ z: 8, pts: M.rect(12, 9, 28, 21) }, { z: 0, pts: M.rect(12, 9, 28, 21) }] }), rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unit: 'mm', scale: null };
  const A = run('block', mesh, { X: 40, Y: 30, D: 8, step, margin: 12 + 2 * BIT });
  ok(A.R.items.length >= 1 && A.R.items.every((it) => it.depth === 8), `block: every path at its foot (8 mm): ${A.R.items.length} path(s) (${A.R.items.map((it) => it.kind).join(', ')})`);
  eq([A.f.safe.cells, A.f.complete.cells], [0, 0], 'block: SAFE and COMPLETE');
}
{
  // a stepped part: terraces 4 mm wide, 1.5 mm risers, 0.5 mm levels
  const mesh = fieldMesh(48, 30, 0.25, (x) => Math.max(0, 9 - 1.5 * Math.floor((x - 6) / 4)) * (x > 6 ? 1 : 0) + (x <= 6 ? 9 : 0));
  const A = run('steps', mesh, { X: 48, Y: 30, D: 9, step });
  eq([A.f.safe.cells, A.f.complete.cells, nothingDropped(A).short], [0, 0, 0], `steps: SAFE, COMPLETE, nothing dropped (${A.R.counts.pockets} pockets, ${A.R.counts.loops} loops)`);
}
{
  // THE POST CASE: a plateau 12 high with a pit whose left wall has a ledge 5 mm wide at 7 mm (a terrace a pocket over the pit's floor cannot reach, narrower than
  // the bit with its keep-back on both sides), and a 3 mm trench: every terrace node is cut (no spot left at the board's height); the trench, narrower than the bit,
  // is a hole the bit cannot get into: counted in `left`
  const mesh = fieldMesh(50, 40, 0.2, (x, y) => {
    if (x > 30 && x < 33 && y > 8 && y < 32) return 2; // the trench (3 mm: the 6.35 mm bit cannot get in)
    if (x > 10 && x < 26 && y > 10 && y < 30) return x < 15 ? 7 : 0; // a pit with a 5 mm ledge on its left wall at 7 mm
    return 12;
  });
  const A = run('post', mesh, { X: 50, Y: 40, D: 12, step });
  eq([A.f.safe.cells, nothingDropped(A).short], [0, 0], 'post case: SAFE and nothing dropped');
  const big = A.f.posts.filter((p) => p.aboveModelMm > 2);
  ok(A.f.complete.cells === 0, `post case: COMPLETE (every spot the bit can reach cut to its level; the sim\'s 1145-rule spots: ${big.length})`);
  // the ledge (x 10..15) is cut to its own 5 mm depth (12 - 7) beyond the keep-back strip by its wall, not left at the board's top
  const [fi, fj] = A.model.toNode(13, -20), p = Math.round(fj) * A.model.W + Math.round(fi);
  ok(Math.abs(A.sim.depth[p] - 5) < 1e-9, `post case: the 5 mm ledge is cut to its 5 mm level (carved ${A.sim.depth[p]} mm)`);
  ok(A.R.left.posts >= 1 && A.R.left.maxMm >= 9.9, `post case: the trench the bit cannot get into is said (left ${JSON.stringify(A.R.left)})`);
}
{
  // 4. SUPPORTS on the dome's floor: a hand-cut column (never entered) and a Shaper-cut rib (kept by the main passes, cut by its own passes after them)
  const mesh = fieldMesh(44, 44, 0.25, (x, y) => { const d = Math.hypot(x - 22, y - 22); return d < 14 ? Math.sqrt(14 * 14 - d * d) : 0; });
  const col = regionsFromRings([ringOf(Array.from({ length: 24 }, (_, k) => [3 + 3 * Math.cos((k * Math.PI) / 12), -3 + 3 * Math.sin((k * Math.PI) / 12)]))]);
  const rib = regionsFromRings([ringOf([[36, -2], [48, -2], [48, -7], [36, -7]])]);
  const A = run('supports', mesh, { X: 44, Y: 44, D: 14, step, hand: col, keep: rib });
  eq(A.f.safe.cells, 0, 'supports: SAFE with the hand-cut column standing to the board\'s top (the model raised in it)');
  const sup = A.R.items.filter((it) => it.support), main = A.R.items.filter((it) => !it.support);
  ok(sup.length > 0 && main.length > 0, `supports: the Shaper-cut rib's passes marked (${sup.length}), apart from the main passes (${main.length})`);
  const mainSim = simulateCuts(A.model, cutsOf(main), { r, keepBack: m });
  const at = (sim, X1, Y1) => { const [fi, fj] = A.model.toNode(X1, Y1); return sim.depth[Math.round(fj) * A.model.W + Math.round(fi)]; };
  ok(at(mainSim, 42, -4.5) === 0 && at(A.sim, 42, -4.5) === 14, `supports: the rib stands through the main passes (carved ${at(mainSim, 42, -4.5)}), its own passes cut it to the floor (${at(A.sim, 42, -4.5)})`);
  ok(at(A.sim, 3, -3) === 0, 'supports: the hand-cut column is never cut');
}
console.log(`relief-rough-1143-node: ${n} checks passed (RELIEF_ROUGH ${JSON.stringify(RELIEF_ROUGH)})`);
void roughHeights; void reliefHeightGrid; void unionRegions;
