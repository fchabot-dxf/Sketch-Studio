// tests/pick-rule-1163-node.test.js — TASK 1163 (owner rulings turns 4947-4959: "every Operations row does exactly what its name says to every loop in it"): in Shaper's
// Prepare a tap ON THE LINE of a closed shape picks that VECTOR (that loop alone), a tap INSIDE picks the AREA. On the Shaper node page (tests/helpers/node-app.js),
// through the page's own Prepare (prepare-view.js resolveTarget at a world point, the operations toolbar's addOperation, OK / Cancel, Undo), on a plate 100 x 60 with two
// square holes:
//  1. the resolver: a point on the plate's line = { kind: 'loop', id: the plate, pick: 'outline' }; a point inside the plate = the area (no pick); a point on a hole's
//     line = that hole's outline;
//  2. VECTOR Outside (the plate's line, then Outside, OK): ONE operation, its membership pick 'outline', it cuts the plate's outline only (no hole), its row "1 shape";
//  3. AREA Outside (inside the plate, then Outside, OK): TWO rows: the Outside (the plate's outline, "1 shape") + an Inside holding the two holes ("2 shapes", each its own
//     outline, the Outside's settings without Hold part); no row cuts a hole on the outside; the exported file = byte for byte the file of TODAY's one row (an Outside on
//     the plate's area, saved before 1163: its holes cut automatically), Tabs on; Cancel instead of OK makes neither; ONE Undo takes both away;
//  4. VECTOR Pocket (the plate's line): the whole inside, no island; AREA Pocket (inside): one row, the two holes are its islands ("1 region");
//  5. several inner loops picked one by one (the two holes' lines, then Inside): one Inside with both, each its own outline;
//  6. a tap into an OPEN operation (cut-plan.js togglePick): the line of a loop already in it takes it out; an area into an open Outside = its outline now and its holes'
//     Inside on OK (areaHolesOperation); a line into a Stock = the area (Stock unchanged);
//  7. a SAVED design (version 5 sidecar, an Outside on the plate's area: no pick) opens and exports byte for byte as before (its holes cut automatically; md5 measured on
//     origin/main 9195010), its row says "1 region", and it is never converted.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { rect } from '#core/tool-ops.js';
import { findLoops } from '#core/loop-finder.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { storeOps, applyStore, opById } from '../apps/shaper/src/operations-store.js';
import { applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import * as CP from '../apps/shaper/src/cut-plan.js';
const { keyOf, newOperation, setOpFields, setStock } = CP; // (CP.togglePick: TASK 1163's)
import { exportFileOf } from '../apps/shaper/src/export-payload.js';
import { pickOpen, PICKED } from './bits-1111.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const SAVED_MD5 = '3e5f090497a9c68044730c8e059cace1'; // measured on origin/main 9195010 (section 7)
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  const pv = () => app.prepare.view();
  app.modes.showMode('design');
  const plate = rect(st, 0, 0, 100, 60), h1 = rect(st, 20, 20, 40, 40), h2 = rect(st, 60, 20, 80, 40);
  app.engine.solve(500);
  const loopOf = (r) => findLoops(st).find((l) => r.lines.every((e) => l.edges.includes(e)) && l.edges.length === r.lines.length).id;
  const P = loopOf(plate), H1 = loopOf(h1), H2 = loopOf(h2);
  const toPrepare = () => { app.modes.showMode('design'); app.modes.showMode('prepare'); };
  const fresh = () => { app.prepare.ok(); applyStore(null); toPrepare(); };
  const pick = (x, y) => pv().resolveTarget({ x, y });
  const ops = () => describeOperations(st);
  const cutsOf = (id) => { const o = ops().find((d) => d.id === id); return o.records.flatMap((r) => r.cuts.map((c) => ({ loop: c.loopId || (c.outerLoop && c.outerLoop.id) || null, type: c.cutType, hole: Boolean(c.isHole), islands: (c.holePolys || []).length }))); };
  const make = (targets, type, fields = {}, { cancel = false } = {}) => {
    app.prepare.ok();
    pv().setSelection(targets);
    app.prepare.addOperation(type);
    pickOpen(app);
    for (const [f, v] of Object.entries(fields)) pv().setOpField(f, v);
    if (cancel) app.prepare.cancel(); else app.prepare.ok();
  };
  toPrepare();
  // each rule on its own (a red one does not hide the next): every failure is printed, the file fails if any did
  const failed = [];
  const section = (n, fn) => { try { fn(); } catch (e) { failed.push(n); console.log(`FAIL section ${n}: ${String(e.message).split(String.fromCharCode(10))[0]}`); app.prepare.cancel(); } };

  // 1. the resolver
  section(1, () => {
    const line = pick(50, 0), inside = pick(10, 10), hole = pick(30, 20);
    eq([line.kind, line.id, line.pick], ['loop', P, 'outline'], '1: a point on the plate\'s line picks the plate\'s outline (the vector)');
    eq([inside.kind, inside.id, inside.pick], ['loop', P, undefined], '1: a point inside the plate picks its area (no pick)');
    eq([hole.kind, hole.id, hole.pick], ['loop', H1, 'outline'], '1: a point on a hole\'s line picks that hole\'s outline');
  });

  // 2. VECTOR Outside
  section(2, () => {
    fresh();
    make([pick(50, 0)], 'exterior');
    eq(storeOps().length, 1, '2: a vector Outside makes ONE operation');
    const op = storeOps()[0];
    eq(op.geometry.map((r) => [r.key, r.pick]), [[keyOf('loop', P), 'outline']], '2: its membership is the plate\'s outline (pick outline)');
    eq(cutsOf(op.id).map((c) => [c.loop, c.hole]), [[P, false]], '2: it cuts the plate\'s outline ONLY (no hole cut)');
    eq(ops()[0].regions, '1 shape', '2: its row says "1 shape"');
  });

  // 3. AREA Outside: two rows; the file = today's one row; Cancel makes neither; one Undo takes both
  section(3, () => {
    fresh();
    make([pick(10, 10)], 'exterior', { cutDepth: 6.35, holdPart: 'tabs' }, { cancel: true });
    eq(storeOps().length, 0, '3: an area Outside cancelled: no operation at all');
    make([pick(10, 10)], 'exterior', { cutDepth: 6.35, holdPart: 'tabs' });
    eq(storeOps().map((o) => o.type), ['interior', 'exterior'], '3: an area Outside on OK: an Inside row (its holes) + the Outside row, the holes first in the list');
    const out = storeOps().find((o) => o.type === 'exterior'), ins = storeOps().find((o) => o.type === 'interior');
    eq(out.geometry.map((r) => [r.key, r.pick]), [[keyOf('loop', P), 'outline']], '3: the Outside holds the plate\'s outline only');
    eq(ins.geometry.map((r) => [r.key, r.pick]).sort(), [[keyOf('loop', H1), 'outline'], [keyOf('loop', H2), 'outline']].sort(), '3: the Inside holds the two holes, each its own outline');
    const { holdPart, tabCount, tabWidth, holdThickness, ...rest } = out.settings; // eslint-disable-line no-unused-vars
    eq(ins.settings, rest, '3: the Inside starts with the Outside\'s settings (bit, depth, offset) without Hold part');
    eq(cutsOf(out.id).map((c) => [c.loop, c.type, c.hole]).filter((c) => !c[2]).length >= 1 && cutsOf(out.id).every((c) => !c.hole), true, '3: the Outside row cuts no hole');
    eq([...new Set(cutsOf(ins.id).map((c) => `${c.loop}:${c.type}`))].sort(), [`${H1}:interior`, `${H2}:interior`].sort(), '3: the Inside row cuts both holes on the inside');
    eq(ops().map((o) => o.regions).sort(), ['1 shape', '2 shapes'], '3: the rows say "1 shape" and "2 shapes"');
    console.log('3: rows: ' + JSON.stringify(ops().map((o) => [o.cutType, o.regions, o.depthText, o.detail])));
    ok(/gaps/.test(ops().find((o) => o.cutType === 'exterior').detail) && ops().find((o) => o.cutType === 'interior').detail === null, '3: the Outside holds its part with tabs (gaps), the holes Inside holds nothing (as the automatic holes before)');
    ok(min(ins, out), '3: the file writes the holes before the plate\'s outline (their file places)');
    const now = exportFileOf(st).svg;
    // TODAY's one row: an Outside on the plate's AREA (the membership without a pick), the same settings: its holes are cut automatically
    const outSettings = { ...out.settings };
    applyStore(null);
    const legacy = newOperation('exterior', [keyOf('loop', P)], st); setOpFields(legacy, outSettings, st);
    eq(legacy.geometry.map((r) => r.pick), [undefined], '3: (the reference: one row on the area, no pick)');
    const before = exportFileOf(st).svg;
    eq(now, before, '3: the exported file of the two rows = byte for byte today\'s one-row file');
    console.log(`3: area Outside file md5 ${md5(now)} = one-row file md5 ${md5(before)} (${now.length} bytes)`);
    // one Undo takes both rows away
    fresh();
    make([pick(10, 10)], 'exterior');
    eq(storeOps().length, 2, '3: (again: two rows)');
    app.modes.showMode('design'); st.undo(); toPrepare();
    eq(storeOps().length, 0, '3: ONE Undo takes the Outside AND its holes\' Inside away (one undo step for the tap)');
    app.modes.showMode('design'); st.redo(); toPrepare();
    eq(storeOps().map((o) => o.type), ['interior', 'exterior'], '3: Redo brings both back');
  });

  // 4. Pocket: vector = the whole inside (no island); area = islands, one row
  section(4, () => {
    fresh();
    make([pick(50, 0)], 'pocket');
    let op = storeOps()[0];
    eq([storeOps().length, op.geometry[0].pick], [1, 'outline'], '4: a vector Pocket: one row, the plate\'s outline');
    eq(cutsOf(op.id).filter((c) => c.type === 'pocket').map((c) => c.islands), [0], '4: a vector Pocket clears the WHOLE inside: no island');
    eq(ops()[0].regions, '1 shape', '4: its row says "1 shape"');
    fresh();
    make([pick(10, 10)], 'pocket');
    op = storeOps()[0];
    eq([storeOps().length, op.geometry[0].pick], [1, undefined], '4: an area Pocket: ONE row, the area');
    eq(cutsOf(op.id).filter((c) => c.type === 'pocket').map((c) => c.islands), [2], '4: an area Pocket keeps the two holes as islands (as before)');
    eq(ops()[0].regions, '1 region', '4: its row says "1 region"');
  });

  // 5. several inner loops picked one by one
  section(5, () => {
    fresh();
    make([pick(30, 20), pick(70, 20)], 'interior');
    const op = storeOps()[0];
    eq(op.geometry.map((r) => [r.key, r.pick]).sort(), [[keyOf('loop', H1), 'outline'], [keyOf('loop', H2), 'outline']].sort(), '5: the two holes\' lines into an Inside: both, each its own outline');
    eq([...new Set(cutsOf(op.id).map((c) => `${c.loop}:${c.type}:${c.hole}`))].sort(), [`${H1}:interior:false`, `${H2}:interior:false`].sort(), '5: each hole cut on its inside, nothing else');
  });

  // 6. a tap into an OPEN operation (togglePick)
  section(6, () => {
    fresh();
    const op = newOperation('exterior', [], st);
    let r = CP.togglePick(op, pick(50, 0), st);
    eq([r.key, r.removed, op.geometry.map((g) => g.pick)], [keyOf('loop', P), false, ['outline']], '6: the line into an open Outside: the outline goes in');
    r = CP.togglePick(op, pick(50, 0), st);
    eq([r.removed, op.geometry.length], [true, 0], '6: the line of a loop already in it: taken out');
    r = CP.togglePick(op, pick(10, 10), st);
    eq([op.geometry.map((g) => [g.key, g.pick]), r.area], [[[keyOf('loop', P), 'outline']], { kind: 'loop', id: P }], '6: an area into an open Outside: its outline now, the area kept for its holes\' Inside on OK');
    const stock = setStock(keyOf('loop', P), st).op;
    eq(stock.geometry.map((g) => g.pick), [undefined], '6: (the Stock as before)');
    const s2 = newOperation('stock', [], st);
    CP.togglePick(s2, pick(50, 0), st);
    eq(s2.geometry.map((g) => [g.key, g.pick]), [[keyOf('loop', P), undefined]], '6: a line into a Stock = the area (Stock unchanged)');
  });

  // 7. a SAVED design (version 5, an Outside on the plate's area, no pick): byte for byte as before
  section(7, () => {
    fresh();
    const sidecar = { version: 5, operations: [{ id: 'op-1', type: 'exterior', on: true, settings: { cutDepth: 6.35, cutOffset: 0, toolDia: 6.35, cutterShape: 'endmill', cutterAngle: 90, ...PICKED }, geometry: [{ key: keyOf('loop', P), seq: 1 }] }], regions: {}, nextSeq: 2, listOrder: 'default', stock: { thickness: 19.05, width: null, height: null, margin: 152.4 } };
    applyShaperDoc(JSON.parse(JSON.stringify(sidecar)), st); app.prepare.afterRestore(); toPrepare();
    eq(storeOps().map((o) => [o.type, o.geometry.map((r) => [r.key, r.pick])]), [['exterior', [[keyOf('loop', P), undefined]]]], '7: the saved Outside opens as it was (its area, no pick: never converted)');
    eq(cutsOf('op-1').filter((c) => c.hole).map((c) => `${c.loop}:${c.type}`).sort(), [`${H1}:interior`, `${H2}:interior`].sort(), '7: it still cuts its holes automatically');
    eq(ops()[0].regions, '1 region', '7: its row says "1 region" (as before 1163)');
    const svg = exportFileOf(st).svg;
    console.log(`7: saved design file md5 ${md5(svg)} (${svg.length} bytes)`);
    eq(md5(svg), SAVED_MD5, '7: its file is byte for byte the file of origin/main 9195010');
  });
  assert.deepEqual(failed, [], `sections failed: ${failed.join(", ")}`);
  console.log(`pick-rule-1163-node: ${checks} checks passed`);
} finally {
  await app.close?.();
}
process.exit(0);

function min(ins, out) { return Math.max(...ins.geometry.map((r) => r.seq)) < Math.min(...out.geometry.map((r) => r.seq)); }
