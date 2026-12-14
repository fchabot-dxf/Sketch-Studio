// tests/paths3d-1176-live.test.js — TASK 1176 (owner 2026-12-14): the Simulation stage's 3D view, "Show paths" (apps/shaper/src/review-paths3d.js), in the real Shaper page:
// desktop 1280 x 800 mouse, then phone 390 x 844 touch (each phase its own browser and its own fresh profile: tests/helpers/cdp-browser.js makes one per launch, so the
// desktop phase's design is never in the phone's). A plate (Outside, 18 mm) with a Raster Pocket (4 mm) in it, as the page plans them (plan-v2.js):
//   1. the toggle is a box of the Export stage's settings beside the Material (the footer; its fold card on a phone), OFF at first: no path lines in the scene; hidden
//      in the 2D / Paths views
//   2. on: the scene holds the lines, one LineSegments per operation (its CUT_TYPES passColor), vertex counts > 0, drawn with the depth test off (seen on the carved wood)
//   3. off: hidden (the lines kept, not rebuilt); on again: the same geometry (no rebuild for the same plan)
//   4. a reload: the choice is remembered (the box ticked, the lines drawn on the rebuilt board)
// Screenshots: .evidence/1176/paths-<off|on>-<desktop|phone>.png (the 3D view, cropped / zoomed).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { openPocketPage } from './helpers/pocket-live.js';
import { sleep } from './helpers/cdp-browser.js';
import { REVIEW_BUILT } from './helpers/review-built.js';
import { showExportSettings } from './helpers/export-actions.js'; // the footer's Export settings (folded into one button on a phone)

const EVIDENCE = path.resolve('.evidence/1176');
const PASS_COLORS = { exterior: '#e11d48', pocket: '#16a34a' }; // shaper.js CUT_TYPES passColor (asserted against the module below)

async function phase(phone) {
  const D = phone ? 'phone' : 'desktop';
  const t = await openPocketPage({ tag: '1176-' + D, phone, evidenceDir: EVIDENCE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (!t) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { evalJs, waitFor, clickEl, openMode, setUnit, shot, send } = t;
  // a legible shot of the PART in the 3D view: the plate's box (its top and its 18 mm depth) projected (review-view.js screenOf), cropped and zoomed
  // the wheel over the part (it is at the board's centre: the view's target), as a user zooms, until the part is ~60 % of the view's width
  const zoomOnPart = async () => {
    for (let i = 0; i < 25; i++) {
      const g = await evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(), c = document.getElementById('review-canvas-host').getBoundingClientRect();
        const a = v.screenOf([0, 0, 50]), b = v.screenOf([160, 0, 50]), o = v.screenOf([80, 0, 50]); return { w: Math.abs(b.x - a.x), cw: c.width, x: Math.round(c.left + o.x), y: Math.round(c.top + o.y) }; })`);
      if (g.w >= 0.6 * g.cw) break;
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: g.x, y: g.y, deltaX: 0, deltaY: -100 });
      await sleep(60);
    }
    await sleep(300);
  };
  const shotPart = async (name) => {
    const clip = await evalJs(`import('/apps/shaper/src/main.js').then((m) => { const v = m.currentReviewView(), c = document.getElementById('review-canvas-host').getBoundingClientRect();
      const pts = []; for (const x of [-10, 170]) for (const z of [-10, 110]) for (const y of [0, -18]) pts.push(v.screenOf([x, y, z]));
      const x0 = Math.max(c.left, c.left + Math.min(...pts.map((p) => p.x))), y0 = Math.max(c.top, c.top + Math.min(...pts.map((p) => p.y)));
      const x1 = Math.min(c.right, c.left + Math.max(...pts.map((p) => p.x))), y1 = Math.min(c.bottom, c.top + Math.max(...pts.map((p) => p.y)));
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, scale: Math.max(1, Math.min(3, 900 / (x1 - x0))) }; })`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(EVIDENCE, name), Buffer.from(data, 'base64'));
    console.log('screenshot ' + path.join(EVIDENCE, name), JSON.stringify(clip));
  };
  const ok = (c, m) => assert.ok(c, `${D}: ${m}`);
  const paths = () => evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView() && m.currentReviewView().inspectPaths())`);
  const pressed = () => evalJs(`document.getElementById('review-paths3d').checked`);
  // the box pressed as a user does: the footer's settings shown (a phone: its fold card opened), the box, the fold closed again (the view in sight)
  const toggle = async () => {
    const opened = await showExportSettings({ evalJs, waitFor }, clickEl);
    await clickEl('#review-paths3d');
    if (opened) { await clickEl('#btn-footer-controls'); await waitFor(`document.getElementById('btn-footer-controls').getAttribute('aria-expanded') === 'false'`, 'the fold card closes'); }
  };
  const stage = phone ? null : '#review-stage';
  try {
    await setUnit('mm');
    await openMode('design');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    await evalJs(`(async () => {
      const st = window.__designController.state;
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0; st.profiles.length = 0;
      const poly = (n, pts) => { pts.forEach(([x, y], i) => st.joints.set(n + 'j' + i, { x, y })); pts.forEach((_, i) => st.shapes.push({ id: n + 's' + i, type: 'line', joints: [n + 'j' + i, n + 'j' + ((i + 1) % pts.length)] })); };
      poly('P', [[0, 0], [160, 0], [160, 100], [0, 100]]);
      poly('Q', [[30, 25], [130, 25], [130, 75], [30, 75]]);
      st.saveState('1176 drawing');
      const lf = await import('/packages/core/loop-finder.js');
      const cp = await import('/tests/helpers/plan-v2.js');
      cp.V2_PLAN.clear();
      const loopOf = (p) => lf.findLoops(st).find((l) => l.edges.every((e) => e.startsWith(p)));
      const B = { cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill' };
      cp.V2_PLAN.use(st).load([
        ['loop:' + loopOf('P').id, { ...B, cutType: 'exterior', cutDepth: 18 }],
        ['loop:' + loopOf('Q').id, { ...B, cutType: 'pocket', cutDepth: 4, clearing: 'raster', stepover: 40, finishAllowance: 0.5, rasterAngle: 0 }],
      ]);
    })()`);
    ok(await evalJs(`localStorage.getItem('shaper-review-paths')`) === null, 'no stored choice at first');
    await evalJs(`localStorage.setItem('shaper-review-view', '3d')`);
    await openMode('review');
    await waitFor(`!document.getElementById('view-review').hidden`, 'the Export step');
    await waitFor(REVIEW_BUILT, 'the 3D built', 60000);
    await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().top())`); // straight down: the passes read as the Paths view's
    await sleep(300);

    // 1. the toggle: a box beside the Material, OFF at first, nothing drawn
    const opened = await showExportSettings({ evalJs, waitFor }, clickEl);
    const geo = await evalJs(`(() => { const b = document.getElementById('review-paths3d'), row = document.getElementById('review-paths3d-row'), r = row.getBoundingClientRect(), look = document.getElementById('review-look').getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { text: row.textContent.trim(), type: b.type, inSettings: row.parentElement.id, afterLook: row.previousElementSibling ? row.previousElementSibling.id : null, hidden: row.hidden, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), lookTop: Math.round(look.top), top: Math.round(r.top), onTop: !!hit && row.contains(hit), vw: innerWidth }; })()`);
    console.log(D, 'toggle', JSON.stringify(geo));
    ok(geo.text === 'Show paths' && geo.type === 'checkbox' && geo.inSettings === 'review-settings' && geo.afterLook === 'review-look' && !geo.hidden, `"Show paths": a box of the Export settings, after the Material: ${JSON.stringify(geo)}`);
    ok(geo.right <= geo.vw && geo.onTop && (!phone || geo.h >= 44), `on screen, not covered${phone ? ', a 44 px row' : ''}: ${JSON.stringify(geo)}`);
    if (opened) await shot(`paths-toggle-${D}.png`, null, 1);
    if (opened) { await clickEl('#btn-footer-controls'); await waitFor(`document.getElementById('btn-footer-controls').getAttribute('aria-expanded') === 'false'`, 'the fold card closes'); }
    else await shot(`paths-toggle-${D}.png`, ['#review-settings'], 2);
    ok(await pressed() === false, 'OFF at first (unticked)');
    let p = await paths();
    ok(p && !p.shown && p.vertices === 0, `no path lines in the scene: ${JSON.stringify(p)}`);
    await shot(`paths-off-${D}-screen.png`, stage, 1);
    await zoomOnPart();
    await shotPart(`paths-off-${D}.png`);

    // 2. on: the lines in the scene
    await toggle();
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const p = m.currentReviewView().inspectPaths(); return p.shown && p.vertices > 0; })`, 'the path lines drawn', 30000);
    p = await paths();
    console.log(D, 'on', JSON.stringify({ ...p, sig: undefined }));
    ok(await pressed() === true, 'the box ticked');
    ok(await evalJs(`localStorage.getItem('shaper-review-paths')`) === 'on', 'the choice stored (shaper-review-paths)');
    const colors = await evalJs(`Promise.all([import('/apps/shaper/src/shaper.js'), import('/apps/shaper/src/operations-store.js')]).then(([s, o]) => o.storeOps().map((op) => [op.id, s.cutTypeById(op.type).passColor]))`);
    ok(p.ops.length === 2 && p.ops.every((o) => o.vertices > 0 && o.vertices % 2 === 0 && o.depthTest === false), `two LineSegments (one per operation), each with segments, depth test off: ${JSON.stringify(p.ops)}`);
    for (const [id, c] of colors) ok(p.ops.some((o) => o.op === id && o.color === c), `operation ${id}: its passColor ${c}`);
    ok(colors.map(([, c]) => c).sort().join() === Object.values(PASS_COLORS).sort().join(), `the Outside and the Pocket colours: ${JSON.stringify(colors)}`);
    ok(p.vertices === p.ops.reduce((n, o) => n + o.vertices, 0), 'the scene\'s vertices = the operations\'');
    const built = { sig: p.sig, vertices: p.vertices, ms: p.buildMs };
    console.log(D, `build ${p.buildMs.toFixed(1)} ms for ${p.vertices} vertices`);
    await sleep(300);
    await shot(`paths-on-${D}-screen.png`, stage, 1);
    await shotPart(`paths-on-${D}.png`);
    await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().reset())`); // the 3/4 view: the passes at their depth in the wood
    await zoomOnPart();
    await shotPart(`paths-on-angle-${D}.png`);

    // 3. off: hidden, kept; on again: the same lines (no rebuild)
    await toggle();
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => !m.currentReviewView().inspectPaths().shown)`, 'the lines hidden');
    p = await paths();
    ok(await pressed() === false && !p.shown && p.vertices === built.vertices, `off: hidden (kept: ${p.vertices} vertices)`);
    ok(await evalJs(`localStorage.getItem('shaper-review-paths')`) === 'off', 'the choice stored off');
    await toggle();
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().inspectPaths().shown)`, 'the lines shown again');
    p = await paths();
    ok(p.vertices === built.vertices && p.sig === built.sig && p.buildMs === built.ms, 'on again: the same lines, not rebuilt (same plan signature)');
    if (!phone) { // hidden in the flat views (2D / Paths draw the file, not the board)
      await clickEl('#review-view-2d');
      ok(await evalJs(`document.getElementById('review-paths3d-row').hidden`), 'hidden in the 2D view');
      await clickEl('#review-view-3d');
      await waitFor(REVIEW_BUILT, 'the 3D again', 60000);
      ok(!(await evalJs(`document.getElementById('review-paths3d-row').hidden`)), 'shown again in 3D');
    }

    // 4. a reload: the choice remembered
    await evalJs(`location.reload()`);
    await sleep(2500);
    await waitFor(`!!document.getElementById('review-paths3d') && !document.getElementById('view-review').hidden`, 'reloaded on the Export step', 30000);
    ok(await pressed() === true, 'after a reload: the box ticked (remembered)');
    await waitFor(REVIEW_BUILT, 'the 3D built after the reload', 60000);
    await waitFor(`import('/apps/shaper/src/main.js').then((m) => { const p = m.currentReviewView().inspectPaths(); return p.shown && p.vertices > 0; })`, 'the path lines drawn after the reload', 30000);
    p = await paths();
    ok(p.vertices === built.vertices && p.ops.length === 2, `after a reload: the same lines drawn (${p.vertices} vertices)`);
    console.log(`paths3d-1176-live ${D}: ok`);
  } finally {
    await evalJs(`localStorage.removeItem('shaper-review-paths')`).catch((e) => console.warn('clear the choice:', e.message));
    await t.close();
  }
}

await phase(false);
await phase(true);
