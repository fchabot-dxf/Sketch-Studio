// tests/stock-saved-1154-node.test.js — TASK 1154 STEP 1: STOCK TO LEAVE replaces a Roughing's Finish allowance / Offset / Floor allowance and a Contour's Offset / Floor
// allowance. On the Shaper node page (tests/helpers/node-app.js):
//  1. the SAVED design (tests/stock-saved-1154.js: every old field stored) saved and opened again (applyShaperDoc: migrateStock): its download BYTE-IDENTICAL to what origin/main
//     202e9b1d exported for it (tests/fixtures/stock-1154-saved.json, tests/stock-saved-1154-make.mjs); the fields read into the pair where the pair says them (a Roughing's
//     allowance, a drawn Roughing's Offset + allowance and Floor allowance, a Contour's Offset), kept as stored where it cannot (a relief Roughing's Offset, a relief Floor
//     allowance); opened once more: nothing changes;
//  1b. (round 2) the drawn-shape Contours task 1153 keeps (a Top, a Floor allowance) read into the pair, the file unchanged;
//  2. the document is version 5 (a version 4 app does not write over it: task 812's guard);
//  3. STEP 2: a version 4 Contour with Adaptive heights on is read as Step depth = its Leftover, Minimum step 0 (its paths byte-identical: the download above).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { opById, storeOps } from '../apps/shaper/src/operations-store.js';
import { captureShaperDoc, applyShaperDoc, DOC_VERSION } from '../apps/shaper/src/shaper-doc.js';
import { buildSavedDesign, exportsOf, SAVED_OPS } from './stock-saved-1154.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
SettingsManager.set('LENGTH_PRECISION', null);
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/stock-1154-saved.json', import.meta.url), 'utf8'));
const app = await open({ host: 'shaper' });
try {
  const ids = buildSavedDesign(app);
  const saved = captureShaperDoc();
  eq(saved.version, 6, '2: the document is version 5 or later (TASK 1163: 6, the membership pick)');
  eq(DOC_VERSION, 6, '2: (DOC_VERSION; TASK 1163: 6)');
  applyShaperDoc({ ...JSON.parse(JSON.stringify(saved)), version: 4 }, app.state); app.prepare.afterRestore(); // the design opened again, as the version 4 document it was saved as (the old fields)
  const now = exportsOf(app);
  eq(now.main === FIX.main, true, `1: the saved design's download is byte-identical to origin/main's (${now.main.length} vs ${FIX.main.length} bytes)`);
  const st = (n) => { const s = opById(ids[n]).settings; return Object.fromEntries(['stockSides', 'stockFloor', 'finishAllowance', 'cutOffset', 'floorAllowance'].filter((k) => k in s).map((k) => [k, s[k]])); };
  eq(st('rough-relief-allow'), { stockSides: 0.5 }, '1: a relief Roughing\'s Finish allowance is its Stock to leave: sides');
  eq(st('rough-relief-offset'), { stockSides: 0.2, cutOffset: 0.3 }, '1: a relief Roughing\'s Offset is KEPT as stored (the pair cannot say it: listed)');
  eq(st('rough-relief-floor'), { floorAllowance: 0.4 }, '1: a relief Roughing\'s Floor allowance is KEPT as stored (it raises the deepest level only: listed)');
  eq(st('rough-drawn'), { stockSides: 0.75, stockFloor: 0.3 }, '1: a drawn Roughing: sides = allowance + Offset (its cut\'s offset, the same sum), floor = its Floor allowance');
  eq(st('rough-drawn-neg'), { stockSides: -0.2 }, '1: a drawn Roughing\'s negative Offset: a negative Stock to leave on the sides');
  eq(st('contour-relief-offset'), { stockSides: 0.15 }, '1: a relief Contour\'s Offset is its Stock to leave: sides');
  eq(st('contour-relief-floor'), { stockSides: -0.1, floorAllowance: 0.5 }, '1: a relief Contour: its negative Offset the sides; its Floor allowance kept as stored (listed)');
  // (round 2) task 1153 kept these drawn-shape Contours as Contours (a Top / a Floor allowance): read into the pair, their file the same (the download above)
  eq([opById(ids['contour-drawn-online-top']).type, st('contour-drawn-online-top')], ['contour', { stockSides: 0.3 }], '1: a drawn On line Contour with a Top: its Offset is its sides (the file still writes it on the On line path, as before)');
  eq([opById(ids['contour-drawn-inside-floor']).type, st('contour-drawn-inside-floor')], ['contour', { stockSides: 0.2, stockFloor: 0.5 }], '1: a drawn Inside Contour with a Floor allowance: sides = its Offset, floor = its Floor allowance (one level: the same depth)');
  const ad = opById(ids['contour-relief-adaptive']).settings;
  eq([ad.adaptiveHeights, ad.stepDepth, ad.minimumStep, ad.leftover], [true, 0.1, 0, 0.1], '3 (STEP 2): a version 4 Contour with Adaptive heights on: Step depth = its Leftover (the levels it had), Minimum step 0 (the file’s own grid: the heights it added)');
  eq(opById(ids['contour-relief-offset']).settings.minimumStep, undefined, '3: Adaptive heights off: nothing read (its Step depth was its levels already)');
  const again = captureShaperDoc();
  applyShaperDoc(JSON.parse(JSON.stringify(again)), app.state); app.prepare.afterRestore();
  eq(JSON.stringify(captureShaperDoc().operations), JSON.stringify(again.operations), '1: opened once more: nothing changes (the migration is made once)');
  eq(exportsOf(app).main === FIX.main, true, '1: and its download is still byte-identical');
  eq(SAVED_OPS.length, storeOps().length, '1: (every saved operation there)');
} finally { await app.close(); }
console.log(`stock-saved-1154-node: ${checks} checks passed`);
