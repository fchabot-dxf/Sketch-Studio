// tests/plot-svg-width-1203-node.test.js — TASK 1203: each pen group in the plot SVG carries that pen's own width.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { renderPlotSvg, PLOT_SVG_FORMAT } from '#core/plot/index.js';
import { state, initLayers, makeToolpath, makePlotColor } from '../apps/penplotter/src/state.js';
import { buildPlotSvg, buildGcodeEntries } from '../apps/penplotter/src/export.js';
import { PEN_WIDTH } from '../apps/penplotter/src/fields.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const widths = (svg) => [...svg.matchAll(/<g\b[^>]*\bstroke-width="([^"]*)"/g)].map(m => m[1]);

// 1. Pure writer: per-group width wins, the writer default applies when a group has none.
{
  const line = [[[0, 0], [10, 10]]];
  const svg = renderPlotSvg({ width: 50, height: 50, groups: [
    { name: 'A', color: '#f00', width: 0.3, polylines: line },
    { name: 'B', color: '#00f', width: 1.2, polylines: line },
    { name: 'C', color: '#000', polylines: line },
  ] });
  eq(widths(svg), ['0.3', '1.2', '0.5'], '1: per-group stroke-width, default 0.5 when absent');
  eq(widths(renderPlotSvg({ width: 5, height: 5, strokeWidth: 0.8, groups: [{ name: 'C', polylines: line }] })), ['0.8'], '1: strokeWidth is the fallback');
}

// 2. Pen Plotter: pens of different widths plus a No-pen group.
{
  initLayers();
  state.doc = { w: 100, h: 100 };
  state.coreSketch = null;
  const thin = makePlotColor('Thin', '#ff0000', 0.3);
  const thick = makePlotColor('Thick', '#0000ff', 1.2);
  state.plotColors = [thin, thick];
  state.artLayers = [{ id: 'al1', name: 'Art', visible: true, shapes: [
    { id: 's1', type: 'polyline', points: [[10, 10], [60, 10]] },
    { id: 's2', type: 'polyline', points: [[10, 30], [60, 30]] },
    { id: 's3', type: 'polyline', points: [[10, 50], [60, 50]] },
  ] }];
  const mk = (name, sid, pen) => {
    const tp = makeToolpath(name, 'outline', 'al1');
    tp.targetShapeIds = [sid];
    tp.plotColorId = pen ? pen.id : null;
    tp.export = true;
    return tp;
  };
  state.toolpaths = [mk('t', 's1', thin), mk('k', 's2', thick), mk('n', 's3', null)];
  const svg = buildPlotSvg();
  eq(widths(svg), ['0.3', '1.2', String(PEN_WIDTH.default)], '2: thin, thick, No pen = PEN_WIDTH.default');
}

// 3. The frozen exchange format (marker, mm root, group order = G-code file order, attributes, polylines only,
//    hatch lines identical to the G-code's drawn moves) on two pens of different widths plus a fill.
{
  initLayers();
  state.doc = { w: 120, h: 80 };
  state.coreSketch = null;
  const thin = makePlotColor('Thin', '#ff0000', 0.3);
  const thick = makePlotColor('Thick', '#0000ff', 1.2);
  state.plotColors = [thin, thick];
  state.artLayers = [{ id: 'al1', name: 'Art', visible: true, shapes: [
    { id: 'box', type: 'polyline', points: [[10, 10], [60, 10], [60, 50], [10, 50], [10, 10]] },
    { id: 'ln', type: 'polyline', points: [[70, 10], [110, 60]] },
    { id: 'free', type: 'polyline', points: [[10, 65], [50, 70]] },
  ] }];
  const mk = (name, type, sid, pen) => {
    const tp = makeToolpath(name, type, 'al1');
    tp.targetShapeIds = [sid];
    tp.plotColorId = pen ? pen.id : null;
    tp.export = true;
    if (type === 'fill') tp.fill = { pattern: 'zigzag', angle: 0, spacing: 5, offset: 0 };
    return tp;
  };
  state.toolpaths = [mk('thick line', 'outline', 'ln', thick), mk('thin fill', 'fill', 'box', thin), mk('free', 'outline', 'free', null)];
  state.settings.export_files = 'pen';

  const svg = buildPlotSvg();
  const gcode = buildGcodeEntries();
  console.log('gcode md5', createHash('md5').update(gcode.map(e => e.name + '\n' + e.content).join('\u0000')).digest('hex'));

  ok(PLOT_SVG_FORMAT === 'sketch-studio-plot/1', '3: marker constant');
  ok(svg.includes('<svg xmlns="http://www.w3.org/2000/svg" data-format="sketch-studio-plot/1" width="120mm" height="80mm" viewBox="0 0 120 80">'), '3: root marker + mm width/height/viewBox');
  ok(!svg.includes('transform') && !svg.includes('<path') && !/<g\b[^>]*>(?:(?!<\/g>)[\s\S])*<g\b/.test(svg), '3: no transform, no path, no nested g');
  const gTags = [...svg.matchAll(/<g\b([^>]*)>([\s\S]*?)<\/g>/g)];
  const attr = (s, n) => new RegExp(`${n}="([^"]*)"`).exec(s)[1];
  eq(gTags.map(g => attr(g[1], 'data-pen-name')), ['Thick', 'Thin', 'No pen'], '3: group order = first appearance');
  eq(gcode.map(e => e.name), ['1_Thick.gcode', '2_Thin.gcode', '3_no-pen.gcode'], '3: G-code file order matches group order');
  eq(gTags.map(g => attr(g[1], 'stroke')), ['#0000ff', '#ff0000', '#000000'], '3: stroke');
  eq(gTags.map(g => attr(g[1], 'stroke-width')), ['1.2', '0.3', String(PEN_WIDTH.default)], '3: stroke-width');
  eq(gTags.map(g => attr(g[1], 'fill')), ['none', 'none', 'none'], '3: fill none');
  for (const g of gTags) {
    const tags = [...g[2].matchAll(/<([A-Za-z]+)\b/g)].map(m => m[1]);
    ok(tags.length > 0 && tags.every(t => t === 'polyline'), '3: polylines only');
  }
  // Pen-down strokes of the G-code (y_svg = docH - y_gcode) vs the SVG polylines, point for point within 0.001.
  const strokesOf = (gc) => {
    const out = []; let cur = null, rapid = null;
    for (const line of gc.split(/\r?\n/)) {
      const m0 = /^G0 X([-\d.]+) Y([-\d.]+)/.exec(line);
      if (m0) { rapid = [+m0[1], +m0[2]]; continue; }
      if (/^G1 Z-/.test(line)) { cur = rapid ? [rapid] : []; continue; }
      if (/^G[01] Z\d/.test(line)) { if (cur && cur.length >= 2) out.push(cur); cur = null; continue; }
      const m1 = /^G1 X([-\d.]+) Y([-\d.]+)/.exec(line);
      if (m1 && cur) cur.push([+m1[1], +m1[2]]);
    }
    return out;
  };
  gTags.forEach((g, i) => {
    const polys = [...g[2].matchAll(/points="([^"]+)"/g)].map(m => m[1].split(' ').map(p => p.split(',').map(Number)));
    const strokes = strokesOf(gcode[i].content);
    eq(polys.length, strokes.length, `3: group ${i} polyline count = G-code strokes`);
    polys.forEach((pl, j) => {
      eq(pl.length, strokes[j].length, `3: group ${i} poly ${j} point count`);
      pl.forEach(([x, y], k) => {
        ok(Math.abs(x - strokes[j][k][0]) <= 0.001 && Math.abs(y - (state.doc.h - strokes[j][k][1])) <= 0.001, `3: group ${i} poly ${j} pt ${k}`);
      });
    });
  });
  const hatchPts = [...gTags[1][2].matchAll(/points="([^"]+)"/g)].reduce((n, m) => n + m[1].split(' ').length, 0);
  ok(hatchPts >= 8, `3: the fill is expanded into hatch lines (${hatchPts} points, zigzag at 5 mm over a 40 mm box)`);
}

console.log(`plot-svg-width-1203-node: ok (${checks} checks)`);
