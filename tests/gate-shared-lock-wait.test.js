// tests/gate-shared-lock-wait.test.js (TASK 873 / 892; TASK 1053: scenario D of gate-shared-lock.test.js, on the fixture tests/helpers/gate-lock-fixture.js):
// a second browser-tier gate WAITS while the first holds the shared CPU lock's main lane, and says who holds it; killed while waiting, it took nothing.
import assert from 'assert';
import fs from 'fs';
import { gateLockFixture } from './helpers/gate-lock-fixture.js';

const f = gateLockFixture();
try {
  // D. a second gate WAITS while the first holds the lock and prints who holds it; killed while waiting, it took nothing.
  f.writeLiveTest();
  const a = f.startGate(['--tier', 'live'], { WAIT_FOR: f.release });
  fs.rmSync(f.observed, { force: true });
  await a.seen(/cpu_lock: held by sketch/);
  while (!fs.existsSync(f.observed)) await new Promise((r) => setTimeout(r, 200)); // its live test is running: the lock is held
  assert.match(f.seenHolder(), new RegExp(`pid=${a.child.pid} `));
  const b = f.startGate(['--tier', 'live']);
  await b.seen(/cpu_lock: waiting for sketch \(gate:live .*, eta ~\d+min\)/);
  const killed = f.killWaitingTake();
  assert.match(killed.stdout, /^killed \d+\s*$/, `the waiting gate's take (one MSYS process group) is killed: ${killed.stdout}${killed.stderr}`);
  // TASK 1053: the gate whose take was killed ends BY ITSELF (its take "ended", its own cleanup, exit 2). The test used to taskkill it here as well: on a loaded PC
  // that landed while its cleanup was starting the release's Git Bash, and a bash killed mid-fork leaves an MSYS child holding the gate's output pipe open, so
  // b.done never came (3 of 15 runs hung to the 90 s limit, .evidence/1053/diagwait-*)
  assert.strictEqual(await b.done, 2, `the waiting gate stops with its take's error: ${b.out()}`);
  assert.match(b.out(), /gate: cpu_lock_take ended with /);
  assert.match(f.readHolder(f.lockDir), new RegExp(`^pid=${a.child.pid}$`, 'm'), 'the waiting gate did not take the lock');
  fs.writeFileSync(f.release, '');
  const code = await a.done;
  assert.strictEqual(code, 1, a.out());
  assert.ok(!fs.existsSync(f.lockDir), 'the first gate released it');
  console.log('gate-shared-lock-wait: ok');
} finally {
  f.cleanup();
}
