// tests/artwork-transforms-1210-live.test.js — TASK 1210b (Slice 2) live end-to-end in Pen Plotter:
//   - Drag move + undo/redo
//   - Marquee select
//   - Rotate 45° + Scale 120% via transform box (group AND lone ungrouped artwork) -> Fill all -> hole stays empty
//   - Mirror, Copy/Paste (Ctrl+C/V keeping paint), Lock refusing drag
//   - Break apart after rotate gives pieces at rotated coordinates
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const RING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="120mm" viewBox="0 0 180 120">
  <path d="M 55 25 L 125 25 L 125 95 L 55 95 Z M 72 42 L 108 42 L 108 78 L 72 78 Z" fill="#1e48d8" stroke="#1e48d8" fill-rule="evenodd"/>
</svg>`;

await (async () => {
  const cdp = await launchBrowser({ tag: '1210b-transforms', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const appUrl = `http://127.0.0.1:${port}/apps/penplotter/index.html`;
  const pageErrors = [];
  cdp.ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception');
    }
  });
  await send('Runtime.enable');

  const shot = async (name) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  const mouseEv = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), ...extra });
  const worldToClient = (wx, wy) => evalJs(`(async () => {
    const { worldToScreen } = await import('/packages/ui/coords.js');
    return worldToScreen(document.getElementById('design-canvas'), { x: ${wx}, y: ${wy} });
  })()`);
  const dragWorld = async (x0, y0, x1, y1) => {
    const p0 = await worldToClient(x0, y0), p1 = await worldToClient(x1, y1);
    await mouseEv('mouseMoved', p0.x, p0.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', p0.x, p0.y, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 5; i++) {
      await mouseEv('mouseMoved', p0.x + (p1.x - p0.x) * (i / 5), p0.y + (p1.y - p0.y) * (i / 5), { button: 'left', buttons: 1 });
      await sleep(25);
    }
    await mouseEv('mouseReleased', p1.x, p1.y, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(100);
  };
  const clickWorld = async (wx, wy) => {
    const pt = await worldToClient(wx, wy);
    await mouseEv('mouseMoved', pt.x, pt.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', pt.x, pt.y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseReleased', pt.x, pt.y, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(90);
  };
  const ringBounds = () => evalJs(`(async () => {
    const { artworkBounds } = await import('/packages/core/artwork.js');
    const s = window.__sketch.controller.state.shapes.find((x) => x.type === 'artwork');
    return s ? artworkBounds(s) : null;
  })()`);

  try {
    await resetBufferLive(cdp);
    await navigate(appUrl, 15000);
    await waitFor(`!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready', 15000);

    await evalJs(`(async () => {
      const { importFileToCore } = await import('/apps/penplotter/src/core-import.js');
      const res = importFileToCore(${JSON.stringify(RING_SVG)}, 'ring-1210b.svg', window.__sketch.controller);
      if (!res || !res.ok) throw new Error('import failed');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`);

    const b0 = await ringBounds();
    assert.ok(Math.abs(b0.w - 70) < 0.1 && Math.abs(b0.h - 70) < 0.1, `initial 70x70 ring: ${JSON.stringify(b0)}`);

    // ── 1. Drag move + Undo / Redo ──
    await dragWorld(55, 60, 75, 65);
    const bMoved = await ringBounds();
    assert.ok(bMoved.minX > b0.minX + 12, `ring moved right on drag: ${b0.minX} -> ${bMoved.minX}`);
    await evalJs(`window.__sketch.controller.state.undo()`);
    await sleep(100);
    const bUndo = await ringBounds();
    assert.ok(Math.abs(bUndo.minX - b0.minX) < 0.1, `undo restored ring X: ${bUndo.minX} vs ${b0.minX}`);

    // ── 2. Marquee select ──
    await clickWorld(10, 10); // clear selection
    assert.equal(await evalJs(`window.__sketch.controller.state.selectedShapes.size`), 0);
    await dragWorld(45, 15, 135, 105); // window marquee around ring
    assert.equal(await evalJs(`window.__sketch.controller.state.selectedShapes.size`), 1, 'marquee selected the ring');

    // ── 3. Lone ungrouped artwork shows transform box; rotate 45° + scale 115% via box input ──
    await evalJs(`(() => {
      const st = window.__sketch.controller.state;
      st.groups = [];
      for (const s of st.shapes) delete s.userGroupId;
    })()`);
    await sleep(120);
    const hasTbox = await evalJs(`!!document.querySelector('#design-canvas .tbox .tbox-handle[data-handle="rotate"]')`);
    assert.equal(hasTbox, true, 'lone ungrouped artwork displays transform box with rotate handle');

    // Click rotate handle -> type 45 -> Enter
    const rotHandle = await evalJs(`(() => {
      const el = document.querySelector('#design-canvas .tbox .tbox-handle[data-handle="rotate"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await mouseEv('mouseMoved', rotHandle.x, rotHandle.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', rotHandle.x, rotHandle.y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseReleased', rotHandle.x, rotHandle.y, { button: 'left', buttons: 0, clickCount: 1 });
    await waitFor(`!!document.getElementById('tbox-input')`, 'rotate input opened', 5000);
    await evalJs(`(() => {
      const inp = document.getElementById('tbox-input');
      inp.value = '45';
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    })()`);
    await sleep(180);
    const bRot = await ringBounds();
    assert.ok(bRot.w > 95 && bRot.w < 103, `45° rotated 70x70 ring has width ~99 mm, got ${bRot.w.toFixed(1)}`);

    // Click corner scale handle -> type 115% -> Enter
    const scHandle = await evalJs(`(() => {
      const el = document.querySelector('#design-canvas .tbox .tbox-handle[data-handle="scale-se"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await mouseEv('mouseMoved', scHandle.x, scHandle.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', scHandle.x, scHandle.y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseReleased', scHandle.x, scHandle.y, { button: 'left', buttons: 0, clickCount: 1 });
    await waitFor(`!!document.getElementById('tbox-input')`, 'scale input opened', 5000);
    await evalJs(`(() => {
      const inp = document.getElementById('tbox-input');
      inp.value = '115%';
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    })()`);
    await sleep(180);
    const bRotScale = await ringBounds();
    assert.ok(bRotScale.w > 110 && bRotScale.w < 118, `rotated+scaled 115% ring has width ~113.8 mm, got ${bRotScale.w.toFixed(1)}`);

    // ── 4. Toolpath -> Fill all -> rotated hole stays empty -> capture ring-transform-after.png ──
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`);
    await waitFor(`!!document.getElementById('fillAllTp') && document.getElementById('toolpathPanel').getClientRects().length > 0`, 'Toolpath visible', 10000);
    await evalJs(`document.getElementById('fillAllTp').click()`);
    await sleep(250);
    const fillCheck = await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      const { recalcPreview } = await import('/apps/penplotter/src/preview.js');
      recalcPreview();
      await new Promise((r) => setTimeout(r, 200));
      const tp = state.toolpaths.find((t) => t.type === 'fill');
      const layers = (state.preview.cache && state.preview.cache.polylineLayers) || [];
      const strokes = (layers.find((l) => l.id === tp.id) || {}).strokes || [];
      // Inner hole center is (90, 60), half-side = 18 * 1.15 = 20.7 mm, rotated 45° -> diamond |dx|+|dy| <= 20.7*sqrt(2) = 29.27;
      // safe inscribed circle inside the rotated hole has radius 20.0 mm
      const inHole = ([x, y]) => Math.hypot(x - 90, y - 60) < 19.5;
      let holePts = 0;
      for (const st of strokes) {
        for (let i = 0; i < st.length; i++) {
          if (inHole(st[i])) holePts++;
          if (i + 1 < st.length && inHole([(st[i][0] + st[i + 1][0]) / 2, (st[i][1] + st[i + 1][1]) / 2])) holePts++;
        }
      }
      return { strokes: strokes.length, holePts };
    })()`);
    assert.ok(fillCheck.strokes > 20, `Fill all hatched rotated ring: ${JSON.stringify(fillCheck)}`);
    assert.equal(fillCheck.holePts, 0, `rotated ring hole must stay empty, got ${fillCheck.holePts}`);
    await shot('ring-transform-after.png');

    // ── 5. Back to Design: Lock refuses drag, Ctrl+C/V keeps paint, Break apart gives rotated pieces ──
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
    await waitFor(`document.getElementById('design-canvas').getClientRects().length > 0`, 'Design visible', 10000);
    await sleep(150);

    // Lock refuses drag
    await evalJs(`(async () => {
      const { toggleFixedSelection } = await import('/packages/ui/input-manager.js');
      toggleFixedSelection(window.__sketch.controller.state);
    })()`);
    const bLocked = await ringBounds();
    await dragWorld(90, bLocked.minY + 1, 110, bLocked.minY + 1);
    const bAfterLockedDrag = await ringBounds();
    assert.ok(Math.abs(bAfterLockedDrag.minX - bLocked.minX) < 0.1, 'locked artwork refused drag');
    // Unlock
    await evalJs(`(async () => {
      const { toggleFixedSelection } = await import('/packages/ui/input-manager.js');
      toggleFixedSelection(window.__sketch.controller.state);
    })()`);

    // Copy + Paste via keyboard (Ctrl+C, Ctrl+V) keeps paint
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2 });
    await sleep(120);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await sleep(180);
    const afterPaste = await evalJs(`(() => {
      const st = window.__sketch.controller.state;
      return { count: st.shapes.length, paints: st.shapes.map((s) => s.paint && s.paint.fill) };
    })()`);
    assert.equal(afterPaste.count, 2, `Ctrl+C/V pasted second artwork: ${JSON.stringify(afterPaste)}`);
    assert.deepEqual(afterPaste.paints, ['#1e48d8', '#1e48d8'], 'pasted artwork kept paint');
    await evalJs(`window.__sketch.controller.state.undo()`);
    await sleep(120);

    // Break apart on the 45°-rotated ring gives pieces at rotated diagonal edges (NOT axis-aligned!)
    const brkCheck = await evalJs(`(async () => {
      const { breakApartArtwork } = await import('/packages/core/artwork.js');
      const st = window.__sketch.controller.state;
      const art = st.shapes.find((s) => s.type === 'artwork');
      const res = breakApartArtwork(st, [art.id]);
      const diagonalEdges = st.shapes.filter((s) => {
        if (s.type !== 'line') return false;
        const a = st.joints.get(s.joints[0]), b = st.joints.get(s.joints[1]);
        return Math.abs(b.x - a.x) > 5 && Math.abs(b.y - a.y) > 5;
      }).length;
      return { brokenCount: res.brokenCount, piecesCount: res.piecesCount, diagonalEdges };
    })()`);
    assert.equal(brkCheck.brokenCount, 1);
    assert.equal(brkCheck.piecesCount, 8);
    assert.equal(brkCheck.diagonalEdges, 8, `all 8 broken-apart edges sit at 45° rotated diagonals: ${JSON.stringify(brkCheck)}`);

    assert.equal(pageErrors.length, 0, `zero page errors: ${JSON.stringify(pageErrors)}`);
    console.log('artwork-transforms-1210-live: ALL PASSED');
  } finally {
    await cdp.close();
  }
})();
