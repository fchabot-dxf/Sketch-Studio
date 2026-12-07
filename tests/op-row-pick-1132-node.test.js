// tests/op-row-pick-1132-node.test.js — TASK 1132 (owner 2026-12-06: "When I tap a toolpath both light up"): ONE origin decides what the Operations list lights.
//  1. a ROW tapped: THAT row alone is lit (is-picked) and is THE selected row (is-selected: the selected look); the canvas draws only that operation's membership
//     of the shape (one selected group), not the other operation's on the same shape;
//  2. a SHAPE tapped on the canvas (owner 2026-12-06: "tapping the model should just select the model"): NO row is lit (S2's highlight is retired);
//  3. another row tapped: only it; empty canvas: nothing lit, nothing selected; a second tap on the selected row changes nothing.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { remakeAs } from './helpers/prepare-open.js';
import { storeOps } from '../apps/shaper/src/operations-store.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);

const app = await open({ host: 'shaper' });
try {
  const st = app.state, doc = app.document;
  [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  app.modes.showMode('prepare');
  const clickAt = (x, y) => { const pc = doc.getElementById('prepare-canvas'); const p = worldToScreen(pc, { x, y }); app.click(Math.round(p.x), Math.round(p.y), { target: pc }); };
  clickAt(0, 20); remakeAs(app, 'roughing'); app.press(doc.querySelector('.cut-ok'));
  clickAt(0, 20); remakeAs(app, 'exterior'); app.press(doc.querySelector('.cut-ok')); // TASK 1153 (h): an Outside (a Contour is refused on a drawn square)
  const [o1, o2] = storeOps().map((o) => o.id);
  const items = () => app.prepare.opList.inspect().items.filter((i) => i.id);
  const lit = () => items().filter((i) => i.picked).map((i) => i.id);
  const selected = () => items().filter((i) => i.picked).map((i) => i.id);
  const drawn = () => doc.querySelectorAll('#prepare-cut-group > g').length;
  const tapRow = (id) => app.press(doc.querySelector(`#prepare-ops .ops-row[data-id="${id}"] .ops-pick`));

  tapRow(o2);
  eq([lit(), selected(), drawn()], [[o2], [o2], 1], 'a tapped row: only it lit, it is THE selected row, the canvas draws its paths only');
  await app.pause(600); // TASK 1147: two taps within the pairing window are a double tap (it opens the operation): this is a SEPARATE second tap
  tapRow(o2);
  eq([lit(), selected(), drawn()], [[o2], [o2], 1], 'a second tap on the selected row changes nothing');
  tapRow(o1);
  eq([lit(), selected(), drawn()], [[o1], [o1], 1], 'another row: only it');
  clickAt(0, 20);
  eq([lit(), selected(), drawn()], [[], [], 2], 'a shape tapped on the canvas: it is selected and NO row is lit (owner 2026-12-06), the canvas draws its operations');
  await app.pause(600); // TASK 1147: past the pairing window of the first tap on this row
  tapRow(o1);
  eq([lit(), selected(), drawn()], [[o1], [o1], 1], 'the row again: only it');
  clickAt(50, 120);
  eq([lit(), selected(), drawn()], [[], [], 0], 'empty canvas: nothing lit, nothing selected');
  // the model tapped BEFORE a new operation (owner 2026-12-06): each type's toolbar button starts with that shape in it (a type that cannot take it leaves it out)
  for (const type of ['roughing', 'pocket', 'exterior', 'interior']) { // TASK 1153 (h): no Contour on a drawn square (refused: tests/cards-settings-1153-node)
    app.press(doc.querySelector('.cut-cancel') || doc.body);
    clickAt(50, 120); clickAt(0, 20);
    const before = storeOps().length;
    app.press(doc.querySelector(`#op-type-${type}`));
    const made = storeOps().at(-1);
    eq([storeOps().length, made && made.type, made && made.geometry.length, app.prepare.openId() === (made && made.id)], [before + 1, type, 1, true], `a new ${type} starts open with the tapped shape`);
    app.press(doc.querySelector('.cut-cancel'));
  }
  console.log(`op-row-pick-1132-node: ${checks} checks passed`);
} finally { app.close(); }
