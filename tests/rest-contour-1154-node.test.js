// tests/rest-contour-1154-node.test.js — TASK 1154 STEP 3: REST MACHINING of a relief Contour ("Only cut what is left"), checked by an INDEPENDENT carve of the written cuts
// (tests/helpers/rough-sim.js for the Roughing's end mill; a ball stamped along every Contour line by its own formula here) on the part's own height map. On the Shaper node
// page, the user's way (tests/relief-op-1078.js): a bumpy relief (a dome with a narrow groove a 1/8 in ball cannot reach the bottom of), a Roughing (1/4 in end mill), Contour
// 1 (1/8 in ball), Contour 2 (1/16 in ball) below them in the list:
//  1. Contour 2 with rest on writes far less length than with rest off (its pieces counted, an open piece one pass each); its record is handed the two operations above it
//     (restFrom, list order);
//  2. nothing cut where nothing stood: every point of a rest pass lies within one bit diameter of a node where the wood Roughing + Contour 1 leave stands above the
//     model;
//  3. the union Roughing + Contour 1 + rest Contour 2 leaves no more than the ignore value more wood than Roughing + Contour 1 + the whole Contour 2, anywhere outside
//     the passes' own sideways slack of the part (0.2 mm: wood within it is the part's for every relief Contour);
//  4. it follows the operations above: Contour 1 given the small ball too, Contour 2 is handed it and cuts less; suppressed, Contour 1 is not looked behind at;
//  5. the calculated Ignore (#core restIgnoreOf): the tallest ridge of the Contours involved, never below CONTOUR_LEFTOVER.minMm; a typed one wins;
//  6. the card: Only cut what is left (a relief Contour, Passes tab) and Ignore stock less than (greyed while off; empty = calculated).
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief } from './relief-op-1078.js';
import { setOpSettings, setOpsSuppressed, storeOps } from '../apps/shaper/src/operations-store.js';
import { planEntries, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { deriveItem, loopsWithPolygons } from '../apps/shaper/src/op-derive.js';
import { LEVELS, restIgnoreOf, CONTOUR_LEFTOVER } from '#core/stepped-cut.js';
import { modelGrid, simulateCuts, simDiscMax } from './helpers/rough-sim.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const NEG = -Infinity;
// a dome 40 mm across, 10 mm tall, with a groove 1.2 mm wide and 3 mm deep across it (a 1/8 in ball stops 1.6 mm short of its bottom; a 1/16 in ball goes deeper)
const bumpy = () => {
  const N = 160, L = 44, f = (x, y) => { const r = Math.hypot(x - 22, y - 22); const h = r < 20 ? Math.sqrt(400 - r * r) / 2 : 0; return Math.abs(x - 22) < 0.6 && r < 16 ? Math.max(0.2, h - 3) : h; };
  const xs = Array.from({ length: N + 1 }, (_, i) => (i * L) / N);
  const tris = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const p = [[xs[i], xs[j]], [xs[i + 1], xs[j]], [xs[i + 1], xs[j + 1]], [xs[i], xs[j + 1]]].map(([x, y]) => [x, y, f(x, y) + 0.2]);
    tris.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
  }
  const b = [[0, 0], [L, 0], [L, L], [0, L]];
  for (let k = 0; k < 4; k++) { const [a, c] = [b[k], b[(k + 1) % 4]]; tris.push(a[0], a[1], 0, c[0], c[1], 0, c[0], c[1], 0.2, a[0], a[1], 0, c[0], c[1], 0.2, a[0], a[1], 0.2); }
  tris.push(0, 0, 0, L, L, 0, L, 0, 0, 0, 0, 0, 0, L, 0, L, L, 0);
  return new Float32Array(tris);
};
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(bumpy()), 'bumpy.stl').ok, 'setup: the relief');
  const rough = addOnRelief(app, 'roughing'), c1 = addOnRelief(app, 'contour'), c2 = addOnRelief(app, 'contour');
  eq(storeOps().filter((o) => [rough.id, c1.id, c2.id].includes(o.id)).map((o) => o.id), [rough.id, c1.id, c2.id], 'setup: Roughing, Contour 1, Contour 2 in the list in that order');
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const set = (op, s) => setOpSettings(op, { ...op.settings, ...PICKED, cutDepth: 'model', ...s });
  set(rough, { toolDia: 6.35, cutterShape: 'endmill', stepDepth: 1, stockSides: 0, stockFloor: 0 });
  set(c1, { toolDia: 3.175, cutterShape: 'ballnose', adaptiveHeights: true, leftover: 0.05, stepDepth: 0.25 }); // (its fill: the flatter ground finished to its ridge)
  set(c2, { toolDia: 1.5875, cutterShape: 'ballnose', adaptiveHeights: false, stepDepth: 0.25, restMachining: false });
  const derive = (op) => { const e = planEntries().find((x) => x.opId === op.id); const rec = effectiveCutRecord(e.rec); return { rec, cuts: deriveItem(e.target, rec, st, loops, loopPolys, owned).paths.cuts }; };
  const lenOf = (cuts) => cuts.reduce((s, c) => { const P = c.polygon, closed = c.centers[0].closed !== false; let L = 0; for (let k = 0; k < (closed ? P.length : P.length - 1); k++) { const a = P[k], b = P[(k + 1) % P.length]; L += Math.hypot(b.x - a.x, b.y - a.y); } return s + L; }, 0);
  const R0 = derive(rough), C1 = derive(c1), full = derive(c2);
  set(c2, { restMachining: true });
  const rest = derive(c2);
  eq(rest.rec.restFrom.map((r) => [r.cutType, r.toolDia]), [['roughing', 6.35], ['contour', 3.175]], '1: the rest Contour is handed the two operations above it, in list order');
  const ig = restIgnoreOf(rest.rec);
  console.log(`rest-contour-1154: ${(lenOf(rest.cuts) / 1000).toFixed(2)} m in ${rest.cuts.length} passes (rest) vs ${(lenOf(full.cuts) / 1000).toFixed(2)} m in ${full.cuts.length} (whole)`);
  ok(rest.cuts.length > 0 && lenOf(rest.cuts) < 0.6 * lenOf(full.cuts), `1: rest on: ${(lenOf(rest.cuts) / 1000).toFixed(2)} m of passes vs ${(lenOf(full.cuts) / 1000).toFixed(2)} m off (${rest.cuts.length} vs ${full.cuts.length} passes: its open pieces count one each)`);
  ok(rest.cuts.some((c) => c.centers[0].closed === false), '1: some rest passes are OPEN pieces (written as On line lines)');
  // the independent carve: the Roughing by rough-sim, every Contour line by a stamped ball
  const mesh = R0.rec.reliefMesh, model = modelGrid(mesh, R0.rec.reliefPlace, 8), { W, H, cell: c, z } = model;
  const roughTop = simulateCuts(model, R0.cuts, { r: 6.35 / 2, keepBack: LEVELS.pocketKeepBackBits * 6.35 }).depth.map((d) => -d);
  const stamp = (top, cuts, R) => {
    for (const cut of cuts) {
      const d = +cut.rec.cutDepth, P = cut.polygon, n = P.length, closed = cut.centers[0].closed !== false;
      for (let k = 0; k < (closed ? n : n - 1) || (n === 1 && k === 0); k++) {
        const a = P[k], b = P[(k + 1) % n], Ls = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(Ls / (c / 4)));
        for (let s = 0; s <= m; s++) {
          const [fi, fj] = model.toNode(a.x + ((b.x - a.x) * s) / m, a.y + ((b.y - a.y) * s) / m);
          for (let j = Math.max(0, Math.floor(fj - R / c)); j <= Math.min(H - 1, Math.ceil(fj + R / c)); j++) for (let i = Math.max(0, Math.floor(fi - R / c)); i <= Math.min(W - 1, Math.ceil(fi + R / c)); i++) {
            const dist = Math.hypot(i - fi, j - fj) * c; if (dist > R) continue;
            const zc = -d + R - Math.sqrt(R * R - dist * dist), p = j * W + i; if (zc < top[p]) top[p] = zc;
          }
        }
      }
    }
    return top;
  };
  const S1 = stamp(Float64Array.from(roughTop), C1.cuts, 3.175 / 2);
  const withFull = stamp(Float64Array.from(S1), full.cuts, 1.5875 / 2), withRest = stamp(Float64Array.from(S1), rest.cuts, 1.5875 / 2);
  // 2. nothing cut where nothing stood
  const stood = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) if (z[p] !== NEG && S1[p] - z[p] > 0.01) stood[p] = 1; // wood over the model (0.01 mm: the grids' own noise)
  const reachN = Math.ceil(1.5875 / c); // one bit diameter
  let far = 0, samples = 0;
  for (const cut of rest.cuts) for (const q of cut.polygon) {
    samples++;
    const [fi, fj] = model.toNode(q.x, q.y), I = Math.round(fi), J = Math.round(fj);
    let near = false;
    for (let j = Math.max(0, J - reachN); j <= Math.min(H - 1, J + reachN) && !near; j++) for (let i = Math.max(0, I - reachN); i <= Math.min(W - 1, I + reachN); i++) if (stood[j * W + i] && Math.hypot(i - fi, j - fj) <= reachN) { near = true; break; }
    if (!near) far++;
  }
  ok(far === 0, `2: nothing cut where nothing stood: ${far} of ${samples} rest pass points farther than one bit diameter from wood standing over the model`);
  // 3. the union
  // (wood within the passes' own sideways slack of the part, a cell + the one-sided reduction + the Smoothing: 0.2 mm, is the part's for every relief Contour: the model grown by it)
  const Mslack = simDiscMax(z, W, H, 0.2, c);
  let worse = 0;
  for (let p = 0; p < W * H; p++) if (z[p] !== NEG) worse = Math.max(worse, withRest[p] - Math.max(withFull[p] + ig, Mslack[p]));
  ok(worse <= 0.02, `3: Roughing + Contour 1 + rest Contour 2 leaves no more wood than the whole Contour 2 + the ignore (${ig} mm), outside the passes' 0.2 mm sideways slack (worst ${worse.toFixed(3)} mm)`);
  // 4. the signature follows the operations above
  set(c1, { toolDia: 1.5875 }); // Contour 1 with the small ball too: it reaches the groove
  const after = derive(c2);
  eq(after.rec.restFrom[1].toolDia, 1.5875, '4: Contour 1 given the small ball: the rest Contour is handed it (its signature changes)');
  ok(lenOf(after.cuts) < 0.75 * lenOf(rest.cuts), `4: and cuts less (${(lenOf(after.cuts) / 1000).toFixed(2)} m vs ${(lenOf(rest.cuts) / 1000).toFixed(2)} m): Contour 1 reached the groove`);
  set(c1, { toolDia: 3.175 });
  setOpsSuppressed([c1.id], true);
  eq(derive(c2).rec.restFrom.map((r) => r.cutType), ['roughing'], '4: Contour 1 suppressed: not looked behind at');
  setOpsSuppressed([c1.id], false);
  // 5. the calculated ignore
  ok(Math.abs(ig - Math.max(CONTOUR_LEFTOVER.minMm, 1.5875 / 2 - Math.sqrt((1.5875 / 2) ** 2 - 0.125 ** 2), 3.175 / 2 - Math.sqrt((3.175 / 2) ** 2 - 0.125 ** 2))) < 1e-9, `5: calculated ignore ${ig}: the tallest ridge of the Contours involved, never below ${CONTOUR_LEFTOVER.minMm}`);
  eq(restIgnoreOf({ ...rest.rec, restIgnore: 0.3 }), 0.3, '5: a typed ignore wins');
  // 6. the card
  app.prepare.edit(c2.id);
  const q = (s) => app.document.querySelector(s);
  const rowState = (name) => { const r = q(`#prepare-panel .cut-row[data-row="${name}"]`); return !r ? 'absent' : r.style.display === 'none' ? 'none' : 'off' in r.dataset ? 'greyed' : 'live'; };
  eq([rowState('restMachining'), rowState('restIgnore'), q('#prepare-panel .cut-rest').checked], ['live', 'live', true], '6: the rest Contour\'s card: Only cut what is left (on) and its Ignore row');
  eq(q('#prepare-panel .cut-row[data-row="restIgnore"] .cut-calc-tag').hidden, false, '6: the Ignore empty = calculated (its tag)');
  const i = q('#prepare-panel .cut-rest'); i.checked = false; i.dispatchEvent(new app.window.Event('change'));
  eq([rowState('restMachining'), rowState('restIgnore')], ['live', 'greyed'], '6: off: the Ignore row greyed');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`rest-contour-1154-node: ${checks} checks passed`);
