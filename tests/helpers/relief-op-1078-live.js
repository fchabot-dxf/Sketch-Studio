// tests/helpers/relief-op-1078-live.js — TASK 1116: addOnReliefLive, split out of tests/relief-op-1078.js. It reaches the browser launcher (prepare-open-live.js -> cdp-browser.js), so a node test
// that imports addOnRelief from relief-op-1078.js must not drag it in (gate.cjs classes a file by what it imports: that made ~23 node tests `live`).

/**
 * The same in the REAL page (a live test, tests/helpers/cdp-browser.js): `t` = { evalJs, waitFor, clickEl } (tests/helpers/prepare-open-live.js). The relief part `key`
 * (default: the last one that came in) is picked in Prepare (the prepare view's selection, as a click on it sets it), then the operations toolbar's button (a phone: its
 * dropdown row; typeLive) makes the NEW operation, open, and the card's OK confirms it, then its paths are generated (okLive's wait). `src` = where the page serves the
 * Shaper modules: the website's /apps/shaper/src (default), the built Fusion panel's ./src. `wait: false` = the new operation's OK does not wait for its paths (a perf
 * test that times their generation itself). Returns the part's key.
 */
export async function addOnReliefLive(t, type = 'roughing', key = null, { src = '/apps/shaper/src', wait = true, bit = true } = {}) { // TASK 1111: `bit` = typeLive's (false: no bit picked)
  const { typeLive } = await import('./prepare-open-live.js');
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
