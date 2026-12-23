// tests/helpers/gate-lock-fixture.js (TASK 1053; was the top of tests/gate-shared-lock.test.js, TASK 873 / 892): the throwaway repo the gate-shared-lock-*.test.js
// files run scripts/gate.cjs in. The gate takes the SHARED machine-wide CPU lock (~/.shared-cpu/cpu_lock.sh, the library b-spline and DDCS use) as project
// `sketch`, through the library itself: each file runs a COPY of scripts/gate.cjs in its own throwaway repo (REPO_ROOT is the script's parent dir) against the
// REAL library, with the library's own test root: CPU_LOCK_ROOT points at a temp dir (the library never posts a test root to the live board). The timings file
// ($LOCALAPPDATA) and the profile sweep ($TEMP) point at temp dirs too. No browser: the "live" test only carries the launcher marker string, so the gate files it
// as live. Fixture holders are written in the library's holder.txt format.
// TASK 1053: ONE file ran all five scenarios (about 25 gate / Git Bash / PowerShell starts: 10 s on an idle PC, past the gate's 90 s file limit while a merge gate
// loads it, 14 TIMEOUTs 2026-11-24..27); each scenario group is now its own file (the repo's rule for the 90 s limit: one file per phase), on this one fixture.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';

export function gateLockFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-shared-lock-'));
  const state = path.join(root, 'state');
  const tmp = path.join(root, 'tmp');
  const lockRoot = path.join(root, 'cpu').replace(/\\/g, '/');
  const lockDir = path.join(lockRoot, 'lock');
  const sideDir = path.join(lockRoot, 'side');
  const release = path.join(root, 'release-live'); // the live test waits for this file (case D)
  for (const d of ['scripts', 'tests/helpers', 'state', 'tmp', 'cpu']) fs.mkdirSync(path.join(root, d), { recursive: true });
  fs.copyFileSync(path.resolve('scripts', 'gate.cjs'), path.join(root, 'scripts', 'gate.cjs'));
  fs.copyFileSync(path.resolve('tests', 'helpers', 'no-network.js'), path.join(root, 'tests', 'helpers', 'no-network.js'));

  const readHolder = (dir) => fs.readFileSync(path.join(dir, 'holder.txt'), 'utf8');
  // a test of the throwaway repo writes what it sees of the lock to observed.txt (the gate prints a passing test's output nowhere)
  const observed = path.join(root, 'observed.txt');
  const printHolder = (sub) => `const fs = require('fs'); const p = process.env.CPU_LOCK_ROOT + '/${sub}/holder.txt';
fs.writeFileSync(${JSON.stringify(observed)}, 'HOLDER ' + (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\\n/g, ' ') : 'none') + ' PARENT=' + process.ppid);`;
  const seenHolder = () => fs.readFileSync(observed, 'utf8');
  const writeQuickTests = () => {
    fs.writeFileSync(path.join(root, 'tests', 'plain.test.js'), `${printHolder('side')}\n`);
    fs.writeFileSync(path.join(root, 'tests', 'timing.test.js'), "// gate: exclusive\nconsole.log('timing ok');\n");
  };
  const writeLiveTest = () => {
    for (const f of ['plain.test.js', 'timing.test.js']) fs.rmSync(path.join(root, 'tests', f), { force: true });
    // the launcher marker is split here so that THIS file stays a quick test (the gate's tier scan reads it too)
    fs.writeFileSync(path.join(root, 'tests', 'browser.test.js'), `// ${'remote-debugging'}-port (marker only: the gate files this test as live; it starts no browser)
${printHolder('lock')}
const until = Date.now() + 60000;
while (process.env.WAIT_FOR && !fs.existsSync(process.env.WAIT_FOR) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
`);
  };
  const fakeHolder = (pid) => {
    fs.mkdirSync(lockDir);
    fs.writeFileSync(path.join(lockDir, 'holder.txt'), `project=bspline\nwhat=fake heavy run\nstart=${Math.floor(Date.now() / 1000)}\neta=~25min\npid=${pid}\nhost=${os.hostname()}\n`);
  };

  const env = (extra = {}) => ({ ...process.env, LOCALAPPDATA: state, TEMP: tmp, TMP: tmp, CPU_LOCK_ROOT: lockRoot, ...extra });
  const running = new Set(); // gate children not yet exited: cleanup kills only these (never a pid that may have been reused)
  // one gate run, streamed: `done` resolves with its exit code; `seen(re)` resolves when its output matches
  function startGate(args, extra) {
    const child = spawn(process.execPath, [path.join(root, 'scripts', 'gate.cjs'), ...args], { cwd: root, env: env(extra), windowsHide: true });
    running.add(child);
    let out = '';
    const waiters = [];
    const feed = (b) => { out += b.toString(); for (const w of waiters) if (w.re.test(out)) w.resolve(); };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    const done = new Promise((resolve) => child.on('close', (code) => { running.delete(child); resolve(code); }));
    const seen = (re, ms = 60000) => new Promise((resolve, reject) => {
      if (re.test(out)) return resolve();
      waiters.push({ re, resolve });
      setTimeout(() => reject(new Error(`gate output never matched ${re} in ${ms} ms:\n${out}`)), ms).unref();
    });
    return { child, done, seen, out: () => out };
  }
  const killTree = (pid) => spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  // TASK 892: a gate WAITING for the lock is a Git Bash in the library's poll (`sleep $CPU_LOCK_POLL_S`, 30 s): that sleep is an MSYS child no Windows process tree
  // links to, so taskkill /T leaves it, and it holds the gate's output pipe open until it ends (the test waited 30 s there: 50 s in a quiet gate, over the 90 s limit
  // on a loaded PC). killWaitingTake kills, by MSYS process group, the take whose command line names this test's root (cpu_lock_take ... gate:<tier> <root>; the
  // scanning bash's own group is skipped) and prints each group it killed. Builtins only (read, kill): a fork in Git Bash costs tens of ms, more on a loaded PC.
  const gitBash = path.resolve(spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).stdout.trim(), '..', '..', '..', 'bin', 'bash.exe');
  const KILL_TAKE = 'read -r me < /proc/$$/pgid; for p in /proc/[0-9]*; do { read -r g < "$p/pgid"; } 2>/dev/null || continue; [ "$g" = "$me" ] && continue; c=; '
    + '{ while IFS= read -r -d "" a; do c+="$a "; done < "$p/cmdline"; } 2>/dev/null; case "$c" in *cpu_lock_take*"$1"*) kill -9 -- "-$g" && echo "killed $g";; esac; done';
  const killWaitingTake = () => spawnSync(gitBash, ['-c', KILL_TAKE, 'bash', root.split(path.sep).join('/')], { encoding: 'utf8', windowsHide: true });
  const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;
  // the finally of each file: the gates still running, then the throwaway repo
  const cleanup = () => {
    for (const child of running) killTree(child.pid);
    fs.rmSync(root, { recursive: true, force: true });
  };

  return { root, state, lockDir, sideDir, release, observed, readHolder, seenHolder, writeQuickTests, writeLiveTest, fakeHolder, startGate, killTree, killWaitingTake, deadPid, cleanup };
}
