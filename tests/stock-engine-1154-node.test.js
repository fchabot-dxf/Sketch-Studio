// tests/stock-engine-1154-node.test.js — TASK 1154 STEP 1: STOCK TO LEAVE in the engines, checked by an INDEPENDENT simulator of the written cuts (tests/helpers/rough-sim.js:
// none of #core/relief-rough.js / relief-contour.js's code) on the part's own height map, on the Shaper node page (a dome relief, the user's way: tests/relief-op-1078.js):
//  1. a relief ROUGHING with sides 0.5 / floor 0.5: no node is cut below the model GROWN sideways by 0.5 and LIFTED by 0.5 (the simulator's own flat-disc max); its deepest
//     level is the depth less the floor (the floor round the part keeps it too); with 0 / 0 the deepest level is the depth (the pair changes what it says, nothing else);
//  2. a NEGATIVE sides (-0.3): no node is cut below the model SHRUNK by 0.3 (the simulator's own flat-disc min), and the bit goes nearer the walls than with 0 (a node cut
//     deeper; a pocket's Origin keep-back, a quarter bit, still stands between it and the wall);
//  3. a relief CONTOUR (1/8 in ball, Adaptive heights off, step 0.5) with sides 0.3 / floor 0.2: the ball stamped along every written line (the simulator's own ball profile)
//     never below the model grown by 0.3 and lifted by 0.2; its deepest pass is the depth less the floor.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief } from './relief-op-1078.js';
import { setOpSettings } from '../apps/shaper/src/operations-store.js';
import { planEntries, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { deriveItem, loopsWithPolygons } from '../apps/shaper/src/op-derive.js';
import { LEVELS } from '#core/stepped-cut.js';
import { modelGrid, simulateCuts, simDiscMax } from './helpers/rough-sim.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
const NEG = -Infinity;
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(M.dome(20, 24, 64)), 'dome.stl').ok, 'setup: the dome');
  const rough = addOnRelief(app, 'roughing'), contour = addOnRelief(app, 'contour');
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const cutsOf = (op, set) => {
    setOpSettings(op, { ...op.settings, ...PICKED, ...set });
    const e = planEntries().find((x) => x.opId === op.id);
    const rec = effectiveCutRecord(e.rec);
    return { cuts: deriveItem(e.target, rec, st, loops, loopPolys, owned).paths.cuts, rec, raw: e.rec };
  };
  const depthsOf = (cuts) => [...new Set(cuts.map((c) => +(c.terrace ? c.terrace.depth : c.rec.cutDepth)))].sort((a, b) => a - b);
  // 1. the Roughing, sides 0.5 / floor 0.5
  const R0 = cutsOf(rough, { toolDia: 3.175, cutterShape: 'endmill', stepDepth: 1, cutDepth: 'model', stockSides: 0, stockFloor: 0 });
  const D = depthsOf(R0.cuts).at(-1);
  const R1 = cutsOf(rough, { stockSides: 0.5, stockFloor: 0.5 });
  const model = modelGrid(R1.raw.reliefMesh, R1.raw.reliefPlace, 2 * 3.175 + 3), { W, H, cell: c, z } = model;
  const r = 3.175 / 2, m = LEVELS.pocketKeepBackBits * 3.175;
  const below = (sim, M2) => { let worst = 0; for (let p = 0; p < W * H; p++) if (M2[p] !== NEG) worst = Math.max(worst, M2[p] - -sim.depth[p]); return worst; };
  const grownLifted = (s, f) => { const g = s > 0 ? simDiscMax(z, W, H, s, c) : s < 0 ? simDiscMax(z.map((v) => (v === NEG ? Infinity : -v)), W, H, -s, c).map((v) => (v === Infinity ? NEG : -v)) : z; return g.map((v) => (v === NEG ? NEG : Math.min(0, v + f))); }; // (never above the board's top: there is no wood there to leave)
  const sim1 = simulateCuts(model, R1.cuts, { r, keepBack: m });
  const w1 = below(sim1, grownLifted(0.5, 0.5));
  ok(w1 <= 1e-3, `1: the Roughing (sides 0.5, floor 0.5): no node cut below the model grown 0.5 and lifted 0.5 (worst ${w1.toFixed(4)} mm)`);
  ok(Math.abs(depthsOf(R1.cuts).at(-1) - (D - 0.5)) < 1e-9 && Math.abs(D - depthsOf(R0.cuts).at(-1)) < 1e-9, `1: its deepest level is the depth less the floor (${depthsOf(R1.cuts).at(-1)} = ${D} - 0.5); with 0 / 0 the depth`);
  const w0 = below(simulateCuts(model, R0.cuts, { r, keepBack: m }), z);
  ok(w0 <= 1e-3, `1: with 0 / 0: no node below the model (worst ${w0.toFixed(4)} mm)`);
  // 2. a negative sides
  const R2 = cutsOf(rough, { stockSides: -0.3, stockFloor: 0 });
  const sim2 = simulateCuts(model, R2.cuts, { r, keepBack: m });
  const w2 = below(sim2, grownLifted(-0.3, 0)), sim0 = simulateCuts(model, R0.cuts, { r, keepBack: m });
  let closer = 0;
  for (let p = 0; p < W * H; p++) closer = Math.max(closer, sim2.depth[p] - sim0.depth[p]);
  ok(w2 <= 1e-3, `2: sides -0.3: no node cut below the model shrunk by 0.3 (worst ${w2.toFixed(4)} mm)`);
  ok(closer > 0.1, `2: and its bit goes nearer the walls than with 0 (somewhere ${closer.toFixed(3)} mm deeper; a pocket still keeps the Origin's quarter bit off the wall)`);
  // 3. the Contour, sides 0.3 / floor 0.2 (1/8 in ball): the ball stamped along every written line
  const C1 = cutsOf(contour, { toolDia: 3.175, cutterShape: 'ballnose', adaptiveHeights: false, stepDepth: 0.5, cutDepth: 'model', stockSides: 0.3, stockFloor: 0.2 });
  const R = 3.175 / 2, top = new Float64Array(W * H); // the carved wood's height (0 = the board's top)
  for (const cut of C1.cuts) {
    const d = +cut.rec.cutDepth, pts = cut.polygon, n = pts.length, closed = !(cut.centers && cut.centers[0] && cut.centers[0].closed === false);
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const a = pts[k], b = pts[(k + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(L / (c / 4)));
      for (let s = 0; s <= steps; s++) {
        const X = a.x + ((b.x - a.x) * s) / steps, Y = a.y + ((b.y - a.y) * s) / steps, [fi, fj] = model.toNode(X, Y);
        for (let j = Math.max(0, Math.floor(fj - R / c)); j <= Math.min(H - 1, Math.ceil(fj + R / c)); j++) for (let i = Math.max(0, Math.floor(fi - R / c)); i <= Math.min(W - 1, Math.ceil(fi + R / c)); i++) {
          const dist = Math.hypot(i - fi, j - fj) * c;
          if (dist > R) continue;
          const zc = -d + R - Math.sqrt(R * R - dist * dist), p = j * W + i;
          if (zc < top[p]) top[p] = zc;
        }
      }
    }
  }
  const M3 = grownLifted(0.3, 0.2);
  let w3 = 0;
  for (let p = 0; p < W * H; p++) if (M3[p] !== NEG) w3 = Math.max(w3, M3[p] - top[p]);
  ok(w3 <= 0.02, `3: the Contour (sides 0.3, floor 0.2): the ball along its lines never below the model grown 0.3 and lifted 0.2 (worst ${w3.toFixed(4)} mm: the grid's slack)`);
  const C0 = cutsOf(contour, { stockSides: 0, stockFloor: 0 });
  ok(Math.abs(depthsOf(C1.cuts).at(-1) - (depthsOf(C0.cuts).at(-1) - 0.2)) < 1e-6, `3: its deepest pass is the depth less the floor (${depthsOf(C1.cuts).at(-1)} vs ${depthsOf(C0.cuts).at(-1)})`);
} finally { await app.close(); }
console.log(`stock-engine-1154-node: ${checks} checks passed`);
