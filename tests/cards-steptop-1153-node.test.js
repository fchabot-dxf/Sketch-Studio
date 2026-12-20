// tests/cards-steptop-1153-node.test.js — Step depth and Stock to leave live in Passes (with Step depth at the top of Passes); Tool tab holds only the bit.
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
eq(CARD_TABS[0].rows, ['bit'], 'the Tool tab holds only the bit');
eq(CARD_TABS.find((t) => t.id === 'passes').rows.slice(0, 3), ['stepDepth', 'stockSides', 'stockFloor'], 'the Passes tab starts with Step depth then Stock to leave (TASK 1182: CARD_TABS lists each tab\'s rows in the card\'s own row order, task 1172\'s ruling)');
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
  eq([activeTab(), shown()], ['tool', ['bit']], 'the relief Roughing opens on Tool: its bit only');
  app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="passes"]'));
  eq(shown().slice(0, 3), ['stepDepth', 'stockSides', 'stockFloor'], 'the relief Roughing Passes tab starts with Step depth then Stock to leave');
  app.prepare.ok();
  const contour = addOnRelief(app, 'contour');
  app.prepare.edit(contour.id);
  app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="passes"]'));
  // task 1172 (owner ruling): Step depth, Stock to leave: sides, floor are the FIRST three rows on Passes; the rest keep their order below them
  eq(shown().slice(0, 5), ['stepDepth', 'stockSides', 'stockFloor', 'adaptiveHeights', 'leftover'], 'the relief Contour Passes tab (Adaptive heights off): Step depth, Stock to leave: sides, floor, then Adaptive heights and Ridge between passes');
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
  eq(shown(), ['bit'], 'a drawn square\'s Roughing Tool tab: bit only');
  app.press(doc.querySelector('#prepare-panel .cut-tab[data-tab="passes"]'));
  eq(shown().slice(0, 3), ['stepDepth', 'stockSides', 'stockFloor'], 'a drawn square\'s Roughing Passes tab: Step depth at top then Stock to leave');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`cards-steptop-1153-node: ${checks} checks passed`);
