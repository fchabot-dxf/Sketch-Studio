// tests/rough-contour-sim-1076-dome-live.test.js — TASK 1076: the Export SIMULATION of the DOME (tests/helpers/rough-contour-hunt.js PARTS.dome, R 20) in the real Shaper
// page, desktop 1280 x 800: Roughing (Terraces, 1/4 in end mill, 1 mm, allowance 0.5) + its Contour (the default 1/8 in ball nose, 0.25 mm), Preview all, 3D with Show
// passes. Mid-timeline (the Roughing) and end-of-timeline frames, and the label at each (cut-timeline.js labelAt: "Operation 1 of 2 · Roughing · level k of N").
// The label's N = the levels the file writes (TASK 1083, BUG-693 fixed: it counted a level the file does not have, "of 20" over 19 written levels, the last one
// "level 20 of 20" right after "level 18 of 20"): the Roughing's last level reads "level 19 of 19" (shot dome-roughing-label.png).
// Shots: .evidence/1076/dome-roughing-mid.png, dome-contour-end.png (Show passes), dome-roughing-label.png (captions: .evidence/1076/captions.txt).
import assert from 'node:assert';
import { openSimPage, openPart, setPlan, simulate, at, shoot } from './helpers/rough-contour-sim-live.js';
import { PARTS } from './helpers/rough-contour-hunt.js';

const page = await openSimPage('1076-dome');
const BOX = [-2, -42, 42, 2]; // the dome's box in world mm (x 0..40, y -40..0) and a little round it
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
try {
  console.log(await openPart(page, PARTS.dome(), 'dome'));
  console.log(JSON.stringify(await setPlan(page, { roughLayout: 'terraces', finishAllowance: 0.5, stepDepth: 1, toolDia: 6.35 }, {})));
  const s = await simulate(page);
  assert.deepStrictEqual(s.run.map((o) => o.label), ['Roughing', 'Contour'], 'the run: the Roughing, then its Contour');
  const rough = s.run[0], mid = (rough.t0 + rough.t1) / 2 / s.total;
  const m = await at(page, mid);
  console.log(`mid (${(mid * 100).toFixed(1)} %): "${m.label}"`);
  assert.match(m.label, /^Operation 1 of 2 · Roughing · level \d+ of 19$/, 'mid-timeline: a Roughing level, of the 19 the file writes');
  await shoot(page, 'dome-roughing-mid.png', { zoom: BOX });
  const e = await at(page, 1);
  console.log(`end: "${e.label}"`);
  assert.match(e.label, /^Operation 2 of 2 · Contour · level 80 of 80$/, 'the end: the Contour\'s last level');
  await shoot(page, 'dome-contour-end.png', { zoom: BOX });
  // BUG-693 (fixed, task 1083): the file has 19 Roughing levels (depths 1..18 and 20, tests/rough-contour-hunt-1076-node.test.js); the last one is level 19 of 19
  const last = await at(page, (Math.floor((rough.t1 / s.total) * 1000) - 1) / 1000); // the scrubber's step before the Roughing ends (it has 1000 steps: a fraction rounded up past t1 reads the Contour's first level; task 1082's Contour made the run longer)
  console.log(`the Roughing's last path: "${last.label}"`);
  assert.match(last.label, /Roughing · level 19 of 19$/, "the Roughing's last path is labelled level 19 of 19 (the file has 19 levels: tests/rough-contour-hunt-1076-node.test.js)");
  await shoot(page, 'dome-roughing-label.png', { zoom: BOX });
  console.log('rough-contour-sim-1076-dome-live: ok');
} finally { await page.close(); }
