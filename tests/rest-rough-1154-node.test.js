// tests/rest-rough-1154-node.test.js — TASK 1154 STEP 4: REST MACHINING of a relief ROUGHING (a smaller-bit Roughing after a big one), on task 1145's fixture (the post case of
// tests/relief-rough-1143-node.test.js: a plateau 12 mm high with a pit whose left wall has a 5 mm ledge at 7 mm, and a 3 mm trench a 1/4 in bit cannot get into), checked by
// tests/helpers/rough-sim.js (an INDEPENDENT simulator of the written cuts; the trench made 4 mm wide: a 1/16 in end mill with its Origin keep-back and the Roughing's
// Smoothing has room in it, see docs/BUG-ARCHIVE.md for the 3 mm one). On the Shaper node page, the user's way (tests/relief-op-1078.js): Roughing 1 (1/4 in end mill)
// then Roughing 2 (1/16 in end mill) below it in the list:
//  1. Roughing 2 with rest on cuts fewer spots than with rest off (it still follows every wall: Roughing 1's Origin keep-back strip, a quarter of its bit, stands there),
//     and is handed Roughing 1 (restFrom);
//  2. THE POST of task 1145: the trench Roughing 1 cannot enter is cut by the rest Roughing 2 to its level (no post left);
//  3. nothing cut where nothing stood: every node Roughing 2 (rest) cuts lies within its pocket reach (3.4 mm: see there) of wood Roughing 1 left;
//  4. Roughing 1 + rest Roughing 2 leaves no more than the ignore value more wood than Roughing 1 + the whole Roughing 2, outside the grid engine's own sideways slack
//     (1.5 of its cells + its one-sided reduction + its Smoothing: header of #core/relief-rough.js), and never below the model;
//  5. the card: Only cut what is left on the relief Roughing (Passes tab).
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief } from './relief-op-1078.js';
import { setOpSettings } from '../apps/shaper/src/operations-store.js';
import { planEntries, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { deriveItem, loopsWithPolygons } from '../apps/shaper/src/op-derive.js';
import { LEVELS, restIgnoreOf } from '#core/stepped-cut.js';
import { modelGrid, simulateCuts, simDiscMax } from './helpers/rough-sim.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const NEG = -Infinity;
// task 1145's post case, as a watertight STL (a height field on a base 0.5 mm thick)
const post = () => {
  const X = 50, Y = 40, st = 0.25, z = (x, y) => 0.5 + (x > 30 && x < 34 && y > 8 && y < 32 ? 2 : x > 10 && x < 26 && y > 10 && y < 30 ? (x < 15 ? 7 : 0) : 12);
  const nx = Math.round(X / st), ny = Math.round(Y / st), t = [];
  const P = (i, j) => [i * st, j * st, z(i * st, j * st)];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); t.push(...a, ...b, ...c, ...a, ...c, ...d); }
  const B = [[0, 0], [X, 0], [X, Y], [0, Y]];
  for (let k = 0; k < 4; k++) { const [a, c] = [B[k], B[(k + 1) % 4]]; t.push(a[0], a[1], 0, c[0], c[1], 0, c[0], c[1], 0.5, a[0], a[1], 0, c[0], c[1], 0.5, a[0], a[1], 0.5); }
  t.push(0, 0, 0, X, Y, 0, X, 0, 0, 0, 0, 0, 0, Y, 0, X, Y, 0);
  return new Float32Array(t);
};
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(post()), 'post.stl').ok, 'setup: task 1145\'s post case');
  const r1 = addOnRelief(app, 'roughing'), r2 = addOnRelief(app, 'roughing');
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const set = (op, s) => setOpSettings(op, { ...op.settings, ...PICKED, cutDepth: 'model', cutterShape: 'endmill', stepDepth: 1, stockSides: 0, stockFloor: 0, ...s });
  set(r1, { toolDia: 6.35 });
  set(r2, { toolDia: 1.5875, restMachining: false });
  const derive = (op) => { const e = planEntries().find((x) => x.opId === op.id); const rec = effectiveCutRecord(e.rec); return { rec, raw: e.rec, cuts: deriveItem(e.target, rec, st, loops, loopPolys, owned).paths.cuts }; };
  const cutN = (d) => { let n = 0; for (let p = 0; p < d.length; p++) if (d[p] > 0) n++; return n; };
  const A = derive(r1), full = derive(r2);
  set(r2, { restMachining: true });
  const rest = derive(r2), ig = restIgnoreOf(rest.rec);
  eq(rest.rec.restFrom.map((r) => [r.cutType, r.toolDia]), [['roughing', 6.35]], '1: the rest Roughing is handed Roughing 1');
  const model = modelGrid(A.raw.reliefMesh, A.raw.reliefPlace, 2 * 6.35 + 3), { W, H, cell: c, z } = model;
  const simOf = (cuts, dia) => simulateCuts(model, cuts, { r: dia / 2, keepBack: LEVELS.pocketKeepBackBits * dia }).depth;
  const d1 = simOf(A.cuts, 6.35), dRest = simOf(rest.cuts, 1.5875), dFull = simOf(full.cuts, 1.5875);
  const top = (...ds) => { const t = new Float64Array(W * H); for (let p = 0; p < W * H; p++) t[p] = -Math.max(...ds.map((d) => d[p])); return t; };
  const S1 = top(d1), U = top(d1, dRest), F = top(d1, dFull);
  console.log(`rest-rough-1154: nodes cut ${cutN(dRest)} (rest) vs ${cutN(dFull)} (whole); paths ${rest.cuts.length} vs ${full.cuts.length}`);
  ok(cutN(dRest) < cutN(dFull), `1: rest on: ${cutN(dRest)} nodes cut vs ${cutN(dFull)} with rest off (${rest.cuts.length} vs ${full.cuts.length} paths)`);
  // 2. the post: the trench's middle
  const at = (X, Yw) => { const [fi, fj] = model.toNode(X, Yw); return Math.round(fj) * W + Math.round(fi); };
  const pT = at(32, -20);
  ok(S1[pT] - z[pT] > 9 && U[pT] - z[pT] < 1.01, `2: the trench Roughing 1 cannot enter (${(S1[pT] - z[pT]).toFixed(2)} mm of wood over the model) is cut by the rest Roughing 2 to its level (${(U[pT] - z[pT]).toFixed(2)} mm left)`);
  // 3. nothing cut where nothing stood
  const stood = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (S1[p] - (z[p] === NEG ? -12.5 : z[p]) > 0.01) stood[p] = 1;
  // (a rest pocket is the part's free region near a node that has work, as every relief Roughing pocket: within s + the coarse margin of it, header 5 of #core/relief-rough.js,
  // here 2.2 mm; its bit cuts up to its radius past the node whose stock is within its radius: 2.2 + 2 x 0.79 - its Origin keep-back 0.4 < 3.4 mm)
  const R = Math.ceil(3.4 / c) + 1;
  let far = 0, nCut = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const p = j * W + i;
    if (!(dRest[p] > 0)) continue;
    nCut++;
    let near = false;
    for (let b = Math.max(0, j - R); b <= Math.min(H - 1, j + R) && !near; b++) for (let a = Math.max(0, i - R); a <= Math.min(W - 1, i + R); a++) if (stood[b * W + a] && Math.hypot(a - i, b - j) <= R) { near = true; break; }
    if (!near) far++;
  }
  ok(far === 0, `3: nothing cut where nothing stood: ${far} of ${nCut} nodes the rest Roughing cuts farther than its pocket reach from wood Roughing 1 left`);
  // 4. the union
  const slack = 1.5 * 0.2 + 0.05 + 0.1, Ms = simDiscMax(z, W, H, slack, c);
  let worse = 0, below = 0;
  for (let p = 0; p < W * H; p++) { if (z[p] === NEG) continue; worse = Math.max(worse, U[p] - Math.max(F[p] + ig, Ms[p])); below = Math.max(below, z[p] - U[p]); }
  ok(worse <= 0.02 && below <= 1e-3, `4: Roughing 1 + rest Roughing 2 leaves no more than the ignore (${ig} mm) more than with the whole Roughing 2 outside the ${slack} mm slack (worst ${worse.toFixed(3)} mm), never below the model (${below.toFixed(4)} mm)`);
  // 5. the card
  app.prepare.edit(r2.id);
  const q = (s) => app.document.querySelector(s);
  const rowState = (name) => { const r = q(`#prepare-panel .cut-row[data-row="${name}"]`); return !r ? 'absent' : r.style.display === 'none' ? 'none' : 'off' in r.dataset ? 'greyed' : 'live'; };
  eq([rowState('restMachining'), rowState('restIgnore'), q('#prepare-panel .cut-rest').checked], ['live', 'live', true], '5: the relief Roughing\'s card: Only cut what is left and its Ignore row');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`rest-rough-1154-node: ${checks} checks passed`);
