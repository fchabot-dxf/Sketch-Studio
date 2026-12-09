// tests/rough-contour-sim-1076-dome-live.test.js — TASK 1076: the Export SIMULATION of the DOME (tests/helpers/rough-contour-hunt.js PARTS.dome, R 20) in the real Shaper
// page, desktop 1280 x 800: Roughing (Terraces, 1/4 in end mill, 1 mm, allowance 0.5) + its Contour (1/8 in END MILL, 0.25 mm: the ball nose's shaped 3D terraces made the run too slow for the gate; its finish: -cone-ball-live, BUG-695), Preview all, 3D with Show
// passes. Mid-timeline (the Roughing) and end-of-timeline frames, and the label at each (cut-timeline.js labelAt: "Operation 1 of 2 · Roughing · level k of N").
// (The label's BUG-693 frame: tests/rough-contour-sim-1076-dome-label-live.test.js.) Shots: .evidence/1076/dome-roughing-mid.png, dome-contour-end.png (Show passes;
// captions: .evidence/1076/captions.txt).
import assert from 'node:assert';
import { openSimPage, openPart, setPlan, simulate, at, shoot } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const page = await openSimPage('1076-dome');
const BOX = [-2, -42, 42, 2]; // the dome's box in world mm (x 0..40, y -40..0) and a little round it
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  console.log(await openPart(page, PARTS.dome(), 'dome'));
  console.log(JSON.stringify(await setPlan(page, { roughLayout: 'terraces', stockSides: 0.5, stepDepth: 1, toolDia: 6.35 }, { cutterShape: 'endmill' })));
  const s = await simulate(page);
  assert.deepStrictEqual(s.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');
  const rough = s.run[0], mid = (rough.t0 + rough.t1) / 2 / s.total;
  const m = await at(page, mid);
  console.log(`mid (${(mid * 100).toFixed(1)} %): "${m.label}"`);
  // TASK 1143: the grid Roughing writes 18 levels (1..17 and 20: tests/rough-contour-hunt-1076-node.test.js `dome roughing terraces: c depths` and `g labels number
  // the file's levels  18 levels written, labelled of 18`); was 19 (1..18 and 20)
  assert.match(m.label, /^Operation 1 of 2 · Roughing · level \d+ of 18$/, 'mid-timeline: a Roughing level, of the 18 the file writes (TASK 1083, BUG-693; TASK 1143)');
  await shoot(page, 'dome-roughing-mid.png', { zoom: BOX });
  const e = await at(page, 1);
  console.log(`end: "${e.label}"`);
  // TASK 1172 (owner ruling on 1a300f7b: a Contour's inner rings always, for every project): 81 levels: its 80 every 0.25 mm to 20 mm, and a ring level on the
  // dome's flat apex at its own height (0.002 mm); before 1a300f7b an Adaptive heights off Contour read no Leftover and had no ring: 80
  assert.match(e.label, /^Operation 2 of 2 · Contour · level 81 of 81$/, 'the end: the Contour\'s last level');
  await shoot(page, 'dome-contour-end.png', { zoom: BOX });
  console.log('rough-contour-sim-1076-dome-live: ok');
} finally { await page.close(); }
