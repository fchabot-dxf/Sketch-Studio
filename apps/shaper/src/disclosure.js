// apps/shaper/src/disclosure.js — TASK 757: the FOLD of Prepare's Operations sheet (TASK 743 op-list.js), declared once and reused by the Export step's 3D info:
// a header BUTTON that shows / hides its body (aria-expanded on the button, data-open on the host, the body's hidden attribute), with the sheet's caret.
// The one layout rule: open by default on a wide screen, folded on a phone (PHONE_QUERY, the CSS phone breakpoint of apps/shaper/index.html).
// TASK 1080: ONE OPEN AT A TIME ON A PHONE. The disclosures inside an element marked data-fold-one (apps/shaper/index.html: the Prepare view, where the
// Operations sheet, the Mesh (STL) card and the open operation's card share a phone's small screen) are open one at a time while ONE_OPEN_QUERY matches (a
// phone, upright or turned: the phone breakpoint or the short landscape viewport, #ui/short-viewport.js): one opening (its head tapped, or its owner's
// setOpen(true)) folds the others, so they never overlap. The marked element carries data-fold-one="on" while that rule is in force ("off" otherwise: its CSS
// reads it). On a wider screen the disclosures are independent, as before. A `phoneOnly` disclosure folds only while the rule is in force: otherwise its body
// always shows, its head does nothing and its host carries no data-open (the operation card's title is a plain title on a desktop).
import { SHORT_VIEWPORT_QUERY } from '#ui/short-viewport.js';

export const PHONE_QUERY = '(max-width: 640px)';
export const ONE_OPEN_QUERY = `${PHONE_QUERY}, ${SHORT_VIEWPORT_QUERY}`;
export const CARET_SVG = '<svg class="ops-caret" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Whether `win` is a phone-sized window (the fold's default: folded there). */
export const isPhone = (win) => !!(win.matchMedia && win.matchMedia(PHONE_QUERY).matches);

// TASK 1080: a [data-fold-one] element -> { members: its disclosures, query: the ONE_OPEN_QUERY list } (made when its first disclosure mounts)
const zones = new WeakMap();
function zoneOf(host) {
  const el = host.closest('[data-fold-one]');
  if (!el) return null;
  if (!zones.has(el)) {
    const query = el.ownerDocument.defaultView.matchMedia(ONE_OPEN_QUERY);
    const mark = () => { el.dataset.foldOne = query.matches ? 'on' : 'off'; };
    query.addEventListener('change', mark);
    mark();
    zones.set(el, { members: new Set(), query });
  }
  return zones.get(el);
}

/**
 * mountDisclosure({ host, head, body, open, onToggle, phoneOnly }) -> { setOpen(open), get open }
 *   host   the element that carries data-open="true" | "false" (the CSS turns the caret on it)
 *   head   the header button: a click folds / unfolds the body
 *   body   the element shown while open
 *   open   the first state (default: open unless a phone window)
 *   onToggle(open)  called after a click changed the state, or the one-open rule folded it (another panel opened: TASK 1126, the Mesh card's Cancel)
 *   phoneOnly  TASK 1080: it folds only while its zone's one-open rule is in force (a phone); otherwise it is always open and its head does nothing
 */
export function mountDisclosure({ host, head, body, open = !isPhone(host.ownerDocument.defaultView), onToggle = () => {}, phoneOnly = false }) {
  const zone = zoneOf(host);
  const ruled = () => !!zone && zone.query.matches; // the one-open rule is in force here now
  const folds = () => !phoneOnly || ruled();
  let state = open;
  const show = () => {
    if (!folds()) { delete host.dataset.open; head.removeAttribute('aria-expanded'); body.hidden = false; return; }
    host.dataset.open = String(state); head.setAttribute('aria-expanded', String(state)); body.hidden = !state;
  };
  const member = { host, get open() { return state; }, setOpen: null };
  const setOpen = (v) => {
    state = !!v;
    show();
    if (state && ruled()) for (const m of zone.members) { if (!m.host.isConnected) zone.members.delete(m); else if (m !== member && m.open) m.setOpen(false); }
  };
  member.setOpen = (v) => { const was = state; setOpen(v); if (state !== was) onToggle(state); }; // the one-open rule's fold (TASK 1126: told, as a click)
  if (zone) zone.members.add(member);
  show();
  head.addEventListener('click', () => { if (!folds()) return; setOpen(!state); onToggle(state); });
  if (phoneOnly && zone) zone.query.addEventListener('change', () => { state = true; show(); }); // the rule starts or stops: open (never left folded where it cannot be unfolded)
  return { setOpen, get open() { return state; } };
}
