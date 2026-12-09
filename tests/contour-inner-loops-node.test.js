// tests/contour-inner-loops-node.test.js — Contour inner fill loops run at regular Step depth even when Adaptive heights is off.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief } from './relief-op-1078.js';
import { setOpSettings } from '../apps/shaper/src/operations-store.js';
import { planEntries, planOwnedLoops } from '../apps/shaper/src/cut-plan.js';
import { effectiveCutRecord } from '../apps/shaper/src/shaper.js';
import { deriveItem, loopsWithPolygons } from '../apps/shaper/src/op-derive.js';
import { PICKED } from './bits-1111.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(M.lofted({ outer: [{ z: 1.5, pts: M.rect(16, 16, 24, 24) }, { z: 0.5, pts: M.rect(13, 13, 27, 27) }, { z: 0.5, pts: M.rect(3, 3, 37, 37) }, { z: 0, pts: M.rect(0, 0, 40, 40) }] })), 'terrace.stl').ok, 'setup: the terrace');
  const contour = addOnRelief(app, 'contour');
  setOpSettings(contour, { ...contour.settings, ...PICKED, toolDia: 3.175, cutterShape: 'ballnose', adaptiveHeights: false, leftover: 0.05, stepDepth: 0.5, cutDepth: 'model' });
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const e = planEntries().find((x) => x.opId === contour.id), rec = effectiveCutRecord(e.rec);
  const cuts = deriveItem(e.target, rec, st, loops, loopPolys, owned).paths.cuts;
  const fillCuts = cuts.filter((c) => c.terrace && c.terrace.fill);
  ok(fillCuts.length > 0, `contour generates inner fill loops even with adaptiveHeights=false (got ${fillCuts.length})`);
  const wallDepths = [...new Set(cuts.filter((c) => !(c.terrace && c.terrace.fill)).map((c) => c.terrace.depth))];
  ok(wallDepths.every((d) => Math.abs(d - 0.5) < 0.02 || Math.abs(d - 1.0) < 0.02 || Math.abs(d - 1.5) < 0.02), `non-fill depths stay on regular 0.5 mm Step depth grid: ${JSON.stringify(wallDepths)}`);
  // Ridge between passes stays editable when Adaptive heights is off
  app.prepare.edit(contour.id);
  app.press(app.document.querySelector('#prepare-panel .cut-tab[data-tab="passes"]'));
  const leftoverRow = app.document.querySelector('#prepare-panel .cut-row[data-row="leftover"]');
  ok(leftoverRow && !('off' in leftoverRow.dataset), 'Ridge between passes row stays live when Adaptive heights is off');
  app.prepare.cancel();
} finally {
  await app.close();
}
console.log(`contour-inner-loops-node: ${checks} checks passed`);
