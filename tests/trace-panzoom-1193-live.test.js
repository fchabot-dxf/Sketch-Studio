// tests/trace-panzoom-1193-live.test.js — TASK 1193 Part B:
// Verifies synchronized pan & zoom on Trace's Original and Traced preview panes:
//  Phone (CDP touch emulation):
//   1. Two-finger pinch zooms both panes by the same amount (tested on Original and Traced).
//   2. Two-finger drag pans both panes together.
//   3. With Include Brush active, one-finger stroke after zooming in paints at the exact zoomed image pixel
//      (not the unzoomed centre), does not pan, and keeps zoom across re-trace; a two-finger pinch with brush active
//      zooms cleanly without painting a stray dot.
//   4. With no tool active, one-finger drag pans both panes together.
//   5. Double-tap fits both panes back to 1x centred.
//   6. Footer Recenter button (#btn-recenter-view) fits both panes back to 1x centred.
//   7. Zoom floor (1x) enforced on pinch-in.
//  Desktop (mouse):
//   8. Mouse wheel zooms around the cursor on both panes in lockstep and enforces [1x, 20x] limits.
//   9. Left-drag pans when no tool is active, and double-click fits both panes.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 800;
const IMG_H = 600;

await (async () => {
  const cdp = await launchBrowser({ tag: '1193-panzoom', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;

  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const touchEv = (type, pts) =>
    send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id, radiusX: 2, radiusY: 2, force: 1 })),
    });

  const mouseEv = (type, x, y, extra = {}) =>
    send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), ...extra });

  const uploadTestPhoto = async () => {
    await evalJs(`(async () => {
      const w = ${IMG_W}, h = ${IMG_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      // White background with subtle light-gray reference grid (lum > 128 so B&W threshold ignores it,
      // while giving crisp visual detail when zoomed in screenshots).
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dcdcdc';
      ctx.lineWidth = 2;
      for (let gx = 0; gx <= w; gx += 50) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
      for (let gy = 0; gy <= h; gy += 50) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }
      // Black landmarks in corners/quadrants; keep image center (400, 300) and (200, 150) white for brush accuracy checks.
      ctx.fillStyle = '#000000';
      // Top-left ring (outer r=70, inner r=35) centered at (140, 120)
      ctx.beginPath(); ctx.arc(140, 120, 70, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(140, 120, 35, 0, Math.PI * 2); ctx.fill();
      // Top-right rectangle
      ctx.fillStyle = '#000000';
      ctx.fillRect(580, 70, 150, 110);
      // Bottom-left triangle
      ctx.beginPath(); ctx.moveTo(150, 390); ctx.lineTo(260, 530); ctx.lineTo(60, 530); ctx.closePath(); ctx.fill();
      // Bottom-right star/diamond
      ctx.beginPath(); ctx.moveTo(640, 370); ctx.lineTo(720, 460); ctx.lineTo(640, 550); ctx.lineTo(560, 460); ctx.closePath(); ctx.fill();

      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'panzoom-test.png', { type: 'image/png' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      'test photo loaded and traced',
      20000
    );
  };

  const readTransforms = () =>
    evalJs(`(() => {
      const parse = (id) => {
        const el = document.getElementById(id);
        const t = getComputedStyle(el).transform;
        if (!t || t === 'none') return { scale: 1, tx: 0, ty: 0 };
        const m = new DOMMatrixReadOnly(t);
        return { scale: m.a, tx: m.e, ty: m.f };
      };
      const paneRect = (id) => {
        const r = document.querySelector('#' + id + ' .tr-pane-inner').getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      };
      return {
        orig: parse('original-viewport'),
        svg: parse('svg-output'),
        origPane: paneRect('original-pane'),
        svgPane: paneRect('svg-pane'),
      };
    })()`);

  const screenToExpectedImagePx = (pane, tr, clientX, clientY) => {
    const fitScale = Math.min(pane.width / IMG_W, pane.height / IMG_H);
    const offX = (pane.width - IMG_W * fitScale) / 2;
    const offY = (pane.height - IMG_H * fitScale) / 2;
    const vx = (clientX - pane.left - tr.tx) / tr.scale;
    const vy = (clientY - pane.top - tr.ty) / tr.scale;
    return { x: (vx - offX) / fitScale, y: (vy - offY) / fitScale };
  };

  const overlayAlphaAt = (x, y) =>
    evalJs(`document.getElementById('threshold-overlay').getContext('2d').getImageData(${Math.round(x)}, ${Math.round(y)}, 1, 1).data[3]`);

  const shot = async (name, clip) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await send('Page.captureScreenshot', params);
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  try {
    // ── PHASE 1: PHONE EMULATION (844x390 landscape touch) ──────────────────────────────────────────────
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 844,
      height: 390,
      deviceScaleFactor: 2,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('file-input') && !!document.getElementById('original-viewport')`, 'Trace phone ready', 12000);
    await uploadTestPhoto();

    const t0 = await readTransforms();
    assert.ok(Math.abs(t0.orig.scale - 1) < 1e-4 && Math.abs(t0.orig.tx) < 0.5 && Math.abs(t0.orig.ty) < 0.5, 'initial Original view at fit: ' + JSON.stringify(t0.orig));
    assert.ok(Math.abs(t0.svg.scale - 1) < 1e-4 && Math.abs(t0.svg.tx) < 0.5 && Math.abs(t0.svg.ty) < 0.5, 'initial Traced view at fit: ' + JSON.stringify(t0.svg));

    const previewClip = await evalJs(`(() => {
      const r = document.querySelector('.tr-preview').getBoundingClientRect();
      return { x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height), scale: 2 };
    })()`);
    await shot('before-phone-fit.png', previewClip);

    // 1a. Two-finger pinch out on Original pane (centered slightly toward top-left landmark so zoomed view is rich)
    const pMidX = t0.origPane.left + t0.origPane.width * 0.35;
    const pMidY = t0.origPane.top + t0.origPane.height * 0.38;
    await touchEv('touchStart', [
      { id: 0, x: pMidX - 24, y: pMidY },
      { id: 1, x: pMidX + 24, y: pMidY },
    ]);
    for (let i = 1; i <= 6; i++) {
      const half = 24 + i * 16; // 48px -> 240px (~5x pinch, well within pane)
      await touchEv('touchMove', [
        { id: 0, x: pMidX - half, y: pMidY },
        { id: 1, x: pMidX + half, y: pMidY },
      ]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(100);

    const tPinch = await readTransforms();
    assert.ok(tPinch.orig.scale > 3.0, `pinch zoomed Original pane in: scale=${tPinch.orig.scale}`);
    assert.ok(Math.abs(tPinch.orig.scale - tPinch.svg.scale) < 0.01, `both panes zoomed by same scale: orig=${tPinch.orig.scale}, svg=${tPinch.svg.scale}`);
    assert.ok(Math.abs(tPinch.orig.tx - tPinch.svg.tx) < 1.5 && Math.abs(tPinch.orig.ty - tPinch.svg.ty) < 1.5,
      `both panes stay aligned after pinch: orig=${JSON.stringify(tPinch.orig)} svg=${JSON.stringify(tPinch.svg)}`);
    console.log(`PASS phone pinch on Original: scale=${tPinch.orig.scale.toFixed(2)}x (both panes synced)`);

    // 1b. Two-finger pinch on Traced pane also zooms both panes in lockstep
    const sMidX = tPinch.svgPane.cx;
    const sMidY = tPinch.svgPane.cy;
    await touchEv('touchStart', [
      { id: 0, x: sMidX - 50, y: sMidY },
      { id: 1, x: sMidX + 50, y: sMidY },
    ]);
    for (let i = 1; i <= 4; i++) {
      const half = 50 - i * 5; // pinch slightly inward (100px -> 60px, ~0.6x)
      await touchEv('touchMove', [
        { id: 0, x: sMidX - half, y: sMidY },
        { id: 1, x: sMidX + half, y: sMidY },
      ]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(100);

    const tTracedPinch = await readTransforms();
    assert.ok(tTracedPinch.orig.scale < tPinch.orig.scale * 0.8 && tTracedPinch.orig.scale > 1.8,
      `pinch on Traced pane zoomed out smoothly: ${tPinch.orig.scale.toFixed(2)} -> ${tTracedPinch.orig.scale.toFixed(2)}`);
    assert.ok(Math.abs(tTracedPinch.orig.scale - tTracedPinch.svg.scale) < 0.01,
      `both panes stayed synced after Traced pinch: orig=${tTracedPinch.orig.scale}, svg=${tTracedPinch.svg.scale}`);
    console.log(`PASS phone pinch on Traced: scale=${tTracedPinch.orig.scale.toFixed(2)}x (both panes synced)`);

    // 2. Two-finger drag pans both panes
    const d2x = 42;
    const d2y = 30;
    await touchEv('touchStart', [
      { id: 0, x: tTracedPinch.origPane.cx - 30, y: tTracedPinch.origPane.cy },
      { id: 1, x: tTracedPinch.origPane.cx + 30, y: tTracedPinch.origPane.cy },
    ]);
    for (let i = 1; i <= 4; i++) {
      const f = i / 4;
      await touchEv('touchMove', [
        { id: 0, x: tTracedPinch.origPane.cx - 30 + d2x * f, y: tTracedPinch.origPane.cy + d2y * f },
        { id: 1, x: tTracedPinch.origPane.cx + 30 + d2x * f, y: tTracedPinch.origPane.cy + d2y * f },
      ]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(100);

    const tDrag2 = await readTransforms();
    assert.ok(Math.abs((tDrag2.orig.tx - tTracedPinch.orig.tx) - d2x) < 4,
      `two-finger drag panned Original tx by ~${d2x}: got ${tDrag2.orig.tx - tTracedPinch.orig.tx}`);
    assert.ok(Math.abs((tDrag2.orig.ty - tTracedPinch.orig.ty) - d2y) < 4,
      `two-finger drag panned Original ty by ~${d2y}: got ${tDrag2.orig.ty - tTracedPinch.orig.ty}`);
    assert.ok(Math.abs((tDrag2.svg.tx - tTracedPinch.svg.tx) - d2x) < 4 && Math.abs((tDrag2.svg.ty - tTracedPinch.svg.ty) - d2y) < 4,
      `two-finger drag panned Traced pane equally: d=(${tDrag2.svg.tx - tTracedPinch.svg.tx}, ${tDrag2.svg.ty - tTracedPinch.svg.ty})`);
    assert.ok(Math.abs(tDrag2.orig.scale - tTracedPinch.orig.scale) < 0.05, 'two-finger drag kept zoom level');
    console.log(`PASS phone two-finger drag: d=(${(tDrag2.orig.tx - tTracedPinch.orig.tx).toFixed(1)}, ${(tDrag2.orig.ty - tTracedPinch.orig.ty).toFixed(1)})`);

    // Capture the zoomed-in phone screenshot (shows both zoomed Original and zoomed Traced panes in lockstep)
    await shot('after-phone-zoomed.png', previewClip);

    // 3. With Include Brush active, one finger paints at the EXPECTED zoomed image pixel
    // Pick a screen point inside Original pane whose mapped image pixel is white (alpha === 0) and far from image center (400, 300).
    let paintClientX = tDrag2.origPane.cx + 25;
    let paintClientY = tDrag2.origPane.cy + 20;
    let targetImg = screenToExpectedImagePx(tDrag2.origPane, tDrag2.orig, paintClientX, paintClientY);
    // Ensure targetImg is on a white pixel (in case the ring happens to sit there)
    if (await overlayAlphaAt(targetImg.x, targetImg.y) !== 0) {
      paintClientX = tDrag2.origPane.cx + 55;
      paintClientY = tDrag2.origPane.cy - 25;
      targetImg = screenToExpectedImagePx(tDrag2.origPane, tDrag2.orig, paintClientX, paintClientY);
    }
    assert.strictEqual(await overlayAlphaAt(targetImg.x, targetImg.y), 0, `target image pixel (${targetImg.x.toFixed(1)}, ${targetImg.y.toFixed(1)}) starts unpainted`);
    assert.strictEqual(await overlayAlphaAt(400, 300), 0, 'image center (400, 300) starts unpainted');
    assert.ok(Math.hypot(targetImg.x - 400, targetImg.y - 300) > 80, `zoomed target pixel is well away from unzoomed center: (${targetImg.x.toFixed(1)}, ${targetImg.y.toFixed(1)})`);

    // Activate Include Brush
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="include"]').click()`);
    await sleep(60);

    // First verify two-finger pinch while brush is active does NOT paint a stray mark at targetImg
    await touchEv('touchStart', [
      { id: 0, x: paintClientX - 20, y: paintClientY },
      { id: 1, x: paintClientX + 20, y: paintClientY },
    ]);
    await touchEv('touchMove', [
      { id: 0, x: paintClientX - 25, y: paintClientY },
      { id: 1, x: paintClientX + 25, y: paintClientY },
    ]);
    await sleep(30);
    await touchEv('touchEnd', []);
    await sleep(80);
    const tAfterBrushPinch = await readTransforms();
    assert.ok(tAfterBrushPinch.orig.scale > tDrag2.orig.scale * 1.1, 'two-finger pinch still zooms while brush is active');
    assert.strictEqual(await overlayAlphaAt(targetImg.x, targetImg.y), 0, 'two-finger pinch with brush active leaves no stray paint');

    // Recompute expected image pixel at paintClientX/Y at the new zoom
    targetImg = screenToExpectedImagePx(tAfterBrushPinch.origPane, tAfterBrushPinch.orig, paintClientX, paintClientY);
    assert.strictEqual(await overlayAlphaAt(targetImg.x, targetImg.y), 0, 'recomputed target pixel starts unpainted');

    // One-finger brush stroke right through (paintClientX, paintClientY)
    await touchEv('touchStart', [{ id: 0, x: paintClientX - 12, y: paintClientY }]);
    await sleep(25);
    await touchEv('touchMove', [{ id: 0, x: paintClientX, y: paintClientY }]);
    await sleep(25);
    await touchEv('touchMove', [{ id: 0, x: paintClientX + 12, y: paintClientY }]);
    await sleep(25);
    await touchEv('touchEnd', []);
    await waitFor(
      `document.getElementById('threshold-overlay').getContext('2d').getImageData(${Math.round(targetImg.x)}, ${Math.round(targetImg.y)}, 1, 1).data[3] > 0`,
      'brush stroke painted at zoomed image pixel',
      5000
    );
    // Wait for debounced re-trace to finish and verify view stayed zoomed
    await sleep(500);
    await waitFor(`!document.getElementById('trace-overlay').classList.contains('visible')`, 're-trace after brush stroke completed', 15000);
    const tAfterBrush = await readTransforms();
    assert.ok(Math.abs(tAfterBrush.orig.tx - tAfterBrushPinch.orig.tx) < 0.5 && Math.abs(tAfterBrush.orig.ty - tAfterBrushPinch.orig.ty) < 0.5,
      'one-finger brush stroke did not pan the view');
    assert.ok(Math.abs(tAfterBrush.svg.scale - tAfterBrushPinch.orig.scale) < 0.01, 'Traced pane kept zoom across re-trace');
    assert.strictEqual(await overlayAlphaAt(400, 300), 0, 'unzoomed image center (400, 300) stayed unpainted');
    console.log(`PASS phone zoomed brush painted exact image pixel (${targetImg.x.toFixed(1)}, ${targetImg.y.toFixed(1)}) at ${tAfterBrush.orig.scale.toFixed(2)}x`);

    // Deactivate Include Brush
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="include"]').click()`);
    await sleep(60);

    // 3b. With Exclude Wand active at zoom, one-finger tap on the black ring excludes the ring pixels
    // Find screen coordinates of black ring pixel (195, 120) at current zoom (r = 55, inside ring 35..70)
    const ringScreen = await evalJs(`(() => {
      const pane = document.querySelector('#original-pane .tr-pane-inner').getBoundingClientRect();
      const m = new DOMMatrixReadOnly(getComputedStyle(document.getElementById('original-viewport')).transform);
      const fitScale = Math.min(pane.width / ${IMG_W}, pane.height / ${IMG_H});
      const offX = (pane.width - ${IMG_W} * fitScale) / 2;
      const offY = (pane.height - ${IMG_H} * fitScale) / 2;
      return {
        x: pane.left + m.e + m.a * (offX + 195 * fitScale),
        y: pane.top + m.f + m.a * (offY + 120 * fitScale),
        paneLeft: pane.left, paneRight: pane.right, paneTop: pane.top, paneBottom: pane.bottom,
      };
    })()`);
    assert.ok(
      ringScreen.x > ringScreen.paneLeft + 4 && ringScreen.x < ringScreen.paneRight - 4 &&
      ringScreen.y > ringScreen.paneTop + 4 && ringScreen.y < ringScreen.paneBottom - 4,
      'ring pixel (195, 120) is visible inside zoomed Original pane: ' + JSON.stringify(ringScreen)
    );
    assert.ok((await overlayAlphaAt(195, 120)) > 0, 'ring pixel (195, 120) starts black/masked-in');
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="wand-exclude"]').click()`);
    await sleep(60);
    await touchEv('touchStart', [{ id: 0, x: ringScreen.x, y: ringScreen.y }]);
    await sleep(30);
    await touchEv('touchEnd', []);
    await waitFor(
      `document.getElementById('threshold-overlay').getContext('2d').getImageData(195, 120, 1, 1).data[3] === 0`,
      'wand-exclude cleared the black ring at zoomed coordinates',
      5000
    );
    await evalJs(`document.querySelector('.tr-mask-btn[data-tool="wand-exclude"]').click()`);
    await sleep(60);
    console.log('PASS phone zoomed wand-exclude hit exact ring pixel (195, 120)');

    // 4. With no tool active, one finger pans both panes
    const d1x = -46;
    const d1y = -28;
    const sx0 = tAfterBrush.origPane.cx;
    const sy0 = tAfterBrush.origPane.cy;
    await touchEv('touchStart', [{ id: 0, x: sx0, y: sy0 }]);
    for (let i = 1; i <= 4; i++) {
      await touchEv('touchMove', [{ id: 0, x: sx0 + d1x * (i / 4), y: sy0 + d1y * (i / 4) }]);
      await sleep(25);
    }
    await touchEv('touchEnd', []);
    await sleep(100);

    const tPan1 = await readTransforms();
    assert.ok(Math.abs((tPan1.orig.tx - tAfterBrush.orig.tx) - d1x) < 4,
      `one-finger pan moved Original tx by ~${d1x}: got ${tPan1.orig.tx - tAfterBrush.orig.tx}`);
    assert.ok(Math.abs((tPan1.orig.ty - tAfterBrush.orig.ty) - d1y) < 4,
      `one-finger pan moved Original ty by ~${d1y}: got ${tPan1.orig.ty - tAfterBrush.orig.ty}`);
    assert.ok(Math.abs((tPan1.svg.tx - tAfterBrush.svg.tx) - d1x) < 4 && Math.abs((tPan1.svg.ty - tAfterBrush.svg.ty) - d1y) < 4,
      `one-finger pan moved Traced pane equally: d=(${tPan1.svg.tx - tAfterBrush.svg.tx}, ${tPan1.svg.ty - tAfterBrush.svg.ty})`);
    console.log(`PASS phone one-finger pan (no tool): d=(${(tPan1.orig.tx - tAfterBrush.orig.tx).toFixed(1)}, ${(tPan1.orig.ty - tAfterBrush.orig.ty).toFixed(1)})`);

    // 5. Double-tap fits both panes back to 1x centred
    await touchEv('touchStart', [{ id: 0, x: sx0, y: sy0 }]);
    await sleep(30);
    await touchEv('touchEnd', []);
    await sleep(120);
    await touchEv('touchStart', [{ id: 0, x: sx0 + 4, y: sy0 - 3 }]);
    await sleep(30);
    await touchEv('touchEnd', []);
    await sleep(100);

    const tFit = await readTransforms();
    assert.ok(Math.abs(tFit.orig.scale - 1) < 1e-4 && Math.abs(tFit.orig.tx) < 0.5 && Math.abs(tFit.orig.ty) < 0.5,
      'double-tap fit Original pane: ' + JSON.stringify(tFit.orig));
    assert.ok(Math.abs(tFit.svg.scale - 1) < 1e-4 && Math.abs(tFit.svg.tx) < 0.5 && Math.abs(tFit.svg.ty) < 0.5,
      'double-tap fit Traced pane: ' + JSON.stringify(tFit.svg));
    console.log('PASS phone double-tap fit');

    // 6. Zoom floor (pinch-in at 1x stays at 1x) + Footer Recenter button fits after zooming in
    await touchEv('touchStart', [{ id: 0, x: sx0 - 60, y: sy0 }, { id: 1, x: sx0 + 60, y: sy0 }]);
    await touchEv('touchMove', [{ id: 0, x: sx0 - 15, y: sy0 }, { id: 1, x: sx0 + 15, y: sy0 }]);
    await touchEv('touchEnd', []);
    await sleep(80);
    const tFloor = await readTransforms();
    assert.ok(Math.abs(tFloor.orig.scale - 1) < 1e-4, `zoom floor clamped at 1x: ${tFloor.orig.scale}`);

    // Pinch out then tap footer #btn-recenter-view
    await touchEv('touchStart', [{ id: 0, x: sx0 - 25, y: sy0 }, { id: 1, x: sx0 + 25, y: sy0 }]);
    await touchEv('touchMove', [{ id: 0, x: sx0 - 75, y: sy0 }, { id: 1, x: sx0 + 75, y: sy0 }]);
    await touchEv('touchEnd', []);
    await sleep(100);
    const tBeforeRecenter = await readTransforms();
    assert.ok(tBeforeRecenter.orig.scale > 2.0, `zoomed before Recenter: ${tBeforeRecenter.orig.scale}`);
    await waitFor(`(() => { const b = document.getElementById('btn-recenter-view'); return !!b && !b.hidden; })()`, 'footer Recenter visible', 3000);
    const recPt = await evalJs(`(() => { const r = document.getElementById('btn-recenter-view').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await touchEv('touchStart', [{ id: 0, x: recPt.x, y: recPt.y }]);
    await sleep(30);
    await touchEv('touchEnd', []);
    await sleep(120);
    const tAfterRecenter = await readTransforms();
    assert.ok(Math.abs(tAfterRecenter.orig.scale - 1) < 1e-4 && Math.abs(tAfterRecenter.orig.tx) < 0.5 && Math.abs(tAfterRecenter.orig.ty) < 0.5,
      'footer Recenter button fit both panes: ' + JSON.stringify(tAfterRecenter));
    console.log('PASS phone zoom floor (1x) + footer Recenter');

    // ── PHASE 2: DESKTOP MOUSE (1280x800) ───────────────────────────────────────────────────────────────
    await resetBufferLive(cdp);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('file-input') && !!document.getElementById('original-viewport')`, 'Trace desktop ready', 12000);
    await uploadTestPhoto();

    const d0 = await readTransforms();
    const wx = d0.origPane.left + d0.origPane.width * 0.28;
    const wy = d0.origPane.top + d0.origPane.height * 0.30;
    const imgUnderCursorBefore = screenToExpectedImagePx(d0.origPane, d0.orig, wx, wy);

    // 8. Desktop wheel zoom at cursor
    await mouseEv('mouseWheel', wx, wy, { deltaX: 0, deltaY: -600 });
    await sleep(100);
    const dWheel = await readTransforms();
    assert.ok(dWheel.orig.scale > 2.0, `desktop wheel zoomed in: scale=${dWheel.orig.scale}`);
    assert.ok(Math.abs(dWheel.orig.scale - dWheel.svg.scale) < 0.01 && Math.abs(dWheel.orig.tx - dWheel.svg.tx) < 1.5 && Math.abs(dWheel.orig.ty - dWheel.svg.ty) < 1.5,
      `desktop wheel kept both panes synced: orig=${JSON.stringify(dWheel.orig)} svg=${JSON.stringify(dWheel.svg)}`);
    const imgUnderCursorAfter = screenToExpectedImagePx(dWheel.origPane, dWheel.orig, wx, wy);
    assert.ok(
      Math.hypot(imgUnderCursorAfter.x - imgUnderCursorBefore.x, imgUnderCursorAfter.y - imgUnderCursorBefore.y) < 1.5,
      `wheel zoom kept image pixel under cursor stationary: before=${JSON.stringify(imgUnderCursorBefore)} after=${JSON.stringify(imgUnderCursorAfter)}`
    );
    console.log(`PASS desktop wheel zoom at cursor: scale=${dWheel.orig.scale.toFixed(2)}x, drift=${Math.hypot(imgUnderCursorAfter.x - imgUnderCursorBefore.x, imgUnderCursorAfter.y - imgUnderCursorBefore.y).toFixed(2)} px`);

    // Zoom ceiling (~20x) and floor (1x)
    await mouseEv('mouseWheel', wx, wy, { deltaX: 0, deltaY: -5000 });
    await sleep(80);
    const dMax = await readTransforms();
    assert.ok(dMax.orig.scale <= 20.001 && dMax.orig.scale >= 19.99, `zoom ceiling clamped at 20x: ${dMax.orig.scale}`);
    await mouseEv('mouseWheel', wx, wy, { deltaX: 0, deltaY: 5000 });
    await sleep(80);
    const dMin = await readTransforms();
    assert.ok(Math.abs(dMin.orig.scale - 1) < 1e-4, `zoom floor clamped at 1x: ${dMin.orig.scale}`);
    console.log(`PASS desktop zoom limits: max=${dMax.orig.scale.toFixed(2)}x, min=${dMin.orig.scale.toFixed(2)}x`);

    // 9. Desktop drag pan (no tool) + double-click fit
    await mouseEv('mouseWheel', d0.origPane.cx, d0.origPane.cy, { deltaX: 0, deltaY: -500 });
    await sleep(80);
    const dBeforeDrag = await readTransforms();
    const mdx = 55;
    const mdy = -35;
    await mouseEv('mouseMoved', d0.origPane.cx, d0.origPane.cy, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', d0.origPane.cx, d0.origPane.cy, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseMoved', d0.origPane.cx + mdx, d0.origPane.cy + mdy, { button: 'left', buttons: 1 });
    await mouseEv('mouseReleased', d0.origPane.cx + mdx, d0.origPane.cy + mdy, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(80);
    const dAfterDrag = await readTransforms();
    assert.ok(Math.abs((dAfterDrag.orig.tx - dBeforeDrag.orig.tx) - mdx) < 3 && Math.abs((dAfterDrag.orig.ty - dBeforeDrag.orig.ty) - mdy) < 3,
      `desktop drag panned Original: d=(${dAfterDrag.orig.tx - dBeforeDrag.orig.tx}, ${dAfterDrag.orig.ty - dBeforeDrag.orig.ty})`);
    assert.ok(Math.abs((dAfterDrag.svg.tx - dBeforeDrag.svg.tx) - mdx) < 3 && Math.abs((dAfterDrag.svg.ty - dBeforeDrag.svg.ty) - mdy) < 3,
      `desktop drag panned Traced: d=(${dAfterDrag.svg.tx - dBeforeDrag.svg.tx}, ${dAfterDrag.svg.ty - dBeforeDrag.svg.ty})`);

    // Double-click on Traced pane fits both panes
    await mouseEv('mousePressed', d0.svgPane.cx, d0.svgPane.cy, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseReleased', d0.svgPane.cx, d0.svgPane.cy, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(100);
    await mouseEv('mousePressed', d0.svgPane.cx, d0.svgPane.cy, { button: 'left', buttons: 1, clickCount: 2 });
    await mouseEv('mouseReleased', d0.svgPane.cx, d0.svgPane.cy, { button: 'left', buttons: 0, clickCount: 2 });
    await sleep(100);
    const dFit = await readTransforms();
    assert.ok(Math.abs(dFit.orig.scale - 1) < 1e-4 && Math.abs(dFit.orig.tx) < 0.5 && Math.abs(dFit.orig.ty) < 0.5,
      'desktop double-click fit Original: ' + JSON.stringify(dFit.orig));
    assert.ok(Math.abs(dFit.svg.scale - 1) < 1e-4 && Math.abs(dFit.svg.tx) < 0.5 && Math.abs(dFit.svg.ty) < 0.5,
      'desktop double-click fit Traced: ' + JSON.stringify(dFit.svg));
    console.log('PASS desktop drag pan + double-click fit');
  } finally {
    await cdp.close();
  }
})();
