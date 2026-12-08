// tests/review-enter-1157-node.test.js — TASK 1157 PART A (owner: the Simulation stage stays on "Waiting for 1 operation to finish", the board uncut, while Prepare shows
// nothing calculating; the page was OPENED on that stage). The page opened on the Simulation stage enters it twice a moment apart: first with the empty design the page
// starts with (its paths wait is over at once, then it loads the 3D view: three.js, a while), then with the restored design (its paths are generated in the background).
// The first call came back from loading the view and BUILT the restored design's board, its paths not there yet (the 3D view files a board under the design's signature),
// and the second call, its paths done, built nothing: the signature was the same. This drives review-enter.js enterThreeD (the page's enterReview ends with it) with the
// real wait (export-payload.js whenGenerated) on a paths port the test drives:
//  1. the first call, back from the (slow) view mount, builds NOTHING: a later call replaced it;
//  2. the view is mounted once (two calls need it);
//  3. the board is built once, by the last call, when the plan's paths are all there (nothing generating, no operation pending);
//  4. the wait line the second call said is its own, said while it waited; a call that finds nothing to wait for says nothing;
//  5. a view whose mount failed is mounted again by the next call.
// Fails on main (c694b8ee + 1156): no review-enter.js (the page's enterReview held the same sequence inline, without the second check).
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { createPathsServer } from '../apps/shaper/src/op-derive.js';
import { setPathsPort, localPort, generatingCount } from '../apps/shaper/src/op-paths.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { whenGenerated } from '../apps/shaper/src/export-payload.js';
import { enterThreeD, createViewMount } from '../apps/shaper/src/review-enter.js';
import { remakeAs } from './helpers/prepare-open.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
function manualPort() {
  let turns = [], answers = [], server = null, deliver = () => {};
  const make = () => { const t = [], a = []; turns = t; answers = a; server = createPathsServer({ post: (m) => { a.push(structuredClone(m)); }, schedule: (fn) => t.push(fn) }); };
  make();
  return { kind: 'manual', post: (m) => server.receive(structuredClone(m)), listen: (fn) => { deliver = fn; }, close() {}, restart: make,
    run() { while (turns.length) turns.shift()(); }, answer() { const list = answers.splice(0); for (const a of list) deliver(a); }, queued: () => server.queued() };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let port = manualPort();
setPathsPort(port);
const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document;
  [[0, 0], [60, 0], [60, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  app.modes.showMode('prepare');
  const pc = doc.getElementById('prepare-canvas'), p = worldToScreen(pc, { x: 0, y: 20 });
  app.click(Math.round(p.x), Math.round(p.y), { target: pc });
  remakeAs(app, 'pocket'); app.press(doc.querySelector('.cut-ok'));
  port.run(); port.answer(); await wait(10);
  const saved = captureShaperDoc();

  // the page's state: the design not restored yet (nothing to wait for), the view still to mount (slow)
  let mounts = 0, mountFails = 0;
  const views = createViewMount(async () => { mounts++; await wait(80); if (mountFails) { mountFails--; throw new Error('three.js did not load'); } return { name: 'the 3D view' }; });
  let latest = 0;
  const builds = [], said = [];
  const enter = (wantPaths) => {
    const call = ++latest;
    return enterThreeD({
      isCurrent: () => call === latest,
      waitForPaths: wantPaths ? () => whenGenerated(st, (t) => said.push(t)) : () => Promise.resolve(),
      ensureView: () => views.ensure(),
      build: (view) => builds.push({ call, view: view.name, generating: generatingCount(), pending: describeOperations(st).filter((o) => o.pending).length }),
    });
  };
  const first = enter(false); // the page starts: the first entry
  await wait(10);
  port = manualPort(); setPathsPort(port); // the page's worker: nothing generated yet
  applyShaperDoc(JSON.parse(JSON.stringify(saved)), st); app.prepare.afterRestore({}); // the design restored: the second entry
  const second = enter(true);
  await first;
  eq(builds, [], '1: the first call, back from mounting the view, builds nothing (a later call replaced it; the design\'s paths are not there)');
  eq([mounts, port.queued()], [1, 1], '2: the view was asked for once; the restored design\'s job is queued');
  eq(said, ['Waiting for 1 operation to finish'], '4: the second call says it waits, in its own words');
  port.run(); port.answer();
  await second;
  eq(builds, [{ call: 2, view: 'the 3D view', generating: 0, pending: 0 }], '3: the board is built once, by the last call, with every path there');
  eq(mounts, 1, '2: the view was mounted once');
  // 5. a failed mount is tried again
  const again = createViewMount(async () => { mounts++; if (mountFails++ < 1) throw new Error('first mount fails'); return { name: 'v2' }; });
  mountFails = 0;
  await assert.rejects(again.ensure(), /first mount fails/); checks++;
  eq((await again.ensure()).name, 'v2', '5: the next call mounts the view again');
} finally { await app.close(); setPathsPort(localPort()); }
console.log(`review-enter-1157-node: ${checks} checks passed`);
