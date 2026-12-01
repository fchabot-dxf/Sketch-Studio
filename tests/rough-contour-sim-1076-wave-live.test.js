// tests/rough-contour-sim-1076-wave-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800): BUG-692 on the WAVE relief (tests/fixtures/wave-relief.js, n 60): there was no section at 6 mm (a flat triangle at 5.996), so the Roughing's 6 mm level was cut at
// the 6.25 mm outline and the Contour had no 6.0 pass (fixed in task 1083: the slicer's level at the deepest of a snap). Roughing only (Terraces): the end of the Roughing, Top view on the band near (44, -4).
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/wave-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { waveRelief } from './fixtures/wave-relief.js';

const BOX = [24, -24, 64, 2]; // the box (world mm, y down) the bug's frame zooms on
const page = await openSimPage('1076-wave');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'wave', tris: waveRelief({ n: 60 }), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: null, frames: [
    ['roughing-mid', 'mid-rough', { zoom: [-2, -122, 122, 2] }],
    ['roughing-end-wood', 1, { zoom: [-2, -122, 122, 2], passes: false }],
    ['roughing-end-top', 1, { zoom: BOX, top: true, passes: false, px: 900 }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing'], 'the run');
  console.log('rough-contour-sim-1076-wave-live: ok');
} finally { await page.close(); }
