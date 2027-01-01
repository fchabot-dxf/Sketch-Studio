// tests/trace-paint-1208-live.test.js — TASK 1208b: Trace's Design tab keeps Design colour-coded strokes
// (#60A5FA / #f97316 construction) on static underlay paths and renders traced paint colours as translucent
// closed-loop fills (path.sk-static-fill, fill-opacity 0.35) behind the strokes; open paths get no fill.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const IMG_W = 480;
const IMG_H = 320;

await (async () => {
  const cdp = await launchBrowser({ tag: '1208-paint', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;

  const shot = async (name) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  try {
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('file-input')`, 'Trace ready', 12000);

    // ── Phase 1: 6-colour red/blue picture -> Send to Design ────────────────
    await evalJs(`(async () => {
      const w = ${IMG_W}, h = ${IMG_H};
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const cols = [
        ['#e02828', 0, 0, w / 3, h / 2],
        ['#8e1018', w / 3, 0, w / 3, h / 2],
        ['#ff7a6b', (2 * w) / 3, 0, w / 3, h / 2],
        ['#1e48d8', 0, h / 2, w / 3, h / 2],
        ['#0f1e78', w / 3, h / 2, w / 3, h / 2],
        ['#6cb4ff', (2 * w) / 3, h / 2, w / 3, h / 2],
      ];
      for (const [fill, x, y, rw, rh] of cols) {
        ctx.fillStyle = fill;
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(rw), Math.ceil(rh));
      }
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'reds-blues-6.png', { type: 'image/png' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === ${IMG_W} && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      '6-colour image loaded and traced',
      20000
    );

    // Switch to Color mode with 6 colours
    await evalJs(`(() => {
      document.querySelector('.color-mode-btn[data-mode="color"]').click();
      const s = document.getElementById('colors-slider');
      s.value = '6';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 5`,
      'Color trace finished',
      25000
    );

    // Send to Design
    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(
      `!document.getElementById('tab-edit').hidden && document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length > 0`,
      'Design tab shows static underlay paths',
      15000
    );
    await sleep(300);

    await shot(process.env.SHOT_NAME || 'design-fills.png');

    // Inspect underlay stroke paths + sk-static-fill paths + shape paint fills via real ES modules
    const info = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const { penColorFor } = await import('/packages/ui/svg-paint.js');
      const st = getEditState();
      const paintSet = new Set();
      for (const sh of st.shapes) {
        if (sh.isConstruction || !sh.paint) continue;
        const c = sh.paint.fill || penColorFor(sh.paint);
        if (c) paintSet.add(c.toLowerCase());
      }
      const children = [...document.querySelectorAll('.sk-static-underlay > path')];
      const strokes = children.filter((p) => p.hasAttribute('data-shape-id')).map((p) => ({
        id: p.dataset.shapeId,
        stroke: (p.getAttribute('stroke') || '').toLowerCase(),
        fill: (p.getAttribute('fill') || '').toLowerCase(),
        idx: children.indexOf(p),
      }));
      const fills = children.filter((p) => p.classList.contains('sk-static-fill')).map((p) => ({
        fill: (p.getAttribute('fill') || '').toLowerCase(),
        opacity: p.getAttribute('fill-opacity'),
        stroke: (p.getAttribute('stroke') || '').toLowerCase(),
        idx: children.indexOf(p),
      }));
      return {
        strokeCount: strokes.length,
        strokeSet: [...new Set(strokes.map((p) => p.stroke))].sort(),
        allStrokeFillNone: strokes.every((p) => p.fill === 'none'),
        fillCount: fills.length,
        fillSet: [...new Set(fills.map((p) => p.fill))].sort(),
        allFillsValid: fills.every((p) => p.opacity === '0.35' && p.stroke === 'none'),
        fillsBeforeStrokes: fills.length > 0 && strokes.length > 0 && Math.max(...fills.map((p) => p.idx)) < Math.min(...strokes.map((p) => p.idx)),
        paintSet: [...paintSet].sort(),
      };
    })()`);

    assert.ok(info.strokeCount > 0, 'static underlay rendered traced stroke paths');
    assert.ok(
      info.strokeSet.every((c) => c === '#60a5fa' || c === '#f97316'),
      `every underlay stroke must be Design colour (#60a5fa or #f97316), got ${JSON.stringify(info.strokeSet)}`
    );
    assert.strictEqual(info.allStrokeFillNone, true, 'underlay stroke paths have fill="none"');
    assert.ok(info.fillCount > 0, `expected sk-static-fill paths on underlay, got ${info.fillCount}`);
    assert.strictEqual(info.allFillsValid, true, 'sk-static-fill paths have fill-opacity="0.35" and stroke="none"');
    assert.strictEqual(info.fillsBeforeStrokes, true, 'sk-static-fill paths sit behind stroke paths');
    assert.ok(info.fillSet.length > 1, `expected more than one fill colour, got ${JSON.stringify(info.fillSet)}`);
    assert.deepStrictEqual(
      info.fillSet,
      info.paintSet,
      `sk-static-fill colour set must equal shapes' paint fill set: ${JSON.stringify(info.fillSet)} vs ${JSON.stringify(info.paintSet)}`
    );
    console.log(`PASS trace-paint-1208b (6-rect): ${info.fillCount} sk-static-fill paths (${info.fillSet.length} colours) behind ${info.strokeCount} #60a5fa strokes`);

    // ── Phase 2: Open painted path produces NO fill (fill="none" on stroke, 0 sk-static-fill) ─
    await resetBufferLive(cdp);
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('tab-edit')`, 'Trace ready for open path check', 12000);
    const openInfo = await evalJs(`(async () => {
      const { importToEdit, startEdit } = await import('/apps/trace/src/edit-view.js');
      document.querySelector('.sk-header-tab[data-tab="edit"]').click();
      startEdit();
      importToEdit('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M 10 10 L 90 10 L 90 80" stroke="#e02828" fill="#e02828"/></svg>', 'open-line');
      await new Promise((r) => setTimeout(r, 150));
      const strokes = [...document.querySelectorAll('.sk-static-underlay path[data-shape-id]')];
      const fills = [...document.querySelectorAll('.sk-static-underlay path.sk-static-fill')];
      return {
        strokeCount: strokes.length,
        strokes: strokes.map((p) => ({ stroke: (p.getAttribute('stroke') || '').toLowerCase(), fill: (p.getAttribute('fill') || '').toLowerCase() })),
        fillCount: fills.length,
      };
    })()`);
    // TASK 1210c: open <path> now lands as 1 whole artwork shape (was 2 loose lines); still 0 sk-static-fill paths.
    assert.strictEqual(openInfo.strokeCount, 1, `open 2-segment path rendered 1 whole stroke path: ${JSON.stringify(openInfo)}`);
    assert.strictEqual(openInfo.fillCount, 0, `open painted path produces 0 sk-static-fill paths: ${JSON.stringify(openInfo)}`);
    assert.ok(openInfo.strokes.every((s) => s.stroke === '#60a5fa' && s.fill === 'none'), `open path strokes stay #60a5fa with fill="none": ${JSON.stringify(openInfo)}`);
    console.log('PASS trace-paint-1208b (open path): 0 sk-static-fill paths, 1 #60a5fa whole stroke with fill="none"');

    // ── Phase 3: Photo-like textured colour image (1199-style shading + multi-colour regions) -> Send to Design ─
    await resetBufferLive(cdp);
    await navigate(traceUrl, 12000);
    await waitFor(`!!document.getElementById('colors-slider') && !!document.getElementById('file-input')`, 'Trace ready for photo trace', 12000);
    await evalJs(`(async () => {
      const w = 240, h = 180;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      // Sky gradient + sun + rolling hills + warm foreground + organic noise (photo-like JPEG)
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, '#1d4ed8');
      sky.addColorStop(1, '#93c5fd');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath(); ctx.arc(185, 42, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.moveTo(0, 120); ctx.quadraticCurveTo(60, 70, 130, 112); ctx.quadraticCurveTo(190, 82, w, 108);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(58, 92, 48, 38);
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath(); ctx.moveTo(50, 94); ctx.lineTo(82, 66); ctx.lineTo(114, 94); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(74, 104, 16, 16);
      // Subtle deterministic sensor grain + JPEG compression
      const img = ctx.getImageData(0, 0, w, h);
      let seed = 0x1199cafe;
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed + 0x6d2b79f5) | 0;
        const n = ((((seed ^ (seed >>> 15)) >>> 0) % 19) - 9);
        img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
        img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
        img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
      }
      ctx.putImageData(img, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.78));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'photo-scene-1208.jpg', { type: 'image/jpeg' }));
      const inp = document.getElementById('file-input');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === 240 && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      'photo scene loaded and traced',
      20000
    );
    await evalJs(`(() => {
      document.querySelector('.color-mode-btn[data-mode="color"]').click();
      const s = document.getElementById('colors-slider');
      s.value = '8';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 4`,
      'photo scene Color trace finished',
      25000
    );
    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(
      `!document.getElementById('tab-edit').hidden && document.querySelectorAll('.sk-static-underlay path.sk-static-fill').length > 0`,
      'Design tab shows photo scene sk-static-fill paths',
      20000
    );
    await sleep(300);
    await shot('design-fills-photo.png');
    const photoInfo = await evalJs(`(() => {
      const fills = [...document.querySelectorAll('.sk-static-underlay path.sk-static-fill')];
      const strokes = [...document.querySelectorAll('.sk-static-underlay path[data-shape-id]')];
      return {
        fillCount: fills.length,
        fillColours: [...new Set(fills.map((p) => (p.getAttribute('fill') || '').toLowerCase()))].sort(),
        strokeCount: strokes.length,
        strokeSet: [...new Set(strokes.map((p) => (p.getAttribute('stroke') || '').toLowerCase()))].sort(),
      };
    })()`);
    assert.ok(photoInfo.fillCount > 0 && photoInfo.fillColours.length > 2, `photo trace rendered multiple coloured fills: ${JSON.stringify(photoInfo)}`);
    assert.ok(photoInfo.strokeSet.every((c) => c === '#60a5fa' || c === '#f97316'), `photo trace strokes stay Design colour: ${JSON.stringify(photoInfo.strokeSet)}`);
    console.log(`PASS trace-paint-1208b (photo): ${photoInfo.fillCount} fills (${photoInfo.fillColours.length} colours) behind ${photoInfo.strokeCount} #60a5fa strokes`);
  } finally {
    await cdp.close();
  }
})();
