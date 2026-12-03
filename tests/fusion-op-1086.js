// tests/fusion-op-1086.js — TASK 1086 (owner 2026-11-30: "yes even fusion"): a Fusion selection comes in with NO operation: each region / path keeps its model on its
// region (regions[key].source: the payload's cut type and depth; its slope / levels). A test whose subject is what a Fusion selection's operations do (a stepped
// cut, the export, the Operations list ...) first FILES the operations the import filed before 1086, through the app's one writer (cut-plan.js fileShape, join on: the
// regions of the same settings in one operation, as the import grouped them): exactly the call fusion-import.js made per region / path (buildCutRecord: the default
// record, the payload's cut type and depth, the region's slope). tests/fusion-no-op-1086-node.test.js proves that each of those operations, added from the
// operations toolbar on its shape, cuts the same (the Shaper SVG byte for byte).
import * as store from '../apps/shaper/src/operations-store.js';
import * as cutPlan from '../apps/shaper/src/cut-plan.js';
import * as shaper from '../apps/shaper/src/shaper.js';

// THE filing, one definition: run in Node on the modules above (fileImportedOps) and, from its source, in a live page on the page's own modules (fileImportedOpsLive).
// For each key of `keys` whose region kept a cut type from its payload (regions[key].source.cutType) and is in no operation yet: the operation the import filed before
// 1086. A relief part (its region has levels: 1078) is skipped: its Roughing is added as the user does (tests/relief-op-1078.js addOnRelief). Returns the keys filed.
function fileAsImported({ regionOf, memberOf, setOpSettings }, { fileShape }, { defaultCutRecord }, state, keys) {
  const filed = [];
  for (const key of keys) {
    const reg = regionOf(key);
    const type = reg && reg.source ? reg.source.cutType : null;
    if (!type || Array.isArray(reg.levels) || memberOf(key)) continue;
    // TASK 1111: an operation of today picked a bit (else it makes no toolpath): the record's sizes are the import's (its copy); 'test-bit' = tests/bits-1111.js PICKED
    // (written out here: this function also runs in a live page from its source)
    fileShape(key, { ...defaultCutRecord(), bitId: 'test-bit', cutType: type, cutDepth: reg.source.cutDepth, ...(reg.slope ? { slope: reg.slope } : {}) }, state);
    filed.push(key);
  }
  // TASK 1089: the writer stored that depth From model when every shape's IMPORTED depth equalled it (as before 1089); it now does so only when it equals what From
  // model READS (placed in the board: BUG-840), so the import's operations of before are made exactly so here, where a part's top is below the board's top
  for (const key of filed) {
    const m = memberOf(key), d = m && m.op.settings.cutDepth;
    if (typeof d === 'number' && m.op.geometry.every((r) => { const s = (regionOf(r.key) || {}).source; return s && Number(s.cutDepth) === d; })) setOpSettings(m.op, { ...m.op.settings, cutDepth: 'model' });
  }
  return filed;
}

/** File, on the sketch `state` (a node page's), the operations the import filed before 1086 for the keys `keys` (default: every region in the store). */
export const fileImportedOps = (state, keys = store.regionKeys()) => fileAsImported(store, cutPlan, shaper, state, keys);

/** The same in a REAL page (a live test: `evalJs` of tests/helpers/cdp-browser.js), on every region of the design; `src` = where the page serves the Shaper modules
 *  (the website: /apps/shaper/src; a built site: /src; the Fusion panel: ./src). Then Prepare's selection is cleared (window.__prepareView.setSelection([]), as a click
 *  on the empty canvas: its card and Operations list are drawn again, with them). Returns the keys filed. */
export const fileImportedOpsLive = (evalJs, src = '/apps/shaper/src') => evalJs(`Promise.all(['operations-store', 'cut-plan', 'shaper'].map((m) => import('${src}/' + m + '.js')))
  .then(([o, c, s]) => { const filed = (${fileAsImported.toString()})(o, c, s, window.__designController.state, o.regionKeys()); if (window.__prepareView) window.__prepareView.setSelection([]); return filed; })`);
