// packages/ui/document-tabs.js — TASK 587 (docs/DOCUMENT-TABS-DESIGN.md section 5): the DOCUMENT TAB STRIP, one shared component. A thin row directly
// BELOW a host's header, above its tool ribbon (TASK 602, owner; in every layout, the phone-landscape one included) with one tab per open design, a status
// dot, a close x on each, and a "+" that opens a new design in a new tab. It is pure DOM over the document buffer's tab API (document-buffer.js tabs / activate /
// closeTab / newTab, reached through the declared project actions): it owns no document logic, and no host styling (it themes from the host's own
// --sk-header-* tokens, so a light Sketch and a dark Shaper each get their own look).
//
// Declared, not hand-placed: mountProjectSidebar (sidebar-projects.js) opts in with `documentTabs: true` and inserts the strip immediately AFTER the host's
// <header> (the element that holds the sidebar's button) once that button is in the page.
// Size (TASK 602 / 608 / 681), declared once as the --sk-doctab* tokens below (TASK 681: clearly visible tabs, see the CSS comment; the sizes below are the 602 / 608 ones, now
// 32 px tabs / 33 px row / 13 px text with a mouse and 44 px tabs / 45 px row / 13 px text under a finger, TASK 1142; TASK 608 had 30 / 31):
//   a mouse (fine pointer): was a 26 px row (25 px tabs + the 1 px line under them), 11 px text, an 18 px close x;
//   a finger (coarse pointer, portrait or landscape): a 45 px row (44 px tabs + its line; TASK 1142 restores the 44 px touch size that TASK 608 had relaxed to 30): every tab,
//   close x and "+" fills the whole row height and is 44 px wide (close x and "+" >= 24 x 24 px: WCAG 2.2 target size); no enlarged hit areas reaching over the
//   header or the ribbon; kept visually light (11 px text, a 6 px dot, a thin x on a transparent button).
// Tabs share the row like browser tabs: each is up to --sk-doctab-max wide (1 or 2 tabs show their whole name), they shrink evenly as more open, and
// stop at --sk-doctab-min, after which the row scrolls sideways (the active tab is kept in view). A long name ends in an ellipsis; the tab's title holds
// the whole name.
//
// createDocumentTabs({ getBuffer, store, actions, onChange, doc }) -> { el, refresh, note, destroy }
//   getBuffer(): the host's document buffer (it may not exist yet: the strip is empty until it does)
//   actions: { activateTab(key), closeTab(key) -> false when the user cancelled, newDesign() }  (project-actions.js: the same declaration the menu uses)
//   leading: OPTIONAL elements placed first in the strip, in order (TASK 819: the sidebar's chevron; TASK 1110: then its workspace switch, app-sidebar.js)
//   onChange(): called when the active design / the tab names changed (the sidebar follows the active tab's name, status and the page title)
// Accessibility: role=tablist "Open designs"; the arrow keys move between tabs (Home / End jump), Enter / Space activate, Delete closes.
// Every width: ONE line; when the tabs reach their minimum width the line scrolls sideways and the active tab is scrolled into view (no second row).

// TASK 759: where a tab's design lives (document-home.js): a small glyph before its name (the menu's own cloud / download icons, app-sidebar.js SIDEBAR_ICONS) and
// the tab's tooltip; a design not saved yet has none. note(text) shows a one-off line in the strip (a Save that downloads the file again says so, once).
import { SIDEBAR_ICONS } from './app-sidebar.js';
import { homeLabel, HOME_KINDS } from './document-home.js';
// TASK 768: a tab's dot / ring is ONE view of THE save state (save-state.js), the header's Save button is the other; `activity` (document-activity.js, shared
// with that button and the loading overlay) adds what the page is doing: THE Save command running for a tab, and a design LOADING. While a design loads
// (the page's first restore, which this strip already waits on, and every Open), a LOADING TAB sits after the tabs at once: THE spinner (spinner.js) and
// "Loading <name>…" (class sk-doctab-loading, not sk-doctab: it is no tab, it cannot be activated or closed). It goes when the load settles.
import { createDocumentActivity } from './document-activity.js';
import { tabSaveState, SAVE_STATES } from './save-state.js';
import { createSpinner } from './spinner.js';

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('sk-doctabs-styles')) { stylesInjected = true; return; }
  const s = document.createElement('style'); s.id = 'sk-doctabs-styles';
  s.textContent = `
/* TASK 737 (owner turn 2074: "make the file tab nicer or clearer", picked BROWSER-STYLE; it replaces TASK 681's outlined tabs): ONE look for the four hosts,
   from their own tokens. The strip is a band a shade toward the header text colour (--sk-doctabs-bg overrides it). The ACTIVE tab is lifted out of it and JOINS
   the surface directly below the strip: its fill is --sk-doctab-surface, which each host DECLARES per stage (its CSS reads html[data-sk-stage], set by
   app-chrome.js where the stage switches; never measured from the page), its title --sk-doctab-surface-fg, full strength and bold; a 3 px accent line on its top
   edge (--sk-doctab-accent, else --sk-selection: kept, so the tab reads as the active one even where the surface is close to the strip); the strip's 1 px bottom
   line runs under the inactive tabs only (the active tab paints over it). An INACTIVE tab is flat (no box), its title dimmer (the text colour at 78 %: >= 4.5:1 in
   every host), a subtle hover; a thin separator between two inactive tabs, hidden next to the active or a hovered tab. The not-saved / saving / failed dot sits
   where the close x is; hovering the tab shows the x instead; with no hover (touch) the active tab shows its x, the others their dot. The "+" is a flat round
   icon button after the last tab. Sizes: a mouse 32 px tabs (a 33 px row = tabs + the 1 px line under the strip), a finger gets TASK 1142's 44 px tabs
   (45 px row; the touch size, owner 2026-12-06 "a bit taller on phone"; TASK 608 had 30 px), 13 px titles. */
:root { --sk-doctabs-row: 33px; } /* TASK 605: the strip's whole row height (the 32 px tabs + the 1 px line), for a host whose views are placed absolutely under the header (Shaper) */
@media (pointer: coarse) { :root { --sk-doctabs-row: 45px; } } /* TASK 1142: the finger's row = --sk-doctabs-h (44 px, the touch size) + the 1 px line */
.sk-doctabs { --sk-doctabs-h: 32px; --sk-doctab-inset: 0px; --sk-doctabs-gap: 3px; --sk-doctab-max: 240px; --sk-doctab-min: 72px; --sk-doctab-x: 24px; --sk-doctab-new-w: 30px; --sk-doctab-btn-inset: 3px; --sk-doctab-pill-inset: 4px; /* TASK 1142: a pill button (the stage switch, the unit button) is DRAWN this much smaller than its hit box on each side */
  --sk-doctabs-font: 13px; --sk-doctab-dot: 7px;
  --sk-doctab-strip: var(--sk-doctabs-bg, color-mix(in srgb, var(--sk-header-fg, #334155) 13%, var(--sk-header-bg, #ffffff)));
  --sk-doctab-dim: color-mix(in srgb, var(--sk-header-fg, #334155) 78%, var(--sk-doctab-strip));
  --sk-doctab-sep: color-mix(in srgb, var(--sk-header-fg, #334155) 35%, var(--sk-doctab-strip));
  --sk-doctab-fill: var(--sk-doctab-surface, var(--sk-ribbon-bg, #ffffff));
  --sk-doctab-acc: var(--sk-doctab-accent, var(--sk-selection, #3B82F6)); }
@media (pointer: coarse) { .sk-doctabs { --sk-doctabs-h: 44px; --sk-doctab-btn-inset: 0px; --sk-doctabs-gap: 4px; --sk-doctab-min: 104px; --sk-doctab-x: 44px; --sk-doctab-new-w: 44px; } }
.sk-doctabs { display: flex; align-items: flex-start; gap: var(--sk-doctabs-gap); padding: 0 8px; box-sizing: border-box; flex: 0 0 auto;
  height: calc(var(--sk-doctabs-h) + 1px);
  background: linear-gradient(to top, var(--sk-header-sep, #cbd5e1) 0 1px, transparent 1px), var(--sk-doctab-strip);
  color: var(--sk-header-fg, #334155); font: var(--sk-doctabs-font) system-ui, sans-serif; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.sk-doctabs::-webkit-scrollbar { display: none; }
.sk-doctabs * { box-sizing: border-box; }
.sk-doctab { position: relative; display: flex; align-items: stretch; flex: 0 1 var(--sk-doctab-max); min-width: var(--sk-doctab-min); height: var(--sk-doctabs-h);
  border-radius: 6px 6px 0 0; color: var(--sk-doctab-dim); }
.sk-doctab + .sk-doctab::before { content: ''; position: absolute; left: calc(var(--sk-doctabs-gap) / -2 - 0.5px); top: 25%; bottom: 25%; width: 1px;
  background: var(--sk-doctab-sep); pointer-events: none; } /* the separator between two tabs */
.sk-doctab.active::before, .sk-doctab.active + .sk-doctab::before, .sk-doctab:hover::before, .sk-doctab:hover + .sk-doctab::before { visibility: hidden; }
.sk-doctab:hover { background: color-mix(in srgb, var(--sk-header-fg, #334155) 9%, var(--sk-doctab-strip)); color: var(--sk-header-fg, #334155); }
.sk-doctab.active { z-index: 1; background: var(--sk-doctab-fill); color: var(--sk-doctab-surface-fg, var(--sk-header-fg, #334155)); font-weight: 700;
  box-shadow: inset 0 3px 0 var(--sk-doctab-acc), 0 1px 0 var(--sk-doctab-fill); } /* the top accent line; the outer shadow paints over the strip's 1 px line: the tab runs into the surface */
.sk-doctab-main { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 6px; background: transparent; border: 0; color: inherit; font: inherit;
  cursor: pointer; padding: 0 2px 0 10px; }
.sk-doctab-home { flex: 0 0 auto; display: inline-flex; opacity: 0.7; }
.sk-doctab-home svg { width: 13px; height: 13px; }
.sk-doctab-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.sk-doctab-dot { flex: 0 0 auto; width: var(--sk-doctab-dot); height: var(--sk-doctab-dot); border-radius: 50%; background: var(--sk-doctab-acc); }
.sk-doctab-dot.failed { background: #dc2626; }
.sk-doctab-dot.saving { background: transparent; border: 1.5px solid currentColor; opacity: 0.7; }
.sk-doctab-x, .sk-doctab-new { display: flex; align-items: center; justify-content: center; padding: 0; background: transparent; border: 0; color: inherit; font: inherit;
  cursor: pointer; line-height: 1; }
.sk-doctab-x { flex: 0 0 var(--sk-doctab-x); width: var(--sk-doctab-x); font-size: 16px; border-radius: 4px; opacity: 0.8; }
/* the dot sits in the close x's place: the tab shows ONE of the two (hover shows the x; with no hover: the active tab its x, the others their dot) */
.sk-doctab.has-dot .sk-doctab-xg { display: none; }
@media (hover: hover) { .sk-doctab.has-dot:hover .sk-doctab-xg { display: inline; } .sk-doctab.has-dot:hover .sk-doctab-dot { display: none; } }
@media (hover: none) { .sk-doctab.active.has-dot .sk-doctab-xg { display: inline; } .sk-doctab.active.has-dot .sk-doctab-dot { display: none; } }
.sk-doctab-new { flex: 0 0 var(--sk-doctab-new-w); width: var(--sk-doctab-new-w); height: calc(var(--sk-doctabs-h) - 2 * var(--sk-doctab-btn-inset)); margin-top: var(--sk-doctab-btn-inset); font-size: 18px;
  border-radius: 999px; color: var(--sk-doctab-dim); }
.sk-doctab-x:hover { background: color-mix(in srgb, currentColor 18%, transparent); opacity: 1; }
.sk-doctab-new:hover { background: color-mix(in srgb, var(--sk-header-fg, #334155) 14%, var(--sk-doctab-strip)); color: var(--sk-header-fg, #334155); }
.sk-doctab-main:focus-visible, .sk-doctab-x:focus-visible, .sk-doctab-new:focus-visible { outline: 2px solid var(--sk-doctab-acc); outline-offset: -2px; }
.sk-doctab-loading { display: flex; align-items: center; gap: 6px; flex: 0 1 var(--sk-doctab-max); min-width: var(--sk-doctab-min); height: var(--sk-doctabs-h); padding: 0 10px;
  box-sizing: border-box; color: var(--sk-doctab-dim); --sk-spinner-size: 12px; }
.sk-doctab-loading-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.sk-doctabs-msg { flex: 0 0 auto; align-self: center; margin: 0 8px 0 auto; padding-left: 12px; font-size: 11px; color: #b45309; white-space: nowrap; }
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

export function createDocumentTabs({ getBuffer, store, actions, onChange = () => {}, doc = globalThis.document, pollMs = 500, activity = createDocumentActivity(), signedIn = () => true, onRefresh = () => {}, leading = [], trailing = [] } = {}) {
  injectStyles();
  const el = doc.createElement('div');
  el.className = 'sk-doctabs'; // the row has its fixed height from the first paint (nothing below it moves when the tabs appear); the tabs are drawn once the stored design has restored
  el.setAttribute('role', 'tablist'); el.setAttribute('aria-label', 'Open designs');
  const msg = doc.createElement('span'); msg.className = 'sk-doctabs-msg'; msg.setAttribute('role', 'status');
  const plus = doc.createElement('button'); plus.type = 'button'; plus.className = 'sk-doctab-new'; plus.title = 'New design in a new tab'; plus.setAttribute('aria-label', 'New design in a new tab'); plus.textContent = '+';
  plus.addEventListener('click', () => run('new', null, () => actions.newDesign()));
  el.append(...leading, plus, msg, ...trailing); // TASK 819 / 1110: `leading` = the host's drawer chevron (the strip's first child) and its workspace switch, left of the first tab; TASK 1120b: `trailing` = the unit toggle's phone button, at the row's end
  let names = new Map();     // stored design id -> its current name (a rename happens in the store; the buffer's copy is not updated)
  let shown = '';            // the signature of what is drawn: the strip is rebuilt only when it changes
  let lastActive = null;     // `${key}|${designId}|${name}` of the active tab, to tell the sidebar when it changed
  let msgTimer = null;
  let watched = null;        // the buffer whose `ready` we wait on
  let restored = false;      // its first restore is done
  let busy = false;          // an action of this strip is running: new requests wait in `pending` until it settles

  function say(text) {
    msg.textContent = text;
    clearTimeout(msgTimer);
    if (text) msgTimer = setTimeout(() => { msg.textContent = ''; }, 5000);
  }
  // A request made while an action runs is QUEUED and runs when the current one settles (one action at a time, in click order). Every "+" click is kept (two clicks, two
  // new tabs); a later switch replaces an earlier pending switch (only the last one matters); a close is kept once per tab. A queued switch or close whose tab has
  // closed in the meantime is dropped (there is nothing left to act on).
  const pending = [];
  async function run(kind, key, fn) {
    if (kind === 'activate') { const i = pending.findIndex((p) => p.kind === 'activate'); if (i >= 0) pending.splice(i, 1); }
    if (kind === 'close' && pending.some((p) => p.kind === 'close' && p.key === key)) return;
    pending.push({ kind, key, fn });
    if (busy) return;
    busy = true;
    try {
      while (pending.length) {
        const next = pending.shift();
        if (next.key != null) { const b = getBuffer && getBuffer(); if (b && !b.tabs().some((t) => t.key === next.key)) continue; }
        try { await next.fn(); say(''); } catch (e) { say(e && e.message ? e.message : String(e)); }
      }
    } finally { busy = false; refresh(); }
    const a = doc.activeElement; if (a && el.contains(a)) a.blur(); // keys (Ctrl+Z, tool letters) go to the canvas's handlers, not to a strip button
  }

  const nameOf = (t) => (t.designId && names.get(t.designId)) || t.name;
  /** TASK 759: the glyph of a tab's home: Drive (a design on Google Drive) or this device (a file); none for a design not saved yet. */
  const homeKindOf = (t) => {
    const h = t.home;
    if (!h || h.kind === HOME_KINDS.NONE) return null;
    if (h.kind === HOME_KINDS.FILE) return 'file';
    return store && store.isRemote && store.isRemote(t.designId) ? 'drive' : null;
  };
  const homeTip = (t) => (t.home ? homeLabel(t.home, { where: homeKindOf(t) === 'drive' ? 'drive' : 'device' }) : '');
  function dotOf(t) { // TASK 768: from THE save state (save-state.js), as the Save button
    const s = tabSaveState(t, { store, signedIn, activity });
    if (s.state === SAVE_STATES.FAILED || s.state === SAVE_STATES.SIGNIN) return { cls: 'failed', tip: s.text };
    if (s.state === SAVE_STATES.UNSAVED) return { cls: '', tip: s.text };
    if (s.state === SAVE_STATES.SAVING) return { cls: 'saving', tip: s.text };
    return null;
  }
  // TASK 768: the loading tab (after the tabs, before the "+"), drawn whenever the activity's load changes, before the first restore too
  let loadingEl = null, loadingShown = null;
  function drawLoading() {
    const load = activity.loading();
    const sig = load ? 'L:' + (load.name || '') : null;
    if (sig === loadingShown) return;
    loadingShown = sig;
    if (loadingEl) { loadingEl.remove(); loadingEl = null; }
    if (!load) return;
    const label = load.name ? `Loading ${load.name}…` : 'Loading…';
    loadingEl = doc.createElement('div'); loadingEl.className = 'sk-doctab-loading'; loadingEl.setAttribute('role', 'presentation'); loadingEl.title = label;
    const name = doc.createElement('span'); name.className = 'sk-doctab-loading-name'; name.textContent = load.name || 'Loading…'; name.setAttribute('aria-hidden', 'true');
    loadingEl.append(createSpinner({ label, doc }), name);
    el.insertBefore(loadingEl, plus);
  }

  const tabNodes = new Map(); // TASK 1200 (BUG-940): key -> { wrap, main, homeEl, label, x, dotEl }; tabs are reconciled in place so a save-dot redraw between press and release never detaches a button and swallows its click
  function makeTabNode(key) {
    const wrap = doc.createElement('div'); wrap.className = 'sk-doctab'; wrap.dataset.key = key; wrap.setAttribute('role', 'presentation');
    const main = doc.createElement('button'); main.type = 'button'; main.className = 'sk-doctab-main'; main.setAttribute('role', 'tab');
    const label = doc.createElement('span'); label.className = 'sk-doctab-name';
    main.appendChild(label);
    main.addEventListener('click', () => { const k = wrap.dataset.key; run('activate', k, () => actions.activateTab(k)); });
    const x = doc.createElement('button'); x.type = 'button'; x.className = 'sk-doctab-x'; x.tabIndex = -1; x.title = 'Close';
    const glyph = doc.createElement('span'); glyph.className = 'sk-doctab-xg'; glyph.setAttribute('aria-hidden', 'true'); glyph.textContent = '×';
    x.appendChild(glyph);
    x.addEventListener('click', () => { const k = wrap.dataset.key; run('close', k, () => actions.closeTab(k)); });
    wrap.append(main, x);
    return { wrap, main, homeEl: null, label, x, dotEl: null };
  }

  function render(list) {
    const focusKey = el.contains(doc.activeElement) && doc.activeElement.closest('[data-key]') ? doc.activeElement.closest('[data-key]').dataset.key : null;
    // Remove only closed tabs; existing tabs and "+" stay in the DOM so mid-click status/dot updates never swallow clicks.
    const keep = new Set(list.map((t) => t.key));
    for (const [k, rec] of tabNodes) {
      if (!keep.has(k)) { rec.wrap.remove(); tabNodes.delete(k); }
    }
    for (const t of list) {
      const name = nameOf(t);
      const dot = dotOf(t);
      const where = homeKindOf(t);
      let rec = tabNodes.get(t.key);
      if (!rec) { rec = makeTabNode(t.key); tabNodes.set(t.key, rec); }
      const { wrap, main, label, x } = rec;
      wrap.dataset.key = t.key;
      wrap.classList.toggle('active', !!t.active);
      wrap.classList.toggle('has-dot', !!dot);
      main.setAttribute('aria-selected', t.active ? 'true' : 'false');
      main.tabIndex = t.active ? 0 : -1;
      const tip = [name, where ? homeTip(t) : '', dot ? dot.tip : ''].filter(Boolean).join(' · ');
      if (main.title !== tip) main.title = tip;
      if (where) { // TASK 759: where it lives
        if (!rec.homeEl) {
          const g = doc.createElement('span'); g.className = 'sk-doctab-home'; g.setAttribute('aria-hidden', 'true');
          main.insertBefore(g, label);
          rec.homeEl = g;
        }
        if (rec.homeEl.dataset.home !== where) {
          rec.homeEl.dataset.home = where;
          rec.homeEl.innerHTML = where === 'drive' ? SIDEBAR_ICONS.cloud : SIDEBAR_ICONS.download;
        }
      } else if (rec.homeEl) {
        rec.homeEl.remove();
        rec.homeEl = null;
      }
      if (label.textContent !== name) label.textContent = name;
      const closeLabel = `Close ${name}`;
      if (x.getAttribute('aria-label') !== closeLabel) x.setAttribute('aria-label', closeLabel);
      if (dot) { // TASK 737: the dot sits in the close x's place (the CSS shows one of the two); the x button stays where it was and still closes the tab
        const dotClass = dot.cls ? 'sk-doctab-dot ' + dot.cls : 'sk-doctab-dot';
        if (!rec.dotEl) {
          const d = doc.createElement('span'); d.setAttribute('aria-hidden', 'true');
          x.appendChild(d);
          rec.dotEl = d;
        }
        if (rec.dotEl.className !== dotClass) rec.dotEl.className = dotClass;
      } else if (rec.dotEl) {
        rec.dotEl.remove();
        rec.dotEl = null;
      }
    }
    // Insert new tabs and reorder only when a node is not already directly before its expected successor.
    let anchor = loadingEl || plus;
    for (let i = list.length - 1; i >= 0; i--) {
      const wrap = tabNodes.get(list[i].key).wrap;
      if (wrap.parentNode !== el || wrap.nextSibling !== anchor) el.insertBefore(wrap, anchor);
      anchor = wrap;
    }
    if (focusKey) { const rec = tabNodes.get(focusKey); if (rec && doc.activeElement !== rec.main) rec.main.focus(); }
    const act = el.querySelector('.sk-doctab.active');
    if (act) { // phone width: the one line scrolls; keep the active tab in view (the strip's own scroll only, never the page's)
      // TASK 768: clear of what is pinned at the strip's end (the Save button where the header is hidden), which declares itself as the strip's scroll-padding
      const endPad = parseFloat(doc.defaultView.getComputedStyle(el).scrollPaddingRight) || 0;
      // TASK 1110: and clear of what is pinned at its START, the `leading` elements (the drawer's chevron and the workspace switch, sticky while the tabs scroll):
      // the right edge of the shown ones, from the strip's left (0 where none is shown, e.g. on desktop)
      const left0 = el.getBoundingClientRect().left;
      const startPad = leading.reduce((m, e) => (e.getClientRects().length ? Math.max(m, e.getBoundingClientRect().right - left0) : m), 0);
      const l = act.offsetLeft, r = l + act.offsetWidth;
      if (l - startPad < el.scrollLeft) el.scrollLeft = l - startPad - 8; else if (r > el.scrollLeft + el.clientWidth - endPad) el.scrollLeft = r - el.clientWidth + 8 + endPad;
    }
  }

  /** Redraw when something changed (cheap to call often: it compares a signature first). */
  // TASK 768: onRefresh(list) after every refresh: the buffer's tabs() as read here (null before the first restore), so the header's Save button follows
  // the same heartbeat (this strip's poll, the store's and the activity's changes) without reading the buffer a second time
  function refresh() {
    const b = getBuffer && getBuffer();
    if (!b) { onRefresh(null); return; }
    if (watched !== b) { // the strip (and the sidebar's name) show once the stored design is back: no "Untitled" flash; meanwhile the loading tab (TASK 768)
      watched = b;
      activity.load(null, () => b.ready);
      b.ready.then(() => { restored = true; refresh(); });
    }
    drawLoading();
    if (!restored) { onRefresh(null); return; }
    const list = b.tabs();
    const sig = JSON.stringify(list.map((t) => [t.key, nameOf(t), t.active, dotOf(t) && dotOf(t).cls, homeKindOf(t), t.home && t.home.name]));
    if (sig !== shown) { shown = sig; render(list); }
    const a = list.find((t) => t.active);
    const now = a ? `${a.key}|${a.designId}|${nameOf(a)}` : '';
    if (now !== lastActive) { lastActive = now; try { onChange(); } catch (e) { console.error('document tabs onChange failed', e); } }
    onRefresh(list);
  }

  // The names of stored designs, and the tabs whose design was deleted (Projects, Delete): those tabs close.
  async function syncNames() {
    const b = getBuffer && getBuffer();
    if (!b || !store) return;
    let rows;
    try { rows = await store.listRecent(); } catch (_) { return; } // a failed read just keeps the names we have
    const next = new Map(rows.map((r) => [r.id, r.name]));
    names = next;
    for (const t of b.tabs()) {
      if (!t.designId || next.has(t.designId)) continue;
      if (await store.get(t.designId)) continue; // not in the recent list but still stored (re-checked: a save may have just created it)
      try { await b.closeTab(t.key); } catch (e) { say(e && e.message ? e.message : String(e)); }
    }
    refresh();
  }

  let syncTimer = null; // a burst of store changes (every autosave notifies) is read once, a second after it settles
  const offStore = store ? store.subscribe(() => { refresh(); clearTimeout(syncTimer); syncTimer = setTimeout(syncNames, 300); }) : () => {};
  const offActivity = activity.subscribe(() => refresh()); // TASK 768: a load / a Save press shows at once
  // the host creates its buffer a moment after the sidebar: look every 50 ms until it exists, then every pollMs
  let timer = setInterval(() => { refresh(); if (restored) { clearInterval(timer); timer = setInterval(refresh, pollMs); } }, Math.min(50, pollMs));
  const onKey = (e) => {
    const mains = [...el.querySelectorAll('.sk-doctab-main')];
    const i = mains.indexOf(doc.activeElement);
    if (i < 0) return;
    let to = -1;
    if (e.key === 'ArrowRight') to = (i + 1) % mains.length;
    else if (e.key === 'ArrowLeft') to = (i - 1 + mains.length) % mains.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = mains.length - 1;
    else if (e.key === 'Delete') { e.preventDefault(); const key = mains[i].closest('[data-key]').dataset.key; run('close', key, () => actions.closeTab(key)); return; }
    else return;
    e.preventDefault();
    mains.forEach((m, j) => { m.tabIndex = j === to ? 0 : -1; });
    mains[to].focus();
  };
  el.addEventListener('keydown', onKey);
  syncNames();
  refresh();

  return { el, refresh, note: say, destroy() { clearInterval(timer); clearTimeout(syncTimer); offStore(); offActivity(); el.removeEventListener('keydown', onKey); tabNodes.clear(); el.remove(); } };
}
