// tests/relief-view-889-node.test.js — TASK 889: the display of an inserted STL relief's Roughing + 3D Contour (the advisor's screenshot run), on the Shaper node
// page (tests/helpers/node-app.js). The part: tests/fixtures/relief-terrain-889.js (synthetic: 120 x 80 x 23.5 mm, a ridge that starts with a 5 mm cliff).
//  1. PREPARE DRAWS EVERY CONTOUR PASS: the open Contour (its Preview) draws ONE line per pass of the operation (its bit-centre paths, the thin continuous guide .sk-clear-path: the note's "N passes
//     along the walls"), not only the few whose marching travel marks survive the on-screen thinning (#core thinTravel, TASK 757). Before 889 a Contour pass
//     had no line of its own: only its travel marks, thinned away where the levels crowd (4 of 218 drawn).
//  3. THE PATHS VIEW'S DARK STREAK is the Contour's real passes on the part's cliff (x 16.7 - 18.3 mm, the ridge's abrupt start): one pass per level, every
//     0.25 mm of depth, each a distinct level and position (about 0.1 mm apart), none written twice; the SVG has no identical element.
import { openLevelsSummary } from './op-row-1153.js'; // TASK 1153
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { binaryStl } from './helpers/stl-mesh.js';
import { reliefTerrain, RELIEF_TERRAIN } from './fixtures/relief-terrain-889.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: a relief part's Roughing added as the user does
import { getSelections } from '../apps/shaper/src/selection-list.js';
import { exportFileOf } from '../apps/shaper/src/export-payload.js';
import { pickOpen } from './bits-1111.js'; // TASK 1111: a new operation picks a bit (the test's subject is not the bit)

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const STL = binaryStl(reliefTerrain());

// the written elements: { d, type, depth }
const elements = (svg) => [...svg.matchAll(/<path d="([^"]+)"([^>]*)\/>/g)].map((m) => ({ d: m[1], type: (/shaper:cutType="([^"]+)"/.exec(m[2]) || [])[1], depth: parseFloat((/shaper:cutDepth="([^"]+)"/.exec(m[2]) || [])[1]) }));
// where an element's outline crosses the horizontal line y = Y (its commands' end points joined: a C's end point; enough to find a crossing)
const crossings = (d, Y) => {
  const out = [], subs = []; let sub = [], cur = [], cmd = null;
  for (const t of d.match(/[MLCZ]|-?[\d.]+/g)) {
    if (/[MLCZ]/.test(t)) { cmd = t; if (t === 'M' && sub.length) { subs.push(sub); sub = []; } if (t === 'Z' && sub.length) sub.push(sub[0]); cur = []; continue; }
    cur.push(+t); const need = cmd === 'C' ? 6 : 2;
    if (cur.length === need) { sub.push([cur[need - 2], cur[need - 1]]); cur = []; }
  }
  if (sub.length) subs.push(sub);
  for (const s of subs) for (let i = 1; i < s.length; i++) { const [x0, y0] = s[i - 1], [x1, y1] = s[i]; if (y0 !== y1 && (y0 - Y) * (y1 - Y) <= 0) out.push(x0 + ((Y - y0) / (y1 - y0)) * (x1 - x0)); }
  return out;
};

const app = await open({ host: 'shaper' });
try {
  const doc = app.document;
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(STL, 'relief.stl');
  ok(res.ok, 'the relief is inserted: ' + res.message);
  const part = getSelections().find((x) => x.kind === 'stl'), key = part.cutKeys[0];
  eq(storeOps().map((o) => o.type), [], 'TASK 1078: the insert made no operation');
  addOnRelief(app, 'roughing', key); // TASK 1078: its Roughing added as the user does
  eq(storeOps().map((o) => o.type), ['roughing'], 'the part’s Roughing');

  // ── 1. the open Contour draws every pass
  app.prepare.ok();
  app.prepare.view().setSelection([{ kind: key.slice(0, key.indexOf(':')), id: key.slice(key.indexOf(':') + 1) }]);
  app.prepare.addOperation('contour'); pickOpen(app); // TASK 1111: its bit
  app.prepare.view().setOpField('adaptiveHeights', false); // TASK 1124: a new Contour starts with Adaptive heights on; this test reads the passes along the walls at its Step depth (889's streak)
  app.prepare.preview();
  eq(app.prepare.previewState(), 'fresh', '1: the Contour\'s Preview is drawn');
  const sum = openLevelsSummary(app), passes = sum ? sum.passes - (sum.rings || 0) : 0; // TASK 1153: what the card's note counted (its notes section is gone), off the same generated paths
  ok(passes > 100, `1: the Contour's passes along the walls (TASK 1153: was the card note): ${passes}`);
  const lines = doc.querySelectorAll('#prepare-toolpath-group .sk-clear-path').length;
  const marks = doc.querySelectorAll('#prepare-toolpath-group .sk-travel-steps .sk-travel').length;
  console.log(`ROW 1 contour open | ${passes} passes | pass lines drawn ${lines} | travel marks kept ${marks}`);
  ok(lines >= passes, `1: Prepare draws a line for every pass (${lines} lines for ${passes} passes)`);
  // TASK 1138 (re-pinned): a relief Contour's passes are its bit-centre lines, On line cuts: an On line cut has no travel direction (profile-model.js TASK 449: material on
  // both sides), so no marching mark is drawn on them at all (before 1138: Outside / Inside passes, their marks thinned)
  ok(marks === 0 && marks < passes, `1: no marching travel marks on the On line passes (${marks} of ${passes})`);
  app.prepare.ok();

  // ── 3. the streak: the Contour's passes on the cliff, each its own level
  const file = exportFileOf(app.state);
  const els = elements(file.svg);
  const ids = new Set(els.map((e) => e.d));
  eq(ids.size, els.length, `3: no element of the SVG is written twice (${els.length} elements)`);
  // the part is centred on the file's origin (y down): the cliff at x = cliffX - w/2, the ridge's crest at model y ~ 61 mm -> svg y ~ -21
  const cell = RELIEF_TERRAIN.w / RELIEF_TERRAIN.nx, x0 = Math.floor(RELIEF_TERRAIN.cliffX / cell) * cell - RELIEF_TERRAIN.w / 2, Y = -22; // the grid cell the step falls in
  const onCliff = els.filter((e) => e.type === 'online').flatMap((e) => crossings(e.d, Y).filter((x) => x > x0 - 0.05 && x < x0 + cell + 0.05).map((x) => ({ x, depth: e.depth })));
  onCliff.sort((a, b) => a.x - b.x || b.depth - a.depth); // TASK 1082: passes at one x deepest first
  console.log(`ROW 3 contour passes on the cliff at y ${Y}: ${onCliff.length} | ${onCliff.map((p) => `${p.depth}@${p.x.toFixed(3)}`).join(' ')}`);
  // TASK 1138 (re-pinned): the Contour from the height map writes the bit-CENTRE line (On line); below the depth the ball's side reaches the cliff's top with its full
  // radius, its line is the SAME at every depth (a wall of the tool-centre surface): written ONCE, at the deepest (#core/relief-contour.js, the same outline once). So the
  // streak of before (a pass every 0.25 mm all down the 5 mm cliff) is gone: the passes on the cliff are the ball's few above that depth and the wall's one
  ok(onCliff.length >= 3 && onCliff.length < 5 / 0.25, `3: the Contour's passes on the cliff: ${onCliff.length}, fewer than the ${5 / 0.25} levels the 5 mm cliff spans`);
  const depths = onCliff.map((p) => p.depth);
  eq(new Set(depths).size, depths.length, '3: one pass per depth on the cliff (no depth twice)');
  ok(depths.every((d, i) => i === 0 || Math.abs(Math.abs(d - depths[i - 1]) - 0.25) < 1e-6), '3: consecutive levels, 0.25 mm apart, the deeper ones further out from the top of the cliff');
  ok(onCliff.every((p, i) => i === 0 || p.x - onCliff[i - 1].x > 0.01), '3: each at its own place');
  ok(onCliff[onCliff.length - 1].x - onCliff[0].x <= cell + 0.05, `3: all inside the one grid cell the 5 mm step crosses (${cell.toFixed(2)} mm)`);
} finally {
  app.close();
}
console.log(`relief-view-889-node: ${checks} checks passed`);
process.exit(0);
