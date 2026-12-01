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
  await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, 'the drawer opens'); await sleep(300);
  const chooser = once('Page.fileChooserOpened');
  await clickEl('[data-action="open-stl"]');
  const ch = await Promise.race([chooser, sleep(5000).then(() => null)]);
  assert.ok(ch, `${name}: the file chooser opened`);
  await send('DOM.setFileInputFiles', { files: [file], backendNodeId: ch.backendNodeId });
  await waitFor(`!document.getElementById('view-prepare').hidden && document.getElementById('prepare-notice').textContent.includes(': a relief, ')`, `${name}: the import notice`, 120000);
  return evalJs(`document.getElementById('prepare-notice').textContent`);
}

export async function setPlan(page, rough = {}, contour = {}) {
  return page.evalJs(`(async () => {
    const st = window.__designController.state;
    const cp = await import('/tests/helpers/plan-v2.js');
    cp.V2_PLAN.use(st);
    const [rk, rr] = [...cp.V2_PLAN.entries()].find(([, r]) => r.levels);
    cp.V2_PLAN.load([[rk, { ...rr, ...${JSON.stringify(rough)} }]]);
    const c = ${JSON.stringify(contour)};
    if (c) { cp.addContourV2(rk); const ck = cp.contourKeyOf(rk); cp.V2_PLAN.set(ck, { ...cp.V2_PLAN.get(ck), ...c }); }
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

export async function at(page, f) {
  await page.scrubFraction(f);
  await page.waitFor(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(); const s = v && v.inspect().sim; return !!(s && s.last); })`, 'the simulation wood', 120000);
  await sleep(1200); // the latest rebuild and the passes drawn
  return page.sim();
}

// the 3D camera wheeled in (OrbitControls dolly toward the board's centre, where the part is) until the part's box (world mm, Y down: x0, y0, x1, y1) is `px` wide on screen
async function zoomOn(page, box, px) {
  const { evalJs, send } = page;
  const width = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(); const a = v.screenOf([${box[0]}, 0, ${box[1]}]), b = v.screenOf([${box[2]}, 0, ${box[3]}]), c = v.screenOf([${box[0]}, 0, ${box[3]}]), d = v.screenOf([${box[2]}, 0, ${box[1]}]); return Math.max(a.x, b.x, c.x, d.x) - Math.min(a.x, b.x, c.x, d.x); })`);
  const centre = await evalJs(`(() => { const r = document.getElementById('review-stage').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  for (let i = 0; i < 40 && (await width()) < px; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: centre.x, y: centre.y, deltaX: 0, deltaY: -120 }); await sleep(60); }
  await sleep(500);
}

export async function shoot(page, file, { view = '3d', top = false, scale = 1, zoom = null, px = 520, passes = true } = {}) {
  const { evalJs, clickEl, send } = page;
  if (await evalJs(`document.getElementById('sim-passes').checked`) !== passes) { await evalJs(`document.getElementById('sim-passes').click()`); await sleep(800); }
  if (await evalJs(`document.getElementById('review-view-${view}').getAttribute('aria-pressed')`) !== 'true') { await clickEl(`#review-view-${view}`); await sleep(1500); }
  if (view === '3d') { await clickEl(top ? '#review-top' : '#review-reset'); await sleep(700); if (zoom) await zoomOn(page, zoom, px); }
  const clip = await evalJs(`(() => { const r = document.getElementById('review-stage').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: ${scale} }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  const out = path.join(EVIDENCE, file);
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  console.log('screenshot ' + out);
  return out;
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
