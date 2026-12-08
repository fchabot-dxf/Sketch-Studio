// packages/ui/unit-toggle.js — TASK 1120 (owner: "make units more visible, maybe a toggle in header"): the OPEN DESIGN'S UNIT, shown and changed in the app
// chrome (a host DECLARES it: mountAppChrome / mountAppShell `unitToggle: true`). ONE control, two renderings of it (createUnitToggle): `el`, the segmented
// mm | in in the desktop header (#ui/app-header.js `trailing`), and `button` (TASK 1120b, owner: one 44 px button), shown only where the header is hidden
// (HEADER_HIDDEN_QUERY: a phone), in the document tab strip row (#ui/document-tabs.js `trailing`): it shows the unit and a tap switches to the other one.
// A segmented control of #core/units.js UNITS (owner 2026-12-05: "mm or in only": the list Settings > Units offers too), named by UNIT_LABELS (declared HERE,
// once: the Settings panel's Units control reads the same names). chooseDocUnit is THE setter both controls call: it sets the open design's unit and the unit new
// designs start in (#core/settings-manager.js set('DOC_UNIT')). The toggle follows every change of the shown unit (a design read, a tab switch, Settings).

import SettingsManager from '#core/settings-manager.js';
import { UNITS } from '#core/units.js';
import { mountTooltip } from '#ui/hint.js';
import { CHROME_HINTS } from '#ui/design-hints.js';
import { HEADER_HIDDEN_QUERY } from '#ui/app-header.js'; // TASK 1120b: where the header is hidden, the button shows instead

/** The name of each unit (Settings > Units' options, the toggle's buttons' accessible names). */
export const UNIT_LABELS = Object.freeze({ mm: 'Millimetres', in: 'Inches' });

/** THE user's choice of unit (Settings > Units, the header toggle): the open design takes it (saved with it) and new designs start in it. */
export function chooseDocUnit(unit, settings = SettingsManager) {
  if (UNITS.includes(unit)) settings.set('DOC_UNIT', unit, { persist: 'local' });
}

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('sk-unit-toggle-styles')) { stylesInjected = true; return; }
  const s = document.createElement('style');
  s.id = 'sk-unit-toggle-styles';
  s.textContent = `
.sk-unit-toggle { display: inline-flex; align-items: stretch; height: 30px; padding: 2px; gap: 2px; box-sizing: border-box; flex-shrink: 0;
  border: 1px solid var(--sk-header-sep, #cbd5e1); border-radius: 7px; }
.sk-unit-toggle button { min-width: 34px; padding: 0 8px; border: 0; border-radius: 5px; background: transparent; color: inherit; cursor: pointer;
  font: 600 12px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; opacity: 0.75; }
.sk-unit-toggle button:hover { background: var(--sk-header-hover, rgba(0,0,0,0.05)); opacity: 1; }
.sk-unit-toggle button[aria-pressed="true"] { background: var(--sk-selection, #3B82F6); color: #fff; opacity: 1; }
.sk-unit-toggle button:focus-visible { outline: 2px solid var(--sk-selection, #3B82F6); outline-offset: 1px; }
/* TASK 1120b: the phone rendering, one button in the tab strip row (a 44 px hit box in the row's height; the pill drawn inside is the stage pill's size) */
.sk-unit-cycle { display: none; flex: 0 0 auto; min-width: 44px; height: calc(var(--sk-doctabs-h, 30px) - 2 * var(--sk-doctab-btn-inset, 3px)); margin-top: var(--sk-doctab-btn-inset, 3px); padding: 0 8px; box-sizing: border-box;
  border: var(--sk-doctab-pill-inset, 4px) solid transparent; border-radius: 999px;
  background: var(--sk-selection, #3B82F6) padding-box; /* the button is the hit box; the pill drawn inside it (padding-box) is the stage pill's height */ color: #fff; cursor: pointer; font: 700 13px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; }
.sk-unit-cycle:focus-visible { outline: 2px solid var(--sk-selection, #3B82F6); outline-offset: 2px; }
@media ${HEADER_HIDDEN_QUERY} { .sk-unit-cycle { display: inline-flex; align-items: center; justify-content: center; } }
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

/** The other unit a tap on the phone button switches to. */
const otherUnit = (u) => UNITS[(UNITS.indexOf(u) + 1) % UNITS.length];

/** The control: { el (the header's segmented rendering), button (the tab strip's phone rendering), destroy }. */
export function createUnitToggle({ settings = SettingsManager } = {}) {
  injectStyles();
  const el = document.createElement('div');
  el.className = 'sk-unit-toggle';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Unit of this design');
  const buttons = UNITS.map((u) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.unit = u; b.textContent = u; b.setAttribute('aria-label', UNIT_LABELS[u] || u);
    b.addEventListener('click', () => chooseDocUnit(u, settings));
    el.appendChild(b);
    return b;
  });
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'sk-unit-cycle';
  button.addEventListener('click', () => chooseDocUnit(otherUnit(settings.get('DOC_UNIT') || 'mm'), settings));
  const show = () => {
    const now = settings.get('DOC_UNIT') || 'mm';
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.unit === now));
    button.textContent = now; button.dataset.unit = now;
    button.setAttribute('aria-label', `Unit: ${now}. Tap for ${(UNIT_LABELS[otherUnit(now)] || otherUnit(now)).toLowerCase()}`);
  };
  show();
  const unsub = settings.subscribe((key) => { if (key === null || key === 'DOC_UNIT') show(); });
  const tips = [el, button].map((target) => mountTooltip({ target, getContent: () => ({ title: 'Units', key: '', text: CHROME_HINTS.units }) }));
  return { el, button, destroy: () => { unsub(); for (const t of tips) t.destroy(); el.remove(); button.remove(); } };
}
