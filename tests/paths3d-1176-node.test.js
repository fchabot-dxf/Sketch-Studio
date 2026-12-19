// tests/paths3d-1176-node.test.js — TASK 1176 (owner 2026-12-14): the 3D view's "Show paths" lines (apps/shaper/src/review-paths3d.js pathLines), pure, on the Shaper node
// page (tests/helpers/node-app.js; the toggle and the scene: tests/paths3d-1176-live.test.js). The input is the page's own preview copy (export-payload.js exportFileOf
// preview + op-derive.js bitCentrePaths / simElements: what the Paths view draws), never a second derivation.
//  1. COUNT: each operation's segments = the sum over its passes of (points - 1) (+ 1 closing segment for a closed pass); the passes = the timeline's steps that have a
//     path (cut-timeline.js buildTimeline), minus the freehand pocket's example hand moves (role 'scribble': never in the file).
//  2. DEPTH: every vertex of a pass lies at y = -(its element's depth as the file writes it), X / Z = the pass's own points (x, y); no lift (the lines are drawn with the
//     depth test off: review-view.js keeps their true depth).
//  3. COLOUR: an operation's lines are its CUT_TYPES passColor (shaper.js).
//  4. TICKS: an unticked operation draws nothing (the preview copy holds the ticked ones only, the Paths view's set).
//  5. NO TRAVEL: every segment of an operation lies on one of its passes (consecutive points of one path): no move joins two passes.
//  6. TIME: the build of the biggest fixture of the op-paths-817 corpus (a relief Roughing: thousands of points) is measured and printed.
import assert from 'node:assert';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { exportFileOf, bitCentrePaths, simElements } from '../apps/shaper/src/export-payload.js';
import { parseShaperSvg, previewItems, fileLengthMm } from '../apps/shaper/src/export-preview.js';
import { storeOps, setOpsOn } from '../apps/shaper/src/operations-store.js';
import { buildTimeline } from '../apps/shaper/src/cut-timeline.js';
import { cutTypeById } from '../apps/shaper/src/shaper.js';
import { pathLines } from '../apps/shaper/src/review-paths3d.js';
import { loadCase } from './helpers/opfirst-measure.js';
import { pickedSidecar } from './bits-1111.js';
import { applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const app = await open({ host: 'shaper' });
// the page's preview copy of the plan (what shaper-app.js previewCopy hands to the 3D view), and the same plan's timeline
const previewOf = (st) => {
  const p = exportFileOf(st, { preview: true });
  if (!p) return null;
  const items = previewItems(parseShaperSvg(p.svg, app.document));
  const bitPaths = bitCentrePaths(st, p.written), elements = simElements(st, p.written, bitPaths);
  return { items, ops: p.ops, bitPaths, simElements: elements, tl: buildTimeline({ items, ops: p.ops, bitPaths, elements }) };
};
const segsOf = (s) => s.path.length - 1 + (s.closed && s.path.length > 2 ? 1 : 0);
try {
  // ── the drawing: a plate (Outside), a Raster pocket, a Freehand pocket (its example hand moves: skipped), a plain On line square (no travel: its tool paths) ──
  const st = app.state;
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
  const poly = (n, pts) => { pts.forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y })); pts.forEach((_, i) => st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % pts.length)] })); };
  poly('P', [[0, 0], [240, 0], [240, 140], [0, 140]]);
  poly('R', [[70, 15], [180, 15], [180, 60], [70, 60]]);
  poly('F', [[20, 80], [60, 80], [60, 120], [20, 120]]);
  poly('O', [[120, 80], [170, 80], [170, 105], [120, 105]]);
  const loopOf = (p) => findLoops(st).find((l) => l.edges.every((e) => e.startsWith(p)));
  const B = { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill' };
  V2_PLAN.use(st).load([
    ['loop:' + loopOf('P').id, { ...B, cutType: 'exterior', cutDepth: 18 }],
    ['loop:' + loopOf('R').id, { ...B, cutType: 'pocket', cutDepth: 4, clearing: 'raster', stepover: 40, finishAllowance: 0.5, rasterAngle: 0 }],
    ['loop:' + loopOf('F').id, { ...B, cutType: 'pocket', cutDepth: 5 }],
    ['loop:' + loopOf('O').id, { ...B, cutType: 'online', cutDepth: 3 }],
  ]);
  const typeOf = (id) => storeOps().find((o) => o.id === id).type;

  let pv = previewOf(st);
  let lines = pathLines(pv);
  console.log('ops', JSON.stringify(lines.ops.map((o) => ({ type: typeOf(o.id), color: o.color, passes: o.passes, segments: o.segments }))), 'skipped', JSON.stringify(lines.skipped));
  eq(lines.ops.map((o) => typeOf(o.id)).sort(), ['exterior', 'online', 'pocket', 'pocket'], 'one line set per ticked cutting operation');

  // ── 1. COUNT, 2. DEPTH, 5. NO TRAVEL ──
  for (const o of lines.ops) {
    const k = pv.tl.ops.findIndex((x) => x.id === o.id);
    const steps = pv.tl.steps.filter((s) => s.op === k && s.path && s.path.length >= 2 && s.role !== 'scribble');
    eq(o.passes, steps.length, `${typeOf(o.id)}: one pass per timeline step with a path (no example hand moves)`);
    eq(o.segments, steps.reduce((n, s) => n + segsOf(s), 0), `${typeOf(o.id)}: segments = the passes' (points - 1, + the closing one of a closed pass)`);
    eq(o.positions.length, o.segments * 6, `${typeOf(o.id)}: two vertices of x, y, z per segment`);
    let at = 0;
    for (const s of steps) {
      const y = -fileLengthMm(pv.items[s.element].depth);
      for (let i = 0; i < segsOf(s); i++, at += 6) {
        const a = s.path[i], b = s.path[(i + 1) % s.path.length], p = o.positions;
        const want = [a.x, y, a.y, b.x, y, b.y];
        for (let j = 0; j < 6; j++) assert.ok(Math.abs(p[at + j] - want[j]) < 1e-4, `${typeOf(o.id)} segment ${at / 6}: ${[...p.slice(at, at + 6)]} vs ${want} (the pass's own points at y = -depth)`);
      }
    }
    checks++;
    ok(at === o.positions.length, `${typeOf(o.id)}: every segment lies on a pass, in order (no move between two passes)`);
  }
  const depthsOf = (type) => [...new Set(lines.ops.filter((o) => typeOf(o.id) === type).flatMap((o) => { const ys = []; for (let i = 1; i < o.positions.length; i += 3) ys.push(Math.round(o.positions[i] * 1000) / 1000); return ys; }))].sort((a, b) => a - b);
  eq(depthsOf('exterior'), [-18], 'the Outside lies at -18 mm (its depth)');
  eq(depthsOf('online'), [-3], 'the On line at -3 mm');
  eq(depthsOf('pocket'), [-5, -4], 'the pockets at -4 mm (Raster) and -5 mm (Freehand)');
  ok(lines.skipped.scribble > 0 && pv.tl.steps.filter((s) => s.role === 'scribble').length === lines.skipped.scribble, `the freehand pocket's example hand moves are skipped (${lines.skipped.scribble})`);
  const online = lines.ops.find((o) => typeOf(o.id) === 'online');
  ok(online && online.segments > 0, 'the plain On line (no bit-centre travel) draws its derivation tool paths');

  // ── 3. COLOUR ──
  for (const o of lines.ops) eq(o.color, cutTypeById(typeOf(o.id)).passColor, `${typeOf(o.id)}: its CUT_TYPES passColor`);

  // ── 4. TICKS: the Raster pocket unticked: no lines for it, the others unchanged ──
  const raster = lines.ops.find((o) => typeOf(o.id) === 'pocket' && o.positions[1] === -4);
  ok(raster, 'the Raster pocket found');
  setOpsOn([raster.id], false);
  pv = previewOf(st);
  const unticked = pathLines(pv);
  ok(!unticked.ops.some((o) => o.id === raster.id), 'the unticked operation draws nothing');
  eq(unticked.ops.map((o) => [o.id, o.segments]), lines.ops.filter((o) => o.id !== raster.id).map((o) => [o.id, o.segments]), 'the ticked ones draw as before');
  setOpsOn([raster.id], true);

  // ── 6. TIME: the biggest case of the op-paths-817 corpus (tests/fixtures/opfirst/, measured over all 909: a relief dome's Roughing + Contour, ~108k vertices), loaded
  // as tests/helpers/paths-817-corpus.js loads it; the 3D view's build = the file's parse (previewItems) + pathLines (review-paths3d.js mountPaths3d) ──
  {
    const DIR = new URL('./fixtures/opfirst/', import.meta.url);
    const c = JSON.parse(fs.readFileSync(new URL('cases.json', DIR), 'utf8')).find((x) => x.name === 'matrix__relief-dome-contourWallsAll');
    const pool = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('pool.json.gz', DIR))));
    const sidecar = JSON.parse(JSON.stringify(c.sidecar));
    for (const e of sidecar.cutPlan || []) if (e && e[1] && e[1].levels && e[1].levels.$levels) e[1].levels = pool.levels[e[1].levels.$levels];
    pickedSidecar(sidecar);
    if (sidecar.stl && sidecar.stl.$stl) sidecar.stl = pool.stl[sidecar.stl.$stl];
    const big = loadCase({ geometry: pool.geometry[c.geometry], sidecar, settings: c.settings });
    applyShaperDoc(sidecar, big);
    const p = exportFileOf(big, { preview: true });
    const bitPaths = bitCentrePaths(big, p.written), elements = simElements(big, p.written, bitPaths);
    const t0 = performance.now();
    const items = previewItems(parseShaperSvg(p.svg, app.document));
    const t1 = performance.now();
    const L = pathLines({ items, ops: p.ops, bitPaths, simElements: elements });
    const t2 = performance.now();
    const verts = L.ops.reduce((n, o) => n + o.segments * 2, 0);
    console.log(`TIME ${c.name}: ${verts} vertices, ${L.ops.reduce((n, o) => n + o.passes, 0)} passes, ${L.ops.length} operations, ${Math.round(p.svg.length / 1024)} KB file; parse ${(t1 - t0).toFixed(1)} ms + lines ${(t2 - t1).toFixed(1)} ms = ${(t2 - t0).toFixed(1)} ms`);
    ok(verts > 50000 && L.ops.every((o) => o.positions.length === o.segments * 6), `the big relief: ${verts} vertices in ${L.ops.length} LineSegments (one per operation)`);
  }

  console.log(`paths3d-1176-node: ${checks} checks passed`);
} finally {
  V2_PLAN.clear();
  app.close();
}
