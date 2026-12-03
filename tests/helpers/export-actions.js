// tests/helpers/export-actions.js -- TASK 880 (owner turn 3484): Shaper's Export view has no side panel. Its three actions are (TASK 1113: now PREPARE's, Simulation keeps Generate) the stage's HEADER
// actions (#btn-generate-svg, #btn-sync-shaper, #link-shaper-hub: app-header.js buildStageAction); where the header hides (a phone, a phone in landscape) the
// drawer lists the same actions under its stage buttons (.sk-sidebar-stage-actions [data-action="<id>"]). Its Thickness and Material are the footer's
// controls (#review-settings), folded into one footer button (#btn-footer-controls) where the footer row is short (app-footer.js FOOTER_FOLD_QUERY).
//
// pressExportAction(cdp, click, id): (TASK 1113: Sync / Open ShaperHub switch to Prepare first) presses the action as a user sees it: the header's button, or (header hidden) the drawer's copy after opening the drawer.
//   click(selector) = the test's own real press (mouse or touch).
// openCutsCard(cdp, click): the 2D / Paths view's Cuts card (over the view) unfolded, its list at the top.
// showExportSettings(cdp, click): makes the footer's Export settings reachable (opens the fold card where they are folded); returns true if it opened it.
const shown = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`;

// TASK 1113: the export actions are Prepare's header actions and Simulation keeps Download SVG (the same declaration): both stages' groups hold a button for it (only the first carries the DOM id, app-header.js), so the press is scoped to the SHOWN group and found by data-action (.sk-header-stage-actions:not([hidden])).
export async function pressExportAction({ evalJs, waitFor }, click, id) {
  const head = `.sk-header-stage-actions:not([hidden]) [data-action="${id}"]`;
  const drawer = `.sk-sidebar-stage-actions:not([hidden]) [data-action="${id}"]`;
  if (id !== 'btn-generate-svg') await showPrepare({ evalJs, waitFor }, click); // Sync / Open ShaperHub are Prepare's only (Simulation keeps Generate)
  if (await evalJs(shown(head))) { await click(head); return 'header'; }
  await click('.sk-sidebar-chevron');
  await waitFor(shown(drawer), 'the drawer lists the export action ' + id);
  await click(drawer);
  return 'drawer';
}

// Prepare as the shown stage (its header tab, or the drawer's stage button on a phone), as a user gets to the actions only Prepare has.
async function showPrepare({ evalJs, waitFor }, click) {
  if (await evalJs(`!!document.querySelector('#view-prepare') && !document.getElementById('view-prepare').hidden`)) return;
  if (await evalJs(shown('.sk-header-tab[data-tab="prepare"]'))) await click('.sk-header-tab[data-tab="prepare"]');
  else { await click('.sk-sidebar-chevron'); await waitFor(shown('.sk-sidebar-stage[data-tab="prepare"]'), 'the drawer lists Prepare'); await click('.sk-sidebar-stage[data-tab="prepare"]'); }
  await waitFor(`!document.getElementById('view-prepare').hidden`, 'Prepare shows');
}

export async function showExportSettings({ evalJs, waitFor }, click) {
  if (await evalJs(shown('#review-settings'))) return false;
  await click('#btn-footer-controls');
  await waitFor(shown('#review-settings'), 'the footer fold card shows the Export settings');
  return true;
}

// openCutsCard(cdp, click): the 2D / Paths view's Cuts card unfolded (it starts folded on a phone, disclosure.js), its list scrolled to the top.
export async function openCutsCard({ evalJs, waitFor }, click) {
  if (await evalJs(`document.getElementById('review-cuts').dataset.open === 'false'`)) {
    await click('#review-cuts-head');
    await waitFor(`document.getElementById('review-cuts').dataset.open === 'true'`, 'the Cuts card unfolds');
  }
  await evalJs(`document.getElementById('review-cuts-list').scrollTop = 0`);
}
