// tests/rough-contour-sim-1076-terrain-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800): BUG-690 on the RELIEF TERRAIN (tests/fixtures/relief-terrain-889.js, 120 x 80): Roughing Terraces + Contour (⅛″ end mill). At 12 mm the second peak and the
// main body are two islands closer than the bit: the main body's Outside pass cuts 0.62 mm into the peak (the node test: 131.67 mm² past the surface at (97.95, -37.75)).
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/terrain-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { reliefTerrain } from './fixtures/relief-terrain-889.js';

const BOX = [84, -50, 112, -26]; // the box (world mm, y down) the bug's frame zooms on
const page = await openSimPage('1076-terrain');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'terrain', tris: new Float32Array(reliefTerrain()), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: { cutterShape: 'endmill' }, frames: [
    ['contour-mid', 'mid-contour', { zoom: [-2, -82, 122, 2] }],
    ['contour-end-wood', 1, { zoom: [-2, -82, 122, 2], passes: false }],
    ['contour-end-top-bug690', 1, { zoom: BOX, top: true, passes: false, px: 900 }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run');
  console.log('rough-contour-sim-1076-terrain-live: ok');
} finally { await page.close(); }
