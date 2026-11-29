// tests/gate-shared-lock-main-lane.test.js (TASK 873; TASK 1053: scenarios C and E of gate-shared-lock.test.js, on the fixture tests/helpers/gate-lock-fixture.js):
// a browser tier holds the shared CPU lock's MAIN lane for the whole run (it takes over a stale holder) and releases it after a red run and after a thrown error.
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { gateLockFixture } from './helpers/gate-lock-fixture.js';

const f = gateLockFixture();
try {
  // C. live tier over a STALE holder (its pid is dead): the library takes it over; the MAIN lane then holds project sketch and
  //    THIS gate's pid for the whole run; the run is red (no shell-smoke in the throwaway repo) and the lock is released.
  f.writeLiveTest();
  const dead = f.deadPid();
  f.fakeHolder(dead);
  let g = f.startGate(['--tier', 'live']);
  let code = await g.done;
  assert.strictEqual(code, 1, `a red run exits 1:\n${g.out()}`);
  assert.match(g.out(), new RegExp(`cpu_lock: removed stale lock \\(pid ${dead},`));
  assert.match(g.out(), /cpu_lock: held by sketch \(gate:live /);
  assert.match(f.seenHolder(), new RegExp(`HOLDER project=sketch what=gate:live .* eta=~\\d+min pid=${g.child.pid} host=\\S+ +PARENT=${g.child.pid}`));
  assert.match(g.out(), /GATE tier=live jobs=live=\d+ files=1 pass=1 fail=0 elapsed=/);
  assert.match(g.out(), /SMOKE 0\/0/);
  assert.ok(!fs.existsSync(f.lockDir), 'released after a red run');

  // E. a THROWN error after the take (the timings file cannot be written): exit 2, the error printed, the lock released.
  const timings = path.join(f.state, 'sketch-studio-gate-timings.json');
  fs.writeFileSync(timings, '{}');
  fs.chmodSync(timings, 0o444);
  g = f.startGate(['--tier', 'live']);
  code = await g.done;
  fs.chmodSync(timings, 0o666);
  assert.strictEqual(code, 2, g.out());
  assert.match(g.out(), /cpu_lock: held by sketch/);
  assert.match(g.out(), /EPERM|EACCES/);
  assert.match(g.out(), /cpu_lock: released by sketch/);
  assert.ok(!fs.existsSync(f.lockDir), 'released after a thrown error');
  console.log('gate-shared-lock-main-lane: ok');
} finally {
  f.cleanup();
}
