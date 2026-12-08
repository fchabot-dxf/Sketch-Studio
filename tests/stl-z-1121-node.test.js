// tests/stl-z-1121-node.test.js — TASK 1121 (owner 2026-12-05: "I want especially z editing, so moving the model below zero cuts it" ... "Below zero cuts it yes,
// above board cuts it too yes, but it also raises its bottom"): an STL part's Z POSITION (its STL source's zMm: where its top sits relative to the board's top).
// Every mesh is BUILT IN THE TEST (tests/helpers/stl-mesh.js), never a stored binary.
//  1. the slicer (#core/stl-slice.js): zMm 0 / none = the payload before this task, byte for byte (the hashes TASK 1108 took before its own change: the slicer's
//     output is unchanged since); a z not 0 = the same payload + `zMm` on its region; a part raised by its whole height is refused.
//  2. the app (Shaper through tests/helpers/node-app.js), the block (120 x 80 x 19, opened: the board 19 thick) with the user's Roughing:
//     * the card's Z position row: label, unit, field, the one stepper; a typed value re-slices in place, ONE undo step, the Roughing kept, the part where it was in
//       X / Y (BUG-720), the stock thickness unchanged (an opened part's: its height);
//     * SUNK (-2): what the derivation is handed (cut-plan.js planEntries: THE CLIP, placedPart): no level deeper than the board (19), the deepest AT 19 holding
//       the part's material there (the section the part's own 17 mm level is), an empty level at the part's top (2: the board above it is cleared); the Roughing's
//       From-model depth 19, never deeper; the export's deepest cut 19;
//     * RAISED (+3): no level above the board's top, the top one = the part's own 3 mm section (the material at the board's surface: its top cut flat there),
//       the deepest at 19 - 3 = 16; the Roughing's depth 16 (the floor round the part risen: material below it stays); the export's deepest cut 16;
//     * an off-grid raise (1.62; TASK 1124: was 1.6, on the 0.05 mm levels' grid; TASK 1138: off the 0.25 mm grid again): the top level is the first section at or below the surface (the levels' own reading rule), none above it;
//     * Undo / Redo; a value that is not a number is put back (no undo step); the document unit (in): the field in inches, the stepper 1/16 in;
//     * save + reopen keeps the Z position (the document entry says `zMm` only when not 0); a part at 0 stores the entry as before (its keys).
//  3. the dome (a hemisphere, R 30, opened: board 30) raised 10: the top level is the disc where the dome is above the surface (radius sqrt(30² - 20²)).
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { sliceStl } from '#core/stl-slice.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { getStlSource } from '../apps/shaper/src/stl-source.js';
import { getStock } from '../apps/shaper/src/stock.js';
import { storeOps, regionOf } from '../apps/shaper/src/operations-store.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

const block = M.blockPocketHole(); // 120 x 80 x 19, a pocket 8 deep and a through hole
const small = M.lofted({ outer: [{ z: 1, pts: M.rect(0, 0, 4, 3) }, { z: 0, pts: M.rect(0, 0, 4, 3) }], cavities: [{ rings: [{ z: 1, pts: M.rect(1, 1, 2, 2) }, { z: 0.5, pts: M.rect(1, 1, 2, 2) }] }] });

// ── 1. the slicer ──
{
  // TASK 1124: re-pinned (were 9a39dbf2f760459a, 1c7111b79069a438, b2c75a944ef8cf5a): the levels are sliced every 0.05 mm (#core/stl-slice.js STL_SLICE.stepMm) and the relief says its source (sourceSig); what
  // this checks stays: a Z position of 0 (or none) writes the payload of a part never moved, byte for byte
  // TASK 1138 (advisor's ruling): re-pinned: an STL is sliced every 0.25 mm again (#core/stl-slice.js STL_SLICE.stepMm; its Contour reads its height map) (were, 1124's 0.05 mm: de3d84ff4e654834, 54dd883ea4876f8c, ea24104ca780b986)
  const OLD = [['block', block, 'mm', '+Z', 'bf71d76791ce4f53'], ['block', block, 'mm', '+X', 'e5aa0d4aed733bae'], ['small', small, 'in', '+Z', '011d04f4c7af9c66']];
  for (const [name, m, unit, up, payloadHash] of OLD) {
    for (const zMm of [undefined, 0, -0, null]) {
      eq(hash(JSON.stringify(sliceStl(m, { name: 'p.stl', unit, up, zMm }).payload)), payloadHash, `${name} ${unit} ${up}, zMm ${zMm}: the payload before TASK 1121, byte for byte`);
    }
  }
  const plain = sliceStl(block, { name: 'p.stl' }).payload, sunk = sliceStl(block, { name: 'p.stl', zMm: -2 }).payload;
  eq(sunk.regions[0].zMm, -2, 'z -2: the region says its Z position');
  const { zMm, sourceSig, ...rest } = sunk.regions[0], { sourceSig: plainSig, ...plainRest } = plain.regions[0]; // TASK 1124: the source's identity names its Z position too
  ok(sourceSig !== plainSig, 'z -2: another source identity (TASK 1124)');
  eq([rest, sunk.stock], [plainRest, plain.stock], '... everything else as at 0 (the levels from the part\'s own top, the stock = the mesh\'s height)');
  const tooHigh = sliceStl(block, { name: 'p.stl', zMm: 19 });
  ok(!tooHigh.ok && /nothing of the part is left in the board/.test(tooHigh.message), 'raised by its whole height: refused, said');
  ok(sliceStl(block, { name: 'p.stl', zMm: 18.9 }).ok, 'raised by less: sliced');
}

// ── 2. the app ──
const cardEl = (app) => app.document.querySelector('#prepare-panel .stl-card');
const zField = (app) => cardEl(app).querySelector('[data-row="stlZ"] .cut-num');
const zText = (app) => ({ value: zField(app).value, unit: cardEl(app).querySelector('[data-row="stlZ"] .stl-size-unit').textContent });
// TASK 1126: a change of the card is pending until its OK (one slice); typeZ types the value and presses OK when it made one
const okCard = (app) => { app.press(cardEl(app).querySelector('.stl-ok')); if (cardEl(app).dataset.open === 'false') app.press(cardEl(app).querySelector('.stl-head')); }; // TASK 1153: OK folds the card: unfolded again for the next change, as the user does
const typeZ = (app, text) => { const input = zField(app); app.press(input); input.select(); app.type(text); app.enter(); input.blur(); if (cardEl(app).querySelector('.stl-apply').dataset.pending === 'true') okCard(app); };
const part = () => reliefParts().at(-1);
const raw = () => regionOf(part()).levels;
// what the derivation is handed for the relief's Roughing (THE one reader, planEntries: placed in the board, clipped)
const handed = () => planEntries().find((e) => e.rec.cutType === 'roughing' && e.planKey === part()).rec;
const zs = (levels) => levels.map((l) => l.z);
const box = (levels) => {
  const pts = levels.flatMap((l) => l.loops.flat()), xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v * 1000) / 1000 + 0);
};
const exportDepths = (st) => [...shaperSvgOf(st, planEntries()).matchAll(/shaper:cutDepth="([\d.]+) ?mm"/g)].map((m) => Number(m[1]));
{
  V2_PLAN.clear();
  SettingsManager.set('DOC_UNIT', 'mm');
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1121');
  {
    const app = await open({ host: 'shaper', profile });
    try {
      const st = app.state;
      ok(app.stl.openFile(M.binaryStl(block), 'block.stl').ok, 'Open STL');
      const op = addOnRelief(app);
      eq([...cardEl(app).querySelectorAll('.cut-field-label')].map((b) => b.textContent), ['Up', 'Units', 'Size', 'Z position'], 'the card: one more row, Z position, under the sizes');
      eq(zText(app), { value: '0', unit: 'mm' }, 'a new part: Z position 0 (mm)');
      eq(cardEl(app).querySelectorAll('[data-row="stlZ"] .cut-step').length, 2, 'its field has the one − / + stepper');
      eq([getStlSource().zMm, regionOf(part()).zMm, getStock().thickness], [0, undefined, 19], 'the source at 0, the region says none, the board 19');
      const flat = handed();
      eq(flat.levels, raw(), 'at 0 the derivation is handed the part\'s own levels (the same list: nothing placed)');
      eq(flat.cutDepth, 19, 'the Roughing\'s From-model depth: 19');
      const before = box(raw()), deepestFlush = Math.max(...exportDepths(st));
      eq(deepestFlush, 19, 'the export\'s deepest cut at 0: 19');

      // SUNK -2: one undo step, the Roughing kept, X / Y kept, the stock kept
      const steps = st.history.length;
      typeZ(app, '-2');
      eq(st.history.length, steps + 1, 'z -2: ONE undo step');
      eq([zText(app).value, getStlSource().zMm, regionOf(part()).zMm], ['-2', -2, -2], 'the card shows -2; the source and the region say it');
      eq(storeOps().map((x) => [x.id, x.type]), [[op.id, 'roughing']], 'its Roughing is kept (BUG-720\'s path)');
      eq(box(raw()), before, 'the part stays where it was in X / Y');
      eq(getStock().thickness, 19, 'an opened part: the stock thickness stays its height (the model moves inside the board)');
      const s = handed();
      ok(s.levels.every((l) => l.z <= 19 + 1e-9), 'sunk: no level deeper than the board\'s thickness');
      eq(s.levels.at(-1).z, 19, 'sunk: the deepest level is the board\'s bottom');
      eq(s.levels.at(-1).loops, raw().find((l) => l.z >= 17 - 1e-9).loops, '... holding the material the part has there (its own 17 mm section)');
      eq([s.levels[0].z, s.levels[0].loops.length], [2, 0], 'an empty level at the part\'s top (2 below the board\'s): the board above it is cleared');
      eq(s.cutDepth, 19, 'the Roughing\'s From-model depth stops at the board\'s bottom (19, not 21)');
      eq(Math.max(...exportDepths(st)), 19, 'the export: nothing deeper than the board');

      // RAISED +3
      typeZ(app, '3');
      const r = handed();
      ok(r.levels.every((l) => l.z >= 0), 'raised: no level above the board\'s top');
      eq(r.levels[0].z, 0, 'the top level is AT the board\'s surface');
      eq(r.levels[0].loops, raw().find((l) => l.z >= 3 - 1e-9).loops, '... the part\'s own 3 mm section: its top cut flat there');
      eq(r.levels.at(-1).z, 16, 'raised: the deepest level is its height - z (19 - 3)');
      eq(r.cutDepth, 16, 'the Roughing\'s From-model depth: the risen bottom (16): the material below it stays');
      eq(r.partTop, undefined, 'no level grid origin below the board\'s top');
      eq(Math.max(...exportDepths(st)), 16, 'the export: the deepest cut at the risen bottom');
      eq(getStock().thickness, 19, 'the stock still 19');

      // off the levels' grid: the first section at or below the surface
      typeZ(app, '1.62'); // TASK 1124: the levels were 0.05 mm apart (1.6 was off the 0.25 mm grid, on that one); TASK 1138: 0.25 mm again, 1.62 off it too
      const o = handed();
      eq(o.levels[0].loops, raw().find((l) => l.z >= 1.62 - 1e-9).loops, "raised 1.62: the top level is the part's first section at or below the surface (its 1.75 mm one)");
      near(o.levels[0].z, 0.13, 1e-9, '... at 0.13 below the surface');
      near(o.levels.at(-1).z, 17.38, 1e-9, 'the deepest at 19 - 1.62');

      // Undo / Redo
      st.undo(); st.undo();
      eq([zText(app).value, getStlSource().zMm, regionOf(part()).zMm], ['-2', -2, -2], 'Undo twice: -2 again');
      eq(handed().levels.at(-1).z, 19, '... clipped at the board\'s bottom again');
      st.undo();
      eq([zText(app).value, getStlSource().zMm, regionOf(part()).zMm], ['0', 0, undefined], 'Undo: 0 again');
      eq(handed().levels, raw(), '... the part\'s own levels');
      st.redo();
      eq([zText(app).value, handed().cutDepth], ['-2', 19], 'Redo: -2');

      // not a number: put back, no undo step; the same value: nothing
      const n = st.history.length;
      typeZ(app, 'abc');
      eq([zText(app).value, st.history.length], ['-2', n], 'not a number: the field shows -2 again, no undo step');
      typeZ(app, '-2');
      eq(st.history.length, n, 'the same value: nothing');
      // raised by the whole height: refused, nothing changes
      typeZ(app, '19');
      eq([zText(app).value, getStlSource().zMm, st.history.length], ['19', -2, n], 'raised by its whole height: OK refused (TASK 1126: it stays pending, to fix), the part as it was');
      app.press(cardEl(app).querySelector('.stl-cancel'));
      eq([zText(app).value, getStlSource().zMm, st.history.length], ['-2', -2, n], '... Cancel: -2 shown again');

      // the document unit: inches, the stepper 1/16 in
      SettingsManager.set('DOC_UNIT', 'in');
      eq(zText(app).unit, 'in', 'the unit follows the document');
      app.press(cardEl(app).querySelector('[data-row="stlZ"] .cut-step[data-d="1"]')); okCard(app);
      near(getStlSource().zMm, Math.floor(-2 / 25.4 * 16 + 1e-9) / 16 * 25.4 + 25.4 / 16, 1e-6, '+ in inches: the next 1/16 in');
      st.undo();
      SettingsManager.set('DOC_UNIT', 'mm');
      eq(getStlSource().zMm, -2, 'undo: -2');

      // Up keeps the Z position
      app.press(cardEl(app).querySelector('.stl-ups .cut-preset[data-value="-Z"]')); okCard(app);
      eq([getStlSource().zMm, regionOf(part()).zMm], [-2, -2], 'Up -Z: the Z position kept');
      st.undo();

      const d = await app.storedDoc();
      const [e] = d.hosts.shaper.stl;
      eq(e.zMm, -2, 'the document stores the Z position');
      eq(Object.keys(e), ['part', 'name', 'up', 'rotation', 'unit', 'zMm', 'triangles', 'sizeMm', 'mesh', 'meshHash', 'relief', 'opened'], '... beside the other fields');
    } finally { await app.close(); }
  }
  {
    const app = await open({ host: 'shaper', profile });
    try {
      app.modes.showMode('prepare');
      eq([zText(app).value, getStlSource().zMm, regionOf(part()).zMm], ['-2', -2, -2], 'reopened: -2');
      eq(handed().levels.at(-1).z, 19, 'reopened: clipped at the board\'s bottom');
      typeZ(app, '0');
      const d = await app.storedDoc();
      eq(Object.keys(d.hosts.shaper.stl[0]), ['part', 'name', 'up', 'rotation', 'unit', 'triangles', 'sizeMm', 'mesh', 'meshHash', 'relief', 'opened'], 'back at 0: the entry as before TASK 1121 (no zMm)');
      eq(regionOf(part()).zMm, undefined, '... and the region says none');
    } finally { await app.close(); }
  }
}

// ── 3. the dome raised 10: its top cut flat at the surface ──
{
  V2_PLAN.clear();
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1121 dome');
  const app = await open({ host: 'shaper', profile });
  try {
    ok(app.stl.openFile(M.binaryStl(M.dome(30, 48, 96)), 'dome.stl').ok, 'Open the dome');
    addOnRelief(app);
    typeZ(app, '10');
    const top = handed().levels[0];
    eq(top.z, 0, 'the dome raised 10: its top level at the surface');
    const [x0, y0, x1, y1] = box([top]);
    near((x1 - x0) / 2, Math.sqrt(30 * 30 - 20 * 20), 0.3, 'the flat top: the disc where the dome is above the surface (radius sqrt(30² - 20²) = 22.36)');
    near((y1 - y0) / 2, Math.sqrt(30 * 30 - 20 * 20), 0.3, '... both ways');
    eq(handed().levels.at(-1).z, 20, 'its bottom risen: 30 - 10');
  } finally { await app.close(); }
}

console.log(`stl-z-1121-node: ${checks} checks passed`);
