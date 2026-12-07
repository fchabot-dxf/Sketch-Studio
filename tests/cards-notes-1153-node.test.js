// tests/cards-notes-1153-node.test.js — TASK 1153 PART 1 (owner: "these notes section is useless remove it"): the operation card has NO notes section any more; what
// it said that was a REFUSAL (nothing is made, or not what was asked) is said on the operation's Operations list ROW (operations.js describe: its second line, its
// tooltip), and the refusal of an ACTION (a shape an open operation cannot take) in Prepare's one-line notice. On the Shaper node page (tests/helpers/node-app.js):
//  1. an open Roughing / Pocket / Outside card has no .cut-note area (and no note in its model);
//  2. the rows: a Roughing whose boundary is the Stock in a design with none ("nothing to cut: the design has no Stock ..."), an Outside whose tabs are as thick as its
//     depth ("tabs refused: tab thickness ... nothing to hold; cut without them"), a Spiral pocket too small for its bit ("refused: the bit does not fit in the pocket;
//     cut as Freehand"), an operation deeper than its bit's cutting length (tool-table.js cutLengthNote's sentence);
//  3. an open Outside, a click on an open line: not added, Prepare's notice says why (it was the card's note line); an Outside of a square + the line: the line left out,
//     the notice says so.
// Fails on main (c7d626f3): the card has its .cut-note area; the rows said "1 shape: nothing to cut", "tabs refused on 1", "refused on 1: cut as Freehand" (no why) and
// nothing of the cutting length; the action's refusal was in the card's note area.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import * as M from './helpers/stl-mesh.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';
import { pickOpen } from './bits-1111.js';
import { addOnRelief } from './relief-op-1078.js';
import { openRowSub } from './op-row-1153.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

function rect(st, n, x0, y0, x1, y1) {
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y], i) => st.joints.set(`${n}j${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `${n}s${i}`, type: 'line', joints: [`${n}j${i}`, `${n}j${(i + 1) % 4}`], sketchId: 'sketch-1' });
}

const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document, q = (s) => doc.querySelector(s);
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
  eq(res.ok, true, 'setup: the dome inserted');
  app.modes.showMode('design');
  rect(st, 'A', 100, 0, 140, 40); rect(st, 'P', 160, 0, 164, 4);
  st.joints.set('Lj0', { x: 100, y: 70, sketchId: 'sketch-1' }); st.joints.set('Lj1', { x: 200, y: 70, sketchId: 'sketch-1' });
  st.shapes.push({ id: 'Ls0', type: 'line', joints: ['Lj0', 'Lj1'], sketchId: 'sketch-1' });
  st.saveState('draw');
  app.modes.showMode('prepare');
  const pv = () => app.prepare.view();
  const loops = findLoops(st), K = Object.fromEntries(['A', 'P'].map((n) => [n, keyOf('loop', loops.find((l) => l.edges.includes(`${n}s0`)).id)]));
  const sel = (key) => { const i = key.indexOf(':'); pv().setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1) }]); };
  const rowOf = (id) => ({ sub: openRowSub(app, id) }); // the row's second line after the bit it names (tests/op-row-1153.js)
  const notice = () => (q('#prepare-notice').hidden ? null : q('#prepare-notice').textContent);
  const clickAt = (x, y, o = {}) => { const pc = doc.getElementById('prepare-canvas'); const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc, ...o }); };

  // 1. the Roughing, its boundary the Stock (the design has none): nothing to cut, and why, on its row
  const rough = addOnRelief(app);
  app.prepare.edit(rough.id);
  eq([!!q('.cut-note'), !!q('.cut-note-wrap')], [false, false], '1: the open Roughing card has no notes area');
  pv().setOpField('boundary', 'stock');
  app.prepare.ok();
  const rr = rowOf(rough.id);
  eq(rr.sub, '1 shape: nothing to cut: the design has no Stock: mark a closed shape as Stock, or pick another boundary', '2: the Roughing row says why it cuts nothing (it said "1 shape: nothing to cut")');

  // the Outside of A: tabs thicker than the cut is deep: refused, on the row
  sel(K.A); app.prepare.addOperation('exterior'); pickOpen(app);
  eq([!!q('.cut-note'), !!q('.cut-note-wrap')], [false, false], '1: the open Outside card has no notes area');
  const out = pv().activeOp();
  pv().setOpField('cutDepth', 3); pv().setOpField('holdPart', 'tabs'); pv().setOpField('holdThickness', 5);
  app.prepare.ok();
  ok(/tabs refused: tab thickness 5 mm is not less than the cut depth 3 mm: nothing to hold; cut without them/.test(rowOf(out.id).sub), '2: the Outside row says why its tabs are refused: ' + rowOf(out.id).sub);

  // a Spiral pocket 4 x 4 mm, its bit 1/4 in: the clearing is refused, and why
  sel(K.P); app.prepare.addOperation('pocket'); pickOpen(app);
  const pk = pv().activeOp();
  eq([!!q('.cut-note'), !!q('.cut-note-wrap')], [false, false], '1: the open Pocket card has no notes area');
  pv().setOpField('cutDepth', 2); pv().setOpField('toolDia', 6.35); pv().setOpField('clearing', 'linked');
  app.prepare.ok();
  ok(/refused: the bit does not fit in the pocket; cut as Freehand/.test(rowOf(pk.id).sub), '2: the Pocket row says why its clearing is refused: ' + rowOf(pk.id).sub);

  // deeper than the bit's cutting length: the card's line, now the row's
  app.prepare.edit(out.id);
  pv().setOpField('holdPart', 'off'); pv().setOpField('cutDepth', 12); pv().setOpField('cutLength', 10); pv().setOpField('bitName', 'short bit');
  app.prepare.ok();
  ok(rowOf(out.id).sub.includes('This cut goes 12 mm deep, deeper than the 10 mm cutting length of short bit.'), '2: the Outside row says it goes deeper than its bit\'s cutting length: ' + rowOf(out.id).sub);

  // 3. an ACTION refused while an operation is open: Prepare's notice (the card has no line for it)
  app.prepare.edit(out.id);
  const before = storeOps().find((o) => o.id === out.id).geometry.length;
  clickAt(150, 70);
  eq([storeOps().find((o) => o.id === out.id).geometry.length, notice()], [before, 'This open line can’t be an Outside: an outside needs a closed shape'], '3: a click on the open line with the Outside open: not added, the notice says why');
  app.prepare.ok();
  clickAt(120, 2); clickAt(150, 70, { shift: true });
  app.prepare.addOperation('exterior'); pickOpen(app);
  eq(notice(), 'This open line can’t be an Outside: an outside needs a closed shape (left out)', '3: an Outside of A + the line: the line left out, the notice says so');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`cards-notes-1153-node: ${checks} checks passed`);
