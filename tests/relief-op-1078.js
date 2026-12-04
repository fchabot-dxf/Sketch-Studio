// tests/relief-op-1078.js — TASK 1078 (owner 2026-11-30: "I dont want any automatic op added"): an imported RELIEF part (an opened / inserted STL, OBJ, 3MF, a
// Fusion sculpted body) comes in in NO operation, its levels on its region. A node test of what a Roughing / Contour does on a relief first PUTS the part in one, as
// the user does: the part picked in Prepare, the operations toolbar's button (a NEW operation, open), OK. A Roughing added so cuts exactly what the import's automatic
// Roughing of before 1078 cut (tests/no-auto-op-1078-node.test.js: the Shaper SVG byte for byte).
import { regionKeys, regionOf, storeOps } from '../apps/shaper/src/operations-store.js';
import { pickOpen } from './bits-1111.js'; // TASK 1111: a new operation picks a bit

/** The geometry keys of the design's relief parts (a region with levels), in the order they came in. */
export const reliefParts = () => regionKeys().filter((k) => Array.isArray((regionOf(k) || {}).levels));

/** Add an operation of `type` (default Roughing) on the relief part `key` (default: the last one that came in) through the toolbar, on the node page `app`
 *  (tests/helpers/node-app.js). Returns the new operation. */
export function addOnRelief(app, type = 'roughing', key = reliefParts().at(-1), { bit = true } = {}) {
  if (!key) throw new Error('addOnRelief: the design has no relief part');
  app.prepare.ok();
  const i = key.indexOf(':');
  app.prepare.view().setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1) }]);
  app.prepare.addOperation(type);
  if (bit) pickOpen(app); // TASK 1111: its bit (tests/bits-1111.js PICKED; `bit: false`: none, it asks)
  app.prepare.ok();
  return storeOps().filter((op) => op.type === type && op.geometry.some((r) => r.key === key)).pop();
}
// The same in the REAL page (a live test): tests/helpers/relief-op-1078-live.js. It is its own file so a node test importing addOnRelief does not reach the browser launcher (gate tier).
