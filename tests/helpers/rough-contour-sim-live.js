// tests/helpers/rough-contour-sim-live.js — TASK 1076: the Export step's SIMULATION of a Roughing / Contour, shot in the real Shaper page (headless, desktop 1280 x 800),
// for the owner (task 1076: "send me screenshots of sim"). Shared by the tests/rough-contour-sim-1076-*-live.test.js files (each a fresh browser + server, under the
// gate's per-file limit) and the untracked evidence script of the owner's panel.
//   openSimPage(tag)            -> the page tools (tests/helpers/export-sim-perf-live.js launchSimPerfSession: CDP, the 3D on swiftshader), or null (no browser)
//   openPart(page, tris, name)  -> Open STL through the drawer's file chooser (the user's way); resolves the import notice
//   setPlan(page, rough, contour) -> the part's Roughing record (its levels kept) with `rough` merged in, and a Contour with `contour` merged in (null: none), in the page's
//                                 plan (tests/helpers/plan-v2.js, the page's own module)
//   simulate(page)              -> the Export step, the Simulate panel open, Show passes on (3D), Animate off, Preview all (the whole run carved at once: the end)
//   at(page, f)                 -> the scrubber at fraction f of the run (0..1), the 3D wood rebuilt; resolves inspect() (label, t, total)
//   shoot(page, file, { view, top, scale, zoom, px, passes }) -> a screenshot of the view stage (#review-stage) in `view` ('3d' | '2d' | 'paths'), Top view when `top` (else the
//                                 Reset view), the 3D wheeled in until the part's box `zoom` (world mm, y down) is `px` wide (the part legible on the 6 in board margin);
//                                 `passes` = Show passes (false: the wood alone)
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep } from './cdp-browser.js';
import { launchSimPerfSession } from './export-sim-perf-live.js';
import * as M from './stl-mesh.js';
import { addOnReliefLive } from './relief-op-1078-live.js'; // TASK 1078

export const EVIDENCE = path.resolve('.evidence/1076');

export async function openSimPage(tag) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  const page = await launchSimPerfSession({ tag });
  if (!page) return null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `sk-1076-${tag}-`));
  return { ...page, tmp, close: async () => { await page.close(); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

export async function openPart(page, tris, name) {
  const { send, once, evalJs, waitFor, clickEl } = page;
  const file = path.join(page.tmp, name + '.stl');
  fs.writeFileSync(file, M.binaryStl(tris));
  await evalJs('delete window.showOpenFilePicker');
  await send('DOM.getDocument', { depth: 0 });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  await clickEl('.sk-sidebar-btn');
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens');
  // the drawer slides in: the entry is pressed once it stands still (its box the same over two frames)
  await waitFor(`new Promise((r) => { const e = document.querySelector('[data-action="open-stl"]'); const a = e && e.getBoundingClientRect(); requestAnimationFrame(() => requestAnimationFrame(() => { const b = e && e.getBoundingClientRect(); r(!!(a && b && a.width > 0 && a.left === b.left && a.top === b.top)); })); })`, 'the drawer at rest');
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, `${name}: the file chooser opened`);
  await send('DOM.setFileInputFiles', { files: [file], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && document.getElementById('prepare-notice').textContent.includes(': a relief, ')`, `${name}: the import notice`, 120000);
  const notice = await evalJs(`document.getElementById('prepare-notice').textContent`);
  await addOnReliefLive(page, 'roughing'); // TASK 1078: a relief comes in in no operation: its Roughing added the user's way (picked, the toolbar's button, OK)
  return notice;
}

export async function setPlan(page, rough = {}, contour = {}) {
  return page.evalJs(`(async () => {
    const st = window.__designController.state;
    const cp = await import('/tests/helpers/plan-v2.js');
    cp.V2_PLAN.use(st);
    const [rk, rr] = [...cp.V2_PLAN.entries()].find(([, r]) => r.levels);
    cp.V2_PLAN.load([[rk, { ...rr, ...${JSON.stringify(rough)} }]]);
    const c = ${JSON.stringify(contour)};
    if (c) { cp.addContourV2(rk); const ck = cp.contourKeyOf(rk); cp.V2_PLAN.set(ck, { ...cp.V2_PLAN.get(ck), adaptiveHeights: false, stepDepth: (await import('/apps/shaper/src/cut-plan.js')).CONTOUR_DEFAULTS.stepDepth, ...c }); } /* TASK 1154: its Step depth typed again (a plan read as a version 2 document reads an Adaptive heights Contour's Step depth as its Leftover: shaper-doc.js migrateAdaptive) */ // TASK 1124: a new Contour starts with Adaptive heights on; these runs read the Contour of before (its Step depth) unless \`contour\` says
    return [...cp.V2_PLAN.entries()].map(([k, r]) => [k, r.cutType, r.roughLayout || '', r.cutterShape]);
  })()`);
}

export async function simulate(page) {
  const { evalJs, waitFor, clickEl, openStage } = page;
  await openStage('review');
  await waitFor(`!document.getElementById('sim-preview-all').disabled`, 'the Simulate card ready', 240000);
  if (await evalJs(`document.getElementById('review-sim').hidden`)) await clickEl('#review-sim-toggle');
  await waitFor(`!document.getElementById('review-sim').hidden`, 'the Simulate panel opens');
  if (await evalJs(`document.getElementById('review-view-3d').getAttribute('aria-pressed')`) !== 'true') await clickEl('#review-view-3d');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => !!(m.currentReviewView() && m.currentReviewView().lastBuild))`, 'the 3D built', 180000);
  await evalJs(`(() => { const a = document.getElementById('sim-animate'); if (a.checked) a.click(); const p = document.getElementById('sim-passes'); if (!p.checked) p.click(); })()`);
  await clickEl('#sim-preview-all');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const s = m.currentExportSim().inspect(); return s.active && !s.playing && s.total > 0; })`, 'the run ready', 120000);
  return page.sim();
}

// two animation frames: the page has drawn what the last (synchronous) change made (the 3D renders on demand, in the same task as the change)
const painted = (page) => page.evalJs('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
const SIM = `import('/apps/shaper/src/main.js').then((m) => m.currentExportSim().inspect())`;

export async function at(page, f) {
  // the scrubber's input runs the run's seek and the 3D rebuild synchronously (export-sim.js: act -> render -> setSim): when it returns, the wood is the time's
  const want = Math.round(f * 1000);
  await page.evalJs(`(() => { const e = document.getElementById('sim-scrub'); e.value = String(${want}); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.waitFor(`${SIM}.then((s) => s.scrub === ${want} && !s.playing && Math.abs(s.t - ${want} / 1000 * s.total) < 1e-6 * Math.max(1, s.total))`, 'the run at the time', 60000);
  await page.waitFor(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(); const s = v && v.inspect().sim; return !!(s && s.last); })`, 'the simulation wood', 60000);
  await painted(page);
  return page.sim();
}

// the 3D camera wheeled in (OrbitControls dolly toward the board's centre, where the part is) until the part's box (world mm, Y down: x0, y0, x1, y1) is `px` wide on
// screen: one notch measures the dolly's ratio, then the notches it takes are sent at once (each wheel event changes the camera synchronously), checked once more
async function zoomOn(page, box, px) {
  const { evalJs, send } = page;
  const width = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(); const a = v.screenOf([${box[0]}, 0, ${box[1]}]), b = v.screenOf([${box[2]}, 0, ${box[3]}]), c = v.screenOf([${box[0]}, 0, ${box[3]}]), d = v.screenOf([${box[2]}, 0, ${box[1]}]); return Math.max(a.x, b.x, c.x, d.x) - Math.min(a.x, b.x, c.x, d.x); })`);
  const centre = await evalJs(`(() => { const r = document.getElementById('review-stage').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  const notch = () => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: centre.x, y: centre.y, deltaX: 0, deltaY: -120 });
  let w = await width();
  for (let round = 0; round < 4 && w < px; round++) {
    await notch();
    const w1 = await width();
    const n = w1 > w * 1.001 ? Math.max(0, Math.floor(Math.log(px / w1) / Math.log(w1 / w))) : 0;
    for (let i = 0; i < n; i++) await notch();
    w = await width();
  }
  await painted(page);
}

export async function shoot(page, file, { view = '3d', top = false, scale = 1, zoom = null, px = 520, passes = true } = {}) {
  const { evalJs, clickEl, send, waitFor } = page;
  if (await evalJs(`document.getElementById('sim-passes').checked`) !== passes) await evalJs(`document.getElementById('sim-passes').click()`); // its change renders at once
  if (await evalJs(`document.getElementById('review-view-${view}').getAttribute('aria-pressed')`) !== 'true') {
    await clickEl(`#review-view-${view}`);
    await waitFor(`document.getElementById('review-view-${view}').getAttribute('aria-pressed') === 'true'`, `the ${view} view`);
    if (view === '3d') await waitFor(`import('/apps/shaper/src/main.js').then((m) => !!(m.currentReviewView() && m.currentReviewView().inspect().sim))`, 'the simulation 3D', 60000);
    else await waitFor(`document.querySelectorAll('#review-2d-canvas path').length > 0`, `the ${view} drawing`, 60000);
  }
  if (view === '3d') { await clickEl(top ? '#review-top' : '#review-reset'); if (zoom) await zoomOn(page, zoom, px); }
  await painted(page);
  const clip = await evalJs(`(() => { const r = document.getElementById('review-stage').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: ${scale} }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  const out = path.join(EVIDENCE, file);
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  console.log('screenshot ' + out);
  return out;
}

/** A DRAWN plan in the page (the Design stage's sketch replaced): `shapes` (page code with poly(name, pts) and st), `records` (the v2 plan, page code with loopOf / lf),
 *  `after` (page code run after the load). */
export async function drawPlan(page, plan) {
  await page.openStage('design');
  await page.waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
  return page.evalJs(`(async () => {
    const st = window.__designController.state;
    for (const k of [...st.joints.keys()]) st.joints.delete(k);
    st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
    const poly = (n, pts) => { pts.forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y })); pts.forEach((_, i) => st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % pts.length)] })); };
    ${plan.shapes}
    st.saveState('1076 drawing');
    const lf = await import('/packages/core/loop-finder.js');
    const cp = await import('/tests/helpers/plan-v2.js');
    cp.V2_PLAN.clear();
    const loopOf = (p) => lf.findLoops(st).find((l) => l.edges.every((e) => e.startsWith(p)));
    cp.V2_PLAN.use(st).load(${plan.records});
    ${plan.after || ''}
  })()`);
}
/** The Export step with the Simulate panel open and the 3D built (a drawn plan's). */
export async function openSimPanel(page) {
  const { evalJs, waitFor, clickEl, openStage } = page;
  await openStage('review');
  await waitFor(`!document.getElementById('sim-preview-all').disabled`, 'the Simulate card ready', 120000);
  if (await evalJs(`document.getElementById('review-sim').hidden`)) await clickEl('#review-sim-toggle');
  await waitFor(`import('/apps/shaper/src/main.js').then((m) => !!(m.currentReviewView() && m.currentReviewView().lastBuild))`, 'the 3D built', 120000);
}

/** One part's run, shot: Open STL, the plan, Preview all, then for each frame [file suffix, fraction of the run | 'mid-rough' | 'mid-contour', options] a shot named
 *  <name>-<suffix>.png. Returns { sim (the run), labels: { suffix: label } }. */
export async function partShots(page, { name, tris, rough, contour = {}, frames }) {
  console.log(await openPart(page, tris, name));
  await setPlan(page, rough, contour);
  const s = await simulate(page);
  const labels = {};
  for (const [suffix, when, opts = {}] of frames) {
    const op = when === 'mid-rough' ? s.run[0] : when === 'mid-contour' ? s.run[s.run.length - 1] : null;
    const f = op ? (op.t0 + op.t1) / 2 / s.total : when;
    labels[suffix] = (await at(page, f)).label;
    console.log(`${name} ${suffix} (${(f * 100).toFixed(1)} %): "${labels[suffix]}"`);
    await shoot(page, `${name}-${suffix}.png`, opts);
  }
  return { sim: s, labels };
}
