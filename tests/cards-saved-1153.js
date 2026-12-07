// tests/cards-saved-1153.js (outside tests/helpers) — TASK 1153 PART 2: the SAVED DESIGN of the settings audit: a design whose operations hold every value the cards no longer
// offer (built on the Shaper node page, tests/helpers/node-app.js: a dome relief + three drawn squares), and what it exports. The same module, run on origin/main c7d626f3 (the
// rows still there: tests/cards-saved-1153-make.mjs), wrote tests/fixtures/cards-1153-saved.json; tests/cards-settings-1153-node.test.js builds it again on this branch, saves and
// opens it (applyShaperDoc: the document read, fixRemovedSettings) and compares the files byte for byte.
import * as M from './helpers/stl-mesh.js';
import { findLoops } from '#core/loop-finder.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { insertOp, takeSeq, storeOps } from '../apps/shaper/src/operations-store.js';
import { exportFileOf } from '../apps/shaper/src/export-payload.js';
import { PICKED } from './bits-1111.js';
import { reliefParts } from './relief-op-1078.js';

/** What each operation holds (its type, the shape it is on: 'dome' | 'A' | 'B' | 'C', the stored values the cards no longer offer). */
export const SAVED_OPS = [
  { name: 'rough-nested', type: 'roughing', on: 'dome', set: { roughLayout: 'nested', roughOrder: 'deepest', smoothing: 0.2, boundaryTool: 'inside', boundaryOffset: 1, splitFiles: 'depth', splitDepth: 3, stepDepth: 1, toolDia: 3.175, cutDepth: 'unset' } },
  { name: 'rough-terraces', type: 'roughing', on: 'dome', set: { minTerraceWidth: 3, boundaryTool: 'on', smoothing: 0, stepDepth: 1.5, toolDia: 6.35, cutDepth: 'unset' } },
  { name: 'contour-off', type: 'contour', on: 'dome', set: { adaptiveHeights: false, walls: 'sloped', smoothing: 0.02, splitFiles: 'levels', splitLevels: 2, stepDepth: 1, toolDia: 3.175, cutterShape: 'ballnose', cutDepth: 'unset' } },
  { name: 'pocket-raster', type: 'pocket', on: 'A', set: { clearing: 'raster', rasterAngle: 30, finishAllowance: 1, stepover: 40, cutDepth: 4, toolDia: 3.175 } },
  { name: 'online-offset', type: 'online', on: 'B', set: { cutOffset: 0.5, cutDepth: 2, toolDia: 3.175 } },
  { name: 'contour-drawn-outside', type: 'contour', on: 'C', set: { wallSide: 'outside', cutOffset: 0.3, stepDepth: 0.25, cutDepth: 5, toolDia: 3.175, cutterShape: 'ballnose' } },
  { name: 'contour-drawn-online', type: 'contour', on: 'B', set: { wallSide: 'online', stepDepth: 0.25, cutDepth: 3, toolDia: 3.175 } },
  { name: 'contour-drawn-inside', type: 'contour', on: 'A', set: { stepDepth: 0.25, cutDepth: 2, toolDia: 6.35 } },
];

function square(st, n, x0, y0, s) {
  [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' });
}

/** Build the saved design on the node page `app`: the dome, the squares, one operation per SAVED_OPS entry, stored as a saved document holds it (the store's own writer, in
 *  list order: no card, so a Contour on a drawn square, refused by the toolbar now, is filed as the saved document has it). Returns the operations' ids by name. */
export function buildSavedDesign(app) {
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(M.binaryStl(M.dome(24, 16, 48)), 'dome.stl');
  if (!res.ok) throw new Error('cards-saved-1153: the dome did not insert');
  app.modes.showMode('design');
  const st = app.state;
  square(st, 'A', 100, 0, 40); square(st, 'B', 160, 0, 40); square(st, 'C', 220, 0, 40);
  st.saveState('draw');
  app.modes.showMode('prepare');
  const loops = findLoops(st);
  const keys = { dome: reliefParts().at(-1), ...Object.fromEntries(['A', 'B', 'C'].map((n) => [n, keyOf('loop', loops.find((l) => l.edges.includes(`${n}s0`)).id)])) };
  const ids = {};
  for (const o of SAVED_OPS) ids[o.name] = insertOp(storeOps().length, { type: o.type, settings: { ...PICKED, ...o.set }, geometry: [{ key: keys[o.on], seq: takeSeq() }] }).id;
  return ids;
}
/** The files the design exports now: { main: the Shaper SVG, files: the split files' SVGs }. */
export function exportsOf(app) {
  const f = exportFileOf(app.state);
  return { main: f ? f.svg : null, files: f && f.files ? f.files.map((x) => x.svg) : [] };
}
