// tests/review-truth-1146-live.test.js — TASK 1146 (BUG-921): the 3D Review in the REAL app draws the carved grid as its CELLS (apps/shaper/src/review-heightfield.js):
// headless Chrome, software WebGL.
//  1. the build: the view shows the board beyond the grid (meshes top / bottom / side) and the grid itself (the 'heightfield', its cells = the build's cells).
//  2. HEIGHTS, read off the picture (Top view, the pixels the canvas draws): a pocket's floor reads darker than the uncut top (the depth shade, the floor's tone);
//     the grid's uncut top and the board's top beyond the grid read the same (one face, the column top at the board's top); no column stands where the
//     through hole is (the drafting grid's paper shows through).
//  3. the look: Plywood vs Solid colour changes the drawn picture (the height field reads the look's materials).
//  (round 6) one Review canvas (BUG-922: mounted twice); no ray misses (isolated dark pixels) on the Solid look.
//  (advisor round 3) the part's grid is carved in the background: the paths worker answered its 'carve' job.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { REVIEW_BUILT, REVIEW_BUILD } from './helpers/review-built.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ok', m); };

await (async () => {
  const cdp = await launchBrowser({ tag: '1146', width: 1200, height: 800, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (!cdp) { console.log('skipped: no headless browser binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  try {
    const mouse = async (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: (buttons || type === 'mouseReleased') ? 'left' : 'none', buttons, clickCount: (buttons || type === 'mouseReleased') ? 1 : 0 });
    const clickEl = async (sel) => {
      const c = await evalJs(`(() => { const e = document.querySelector('${sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`);
      assert(c, sel + ' not found');
      await mouse('mouseMoved', c.x, c.y); await mouse('mousePressed', c.x, c.y, 1); await mouse('mouseReleased', c.x, c.y); await sleep(200);
    };
    const openMode = async (mode) => {
      for (let i = 0; i < 5; i++) {
        await clickEl(`.sk-header-tab[data-tab="${mode}"]`); await sleep(300);
        if (await evalJs(`document.querySelector('.sk-header-tab.active').dataset.tab`) === mode) return;
      }
      assert.fail('could not open the ' + mode + ' tab');
    };
    await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 8000);
    await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="design"]')`, 'shaper app ready');
    await openMode('design');
    await waitForApp('design-canvas');
    await waitFor('!!(window.__designController && window.__designController.state)', 'design controller ready');
    // A: a 40 x 30 pocket 8 deep (1/4 in ball nose); H: a 10 x 10 hole cut Inside through (1/8 in end mill)
    await evalJs(`(() => {
      const st = window.__designController.state;
      for (const k of [...st.joints.keys()]) st.joints.delete(k);
      st.shapes.length = 0; st.constraints.length = 0;
      const rect = (p, x, y, w, h) => { const n = [p+'a', p+'b', p+'c', p+'d']; [[0,0],[w,0],[w,h],[0,h]].forEach(([dx,dy], i) => st.joints.set(n[i], { x: x+dx, y: y+dy })); [0,1,2,3].forEach((i) => st.shapes.push({ id: p+'s'+i, type: 'line', joints: [n[i], n[(i+1)%4]] })); };
      rect('A', 0, 0, 40, 30); rect('H', 60, 10, 10, 10);
    })()`);
    await openMode('prepare');
    await waitFor(`document.querySelectorAll('#prepare-canvas .sk-edge').length >= 8`, 'Prepare shows the seeded geometry');
    await evalJs(`(async () => {
      const plan = await import('/tests/helpers/plan-v2.js');
      const { findLoops } = await import('#core/loop-finder.js');
      const { loopPolygon } = await import('#core/loop-geometry.js');
      const stt = window.__designController.state;
      const loops = findLoops(stt).map((l) => ({ ...l, polygon: loopPolygon(l, stt, new Map(stt.shapes.map((sh) => [sh.id, sh]))) }));
      const minX = (l) => Math.min(...l.polygon.map((p) => p.x));
      const A = loops.find((l) => Math.abs(minX(l) - 0) < 1e-6), H = loops.find((l) => Math.abs(minX(l) - 60) < 1e-6);
      plan.V2_PLAN.set(plan.keyOf('loop', A.id), { cutType: 'pocket', cutDepth: 8, cutOffset: 0, toolDia: 6.35, cutterShape: 'ballnose' });
      plan.V2_PLAN.set(plan.keyOf('loop', H.id), { cutType: 'interior', cutDepth: 19.05, cutOffset: 0, toolDia: 3.175 });
    })()`);
    await openMode('review');
    await waitFor(REVIEW_BUILT, 'the Review built', 20000);
    const build = await evalJs(REVIEW_BUILD);
    const ins = await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().inspect())`);
    console.log('build', JSON.stringify({ triangles: build.triangles, cells: build.cells, ms: Math.round(build.ms) }), 'meshes', ins.meshes.map((x) => x.name).join(','), 'heightField', JSON.stringify(ins.heightField));
    // BUG-922 (round 6): ONE Review view: the refreshes that opened it (the stage's, the Simulation card's) mounted it twice: two WebGL canvases, the first never drawn
    const canvases = await evalJs(`document.querySelectorAll('#review-canvas-host canvas').length`);
    ok(canvases === 1, `the Review is mounted once: one canvas in #review-canvas-host (${canvases})`);
    ok(ins.meshes.some((x) => x.name === 'heightfield') && !ins.meshes.some((x) => x.name === 'floor' || x.name === 'wall'), 'the grid is drawn as its cells (the height field), no floor / wall mesh');
    ok(ins.heightField && ins.heightField.cells[0] * ins.heightField.cells[1] === build.cells && build.cells > 1000, `the height field holds the build's cells (${ins.heightField.cells.join(' x ')} = ${build.cells})`);
    // advisor round 3: the part was carved in the BACKGROUND (the paths worker's 'carve' job), the page never waited on it
    const ps = await evalJs(`import('/apps/shaper/src/op-paths.js').then((m) => m.pathsState())`);
    const carved = ps.outcomes.filter((o) => o.kind === 'carve' && o.outcome === 'ok');
    ok(ps.port === 'worker' && carved.length >= 1 && carved[carved.length - 1].cells === build.cells && build.carving === false, `the part was carved by the paths worker (${carved.length} carve${carved.length === 1 ? '' : 's'}, the last ${carved.length ? carved[carved.length - 1].ms : '-'} ms, ${build.cells} cells)`);

    // the pixels the canvas draws at world points (Top view): drawn and read in one task (the drawing buffer is not kept)
    const pixels = (view, pts) => evalJs(`(async () => {
      const m = await import('/apps/shaper/src/main.js'), v = m.currentReviewView();
      v.${view}();
      const c = document.querySelector('#review-canvas-host canvas'), k = c.width / c.clientWidth;
      const cv = document.createElement('canvas'); cv.width = c.width; cv.height = c.height; const g = cv.getContext('2d'); g.drawImage(c, 0, 0);
      return ${JSON.stringify(pts)}.map((p) => { const s = v.screenOf(p); return Array.from(g.getImageData(Math.round(s.x * k), Math.round(s.y * k), 1, 1).data.slice(0, 3)); });
    })()`);
    await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().setLook({ id: 'solid' }))`);
    await sleep(300);
    // world [x, height, sketch y]: the pocket's floor middle (20, 15) at -8, the grid's uncut top near the pocket (20, 33), the board's top far out (20, 150: beyond
    // the grid), the hole's middle (65, 15)
    const [floorPx, gridTopPx, boardTopPx, holePx] = await pixels('top', [[20, -8, 15], [20, 0, 33], [20, 0, 150], [65, -19.05, 15]]);
    console.log('pixels: floor', floorPx, 'grid top', gridTopPx, 'board top', boardTopPx, 'hole', holePx);
    const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    ok(lum(floorPx) < lum(gridTopPx) - 10, `the pocket's floor reads darker than the uncut top (${lum(floorPx).toFixed(0)} < ${lum(gridTopPx).toFixed(0)})`);
    ok(Math.max(...gridTopPx.map((v, i) => Math.abs(v - boardTopPx[i]))) <= 6, `the grid's uncut cells and the board's top beyond the grid read the same (${gridTopPx} vs ${boardTopPx})`);
    const bg = await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().inspect().background)`);
    const bgRgb = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    ok(Math.max(...holePx.map((v, i) => Math.abs(v - bgRgb[i]))) <= 40 && Math.abs(lum(holePx) - lum(gridTopPx)) > 10, `the through hole shows no wood (${holePx} ~ the paper ${bgRgb})`);

    // a low side view: the drawn picture (Reset, then the view lowered by a real drag) changes with the cut: the wood is drawn in depth
    const shot = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
    await clickEl('#review-reset'); await sleep(300);
    const a = await shot();
    // advisor round 6: NO RAY MISSES inside the carved field: on the Solid look (no texture) at the 3/4 view and from the top, no pixel
    // darker than all 8 of its neighbours by more than 40 (a ray that slipped between two triangles meets a wall below them: a dark dot)
    const misses = await evalJs(`(async () => {
      const m = await import('/apps/shaper/src/main.js'), v = m.currentReviewView(), out = [];
      for (const view of ['reset', 'top']) {
        v[view]();
        const c = document.querySelector('#review-canvas-host canvas'), cv = document.createElement('canvas'); cv.width = c.width; cv.height = c.height;
        const g = cv.getContext('2d'); g.drawImage(c, 0, 0);
        const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data, L = (x, y) => { const q = 4 * (y * W + x); return 0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]; };
        let n = 0; const at = [];
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const l = L(x, y); let lo = Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) lo = Math.min(lo, L(x + a, y + b)); if (lo - l > 40) { n++; if (at.length < 8) at.push([x, y]); } }
        out.push({ view, n, at, crop: at.length ? (() => { const [x0, y0] = at[0], r = []; for (let y = y0 - 3; y <= y0 + 3; y++) r.push(Array.from({ length: 7 }, (_, k) => Math.round(L(Math.min(W - 1, Math.max(0, x0 - 3 + k)), Math.min(H - 1, Math.max(0, y)))))); return r; })() : null });
      }
      return out;
    })()`);
    console.log('isolated dark pixels (ray misses)', JSON.stringify(misses));
    ok(misses.every((r) => r.n === 0), `no ray misses inside the carved field (isolated dark pixels: ${misses.map((r) => r.view + ' ' + r.n).join(', ')})`);
    await clickEl('#review-reset'); await sleep(300);
    if (process.env.EVIDENCE_DIR) fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, 'review-truth-1146-live-reset.png'), Buffer.from(a, 'base64')); // (evidence, when asked)
    await evalJs(`import('/apps/shaper/src/main.js').then((m) => m.currentReviewView().setLook({ id: 'plywood' }))`); await sleep(500);
    const b = await shot();
    ok(a !== b, 'the look changes the drawn wood (the height field reads the look\'s materials)');
    console.log(`review-truth-1146-live: ok (${checks} checks)`);
  } finally {
    await cdp.close();
  }
})();
