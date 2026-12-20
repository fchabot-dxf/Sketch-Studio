// packages/ui/footer-slot.js — TASK 776: WHERE the document's own controls (THE Save button, save-button.js; THE account avatar, account-avatar.js) live: the
// right end of the shared app footer (app-footer.js), after Recenter and the Settings gear: [Recenter] [Settings] [Save] [Account]. Declared once here: the
// footer builds the slot with this class, the project layer (sidebar-projects.js) puts the two controls into it. A host without the project layer
// (Shaper in Fusion mode) never puts anything there.
export const FOOTER_END_CLASS = 'sk-footer-end';

/** TASK 1184: the id of the footer's Settings gear (app-footer.js builds it with this id). */
export const SETTINGS_BUTTON_ID = 'btn-settings';

/** The footer's right-end slot of this page, or null while the footer is not mounted yet. */
export function findFooterEnd(doc = globalThis.document) {
  return doc ? doc.querySelector('.' + FOOTER_END_CLASS) : null;
}

/** The narrowest a footer button gets on a phone (px; its height stays 44). Nine buttons share one row there (undo, redo, delete, clear, fx, recenter, settings, save, account):
 *  app-footer.js lets them shrink from 44 px down to this at 360 px wide, and in landscape uses it as THE width (so the cluster ends before a host's right-hand panel).
 *  Tests assert against this number, never a copy of it. */
export const FOOTER_PHONE_MIN_W = 35;

/** TASK 1184: the class of the holder of an element another module puts in the footer (placeBesideSettings). app-footer.js lays it out: no box of its own
 *  (display: contents); its content sits on a tile and takes the pointer in the phone-sideways cluster (which floats over the canvas); hidden on a phone
 *  upright (app-header.js HEADER_NARROW_QUERY, not the short viewport), where the footer row is full: there the module puts a copy in the drawer
 *  (app-sidebar.js placeInDrawer). */
export const FOOTER_ITEM_CLASS = 'sk-footer-item';

/** TASK 1184: put `el` in the footer's right end just LEFT of the Settings gear (in a FOOTER_ITEM_CLASS holder): THE place of the ESP Panel's connect button
 *  (esp-panel-design.js) on the desktop and on a phone sideways. Returns { remove() }, or null where the page has no gear (nothing is placed). */
export function placeBesideSettings(el, doc = globalThis.document) {
  const gear = doc ? doc.getElementById(SETTINGS_BUTTON_ID) : null;
  if (!gear) return null;
  const holder = doc.createElement('span');
  holder.className = FOOTER_ITEM_CLASS;
  holder.append(el);
  gear.before(holder);
  return { remove: () => holder.remove() };
}
