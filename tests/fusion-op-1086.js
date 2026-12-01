// tests/fusion-op-1086.js — TASK 1086 (owner 2026-11-30: "yes even fusion"): a Fusion selection comes in with NO operation: each region / path keeps its model on its
// region (regions[key].source: the payload's cut type and depth; its slope / levels). A node test whose subject is what a Fusion selection's operations do (a stepped
// cut, the export, the Operations list ...) first FILES the operations the import filed before 1086, through the app's one writer (cut-plan.js fileShape, join on: the
// regions of the same settings in one operation, as the import grouped them): exactly the call fusion-import.js made per region / path (buildCutRecord: the default
// record, the payload's cut type and depth, the region's slope). tests/fusion-no-op-1086-node.test.js proves that each of those operations, added from the
// operations toolbar on its shape, cuts the same (the Shaper SVG byte for byte).
import { regionOf, regionKeys, memberOf } from '../apps/shaper/src/operations-store.js';
import { fileShape } from '../apps/shaper/src/cut-plan.js';
import { defaultCutRecord } from '../apps/shaper/src/shaper.js';
import { getSelections } from '../apps/shaper/src/selection-list.js';

/** The geometry keys of the selection `id` (default: the last one that came in), in the order the import filed them. */
export const selectionKeys = (id = null) => {
  const list = getSelections();
  const e = id ? list.find((s) => s.id === id) : list.at(-1);
  return e ? [...e.cutKeys] : [];
};

/** File, on the sketch `state`, the operation the import filed before 1086 for each key of `keys` (default: every region in the store) whose region kept a cut type
 *  from its payload (regions[key].source.cutType) and is in no operation yet. A relief part (its region has levels: 1078) is skipped: its Roughing is added as the
 *  user does (tests/relief-op-1078.js addOnRelief). Returns the keys filed. */
export function fileImportedOps(state, keys = regionKeys()) {
  const filed = [];
  for (const key of keys) {
    const reg = regionOf(key);
    const type = reg && reg.source ? reg.source.cutType : null;
    if (!type || Array.isArray(reg.levels) || memberOf(key)) continue;
    fileShape(key, { ...defaultCutRecord(), cutType: type, cutDepth: reg.source.cutDepth, ...(reg.slope ? { slope: reg.slope } : {}) }, state);
    filed.push(key);
  }
  return filed;
}
