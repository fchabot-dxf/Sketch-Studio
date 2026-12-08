// tests/stl-pending-1126-node.test.js — TASK 1126 (owner 2026-12-06, on his phone: "App froze when I tried changing the stl size"; ruling: "the stepper changes a preview
// of the stl not the actual thing and an OK button confirms"): a change on the Mesh card is PENDING (stl-import.js edit): the card shows it, Prepare's canvas draws its
// preview (#prepare-mesh-preview-group: the part's outline at the new size, or the turned part's footprint box), NOTHING is sliced; the card's OK slices ONCE (one undo
// step); Cancel, closing the card or Undo drops it (nothing sliced). The freeze was one full re-slice (seconds on a phone) per stepper tap / typed value, queued.
// Every mesh is BUILT IN THE TEST (tests/helpers/stl-mesh.js), never a stored binary. A "slice" is counted as a change of the STL sources (land puts the re-sliced
// part's source: one per slice) and the relief's levels object (a slice replaces it).
//  1. the block (120 x 80 x 19) with the user's Roughing (Supports: Lines, both) and Contour: the Width's + stepped 10 times -> 0 slices, 0 undo steps, the card shows
//     130 x 86.667 x 20.583 and says it is not applied yet, Cancel / OK shown (the operation card's buttons: .stl-actions), the canvas preview = the outline scaled
//     130 / 120 about the part's corner; OK -> exactly 1 slice, 1 undo step, the operations kept, the preview gone; Undo -> 120 again in one step.
//  2. the result after OK equals a fresh import resized straight to 130 (another document: Open STL, Width 130 typed, OK): the part's levels, its scale and the file's
//     Shaper SVG, byte for byte; and the slicer's own output at that scale.
//  3. Cancel after 3 steps: 0 slices, the card shows the part's size, the preview gone; closing the card (its head) = Cancel; Undo while pending drops it; stepping
//     back to the part's own size is no change (nothing pending).
//  4. the card's other changes are pending too: Units (the outline x 25.4), Up (the footprint BOX of the turned part: 120 x 19), the Z position (the outline as it is),
//     several of them, then ONE OK = one slice with all of them (the slice reslice() makes from the same settings).
//  5. the slicer (#core/stl-slice.js): a slice that changes only the Z position reads the mesh's last relief again: the payload a fresh slice gives, byte for byte.
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { sliceStl, scaleForSize } from '#core/stl-slice.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { getStlSource, onStlSourceChange } from '../apps/shaper/src/stl-source.js';
import { storeOps, regionOf, opById } from '../apps/shaper/src/operations-store.js';
import { planEntries } from '../apps/shaper/src/cut-plan.js';
import { shaperSvgOf } from '../apps/shaper/src/export-payload.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { V2_PLAN } from './helpers/plan-v2.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`); checks++; };
const md5 = (s) => createHash('md5').update(s).digest('hex');

const block = M.blockPocketHole(); // 120 x 80 x 19, a pocket and a through hole
const q = (app, s) => app.document.querySelector(s);
const card = (app) => {
  const c = q(app, '#prepare-panel .stl-card');
  const v = (a) => c.querySelector(`.stl-dim[data-axis="${a}"] .cut-num`).value;
  return { x: v('x'), y: v('y'), z: v('z'), zPos: c.querySelector('.stl-z .cut-num').value, pending: c.querySelector('.stl-apply').dataset.pending === 'true', actions: c.querySelector('.stl-ok').classList.contains('is-lit') };
};
const typeIn = (app, sel, text) => { const input = q(app, sel); app.press(input); input.select(); app.type(text); app.enter(); input.blur(); };
const okCard = (app) => app.press(q(app, '#prepare-panel .stl-card .stl-ok'));
const cancelCard = (app) => app.press(q(app, '#prepare-panel .stl-card .stl-cancel'));
const plusX = (app) => app.press(q(app, '#prepare-panel .stl-dim[data-axis="x"] .cut-step[data-d="1"]'));
const levels = () => regionOf(reliefParts().at(-1)).levels;
// the canvas preview: its paths' points (world) and their box; `box`: drawn as the footprint box
const previewOf = (app) => {
  const els = [...app.document.querySelectorAll('#prepare-mesh-preview-group path.sk-mesh-preview')];
  const pts = els.flatMap((e) => [...e.getAttribute('d').matchAll(/[ML](-?[\d.e+-]+) (-?[\d.e+-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { n: els.length, box: els.some((e) => e.classList.contains('sk-mesh-preview-box')), minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};
// the part's outline on the canvas now (its sketch shapes' joints)
const outlineBox = (app) => {
  const st = app.state;
  const ids = new Set(st.shapes.filter((s) => !s.isConstruction).flatMap((s) => s.joints || []));
  const js = [...ids].map((id) => st.joints.get(id)).filter(Boolean);
  return { minX: Math.min(...js.map((j) => j.x)), maxX: Math.max(...js.map((j) => j.x)), minY: Math.min(...js.map((j) => j.y)), maxY: Math.max(...js.map((j) => j.y)) };
};

V2_PLAN.clear();
SettingsManager.set('DOC_UNIT', 'mm');
let afterOk = null;
{
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1126');
  const app = await open({ host: 'shaper', profile });
  try {
    app.modes.showMode('prepare');
    const st = app.state;
    app.stl.openFile(M.binaryStl(block), 'block.stl');
    const rough = addOnRelief(app);
    app.prepare.edit(rough.id);
    app.press(q(app, '.cut-tab[data-tab="geometry"]'));
    app.press(q(app, '.cut-row[data-row="supports"] .cut-preset[data-value="lines"]'));
    app.prepare.ok();
    const contour = addOnRelief(app, 'contour');
    eq([opById(rough.id).settings.supports, storeOps().map((o) => o.type)], ['lines', ['roughing', 'contour']], '1: the Roughing (Supports: Lines) and the Contour');
    let slices = 0;
    const off = onStlSourceChange(() => { slices++; });
    const box0 = outlineBox(app), lv0 = levels(), h0 = st.history.length;
    eq(card(app), { x: '120', y: '80', z: '19', zPos: '0', pending: false, actions: false }, '1: the card: 120 x 80 x 19, nothing pending, OK not lit (TASK 1158: Cancel / OK stay laid out)');
    eq(previewOf(app), null, '1: no preview on the canvas');

    // ── 1. the Width's + stepped 10 times: pending, nothing sliced ──
    for (let i = 0; i < 10; i++) plusX(app);
    eq([slices, st.history.length, levels() === lv0], [0, h0, true], '1: 10 steps: 0 slices, 0 undo steps, the levels untouched');
    eq(card(app), { x: '130', y: String(Math.round(80 * 130 / 120 * 1000) / 1000), z: String(Math.round(19 * 130 / 120 * 1000) / 1000), zPos: '0', pending: true, actions: true }, '1: the card shows 130 (linked), says it is not applied, Cancel / OK');
    ok(/^Not applied yet/.test(q(app, '.stl-card .stl-pending').textContent), '1: its line: ' + q(app, '.stl-card .stl-pending').textContent);
    eq([...app.document.querySelectorAll('.stl-card .stl-actions button')].map((b) => [b.className, b.textContent]), [['stl-cancel', 'Cancel'], ['stl-ok is-lit', 'OK']], '1: the operation card\'s own Cancel / OK (OK lit: a change to apply)');
    eq(getStlSource().sizeMm, { x: 120, y: 80, z: 19 }, '1: the part itself is still 120 x 80 x 19');
    const pv = previewOf(app);
    ok(pv && !pv.box && pv.n > 3, '1: the canvas preview: the part\'s outline (' + (pv && pv.n) + ' edges)');
    // the slicer's part is x 0..w, y -h..0 in its frame: the outline scales about its corner (minX, maxY)
    near(pv.minX, box0.minX, 1e-6, '1: the preview keeps the part\'s left edge'); near(pv.maxY, box0.maxY, 1e-6, '... and its edge at y max');
    near(pv.maxX - pv.minX, (box0.maxX - box0.minX) * 130 / 120, 1e-6, '1: the preview is 130 / 120 as wide'); near(pv.maxY - pv.minY, (box0.maxY - box0.minY) * 130 / 120, 1e-6, '... and as long');

    // OK: ONE slice, ONE undo step
    okCard(app);
    eq([slices, st.history.length], [1, h0 + 1], '1: OK: exactly 1 slice, 1 undo step');
    eq(card(app), { x: '130', y: String(Math.round(80 * 130 / 120 * 1000) / 1000), z: String(Math.round(19 * 130 / 120 * 1000) / 1000), zPos: '0', pending: false, actions: false }, '1: OK: the card shows the part at 130, nothing pending');
    eq(previewOf(app), null, '1: OK: the preview gone');
    eq(storeOps().map((o) => [o.id, o.type]), [[rough.id, 'roughing'], [contour.id, 'contour']], '1: the operations kept');
    const b1 = outlineBox(app);
    near(b1.maxX - b1.minX, (box0.maxX - box0.minX) * 130 / 120, 0.11, '1: the part on the canvas: as the preview said');
    near(b1.minX, pv.minX, 0.11, '1: ... where the preview was: its left edge'); near(b1.maxY, pv.maxY, 0.11, '... its edge at y max'); near(b1.maxY - b1.minY, pv.maxY - pv.minY, 0.11, '... as long');
    afterOk = { levels: JSON.stringify(levels()), scale: getStlSource().scale, svg: md5(shaperSvgOf(st, planEntries())) };
    eq(getStlSource().scale, scaleForSize(block, { scale: null }, 'x', 130, { linked: true }), '1: the scale: the one Width 130 typed straight gives (10 linked steps, no drift)');
    st.undo();
    eq([card(app).x, card(app).pending, slices], ['120', false, 2], '1: Undo: 120 again in one step');
    st.redo();
    eq(card(app).x, '130', '1: Redo: 130');

    // ── 3. Cancel / closing the card / Undo drop it; back to the part's own size = nothing pending ──
    const n3 = slices, h3 = st.history.length, lv3 = levels();
    for (let i = 0; i < 3; i++) plusX(app);
    eq([card(app).x, card(app).pending], ['133', true], '3: 3 steps: 133 pending');
    cancelCard(app);
    eq([slices, st.history.length, levels() === lv3, card(app).x, card(app).pending, previewOf(app)], [n3, h3, true, '130', false, null], '3: Cancel: 0 slices, the card shows 130, the preview gone');
    if (q(app, '#prepare-panel .stl-card').dataset.open === 'false') app.press(q(app, '#prepare-panel .stl-card .stl-head')); // (TASK 1153: the OK above folded the card: unfolded first)
    plusX(app);
    app.press(q(app, '#prepare-panel .stl-card .stl-head')); // the card closed by its head
    eq([slices, previewOf(app), app.stl.pending()], [n3, null, null], '3: closing the card = Cancel');
    app.press(q(app, '#prepare-panel .stl-card .stl-head')); // open again
    eq([card(app).x, card(app).pending], ['130', false], '3: opened again: 130, nothing pending');
    plusX(app);
    app.press(q(app, '#prepare-panel .stl-dim[data-axis="x"] .cut-step[data-d="-1"]'));
    eq([card(app).x, card(app).pending, app.stl.pending()], ['130', false, null], '3: + then −: back to the part\'s own size: nothing pending');
    plusX(app);
    st.undo();
    eq([card(app).x, card(app).pending, previewOf(app)], ['120', false, null], '3: Undo while pending: the pending change dropped, the step undone (120)');
    st.redo();

    // ── 4. Units, Up, Z: pending too; several, then ONE OK ──
    const n4 = slices, h4 = st.history.length;
    app.press(q(app, '.stl-units .cut-preset[data-value="in"]'));
    const pu = previewOf(app), b4 = outlineBox(app);
    eq([slices, card(app).pending, card(app).x, pu.box], [n4, true, '3302', false], '4: Units in: pending (130 x 25.4 = 3302), the outline previewed');
    near(pu.maxX - pu.minX, (b4.maxX - b4.minX) * 25.4, 1e-6, '4: ... 25.4 times as wide');
    app.press(q(app, '.stl-units .cut-preset[data-value="mm"]'));
    eq([card(app).pending, app.stl.pending()], [false, null], '4: back to mm: nothing pending');
    app.press(q(app, '.stl-ups .cut-preset[data-value="+Y"]'));
    const pb = previewOf(app);
    eq([slices, card(app).pending, pb.box, pb.n], [n4, true, true, 1], '4: Up +Y: pending, previewed as the turned part\'s footprint BOX (its outline needs a slice)');
    near(pb.maxX - pb.minX, 130, 1e-6, '4: the box: 130 wide'); near(pb.maxY - pb.minY, 19 * 130 / 120, 1e-6, '... and the part\'s height long (+Y up: the file\'s z lies along y)');
    typeIn(app, '#prepare-panel .stl-z .cut-num', '-2');
    eq([slices, card(app).zPos, card(app).pending], [n4, '-2', true], '4: Z -2: pending');
    const want = sliceStl(block, { name: 'block.stl', up: '+Y', scale: getStlSource().scale, zMm: -2 });
    okCard(app);
    eq([slices, st.history.length], [n4 + 1, h4 + 1], '4: ONE OK: one slice, one undo step, with all three');
    eq([getStlSource().up, getStlSource().zMm, getStlSource().sizeMm], ['+Y', -2, want.info.sizeMm], '4: the part: +Y up, Z -2, its sliced size');
    eq(levels().length, want.payload.regions[0].levels.length, '4: its levels: the slicer\'s at those settings');
    off();
  } finally { await app.close(); }
}

// ── 2. the same Width typed straight in a fresh document: the same part, byte for byte ──
{
  V2_PLAN.clear();
  const profile = await createProfile();
  await createNamedDesign(profile, 'shaper', 'STL 1126 fresh');
  const app = await open({ host: 'shaper', profile });
  try {
    app.modes.showMode('prepare');
    const st = app.state;
    app.stl.openFile(M.binaryStl(block), 'block.stl');
    const rough = addOnRelief(app);
    app.prepare.edit(rough.id);
    app.press(q(app, '.cut-tab[data-tab="geometry"]'));
    app.press(q(app, '.cut-row[data-row="supports"] .cut-preset[data-value="lines"]'));
    app.prepare.ok();
    addOnRelief(app, 'contour');
    typeIn(app, '#prepare-panel .stl-dim[data-axis="x"] .cut-num', '130');
    okCard(app);
    eq(getStlSource().scale, afterOk.scale, '2: a fresh import, Width 130 typed: the same scale');
    eq(JSON.stringify(levels()), afterOk.levels, '2: the same levels, byte for byte');
    eq(md5(shaperSvgOf(st, planEntries())), afterOk.svg, '2: the same Shaper SVG, byte for byte');
    const s = sliceStl(block, { name: 'block.stl', scale: afterOk.scale });
    eq(levels().length, s.payload.regions[0].levels.length, '2: the slicer\'s own output at that scale: its levels');
  } finally { await app.close(); }
}

// ── 5. the slicer reads its last relief of a mesh again when only the Z position changed (#core/stl-slice.js reliefOf): the same payload, byte for byte, as a
//    slice of a fresh copy of the mesh (nothing kept for it) ──
{
  const base = M.lofted({ outer: [{ z: 19, pts: M.rect(0, 0, 120, 80) }, { z: 0, pts: M.rect(0, 0, 120, 80) }], cavities: [{ rings: [{ z: 19, pts: M.rect(20, 20, 60, 50) }, { z: 11, pts: M.rect(20, 20, 60, 50) }] }] });
  for (const mesh of [block, base]) {
    const k = { x: 0.75, y: 0.75, z: 1.5 };
    sliceStl(mesh, { name: 'p.stl', up: '-Z', scale: k }); // the relief at -Z, that scale: kept
    for (const zMm of [-2, 0, 3.5]) {
      const again = sliceStl(mesh, { name: 'p.stl', up: '-Z', scale: k, zMm }), made = sliceStl(new Float32Array(mesh), { name: 'p.stl', up: '-Z', scale: k, zMm });
      eq(JSON.stringify(again.payload), JSON.stringify(made.payload), `5: Z ${zMm}: the kept relief gives the payload a fresh slice gives, byte for byte`);
    }
    eq(sliceStl(mesh, { name: 'p.stl', up: '-Z', scale: k, zMm: 100 }).ok, false, '5: raised by its whole height: refused, as before');
    eq(JSON.stringify(sliceStl(mesh, { name: 'p.stl', up: '+X', scale: k }).payload), JSON.stringify(sliceStl(new Float32Array(mesh), { name: 'p.stl', up: '+X', scale: k }).payload), '5: another Up side: a new relief (the payload a fresh slice gives)');
  }
}

console.log(`stl-pending-1126-node: ok (${checks} checks)`);
