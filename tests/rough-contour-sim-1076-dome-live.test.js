// tests/rough-contour-sim-1076-dome-live.test.js — TASK 1076: the Export SIMULATION of the DOME (tests/helpers/rough-contour-hunt.js PARTS.dome, R 20) in the real Shaper
// page, desktop 1280 x 800: Roughing (Terraces, 1/4 in end mill, 1 mm, allowance 0.5) + its Contour (the default 1/8 in ball nose, 0.25 mm), Preview all, 3D with Show
// passes. Mid-timeline (the Roughing) and end-of-timeline frames, and the label at each (cut-timeline.js labelAt: "Operation 1 of 2 · Roughing · level k of N").
// The label's N counts a level the file does not have (BUG-693, pinned by tests/rough-contour-hunt-1076-node.test.js): here "of 20" over 19 written levels; the shot
// dome-roughing-label-bug693.png is the Roughing's last level, labelled "level 20 of 20" right after "level 18 of 20".
// Shots: .evidence/1076/dome-roughing-mid.png, dome-contour-end.png (Show passes), dome-contour-end-wood.png + dome-contour-end-top.png (the wood alone), dome-roughing-label-bug693.png (captions: .evidence/1076/captions.txt).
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
  assert.match(m.label, /^Operation 1 of 2 · Roughing · level \d+ of 20$/, 'mid-timeline: a Roughing level');
  await shoot(page, 'dome-roughing-mid.png', { zoom: BOX });
  const e = await at(page, 1);
  console.log(`end: "${e.label}"`);
  assert.match(e.label, /^Operation 2 of 2 · Contour · level 80 of 80$/, 'the end: the Contour\'s last level');
  await shoot(page, 'dome-contour-end.png', { zoom: BOX });
  await shoot(page, 'dome-contour-end-wood.png', { zoom: BOX, passes: false });
  await shoot(page, 'dome-contour-end-top.png', { top: true, zoom: BOX, passes: false });
  // BUG-693: the Roughing's last levels as the label numbers them (its last 12 % of time): ..18, then 20 (19 is not in the file)
  const ks = [];
  for (let f = (rough.t1 - 0.12 * (rough.t1 - rough.t0)) / s.total; f < rough.t1 / s.total; f += 0.001) { const x = await page.evalJs(`(() => { const e = document.getElementById('sim-scrub'); e.value = String(Math.round(${f} * 1000)); e.dispatchEvent(new Event('input', { bubbles: true })); return document.getElementById('sim-label').textContent; })()`); const k = /level (\d+) of/.exec(x); if (k && !ks.includes(+k[1])) ks.push(+k[1]); }
  console.log('Roughing levels the label shows:', ks.join(', '));
  assert.ok(ks.includes(18) && !ks.includes(19) && ks.includes(20), 'BUG-693 (KNOWN): the label goes from level 18 to level 20 of 20');
  await at(page, (rough.t1 - 1e-6) / s.total);
  await shoot(page, 'dome-roughing-label-bug693.png', { zoom: BOX });
  console.log('rough-contour-sim-1076-dome-live: ok');
} finally { await page.close(); }
