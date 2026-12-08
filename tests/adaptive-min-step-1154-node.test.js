// tests/adaptive-min-step-1154-node.test.js — TASK 1154 STEP 2 (owner rulings 2026-12-07 turns 4822-4823: Adaptive heights "like Fusion, plus a Minimum step"): a relief
// Contour (a dome, the user's way: tests/relief-op-1078.js) on the Shaper node page:
//  1. Adaptive OFF: a pass every Step depth (its depths = the Step grid from the part's top), no rings;
//  2. Adaptive ON adds heights: its depths HOLD every depth of Adaptive off at the same Step (the Step is the widest spacing: no two consecutive depths farther apart);
//  3. no two of its depths closer than the Minimum step (calculated: a quarter of the Step; a typed one), every added depth on the Minimum step's grid from the top;
//  4. Minimum step 0 = as fine as the file writes: more heights than the calculated one (the 1124 behaviour), the same levels;
//  5. the card: the Minimum step row only with Adaptive heights on (empty = calculated, its tag), the Step depth live either way.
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
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  ok(app.stl.openFile(M.binaryStl(M.dome(20, 24, 64)), 'dome.stl').ok, 'setup: the dome');
  const contour = addOnRelief(app, 'contour');
  const st = app.state, { loops, loopPolys } = loopsWithPolygons(st), owned = planOwnedLoops(st, loops, loopPolys);
  const run = (set) => {
    setOpSettings(contour, { ...contour.settings, ...PICKED, toolDia: 3.175, cutterShape: 'ballnose', cutDepth: 'model', leftover: 0.05, ...set });
    const e = planEntries().find((x) => x.opId === contour.id);
    const cuts = deriveItem(e.target, effectiveCutRecord(e.rec), st, loops, loopPolys, owned).paths.cuts;
    return { cuts, depths: [...new Set(cuts.map((c) => +c.terrace.depth))].sort((a, b) => a - b), rings: cuts.filter((c) => c.terrace.fill).length };
  };
  const step = 1, D0 = run({ adaptiveHeights: false, stepDepth: step });
  const D = D0.depths.at(-1);
  ok(D0.depths.every((d, i) => i === D0.depths.length - 1 || Math.abs(d - (i + 1) * step) < 1e-6) && D0.rings === 0, `1: Adaptive off: a pass every Step depth (${D0.depths.join(', ')}), no rings`);
  const on = run({ adaptiveHeights: true, stepDepth: step, minimumStep: null });
  ok(D0.depths.every((d) => on.depths.some((q) => Math.abs(q - d) < 1e-6)), `2: Adaptive on holds every depth of Adaptive off (${on.depths.length} vs ${D0.depths.length} heights)`);
  ok(on.depths.length > D0.depths.length && on.depths.every((d, i) => i === 0 || d - on.depths[i - 1] <= step + 1e-6), '2: it ADDS heights, never two consecutive farther apart than the Step depth');
  const gaps = (ds) => Math.min(...ds.slice(1).map((d, i) => d - ds[i]));
  ok(gaps(on.depths) >= step / 4 - 1e-6, `3: the calculated Minimum step (a quarter of the Step: ${step / 4}): the closest two heights ${gaps(on.depths).toFixed(4)} apart`);
  ok(on.depths.every((d) => Math.abs(d / (step / 4) - Math.round(d / (step / 4))) < 1e-6 || Math.abs(d - D) < 1e-9), '3: every height on the Minimum step\'s grid from the top (or the depth itself)');
  const typed = run({ adaptiveHeights: true, stepDepth: step, minimumStep: 0.5 });
  ok(gaps(typed.depths) >= 0.5 - 1e-6 && typed.depths.length <= on.depths.length, `3: a typed Minimum step 0.5: the closest two heights ${gaps(typed.depths).toFixed(4)} apart, ${typed.depths.length} heights`);
  const fine = run({ adaptiveHeights: true, stepDepth: step, minimumStep: 0 });
  ok(fine.depths.length > on.depths.length && D0.depths.every((d) => fine.depths.some((q) => Math.abs(q - d) < 1e-6)), `4: Minimum step 0 (the file's own grid): more heights (${fine.depths.length} vs ${on.depths.length}), the same levels`);
  // 5. the card (the Minimum step unset: calculated)
  setOpSettings(contour, { ...contour.settings, minimumStep: null });
  app.prepare.edit(contour.id);
  const q = (s) => app.document.querySelector(s);
  const rowState = (name) => { const r = q(`#prepare-panel .cut-row[data-row="${name}"]`); return !r ? 'absent' : r.style.display === 'none' ? 'none' : 'off' in r.dataset ? 'greyed' : 'live'; };
  const setAdaptive = (v) => { const i = q('#prepare-panel .cut-adaptive-heights'); if (i.checked !== v) { i.checked = v; i.dispatchEvent(new app.window.Event('change')); } };
  setAdaptive(true);
  eq([rowState('stepDepth'), rowState('minimumStep'), rowState('leftover')], ['live', 'live', 'live'], '5: Adaptive heights on: the Step depth live, the Minimum step and the Ridge rows');
  eq([q('#prepare-panel .cut-minimum-step').value, q('#prepare-panel .cut-row[data-row="minimumStep"] .cut-calc-tag').hidden], ['0.25', false], '5: the Minimum step calculated (a quarter of the 1 mm Step), its tag shown');
  setAdaptive(false);
  eq([rowState('stepDepth'), rowState('minimumStep'), rowState('leftover')], ['live', 'none', 'greyed'], '5: Adaptive heights off: the Step depth live, no Minimum step row, the Ridge greyed');
  app.prepare.cancel();
} finally { await app.close(); }
console.log(`adaptive-min-step-1154-node: ${checks} checks passed`);
