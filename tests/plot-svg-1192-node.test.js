// tests/plot-svg-1192-node.test.js — TASK 1192: pure plot SVG writer (#core/plot renderPlotSvg) and Pen Plotter's
// shared per-pen grouping (apps/penplotter/src/export.js toolpathsByPen + buildPlotSvg).
import assert from 'node:assert/strict';
import { renderPlotSvg, NO_PEN_NAME, NO_PEN_COLOR } from '#core/plot/index.js';
import { state, initLayers, makeToolpath, makePlotColor } from '../apps/penplotter/src/state.js';
import { buildGcodeEntries, buildPlotSvg, toolpathsByPen } from '../apps/penplotter/src/export.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

// Minimal standalone XML well-formedness checker (no external dependency):
// checks XML declaration, comments, self-closing / paired tag nesting, quoted attributes, no unescaped < or & in attrs.
function assertWellFormedXml(xml, label) {
  const withoutDecl = xml.replace(/^<\?xml[^?]*\?>\s*/, '');
  const withoutComments = withoutDecl.replace(/<!--[\s\S]*?-->/g, '');
  const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"<]*")*)\s*(\/?)>/g;
  const stack = [];
  let pos = 0;
  let m;
  while ((m = tagRe.exec(withoutComments)) !== null) {
    const between = withoutComments.slice(pos, m.index);
    assert.equal(between.trim(), '', `${label}: unexpected text/malformed markup between tags: ${JSON.stringify(between)}`);
    const [, closing, tag, attrs, selfClosing] = m;
    // Every '&' in attribute values must be a valid XML entity reference
    const attrValRe = /="([^"]*)"/g;
    let am;
    while ((am = attrValRe.exec(attrs)) !== null) {
      const badAmp = am[1].replace(/&(amp|quot|lt|gt|apos|#\d+|#x[0-9a-fA-F]+);/g, '');
      assert(!badAmp.includes('&'), `${label}: unescaped & in attribute on <${tag}>: ${am[1]}`);
    }
    if (closing) {
      const top = stack.pop();
      assert.equal(top, tag, `${label}: mismatched closing </${tag}> (expected </${top}>)`);
    } else if (!selfClosing) {
      stack.push(tag);
    }
    pos = tagRe.lastIndex;
  }
  assert.equal(withoutComments.slice(pos).trim(), '', `${label}: trailing unparsed content: ${JSON.stringify(withoutComments.slice(pos))}`);
  assert.equal(stack.length, 0, `${label}: unclosed tags: ${JSON.stringify(stack)}`);
  checks++;
}

// ── 1. Pure builder: renderPlotSvg ──
{
  const svg = renderPlotSvg({
    width: 210,
    height: 297.5,
    groups: [
      { name: 'Red & Fine "0.5"', color: '#e11d48', polylines: [[[10, 10], [50.12349, 10], [50.12349, 40.0001]]] },
      { name: '2B Pencil', color: '#334155', polylines: [[[-0.0001, 20], [100, 20]]] },
      { name: NO_PEN_NAME, color: NO_PEN_COLOR, polylines: [[[5, 5], [15, 25]]] },
    ],
  });

  assertWellFormedXml(svg, 'pure renderPlotSvg');
  ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), '1: XML header');
  ok(/<!--[^>]*\bmm\b[^>]*Y down[^>]*-->/i.test(svg), '1: top comment states units mm and Y down');
  ok(svg.includes('<svg xmlns="http://www.w3.org/2000/svg" data-format="sketch-studio-plot/1" width="210mm" height="297.5mm" viewBox="0 0 210 297.5">'), '1: root svg has mm width/height and matching viewBox');

  const gTags = [...svg.matchAll(/<g\b([^>]*)>([\s\S]*?)<\/g>/g)];
  eq(gTags.length, 3, '1: one <g> per pen in order');

  const attr = (s, name) => {
    const mm = new RegExp(`${name}="([^"]*)"`).exec(s);
    return mm ? mm[1] : null;
  };
  eq(gTags.map(g => attr(g[1], 'data-pen-name')), ['Red &amp; Fine &quot;0.5&quot;', '2B Pencil', 'No pen'], '1: pen names preserved & XML-escaped in order');
  eq(gTags.map(g => attr(g[1], 'stroke')), ['#e11d48', '#334155', '#000000'], '1: pen stroke colors preserved (No pen = #000000)');
  eq(gTags.map(g => attr(g[1], 'fill')), ['none', 'none', 'none'], '1: fill="none" on every group');
  const ids = gTags.map(g => attr(g[1], 'id'));
  eq(new Set(ids).size, 3, '1: unique group ids');
  for (const id of ids) ok(/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id), `1: valid XML id slug: ${id}`);
  eq(ids[2], 'no-pen', '1: No pen group id is no-pen');

  // Inside <g>: ONLY <polyline points="..."/>; no transform, no fill on children, no text, no curves
  ok(!svg.includes('transform='), '1: no transforms anywhere');
  ok(!svg.includes('<text'), '1: no text elements');
  ok(!svg.includes('<path'), '1: uses polyline only (no curves)');
  ok(!svg.includes('-0,') && !svg.includes(',-0'), '1: no negative zero');
  for (const g of gTags) {
    const children = [...g[2].matchAll(/<([A-Za-z_][\w:-]*)\b([^>/]*)\/?>/g)];
    ok(children.length >= 1, '1: group has polylines');
    for (const [, tag, ca] of children) {
      eq(tag, 'polyline', '1: only <polyline> inside <g>');
      ok(/^\s*points="[^"]+"\s*$/.test(ca), `1: polyline carries only points attr: ${ca}`);
    }
  }
  // Y is NOT flipped (y=10 stays y=10) and rounded to 3 decimals
  ok(gTags[0][2].includes('points="10,10 50.123,10 50.123,40"'), `1: Y not flipped & 3-decimal rounding: ${gTags[0][2]}`);
  ok(gTags[1][2].includes('points="0,20 100,20"'), `1: -0.0001 normalizes to 0: ${gTags[1][2]}`);
}

// ── 2. Shared grouping + buildPlotSvg parity with buildGcodeEntries ──
{
  initLayers();
  state.doc = { w: 180, h: 120 };
  state.coreSketch = null;
  const red = makePlotColor('Red Pen', '#ff0000');
  const blue = makePlotColor('Blue Pen', '#0000ff');
  state.plotColors = [red, blue];
  state.artLayers = [{
    id: 'al1', name: 'Art', visible: true,
    shapes: [
      { id: 'sh_r', type: 'polyline', points: [[10, 10], [60, 10], [60, 50], [10, 50], [10, 10]] },
      { id: 'sh_b', type: 'polyline', points: [[80, 15], [140, 15], [140, 45], [80, 45], [80, 15]] },
      { id: 'sh_n', type: 'polyline', points: [[20, 80], [120, 95]] },
      { id: 'sh_off', type: 'polyline', points: [[5, 110], [50, 110]] },
    ],
  }];
  const mk = (name, type, sid, pen, exp = true) => {
    const tp = makeToolpath(name, type, 'al1');
    tp.targetShapeIds = [sid];
    tp.plotColorId = pen ? pen.id : null;
    tp.export = exp;
    if (type === 'fill') tp.fill = { pattern: 'zigzag', angle: 0, spacing: 10, offset: 0 };
    return tp;
  };
  // Blue appears first in toolpath panel, then Red, then another Blue (fill), then No pen, then export-off
  state.toolpaths = [
    mk('Blue outline', 'outline', 'sh_b', blue, true),
    mk('Red outline', 'outline', 'sh_r', red, true),
    mk('Blue fill', 'fill', 'sh_b', blue, true),
    mk('Unassigned', 'outline', 'sh_n', null, true),
    mk('Disabled', 'outline', 'sh_off', red, false),
  ];

  // Even when export_files is 'toolpath', plot SVG still groups per pen in first-appearance order
  state.settings.export_files = 'toolpath';
  const byPen = toolpathsByPen();
  eq(byPen.map(g => g.pen ? g.pen.name : null), ['Blue Pen', 'Red Pen', null], '2: toolpathsByPen follows first appearance in panel');
  eq(byPen[0].items.map(it => it.tp.name), ['Blue outline', 'Blue fill'], '2: second Blue toolpath merges into first Blue group');

  const svg = buildPlotSvg();
  assertWellFormedXml(svg, 'buildPlotSvg');
  ok(svg.includes('width="180mm" height="120mm" viewBox="0 0 180 120"'), '2: doc dimensions in mm');

  // Compare against per-pen G-code moves
  state.settings.export_files = 'pen';
  const gcodeEntries = buildGcodeEntries();
  eq(gcodeEntries.map(e => e.name), ['1_Blue_Pen.gcode', '2_Red_Pen.gcode', '3_no-pen.gcode'], '2: per-pen G-code entries');

  const gTags = [...svg.matchAll(/<g\b([^>]*)>([\s\S]*?)<\/g>/g)];
  eq(gTags.length, gcodeEntries.length, '2: same number of pen groups as per-pen G-code');
  eq(gTags.map(g => /data-pen-name="([^"]*)"/.exec(g[1])[1]), ['Blue Pen', 'Red Pen', 'No pen'], '2: same pen order as per-pen G-code');

  // Parse pen-down strokes from G-code and compare point counts & coordinates (y_svg = docH - y_gcode)
  function parseGcodeStrokes(gc) {
    const strokes = [];
    let cur = null, lastRapid = null;
    for (const line of gc.split(/\r?\n/)) {
      const m0 = /^G0 X([-\d.]+) Y([-\d.]+)/.exec(line);
      if (m0) { lastRapid = [+m0[1], +m0[2]]; continue; }
      if (/^G1 Z-/.test(line)) { cur = lastRapid ? [lastRapid] : []; continue; }
      if (/^G[01] Z\d/.test(line)) { if (cur && cur.length >= 2) strokes.push(cur); cur = null; continue; }
      const m1 = /^G1 X([-\d.]+) Y([-\d.]+)/.exec(line);
      if (m1 && cur) cur.push([+m1[1], +m1[2]]);
    }
    return strokes;
  }
  function parseSvgPolylines(inner) {
    return [...inner.matchAll(/<polyline points="([^"]+)"\/>/g)].map(m =>
      m[1].trim().split(/\s+/).map(p => p.split(',').map(Number))
    );
  }
  for (let i = 0; i < gTags.length; i++) {
    const gcStrokes = parseGcodeStrokes(gcodeEntries[i].content);
    const svgPolys = parseSvgPolylines(gTags[i][2]);
    eq(svgPolys.length, gcStrokes.length, `2: group ${i} polyline count matches G-code stroke count`);
    for (let j = 0; j < svgPolys.length; j++) {
      eq(svgPolys[j].length, gcStrokes[j].length, `2: group ${i} poly ${j} point count matches G-code`);
      for (let k = 0; k < svgPolys[j].length; k++) {
        const [sx, sy] = svgPolys[j][k];
        const [gx, gy] = gcStrokes[j][k];
        ok(Math.abs(sx - gx) <= 0.002, `2: group ${i} poly ${j} pt ${k} x match (${sx} vs ${gx})`);
        ok(Math.abs(sy - (state.doc.h - gy)) <= 0.002, `2: group ${i} poly ${j} pt ${k} y not flipped (${sy} vs ${state.doc.h - gy})`);
      }
    }
  }

  // Empty state: all toolpaths export=false -> buildPlotSvg returns null
  for (const tp of state.toolpaths) tp.export = false;
  eq(buildPlotSvg(), null, '2: buildPlotSvg returns null when nothing is exportable');
}

console.log(`plot-svg-1192-node: ok (${checks} checks)`);
