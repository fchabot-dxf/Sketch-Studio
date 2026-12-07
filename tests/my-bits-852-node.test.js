// tests/my-bits-852-node.test.js — TASK 852 (owner turns 3180-3184): the tool table is "My bits", built from bit-type TEMPLATES, + the BOWL (corner-radius) bit.
//  1. names: the user-visible "Tool table" is "My bits" (all from the param-hints table).
//  2. the first-use bits are the five inch END MILLS (1/16, 1/8, 1/4, 3/8, 1/2); a stored table is kept exactly (read and re-saved unchanged).
//  3. the bowl type: its fields, its validation lines, its name suggestion (suggestBitName for every type), the "this is a ball nose" note.
//  4. cutterHeightAt / cutterProfile for the bowl: flat floor, corner, edge; cornerRadius = diameter / 2 is the ball nose.
//  5. an operation with a bowl bit: the record's copy (cornerRadius), the 3D item's shape, save / load, the export = the same end mill's export; a copy whose bit left My bits.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { elOf, menuRows } from './bit-menu-1148.js'; // TASK 1148
import { worldToScreen } from '#ui/coords.js';
import SettingsManager, { createSettingsManager } from '#core/settings-manager.js';
import { parse as parseUnit } from '#core/units.js';
import { cutterHeightAt, cutterProfile, isShapedCutter } from '#core/cutter-profile.js';
import { DEFAULT_BITS, validateBit, normalizeBit, loadBits, saveBits, recordFieldsOf, suggestBitName, bitNote, bitSummary, BIT_RECORD_FIELDS, TOOL_TABLE_KEY } from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { hintLabel, hintText } from '../apps/shaper/src/param-hints.js';
import { planEntries, planReliefItems } from '../apps/shaper/src/cut-plan.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { toolOf } from '../apps/shaper/src/operations.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { buildRelief } from '#core/relief-model.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const IN = (t) => parseUnit(t, 'in');

// ── 1. the names ──
{
  eq([hintLabel('toolTable'), hintLabel('toolTableEdit')], ['My bits', 'Edit my bits…'], 'the window title and the Bit menu entry');
  const keys = ['toolTable', 'toolTableEdit', 'toolBit', 'ttAdd', 'ttSave', 'ttType', 'cutterShape:taperball', 'cutterShape:taperflat', 'cutterShape:bowl'];
  const bad = keys.filter((k) => /tool table/i.test(`${hintText(k)} ${hintLabel(k)}`));
  eq(bad, [], 'no hint says "tool table" any more');
  console.log('1 names: ok');
}

// ── 2. the defaults ──
{
  eq(DEFAULT_BITS.map((b) => [b.name, b.type, b.unit, b.diameter]), [
    ['1/16 in end mill', 'endmill', 'in', IN('1/16')], ['1/8 in end mill', 'endmill', 'in', IN('1/8')], ['1/4 in end mill', 'endmill', 'in', IN('1/4')],
    ['3/8 in end mill', 'endmill', 'in', IN('3/8')], ['1/2 in end mill', 'endmill', 'in', IN('1/2')],
  ], 'first use: exactly the five inch end mills');
  eq(loadBits(createSettingsManager({ storage: memStorage() })).map((b) => b.name), DEFAULT_BITS.map((b) => b.name), 'nothing stored: those five');
  // a user who already has a stored table (the old defaults, with a ball nose and a V-bit) keeps it exactly
  const storage = memStorage(), s = createSettingsManager({ storage });
  const old = [
    { id: 'em-3mm', name: '3 mm end mill', type: 'endmill', unit: 'mm', diameter: 3 }, { id: 'bn-1-8in', name: '1/8 in ball nose', type: 'ballnose', unit: 'in', diameter: IN('1/8') },
    { id: 'vb-60', name: '60° V-bit', type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60 },
  ];
  s.set(TOOL_TABLE_KEY, { v: 1, bits: old }, { persist: 'local' });
  const before = JSON.stringify(s.get(TOOL_TABLE_KEY));
  const again = createSettingsManager({ storage });
  const SRC = { 'em-3mm': { kind: 'catalogue', id: 'cat-em-3mm' }, 'bn-1-8in': { kind: 'catalogue', id: 'cat-bn-1-8in' }, 'vb-60': { kind: 'catalogue', id: 'cat-vbit-1-4in-60-02' } }; // TASK 1112: a v 1 table's catalogue sizes read as pre-programmed (legacySource)
  eq(loadBits(again), old.map((b) => ({ ...normalizeBit(b.type === 'vbit' ? { tipWidth: 0.508, ...b } : b), ...(SRC[b.id] ? { source: SRC[b.id] } : {}) })), 'a stored table reads a V-bit without tipWidth as 0.508 mm (TASK 1112: and the catalogue sizes as pre-programmed)');
  eq(JSON.stringify(again.get(TOOL_TABLE_KEY)), before, 'reading it writes nothing');
  console.log('2 defaults: ok');
}

// ── 3. the bowl type ──
{
  const bowl = CUTTER_SHAPES.find((t) => t.id === 'bowl');
  ok(bowl && !('custom' in bowl), 'the bowl type exists (a type of My bits; TASK 1111: no Custom bit, no custom flags)');
  eq(bowl.fields, ['diameter', 'cornerRadius'], 'its fields');
  eq(hintLabel('cutterShape:bowl'), 'bowl bit', 'its label (TASK 1112: "bowl bit"; its sizes are Diameter and Radius)');
  ok(hintText('cutterShape:bowl').length > 10, 'and its one-line hint');
  const b = { id: 'w', name: 'Bowl', type: 'bowl', unit: 'in', diameter: IN('1/4'), cornerRadius: IN('1/16') };
  eq(validateBit(b), [], 'a valid bowl bit');
  eq(validateBit({ ...b, cornerRadius: null }), ['The radius must be more than 0.'], 'no corner radius');
  eq(validateBit({ ...b, cornerRadius: 0 }), ['The radius must be more than 0.'], 'a zero corner radius');
  eq(validateBit({ ...b, cornerRadius: IN('1/8') + 0.001 }), ['The radius can be at most half the diameter.'], 'more than half the diameter: a plain line, never clamped');
  eq(validateBit({ ...b, cornerRadius: IN('1/8') }), [], 'exactly half the diameter is valid (a ball nose)');
  eq(normalizeBit({ ...b, angle: 60, junk: 1 }).cornerRadius, IN('1/16'), 'the corner radius is kept, exactly');
  eq(Object.keys(normalizeBit({ ...b, tipDiameter: 1 })).sort(), ['cornerRadius', 'diameter', 'id', 'name', 'type', 'unit'], 'only its fields');
  eq(bitNote(b), null, 'no note for a real corner');
  ok(/ball nose/i.test(bitNote({ ...b, cornerRadius: IN('1/8') })), 'half the diameter: the note suggests Ball nose');
  eq(suggestBitName(b), '1/4 in bowl bit, 1/16 in radius', 'the suggested name (TASK 1112: "radius")');
  eq(suggestBitName({ id: 'm', type: 'bowl', unit: 'mm', diameter: 6, cornerRadius: 1.5 }), '6 mm bowl bit, 1.5 mm radius', 'in mm');
  eq([suggestBitName({ type: 'endmill', unit: 'in', diameter: IN('1/4') }), suggestBitName({ type: 'ballnose', unit: 'mm', diameter: 3 }), suggestBitName({ type: 'vbit', unit: 'in', diameter: IN('1/4'), angle: 60 }),
    suggestBitName({ type: 'taperball', unit: 'mm', tipDiameter: 1, taperAngle: 3.5, shankDiameter: 6.35 })], ['1/4 in end mill', '3 mm ball nose', '1/4 in 60° V-bit', '1 mm 3.5° tapered ball nose'], 'the other types');
  eq(suggestBitName({ type: 'bowl', unit: 'mm', diameter: null }), '', 'no size yet: no suggestion');
  eq([bitSummary(b), bitSummary(b, { other: true })], ['1/4 in · R 1/16 in', '1/4 in (6.35 mm) · R 1/16 in'], 'listed with its radius (TASK 1112; TASK 1148: the one short line, the other unit only on the wide rows)');
  ok(BIT_RECORD_FIELDS.includes('cornerRadius'), 'the record field');
  eq(recordFieldsOf(b), { bitId: 'w', bitName: 'Bowl', cutterShape: 'bowl', toolDia: IN('1/4'), tipWidth: undefined, cornerRadius: IN('1/16'), taperAngle: undefined, shankDia: undefined, cutLength: undefined }, 'the operation copy');
  eq(recordFieldsOf({ id: 'e', name: 'E', type: 'endmill', unit: 'mm', diameter: 6 }).cornerRadius, undefined, 'an end mill: no corner radius (the operation\'s own is removed)');
  console.log('3 bowl type: ok');
}

// ── 4. the bowl profile ──
{
  const D = 6.35, c = 1.5, r = D / 2, sh = { cornerRadius: c };
  eq([cutterHeightAt('bowl', D, 0, sh), cutterHeightAt('bowl', D, r - c, sh), cutterHeightAt('bowl', D, r - c - 0.5, sh)], [0, 0, 0], 'flat across diameter - 2 cornerRadius');
  near(cutterHeightAt('bowl', D, r - c + 0.6, sh), c - Math.sqrt(c * c - 0.36), 1e-12, 'in the corner: c - sqrt(c^2 - (x - (r - c))^2)');
  near(cutterHeightAt('bowl', D, r, sh), c, 1e-12, 'at the edge: the corner radius');
  eq(cutterHeightAt('bowl', D, r + 0.01, sh), null, 'past the bit: nothing');
  eq(cutterHeightAt('bowl', D, 1, { cornerRadius: r + 0.1 }), null, 'an invalid corner radius (more than half): no profile, never guessed');
  eq(cutterHeightAt('bowl', D, 1, {}), null, 'no corner radius: no profile');
  eq(cutterHeightAt('ballnose', D, 1, sh), null, 'a ball nose has no height here (unchanged)');
  // cornerRadius = d / 2 IS the ball nose
  for (const x of [0, 0.4, 1.1, 2, 3, r]) near(cutterHeightAt('bowl', D, x, { cornerRadius: r }), r - Math.sqrt(Math.max(0, r * r - x * x)), 1e-9, `corner = d/2 at x ${x}: the ball nose`);
  for (const d of [0.5, 2, 3.175, 8]) {
    const pb = cutterProfile('ballnose', D, 90, d), pw = cutterProfile('bowl', D, 90, d, { cornerRadius: r });
    near(pw.xMax, pb.xMax, 1e-9, `d ${d}: the same widest half-width`);
    for (const x of [0, 0.7, 1.9, Math.min(2.5, pb.xMax)]) near(pw.depthAt(x), pb.depthAt(x), 1e-9, `d ${d}: depth at ${x}`);
  }
  // a real bowl: a deep cut = a flat floor at the depth out to r - c, then the corner rising to d - c at the edge
  const p = cutterProfile('bowl', D, 90, 5, sh);
  near(p.xMax, r, 1e-12, 'deep: as wide as the bit'); near(p.depthAt(r - c), 5, 1e-12, 'flat floor at the depth'); near(p.depthAt(r), 5 - c, 1e-12, 'the edge is a corner radius above the floor');
  const ps = cutterProfile('bowl', D, 90, 0.5, sh);
  near(ps.xMax, (r - c) + Math.sqrt(c * c - (c - 0.5) ** 2), 1e-12, 'shallow (less than the corner): only as wide as the corner reaches the surface');
  ok(isShapedCutter('bowl'), 'a bowl is a shaped cutter (its groove has a profile)');
  console.log('4 bowl profile: ok');
}

// ── 5. an operation with a bowl bit ──
const BOWL = { id: 'bit-bowl', name: '1/8 bowl', type: 'bowl', unit: 'in', diameter: IN('1/8'), cornerRadius: IN('1/32') };
const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  saveBits([...DEFAULT_BITS, BOWL]);
  [[0, 0], [40, 0], [40, 30], [0, 30]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  app.modes.showMode('prepare');
  const pc = doc.getElementById('prepare-canvas');
  const p = worldToScreen(pc, { x: 0, y: 15 }); app.click(Math.round(p.x), Math.round(p.y), { target: pc });
  const pressEl = (s) => { const e = elOf({ q, qa, press: app.press }, s); assert.ok(e, s + ' not found'); app.press(e); }; // TASK 1148: a bit's row: its type's tab first
  const typed = (cls, v) => { const i = q(cls); i.value = v; i.dispatchEvent(new app.window.Event('change')); };
  const exportOf = () => shaperSvgOf(st, planEntries());
  pressEl('#op-type-pocket');
  typed('.cut-depth', '2');
  const rec = () => storeOps().find((o) => o.type === 'pocket').settings;
  pressEl('.cut-bit-trigger'); pressEl('.cut-bit-opt[data-bit="em-1-8in"]'); // TASK 1111: a new operation has no bit (no Custom): the 1/8 in end mill of My bits picked, as a user does
  const customEnd = exportOf(); // the 1/8 in end mill
  pressEl('.cut-bit-trigger');
  eq(q('.cut-bit-edit').textContent, 'Edit my bits…', 'the Bit menu says My bits');
  eq(menuRows({ qa, press: app.press }, (o) => o.querySelector('.cut-opt-name').textContent), [...DEFAULT_BITS.map((b) => b.name), '1/8 bowl'], 'the Bit menu lists the table (TASK 1148: tab by tab)');
  pressEl('.cut-bit-opt[data-bit="bit-bowl"]');
  eq([rec().bitName, rec().cutterShape, rec().toolDia, rec().cornerRadius], ['1/8 bowl', 'bowl', IN('1/8'), IN('1/32')], 'the operation holds the bowl bit\'s copy, corner radius included');
  const items = planReliefItems(st);
  ok(items.length > 0 && items.every((it) => it.shape.cutterShape === 'bowl' && it.shape.cornerRadius === IN('1/32') && it.shape.toolDia === IN('1/8')), 'the 3D Review items carry the bowl and its corner radius');
  eq(exportOf(), customEnd, 'the file is byte-identical to an end mill of the same diameter (the bit name, shape and corner radius are not written)');
  ok(!/cornerRadius|bowl/i.test(exportOf()), 'nothing of the bowl in the SVG');
  const tool = toolOf({ cutType: 'pocket', ...rec() }), tool2 = toolOf({ cutType: 'pocket', ...rec(), cornerRadius: IN('1/64') });
  ok(tool.key !== tool2.key, 'two bowls of one size and name with another corner: two tools');
  app.prepare.ok();
  // save / load round trip
  const saved = JSON.parse(JSON.stringify(captureShaperDoc()));
  applyShaperDoc(saved, st);
  eq([rec().bitName, rec().cutterShape, rec().cornerRadius], ['1/8 bowl', 'bowl', IN('1/32')], 'saved and reloaded: the same copy');
  eq(exportOf(), customEnd, 'and the same file');
  // the bit leaves My bits: the copy stays, the card says so
  saveBits([...DEFAULT_BITS]);
  app.prepare.edit(storeOps()[0].id);
  eq(q('.cut-bit-cur').textContent, '1/8 bowl (not in My bits)', 'a copy whose bit is no longer in My bits');
  eq(rec().cornerRadius, IN('1/32'), 'its copy is kept');
  app.prepare.cancel();
  // TASK 852b: the BUILT wood of a 1/2 in bowl (3/16 in corner = 4.7625 mm) pocket 8 mm deep: the rounded zone is the bottom 4.76 mm of the wall and 4.76 mm in from the wall,
  // INTO the floor (the owner saw sharp steps). TASK 1084: the height-map grid carves the bowl's exact profile: across the wall at y = 15 every grid point is the
  // bowl's surface at its distance from the bit-centre path (no steps at all; TASK 1146: a cell's height is its centre's)
  {
    const K = [...V2_PLAN.keys()][0];
    V2_PLAN.set(K, { ...V2_PLAN.get(K), cutDepth: 8, ...recordFieldsOf({ id: 'z', name: 'z', type: 'bowl', unit: 'in', diameter: IN('1/2'), cornerRadius: IN('3/16') }) });
    const rel = buildRelief({ stock: { thickness: 19.05 }, items: planReliefItems(st) });
    const c = IN('3/16'), R = IN('1/4'), g = rel.grid, prof = cutterProfile('bowl', 2 * R, 90, 8, { cornerRadius: c });
    const xc = Math.min(...[...rel.plans.values()].map((pl) => pl.box[0])) + R; // the bit centre's leftmost reach (the plan's box is its paths +- the bit's reach)
    const j = Math.round((15 - g.y0) / g.dy);
    let n = 0, xWall = null, xFloor = null;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * g.dx, d = -g.hc[g.idx(i, j)] || 0;
      if (x > xc) break;
      const want = xc - x <= R ? prof.depthAt(xc - x) : 0;
      near(d, want, 1e-9, `the wall at x ${x.toFixed(3)}: the bowl's surface at ${(xc - x).toFixed(3)} mm from the bit centre`); n++;
      if (d > 0 && xWall === null) xWall = x;
      if (d >= 8 - 1e-9 && xFloor === null) xFloor = x;
    }
    const cell = Math.max(g.dx, g.dy);
    ok(n > 20 && Math.abs((xFloor - xWall) - c) <= 2 * cell, `the rounded zone spans ${(xFloor - xWall).toFixed(3)} mm in from the wall: the 3/16 in corner radius (${c.toFixed(3)}), within the grid's cell (${cell.toFixed(3)})`);
    eq(rel.levels.map((l) => l.depth), [8], 'the floor is at the cut depth');
  }
  console.log('5 operation: ok');
} finally {
  SettingsManager.set(TOOL_TABLE_KEY, null, { persist: 'local' });
  await app.close?.();
}
console.log(`my-bits-852-node: ${checks} checks pass`);
