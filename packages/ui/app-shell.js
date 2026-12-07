// packages/ui/app-shell.js — TASK 881: the app chrome's SHELL, the part every page has: the desktop header (stage tabs, the stage's declared actions),
// the drawer the header's menu button opens, the <html data-sk-stage> mark, and the page's analytics visit. The drawer comes in DECLARED (`mountSidebar`):
//   #ui/app-chrome.js passes the project drawer (sidebar-projects.js: documents, Drive, account; the four websites);
//   a page without the project layer passes mountPlainSidebar below (the host's own items + the stage switcher; Shaper's Fusion panel build), so it loads
//   none of the project, Drive or Google sign-in modules.
// Moved out of app-chrome.js unchanged (TASK 619 / 737 / 738); app-chrome.js is this shell plus the project layer's services (feedback, settings sync).

import { createAppHeader } from './app-header.js';
import { createUnitToggle } from './unit-toggle.js'; // TASK 1120: the open design's unit, when the host declares it
import { createAppSidebar } from './app-sidebar.js';
import { startAnalytics, track } from './analytics.js'; // TASK 738: the app's visit, and the stage it picks
import { startThemeColor } from './theme-color.js'; // TASK 1128: the browser's top bar / status bar = the top strip's colour

/**
 * mountAppShell({ appId, container, stages, activeStage, onStageChange, host, mountSidebar, unitToggle }) -> { header, sidebar, setActiveStage, refreshStatus, destroy }
 *   unitToggle (TASK 1120): the open design's unit toggle (#ui/unit-toggle.js), a host whose designs show lengths declares it: ONE control, its segmented
 *   rendering at the header's right end, its phone button (TASK 1120b) handed to the drawer's mount (mountSidebar's `unitButton`: the tab strip row).
 *   mountSidebar({ stages, activeStage, onStageChange }) -> the drawer (a #ui/app-sidebar.js sidebar): called once, before the header, which holds its button.
 */
export function mountAppShell({
  appId,
  container = null,
  stages = [],
  activeStage = null,
  onStageChange = null,
  host = 'web', // TASK 738: where the app runs, for the analytics: 'web', or 'fusion' (Shaper's Fusion 360 palette)
  mountSidebar,
  unitToggle = false,
} = {}) {
  startAnalytics({ app: appId, host }); // TASK 738: the visit (once per page load; analytics.js sends only from a public page)

  let header = null;
  let sidebar = null;

  // TASK 737: the shown stage is also named on <html data-sk-stage="...">, so a host's CSS DECLARES per stage the surface directly below the document tab strip
  // (--sk-doctab-surface, document-tabs.js: the active tab takes that colour and joins it). Every host switches its stage through here.
  const markStage = (id) => { if (id != null && typeof document !== 'undefined' && document.documentElement) document.documentElement.dataset.skStage = id; };

  const setActiveStage = (id) => {
    if (header) header.setActiveTab(id);
    if (sidebar) sidebar.setActiveStage(id);
    markStage(id);
  };

  const selectStage = (id) => {
    track('stage:' + id); // TASK 738: a stage tab picked (the header or the menu)
    setActiveStage(id);
    if (onStageChange) onStageChange(id);
  };

  const initial = activeStage ?? (stages[0] && stages[0].id) ?? null;
  markStage(initial);

  const units = unitToggle ? createUnitToggle() : null;
  sidebar = mountSidebar({ stages, activeStage: initial, onStageChange: selectStage, unitButton: units ? units.button : null });

  header = createAppHeader({
    leading: sidebar.el,
    tabs: stages,
    activeTab: initial,
    onTabChange: selectStage,
    trailing: units ? units.el : null,
  });

  if (container) header.render(container);
  else if (typeof document !== 'undefined' && document.body) document.body.insertBefore(header.el, document.body.firstChild);
  const stopThemeColor = startThemeColor(); // TASK 1128: after the header (and the drawer's tab strip) are in the page

  return {
    header,
    sidebar,
    setActiveStage,
    refreshStatus: () => sidebar.refreshStatus(),
    destroy: () => { stopThemeColor(); if (units) units.destroy(); header.destroy(); sidebar.destroy(); },
  };
}

/**
 * The drawer without the project layer: the host's own `actions` (app-sidebar.js items) and the stage switcher; no document name, no status line, no
 * document tab strip, so its phone door (the chevron) sits on the page's corner (TASK 819, as sidebar-projects.js places it when it has no tab strip).
 */
export function mountPlainSidebar({ appId, actions = [], stages = [], activeStage = null, onStageChange = null }) {
  const sidebar = createAppSidebar({ current: appId, docName: null, actions, status: null, stages, activeStage, onStageChange, onRenameDoc: null, appSwitch: false }); // TASK 1127: this drawer is Shaper's Fusion panel's: no app row
  sidebar.chevron.classList.add('free');
  document.body.appendChild(sidebar.chevron);
  return sidebar;
}
