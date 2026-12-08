// tests/cards-stock-model-1153-node.test.js — TASK 1153 PART 7 (the owner twice had a board thinner than the model): the Stock card (stock-card.js, the board's Thickness in the
// Export footer) has a "From model" button beside the thickness: it sets the board's thickness ONCE to what the relief needs (stock.js reliefNeed: the part's height placed by its Z
// position; several reliefs: the largest), ONE undo step; disabled when the design has no relief. On the Shaper node page (tests/helpers/node-app.js):
//  1. a drawn square, no relief: the button disabled;
//  2. a 20 mm dome inserted (the board left at its own 19.05 mm): enabled; pressed: 20 mm, one undo step; Undo: 19.05 again;
//  3. its Z position -2 (sunk 2 mm): 22 mm; a second, 26 mm dome: the largest, 26 mm;
//  4. a plain one-time set: the part made 30 mm tall afterwards leaves the board at what was set (no live link).
// Fails on main (c7d626f3): no such button.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { getStock } from '../apps/shaper/src/stock.js';
import { hintLabel } from '../apps/shaper/src/param-hints.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
try {
  const st = app.state, btn = () => app.document.getElementById('review-stock-from-model');
  eq([!!btn(), hintLabel('stockFromModel')], [true, 'From model'], 'the button, beside the thickness');
  // 1. no relief
  [[0, 0], [40, 0], [40, 40], [0, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  st.saveState('draw');
  app.modes.showMode('prepare');
  eq(btn().disabled, true, '1: a drawn design, no relief: disabled');
  // 2. a 20 mm dome inserted: the board keeps its 19.05 mm
  eq(app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl').ok, true, '2: the dome inserted');
  const before = getStock().thickness;
  eq([btn().disabled, before < 20], [false, true], `2: a relief: enabled; the board (${before} mm) thinner than the 20 mm part`);
  const h = st.history.length;
  app.press(btn());
  near(getStock().thickness, 20, '2: From model: the board is 20 mm');
  eq(st.history.length, h + 1, '2: ONE undo step');
  app.undo();
  near(getStock().thickness, before, '2: Undo: the board as it was');
  // 3. sunk 2 mm: 22; a second dome of 26 mm: the largest
  eq(app.stl.reslice({ zMm: -2 }).ok, true, '3: the dome sunk 2 mm');
  app.press(btn());
  near(getStock().thickness, 22, '3: its height placed by its Z position: 22 mm');
  eq(app.stl.insertFile(M.binaryStl(M.dome(26, 16, 48)), 'dome2.stl').ok, true, '3: a second dome, 26 mm');
  app.press(btn());
  near(getStock().thickness, 26, '3: several reliefs: the largest, 26 mm');
  // 4. a one-time set: the part changed later, the board stays
  eq(app.stl.reslice({ size: { axis: 'z', mm: 30, linked: false } }).ok, true, '4: the second dome made 30 mm tall');
  near(getStock().thickness, 26, '4: the board stays 26 mm (no live link)');
} finally { await app.close(); }
console.log(`cards-stock-model-1153-node: ${checks} checks passed`);
