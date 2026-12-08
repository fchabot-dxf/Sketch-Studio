// tests/cards-steptop-1153-node.test.js — TASK 1153 PART 3 (owner: "For roughing I basically usually just need tool and step depth, can you keep step depth at top"): a Roughing's
// Step depth row sits on the card's FIRST tab (Tool), right under the Tool row (cut-panel.js CARD_TABS + the rows' order); a relief Contour's own step row (its Leftover, "Ridge between
// passes") the same. On the Shaper node page (tests/helpers/node-app.js), a dome relief: its Roughing open: the Tool tab shows [bit, stepDepth]; its Contour: [bit, adaptiveHeights, stepDepth, leftover] (its box kept, owner); a Roughing
// of a drawn square: [bit, stepDepth]. Fails on main (c7d626f3): the Step depth was on the Passes tab.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import * as M from './helpers/stl-mesh.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { CARD_TABS } from '../apps/shaper/src/cut-panel.js';
import { addOnRelief } from './relief-op-1078.js';
import { pickOpen } from './bits-1111.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
eq(CARD_TABS[0].id, 'tool', 'the first tab is Tool');
eq(CARD_TABS[0].rows, ['bit', 'adaptiveHeights', 'stepDepth', 'minimumStep', 'leftover', 'stockSides', 'stockFloor'], 'the Tool tab: the bit, then a relief Contour’s Adaptive heights box (kept, owner) and the Step depth / Ridge between passes it switches, then (TASK 1154) Stock to leave: sides, floor (the table)');
const app = await open({ host: 'shaper' });
try {
  const doc = app.document, st = app.state;
  app.modes.showMode('prepare');
  eq(app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl').ok, true, 'setup: the dome');
  // the rows the card shows on its active tab, in order
  const shown = () => [...doc.querySelectorAll('#prepare-panel .cut-rows > .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset)).map((r) => r.dataset.row || r.dataset.param);
  const activeTab = () => doc.querySelector('#prepare-panel .cut-tab.is-active').dataset.tab;
  const rough = addOnRelief(app);
  app.prepare.edit(rough.id);
  eq([activeTab(), shown()], ['tool', ['bit', 'stepDepth', 'stockSides', 'stockFloor']], 'the relief Roughing opens on Tool: its bit, then its Step depth right under it (TASK 1154: then its Stock to leave)');
  app.prepare.ok();
  const contour = addOnRelief(app, 'contour');
  app.prepare.edit(contour.id);
  app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'));
  eq(shown(), ['bit', 'adaptiveHeights', 'stepDepth', 'minimumStep', 'leftover', 'stockSides', 'stockFloor'] /* TASK 1154 */, 'the relief Contour\'s Tool tab: its bit, its Adaptive heights box (kept, owner), the Step depth (greyed while it is on) and its own step ("Ridge between passes")');
  app.prepare.ok();
  // a drawn square's Roughing too
  app.modes.showMode('design');
  [[100, 0], [140, 0], [140, 40], [100, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  st.saveState('draw');
  app.modes.showMode('prepare');
  const K = keyOf('loop', findLoops(st).find((l) => l.edges.includes('As0')).id), i = K.indexOf(':');
  app.prepare.view().setSelection([{ kind: K.slice(0, i), id: K.slice(i + 1) }]);
  app.prepare.addOperation('roughing'); pickOpen(app);
  app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="tool"]'));
  eq(shown(), ['bit', 'stepDepth', 'stockSides', 'stockFloor'] /* TASK 1154 */, 'a drawn square\'s Roughing: the Step depth under the bit too');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`cards-steptop-1153-node: ${checks} checks passed`);
