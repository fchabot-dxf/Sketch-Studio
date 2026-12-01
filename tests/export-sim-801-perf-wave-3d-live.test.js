// tests/export-sim-801-perf-wave-3d-live.test.js — TASK 801 / 861: Export simulation COST for wave relief 3D + scrub cache,
// measured in the real Shaper page (desktop 1280 x 800; headless Edge, swiftshader WebGL).
import assert from 'node:assert';
import { openWaveReliefSession } from './helpers/export-sim-perf-live.js';

const session = await openWaveReliefSession({ tag: '801-perf-wave-3d' });
if (!session) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { view3d, measureRun, scrubFraction, waitFor, cleanup } = session;
// TASK 1084: the wood at rest is the settled mesh, built in bands and swapped in: wait for it
const settled = () => waitFor(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView().inspect().sim; return !!(v && v.last && !v.last.pending); })`, 'the 3D wood settled', 60000);

try {
  const A3 = await measureRun('wave relief 3D (Roughing + Contour), 4x', 10);
  assert.ok(A3.s.frames.length > 3 && A3.s.rebuilds.length > 0, 'frames and 3D rebuilds measured');
  await scrubFraction(0.3); await settled(); const a = await view3d();
  await scrubFraction(0.6); await settled(); const b = await view3d();
  await scrubFraction(0.3); await settled(); const c = await view3d();
  console.log(`PERF scrub 0.3 -> 0.6 -> 0.3: ${a.key} ${a.triangles} triangles ${Math.round(a.last.woodMs)} ms, ${b.key} ${Math.round(b.last.woodMs)} ms, back: ${c.key} ${c.triangles} triangles ${Math.round(c.last.woodMs)} ms`);
  // TASK 1084: stepping back carves the wood again from the board (the grid's write is a plain minimum: the same wood however it was reached)
  assert.ok(c.key === a.key && c.triangles === a.triangles && b.key !== a.key, 'a point stepped back to shows the same wood as before');
  console.log('export-sim-801-perf-wave-3d-live: ok');
} finally {
  await cleanup();
}
