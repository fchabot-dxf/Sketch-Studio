// tests/helpers/strip-tab-view.js — TASK 1110: bring a document tab (or a part of one: its main button, its close x) fully into view in the tab strip, the way a user
// swipes the strip: clear of what is pinned at the strip's start (the drawer's chevron and the workspace switch, sticky while the tabs scroll, shown on a phone) and
// of its right edge. A browser's own scrollIntoView puts a tab at the strip's left edge, UNDER those pinned elements, where a tap lands on them instead.
// An element outside the strip is left as it is.
// STRIP_TAB_INTO_VIEW(sel, i): page JS (for evalJs), true when the element exists.
export const STRIP_TAB_INTO_VIEW = (sel, i = 0) => `(() => {
  const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return false;
  const s = e.closest('.sk-doctabs'); if (!s) return true;
  const t = e.closest('.sk-doctab') || e;
  const sr = s.getBoundingClientRect();
  const pinned = [...s.children].filter((p) => p.matches('.sk-sidebar-chevron, .sk-stage-switch') && p.getClientRects().length).reduce((m, p) => Math.max(m, p.getBoundingClientRect().right), sr.left);
  const r = t.getBoundingClientRect();
  if (r.left < pinned) s.scrollLeft -= pinned - r.left + 4; else if (r.right > sr.right) s.scrollLeft += r.right - sr.right + 4;
  return true;
})()`;
