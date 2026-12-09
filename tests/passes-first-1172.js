// tests/passes-first-1172.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1172 (owner ruling 2026-12-09): an operation's Step depth and
// Stock to leave are on the card's PASSES tab, and they are its FIRST three rows, in this order: Step depth, Stock to leave: sides, Stock to leave: floor (the rest of the
// Passes rows keep their order below them). Used by the live tests that type into those rows (bit-step-1104, rough-order-1077, stock-rest-rows-1154): each checks the order
// where it opens the tab.
import assert from 'node:assert';

export const PASSES_FIRST = ['stepDepth', 'stockSides', 'stockFloor'];
// the rows the open card shows on its active tab, top to bottom, and that tab
const SHOWN_JS = `(() => ({ tab: (document.querySelector('#prepare-panel .cut-tab.is-active') || {}).dataset?.tab || null,
  rows: [...document.querySelectorAll('#prepare-panel .cut-rows > .cut-row')].filter((r) => r.style.display !== 'none' && !('offTab' in r.dataset)).map((r) => r.dataset.row || r.dataset.param) }))()`;

// the Passes tab is shown and its first three rows are Step depth, Stock to leave: sides, floor; returns every shown row
export async function assertPassesFirst(evalJs, label) {
  const { tab, rows } = await evalJs(SHOWN_JS);
  assert.deepStrictEqual([tab, rows.slice(0, PASSES_FIRST.length)], ['passes', PASSES_FIRST], `${label}: the Passes tab starts with Step depth, Stock to leave: sides, floor (task 1172): ${JSON.stringify({ tab, rows })}`);
  return rows;
}
