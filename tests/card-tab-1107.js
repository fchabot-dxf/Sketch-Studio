// tests/card-tab-1107.js (outside tests/helpers) — TASK 1107 (owner 2026-12-03: "And dont other ops could use tabs too?" -> "Ok"): EVERY operation card in Shaper's
// Prepare is organised in tabs (apps/shaper/src/cut-panel.js CARD_TABS: Tool / Geometry / Heights / Passes); a row of another tab is out of the layout. A live test that
// presses or reads a row of the open card first presses that row's tab, as a user does: tabOfRowLive(t, sel) = the tab button of the card part `sel` when that part's row
// is on a tab not shown now (null: shown, no tab bar, or no such row); showRowLive(t, sel) presses it (t.clickEl: a real press).

/** The tab button selector of the row holding `sel` when that row is on another tab of the open card, else null. `src` = where the page serves the Shaper modules. */
export const tabOfRowLive = (t, sel, src = '/apps/shaper/src') => t.evalJs(`(() => {
  const e = document.querySelector(${JSON.stringify(sel)}), row = e && e.closest('.cut-row'), bar = row && row.closest('.cut-card') && row.closest('.cut-card').querySelector('.cut-tabs');
  if (!row || !('offTab' in row.dataset) || !bar || bar.hidden) return null; // (a page with no such row: nothing imported)
  return import('${src}/cut-panel.js').then((m) => { const key = row.dataset.row || row.dataset.param, tab = m.CARD_TABS.find((x) => x.rows.includes(key));
    return tab ? '#prepare-panel .cut-tab[data-tab="' + tab.id + '"]' : null; }); })()`);

/** Press the tab of the row holding `sel` when it is on a tab not shown now (a real press through t.clickEl); nothing when it is shown. */
export async function showRowLive(t, sel, src) {
  const tab = await tabOfRowLive(t, sel, src);
  if (tab) await t.clickEl(tab);
  return tab;
}
