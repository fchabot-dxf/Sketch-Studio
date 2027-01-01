// tests/penplotter-autofill-1209-live.test.js — TASK 1209: Pen Plotter fills multi-piece closed loops
// (imported SVG / Trace Send to Design) AND has a "Fill all" button that creates one fill toolpath per
// fill colour for every filled #core shape without duplicating shapes already targeted by a fill toolpath.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

// Multi-colour SVG with:
//   - red (#e02828): a 4-line rect <path> + a curved cubic-bezier <path> (multi-piece loops!)
//   - blue (#1e48d8): a ring — outer 4-line rect <path> + inner 4-line hole <path> of the same colour
//   - green (#15803d): a single <circle> (already closed by itself — must fill once, not twice)
//   - black (#000000): an open stroke-only <path> (no fill — must be skipped by Fill all)
const TEST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="120mm" viewBox="0 0 180 120">
  <path d="M 10 10 L 55 10 L 55 50 L 10 50 Z" fill="#e02828" stroke="#e02828"/>
  <path d="M 15 65 C 15 55, 55 55, 55 65 C 55 95, 15 95, 15 65 Z" fill="#e02828" stroke="#e02828"/>
  <path d="M 70 10 L 125 10 L 125 65 L 70 65 Z M 85 25 L 110 25 L 110 50 L 85 50 Z" fill="#1e48d8" stroke="#1e48d8" fill-rule="evenodd"/>
  <circle cx="152" cy="40" r="18" fill="#15803d" stroke="#15803d"/>
  <path d="M 70 90 L 160 90 L 160 110" fill="none" stroke="#000000"/>
</svg>`;

await (async () => {
  const cdp = await launchBrowser({ tag: '1209-autofill', width: 1280, height: 800 });
  if (!cdp) { console.log('skipped: no headless Chrome/Edge binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const appUrl = `http://127.0.0.1:${port}/apps/penplotter/index.html`;

  const shot = async (name, clip = null) => {
    if (!process.env.EVIDENCE_DIR) return;
    fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
    const res = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    fs.writeFileSync(path.join(process.env.EVIDENCE_DIR, name), Buffer.from(res.data, 'base64'));
  };

  const importTestSvg = async () => {
    await evalJs(`(async () => {
      const { importFileToCore } = await import('/apps/penplotter/src/core-import.js');
      const res = importFileToCore(${JSON.stringify(TEST_SVG)}, 'autofill-1209.svg', window.__sketch.controller);
      if (!res || !res.ok || !res.imported) throw new Error('SVG import failed: ' + JSON.stringify(res));
    })()`);
    await waitFor(`window.__sketch.controller.state.shapes.length >= 12`, 'SVG shapes landed in #core sketch', 10000);
  };

  const openToolpathStage = async () => {
    await evalJs(`document.querySelector('.sk-header-tab[data-tab="toolpath"]').click()`);
    await waitFor(`!!document.getElementById('addFillTp') && document.getElementById('toolpathPanel').getClientRects().length > 0`, 'Toolpath stage visible', 10000);
  };

  const recalcAndInspect = () => evalJs(`(async () => {
    const { state, toolpathColor } = await import('/apps/penplotter/src/state.js');
    const { recalcPreview } = await import('/apps/penplotter/src/preview.js');
    const { buildGcodeEntries, buildPlotSvg } = await import('/apps/penplotter/src/export.js');
    recalcPreview();
    await new Promise((r) => setTimeout(r, 120));
    const layers = (state.preview.cache && state.preview.cache.polylineLayers) || [];
    const byId = new Map(layers.map((l) => [l.id, l.strokes]));
    const inBlueHole = ([x, y]) => x > 85.05 && x < 109.95 && y > 25.05 && y < 49.95;
    const countPointsInBlueHole = (strokes) => {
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
      return {
        id: t.id,
        name: t.name,
        color: toolpathColor(t).toLowerCase(),
        targets: (t.targetShapeIds || []).length,
        previewStrokes: strokes.length,
        pointsInBlueHole: countPointsInBlueHole(strokes),
      };
    });
    const prevMode = state.settings.export_files;
    state.settings.export_files = 'toolpath';
    const gcode = buildGcodeEntries().map((e) => ({ name: e.name, g1Count: (e.content.match(/^G1 X/gm) || []).length }));
    state.settings.export_files = prevMode;
    const svg = buildPlotSvg() || '';
    const toastEl = document.querySelector('.sk-toast, #toast');
    return {
      totalToolpaths: state.toolpaths.length,
      fillTps,
      gcode,
      hasPlotSvg: svg.includes('<polyline'),
      toast: toastEl ? toastEl.textContent.trim() : '',
    };
  })()`);

  try {
    // ── Phase 1 (Part A): Select all + "+ Fill" must hatch multi-piece closed SVG paths ──
    await resetBufferLive(cdp);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(appUrl, 15000);
    await waitFor(`!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready', 15000);
    await importTestSvg();
    await openToolpathStage();

    await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      state.selectedShapeIds = new Set(state.coreSketch.shapes.map((s) => s.id));
      document.getElementById('addFillTp').click();
    })()`);
    await sleep(150);
    const p1 = await recalcAndInspect();
    assert.equal(p1.fillTps.length, 3, `select-all + Fill should create 3 fill toolpaths (red, blue, green), got ${JSON.stringify(p1.fillTps)}`);
    for (const color of ['#e02828', '#1e48d8', '#15803d']) {
      const tp = p1.fillTps.find((t) => t.color === color);
      assert.ok(tp, `missing fill toolpath for ${color}: ${JSON.stringify(p1.fillTps)}`);
      assert.ok(tp.previewStrokes > 0, `fill toolpath ${color} produced 0 preview strokes (gap: multi-piece paths not closed into loops): ${JSON.stringify(p1.fillTps)}`);
    }
    const blueP1 = p1.fillTps.find((t) => t.color === '#1e48d8');
    assert.equal(blueP1.pointsInBlueHole, 0, `blue ring hole must have 0 fill points/midpoints inside, got ${blueP1.pointsInBlueHole}`);
    const gcodeWithMoves = p1.gcode.filter((g) => g.g1Count > 0);
    assert.equal(gcodeWithMoves.length, 3, `all 3 fill toolpaths must emit G1 draw moves in G-code, got ${JSON.stringify(p1.gcode)}`);
    console.log(`PASS Phase 1 (+Fill on multi-piece paths + hole empty): ${p1.fillTps.map((t) => `${t.color}:${t.previewStrokes}strokes`).join(', ')}, blueHolePts=${blueP1.pointsInBlueHole}`);

    // ── Phase 2 (Part C): "Fill all" button (no selection), idempotent on second click ──
    await resetBufferLive(cdp);
    await navigate(appUrl, 15000);
    await waitFor(`!!window.__sketch && !!window.__draw && document.getElementById('design-canvas')?.dataset.docReady === '1'`, 'Pen Plotter ready (phase 2)', 15000);
    await importTestSvg();
    await openToolpathStage();
    await sleep(250);
    await shot('fill-all-before.png');

    const btnInfo = await evalJs(`(() => {
      const b = document.getElementById('fillAllTp');
      if (!b) return null;
      const parent = b.parentElement;
      const siblings = parent ? [...parent.querySelectorAll('button')].map((x) => x.id) : [];
      return { text: b.textContent.trim(), title: b.getAttribute('title'), siblings };
    })()`);
    assert.ok(btnInfo, 'Fill all button (#fillAllTp) must exist in the Toolpath panel');
    assert.equal(btnInfo.text, 'Fill all', `button label must be "Fill all", got ${JSON.stringify(btnInfo.text)}`);
    assert.equal(btnInfo.title, 'One fill toolpath per fill colour, for every shape that has a fill', `button tooltip mismatch: ${JSON.stringify(btnInfo.title)}`);
    assert.ok(btnInfo.siblings.includes('addOutlineTp') && btnInfo.siblings.includes('addFillTp'), `Fill all must sit next to +Outline / +Fill, got ${JSON.stringify(btnInfo.siblings)}`);

    // Ensure nothing is selected before pressing Fill all
    await evalJs(`(async () => {
      const { state } = await import('/apps/penplotter/src/state.js');
      state.selectedShapeIds = new Set();
      document.getElementById('fillAllTp').click();
    })()`);
    await sleep(200);
    const p2 = await recalcAndInspect();
    assert.equal(p2.fillTps.length, 3, `Fill all creates 3 fill toolpaths (red, blue, green; skips stroke-only open path), got ${JSON.stringify(p2.fillTps)}`);
    for (const color of ['#e02828', '#1e48d8', '#15803d']) {
      const tp = p2.fillTps.find((t) => t.color === color);
      assert.ok(tp && tp.previewStrokes > 0, `Fill all toolpath ${color} must produce fill strokes: ${JSON.stringify(p2.fillTps)}`);
    }
    const blueP2 = p2.fillTps.find((t) => t.color === '#1e48d8');
    assert.equal(blueP2.pointsInBlueHole, 0, `Fill all blue ring hole must have 0 fill points/midpoints inside, got ${blueP2.pointsInBlueHole}`);
    assert.equal(p2.hasPlotSvg, true, 'Fill all produces polylines in plot.svg');
    await sleep(200);
    await shot('fill-all-after.png');

    // Capture zoomed crop of the blue ring (outer + inner hole) showing the hole is empty (TASK 1209b)
    if (process.env.EVIDENCE_DIR) {
      const ringClip = await evalJs(`(() => {
        const lines = [...document.querySelectorAll('[data-layer="core-geometry"] polyline[stroke="#1e48d8"]')];
        if (!lines.length) return null;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const el of lines) {
          const r = el.getBoundingClientRect();
          if (r.left < x0) x0 = r.left; if (r.top < y0) y0 = r.top;
          if (r.right > x1) x1 = r.right; if (r.bottom > y1) y1 = r.bottom;
        }
        const pad = 28;
        return { x: Math.max(0, Math.floor(x0 - pad)), y: Math.max(0, Math.floor(y0 - pad)), width: Math.ceil(x1 - x0 + pad * 2), height: Math.ceil(y1 - y0 + pad * 2), scale: 2 };
      })()`);
      if (ringClip) await shot('holes-after.png', ringClip);
    }

    // Second click on Fill all: adds nothing, toast says so
    await evalJs(`document.getElementById('fillAllTp').click()`);
    await sleep(150);
    const p2Again = await recalcAndInspect();
    assert.equal(p2Again.totalToolpaths, p2.totalToolpaths, `pressing Fill all twice must keep the same toolpath count (${p2.totalToolpaths}), got ${p2Again.totalToolpaths}`);
    assert.ok(p2Again.toast.length > 0 && /already|fill/i.test(p2Again.toast), `second Fill all click should toast that filled shapes are already covered, got ${JSON.stringify(p2Again.toast)}`);
    console.log(`PASS Phase 2 (Fill all): 3 fill toolpaths (${p2.fillTps.map((t) => `${t.color}:${t.previewStrokes}`).join(', ')}); 2nd click kept count=${p2Again.totalToolpaths}, toast=${JSON.stringify(p2Again.toast)}`);

    // Verify blue ring hole containment count (for HOLES report + screenshot)
    const holesInfo = await evalJs(`(async () => {
      const { state, shapeStyle } = await import('/apps/penplotter/src/state.js');
      const { findLoops } = await import('/packages/core/loop-finder.js');
      const { loopPolygon, polygonContains } = await import('/packages/core/loop-geometry.js');
      const cs = state.coreSketch;
      const loops = findLoops({ joints: cs.joints, shapes: cs.shapes, constraints: cs.constraints || [] });
      const shapeById = new Map(cs.shapes.map((s) => [s.id, s]));
      const polys = loops.map((l) => {
        const st = shapeStyle(l.edges[0]);
        return { id: l.id, color: st && st.fill ? st.fill.toLowerCase() : null, poly: loopPolygon(l, cs, shapeById) };
      });
      let nestedSameColor = 0;
      for (let i = 0; i < polys.length; i++) {
        for (let j = 0; j < polys.length; j++) {
          if (i === j || !polys[i].color || polys[i].color !== polys[j].color) continue;
          if (polygonContains(polys[j].poly, polys[i].poly)) { nestedSameColor++; break; }
        }
      }
      return { totalLoops: loops.length, nestedSameColor };
    })()`);
    console.log(`HOLES_CHECK ${JSON.stringify(holesInfo)}`);
  } finally {
    await cdp.close();
  }
})();
