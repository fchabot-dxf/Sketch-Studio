// tests/gate-shared-lock-side-lane.test.js (TASK 873; was gate-quick-no-wait, TASK 606; TASK 1053: scenarios A and B of gate-shared-lock.test.js, on the fixture
// tests/helpers/gate-lock-fixture.js): the QUICK tier takes the shared CPU lock's short-job SIDE lane and never waits for another project's main-lane holder.
import assert from 'assert';
import fs from 'fs';
import { gateLockFixture } from './helpers/gate-lock-fixture.js';

const f = gateLockFixture();
try {
  // A. quick, lock free: it holds the SIDE lane (a short eta: the library's short-job lane) with this gate's pid, runs the
  //    exclusive test (the main lane is free), and releases the side lane.
  f.writeQuickTests();
  let g = f.startGate(['--tier', 'quick']);
  let code = await g.done;
  assert.strictEqual(code, 0, g.out());
  assert.match(g.out(), /cpu_lock: short job running beside the main lane \(sketch: gate:quick /);
  assert.match(f.seenHolder(), new RegExp(`HOLDER project=sketch what=gate:quick .* pid=${g.child.pid} host=\\S+ +PARENT=${g.child.pid}`));
  assert.match(g.out(), /EXCLUSIVE tests\/timing\.test\.js/);
  assert.match(g.out(), /GATE tier=quick jobs=\S+ files=2 pass=2 fail=0 elapsed=/);
  assert.doesNotMatch(g.out(), /deferred=|DEFERRED/);
  assert.ok(!fs.existsSync(f.sideDir) && !fs.existsSync(f.lockDir), 'the side lane is released and the main lane was never taken');

  // B. quick while another project's heavy run holds the MAIN lane (a live pid: this test's): quick does not wait for it,
  //    defers the exclusive test (it asks the library's status before each one), exits 0, leaves that lock alone.
  f.fakeHolder(process.pid);
  g = f.startGate(['--tier', 'quick']);
  code = await g.done;
  assert.strictEqual(code, 0, g.out());
  assert.match(g.out(), /DEFERRED tests\/timing\.test\.js \(the shared CPU lock is held: project=bspline what=fake heavy run .*; the merge \/ full tier runs it\)/);
  assert.match(g.out(), /^DEFERRED 1$/m);
  assert.match(g.out(), /GATE tier=quick jobs=\S+ files=1 pass=1 fail=0 deferred=1 elapsed=/);
  // quick did not wait: it ran in the side lane (the library's lane that never waits for the main holder; free in this test's own lock root) and finished while
  // the main lane is still held (below). TASK 892: shown by the library's own lines, not by the elapsed time (on a loaded PC it ran past the old 30 s bound)
  assert.match(g.out(), /cpu_lock: short job running beside the main lane \(sketch: gate:quick /);
  assert.doesNotMatch(g.out(), /EXCLUSIVE|cpu_lock: waiting/);
  assert.match(f.readHolder(f.lockDir), new RegExp(`^pid=${process.pid}$`, 'm'), "the other project's lock is untouched");
  fs.rmSync(f.lockDir, { recursive: true });
  console.log('gate-shared-lock-side-lane: ok');
} finally {
  f.cleanup();
}
