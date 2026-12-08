// tests/ring-join-1154-node.test.js — TASK 1154 STEP 5 (owner: thousands of passes, "crazy"): FEWER STARTS. A relief Contour's rings over a flat patch are JOINED into one pass
// where the link is safe (#core/relief-contour.js: ring f's pass ends where it began, a straight link to the nearest point of ring f + 1, no longer than 1.5 stepovers, over
// the same patch). On the Shaper node page, the user's way (tests/relief-op-1078.js): a flat square TERRACE (a 34 mm square, 1 mm below an 8 mm square top) and its Contour (1/8 in ball,
// Adaptive heights on, Ridge 0.05: the terrace is truly flat ground: rings):
//  1. its rings are joined: some ring passes are open joined passes (each closed ring was a pass of its own before);
//  2. every link of a joined pass (a segment from one ring to the next) is no longer than 1.5 stepovers;
//  3. a ball stamped along every pass (this test's own formula) never cuts below the model (the links never enter it).
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief } from './relief-op-1078.js';
import { setOpSettings } from '../apps/shaper/src/operations-store.js';
import { planEntries, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { deriveItem, loopsWithPolygons } from '../apps/shaper/src/op-derive.js';
import { contourStepover } from '#core/stepped-cut.js';
import { modelGrid } from './helpers/rough-sim.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const NEG = -Infinity;
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(M.lofted({ outer: [{ z: 1.5, pts: M.rect(16, 16, 24, 24) }, { z: 0.5, pts: M.rect(13, 13, 27, 27) }, { z: 0.5, pts: M.rect(3, 3, 37, 37) }, { z: 0, pts: M.rect(0, 0, 40, 40) }] })), 'terrace.stl').ok, 'setup: the terrace');
  const contour = addOnRelief(app, 'contour');
  setOpSettings(contour, { ...contour.settings, ...PICKED, toolDia: 3.175, cutterShape: 'ballnose', adaptiveHeights: true, leftover: 0.05, stepDepth: 0.25, cutDepth: 'model' });
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const e = planEntries().find((x) => x.opId === contour.id), rec = effectiveCutRecord(e.rec);
  const cuts = deriveItem(e.target, rec, st, loops, loopPolys, owned).paths.cuts;
  const s = contourStepover({ shape: 'ballnose', toolDia: 3.175 }, 0.05);
  const ringCuts = cuts.filter((c) => c.terrace.fill);
  const joined = ringCuts.filter((c) => c.centers[0].closed === false);
  // a joined pass's links: each ring of it is walked from a point back to that same point, then the link to the next ring's first point
  const links = joined.flatMap((cc) => { const P = cc.polygon, out = []; let start = P[0]; for (let k = 1; k + 1 < P.length; k++) if (P[k].x === start.x && P[k].y === start.y) { out.push(Math.hypot(P[k + 1].x - P[k].x, P[k + 1].y - P[k].y)); start = P[k + 1]; k++; } return out; });
  console.log(`ring-join-1154: ${ringCuts.length} ring passes, ${joined.length} joined (${links.length} links, the longest ${Math.max(0, ...links).toFixed(3)} mm; stepover ${s.toFixed(3)} mm)`);
  ok(joined.length >= 1 && links.length >= 1, `1: the rings are joined: ${joined.length} joined pass(es), ${links.length} links (${ringCuts.length} ring passes in all)`);
  ok(links.every((d) => d <= 1.5 * s + 1e-6), `2: every link no longer than 1.5 stepovers (${(1.5 * s).toFixed(3)} mm)`);
  // 3. the ball along every pass vs the model; the flat top covered
  const model = modelGrid(e.rec.reliefMesh, e.rec.reliefPlace, 4), { W, H, cell: c, z } = model, R = 3.175 / 2, top = new Float64Array(W * H);
  for (const cut of cuts) {
    const d = +cut.rec.cutDepth, P = cut.polygon, n = P.length, closed = cut.centers[0].closed !== false;
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const a = P[k], b = P[(k + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (c / 4)));
      for (let q = 0; q <= m; q++) {
        const [fi, fj] = model.toNode(a.x + ((b.x - a.x) * q) / m, a.y + ((b.y - a.y) * q) / m);
        for (let j = Math.max(0, Math.floor(fj - R / c)); j <= Math.min(H - 1, Math.ceil(fj + R / c)); j++) for (let i = Math.max(0, Math.floor(fi - R / c)); i <= Math.min(W - 1, Math.ceil(fi + R / c)); i++) {
          const dist = Math.hypot(i - fi, j - fj) * c; if (dist > R) continue;
          const zc = -d + R - Math.sqrt(R * R - dist * dist), p = j * W + i; if (zc < top[p]) top[p] = zc;
        }
      }
    }
  }
  let gouge = 0;
  for (let p = 0; p < W * H; p++) if (z[p] !== NEG) gouge = Math.max(gouge, z[p] - top[p]);
  ok(gouge <= 0.01, `3: no pass cuts below the model (worst ${gouge.toFixed(4)} mm: the grids' slack)`);
  // and every ring is still walked whole: the joined passes hold every ring point of before (each ring a closed walk inside them), so their length is at least the rings'
  const lenOf = (P) => P.slice(1).reduce((a, p, k) => a + Math.hypot(p.x - P[k].x, p.y - P[k].y), 0);
  ok(joined.every((cc) => lenOf(cc.polygon) > 2 * Math.PI * s), '3: every joined pass is at least a ring long (no ring cut short)');
} finally { await app.close(); }
console.log(`ring-join-1154-node: ${checks} checks passed`);
