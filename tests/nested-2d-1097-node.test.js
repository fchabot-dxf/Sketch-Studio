// tests/nested-2d-1097-node.test.js — TASK 1097 (BUG-710): the Export step's 2D view paints a stepped job's pockets shallowest at the back, deeper in front,
// whatever the file's order (apps/shaper/src/export-preview.js, the place TASK 743 re-stacks the outsides). A dome STL (Roughing, Step 4 mm, 5 levels), Nested:
//  1. THE FILE is untouched: the written SVG (plain and preview) is byte for byte the code before 1097's, for Shallow first AND Deepest first (md5 below, taken
//     on main f4a6568c); the view's list rows (file order: what the picks read) are the same bytes too.
//  2. THE VIEW: along the dome's centre line the element on top (the last painted whose fill covers the point: SVG's own painting rule, nonzero) is each ring's
//     own depth, the same in both orders; a tap picks the element on top, so each ring's pocket (the list row of that element is its depth).
//  3. Terraces too (the same re-stack): the topmost along the line is the same in both orders.
import assert from 'node:assert';
import crypto from 'node:crypto';
import { open } from './helpers/node-app.js';
import * as M from './helpers/stl-mesh.js';
import SettingsManager from '#core/settings-manager.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { mountExportPreview } from '../apps/shaper/src/export-preview.js';
import { V2_PLAN } from './helpers/plan-v2.js';
import { addOnRelief } from './relief-op-1078.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
SettingsManager.set('DOC_UNIT', 'mm');

// an SVG path's subpaths as polygons (M L C Z, absolute: the exporter's own commands; a cubic flattened in 12 steps)
function flatten(d) {
  const polys = []; let cur = null, p = [0, 0];
  const tok = d.match(/[MLCZ]|-?\d+(?:\.\d+)?/g); let i = 0; const num = () => Number(tok[i++]);
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') { cur = []; polys.push(cur); p = [num(), num()]; cur.push(p); }
    else if (c === 'L') { p = [num(), num()]; cur.push(p); }
    else if (c === 'C') {
      const a = [num(), num()], b = [num(), num()], e = [num(), num()];
      for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t; cur.push([0, 1].map((j) => u * u * u * p[j] + 3 * u * u * t * a[j] + 3 * u * t * t * b[j] + t * t * t * e[j])); }
      p = e;
    } else if (c !== 'Z') throw new Error('unexpected path command ' + c);
  }
  return polys;
}
const winding = (polys, x, y) => {
  let w = 0;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length], side = (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1);
    if (y1 <= y) { if (y2 > y && side > 0) w++; } else if (y2 <= y && side < 0) w--;
  }
  return w;
};

// [the file, the preview file, the list's text] md5 per case, taken on main f4a6568c (before 1097). TASK 1124: the files re-pinned (the list unchanged): the dome is sliced
// every 0.05 mm now (#core/stl-slice.js), so the material at a step depth (the union of every section above it) moves by at most the slicer's 0.05 mm simplify tolerance
// (tests/rough-order-1077-node.test.js TODAY_MD5's note); was a477b36d / c32b818c, 6565292f / 4e5124c1, 7a282994 / e8955590, c1570d99 / 03309c91
// TASK 1138 (advisor's ruling): an STL is sliced every 0.25 mm again (its Contour reads its height map): the files are main f4a6568c's again (the "was" above); 1124's were
// 2e1c256c / 5ea9fec0, 29c43bd0 / 61b7e130, 156aa2ed / 4a97474a, 771b9194 / 902fab92
// TASK 1143: RE-PINNED, every case and the list: the dome is an STL, its Roughing is cut on its height grid now (#core/relief-rough.js: pockets and loops; the
// Operations list counts them); Layout Nested is not read for such a part (the owner is removing it): nested = terraces, byte for byte. Were: nestedshallow a477b36d /
// c32b818c / b50d9374, nesteddeepest 6565292f / 4e5124c1 / beaf8757, terracesshallow 7a282994 / e8955590 / b50d9374, terracesdeepest c1570d99 / 03309c91 / beaf8757
const EXPECT = {
  nestedshallow: ['8e26ffebd74455ceda246694c9d325f5', 'dd8ef0d945873724816c40317741e7b8', '6e765af7f6208a196a5c96947e46f553'],
  nesteddeepest: ['db5bc5a472666aef0953f7b6a6df5d4b', '05e08cf55c187c9cb4e3f87aa74c481e', '345da29d776aa327d7466b2b35ae2878'],
  terracesshallow: ['8e26ffebd74455ceda246694c9d325f5', 'dd8ef0d945873724816c40317741e7b8', '6e765af7f6208a196a5c96947e46f553'],
  terracesdeepest: ['db5bc5a472666aef0953f7b6a6df5d4b', '05e08cf55c187c9cb4e3f87aa74c481e', '345da29d776aa327d7466b2b35ae2878'],
};
V2_PLAN.clear();
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  const st = app.state, doc = app.document;
  app.stl.openFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
  addOnRelief(app);
  const rec = [...V2_PLAN.values()].find((r) => r.levels);
  rec.stepDepth = 4; rec.toolDia = 6.35;
  let canvas, list, info;

  // the topmost pocket's depth at (x, y): the last in paint order whose fill covers the point
  const topOf = (x, y) => {
    let top = null;
    for (const el of canvas.querySelectorAll('.rv2d-doc path')) if (el.getAttribute('shaper:cutType') === 'pocket' && winding(flatten(el.getAttribute('d')), x, y) !== 0) top = el;
    return top && parseFloat(top.getAttribute('shaper:cutDepth'));
  };
  const results = {};
  for (const layout of ['nested', 'terraces']) for (const order of ['shallow', 'deepest']) {
    rec.roughLayout = layout; rec.roughOrder = order;
    canvas = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); list = doc.createElement('div'); info = doc.createElement('div');
    const file = shaperSvgOf(st, planEntries()), pv = shaperSvgOf(st, planEntries(), { preview: true });
    const ep = mountExportPreview({ canvas, list, info, getPreview: () => ({ svg: pv, ops: [] }), emptyText: 'none' });
    ep.refresh(layout + order);
    const shown = [...canvas.querySelectorAll('.rv2d-doc path')].filter((e) => e.getAttribute('shaper:cutType') === 'pocket');
    const filed = [...pv.matchAll(/shaper:cutDepth="([\d.]+)/g)].map((m) => Number(m[1]));
    console.log(`${layout} ${order}: file order ${filed.join(' ')} | painted ${shown.map((e) => parseFloat(e.getAttribute('shaper:cutDepth'))).join(' ')}`);
    const bb = [-12, 52], y = -26, tops = [];
    for (let x = bb[0] + 1; x < bb[1]; x += 0.5) tops.push(topOf(x, y));
    const runs = tops.filter((t, i) => i === 0 || t !== tops[i - 1]);
    console.log(`${layout} ${order}: along the centre line, on top: ${runs.join(' ')}`);
    results[layout + order] = { painted: shown.map((e) => parseFloat(e.getAttribute('shaper:cutDepth'))), runs, file: md5(file), preview: md5(pv), list: md5(list.textContent) };
    // a tap picks the element on top: each ring's pocket
    for (const d of new Set(tops.filter((t) => t !== null))) {
      const el = shown.find((e) => parseFloat(e.getAttribute('shaper:cutDepth')) === d);
      ok(el, `2 ${layout} ${order}: the ring of ${d} mm has its pocket`);
    }
  }
  for (const layout of ['nested', 'terraces']) {
    eq(results[layout + 'deepest'].runs, results[layout + 'shallow'].runs, `2 ${layout}: Deepest first shows the same rings on top as Shallow first`);
  }
  eq(results.nestedshallow.runs.filter((t) => t !== null).length >= 5, true, '2 nested: every level (4, 8, 12, 16, 20) is the top of some part of the line: ' + results.nestedshallow.runs);
  for (const [k, r] of Object.entries(results)) eq(r.painted, [...r.painted].sort((a, b) => a - b), `2 ${k}: painted shallowest at the back, deeper in front`);
  // the file and the list: the code before 1097's, byte for byte
  for (const [k, v] of Object.entries(EXPECT)) eq([results[k].file, results[k].preview, results[k].list], v, `1 ${k}: the file (plain, preview) and the list are the bytes before 1097`);
} finally { await app.close(); }
console.log(`nested-2d-1097-node: ok (${checks} checks)`);
