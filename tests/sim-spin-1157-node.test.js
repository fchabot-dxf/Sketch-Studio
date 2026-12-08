// tests/sim-spin-1157-node.test.js — TASK 1157 PART B (owner: "Spinner should also be on the toolpath"): the Simulation stage's Operations card is Prepare's one list
// (prepare-stage.js mountList), so an operation whose paths are being generated spins in it too, with the SAME spinner (a ring in the number's box, after 150 ms),
// and the spinner goes with the answer. Before: only Prepare's own refresh fed the "seen generating since" times the list reads (spinLater), so a list refreshed in
// the Simulation stage (enterReview's `reviewOps.refresh()`, a result arriving) never saw an operation generating long enough to spin.
// On the Shaper node page with a manual paths port (the test drives the worker): the design opened again while the Simulation stage shows, as the page restores it.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { createPathsServer } from '../apps/shaper/src/op-derive.js';
import { setPathsPort, localPort } from '../apps/shaper/src/op-paths.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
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
  const id = storeOps()[0].id;
  const spins = (host) => [...doc.querySelectorAll(`${host} .ops-row.is-generating .ops-spin`)].length;
  eq([spins('#prepare-ops'), spins('#review-ops')], [0, 0], 'setup: generated: no spinner anywhere');
  // the design opened again while the Simulation stage shows: every operation is generated again, in the background
  app.modes.showMode('review');
  const saved = captureShaperDoc();
  port = manualPort(); setPathsPort(port);
  applyShaperDoc(JSON.parse(JSON.stringify(saved)), st);
  app.prepare.afterRestore({});
  app.reviewOps.refresh(); // (enterReview: its card shows the plan of now)
  eq(port.queued(), 1, 'the restore: the operation\'s job is queued');
  await wait(300);
  eq(spins('#review-ops'), 1, 'the Simulation card: its row spins while the operation generates (the same ring as Prepare\'s)');
  port.run(); port.answer(); await wait(10);
  eq(spins('#review-ops'), 0, 'the answer: the spinner goes');
  // Prepare is unchanged: the same operation generating again, shown in Prepare
  app.modes.showMode('prepare');
  port = manualPort(); setPathsPort(port);
  applyShaperDoc(JSON.parse(JSON.stringify(saved)), st);
  app.prepare.afterRestore({});
  await wait(300);
  eq([spins('#prepare-ops'), spins('#review-ops')], [1, 1], 'Prepare: its row spins, and the Simulation card\'s too (one list)');
  port.run(); port.answer(); await wait(10);
  eq([spins('#prepare-ops'), spins('#review-ops')], [0, 0], 'Prepare: the answer: both go');
} finally { await app.close(); setPathsPort(localPort()); }
console.log(`sim-spin-1157-node: ${checks} checks passed`);
