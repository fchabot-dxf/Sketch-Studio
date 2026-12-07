// tests/contour-offset-1075-node.test.js — TASK 1075 (owner ruling 2026-11-30): Shaper's CONTOUR gets (1) the OFFSET (the same field Roughing has, declared on its
// cut type: CUT_TYPES contour params `cutOffset`, fields `offset`) and (2) the Wall side ON LINE for a drawn shape (#core/stepped-cut.js CONTOUR_WALL_SIDES: Inside |
// On line | Outside, each declaring the plain type its pass is made as; levelsCutAs reads it only where the shape's model does not say the side).
//  A. the declaration: the Offset param / field on the Contour; a Contour's operation key with offset 0 is the key before 1075 (stored orders keep matching).
//  B. the record the PREVIEW uses (effectiveCutRecord): a Contour keeps its offset; a Contour On line drops it, as the plain On line does (offsetMovesCut: false,
//     origin-rules.js `online-offset-centred`: the Origin does not offset an on-line path).
//  C. a drawn square in the Shaper node page (tests/helpers/node-app.js): its Contour (no cutOffset stored) exports the same bytes as before 1075; offset 0 = those
//     bytes; offset 0.5 mm = every Contour path carries shaper:cutOffset "0.500 mm" (inches: "0.020 in"), the outline unchanged; the preview's bit-centre path
//     moves by the offset (Inside: further in; Outside: further out); On line = cutType online, one pass per level, its centre ON the outline.
//  D. a levels (STL, tests/fixtures/mesh-897/cube.stl) Contour and a slope one: their model says the side (TASK 1138: an STL relief's Contour writes its bit-centre lines On line).
//  E. the hints: the Offset hint on a Contour says what it does there; Wall side names On line.
import assert from 'node:assert';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import { levelsCutAs, CONTOUR_WALL_SIDES } from '#core/stepped-cut.js';
import { CUT_TYPES, cutTypeHasParam, cutTypeHasField, effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { opKeyOf } from '../apps/shaper/src/operations.js';
import { keyOf, planEntries, fileShape, contourKeyOf, deriveKeyFootprints, loopsWithPolygons, planOwnedLoops, getPlanRecord } from '../apps/shaper/src/cut-plan.js';
import { addOnRelief } from './relief-op-1078.js'; // TASK 1078: a relief part's Roughing added as the user does
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { PARAM_HINTS, hintText } from '../apps/shaper/src/param-hints.js';
import { PICKED } from './bits-1111.js'; // TASK 1111

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

// ── A. the declaration ──
const contour = CUT_TYPES.find((t) => t.id === 'contour');
ok(cutTypeHasParam('contour', 'cutOffset'), 'A: the Contour declares the Offset param (its card shows the row, the preview reads it)');
ok(cutTypeHasField('contour', 'offset'), 'A: and the offset setting (two Contours with different offsets are two operations)');
eq(contour.params.indexOf('cutOffset'), contour.params.indexOf('cutDepth') + 1, 'A: right after the depth, as on Roughing');
eq(opKeyOf({ cutType: 'contour', toolDia: 3.175, cutterShape: 'ballnose' }), '["ballnose|3.175|","contour",{"steps":{"step":0.25}}]', 'A: a Contour with no offset: the key before 1075');
eq(opKeyOf({ cutType: 'contour', toolDia: 3.175, cutterShape: 'ballnose', cutOffset: 0 }), '["ballnose|3.175|","contour",{"steps":{"step":0.25}}]', 'A: offset 0: the same key');
eq(opKeyOf({ cutType: 'contour', toolDia: 3.175, cutterShape: 'ballnose', cutOffset: 0.5 }), '["ballnose|3.175|","contour",{"offset":0.5,"steps":{"step":0.25}}]', 'A: offset 0.5: its own key');
eq(CONTOUR_WALL_SIDES.map((w) => [w.id, w.label, w.cutAs]), [['inside', 'Inside', 'interior'], ['online', 'On line', 'online'], ['outside', 'Outside', 'exterior']], 'A: the wall sides: Inside | On line | Outside, each the plain type its pass is made as');

// ── B. the record the preview uses ──
eq(effectiveCutRecord({ cutType: 'contour', cutDepth: 5, cutOffset: 0.5, toolDia: 3.175 }).cutOffset, 0.5, 'B: a Contour keeps its offset (before 1075 the preview dropped it)');
eq(effectiveCutRecord({ cutType: 'contour', cutDepth: 5, cutOffset: 0.5, toolDia: 3.175, wallSide: 'outside' }).cutOffset, 0.5, 'B: Outside too');
eq(effectiveCutRecord({ cutType: 'contour', cutDepth: 5, cutOffset: 0.5, toolDia: 3.175, wallSide: 'online' }).cutOffset, 0, 'B: On line: the band stays centred, as the plain On line (offsetMovesCut: false)');
eq(effectiveCutRecord({ cutType: 'online', cutDepth: 5, cutOffset: 0.5, toolDia: 3.175 }).cutOffset, 0, 'B: (the plain On line, unchanged)');
eq(effectiveCutRecord({ cutType: 'exterior', cutDepth: 5, cutOffset: 0.5, toolDia: 3.175 }).cutOffset, 0.5, 'B: (a plain Outside, unchanged)');
eq(effectiveCutRecord({ cutType: 'roughing', cutDepth: 5, cutOffset: 0.5, toolDia: 6.35 }).cutOffset, 0.5, 'B: (a Roughing, unchanged)');

// ── D (core): the model says the side: levels / slope never cut On line ──
eq(levelsCutAs({ levelsOp: 'contour', wallSide: 'online' }), 'online', 'D: a drawn shape (no slope, no levels): On line');
eq(levelsCutAs({ levelsOp: 'contour', wallSide: 'online', levels: [{ z: 1, loops: [] }] }), 'exterior', 'D: levels: the model\'s sides (Outside along its material, Inside round its holes)');
eq(levelsCutAs({ levelsOp: 'contour', wallSide: 'online', slope: { kind: 'pocket' } }), 'interior', 'D: a pocket slope: Inside');
eq(levelsCutAs({ levelsOp: 'contour', wallSide: 'online', slope: { kind: 'outside' } }), 'exterior', 'D: an outside slope: Outside');
eq([undefined, 'inside', 'outside', 'bogus'].map((ws) => levelsCutAs({ levelsOp: 'contour', ...(ws ? { wallSide: ws } : {}) })), ['interior', 'interior', 'exterior', 'interior'], 'D: the sides before 1075 unchanged (none / unknown = Inside)');

// ── E. the hints ──
ok(/leaves? that much wood on every wall/i.test(hintText('cutOffset', { contour: true })) && /negative/i.test(hintText('cutOffset', { contour: true })), 'E: the Offset hint on a Contour: positive leaves wood on every wall, negative cuts further in: ' + hintText('cutOffset', { contour: true }));
eq(hintText('cutOffset', {}), 'Moves the cut this far from the line, toward its waste side: a part comes out bigger, a hole or pocket smaller. The arrows button switches the side. On line cuts ignore it.', 'E: the plain cuts\' Offset hint unchanged');
ok(/On line/.test(hintText('wallSide')) && PARAM_HINTS.wallSide.items.includes('wallSide:online') && PARAM_HINTS['wallSide:online'].label === 'On line', 'E: Wall side names On line (its hint, its items, its choice entry)');

// ── C + D in the Shaper node page ──
const elems = (svg) => svg.split('\n').map((line) => /<(path|circle) ([^>]*?)\/>/.exec(line)).filter(Boolean).map((m) => ({ tag: m[1], type: (/shaper:cutType="([^"]+)"/.exec(m[2]) || [])[1], depth: (/shaper:cutDepth="([^"]+)"/.exec(m[2]) || [])[1], offset: (/shaper:cutOffset="([^"]+)"/.exec(m[2]) || [])[1], geom: m[2].replace(/ (fill|stroke|shaper:[a-zA-Z]+)="[^"]*"/g, '') }));
const boxOf = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
// the Contour's export, before 1075 (origin/main e4303993), of the 40 x 40 square, depth 5, a 1/8 in ball nose, no cutOffset stored: one Inside pass along the outline
const BEFORE_1075 = [
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:shaper="http://www.shapertools.com/namespaces/shaper" width="40mm" height="40mm" viewBox="0 0 40 40">',
  '  <path d="M 0 0 L 40 0 L 40 40 L 0 40 Z" fill="#FFFFFF" stroke="#000000" shaper:cutType="inside" shaper:cutDepth="5.000 mm" shaper:cutOffset="0mm" shaper:toolDia="3.175 mm"/>',
  '</svg>',
].join('\n');
const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  const K = keyOf('loop', findLoops(st)[0].id), CK = contourKeyOf(K);
  const base = { cutType: 'contour', cutDepth: 5, toolDia: 3.175, cutterShape: 'ballnose', cutterAngle: 90, stepDepth: 0.25, ...PICKED }; // TASK 1111: it picked a bit
  const setContour = (rec) => fileShape(CK, rec, st, { join: false });
  const svg = () => shaperSvgOf(st, planEntries({ ticked: true }));
  const r = 3.175 / 2;
  const centreBox = () => {
    const { loops, loopPolys } = loopsWithPolygons(st);
    const d = deriveKeyFootprints(CK, getPlanRecord(CK), st, loops, loopPolys, planOwnedLoops(st, loops, loopPolys));
    const pts = d.footprints.flatMap((f) => (f.toolPaths || []).flatMap((c) => c.points));
    ok(pts.length > 0, 'C: the preview has a bit-centre path');
    return boxOf(pts);
  };
  const nearBox = (b, e, m) => b.forEach((v, i) => near(v, e[i], 0.02, `${m} [${i}]`));

  // C1. a saved Contour with NO cutOffset: exactly the bytes before 1075
  setContour({ ...base });
  ok(!('cutOffset' in getPlanRecord(CK)), 'C1: the stored Contour has no cutOffset');
  eq(svg(), BEFORE_1075, 'C1: a Contour with no cutOffset exports exactly as before 1075');
  nearBox(centreBox(), [r, r, 40 - r, 40 - r], 'C1: its preview centre path: the bit radius inside the outline');
  // C2. offset 0 = those bytes
  setContour({ ...base, cutOffset: 0 });
  eq(svg(), BEFORE_1075, 'C2: offset 0: the same bytes');
  // C3. offset 0.5 mm: every Contour path carries it, the outline unchanged; the preview moves the pass 0.5 mm further from the wall (wood left on it)
  setContour({ ...base, cutOffset: 0.5 });
  const e3 = elems(svg());
  eq(e3.map((e) => [e.type, e.depth, e.offset]), [['inside', '5.000 mm', '0.500 mm']], 'C3: offset 0.5 mm: the Contour path carries shaper:cutOffset "0.500 mm"');
  eq(e3.map((e) => e.geom), elems(BEFORE_1075).map((e) => e.geom), 'C3: the outline itself unchanged (the Origin offsets it)');
  nearBox(centreBox(), [r + 0.5, r + 0.5, 40 - r - 0.5, 40 - r - 0.5], 'C3: the preview path 0.5 mm further in (0.5 mm left on the wall)');
  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  eq(elems(svg()).map((e) => e.offset), ['0.020 in'], 'C3: in inches, the doc unit\'s form');
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  // C4. Outside with 0.5 mm: the preview path 0.5 mm further out
  setContour({ ...base, cutOffset: 0.5, wallSide: 'outside' });
  eq(elems(svg()).map((e) => [e.type, e.offset]), [['outside', '0.500 mm']], 'C4: Outside, offset 0.5 mm');
  nearBox(centreBox(), [-r - 0.5, -r - 0.5, 40 + r + 0.5, 40 + r + 0.5], 'C4: the preview path 0.5 mm further out');
  // C5. a negative offset cuts further in
  setContour({ ...base, cutOffset: -0.5 });
  eq(elems(svg()).map((e) => [e.type, e.offset]), [['inside', '-0.500 mm']], 'C5: offset -0.5 mm written');
  nearBox(centreBox(), [r - 0.5, r - 0.5, 40 - r + 0.5, 40 - r + 0.5], 'C5: the preview path 0.5 mm nearer the wall (cuts further in)');
  // C6. On line: the plain On line cut at each level (a drawn shape: one level at its depth), its centre ON the outline whatever the offset
  setContour({ ...base, wallSide: 'online' });
  const e6 = elems(svg());
  eq(e6.map((e) => [e.type, e.depth, e.offset]), [['online', '5.000 mm', '0mm']], 'C6: On line: shaper:cutType online, its level\'s depth');
  eq(e6.map((e) => e.geom), elems(BEFORE_1075).map((e) => e.geom), 'C6: along the outline');
  nearBox(centreBox(), [0, 0, 40, 40], 'C6: the bit centred on the outline');
  setContour({ ...base, wallSide: 'online', cutOffset: 0.5 });
  eq(elems(svg()).map((e) => [e.type, e.offset]), [['online', '0.500 mm']], 'C6: On line + offset: written as Studio writes it on an On line path (the Origin does not offset an on-line path)');
  nearBox(centreBox(), [0, 0, 40, 40], 'C6: and the band stays centred, as the plain On line cut');

  // D. an STL (levels) Contour with a stored On line: its model's sides, never On line
  app.stl.openFile(fs.readFileSync(new URL('./fixtures/mesh-897/cube.stl', import.meta.url)), 'cube.stl');
  addOnRelief(app); // TASK 1078: the part comes in in no operation: its Roughing added as the user does
  const lk = planEntries().map((e) => e.planKey).find((k) => !k.startsWith('contour:') && getPlanRecord(k) && getPlanRecord(k).levels);
  ok(lk, 'D: the STL part has levels');
  fileShape(contourKeyOf(lk), { ...base, cutDepth: 'unset', wallSide: 'online' }, st, { join: false });
  const types = [...new Set(elems(svg()).filter((e) => e.type !== 'pocket').map((e) => e.type))];
  // TASK 1138 (re-pinned): an STL relief's Contour is cut from its height map: every pass is the bit-CENTRE line, written On line at offset 0, whatever its Wall side
  // (the model says where the bit stands; tests/relief-contour-1138-node.test.js). Before 1138: Outside / Inside passes only (the polygon engine, still a Fusion part's).
  ok(types.length > 0 && types.every((t) => t === 'online') && elems(svg()).filter((e) => e.type === 'online').every((e) => e.offset === '0mm'), 'D: the STL\'s Contour: its bit-centre lines, On line at offset 0: ' + JSON.stringify(types));
} finally { await app.close(); }

console.log(`contour-offset-1075-node: ok (${checks} checks)`);
