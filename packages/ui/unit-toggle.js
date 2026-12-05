// packages/ui/unit-toggle.js — TASK 1120 (owner: "make units more visible, maybe a toggle in header"): the OPEN DESIGN'S UNIT, shown and changed in the app
// header (a host DECLARES it: mountAppChrome / mountAppShell `unitToggle: true`, #ui/app-header.js places it at the header's right end).
// A segmented control of TOGGLE_UNITS (owner 2026-12-05: "mm or in only": two of #core/units.js UNITS, the list Settings > Units offers; a design in another
// unit, cm, shows neither pressed, and a press sets it), named by UNIT_LABELS (declared HERE, once: the Settings panel's Units control reads the same names). chooseDocUnit is THE setter both controls call: it sets the open design's unit and the unit new
// designs start in (#core/settings-manager.js set('DOC_UNIT')). The toggle follows every change of the shown unit (a design read, a tab switch, Settings).

import SettingsManager from '#core/settings-manager.js';
import { UNITS } from '#core/units.js';
import { mountTooltip } from '#ui/hint.js';
import { CHROME_HINTS } from '#ui/design-hints.js';

/** The name of each unit (Settings > Units' options, the toggle's buttons' accessible names). */
export const UNIT_LABELS = Object.freeze({ mm: 'Millimetres', cm: 'Centimetres', in: 'Inches' });

/** The units the header toggle offers (owner: "mm or in only"), taken from UNITS. */
export const TOGGLE_UNITS = Object.freeze(UNITS.filter((u) => u === 'mm' || u === 'in'));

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
`;
  document.head.appendChild(s);
  stylesInjected = true;
}

/** The toggle: { el, destroy }. */
export function createUnitToggle({ settings = SettingsManager } = {}) {
  injectStyles();
  const el = document.createElement('div');
  el.className = 'sk-unit-toggle';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Unit of this design');
  const buttons = TOGGLE_UNITS.map((u) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.unit = u; b.textContent = u; b.setAttribute('aria-label', UNIT_LABELS[u] || u);
    b.addEventListener('click', () => chooseDocUnit(u, settings));
    el.appendChild(b);
    return b;
  });
  const show = () => { const now = settings.get('DOC_UNIT') || 'mm'; for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.unit === now)); };
  show();
  const unsub = settings.subscribe((key) => { if (key === null || key === 'DOC_UNIT') show(); });
  const tip = mountTooltip({ target: el, getContent: () => ({ title: 'Units', key: '', text: CHROME_HINTS.units }) });
  return { el, destroy: () => { unsub(); tip.destroy(); el.remove(); } };
}
