/**
 * TASK 1210c — Live test for whole `artwork` shapes in Trace:
 *  1. 1199 8-colour photo -> Send to Design lands ONLY `artwork` shapes (0 loose pieces, 0 non-origin joints),
 *     Design-colour strokes (#60a5fa) on top + 0.35 traced colour fills behind, including compound shapes with holes.
 *  2. Break apart (context menu on selected artwork group) replaces artwork with editable pieces keeping paint,
 *     updates staticLayer ids, shows toast, and Ctrl+Z restores the artwork shapes.
 *  3. Save & open the same design in Pen Plotter (shared open-tabs carry, no resetBufferLive) ->
 *     artwork shapes & pens carry over, and Fill all creates fill toolpaths with strokes.
 *  4. Hole-empty pixel check: a painted compound ring imported into Trace Design renders the band tinted red
 *     while the hole pixel matches the canvas background (not filled by the outer colour).
 */
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

// Minimal PNG pixel decoder (8-bit RGB/RGBA, standard PNG filters 0-4) using built-in node:zlib.
function decodePngPixels(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) assert.equal(buf[i], sig[i], 'valid PNG signature');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  assert.equal(bitDepth, 8, `expected 8-bit PNG, got ${bitDepth}`);
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  assert.ok(bpp > 0, `unsupported PNG colorType ${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[rowIn + x];
      const a = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const b = y > 0 ? pixels[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? pixels[rowOut - stride + x - bpp] : 0;
      let u = v;
      if (filter === 1) u = (v + a) & 0xff;
      else if (filter === 2) u = (v + b) & 0xff;
      else if (filter === 3) u = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) u = (v + paeth(a, b, c)) & 0xff;
      pixels[rowOut + x] = u;
    }
  }
  return {
    width, height,
    at(x, y) {
      const cx = Math.max(0, Math.min(width - 1, Math.round(x)));
      const cy = Math.max(0, Math.min(height - 1, Math.round(y)));
      const i = (cy * width + cx) * bpp;
      return { r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] };
    },
  };
}

// Sample median RGB across a 5x5 patch so a 1px grid line cannot skew the reading.
function medianPatchRgb(img, cx, cy) {
  const rs = [], gs = [], bs = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const p = img.at(cx + dx, cy + dy);
      rs.push(p.r); gs.push(p.g); bs.push(p.b);
    }
  }
  const med = (arr) => arr.sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  return { r: med(rs), g: med(gs), b: med(bs) };
}

(async () => {
  const cdp = await launchBrowser({ tag: 'artwork-trace-1210', width: 1280, height: 800 });
  if (!cdp) { console.log('SKIP: no browser found'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const traceUrl = `http://127.0.0.1:${port}/apps/trace/index.html`;
  const plotterUrl = `http://127.0.0.1:${port}/apps/penplotter/index.html`;
  const pageErrors = [];
  cdp.ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params?.exceptionDetails;
      pageErrors.push(d?.exception?.description || d?.text || 'exception');
    }
  });

  try {
    // ── Phase 1: 1199 colour photo -> Send to Design -> Break apart -> Ctrl+Z -> Pen Plotter Fill all ──
    await resetBufferLive(cdp);
    await navigate(traceUrl, 15000);
    await waitFor(
      `!!document.getElementById('colors-slider') && !!document.getElementById('file-input') && document.getElementById('design-canvas')?.dataset.docReady === '1'`,
      'Trace ready',
      15000
    );

    // Load the 1199 deterministic 240x180 textured colour photo
    await evalJs(`(async () => {
      const w = 240, h = 180;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, '#1d4ed8'); sky.addColorStop(1, '#93c5fd');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(185, 42, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#15803d'; ctx.beginPath();
      ctx.moveTo(0, 120); ctx.quadraticCurveTo(60, 70, 130, 112); ctx.quadraticCurveTo(190, 82, w, 108);
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b91c1c'; ctx.fillRect(58, 92, 48, 38);
      ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.moveTo(50, 94); ctx.lineTo(82, 66); ctx.lineTo(114, 94); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fef3c7'; ctx.fillRect(74, 104, 16, 16);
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
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'photo-1199.jpg', { type: 'image/jpeg' }));
      const inp = document.getElementById('file-input'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor(
      `document.getElementById('original-canvas').width === 240 && !!document.querySelector('#svg-output svg') && !document.getElementById('trace-overlay').classList.contains('visible')`,
      'photo loaded',
      25000
    );
    await evalJs(`(() => {
      document.querySelector('.color-mode-btn[data-mode="color"]').click();
      const s = document.getElementById('colors-slider'); s.value = '8'; s.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    await waitFor(
      `!document.getElementById('trace-overlay').classList.contains('visible') && document.querySelectorAll('#color-list .tr-color-row').length >= 4`,
      '8-colour trace complete',
      25000
    );

    // Send to Design
    await evalJs(`document.getElementById('btn-send-to-edit').click()`);
    await waitFor(
      `!document.getElementById('tab-edit').hidden && document.querySelectorAll('.sk-static-underlay path[data-shape-id]').length > 0`,
      'Design tab rendered traced shapes',
      20000
    );
    await sleep(150);

    const designInfo = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const types = {};
      let compound = 0;
      for (const sh of st.shapes) {
        types[sh.type] = (types[sh.type] || 0) + 1;
        if (sh.type === 'artwork' && Array.isArray(sh.subpaths) && sh.subpaths.length >= 2) compound++;
      }
      const fills = [...document.querySelectorAll('.sk-static-underlay path.sk-static-fill')];
      const strokes = [...document.querySelectorAll('.sk-static-underlay path[data-shape-id]')];
      return {
        shapeCount: st.shapes.length,
        artworkCount: types.artwork || 0,
        pieceCount: st.shapes.filter((s) => s.type !== 'artwork').length,
        types,
        compound,
        jointCount: st.joints.size,
        originOnly: st.joints.size === 1 && st.joints.has('j_origin'),
        fillCount: fills.length,
        fillColors: [...new Set(fills.map((p) => (p.getAttribute('fill') || '').toLowerCase()))].sort(),
        strokeColors: [...new Set(strokes.map((p) => (p.getAttribute('stroke') || '').toLowerCase()))].sort(),
      };
    })()`);
    console.log(`1199 photo Send to Design: ${designInfo.artworkCount} artwork shapes (${designInfo.compound} compound with holes), ${designInfo.pieceCount} pieces, ${designInfo.jointCount} joint(s), ${designInfo.fillCount} fills`);
    assert.ok(designInfo.shapeCount > 0, `expected imported shapes, got ${JSON.stringify(designInfo)}`);
    assert.equal(designInfo.pieceCount, 0, `expected 0 loose line/bezier pieces, got ${JSON.stringify(designInfo.types)}`);
    assert.equal(designInfo.artworkCount, designInfo.shapeCount, `every shape must be artwork: ${JSON.stringify(designInfo.types)}`);
    assert.equal(designInfo.originOnly, true, `expected 0 joints besides j_origin, got jointCount=${designInfo.jointCount}`);
    assert.ok(designInfo.fillCount > 0 && designInfo.fillColors.length >= 4, `expected coloured sk-static-fill paths: ${JSON.stringify(designInfo)}`);
    assert.ok(designInfo.strokeColors.every((c) => c === '#60a5fa' || c === '#f97316'), `strokes must stay Design colour: ${JSON.stringify(designInfo.strokeColors)}`);

    // ── Break apart a single artwork shape (ungrouped first or via group) -> pieces + paint -> Ctrl+Z ──
    const pickPt = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const { worldToScreen } = await import('/packages/ui/coords.js');
      const st = getEditState();
      const svg = document.getElementById('design-canvas');
      const rect = svg.getBoundingClientRect();
      const inView = (pt) => {
        const sc = worldToScreen(svg, pt);
        return sc.x > rect.left + 30 && sc.x < rect.right - 30 && sc.y > rect.top + 30 && sc.y < rect.bottom - 30;
      };
      // Pick one painted artwork shape so Break apart runs fast and deterministically
      const art = st.shapes.find((s) => s.type === 'artwork' && s.paint && s.subpaths && s.subpaths[0] && s.subpaths[0].segs.length <= 20 && s.subpaths[0].segs.some((g) => (g[0] === 'M' || g[0] === 'L') && inView({ x: g[1], y: g[2] })));
      const seg = art.subpaths[0].segs.find((g) => (g[0] === 'M' || g[0] === 'L') && inView({ x: g[1], y: g[2] }));
      const sc = worldToScreen(svg, { x: seg[1], y: seg[2] });
      return { id: art.id, x: Math.round(sc.x), y: Math.round(sc.y) };
    })()`);
    // Left-click selects the imported group containing artwork; right-click opens context menu
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pickPt.x, y: pickPt.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pickPt.x, y: pickPt.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pickPt.x, y: pickPt.y, button: 'right', buttons: 2, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pickPt.x, y: pickPt.y, button: 'right', buttons: 0, clickCount: 1 });
    await sleep(100);

    const menuItems = await evalJs(`[...document.querySelectorAll('.sk-context-item')].map((b) => ({ id: b.dataset.id, text: b.textContent.trim() }))`);
    assert.ok(menuItems.some((m) => m.id === 'geo-break-apart'), `Trace Design context menu must offer Break apart: ${JSON.stringify(menuItems)}`);

    await evalJs(`document.querySelector('.sk-context-item[data-id="geo-break-apart"]').click()`);
    await sleep(300);

    const afterBreak = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      const toast = [...document.querySelectorAll('#notification-container pre, .sk-toast, #toast')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ');
      return {
        artworkCount: st.shapes.filter((s) => s.type === 'artwork').length,
        pieceCount: st.shapes.filter((s) => s.type !== 'artwork').length,
        paintedPieces: st.shapes.filter((s) => s.type !== 'artwork' && s.paint && (s.paint.fill || s.paint.stroke)).length,
        jointCount: st.joints.size,
        toast,
      };
    })()`);
    assert.equal(afterBreak.artworkCount, 0, `Break apart on group must break all artwork shapes: ${JSON.stringify(afterBreak)}`);
    assert.ok(afterBreak.pieceCount > designInfo.artworkCount, `Break apart must create editable pieces: ${JSON.stringify(afterBreak)}`);
    assert.ok(afterBreak.paintedPieces > 0, `broken pieces must carry paint: ${JSON.stringify(afterBreak)}`);
    assert.match(afterBreak.toast, /^Broke [\d,]+ shapes? into [\d,]+ pieces?\.$/, `expected Break apart toast, got ${JSON.stringify(afterBreak.toast)}`);
    console.log(`PASS Break apart in Trace: "${afterBreak.toast}" (${afterBreak.paintedPieces} painted pieces)`);

    // Ctrl+Z restores the exact whole artwork design
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await sleep(250);
    const afterUndo = await evalJs(`(async () => {
      const { getEditState } = await import('/apps/trace/src/edit-view.js');
      const st = getEditState();
      return {
        artworkCount: st.shapes.filter((s) => s.type === 'artwork').length,
        pieceCount: st.shapes.filter((s) => s.type !== 'artwork').length,
        jointCount: st.joints.size,
      };
    })()`);
    assert.equal(afterUndo.artworkCount, designInfo.artworkCount, `Ctrl+Z must restore all ${designInfo.artworkCount} artwork shapes, got ${JSON.stringify(afterUndo)}`);
    assert.equal(afterUndo.pieceCount, 0, `Ctrl+Z must remove pieces: ${JSON.stringify(afterUndo)}`);
    assert.equal(afterUndo.jointCount, 1, `Ctrl+Z must restore origin-only joints: ${JSON.stringify(afterUndo)}`);

    // ── Save & open the SAME design in Pen Plotter (shared open-tabs carry, NO resetBufferLive!) ──
    await evalJs(`(async () => {
      const { getEditBuffer } = await import('/apps/trace/src/edit-view.js');
      const buf = getEditBuffer();
      if (buf && typeof buf.saveNow === 'function') await buf.saveNow();
    })()`);
    await sleep(400);

    await navigate(plotterUrl, 15000);
    await waitFor(
      `!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`,
      'Pen Plotter ready with Trace design',
      15000
    );
    await sleep(200);

    const plotterLoaded = await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      const shapes = state.coreSketch ? state.coreSketch.shapes : [];
      return {
        shapeCount: shapes.length,
        artworkCount: shapes.filter((s) => s.type === 'artwork').length,
        penCount: state.plotColors.length,
      };
    })()`);
    assert.equal(plotterLoaded.artworkCount, designInfo.artworkCount, `Pen Plotter must open the same ${designInfo.artworkCount} artwork shapes via shared tabs, got ${JSON.stringify(plotterLoaded)}`);
    assert.ok(plotterLoaded.penCount >= 4, `Pen Plotter must seed pens from artwork paint: ${JSON.stringify(plotterLoaded)}`);

    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`);
    await waitFor(`!!document.getElementById('fillAllTp') && document.getElementById('toolpathPanel').getClientRects().length > 0`, 'Toolpath stage visible', 10000);
    await evalJs(`document.getElementById('fillAllTp').click()`);
    await sleep(400);

    const fillInfo = await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      const { recalcPreview } = await import('/apps/penplotter/src/preview.js');
      recalcPreview();
      await new Promise((r) => setTimeout(r, 120));
      const layers = (state.preview.cache && state.preview.cache.polylineLayers) || [];
      const byId = new Map(layers.map((l) => [l.id, l.strokes || []]));
      const fillTps = state.toolpaths.filter((t) => t.type === 'fill').map((t) => ({
        id: t.id,
        strokes: (byId.get(t.id) || []).length,
      }));
      return { fillTps, totalStrokes: fillTps.reduce((a, b) => a + b.strokes, 0) };
    })()`);
    assert.ok(fillInfo.fillTps.length >= 4, `Pen Plotter Fill all must create fill toolpaths: ${JSON.stringify(fillInfo)}`);
    assert.ok(fillInfo.totalStrokes > 0, `Fill all toolpaths must produce fill strokes: ${JSON.stringify(fillInfo)}`);
    console.log(`PASS Trace -> Pen Plotter carry + Fill all: ${fillInfo.fillTps.length} fill toolpaths, ${fillInfo.totalStrokes} strokes`);

    // ── Phase 2: Hole-empty pixel verification on a painted compound ring in Trace Design ──
    await resetBufferLive(cdp);
    await navigate(traceUrl, 15000);
    await waitFor(`!!document.getElementById('tab-edit') && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Trace ready for hole pixel check', 15000);

    const ringCheck = await evalJs(`(async () => {
      const { importToEdit, startEdit, getEditState } = await import('/apps/trace/src/edit-view.js');
      const { worldToScreen } = await import('/packages/ui/coords.js');
      const { fitToDrawing } = await import('/packages/ui/input-handlers/pan-zoom.js');
      document.querySelector('.sk-header-tab[data-tab="edit"]').click();
      startEdit();
      const ringSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        + '<path d="M 0 0 L 100 0 L 100 100 L 0 100 Z M 28 28 L 72 28 L 72 72 L 28 72 Z" fill="#dc2626" fill-rule="evenodd"/>'
        + '</svg>';
      importToEdit(ringSvg, 'red-ring');
      const st = getEditState();
      const svg = document.getElementById('design-canvas');
      st.selectedShapes.clear();
      fitToDrawing(svg, st);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const art = st.shapes.find((s) => s.type === 'artwork');
      // Derive bounding box from the imported artwork's outer subpath so coordinates work regardless of import centering
      const segs = art.subpaths[0].segs;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const g of segs) {
        if (g[0] === 'M' || g[0] === 'L') {
          if (g[1] < minX) minX = g[1]; if (g[1] > maxX) maxX = g[1];
          if (g[2] < minY) minY = g[2]; if (g[2] > maxY) maxY = g[2];
        }
      }
      const w = maxX - minX, h = maxY - minY;
      const toSc = (fx, fy) => worldToScreen(svg, { x: minX + w * fx, y: minY + h * fy });
      return {
        shapeCount: st.shapes.length,
        subpaths: art.subpaths.length,
        fillCount: document.querySelectorAll('.sk-static-underlay path.sk-static-fill').length,
        bgPt: toSc(-0.35, 0.43),
        bandPt: toSc(0.14, 0.43),
        holePt: toSc(0.47, 0.43),
      };
    })()`);
    assert.equal(ringCheck.shapeCount, 1, `compound ring must be 1 artwork shape: ${JSON.stringify(ringCheck)}`);
    assert.equal(ringCheck.subpaths, 2, `compound ring must have 2 subpaths: ${JSON.stringify(ringCheck)}`);
    assert.equal(ringCheck.fillCount, 1, `compound ring must emit 1 sk-static-fill path: ${JSON.stringify(ringCheck)}`);

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const png = decodePngPixels(Buffer.from(shot.data, 'base64'));
    const bgPx = medianPatchRgb(png, ringCheck.bgPt.x, ringCheck.bgPt.y);
    const bandPx = medianPatchRgb(png, ringCheck.bandPt.x, ringCheck.bandPt.y);
    const holePx = medianPatchRgb(png, ringCheck.holePt.x, ringCheck.holePt.y);
    console.log(`Hole pixel check: bg=${JSON.stringify(bgPx)} band=${JSON.stringify(bandPx)} hole=${JSON.stringify(holePx)}`);
    assert.ok((bandPx.r - bandPx.g) - (bgPx.r - bgPx.g) >= 35, `ring band must be visibly red-tinted over canvas bg: bg=${JSON.stringify(bgPx)} band=${JSON.stringify(bandPx)}`);
    assert.ok(
      Math.abs(holePx.r - bgPx.r) <= 5 && Math.abs(holePx.g - bgPx.g) <= 5 && Math.abs(holePx.b - bgPx.b) <= 5,
      `ring hole pixel must match canvas background (empty hole): bg=${JSON.stringify(bgPx)} hole=${JSON.stringify(holePx)}`
    );
    assert.equal(pageErrors.length, 0, `no uncaught page errors: ${JSON.stringify(pageErrors)}`);
    console.log('PASS artwork-trace-1210-live');
  } finally {
    await cdp.close();
  }
})();
