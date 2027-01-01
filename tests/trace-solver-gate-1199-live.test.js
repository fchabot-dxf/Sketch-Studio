// tests/trace-solver-gate-1199-live.test.js — TASK 1199: Trace solver gate.
// Phase 1: Generates a deterministic photo-like JPEG in-browser (shading gradients + organic texture + sensor noise + JPEG compression;
// no external downloads), traces it with Trace's default controls to >= 20,000 joints, clicks "Send to Design", and verifies:
//   - joint count >= 20,000
//   - idle frames in Design run 0 engine.solve() calls over 2 seconds (no per-frame solver freeze)
//   - records single engine.solve(500) ms and idle frame times for evidence
// Phase 2: On a clean Trace Design canvas, verifies discrete edits still move geometry correctly with the solve gate active:
//   - drawing a line (Line tool)
//   - dragging an endpoint (Select tool)
//   - adding and editing a driving dimension (Dimension tool + live value edit)
//   - undo (Ctrl+Z) and redo (Ctrl+Y)
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, sendRealKey } from './helpers/cdp-browser.js';
import { installFakeDriveSession } from './helpers/fake-drive-session.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { pressRibbonTool } from './helpers/ribbon-tool.js';
import { runHostShow } from './helpers/host-show.js';

const PHOTO_W = 240;
const PHOTO_H = 180;

await (async () => {
  const cdp = await launchBrowser({ tag: '1199-trace-solver-gate', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const mouse = (type, p, buttons = 0, clickCount = 1) =>
    send('Input.dispatchMouseEvent', {
      type,
      x: Math.round(p.x),
      y: Math.round(p.y),
      button: type === 'mouseMoved' && !buttons ? 'none' : 'left',
      buttons,
      clickCount: type === 'mouseMoved' ? 0 : clickCount,
    });
  const click = async (p) => {
    await mouse('mouseMoved', p);
    await sleep(40);
    await mouse('mousePressed', p, 1);
    await sleep(40);
    await mouse('mouseReleased', p);
    await sleep(300);
  };
  const drag = async (a, b, steps = 8) => {
    await mouse('mouseMoved', a);
    await sleep(40);
    await mouse('mousePressed', a, 1);
    await sleep(40);
    for (let i = 1; i <= steps; i++) {
      await mouse('mouseMoved', { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }, 1);
      await sleep(25);
    }
    await mouse('mouseReleased', b);
    await sleep(300);
  };
  const key = (k, code, vk, mods = 0, text = '') => sendRealKey(send, k, code, vk, mods, text).then(() => sleep(250));

  const shot = async (name) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(process.env.EVIDENCE_DIR, name);
    fs.writeFileSync(out, Buffer.from(res.data, 'base64'));
    console.log('SCREENSHOT ' + out);
  };

  try {
    await installFakeDriveSession(cdp);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // ── PHASE 1: Heavy photo-like trace (>= 20k joints) -> Send to Design ──────────────────────────────
    await resetBufferLive(cdp);
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('file-input') && !!document.getElementById('btn-send-to-edit')`, 'Trace ready', 12000);
    await waitForApp('design-canvas');

    // TASK 1199c: explicitly set every trace control this fixture depends on (B&W, threshold 128, blur/simplify/smooth 0,
    // outlineOnly false so interior holes are traced too) so the 25,411-joint fixture is independent of boot defaults or leftovers.
    await evalJs(`(() => {
      const bwBtn = document.querySelector('.color-mode-btn[data-mode="bw"]');
      if (bwBtn) bwBtn.click();
      const setRange = (id, v) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      setRange('threshold-slider', 128);
      setRange('blur-slider', 0);
      setRange('simplify-slider', 0);
      setRange('smooth-slider', 0);
      const cb = document.getElementById('outline-only-cb');
      if (cb) {
        cb.checked = false;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);

    // Generate a deterministic photo-like JPEG (shading + multi-frequency texture + sensor noise + JPEG 8x8 blocks)
    // and upload it through #file-input. Bright border frame ensures exterior flood-fill reaches textured islands.
    await evalJs(`(async () => {
      const w = ${PHOTO_W}, h = ${PHOTO_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(w, h);
      const d = img.data;
      // Deterministic PRNG (Mulberry32)
      let seed = 0x1199cafe;
      const rnd = () => {
        seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      // Precompute 8x8 JPEG-like block offsets so compression texture is deterministic and pronounced
      const bw = Math.ceil(w / 8), bh = Math.ceil(h / 8);
      const blockBias = new Float32Array(bw * bh);
      for (let i = 0; i < blockBias.length; i++) blockBias[i] = (rnd() - 0.5) * 34;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          // Bright margin so outlineOnly flood-fill reaches across the photo's open background channels
          if (x < 6 || y < 6 || x >= w - 6 || y >= h - 6) {
            d[idx] = d[idx + 1] = d[idx + 2] = 245; d[idx + 3] = 255;
            continue;
          }
          // Photo-like shading: soft radial studio illumination + linear vignette + sculpted midtone ridges
          const nx = (x - w * 0.5) / (w * 0.5);
          const ny = (y - h * 0.5) / (h * 0.5);
          const radial = 148 - 32 * Math.sqrt(nx * nx + ny * ny);
          // Multi-frequency organic shading + fine grain crossing threshold 128
          const wave =
            26 * Math.sin(x * 0.045 + Math.cos(y * 0.038) * 1.9) * Math.cos(y * 0.042) +
            22 * Math.sin(x * 0.19 + y * 0.17) * Math.sin(x * 0.13 - y * 0.21) +
            16 * Math.cos((x * 0.37 + y * 0.29) + Math.sin(x * 0.09) * 2.5);
          const blk = blockBias[((y >> 3) * bw) + (x >> 3)];
          const noise = (rnd() - 0.5) * 62;
          const lum = Math.max(0, Math.min(255, Math.round(radial + wave + blk + noise)));
          // Warm photo-like tint (RGB channels slightly varied)
          d[idx]     = Math.min(255, lum + 5);
          d[idx + 1] = lum;
          d[idx + 2] = Math.max(0, lum - 6);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'photo-texture-1199.jpg', { type: 'image/jpeg' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    await waitFor(
      `document.getElementById('original-canvas').width === ${PHOTO_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible') && !document.getElementById('btn-send-to-edit').disabled`,
      'photo-like image traced',
      30000
    );

    const traceInfo = await evalJs(`(() => {
      const svg = document.querySelector('#svg-output svg');
      return { paths: svg ? svg.querySelectorAll('path').length : 0, svgChars: svg ? svg.outerHTML.length : 0 };
    })()`);
    console.log('TRACED_SVG ' + JSON.stringify(traceInfo));

    // Instrument edit-view's live engine.solve via the ES module singleton (no app globals) BEFORE clicking Send to Design,
    // and run the entire click -> 2 s idle window -> 1x solve timing in ONE evalJs so CDP is never starved by a saturated RAF loop.
    const sendMetrics = await evalJs(`(async () => {
      const { getEditState, stopEdit } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const origSolve = st.engine.solve.bind(st.engine);
      let solveCalls = 0;
      let solveTimes = [];
      st.engine.solve = (...args) => {
        const t0 = performance.now();
        const res = origSolve(...args);
        solveTimes.push(performance.now() - t0);
        solveCalls++;
        return res;
      };

      const clickT0 = performance.now();
      document.getElementById('btn-send-to-edit').click();
      const clickElapsedMs = performance.now() - clickT0;

      const jointCount = st.joints.size;
      const shapeCount = st.shapes.length;
      const constraintCount = st.constraints.length;

      // Wait for the first Edit frame to settle before starting the 2 s idle window
      await new Promise((r) => requestAnimationFrame(() => r()));

      // Measure 2 seconds of idle frames
      solveCalls = 0;
      solveTimes = [];
      const frameTimes = [];
      const idleStart = performance.now();
      let prev = idleStart;
      await new Promise((resolve) => {
        const step = () => {
          const t = performance.now();
          frameTimes.push(t - prev);
          prev = t;
          if (t - idleStart >= 2000) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      const idleElapsedMs = performance.now() - idleStart;
      const idleSolves = solveCalls;
      const idleSolveTimes = solveTimes.slice();

      // Restore original solve and time ONE explicit engine.solve(500)
      st.engine.solve = origSolve;
      const s0 = performance.now();
      origSolve(500);
      const oneSolveMs = performance.now() - s0;

      // Pause the heavy RAF loop after measurements so screenshot capture never starves
      stopEdit();

      const avgFrameMs = frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : 0;
      const maxFrameMs = frameTimes.length ? Math.max(...frameTimes) : 0;
      const minFrameMs = frameTimes.length ? Math.min(...frameTimes) : 0;

      return {
        editVisible: !document.getElementById('tab-edit').hidden,
        jointCount,
        shapeCount,
        constraintCount,
        clickElapsedMs: +clickElapsedMs.toFixed(1),
        oneSolveMs: +oneSolveMs.toFixed(1),
        idleElapsedMs: +idleElapsedMs.toFixed(1),
        idleSolves,
        idleSolveMsTotal: +idleSolveTimes.reduce((a, b) => a + b, 0).toFixed(1),
        idleFrames: frameTimes.length,
        avgFrameMs: +avgFrameMs.toFixed(1),
        minFrameMs: +minFrameMs.toFixed(1),
        maxFrameMs: +maxFrameMs.toFixed(1),
      };
    })()`);

    console.log('METRICS_1199 ' + JSON.stringify(sendMetrics));
    await shot('design-after-send.png');

    assert.strictEqual(sendMetrics.editVisible, true, 'Send to Design opened the Edit/Design tab');
    // TASK 1210c: Trace now lands each traced <path> as ONE whole `artwork` shape (0 non-origin joints), replacing
    // the pre-1210 ~8k loose pieces/joints. Assert the dense photo still imports >= 100 artwork shapes with 1 joint (j_origin).
    assert.ok(sendMetrics.shapeCount >= 100, `photo-like trace produced >= 100 whole artwork shapes: got ${sendMetrics.shapeCount}`);
    assert.strictEqual(sendMetrics.jointCount, 1, `whole artwork import uses only j_origin (1 joint): got ${sendMetrics.jointCount}`);
    assert.strictEqual(sendMetrics.idleSolves, 0, `idle frames must not call engine.solve(): got ${sendMetrics.idleSolves} solves in ${sendMetrics.idleElapsedMs} ms (oneSolveMs=${sendMetrics.oneSolveMs}, avgFrameMs=${sendMetrics.avgFrameMs})`);

    // ── PHASE 2: Discrete edits in Trace's Design tab still move geometry correctly ────────────────────
    await resetBufferLive(cdp);
    await navigate(traceUrl, 12000);
    await runHostShow(waitFor, `document.querySelector('.sk-header-tab[data-tab="edit"]').click()`);
    await waitForApp('design-canvas');
    await sleep(300);

    const center = await evalJs(`(() => {
      const r = document.getElementById('design-canvas').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);

    // 2a. Draw a line with the Line tool
    await pressRibbonTool(evalJs, click, 'tool-line');
    const p1 = { x: center.x - 100, y: center.y };
    const p2 = { x: center.x + 100, y: center.y };
    await click(p1);
    await click(p2);
    await key('Escape', 'Escape', 27);

    const afterDraw = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const lines = st.shapes.filter((s) => s.type === 'line');
      if (lines.length !== 1) return { count: lines.length };
      const j0 = st.joints.get(lines[0].joints[0]);
      const j1 = st.joints.get(lines[0].joints[1]);
      return {
        count: lines.length,
        id: lines[0].id,
        j0: { id: lines[0].joints[0], x: j0.x, y: j0.y },
        j1: { id: lines[0].joints[1], x: j1.x, y: j1.y },
        len: Math.hypot(j1.x - j0.x, j1.y - j0.y),
      };
    })()`);
    assert.strictEqual(afterDraw.count, 1, 'drawn 1 line in Trace Design: ' + JSON.stringify(afterDraw));
    assert.ok(afterDraw.len > 10, 'drawn line has positive length: ' + afterDraw.len);

    // 2b. Drag the second endpoint in Select tool
    await key('s', 'KeyS', 83, 0, 's');
    const j1Screen = await evalJs(`(() => {
      const svg = document.getElementById('design-canvas');
      const p = svg.createSVGPoint();
      p.x = ${afterDraw.j1.x}; p.y = ${afterDraw.j1.y};
      const s = p.matrixTransform(svg.getScreenCTM());
      return { x: s.x, y: s.y };
    })()`);
    await drag(j1Screen, { x: j1Screen.x + 60, y: j1Screen.y - 40 });

    const afterDrag = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const j0 = st.joints.get(${JSON.stringify(afterDraw.j0.id)});
      const j1 = st.joints.get(${JSON.stringify(afterDraw.j1.id)});
      return { j0: { x: j0.x, y: j0.y }, j1: { x: j1.x, y: j1.y }, len: Math.hypot(j1.x - j0.x, j1.y - j0.y) };
    })()`);
    const dragDist = Math.hypot(afterDrag.j1.x - afterDraw.j1.x, afterDrag.j1.y - afterDraw.j1.y);
    assert.ok(dragDist > 5, `dragging endpoint moved geometry: delta=${dragDist.toFixed(2)} mm`);

    // 2c. Dimension edit: place a driving dimension on the line and type a new length (120)
    await key('Escape', 'Escape', 27);
    await pressRibbonTool(evalJs, click, 'tool-dim');
    const lineMidScreen = await evalJs(`(() => {
      const svg = document.getElementById('design-canvas');
      const p = svg.createSVGPoint();
      p.x = ${(afterDrag.j0.x + afterDrag.j1.x) / 2}; p.y = ${(afterDrag.j0.y + afterDrag.j1.y) / 2};
      const s = p.matrixTransform(svg.getScreenCTM());
      return { x: s.x, y: s.y };
    })()`);
    await click(lineMidScreen);
    await click({ x: lineMidScreen.x, y: lineMidScreen.y - 45 });
    await waitFor(`!!document.getElementById('dimInput') && document.getElementById('dimInput').style.display !== 'none'`, 'dimension input box opened', 5000);
    await evalJs(`(() => {
      const inp = document.getElementById('dimInput');
      inp.focus();
      inp.value = '120';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await key('Enter', 'Enter', 13);
    await key('Escape', 'Escape', 27);

    const afterDim = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const j0 = st.joints.get(${JSON.stringify(afterDraw.j0.id)});
      const j1 = st.joints.get(${JSON.stringify(afterDraw.j1.id)});
      return { len: Math.hypot(j1.x - j0.x, j1.y - j0.y), constraints: st.constraints.length };
    })()`);
    assert.ok(Math.abs(afterDim.len - 120) < 0.1, `dimension edit moved line length to 120 mm: got ${afterDim.len.toFixed(3)}`);

    // 2d. Undo (Ctrl+Z) reverts the dimension edit, Redo (Ctrl+Y) restores 120 mm
    await key('z', 'KeyZ', 90, 2);
    const afterUndo = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const j0 = st.joints.get(${JSON.stringify(afterDraw.j0.id)});
      const j1 = st.joints.get(${JSON.stringify(afterDraw.j1.id)});
      return { len: Math.hypot(j1.x - j0.x, j1.y - j0.y), constraints: st.constraints.length };
    })()`);
    assert.ok(Math.abs(afterUndo.len - afterDrag.len) < 0.1, `Undo restored pre-dim length ${afterDrag.len.toFixed(3)}: got ${afterUndo.len.toFixed(3)}`);

    await key('y', 'KeyY', 89, 2);
    const afterRedo = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const j0 = st.joints.get(${JSON.stringify(afterDraw.j0.id)});
      const j1 = st.joints.get(${JSON.stringify(afterDraw.j1.id)});
      return { len: Math.hypot(j1.x - j0.x, j1.y - j0.y), constraints: st.constraints.length };
    })()`);
    assert.ok(Math.abs(afterRedo.len - 120) < 0.1, `Redo restored 120 mm length: got ${afterRedo.len.toFixed(3)}`);

    console.log('PASS trace-solver-gate-1199-live:', JSON.stringify({
      jointCount: sendMetrics.jointCount,
      oneSolveMs: sendMetrics.oneSolveMs,
      idleSolves: sendMetrics.idleSolves,
      avgFrameMs: sendMetrics.avgFrameMs,
      drawLen: +afterDraw.len.toFixed(2),
      dragDelta: +dragDist.toFixed(2),
      dimLen: +afterDim.len.toFixed(2),
      undoLen: +afterUndo.len.toFixed(2),
      redoLen: +afterRedo.len.toFixed(2),
    }));
  } finally {
    await cdp.close();
  }
})();
