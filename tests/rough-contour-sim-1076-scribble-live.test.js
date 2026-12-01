// tests/rough-contour-sim-1076-scribble-live.test.js — TASK 1076 (advisor addition): the Export SIMULATION of a FREEHAND pocket (task 801d) in the real Shaper page
// (desktop 1280 x 800), as tests/export-sim-801d-live.test.js draws it (a plate, a pocket with an island): Preview selected, paused half way through the example hand
// moves (the scribble): the Paths view and the 3D TOP view at the SAME time, and the numbers: the scribble passes played so far (their bit-centre points = the Paths
// view's own drawn scribble) and the relief items carved by then (cut-timeline.js reliefSchedule: each pass's swept footprint, at the pocket's depth) in the same
// world box. Shots .evidence/1076/scribble-paths-mid.png, scribble-3d-top-mid.png (captions.txt).
import assert from 'node:assert';
import { openSimPage, drawPlan, openSimPanel, at, shoot } from './helpers/rough-contour-sim-live.js';

const page = await openSimPage('1076-scribble');
if (!page) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { evalJs, waitFor, clickEl } = page;
try {
  // ── 2. the freehand pocket's scribble: Paths vs 3D at the same time ──
  await drawPlan(page, {
    shapes: `poly('A', [[0, 0], [220, 0], [220, 140], [0, 140]]); poly('P', [[30, 25], [190, 25], [190, 115], [30, 115]]); poly('I', [[95, 55], [125, 55], [125, 85], [95, 85]]);`,
    records: `[['loop:' + loopOf('P').id, { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutType: 'pocket', cutDepth: 5 }], ['loop:' + loopOf('A').id, { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutType: 'exterior', cutDepth: 18 }]]`,
  });
  await openSimPanel(page);
  const pocket = (await page.sim()).ops.find((o) => /Pocket/.test(o.text));
  assert.ok(pocket, 'the freehand pocket is an operation');
  await evalJs(`(() => { const s = document.getElementById('sim-op'); s.value = ${JSON.stringify(pocket.id)}; s.dispatchEvent(new Event('change')); const a = document.getElementById('sim-animate'); if (a.checked) a.click(); const p = document.getElementById('sim-passes'); if (p.checked) p.click(); })()`);
  await clickEl('#sim-preview-sel');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const s = m.currentExportSim().inspect(); return s.active && s.total > 0; })`, 'the pocket run ready', 60000);
  // half way through the scribble (the run's scribble steps: the timeline the page plays, rebuilt here from the same modules and the same preview copy)
  // task 1084 (merged in 1082): a scribble item carries its bit-centre path (toolPaths) and its bit, no rings; the grid carves the bit's width round it: carvedBox = that path's box grown by the bit radius
  const facts = await evalJs(`(async () => {
    const st = window.__designController.state;
    const ep = await import('/apps/shaper/src/export-payload.js'), pv = await import('/apps/shaper/src/export-preview.js'), tlm = await import('/apps/shaper/src/cut-timeline.js'), cp = await import('/apps/shaper/src/cut-plan.js');
    const p = ep.exportFileOf(st, { preview: true });
    const items = pv.previewItems(pv.parseShaperSvg(p.svg, document));
    const bitPaths = ep.bitCentrePaths(st, p.written);
    const pocketOp = p.ops.find((o) => o.cutType === 'pocket');
    const tl = tlm.buildTimeline({ items, ops: p.ops, bitPaths, elements: ep.simElements(st, p.written, bitPaths), only: new Set([pocketOp.id]) });
    const scr = tl.steps.filter((x) => x.role === 'scribble');
    const half = scr[Math.floor(scr.length / 2)].t1;
    const box = (pts) => { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => +v.toFixed(2)); };
    const played = scr.filter((x) => x.t1 <= half);
    const sched = tlm.reliefSchedule(tl, cp.planReliefItems(st, { ticked: true }));
    const carved = sched.filter((x) => x.time <= half && x.item.scribble);
    return { total: tl.total, half, passes: scr.length, played: played.length, playedBox: box(played.flatMap((x) => x.path)), carved: carved.length,
      carvedBox: (() => { const c = box(carved.flatMap((x) => x.item.footprints.flatMap((f) => (f.toolPaths || []).flatMap((tp) => tp.points)))), r = carved.length ? carved[0].item.shape.toolDia / 2 : 0; return [c[0] - r, c[1] - r, c[2] + r, c[3] + r].map((v) => +v.toFixed(2)); })(), depth: carved.length ? carved[0].item.cutDepth : null, pocketDepth: sched.find((x) => !x.item.scribble && x.item.cutType === 'pocket').item.cutDepth };
  })()`);
  console.log('scribble half way:', JSON.stringify(facts));
  const run = await page.sim();
  assert.ok(Math.abs(run.total - facts.total) < 1e-6, `the page's run is the timeline rebuilt here (${run.total} vs ${facts.total})`);
  await at(page, facts.half / facts.total);
  console.log(`scribble mid: "${(await page.sim()).label}"`);
  if (await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentExportSim().inspect().playing)`)) await clickEl('#sim-play');
  await clickEl('#review-view-paths');
  await waitFor(`document.getElementById('review-view-paths').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#review-2d-canvas .rv2d-sim-scribble').length > 0`, 'the Paths view with the scribble drawn', 60000);
  const pathsBox = await evalJs(`(() => { const sc = [...document.querySelectorAll('#review-2d-canvas .rv2d-sim-scribble')]; if (!sc.length) return null; const b = sc.map((e) => e.getBBox()); return [Math.min(...b.map((r) => r.x)), Math.min(...b.map((r) => r.y)), Math.max(...b.map((r) => r.x + r.width)), Math.max(...b.map((r) => r.y + r.height))].map((v) => +v.toFixed(2)); })()`);
  console.log("the Paths view's drawn scribble box (file units):", JSON.stringify(pathsBox));
  assert.deepStrictEqual(pathsBox, facts.playedBox, 'the Paths view draws the played passes where the timeline has them');
  await shoot(page, 'scribble-paths-mid.png', { view: 'paths' });
  await shoot(page, 'scribble-3d-top-mid.png', { view: '3d', top: true, passes: false, zoom: [0, 0, 220, 140], px: 760 });
  assert.ok(facts.carved === facts.played && facts.depth === facts.pocketDepth, 'every played pass carved, at the pocket\'s depth');
  const within = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  assert.ok(within(facts.carvedBox, [facts.playedBox[0] - 3.175, facts.playedBox[1] - 3.175, facts.playedBox[2] + 3.175, facts.playedBox[3] + 3.175], 0.05), 'the carved footprints = the played passes grown by the bit radius (the same place, the bit\'s width)');
  console.log('rough-contour-sim-1076-scribble-live: ok');
} finally { await page.close(); }
