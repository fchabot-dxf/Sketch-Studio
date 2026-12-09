// tests/rough-contour-sim-1076-islands-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800): BUG-696 on TWO ISLANDS
// (PARTS.twoIslands: two domes R 12, 8 mm apart), the default Contour (Smoothing 0.05). Before task 1082 the second island's three deepest passes fell into the
// FIRST island's area and the run ended on its 11.25 mm pass ("level 45 of 48"); fixed (task 1082): each island top to bottom, the run ends on the second
// island's deepest pass, "level 48 of 48" (TASK 1172: "level 49 of 49": 1a300f7b's ring level on the flat tops, the shallowest) (asserted here).
// Frames: the Contour's middle (Top view, Show passes), the end (passes, and the wood alone).
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; the Contour cut with a ⅛″ END MILL (the ball nose's shaped 3D terraces made the run too slow for the gate: its finish is BUG-695's own file, -cone-ball-live); Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/twoIslands-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';


const BOX = [-2, -26, 58, 2]; // the box (world mm, y down) the bug's frame zooms on
const page = await openSimPage('1076-islands');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'twoIslands', tris: PARTS.twoIslands(), rough: { roughLayout: 'terraces', stockSides: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['contour-mid-top-bug696', 'mid-contour', { zoom: BOX, top: true, px: 900 }],
    ['contour-end', 1, { zoom: BOX }],
    ['contour-end-wood', 1, { zoom: BOX, passes: false }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run');
  // TASK 1172 (owner ruling on 1a300f7b: a Contour's inner rings always): 49 levels, its 48 every 0.25 mm to 12 mm and a ring level on the islands' flat tops at their own
  // height (0.003 mm), the shallowest; the run still ends on the deepest
  assert.match(r.labels['contour-end'], /level 49 of 49$/, "BUG-696 fixed (task 1082): the run ends on the second island's deepest pass (each island top to bottom)");
  console.log('rough-contour-sim-1076-islands-live: ok');
} finally { await page.close(); }
