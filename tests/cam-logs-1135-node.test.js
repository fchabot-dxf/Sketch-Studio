// tests/cam-logs-1135-node.test.js — TASK 1135 (owner 2026-12-06: his toolpaths never finished generating on the phone; the Diagnostic Log showed only start-up lines and the
// full report held nothing of the CAM side): the generator tells the shared Diagnostic Log what it does (category 'cam'), and Shaper's report has a "cam" section.
//  1. a relief is SLICED -> "relief sliced: <file>, <n> triangles, <size>, <n> levels, <ms> ms"; a Roughing's job is POSTED ("job pN posted: roughing op-N bit ...") and
//     ANSWERED ("job pN answered in <ms> ms: ... <n> cuts"); a Mesh-card change is applied ("mesh change applied") or cancelled ("mesh change cancelled").
//  2. a worker that ERRORS: "job pN ERROR after <ms> ms: <message>"; a change while jobs wait DROPS them ("dropped N superseded jobs"); the port replaced; the worker fails.
//  3. the report's cam section (cam-report.js camReport): the operations (type, ticked, every setting, shape refs), each relief's facts, the board, the worker's state (jobs in
//     flight with their queue place, the results kept, the last 20 outcomes with their ms); NO mesh bytes, no level points; small (CAM_BOUND bytes) on a relief design.
import assert from 'node:assert';
import { setDebugSink } from '#core/debug.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { captureShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { setPathsPort, pathsState, retain } from '../apps/shaper/src/op-paths.js';
import { camReport } from '../apps/shaper/src/cam-report.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { addOnRelief } from './relief-op-1078.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const CAM_BOUND = 6000; // bytes of the cam section's JSON on a relief design with two operations (the section holds facts, never the mesh)

const lines = [];
const since = (n) => lines.slice(n);
const has = (list, re, m) => ok(list.some((l) => re.test(l)), `${m}: ${re} in ${JSON.stringify(list)}`);

V2_PLAN.clear();
SettingsManager.set('DOC_UNIT', 'mm');
const q = (app, s) => app.document.querySelector(s);
const block = M.blockPocketHole();
const profile = await createProfile();
await createNamedDesign(profile, 'shaper', 'Cam logs 1135');
const app = await open({ host: 'shaper', profile });
try {
  setDebugSink(({ category, args }) => { if (category === 'cam') lines.push(String(args[0])); }); // after open: the page's own diagnostic log installs its sink at import
  app.modes.showMode('prepare');
  // ── 1. slice, post, answer ──
  let n0 = lines.length;
  app.stl.openFile(M.binaryStl(block), 'block.stl');
  has(since(n0), /^relief sliced: block\.stl, \d+ triangles, 120 x 80 x 19 mm, \d+ levels, \d+ ms$/, '1: the slice line');
  n0 = lines.length;
  const rough = addOnRelief(app);
  const l1 = since(n0);
  has(l1, new RegExp(`^job p\\d+ posted: roughing ${rough.id} bit \\S+ part \\w+ sig \\S+; \\d+ in flight$`), '1: the posted line');
  has(l1, new RegExp(`^job p\\d+ answered in \\d+ ms: roughing ${rough.id}: \\d+ cuts?`), '1: the answered line');
  // a Mesh-card change: applied / cancelled
  const plusX = () => app.press(q(app, '#prepare-panel .stl-dim[data-axis="x"] .cut-step[data-d="1"]'));
  n0 = lines.length; plusX(); app.press(q(app, '#prepare-panel .stl-card .stl-cancel'));
  has(since(n0), /^mesh change cancelled: nothing sliced$/, '1: a cancelled Mesh-card change');
  n0 = lines.length; plusX(); app.press(q(app, '#prepare-panel .stl-card .stl-ok'));
  has(since(n0), /^mesh change applied: block\.stl \(scale\)$/, '1: an applied Mesh-card change');
  has(since(n0), /^relief sliced: block\.stl, \d+ triangles, 121 x /, '1: ... its one slice');

  // ── 3. the report's cam section (the worker's state: after the jobs above) ──
  const cam = camReport(), text = JSON.stringify(cam);
  eq(cam.operations.map((o) => [o.order, o.id, o.type, o.on]), [[1, rough.id, 'roughing', true]], '3: the operations: order, id, type, ticked');
  eq(cam.operations[0].settings, Object.fromEntries(Object.entries(storeOps()[0].settings).filter(([, v]) => !(v && typeof v === 'object') || JSON.stringify(v).length <= 400)), '3: every setting of the record (none is bulk here)');
  ok(cam.operations[0].geometry.length >= 1 && typeof cam.operations[0].geometry[0].key === 'string', '3: its shape refs');
  eq(cam.reliefs.length, 1, '3: one relief');
  const r = cam.reliefs[0];
  eq([r.file, r.format, r.unit, r.up, r.sizeMm.x, r.zMm], ["block.stl", "stl", "mm", "+Z", 121, 0], '3: the relief facts: file, format, unit, up, size, z');
  ok(r.triangles > 0 && r.levels.count > 1 && r.levels.spacingMm.min > 0, '3: triangles, level count and spacing: ' + JSON.stringify(r.levels));
  eq(cam.board, { thicknessMm: captureShaperDoc().stock.thickness }, '3: the board thickness');
  const st = pathsState();
  eq([cam.paths.port, cam.paths.inFlight, Array.isArray(cam.paths.outcomes), cam.paths.cacheSize > 0], [st.port, [], true, true], '3: the worker state: port, nothing in flight, outcomes, results kept');
  ok(cam.paths.outcomes.length >= 1 && cam.paths.outcomes.every((o) => o.ms >= 0), '3: the outcomes carry their ms: ' + JSON.stringify(cam.paths.outcomes.at(-1)));
  const mesh = captureShaperDoc().stl[0].mesh;
  ok(typeof mesh === 'string' && mesh.length > 200, '3: (the document does hold the mesh as text)');
  ok(!text.includes(mesh.slice(0, 80)), '3: the section holds no mesh bytes');
  ok(!/"levels":\[\[/.test(text) && !/"loops"/.test(text), '3: no level points');
  ok(text.length < CAM_BOUND, `3: the section stays small: ${text.length} bytes (bound ${CAM_BOUND})`);
  console.log(`cam section: ${text.length} bytes (document with the mesh: ${JSON.stringify(captureShaperDoc()).length} bytes)`);

  // ── 2. a worker that errors, a superseded job, the port replaced, the worker fails ──
  const posted = [];
  let deliver = () => {}, fail = () => {};
  const port = { kind: 'scripted', post: (m) => { if (m.type === 'paths' || m.type === 'export') posted.push(m); }, listen: (fn, f) => { deliver = fn; fail = f; }, close() {} };
  n0 = lines.length;
  setPathsPort(port);
  has(since(n0), /^port replaced: .* -> scripted; 0 jobs dropped, \d+ results? forgotten$/, '2: the port replaced');
  app.prepare.recalculate(null); // asks for every operation's paths (nothing generated by this port yet)
  app.prepare.view().refresh && app.prepare.view().refresh();
  app.modes.showMode('review'); app.modes.showMode('prepare');
  ok(posted.length >= 1, '2: the scripted worker was asked: ' + posted.length);
  ok(pathsState().inFlight.length >= 1 && pathsState().inFlight[0].queue === 1 && pathsState().inFlight[0].postedAgoMs >= 0, '3: in flight: its queue place and its age: ' + JSON.stringify(pathsState().inFlight));
  n0 = lines.length;
  retain([]); // the plan has changed: no signature of it is wanted any more
  has(since(n0), /^dropped \d+ superseded jobs?: p\d+/, '2: the dropped line');
  eq(pathsState().inFlight, [], '3: nothing in flight after the drop');
  eq(pathsState().outcomes.at(-1).outcome, 'dropped', '3: the outcome ring has the drop');
  app.prepare.recalculate(null);
  n0 = lines.length;
  deliver({ type: 'error', id: posted.at(-1).id, message: 'out of memory (test)' });
  has(since(n0), new RegExp(`^job ${posted.at(-1).id} ERROR after \\d+ ms: roughing \\S+: out of memory \\(test\\)$`), '2: the error line');
  eq(pathsState().outcomes.at(-1).outcome, 'error', '3: the outcome ring has the error');
  n0 = lines.length;
  fail('worker script failed to load');
  has(since(n0), /^paths worker failed: worker script failed to load; \d+ jobs? failed$/, '2: the worker failure');
  // more than 20 outcomes keep the last 20
  for (let i = 0; i < 25; i++) { app.prepare.recalculate(null); deliver({ type: 'error', id: 'p-none', message: 'x' }); }
  ok(pathsState().outcomes.length <= 20, '3: the last 20 outcomes only: ' + pathsState().outcomes.length);
} finally {
  app.close && (await app.close());
}
console.log(`cam-logs-1135-node: ok (${checks} checks)`);
