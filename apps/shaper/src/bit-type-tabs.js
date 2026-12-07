// apps/shaper/src/bit-type-tabs.js — TASK 1148 (owner 2026-12-06: "My bits should also have tabs organisation"): THE ONE type-tab bar of the bits, wherever bits are listed:
// the My bits window's list and its Add from catalogue, and the operation card's Tool dropdown. The tab SET is the one declared list, CUTTER_SHAPES (end mill | ball nose |
// bowl bit | V-bit | tapered ball nose | tapered end mill: shaper.js), in its order, each tab named by its type's label (param-hints.js cutterShape:<id>); the look is the card's
// tab bar (.cut-tabs / .cut-tab, the catalogue's own: names, no icons: the type picture of a bit, bit-profile.js, is a 24 x 40 side view that does not fit a tab).
// A list shows ONLY the types the user HAS bits of (ownedTypes); ONE type only = no strip (the bar is hidden). Which tab is open is kept by whoever owns the bar
// (the window, the card): for the page's life, never in the design.
import { CUTTER_SHAPES } from './shaper.js';
import { hintLabel } from './param-hints.js';
import { bindTabKeys } from './tab-keys.js'; // TASK 1118: the one tab-bar arrow-key handler

/** The type ids of `bits` that have at least one bit, in CUTTER_SHAPES order. */
export const ownedTypes = (bits) => CUTTER_SHAPES.map((t) => t.id).filter((id) => bits.some((b) => b && b.type === id));
/** The tab to show: the first of `wanted` that is one of `types`, else the first type, else null (no bits). */
export const tabToShow = (types, ...wanted) => wanted.find((id) => id && types.includes(id)) || types[0] || null;

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/**
 * createTypeTabs({ doc, bar, idPrefix, cls, select, base = 'cut-tab' }) -> { render(types, active) }
 *   bar: the tablist element (its keydown handles the arrow keys); idPrefix: each tab's id is `${idPrefix}-${type}`; cls: the class each tab carries besides `base` (the card's own tab class; the card's Tool menu passes its own, so a page query of .cut-tab stays the card's tabs);
 *   select(id): the owner shows that tab (the owner calls render again). render shows `types` as the tabs with `active` lit; fewer than two types: the bar is hidden.
 *   The buttons stay while the types do not change (a press is never on a button the render removed; the keyboard focus stays).
 */
export function createTypeTabs({ doc, bar, idPrefix, cls, select, base = 'cut-tab' }) {
  let shown = [], lit = null;
  bindTabKeys({ bar, ids: () => shown, current: () => lit, select, button: (id) => bar.querySelector(`[data-type="${id}"]`) });
  return {
    render(types, active) {
      if (types.join() !== shown.join()) {
        bar.replaceChildren(...types.map((id) => {
          const b = doc.createElement('button'); b.type = 'button'; b.className = `${base} ${cls}`; b.dataset.type = id; b.setAttribute('role', 'tab'); b.id = `${idPrefix}-${id}`;
          b.innerHTML = '<span class="cut-tab-name"></span>'; b.querySelector('span').textContent = capital(hintLabel(`cutterShape:${id}`)); b.dataset.hint = `cutterShape:${id}`;
          b.addEventListener('click', () => { if (lit !== id) select(id); });
          return b;
        }));
        shown = types.slice();
      }
      lit = active;
      bar.hidden = types.length < 2;
      for (const b of bar.children) { const on = b.dataset.type === active; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    },
  };
}
