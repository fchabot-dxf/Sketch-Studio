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

/**
 * The same in the REAL page (a live test, tests/helpers/cdp-browser.js): `t` = { evalJs, waitFor, clickEl } (tests/helpers/prepare-open-live.js). The relief part `key`
 * (default: the last one that came in) is picked in Prepare (the prepare view's selection, as a click on it sets it), then the operations toolbar's button (a phone: its
 * dropdown row; typeLive) makes the NEW operation, open, and the card's OK confirms it, then its paths are generated (okLive's wait). `src` = where the page serves the
 * Shaper modules: the website's /apps/shaper/src (default), the built Fusion panel's ./src. `wait: false` = the new operation's OK does not wait for its paths (a perf
 * test that times their generation itself). Returns the part's key.
 */
export async function addOnReliefLive(t, type = 'roughing', key = null, { src = '/apps/shaper/src', wait = true, bit = true } = {}) { // TASK 1111: `bit` = typeLive's
  const { typeLive } = await import('./helpers/prepare-open-live.js');
  const opOpen = () => t.evalJs(`!!(window.__prepareView && window.__prepareView.activeOp())`);
  const ok = async (what, generated = true) => {
    if (!await opOpen()) return;
    await t.clickEl('#prepare-panel .cut-ok'); await new Promise((r) => setTimeout(r, 200));
    if (generated) await t.waitFor(`import('${src}/op-paths.js').then((m) => m.generatingCount() === 0)`, `${what}: its paths generated`, 120000);
  };
  await ok('the operation open before');
  const k = await t.evalJs(`import('${src}/operations-store.js').then((m) => { const ks = m.regionKeys().filter((x) => Array.isArray((m.regionOf(x) || {}).levels));
    const k = ${JSON.stringify(key)} || ks[ks.length - 1]; if (!k) return null; const i = k.indexOf(':'); window.__prepareView.setSelection([{ kind: k.slice(0, i), id: k.slice(i + 1) }]); return k; })`);
  if (!k) throw new Error('addOnReliefLive: the design has no relief part');
  await typeLive(t, type, { bit });
  await t.waitFor(`(() => { const op = window.__prepareView.activeOp(); return !!op && op.type === ${JSON.stringify(type)} && op.geometry.some((r) => r.key === ${JSON.stringify(k)}); })()`, `the part's new ${type}, open`, 60000);
  await ok(`the part's new ${type}`, wait);
  return k;
}
