// tests/artwork-penplotter-1210-live.test.js — TASK 1210a (Slice 1) live end-to-end test in Pen Plotter:
//   1. Import multi-colour ring SVG -> 5 whole `artwork` shapes, 0 non-origin joints, underlay paths rendered.
//   2. Click/drag on artwork does not throw (R3).
//   3. Toolpath stage -> Fill all -> 3 fill toolpaths (red, blue, green), blue ring hole has 0 fill points.
//   4. Save & reload -> v4 document restores 5 whole artwork shapes + Fill all stays intact.
//   5. Break apart on selected group (R2) -> turns all 5 artwork shapes into pieces in 1 undo step, toast reports count,
//      paint + shapeStyles + toolpath targets preserved; Ctrl+Z restores the 5 artwork shapes.
//   6. Enter group, select single blue ring artwork -> Break apart -> breaks only that 1 shape ("Broke 1 shape into 8 pieces."),
//      other 4 remain artwork, and Toolpath still fills the broken-apart blue ring with empty hole.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const RING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="120mm" viewBox="0 0 180 120">
  <path d="M 10 10 L 55 10 L 55 50 L 10 50 Z" fill="#e02828" stroke="#e02828"/>
  <path d="M 15 65 C 15 55, 55 55, 55 65 C 55 95, 15 95, 15 65 Z" fill="#e02828" stroke="#e02828"/>
  <path d="M 70 10 L 125 10 L 125 65 L 70 65 Z M 85 25 L 110 25 L 110 50 L 85 50 Z" fill="#1e48d8" stroke="#1e48d8" fill-rule="evenodd"/>
  <circle cx="152" cy="40" r="18" fill="#15803d" stroke="#15803d"/>
  <path d="M 70 90 L 160 90 L 160 110" fill="none" stroke="#000000"/>
</svg>`;

await (async () => {
  const cdp = await launchBrowser({ tag: '1210a-penplotter', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const appUrl = `http://127.0.0.1:${port}/apps/penplotter/index.html`;
  const pageErrors = [];
  cdp.ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const desc = m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception';
      pageErrors.push(desc);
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
    const svg = document.getElementById('design-canvas');
    return worldToScreen(svg, { x: ${wx}, y: ${wy} });
  })()`);

  const clickAt = async (wx, wy, clickCount = 1) => {
    const pt = await worldToClient(wx, wy);
    await mouseEv('mouseMoved', pt.x, pt.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', pt.x, pt.y, { button: 'left', buttons: 1, clickCount });
    await mouseEv('mouseReleased', pt.x, pt.y, { button: 'left', buttons: 0, clickCount });
    await sleep(90);
    return pt;
  };

  const rightClickAt = async (wx, wy) => {
    const pt = await worldToClient(wx, wy);
    await mouseEv('mouseMoved', pt.x, pt.y, { button: 'none', buttons: 0 });
    await mouseEv('mousePressed', pt.x, pt.y, { button: 'right', buttons: 2, clickCount: 1 });
    await mouseEv('mouseReleased', pt.x, pt.y, { button: 'right', buttons: 0, clickCount: 1 });
    await sleep(120);
    return pt;
  };

  const inspectFill = () => evalJs(`(async () => {
    const { state, toolpathColor } = await import('/apps/penplotter/src/state.js');
    const { recalcPreview } = await import('/apps/penplotter/src/preview.js');
    const { buildPlotSvg } = await import('/apps/penplotter/src/export.js');
    recalcPreview();
    await new Promise((r) => setTimeout(r, 150));
    const layers = (state.preview.cache && state.preview.cache.polylineLayers) || [];
    const byId = new Map(layers.map((l) => [l.id, l.strokes]));
    const inBlueHole = ([x, y]) => x > 85.05 && x < 109.95 && y > 25.05 && y < 49.95;
    const countHole = (strokes) => {
      let n = 0;
      for (const st of strokes) {
        for (let i = 0; i < st.length; i++) {
          if (inBlueHole(st[i])) n++;
          if (i + 1 < st.length && inBlueHole([(st[i][0] + st[i + 1][0]) / 2, (st[i][1] + st[i + 1][1]) / 2])) n++;
        }
      }
      return n;
    };
    const fillTps = state.toolpaths.filter((t) => t.type === 'fill').map((t) => {
      const strokes = byId.get(t.id) || [];
      return { id: t.id, color: toolpathColor(t).toLowerCase(), targets: (t.targetShapeIds || []).slice(), strokes: strokes.length, holePts: countHole(strokes) };
    });
    const svg = buildPlotSvg() || '';
    const artPaths = document.querySelectorAll('#canvas g[data-layer="core-geometry"] path[data-shape-id]').length;
    return { fillTps, svgHasPolyline: svg.includes('<polyline'), artPaths };
  })()`);

  try {
    await resetBufferLive(cdp);
    await navigate(appUrl, 15000);
    await waitFor(`!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready', 15000);

    // ── 1. Whole import in Pen Plotter ──
    const imp = await evalJs(`(async () => {
      const { importFileToCore } = await import('/apps/penplotter/src/core-import.js');
      const res = importFileToCore(${JSON.stringify(RING_SVG)}, 'ring-1210a.svg', window.__sketch.controller);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const st = window.__sketch.controller.state;
      const underlayPaths = [...document.querySelectorAll('#pen-underlay path[data-shape-id]')].map((el) => ({
        id: el.getAttribute('data-shape-id'),
        fill: el.getAttribute('fill'),
        d: el.getAttribute('d') || '',
      }));
      return {
        ok: res.ok,
        imported: res.imported,
        shapes: st.shapes.map((s) => ({ id: s.id, type: s.type, subpaths: s.subpaths ? s.subpaths.length : 0, fillRule: s.fillRule, paint: s.paint })),
        jointCount: st.joints.size,
        underlayPaths,
      };
    })()`);
    assert.equal(imp.ok, true, 'SVG import succeeded');
    assert.equal(imp.imported, 5, `expected 5 whole artwork shapes, got ${imp.imported}`);
    assert.ok(imp.shapes.every((s) => s.type === 'artwork'), `every shape must be artwork: ${JSON.stringify(imp.shapes)}`);
    assert.equal(imp.jointCount, 1, `expected only j_origin (1 joint), got ${imp.jointCount}`);
    const blueShape = imp.shapes.find((s) => s.paint && s.paint.fill === '#1e48d8');
    assert.ok(blueShape && blueShape.subpaths === 2 && blueShape.fillRule === 'evenodd', `blue ring should have 2 subpaths + evenodd: ${JSON.stringify(blueShape)}`);
    assert.equal(imp.underlayPaths.length, 5, 'underlay renders 5 paths');
    assert.equal(imp.underlayPaths.filter((p) => p.fill && p.fill !== 'none').length, 4, '4 closed shapes have underlay fill');
    assert.equal(imp.underlayPaths.filter((p) => p.fill === 'none').length, 1, '1 open path has fill="none"');

    // ── 2. Click & drag on artwork in Design must NOT crash (R3) ──
    const pStart = await clickAt(10, 30);
    await mouseEv('mousePressed', pStart.x, pStart.y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouseEv('mouseMoved', pStart.x + 25, pStart.y + 15, { button: 'left', buttons: 1 });
    await sleep(60);
    await mouseEv('mouseReleased', pStart.x + 25, pStart.y + 15, { button: 'left', buttons: 0, clickCount: 1 });
    await sleep(80);
    assert.equal(pageErrors.length, 0, `clicking/dragging artwork must not throw: ${JSON.stringify(pageErrors)}`);

    // ── 3. Toolpath stage -> Fill all -> hole empty ──
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`);
    await waitFor(`!!document.getElementById('fillAllTp') && document.getElementById('toolpathPanel').getClientRects().length > 0`, 'Toolpath visible', 10000);
    await evalJs(`document.getElementById('fillAllTp').click()`);
    await sleep(250);
    const fill1 = await inspectFill();
    assert.equal(fill1.artPaths, 5, `Toolpath canvas draws 5 artwork paths, got ${fill1.artPaths}`);
    assert.equal(fill1.fillTps.length, 3, `Fill all creates 3 fill toolpaths: ${JSON.stringify(fill1.fillTps)}`);
    for (const c of ['#e02828', '#1e48d8', '#15803d']) {
      const tp = fill1.fillTps.find((t) => t.color === c);
      assert.ok(tp && tp.strokes > 0, `fill toolpath ${c} has strokes: ${JSON.stringify(tp)}`);
    }
    assert.equal(fill1.fillTps.find((t) => t.color === '#1e48d8').holePts, 0, 'blue ring hole is empty');
    assert.equal(fill1.svgHasPolyline, true, 'plot SVG has polylines');
    await shot('ring-after.png');

    // ── 4. Save (autosave buffer) & reload preserves v4 artwork shapes ──
    await cdp.flushAutosave();
    await navigate(appUrl, 15000);
    await waitFor(`!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready after reload', 15000);
    const afterReload = await evalJs(`(() => {
      const st = window.__sketch.controller.state;
      return { count: st.shapes.length, allArtwork: st.shapes.every((s) => s.type === 'artwork'), joints: st.joints.size };
    })()`);
    assert.equal(afterReload.count, 5, `5 artwork shapes survive reload, got ${afterReload.count}`);
    assert.equal(afterReload.allArtwork, true, 'all 5 shapes remain artwork after reload');
    assert.equal(afterReload.joints, 1, 'still 0 non-origin joints after reload');

    // ── 5. Break apart on selected GROUP (R2) -> pieces + paint + toolpath remap + Ctrl+Z ──
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="design"]').click()`);
    await waitFor(`document.getElementById('design-canvas').getClientRects().length > 0`, 'Design visible', 10000);
    await sleep(150);
    await clickAt(10, 30); // select the whole imported file group (5 artwork shapes)
    const selGroup = await evalJs(`window.__sketch.controller.state.selectedShapes.size`);
    assert.equal(selGroup, 5, `clicking imported artwork selects the 5-shape file group, got ${selGroup}`);

    await rightClickAt(10, 30);
    const menuItems = await evalJs(`[...document.querySelectorAll('.sk-context-item')].map((b) => ({ id: b.dataset.id, text: b.textContent.trim() }))`);
    assert.ok(menuItems.some((m) => m.id === 'geo-break-apart' && m.text === 'Break apart'), `context menu must include Break apart: ${JSON.stringify(menuItems)}`);
    await evalJs(`document.querySelector('.sk-context-item[data-id="geo-break-apart"]').click()`);
    await sleep(200);

    const afterBreakAll = await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      const st = window.__sketch.controller.state;
      const toast = [...document.querySelectorAll('#notification-container pre, .sk-toast, #toast')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ');
      const oldIds = ${JSON.stringify(imp.shapes.map((s) => s.id))};
      const staleTargets = state.toolpaths.flatMap((t) => (t.targetShapeIds || []).filter((id) => oldIds.includes(id)));
      return {
        total: st.shapes.length,
        artworkLeft: st.shapes.filter((s) => s.type === 'artwork').length,
        selectedCount: st.selectedShapes.size,
        allHavePaint: st.shapes.every((s) => s.paint && (s.paint.stroke || s.paint.fill)),
        allHaveStyle: st.shapes.every((s) => state.shapeStyles.has(s.id)),
        staleTargets,
        fillTargetCounts: state.toolpaths.filter((t) => t.type === 'fill').map((t) => (t.targetShapeIds || []).length),
        toast,
      };
    })()`);
    assert.equal(afterBreakAll.artworkLeft, 0, 'all 5 artwork shapes broken apart');
    assert.ok(afterBreakAll.total >= 15, `expected >= 15 pieces after Break apart, got ${afterBreakAll.total}`);
    assert.equal(afterBreakAll.selectedCount, afterBreakAll.total, 'broken-apart pieces are selected');
    assert.equal(afterBreakAll.allHavePaint, true, 'every piece kept its paint');
    assert.equal(afterBreakAll.allHaveStyle, true, 'every piece got its Pen Plotter shapeStyle');
    assert.deepEqual(afterBreakAll.staleTargets, [], 'no toolpath still targets old artwork ids');
    assert.ok(afterBreakAll.fillTargetCounts.every((n) => n > 0), `fill toolpaths remapped to piece ids: ${JSON.stringify(afterBreakAll.fillTargetCounts)}`);
    assert.match(afterBreakAll.toast, /Broke 5 shapes into \d+ pieces\./, `toast must report counts: ${afterBreakAll.toast}`);
    await shot('after-break-apart.png');

    // Ctrl+Z undoes Break apart in ONE step
    await evalJs(`window.__sketch.controller.state.undo()`);
    await sleep(150);
    const afterUndo = await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      const st = window.__sketch.controller.state;
      return {
        count: st.shapes.length,
        allArtwork: st.shapes.every((s) => s.type === 'artwork'),
        fillTargets: state.toolpaths.filter((t) => t.type === 'fill').map((t) => (t.targetShapeIds || []).length),
      };
    })()`);
    assert.equal(afterUndo.count, 5, 'Ctrl+Z restores 5 artwork shapes in 1 undo step');
    assert.equal(afterUndo.allArtwork, true, 'restored shapes are artwork');
    assert.deepEqual(afterUndo.fillTargets.sort(), [1, 1, 2], `Ctrl+Z restores original fill target counts: ${JSON.stringify(afterUndo.fillTargets)}`);

    // ── 6. Enter group, select ONE artwork (blue ring), Break apart just that 1 shape ──
    await clickAt(70, 30, 1);
    await clickAt(70, 30, 2); // double-click enters file group and selects blue ring
    await sleep(100);
    const selOne = await evalJs(`(() => {
      const st = window.__sketch.controller.state;
      return { entered: st.enteredGroupId, selected: [...st.selectedShapes] };
    })()`);
    assert.ok(selOne.entered, 'double-click entered file group');
    assert.equal(selOne.selected.length, 1, `selected 1 artwork inside group: ${JSON.stringify(selOne)}`);

    await rightClickAt(70, 30);
    await evalJs(`document.querySelector('.sk-context-item[data-id="geo-break-apart"]').click()`);
    await sleep(200);
    const afterBreakOne = await evalJs(`(() => {
      const st = window.__sketch.controller.state;
      const toast = [...document.querySelectorAll('#notification-container pre, .sk-toast, #toast')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ');
      return {
        artworkLeft: st.shapes.filter((s) => s.type === 'artwork').length,
        pieceCount: st.shapes.filter((s) => s.type !== 'artwork').length,
        toast,
      };
    })()`);
    assert.equal(afterBreakOne.artworkLeft, 4, 'other 4 shapes remain whole artwork');
    assert.equal(afterBreakOne.pieceCount, 8, 'blue ring broke into 8 line pieces');
    assert.match(afterBreakOne.toast, /Broke 1 shape into 8 pieces\./, `singular toast: ${afterBreakOne.toast}`);

    // Toolpath still fills the broken-apart blue ring with empty hole
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`);
    await waitFor(`document.getElementById('toolpathPanel').getClientRects().length > 0`, 'Toolpath visible', 10000);
    const fillAfterBreak = await inspectFill();
    const blueAfter = fillAfterBreak.fillTps.find((t) => t.color === '#1e48d8');
    assert.ok(blueAfter && blueAfter.strokes > 0 && blueAfter.holePts === 0, `broken-apart blue ring still fills with empty hole: ${JSON.stringify(blueAfter)}`);
    assert.equal(pageErrors.length, 0, `zero page errors throughout: ${JSON.stringify(pageErrors)}`);

    console.log('artwork-penplotter-1210-live: ALL PASSED');
  } finally {
    await cdp.close();
  }
})();
