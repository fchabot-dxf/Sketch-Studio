// tests/rough-contour-sim-1076-hole-live.test.js — TASK 1076: the Export SIMULATION in the real Shaper page (desktop 1280 x 800): BUG-691 on the block with a VERTICAL POCKET and a d12 THROUGH HOLE (PARTS.holeThrough): Roughing Terraces (allowance 0.5): the level-8 path of the pocket
// wrote a crescent element inside the through hole (no room for the bit); fixed in task 1083 (its spill stays in its own area): the 2D view at the Roughing's middle and the Paths
// view near its end show the hole with no 8 mm element in it.
// Roughing: ¼″ end mill, 1 mm step, allowance 0.5; Preview all; 3D with Show passes (and the wood alone). Shots .evidence/1076/holeThrough-<frame>.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, partShots } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';


const BOX = [86, -52, 114, -28]; // the box (world mm, y down) the bug's frame zooms on
const page = await openSimPage('1076-hole');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  const r = await partShots(page, { name: 'holeThrough', tris: PARTS.holeThrough(), rough: { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, contour: null, frames: [
    ['roughing-mid-2d', 'mid-rough', { view: '2d', scale: 2 }],
    ['roughing-end-paths', 0.999, { view: 'paths', scale: 2 }],
    ['roughing-end-wood', 1, { zoom: [-2, -82, 122, 2], passes: false }],
  ] });
  assert.deepStrictEqual(r.sim.run.map((o) => o.label), ['Roughing'], 'the run');
  console.log('rough-contour-sim-1076-hole-live: ok');
} finally { await page.close(); }
