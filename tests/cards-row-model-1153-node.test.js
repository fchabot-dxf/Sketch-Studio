// tests/cards-row-model-1153-node.test.js — TASK 1153 PART 5: a relief operation whose depth comes from the model says "From model" on its Operations list row, not "depth unset"
// (the canvas chip says so since TASK 1131: ONE wording source, param-hints.js depthFromModel). On the Shaper node page (tests/helpers/node-app.js), a dome inserted (no source depth):
// its Roughing made while its paths are being generated (the paths port answers on the next tick, as the page's worker does: the row's depth words are then the operation's own
// settings: its Depth From model): "Roughing · From model"; once generated, its levels' depths; a flat Pocket with no depth still says "depth unset" (a drawn shape has no model).
// Fails on main (c7d626f3): "Roughing · depth unset".
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import * as M from './helpers/stl-mesh.js';
import { keyOf } from '../apps/shaper/src/cut-plan.js';
import { hintLabel } from '../apps/shaper/src/param-hints.js';
import { addOnRelief } from './relief-op-1078.js';
import { pickOpen } from './bits-1111.js';
import { setPathsPort, localPort } from '../apps/shaper/src/op-paths.js';
import { opById } from '../apps/shaper/src/operations-store.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'in', { persist: false });
const app = await open({ host: 'shaper' });
try {
  const st = app.state;
  app.modes.showMode('prepare');
  eq(app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl').ok, true, 'setup: the dome inserted (an inch design)');
  const rowText = (id) => app.prepare.opList.inspect().items.find((x) => x.id === id).text;
  setPathsPort(localPort({ async: true })); // the paths come on the next tick (the page's worker: in the background)
  const rough = addOnRelief(app, 'roughing');
  app.prepare.opList.refresh();
  eq(hintLabel('depthFromModel'), 'From model', 'the one label');
  eq([Number(opById(rough.id).settings.cutDepth) > 0, rowText(rough.id)], [false, 'Roughing · From model'], 'the relief\'s Roughing, its paths generating: its Depth no number (From model), the row says so (it said "depth unset")');
  await new Promise((r) => setTimeout(r, 50));
  app.prepare.opList.refresh();
  eq(/^Roughing · [\d.]+–[\d.]+ in$/.test(rowText(rough.id)), true, 'generated: the row says its levels\' depths: ' + rowText(rough.id));
  app.modes.showMode('design');
  [[100, 0], [140, 0], [140, 40], [100, 40]].forEach(([x, y], i) => st.joints.set(`Aj${i}`, { x, y, sketchId: 'sketch-1' }));
  for (let i = 0; i < 4; i++) st.shapes.push({ id: `As${i}`, type: 'line', joints: [`Aj${i}`, `Aj${(i + 1) % 4}`], sketchId: 'sketch-1' });
  st.saveState('draw');
  app.modes.showMode('prepare');
  const K = keyOf('loop', findLoops(st).find((l) => l.edges.includes('As0')).id), i = K.indexOf(':');
  app.prepare.view().setSelection([{ kind: K.slice(0, i), id: K.slice(i + 1) }]);
  app.prepare.addOperation('pocket'); pickOpen(app);
  const pocketId = app.prepare.openId();
  app.prepare.ok();
  eq(rowText(pocketId), 'Pocket · depth unset', 'a drawn Pocket with no depth: "depth unset" (no model to read)');
} finally { await app.close(); }
console.log(`cards-row-model-1153-node: ${checks} checks passed`);
