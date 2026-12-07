// tests/bit-menu-1148.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1148: the card's Tool menu has one TAB per bit type the user has (apps/shaper/src/bit-type-tabs.js): a test that reads or presses a
// row of a bit that is not on the open tab presses that bit's tab first. `page`: { q, qa, press } of the test's page.
/** The Tool menu's row of bit `id` (its type's tab pressed when the open tab does not hold it), or null. */
export function bitOpt({ q, qa, press }, id) {
  let o = q(`.cut-bit-opt[data-bit="${id}"]`);
  for (const t of qa('.cut-bit-tab')) { if (o) break; press(t); o = q(`.cut-bit-opt[data-bit="${id}"]`); }
  return o;
}
/** The element a test's selector names: a Tool menu row (`.cut-bit-opt[data-bit="<id>"]`) through its tab, anything else as it is. */
export function elOf(page, selector) {
  const m = /^\.cut-bit-opt\[data-bit="(.+)"\]$/.exec(selector);
  return m ? bitOpt(page, m[1]) : page.q(selector);
}
/** `map(row)` of every row of the Tool menu, tab by tab (the tabs in order; the one list when there is no strip). */
export function menuRows({ qa, press }, map) {
  const tabs = qa('.cut-bit-tab');
  if (!tabs.length) return qa('.cut-bit-opt').map(map);
  return tabs.flatMap((t) => { press(t); return qa('.cut-bit-opt').map(map); });
}
/** The My bits list's row of bit `id` (the tab of its type pressed when the open tab does not hold it), or null. */
export function listRow({ q, qa, press }, id) {
  let r = q(`.tt-row[data-bit="${id}"]`);
  for (const t of qa('.tt-list-tab')) { if (r) break; press(t); r = q(`.tt-row[data-bit="${id}"]`); }
  return r;
}

// ── the same in a REAL page (a live test: `t` = { evalJs, clickEl }) ──
const TAB = (ty) => `.cut-bit-pop .cut-bit-tab[data-type="${ty}"]`;
/** The open Tool menu: the tab that holds the row of bit `id` pressed (a real press through t.clickEl) when the open tab does not. Nothing when the row is shown / there is no strip. */
export async function bitTabLive(t, id) {
  const has = () => t.evalJs(`!!document.querySelector('.cut-bit-pop .cut-bit-opt[data-bit="${id}"]')`);
  if (await has()) return;
  for (const ty of await t.evalJs(`[...document.querySelectorAll('.cut-bit-pop .cut-bit-tab')].map((b) => b.dataset.type)`)) { await t.clickEl(TAB(ty)); if (await has()) return; }
}
/** `map` (the source of a function of a row element) of every row of the open Tool menu, tab by tab (the one list when there is no strip). */
export async function menuRowsLive(t, map) {
  const read = () => t.evalJs(`[...document.querySelectorAll('.cut-bit-pop .cut-bit-opt')].map(${map})`);
  const tabs = await t.evalJs(`[...document.querySelectorAll('.cut-bit-pop .cut-bit-tab')].map((b) => b.dataset.type)`);
  if (!tabs.length) return read();
  const out = [];
  for (const ty of tabs) { await t.clickEl(TAB(ty)); out.push(...await read()); }
  return out;
}
/** The My bits window's list: the tab of bit `id` pressed when its row is not shown. */
export async function listTabLive(t, id) {
  const has = () => t.evalJs(`!!document.querySelector('#tool-table-modal .tt-row[data-bit="${id}"]')`);
  if (await has()) return;
  for (const ty of await t.evalJs(`[...document.querySelectorAll('#tool-table-modal .tt-list-tab')].map((b) => b.dataset.type)`)) { await t.clickEl(`#tool-table-modal .tt-list-tab[data-type="${ty}"]`); if (await has()) return; }
}
