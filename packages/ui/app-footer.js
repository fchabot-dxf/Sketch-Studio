// packages/ui/app-footer.js: the ONE app footer (TASK 618), mounted by every host: a thin row under the work area.
//   left:  Undo, Redo (history-control.js: the same dispatch as Ctrl+Z / Ctrl+Y in the showing stage),
//          Delete (red filled circle + white X: the exact Delete key path handleDelete), Clear sketch (outlined trash can, near-black ink, after a small gap: one-step undoable clear of active sketch after confirm),
//          Parameters (TASK 677, owner turn 1730: the "fx" opener of the Parameters window, always visible; it was hidden in the ribbon's Inspect dropdown;
//          TASK 740: its key, Shift+P, is this button while it shows)
//   right: Recenter (every host whose Design surface the footer is told about; Construction moved to .sk-canvas-corner in design-browser.js in TASK 619)
//          then Settings (TASK 726, the gear: the host's Style panel, the same one the drawer's Style item toggles), then (TASK 776, where the host has the project
//          layer) THE Save button and THE account avatar at the far right end (footer-slot.js; sidebar-projects.js puts them there)
//   before the right group (TASK 1174): THE selection readout (#ui/selection-readout.js: "Line · Length 42.5 mm", ...), shown while the Design surface's
//          selection holds sketch curves; refreshed with the rest of the footer (below: the same signature check, so it follows a drag and a typed dimension)
//   middle (TASK 880): a stage's own CONTROLS (a host DECLARES them: `controls`), between the two groups; shown while their stage shows (<html data-sk-stage>, app-chrome.js)
// mountAppFooter({ router, view, footer, parameters, settings, controls }) -> { el, refresh, destroy }
//   router: the host's history router (createHistoryRouter).
//   view(): { svg, state } of the Design surface that shows now, or null while the stage has none (Pen Plotter's Toolpath, ...):
//     Delete / Clear sketch show only while a sketch (`v.state`) is shown; Recenter shows whenever `v` is truthy. Recenter is pan-zoom.js fitViewToExtents.
//     (TASK 706: the `{ fit }` form was Shaper's Explore viewer's, gone with it.)
//   parameters (default true): the Parameters button + its window (#ui/parameters-window.js, opened over `view().svg`, undo / redo through `router`);
//     false = a declared opt-out (Trace: no project file, decision O14). ONE declaration here for every host.
//   settings (default null): the host's style panel (createStylePanel(), already rendered); given, the footer shows the gear that toggles it (aria-pressed follows the panel).
//   recenter (default true): TASK 1167: false = this host's footer has no Recenter button (SketchStudio: its slot is the picture button).
//   pictureAction (default null): TASK 1167: a host's PICTURE button in Recenter's slot, shown in every stage the footer shows in (even where `view()` is null):
//     { choices: [{ id, label, icon (a sprite id of #ui/cursor-manager.js), run() }], getChoice() -> id, setChoice(id), tapHint(choice) -> the button's name }.
//     A TAP / CLICK runs the choice getChoice() names (its icon is the button's, tapHint its title / aria-label); a HOLD (touch: #ui/long-press.js) or a RIGHT CLICK
//     opens the icon-only choices menu (#ui/context-menu.js, 44 px targets); picking one runs it and setChoice()s it (the next tap's choice). The host owns what a choice does.
//   controls (default []): TASK 880: [{ el, stage, label }]: the host's own element (its markup, ids and wiring stay the host's) shown in the footer while `stage` shows.
//     Where the row is short (FOOTER_FOLD_QUERY) they fold into ONE footer button (`label` its name) that opens them in a small card above the footer (closed by
//     a press outside it, Esc, or a stage change).
//   footer: an element the host already has (SketchStudio's status bar): the groups go into it. Without one a footer is created at the page's bottom
//     (position fixed; body gets class sk-has-footer and the height is --sk-footer-h, which a host with absolutely placed views subtracts).
import { mountHistoryButtons } from '#ui/history-control.js';
import { ensureIconSymbols } from '#ui/cursor-manager.js';
import { fitViewToExtents } from '#ui/input-handlers/pan-zoom.js';
import { handleDelete } from '#ui/input-manager.js';
import { activeSketchName, canClearActiveSketch, clearActiveSketch, hasSelection } from '#core/delete-manager.js';
import { DEFAULT_SKETCH_ID } from '#core/sketch-model.js';
import { createParametersWindow } from '#ui/parameters-window.js';
import { GEAR_GLYPH } from '#ui/app-sidebar.js';
import { matchesShortcut, titleWithShortcut, shortcutHint, onShortcutsChange } from '#ui/shortcuts.js'; // TASK 740: the Parameters key (view.parameters), declared there
import { mountTooltip } from '#ui/hint.js';
import { CHROME_HINTS } from '#ui/design-hints.js';
import { isTextEditingTarget } from '#ui/clipboard.js';
import { FOOTER_END_CLASS, FOOTER_PHONE_MIN_W, SETTINGS_BUTTON_ID, FOOTER_ITEM_CLASS } from '#ui/footer-slot.js'; // TASK 776: the right end also holds THE Save button and THE account avatar (the project layer puts them there)
import { SHORT_VIEWPORT_QUERY } from '#ui/short-viewport.js';
import { HEADER_NARROW_QUERY } from '#ui/app-header.js'; // TASK 1184: a footer item moves to the drawer on a phone upright
import { listenOutsidePress } from '#ui/outside-press.js';
import { createLongPress } from '#ui/long-press.js';
import { showContextMenu } from '#ui/context-menu.js';
import { mountSelectionReadout, selectionReadout } from '#ui/selection-readout.js'; // TASK 1174

/** TASK 880: where a stage's footer controls fold into one button (a phone, a narrow window, a phone in landscape where the footer floats in the canvas corner). */
export const FOOTER_FOLD_QUERY = `(max-width: 800px), ${SHORT_VIEWPORT_QUERY}`;
// the fold button's artwork: three sliders
const SLIDERS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  const s = document.createElement('style');
  s.id = 'sk-footer-styles';
  s.textContent = `
:root { --sk-footer-clear: 0px; --sk-footer-h: 40px; --sk-footer-btn-w: 32px; --sk-footer-btn-h: 32px; --sk-footer-btn-icon: 22px; --sk-footer-danger: var(--sk-error, #ef4444); --sk-footer-danger-gap: 6px; }
/* TASK 1184: an item another module put beside the gear (footer-slot.js placeBesideSettings): its holder has no box; on a phone upright the row is full (nine
   buttons), so it is hidden there and the module shows its copy in the drawer (app-sidebar.js placeInDrawer); a phone sideways (the short viewport) keeps it */
.${FOOTER_ITEM_CLASS} { display: contents; }
@media ${HEADER_NARROW_QUERY} { .${FOOTER_ITEM_CLASS} { display: none; } }
@media ${SHORT_VIEWPORT_QUERY} { .${FOOTER_ITEM_CLASS} { display: contents; } }
:where(:root) { --sk-footer-ink: #111827; }
@media (pointer: coarse) {
  :root { --sk-footer-btn-w: 44px; --sk-footer-btn-h: 44px; --sk-footer-btn-icon: 28px; --sk-footer-h: var(--sk-footer-btn-h); }
  body .sk-footer { padding: 0 2px; gap: 2px; border-top: 0; box-shadow: inset 0 1px 0 var(--sk-header-sep, #cbd5e1); }
  body .sk-statusbar { height: var(--sk-footer-h); min-height: 0; padding: 0 2px !important; gap: 2px; border-top-width: 0 !important; box-shadow: inset 0 1px 0 var(--sk-header-sep, #cbd5e1); }
  body .sk-history { gap: 1px; }
  body .sk-footer-start { gap: 4px; }
  body .sk-footer-end { gap: 2px; }
}
/* The short viewport (a phone in landscape, short-viewport.js): a footer row would cost the canvas 45 px of 360, so the footer FLOATS INSIDE the canvas's bottom-left corner (TASK 676: inset by --sk-canvas-inset, the same as the corner buttons; --sk-canvas-edge is a host's gap between the rail / viewport and its canvas frame, 0 when the canvas is flush), right of the
   tool rail (no background, only the buttons take the pointer) and reserves no height: the canvas keeps its share. */
@media (max-height: 500px) and (orientation: landscape) and (pointer: coarse) {
  :root { --sk-footer-h: 0px; --sk-rail-w: 161px; --sk-footer-btn-w: ${FOOTER_PHONE_MIN_W}px; } /* TASK 776: nine buttons (with Save and the account) must end before a host's right-hand panel (Pen Plotter's starts 244 px from the right edge): 44 px high, FOOTER_PHONE_MIN_W wide */ /* the tool-ribbon rail's width (24 px handle room + 2 + 88 two columns of icons + 44 section dropdown strip + 2 + 1 border; TASK 676) */
  body .sk-footer, body .sk-statusbar { position: fixed !important; left: 0; right: 0; bottom: var(--sk-canvas-inset, 8px); height: var(--sk-footer-btn-h); padding: 0 var(--sk-canvas-inset, 8px) !important; gap: 6px; background: transparent !important; border: 0 !important; box-shadow: none !important; pointer-events: none; z-index: 30; }
  body .sk-footer, body .sk-statusbar { justify-content: flex-start !important; } /* one cluster at the bottom-left, clear of a host's own right-hand panel (Pen Plotter's Design panel) */
  body .sk-footer-end { margin-left: 0; }
  :root { --sk-footer-clear: calc(var(--sk-footer-btn-h) + 2 * var(--sk-canvas-inset, 8px)); } /* TASK 819: the band the floating footer occupies at the screen's bottom-left; a host's own bottom-left overlay (a chip, a readout, the foot of a side panel) lifts / pads by it so the buttons never cover it (0 where the footer is a docked row) */
  /* TASK 819: tucked in the lower-left corner of the screen (8 px in, 8 px up) in every stage; where a Design surface shows (refresh() sets sk-footer-rail) the tool rail is on the left, so the cluster sits inside the canvas frame, right of the rail, as before */
  body .sk-footer.sk-footer-rail, body .sk-statusbar.sk-footer-rail { left: calc(var(--sk-rail-w) + var(--sk-canvas-edge, 0px)); bottom: calc(var(--sk-canvas-edge, 0px) + var(--sk-canvas-inset, 8px)); }
  body .sk-footer .sk-history-btn, body .sk-footer .sk-footer-btn, body .sk-footer .sk-save, body .sk-footer .sk-account, body .sk-statusbar .sk-history-btn, body .sk-statusbar .sk-footer-btn, body .sk-statusbar .sk-save, body .sk-statusbar .sk-account, body .sk-footer .${FOOTER_ITEM_CLASS}, body .sk-statusbar .${FOOTER_ITEM_CLASS} { pointer-events: auto; } /* TASK 1184: an item another module put in (footer-slot.js placeBesideSettings) */
  body .sk-footer .sk-history-btn, body .sk-footer .sk-footer-btn, body .sk-footer .sk-save, body .sk-footer .sk-account-circle, body .sk-statusbar .sk-history-btn, body .sk-statusbar .sk-footer-btn, body .sk-statusbar .sk-save, body .sk-statusbar .sk-account-circle, body .sk-footer .${FOOTER_ITEM_CLASS} > *, body .sk-statusbar .${FOOTER_ITEM_CLASS} > * { background: var(--sk-header-bg, #f1f5f9); box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
  body .sk-footer .${FOOTER_ITEM_CLASS} > *, body .sk-statusbar .${FOOTER_ITEM_CLASS} > * { height: var(--sk-footer-btn-h); padding: 0 6px; border-radius: 6px; } /* TASK 1184: an item put in (the ESP connect button) sits on a tile like the footer's own buttons, over the canvas */ /* TASK 826: the account button's visible shape is its round CIRCLE (the button box stays the hit target; painting the 35 x 44 box put an oval behind the circle); a picture / initials circle keeps its accent fill */
  body .sk-footer .sk-account-circle:not(.person), body .sk-statusbar .sk-account-circle:not(.person) { background: var(--sk-sidebar-accent, var(--sk-selection, #2c65ff)); }
}
.sk-footer { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; align-items: center; justify-content: space-between; gap: 8px; box-sizing: border-box;
  height: var(--sk-footer-h); padding: 0 10px; background: var(--sk-header-bg, #f1f5f9); border-top: 1px solid var(--sk-header-sep, #cbd5e1); color: var(--sk-header-fg, #334155); }
.sk-footer-start { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.sk-footer-actions { display: inline-flex; align-items: center; gap: var(--sk-footer-danger-gap); flex: 0 0 auto; }
.sk-footer-actions[hidden], .sk-footer-btn[hidden] { display: none; }
.sk-footer-btn.danger { color: var(--sk-footer-danger); }
.sk-footer-btn.danger:disabled { color: var(--sk-muted, #9ca3af); opacity: 0.5; }
.sk-footer-btn.ink { color: var(--sk-footer-ink); }
.sk-footer-btn[aria-pressed="true"], .sk-footer-btn[aria-expanded="true"] { background: var(--sk-header-hover, rgba(0,0,0,0.08)); box-shadow: inset 0 2px 4px rgba(0,0,0,0.15); } /* TASK 677: the Parameters window is open */
.sk-footer-end { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; flex: 0 0 auto; }
/* TASK 880: a stage's controls, centred between the two groups; FOLDED (data-folded, set from FOOTER_FOLD_QUERY: a host styles its controls' folded layout on it)
   into one button whose card opens above the footer */
.sk-footer-controls { position: relative; display: inline-flex; align-items: center; margin-left: auto; flex: 0 1 auto; min-width: 0; }
.sk-footer-controls[hidden], .sk-footer-controls-box > [hidden] { display: none; }
.sk-footer-controls-box { display: inline-flex; align-items: center; gap: 16px; }
.sk-footer-controls > .sk-footer-controls-toggle { display: none; }
.sk-footer-controls[data-folded="true"] > .sk-footer-controls-toggle { display: inline-flex; }
.sk-footer-controls[data-folded="true"] > .sk-footer-controls-box { display: none; position: fixed; left: 8px; bottom: calc(var(--sk-footer-h) + var(--sk-footer-clear, 0px) + 8px); max-width: calc(100vw - 16px); box-sizing: border-box; z-index: 31;
  flex-direction: column; align-items: stretch; gap: 10px; padding: 12px; border-radius: 10px; pointer-events: auto;
  background: var(--sk-header-bg, #f1f5f9); color: var(--sk-header-fg, #334155); border: 1px solid var(--sk-header-sep, #cbd5e1); box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
.sk-footer-controls[data-folded="true"][data-open="true"] > .sk-footer-controls-box { display: flex; }
/* TASK 776: THE Save button and THE account avatar in the footer's end: the footer's own button size (32 px, 44 px on touch) */
.sk-footer-end > .sk-save, .sk-footer-end > .sk-account { width: var(--sk-footer-btn-w); height: var(--sk-footer-btn-h); }
@media (pointer: coarse) and (max-width: 480px) { :root { --sk-footer-btn-w: max(${FOOTER_PHONE_MIN_W}px, min(44px, calc((100vw - 42px) / 9))); --sk-footer-danger-gap: 4px; } } /* nine buttons (undo, redo, delete, clear, fx, recenter, settings, save, account) on one row of a phone: 44 px high, as wide as the row allows (FOOTER_PHONE_MIN_W at 360, 44 px from 440) */
body.sk-has-footer { padding-bottom: var(--sk-footer-h); box-sizing: border-box; }
.sk-footer-confirm-backdrop { position: fixed; inset: 0; z-index: 9600; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; padding: 16px; }
.sk-footer-confirm { box-sizing: border-box; width: 100%; max-width: 340px; padding: 16px; border-radius: 10px; box-shadow: 0 8px 30px rgba(0,0,0,0.35);
  background: var(--sk-sidebar-bg, var(--sk-header-bg, #fff)); color: var(--sk-sidebar-fg, var(--sk-header-fg, #1e293b));
  border: 1px solid var(--sk-sidebar-sep, var(--sk-header-sep, #cbd5e1)); font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; display: flex; flex-direction: column; gap: 14px; }
.sk-footer-confirm-btns { display: flex; justify-content: flex-end; gap: 8px; }
.sk-footer-confirm-btns button { min-width: 76px; min-height: 36px; padding: 6px 14px; border-radius: 6px; border: 1px solid var(--sk-header-sep, rgba(127,127,127,0.35)); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.sk-footer-confirm-btns button.ok { background: var(--sk-footer-danger); border-color: transparent; color: #fff; }
@media (pointer: coarse) { .sk-footer-confirm-btns button { min-height: 44px; } }
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

// the gear (same artwork as SIDEBAR_ICONS.gear / .style in app-sidebar.js, drawn here at the footer's 24 viewBox)
const GEAR_ICON = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + GEAR_GLYPH + '</svg>'; // TASK 727: the artwork itself is app-sidebar.js GEAR_GLYPH (one drawing)
const ICON = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${id}"/></svg>`;
// Fusion's "fx" mark (the Parameters command), drawn as text so it needs no symbol sheet
const FX_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="16.5" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="13" fill="currentColor" stroke="none">fx</text></svg>';

function askConfirm(message, { okLabel = 'OK', returnFocusTo = null } = {}) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.body) { resolve(false); return; }
    const backdrop = document.createElement('div');
    backdrop.className = 'sk-footer-confirm-backdrop';
    const box = document.createElement('div');
    box.className = 'sk-footer-confirm';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const msgEl = document.createElement('div');
    msgEl.className = 'sk-footer-confirm-msg';
    msgEl.textContent = message;
    const btns = document.createElement('div');
    btns.className = 'sk-footer-confirm-btns';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button'; cancelBtn.className = 'cancel'; cancelBtn.textContent = 'Cancel';
    const okBtn = document.createElement('button');
    okBtn.type = 'button'; okBtn.className = 'ok'; okBtn.textContent = okLabel;
    btns.appendChild(cancelBtn);
    btns.appendChild(okBtn);
    box.appendChild(msgEl);
    box.appendChild(btns);
    backdrop.appendChild(box);

    let done = false;
    const close = (result) => {
      if (done) return;
      done = true;
      if (document.removeEventListener) document.removeEventListener('keydown', onKey, true);
      if (backdrop.remove) backdrop.remove();
      if (returnFocusTo && typeof returnFocusTo.focus === 'function') { try { returnFocusTo.focus(); } catch (_) {} }
      resolve(result);
    };
    function onKey(e) {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      else if (e.key === 'Tab') {
        const order = [cancelBtn, okBtn];
        const idx = order.indexOf(document.activeElement);
        e.preventDefault();
        order[(idx === -1 ? 0 : (idx + (e.shiftKey ? 1 : 1)) % order.length)].focus();
      }
    }
    cancelBtn.addEventListener('click', () => close(false));
    okBtn.addEventListener('click', () => close(true));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });
    if (document.addEventListener) document.addEventListener('keydown', onKey, true);
    document.body.appendChild(backdrop);
    if (typeof cancelBtn.focus === 'function') cancelBtn.focus();
  });
}

export function mountAppFooter({ router, view = () => null, footer = null, parameters = true, settings = null, controls = [], recenter = true, pictureAction = null }) {
  injectStyles();
  ensureIconSymbols(['icon-recenter', 'icon-circle-x', 'icon-trash', ...(pictureAction ? ['icon-picture-view', 'icon-picture-crop'] : [])]);
  let el = footer;
  if (!el) {
    el = document.createElement('footer'); el.className = 'sk-footer';
    document.body.classList.add('sk-has-footer');
    document.body.appendChild(el);
  }
  const start = document.createElement('span'); start.className = 'sk-footer-start';
  const end = document.createElement('span'); end.className = FOOTER_END_CLASS;
  el.insertBefore(start, el.firstChild || null);
  el.appendChild(end);

  const history = mountHistoryButtons({ router, header: start });
  const actions = document.createElement('span'); actions.className = 'sk-footer-actions';
  start.appendChild(actions);

  const tips = [];
  const tip = (btn, title, keyId, text) => { if (btn && text) tips.push(mountTooltip({ target: btn, getContent: () => ({ title, key: keyId ? shortcutHint(keyId) : '', text }) })); };
  const mk = (parent, id, label, icon, extraClass = '') => {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id;
    b.className = 'sk-footer-btn' + (extraClass ? ' ' + extraClass : '');
    b.title = label; b.setAttribute('aria-label', label);
    b.innerHTML = ICON(icon);
    parent.appendChild(b);
    return b;
  };

  const deleteBtn = mk(actions, 'btn-delete-selection', 'Delete', 'icon-circle-x', 'danger');
  tip(deleteBtn, 'Delete', null, CHROME_HINTS.delete);
  deleteBtn.addEventListener('click', () => {
    const v = view(); if (!v || !v.state) return;
    handleDelete(v.state);
    refresh();
  });

  const clearBtn = mk(actions, 'btn-clear-sketch', 'Clear sketch', 'icon-trash', 'ink');
  tip(clearBtn, 'Clear sketch', null, CHROME_HINTS.clear);
  clearBtn.addEventListener('click', async () => {
    const v = view(); if (!v || !v.state || !canClearActiveSketch(v.state)) return;
    const ok = await askConfirm(`Clear sketch '${activeSketchName(v.state)}'? This can be undone.`, { okLabel: 'Clear', returnFocusTo: clearBtn });
    if (!ok) return;
    const cur = view(); if (!cur || !cur.state) return;
    clearActiveSketch(cur.state);
    refresh();
  });

  // TASK 677: the Parameters window's opener, right after Delete / Clear sketch (one toggle: open / close; aria-expanded follows the window).
  // The window is made on first use over the Design canvas showing now; closing it (its X, Esc) returns the focus here.
  let paramsBtn = null;
  let paramsWin = null;
  let onParamsKey = null;
  let offParamsTitle = null; // TASK 747: the title follows the user's key
  const syncParams = () => { if (paramsBtn) paramsBtn.setAttribute('aria-expanded', String(!!(paramsWin && paramsWin.isOpen()))); };
  if (parameters) {
    paramsBtn = document.createElement('button');
    paramsBtn.type = 'button'; paramsBtn.id = 'btn-parameters'; paramsBtn.className = 'sk-footer-btn ink';
    const retitle = () => { paramsBtn.title = titleWithShortcut('Parameters', 'view.parameters'); }; // TASK 740: "Parameters (Shift+P)"
    retitle(); offParamsTitle = onShortcutsChange(retitle);
    tip(paramsBtn, 'Parameters', 'view.parameters', CHROME_HINTS.parameters);
    paramsBtn.setAttribute('aria-label', 'Parameters');
    paramsBtn.setAttribute('aria-haspopup', 'dialog'); paramsBtn.setAttribute('aria-expanded', 'false');
    paramsBtn.innerHTML = FX_ICON;
    actions.appendChild(paramsBtn);
    const windowOf = (st) => paramsWin || (paramsWin = createParametersWindow({
      state: st,
      anchor: () => { const v = view(); return v && v.state ? v.svg : null; },
      above: paramsBtn,
      history: { undo: () => router.run('undo'), redo: () => router.run('redo') },
      onClose: () => { syncParams(); paramsBtn.focus(); },
    }));
    paramsBtn.addEventListener('click', () => {
      const v = view(); if (!v || !v.state) return;
      windowOf(v.state).toggle();
      syncParams();
    });
    // TASK 740: the key does what the button does, while the button shows (a sketch on screen); a key typed into a text field is the field's
    // (the window's own fields never pass a key on: parameters-window.js stops it).
    onParamsKey = (e) => {
      if (!matchesShortcut(e, 'view.parameters') || paramsBtn.hidden || isTextEditingTarget(e.target)) return;
      e.preventDefault();
      paramsBtn.click();
    };
    document.addEventListener('keydown', onParamsKey);
  }

  // TASK 880: the stages' declared controls (the host's elements, moved in), between the groups; one fold button opens them where the row is short
  let ctl = null;
  if (controls.length) {
    const slot = document.createElement('span'); slot.className = 'sk-footer-controls'; slot.hidden = true;
    const toggle = mk(slot, 'btn-footer-controls', controls[0].label || 'Settings', 'icon-recenter', 'ink sk-footer-controls-toggle');
    toggle.innerHTML = SLIDERS_ICON;
    toggle.setAttribute('aria-expanded', 'false');
    const box = document.createElement('span'); box.className = 'sk-footer-controls-box';
    for (const c of controls) box.appendChild(c.el);
    slot.appendChild(box);
    el.insertBefore(slot, end);
    let stopOutside = null;
    const setOpen = (open) => {
      slot.dataset.open = String(open); toggle.setAttribute('aria-expanded', String(open));
      if (stopOutside) { stopOutside(); stopOutside = null; }
      if (open) stopOutside = listenOutsidePress((e) => { if (!slot.contains(e.target)) setOpen(false); });
    };
    toggle.addEventListener('click', () => setOpen(slot.dataset.open !== 'true'));
    const onKey = (e) => { if (e.key === 'Escape' && slot.dataset.open === 'true') { setOpen(false); toggle.focus(); } };
    document.addEventListener('keydown', onKey);
    const show = () => { // the shown stage is named on <html data-sk-stage> (app-chrome.js markStage)
      const stage = document.documentElement.dataset.skStage;
      let any = null;
      for (const c of controls) { c.el.hidden = c.stage !== stage; if (!c.el.hidden && !any) any = c; }
      slot.hidden = !any;
      if (any) { toggle.title = any.label || 'Settings'; toggle.setAttribute('aria-label', any.label || 'Settings'); }
      setOpen(false);
    };
    const watch = new MutationObserver(show);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sk-stage'] });
    const foldMq = window.matchMedia(FOOTER_FOLD_QUERY);
    const fold = () => { slot.dataset.folded = String(foldMq.matches); setOpen(false); };
    foldMq.addEventListener('change', fold);
    fold();
    show();
    ctl = { destroy: () => { watch.disconnect(); foldMq.removeEventListener('change', fold); document.removeEventListener('keydown', onKey); if (stopOutside) stopOutside(); slot.remove(); } };
  }

  const readout = mountSelectionReadout(el, end); // TASK 1174: just before the right group

  const recenterBtn = recenter ? mk(end, 'btn-recenter-view', 'Recenter view', 'icon-recenter') : null;
  if (recenterBtn) {
    tip(recenterBtn, 'Recenter view', null, CHROME_HINTS.recenter);
    recenterBtn.addEventListener('click', () => {
      const v = view(); if (!v) return;
      if (v.state && v.state.view) fitViewToExtents(v.svg, v.state.view, v.state);
      else if (typeof v.fit === 'function') v.fit();
    });
  }

  // TASK 1167: the host's picture button (see the header): tap = the remembered choice, hold / right click = the icon-only choices
  let pictureBtn = null;
  if (pictureAction) {
    const { choices, getChoice, setChoice, tapHint } = pictureAction;
    const chosen = () => choices.find((c) => c.id === getChoice()) || choices[0];
    pictureBtn = mk(end, 'btn-picture', tapHint(chosen()), chosen().icon);
    const paint = () => { const c = chosen(); pictureBtn.title = tapHint(c); pictureBtn.setAttribute('aria-label', tapHint(c)); pictureBtn.innerHTML = ICON(c.icon); };
    let held = false;
    const openChoices = () => {
      const r = pictureBtn.getBoundingClientRect();
      showContextMenu({ x: r.left, y: r.top, anchor: pictureBtn, returnFocusTo: pictureBtn, items: choices.map((c) => ({ id: c.id, label: c.label, icon: ICON(c.icon), onSelect: () => { setChoice(c.id); paint(); c.run(); } })) });
    };
    const lp = createLongPress({ onFire: () => { held = true; openChoices(); } });
    pictureBtn.addEventListener('pointerdown', (e) => { held = false; if (e.pointerType !== 'mouse' && e.isPrimary !== false) lp.start(e); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) pictureBtn.addEventListener(t, () => lp.cancel());
    pictureBtn.addEventListener('pointermove', (e) => lp.move(e));
    pictureBtn.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!held) openChoices(); });
    pictureBtn.addEventListener('click', () => { if (held) { held = false; return; } chosen().run(); });
  }

  // TASK 726: Settings (gear) at the far right: toggles the host's style panel. The panel closes itself on any press outside it (outside-press.js),
  // which includes this button's own pointerdown, so a press on the gear while it is open only closes: the state is read at pointerdown, before that.
  let settingsBtn = null, stopSettingsWatch = null, openAtPress = null;
  if (settings) {
    const panelOpen = () => !settings.el.classList.contains('sk-hidden');
    settingsBtn = mk(end, SETTINGS_BUTTON_ID, 'Settings', 'icon-recenter', 'ink');
    tip(settingsBtn, 'Settings', null, CHROME_HINTS.settings);
    settingsBtn.innerHTML = GEAR_ICON;
    settingsBtn.setAttribute('aria-pressed', String(panelOpen()));
    settingsBtn.addEventListener('pointerdown', () => { openAtPress = panelOpen(); });
    settingsBtn.addEventListener('click', () => {
      const wasOpen = openAtPress ?? panelOpen(); openAtPress = null;
      if (wasOpen) settings.close(); else settings.open();
    });
    const watch = new MutationObserver(() => settingsBtn.setAttribute('aria-pressed', String(panelOpen())));
    watch.observe(settings.el, { attributes: true, attributeFilter: ['class'] });
    stopSettingsWatch = () => watch.disconnect();
  }

  // TASK 1174: the selection readout of the surface showing now (null: none), computed ONCE per check: sigOf and apply take the same value
  const readoutOf = () => { const v = view(); return v && v.state ? selectionReadout(v.state) : null; };
  const sigOf = (r) => {
    const v = view();
    if (!v) return 'none';
    const st = v.state;
    if (!st) return 'fit';
    const id = st.activeSketchId || DEFAULT_SKETCH_ID;
    const sk = Array.isArray(st.sketches) ? st.sketches.find((s) => s.id === id) : null;
    return [
      (st.shapes && st.shapes.length) || 0,
      (st.joints && st.joints.size) || 0,
      (st.constraints && st.constraints.length) || 0,
      (st.selectedShapes && st.selectedShapes.size) || 0,
      (st.selectedJoints && st.selectedJoints.size) || 0,
      (st.selectedConstraints && st.selectedConstraints.size) || 0,
      id,
      sk && sk.locked === true ? 1 : 0,
      r ? r.text : '', // TASK 1174: the readout's text changes with the selected curves' geometry (a drag, a typed dimension) and the units
    ].join('|');
  };

  let lastSig = '';
  const apply = (r) => {
    const v = view();
    const shown = !!v;
    const hasSketch = !!(v && v.state);
    actions.hidden = !hasSketch;
    deleteBtn.hidden = !hasSketch;
    deleteBtn.disabled = !hasSketch || !hasSelection(v.state);
    clearBtn.hidden = !hasSketch;
    clearBtn.disabled = !hasSketch || !canClearActiveSketch(v.state);
    if (paramsBtn) paramsBtn.hidden = !hasSketch;
    syncParams();
    if (recenterBtn) recenterBtn.hidden = !shown;
    readout.show(r);
    el.classList.toggle('sk-footer-rail', hasSketch); // TASK 819: a Design surface shows = the tool rail shows (the short viewport's footer sits right of it)
    lastSig = sigOf(r);
  };
  const refresh = () => apply(readoutOf());

  const off = router.onChange(refresh);
  let queued = false;
  const scheduleRefresh = () => {
    if (queued) return;
    queued = true;
    const run = () => { queued = false; refresh(); };
    if (typeof queueMicrotask === 'function') queueMicrotask(run);
    else Promise.resolve().then(run);
  };
  const docEvs = ['pointerdown', 'pointerup', 'touchend', 'keyup'];
  if (typeof document !== 'undefined' && document.addEventListener) {
    for (const ev of docEvs) document.addEventListener(ev, scheduleRefresh, false);
  }
  let rafId = null;
  const tick = () => {
    const r = readoutOf();
    if (sigOf(r) !== lastSig) apply(r);
    rafId = requestAnimationFrame(tick);
  };
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(tick);

  refresh();
  return {
    el,
    refresh,
    destroy: () => {
      off();
      if (rafId != null && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = null; }
      if (typeof document !== 'undefined' && document.removeEventListener) {
        for (const ev of docEvs) document.removeEventListener(ev, scheduleRefresh, false);
      }
      if (stopSettingsWatch) stopSettingsWatch();
      if (ctl) ctl.destroy();
      readout.destroy();
      if (onParamsKey) document.removeEventListener('keydown', onParamsKey);
      if (offParamsTitle) offParamsTitle();
      tips.forEach((t) => t.destroy());
      history.destroy();
      if (paramsWin) paramsWin.destroy();
      if (start.remove) start.remove();
      if (end.remove) end.remove();
      if (!footer && el.remove) el.remove();
    },
  };
}
