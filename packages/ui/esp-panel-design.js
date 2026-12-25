// packages/ui/esp-panel-design.js — TASK 1180: the Design tab on the optional ESP Panel board (a 240 x 320 touch screen, esp32-lab's panel/SPEC.md), for the
// hosts that opt in (SketchStudio and Shaper: their Settings have the "Connect ESP panel" row, style-panel.js; Pen Plotter and Trace have neither).
//
// The board is OVERFLOW (owner ruling): every on-screen control stays complete and unchanged, the board only offers the same commands again, so the canvas
// can stay in view while adjusting. Nothing loads while the setting is off: this module only listens to the setting; the vendored client
// (./vendor/esp-panel/, unchanged from esp32-lab) is imported the first time the user turns it on. Turning it on is the user's click, which asks for the board
// the client's way (link.connect, TASK 1184: Bluetooth on an https page, which has no other way to it; Wi-Fi on an http / local page); a later page load
// reconnects without asking (the client's autoConnect). TASK 1184: while it is on, the client's own connect controls show the link and act on it: its compact
// connectButton in the footer just left of the Settings gear (footer-slot.js placeBesideSettings), on a phone upright (the footer row is full) a second one
// in the drawer under the stage buttons (app-sidebar.js placeInDrawer): both shown by the client only while the board is on; its connectControl under the
// setting's row (always shown). All of them follow the one link.
//
// What the board shows is DATA (designProfile): three panels on Design (plus Shaper's Prepare contexts), placed by the client's shared Board modes
// (link.boardSettings, TASK 1189: Tools [default], Tools + settings, Everything, plus custom page-by-page checkboxes in the Board menu opened from connectButton):
//   Tool options  the active tool's own settings, first (context first): Polygon sides, Rect / Slot / Arc variant, Fillet radius, Offset distance (both in the
//                 document unit), Mirror's Finish, and Construction while a drawing tool is on (each section's `when`: the tool). The page shows only while
//                 the tool has options (its `when`), and comes to the front each time a tool with options is chosen (its `front`: every change of the tool,
//                 Polygon to Fillet included; a tool without options leaves the board's page as it is).
//   Tools         the ribbon's tools, section by section in the user's own bar order (ribbon-layout.js), lit = the active tool. Its element is the host's
//                 ribbon: placed on the board, the ribbon leaves the screen and the canvas takes the room.
//   Quick         Undo / Redo / Delete, Construction, and grid / snap settings (their declared rows in style-panel.js).
// All three are the DESIGN stage's: on another stage (Shaper's Prepare / Export, SketchStudio's Drawing, the Export view) each panel's `when` leaves it out,
// so the board shows its splash and a tap from it reaches nothing. The stage is read where every host's stage is named: <html data-sk-stage> (app-shell.js).
// The ADAPTER (designAdapter) is the only code that touches the app: every tap runs runAction, the path the keys and the ribbon run (#ui/actions.js);
// a value writes through the same setter the on-screen control uses (rememberPolygonSides, chooseToolVariant, setFilletRadius, setOffsetDistance,
// SettingsManager.set). Tool settings record no undo step, as on screen.
// The board's look is read from the host's REAL painted elements (DESIGN_SKIN); the user may change any of it for this app (the client keeps his changes).

import SettingsManager, { docUnit, lengthDecimals } from '#core/settings-manager.js';
import { basePer } from '#core/units.js';
import { TOOL_MODES, POLYGON_SIDES } from '#core/constants.js';
import { clampPolygonSides } from '#core/shapes.js';
import { logDiagnostic } from '#core/debug.js';
import { RIBBON_SECTIONS, RIBBON_TOOLS, sectionTools, ribbonToolId, toolVariantMode, chooseToolVariant } from '#ui/tool-ribbon.js';
import { appIcons } from '#ui/app-icons.js';
import { loadSection, defaultSection, onRibbonLayoutChange } from '#ui/ribbon-layout.js';
import { runAction } from '#ui/actions.js';
import { iconMarkup } from '#ui/cursor-manager.js';
import { sketchHistory, selectionLockState } from '#ui/input-manager.js';
import { defaultShortcut } from '#ui/shortcuts.js';
import { settingControl } from '#ui/style-panel.js';
import { appById } from '#ui/app-registry.js';
import { commonStage } from '#ui/stage-names.js';
import { showNotification } from '#ui/notification-manager.js';
import { placeBesideSettings } from '#ui/footer-slot.js';
import { placeInDrawer } from '#ui/app-sidebar.js';
import { updateViewBox } from '#ui/input-handlers/pan-zoom.js';
import { rememberPolygonSides } from '#ui/input-handlers/polygon-tool.js';
import { filletRadius, setFilletRadius } from '#ui/input-handlers/fillet-tool.js';
import { offsetDistance, setOffsetDistance } from '#ui/input-handlers/offset-tool.js';

/** The setting that turns the board on (style-panel.js declares its row, settings-manager.js its default: off). */
export const ESP_PANEL_SETTING = 'ESP_PANEL';

// The board's panels are the Design stage's. The shown stage is named on <html data-sk-stage> (app-shell.js markStage: every host switches its stage there);
// the Design stage's id is the common step's (stage-names.js), the same in SketchStudio and Shaper.
const DESIGN_STAGE = commonStage('design').id;
const PREPARE_STAGE = commonStage('prepare').id;

// TASK 1189: fixed window-region boxes (0-100 of the window) for boardSettings's 64 px layoutPicture, per stage and viewport
// width (narrow < 640 px = phone, matching index.html; measured once from the real pages with the board off — SketchStudio
// and Shaper share Design's layout; pure table, no live DOM measurement or client attribute writes at draw time).
export const BOARD_WINDOW_LAYOUT = Object.freeze({
  design: {
    wide: { shape: 'wide', parts: [{ x: 0, y: 22, w: 100, h: 73 }], tools: { x: 0, y: 8, w: 100, h: 13 }, settings: null },
    phone: { shape: 'phone', parts: [{ x: 0, y: 18, w: 100, h: 76 }], tools: { x: 0, y: 5, w: 100, h: 12 }, settings: null },
  },
  prepare: {
    wide: { shape: 'wide', parts: [{ x: 0, y: 8, w: 100, h: 87 }], tools: { x: 0, y: 8, w: 100, h: 13 }, settings: { x: 83, y: 22, w: 16, h: 73 }, steps: { x: 1, y: 23, w: 24, h: 32 } },
    phone: { shape: 'phone', parts: [{ x: 0, y: 5, w: 100, h: 89 }], tools: { x: 0, y: 5, w: 100, h: 12 }, settings: { x: 36, y: 18, w: 61, h: 60 }, steps: { x: 3, y: 80, w: 94, h: 14 } },
  },
});
/** The stage shown now (its id on <html data-sk-stage>); TASK 1182: exported, a host's own board contexts follow it too (Shaper's Prepare: esp-prepare.js). */
export const shownStage = () => document.documentElement.dataset.skStage;
const designShown = () => shownStage() === DESIGN_STAGE;
/** fn() whenever the shown stage changes; returns the stop. */
export const onStageChange = (fn) => {
  const watch = new MutationObserver(fn);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sk-stage'] });
  return () => watch.disconnect();
};
const ON_DESIGN = 'stage.design'; // the adapter's key: true while the Design stage shows (each panel's `when`)

// ── the profile (data) ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The board's look from the host's real painted elements (INTEGRATING.md: prefer real elements; a variable's name need not say what is painted).
 *  { from, prop } = that element's computed value; '--x' = a variable on the page root; a literal = a choice the CSS cannot give (said beside it). */
export const DESIGN_SKIN = Object.freeze({
  bg: { from: '.sk-ribbon', prop: 'background-color' },            // the surface the tools sit on
  panel: { from: 'body', prop: 'background-color' },               // the page around the canvas (SketchStudio's is a Tailwind class on <body>)
  raised: { from: 'body', prop: 'background-color' },              // a control's face: the ribbon's buttons have none (transparent), the page grey sets them apart
  header: { from: '.sk-header', prop: 'background-color' },
  headerInk: { from: '.sk-header', prop: 'color' },
  text: { from: '.sk-ribbon-btn:not(.active)', prop: 'color' },
  dim: '--sk-muted',
  accent: { from: '.sk-ribbon-btn.active, button.sk-ribbon-group-label.active', prop: 'background-color' }, // the lit tool (or its lit section name)
  onAccent: { from: '.sk-ribbon-btn.active, button.sk-ribbon-group-label.active', prop: 'color' },           // the ribbon writes #fff on it
  border: { from: '.sk-ribbon-group', prop: 'border-right-color' }, // the ribbon's section separators
  sectionInk: { from: '.sk-ribbon-group-label:not(.active)', prop: 'color' }, // the quiet section names (esp32-lab e3fc3ca: sectionInk / sectionRule)
  sectionRule: { from: '.sk-ribbon-group', prop: 'border-right-color' },
  good: '--sk-geo-fully', warn: '--sk-warning', danger: '--sk-error',
  radius: { from: '.sk-ribbon-btn', prop: 'border-top-left-radius' },
  borderWidth: 0,                                                    // the ribbon's buttons have a transparent 1 px border: no outline shows
  labelCase: { from: '.sk-ribbon-lbl', prop: 'text-transform' },
  labelWeight: { from: '.sk-ribbon-lbl', prop: 'font-weight' },
  buttons: 'flat',                                                   // nothing until pressed, as the ribbon's buttons
  active: 'fill',                                                    // the lit tool is filled with the accent
  tabs: 'pill',                                                      // the ribbon's lit section name is a filled pill
  density: 'normal',
});

// The board's stepper steps of a length, per design unit (tap = step, held = big).
const LENGTH_STEPS = Object.freeze({ mm: { step: 0.5, big: 5 }, in: { step: 0.0625, big: 0.5 } });
const stepsOf = () => LENGTH_STEPS[docUnit()] || LENGTH_STEPS.mm;

const toolEntry = (tool) => RIBBON_TOOLS.find((t) => t.tool === tool);
const CREATE_TOOLS = RIBBON_SECTIONS.find((s) => s.key === 'create').tools.map((t) => t.tool); // Construction applies to what they draw
const VARIANT_TOOLS = RIBBON_TOOLS.filter((t) => t.variants);                                    // Rect / Slot / Arc
const variantKey = (t) => `${t.tool}.mode`;
const SETTING_KEYS = ['SHOW_GRID', 'GRID_MODE', 'AXIS_SNAP'];                                    // the Quick page's settings (their rows: style-panel.js)
const settingBind = (key) => `setting.${key}`;
const SIDES_KEY = 'polygon.sides', RADIUS_KEY = 'fillet.radius', DISTANCE_KEY = 'offset.distance';

const lengthField = (id, label) => ({
  type: 'number', id, label, bind: id, inline: true, min: 0,
  step: () => stepsOf().step, big: () => stepsOf().big, decimals: () => lengthDecimals(), unit: () => docUnit(),
});
// Each tool's own settings on the board: the same ones the tool's on-screen box / dropdown sets.
const TOOL_OPTIONS = Object.freeze({
  [TOOL_MODES.POLYGON]: [{ type: 'number', id: SIDES_KEY, label: 'Sides', bind: SIDES_KEY, inline: true, min: POLYGON_SIDES.min, max: POLYGON_SIDES.max, step: 1, big: 4, decimals: 0 }],
  [TOOL_MODES.FILLET]: [lengthField(RADIUS_KEY, 'Radius')],
  [TOOL_MODES.OFFSET]: [lengthField(DISTANCE_KEY, 'Distance')],
  [TOOL_MODES.MIRROR]: [{ type: 'button', id: 'mirror.finish', label: 'Finish', action: 'mirror.finish' }], // Enter in the Mirror tool (shortcuts.js "Finish the mirror")
  ...Object.fromEntries(VARIANT_TOOLS.map((t) => [t.tool, [{
    type: 'select', id: variantKey(t), label: 'Type', bind: variantKey(t), options: t.variants.map((v) => ({ id: v.mode, label: v.label })),
  }]])),
});
// Construction while a drawing tool is on (the same action as X and the canvas button; the Quick page has its own, with its own id)
const constructionButton = (id) => ({ type: 'button', id, label: 'Construction', toggle: true, action: 'sketch.construction', lit: 'construction' });
const OPTION_TOOLS = RIBBON_TOOLS.map((t) => t.tool).filter((tool) => tool && (TOOL_OPTIONS[tool] || CREATE_TOOLS.includes(tool)));
const HAS_OPTIONS = { bind: 'tool', in: OPTION_TOOLS }; // the active tool has a section on the Tool options page

/** The ids of one ribbon section (`key` of app `appId`; ids in declared order) in the user's own order (ribbon-layout.js): the ones in his bar first, then the ones
 *  he keeps in the section's dropdown; a fixed section keeps the declared order. TASK 1182: exported, a host's own toolbar on the board too (esp-prepare.js). */
export function idsInUserOrder(appId, key, ids, { fixed = false, defaultInBar = null } = {}) {
  const layout = fixed ? defaultSection(ids) : loadSection(appId, key, ids, defaultInBar == null ? ids.length : defaultInBar);
  return [...layout.order.filter((id) => !layout.off.has(id)), ...layout.order.filter((id) => layout.off.has(id))];
}
/** The tools of one ribbon section in the user's own order (idsInUserOrder). */
export function sectionInUserOrder(appId, section, { profiles = false } = {}) {
  const tools = sectionTools(section, { profiles });
  const byId = new Map(tools.map((t) => [ribbonToolId(t), t]));
  return idsInUserOrder(appId, section.key, tools.map(ribbonToolId), { fixed: section.fixed, defaultInBar: section.defaultInBar }).map((id) => byId.get(id));
}

// TASK 1188c / 1189c / 1191: Palette 1.03 sliding-row toolbar (54 px icons, shared with Shaper's Prepare toolbar). Select goes as a colour thumbnail (`thumb`, SPEC 6 rgba4444) so its white fill + #111 outline
// survive on the board (incl. over the lit accent fill); every other tool stays tinted a4.
export const TOOL_ICON_PX = 54;
const toolTile = (t) => ({
  type: 'button', id: t.shortcut, label: t.label,
  ...(t.tool === TOOL_MODES.SELECT ? { thumb: appIcons.svg(t.lib, { size: TOOL_ICON_PX }) } : { icon: ribbonToolId(t) }),
  action: t.shortcut,
  ...(t.tool ? { toggle: true, lit: { bind: 'tool', eq: t.tool } } : {}),
  ...(t.shortcut === 'sketch.fix' ? { toggle: true, lit: 'lock.locked', enabled: 'lock.has' } : {}), // Lock: as its ribbon button (pressed = locked, off without a selection)
});

// TASK 1189c (Palette 1.03): Tools page as sliding rows (no section titles), one row per ribbon section with Select + vertical divider leading Create
// so row 1 slides whole, and an edge-to-edge divider between rows; every row keeps its section.key id and the user's own bar order (sectionInUserOrder).
function toolRows(hostId, { profiles = false } = {}) {
  const selectSec = RIBBON_SECTIONS.find((s) => s.key === 'select');
  const lead = selectSec ? [...sectionInUserOrder(hostId, selectSec, { profiles }).map(toolTile), { type: 'divider' }] : [];
  const out = [];
  for (const section of RIBBON_SECTIONS) {
    if (section.key === 'select') continue;
    if (out.length) out.push({ type: 'divider' });
    const tiles = sectionInUserOrder(hostId, section, { profiles }).map(toolTile);
    out.push({
      type: 'row', id: section.key, scroll: 'x', show: 3.5, icon: TOOL_ICON_PX, labels: false,
      items: section.key === 'create' ? [...lead, ...tiles] : tiles,
    });
  }
  return out;
}

/** The ESP Panel profile of host `hostId` (data, read by the vendored panelProfile.js). ribbonEl: the element holding the host's ribbon (the Tools panel's
 *  place on screen); profiles: the host's ribbon opt-in (Shaper's Combine / Uncombine). contexts: TASK 1183, the host's own contexts declared up front
 *  ([{ id, panels }]: the profile's `contexts`, so their Board | Screen switches show from the start; the host pushes them by id); none: no `contexts` key. */
export function designProfile({ hostId, ribbonEl = null, profiles = false, contexts = null }) {
  const app = appById(hostId);
  if (!app) throw new Error(`esp-panel-design.js: no app "${hostId}" in the registry`);
  const setting = (key) => {
    const c = settingControl(key);
    return c.type === 'checkbox' ? { type: 'toggle', id: settingBind(key), label: c.label, bind: settingBind(key) }
      : { type: 'select', id: settingBind(key), label: c.label, bind: settingBind(key), options: c.options.map((o) => ({ id: String(o.value), label: o.label })) };
  };
  return {
    ...(contexts ? { contexts } : {}),
    app: { id: hostId, name: app.name }, // the registry's short name (16 characters show on the board)
    skin: DESIGN_SKIN,
    themeWatch: false, // the hosts change no theme at runtime; the skin is read again with every layout
    panels: [
      // Tool options: on the board only while the active tool has options (`when`; its Board | Screen switch is listed all the same: the client lists every
      // declared panel), brought to the front whenever the tool changes to one with options (`front: { changes: 'tool', when }`: context first; the client
      // learns the tool at mount, so opening the app does not jump).
      // each page's `header` (the board's header bar while the page is up, 40 characters): the context's name, not the app's. The options page names the tool
      // whose options are on top (its sections' `when` change the layout, so the header is sent again with each tool).
      { id: 'options', title: 'Tool options', element: null, when: { all: [ON_DESIGN, HAS_OPTIONS] }, front: { changes: 'tool', when: HAS_OPTIONS },
        header: (get) => toolEntry(get('tool')).label,
        items: OPTION_TOOLS.map((tool) => ({ type: 'section', title: toolEntry(tool).label, when: { bind: 'tool', eq: tool },
          items: [...(TOOL_OPTIONS[tool] || []), ...(CREATE_TOOLS.includes(tool) ? [constructionButton('options.construction')] : [])] })) },
      { id: 'tools', title: 'Tools', header: 'Tools', element: ribbonEl, when: ON_DESIGN,
        items: () => toolRows(hostId, { profiles }) },
      { id: 'quick', title: 'Quick', header: 'Quick', element: null, when: ON_DESIGN,
        items: [
          { type: 'row', items: ['edit.undo', 'edit.redo'].map((id) => ({ type: 'button', id, label: defaultShortcut(id).label, action: id, enabled: `can.${id.slice(5)}` }))
            .concat([{ type: 'button', id: 'edit.delete', label: defaultShortcut('edit.delete').label, action: 'edit.delete', tone: 'danger' }]) },
          constructionButton('sketch.construction'),
          ...SETTING_KEYS.map(setting),
        ] },
    ],
  };
}

// ── the adapter (the only code that touches the app) ─────────────────────────────────────────────────────────────────

const toDocUnit = (mm) => mm / basePer(docUnit());
const toMm = (v) => Number(v) * basePer(docUnit());

/** The adapter of the design profile over a host's sketch `state`. ribbon: the host's ribbon (refreshed after a board change, as after its own clicks);
 *  canvas: the Design <svg> (its viewBox follows a panel leaving / coming back); notify: the host's notifier for the actions (Group / Combine messages). */
export function designAdapter({ state, ribbon = null, canvas = null, notify = undefined, settings = SettingsManager }) {
  const variant = (key) => VARIANT_TOOLS.find((t) => variantKey(t) === key);
  const READ = {
    [ON_DESIGN]: designShown,
    tool: () => state.currentTool,
    construction: () => !!state.isConstructionMode,
    'lock.has': () => selectionLockState(state).has,
    'lock.locked': () => selectionLockState(state).locked,
    'can.undo': () => sketchHistory(state).canUndo(),
    'can.redo': () => sketchHistory(state).canRedo(),
    [SIDES_KEY]: () => clampPolygonSides(state.polygonSides),
    [RADIUS_KEY]: () => toDocUnit(filletRadius()),
    [DISTANCE_KEY]: () => toDocUnit(offsetDistance()),
  };
  const WRITE = {
    [SIDES_KEY]: (v) => rememberPolygonSides(state, clampPolygonSides(v)),
    [RADIUS_KEY]: (v) => setFilletRadius(toMm(v)),
    [DISTANCE_KEY]: (v) => setOffsetDistance(toMm(v)),
  };
  const refreshRibbon = () => { if (ribbon) ribbon.refresh(); };
  return {
    get(key) {
      if (READ[key]) return READ[key]();
      const t = variant(key);
      if (t) return toolVariantMode(state, t);
      if (key.startsWith('setting.')) { const v = settings.get(key.slice(8)); return typeof v === 'boolean' ? v : String(v); }
      return undefined;
    },
    set(key, value) {
      const t = variant(key);
      if (WRITE[key]) WRITE[key](value);
      else if (t) { if (t.variants.some((v) => v.mode === value)) chooseToolVariant(state, t, value); }
      else if (key.startsWith('setting.')) {
        const k = key.slice(8), c = settingControl(k);
        settings.set(k, c.numeric ? Number(value) : value, { persist: 'local' }); // as the setting's own row writes it (style-panel.js)
      }
      refreshRibbon();
    },
    run(action, ev) {
      if (ev.kind !== 'tap') return; // a hold is not a command here
      runAction(action, { state, notify });
      refreshRibbon(); // the ribbon shows what the action changed (the Lock button's pressed state, the lit tool)
    },
    icon(id) {
      const t = RIBBON_TOOLS.find((x) => ribbonToolId(x) === id);
      return t.lib ? appIcons.svg(t.lib, { size: TOOL_ICON_PX }) : iconMarkup(t.icon);
    },
    // the app's state may have changed: a tool switch, an undo step, a setting, the user's bar layout, the stage; the selection and Construction (X, the
    // canvas button) announce nothing, so after each pointer / key input as the ribbon re-syncs (tool-ribbon.js syncSoon)
    subscribe(onChange) {
      const soon = () => setTimeout(onChange, 0);
      const offs = [state.addToolListener(onChange), state.addHistoryListener(onChange), settings.subscribe(onChange), onRibbonLayoutChange(onChange), onStageChange(onChange)];
      document.addEventListener('pointerup', soon);
      document.addEventListener('keyup', soon);
      return () => { offs.forEach((off) => off()); document.removeEventListener('pointerup', soon); document.removeEventListener('keyup', soon); };
    },
    onLayoutChange() { if (canvas) updateViewBox(canvas, state.view); }, // a panel left the screen or came back: the canvas's box changed
  };
}

// ── the setting: nothing until the user turns it on ───────────────────────────────────────────────────────────────────

// the link's states in plain words (the client's onStatus; 'connecting' says nothing). TASK 1184: ONE notice per event. The client says two of them itself,
// through our notifier (mountPanelProfile's `toast`): a connect the user asked for ("Board connected" / "Took the board from X") and the board taken by
// another app ("X took the board"), so 'linked' and 'taken' have no text here (null); a link made by itself (a page load, after a lost link) is quiet, the
// connect button shows it. The rest the client does not say: lost, busy (only a quiet reconnect meets it: those never take), version, off.
// TASK 1184 (esp32-lab 7a1ed27): the client's controls are styled by its own stylesheet, every rule inside :where() (no weight), first in <head>. A host's
// reset of every button that comes later (SketchStudio's Tailwind preflight: border-width 0, padding 0, font-size 100%, line-height inherit) wins over
// it, and the button lost its outline and size there. Our plain CSS on its classes states the client's own values again (its --esp-* sizes), once for
// every host that mounts it.
const CONNECT_CSS = `
.esp-connect button { font-size: var(--esp-size); line-height: 1.2; padding: var(--esp-pad); border: 1px solid currentColor; border-radius: var(--esp-radius); }
.esp-connect[data-look="plain"] button { border-color: transparent; }`;
function injectConnectStyles() {
  if (document.getElementById('sk-esp-connect-styles')) return;
  const st = document.createElement('style');
  st.id = 'sk-esp-connect-styles';
  st.textContent = CONNECT_CSS;
  document.head.appendChild(st);
}

// the client's note kinds (its `toast(text, kind)`) as our notice levels, in one place; an unknown kind is 'info'
const TOAST_LEVEL = Object.freeze({ ok: 'success', info: 'info' });
const STATUS_TEXT = {
  linked: null,
  lost: (s) => ['warning', `ESP panel connection lost (${s.message}). Trying again.`],
  busy: (s) => ['warning', `The ESP panel is in use by another app: ${s.message}. It was not taken.`],
  taken: null,
  version: (s) => ['error', `The ESP panel cannot be used: ${s.message}.`],
  off: (s) => ['info', `ESP panel not connected${s.message ? ` (${s.message})` : ''}.`],
};

/**
 * mountEspPanelSetting({ hostId, state, ribbon, ribbonEl, canvas, settingsRow, notify, profiles, contexts }) → { destroy }
 *   Follows the ESP_PANEL setting. Off (the default): nothing else happens. On: the vendored client is imported, the profile mounted, the client's connect
 *   control (dot, words, one button) put under `settingsRow` (the setting's row: stylePanel.rowOf(ESP_PANEL_SETTING)), and the client's connectButton
 *   beside the footer's Settings gear (on a phone upright, in the drawer; clicking it opens the shared Board menu holding the link state/actions and the
 *   Board | Screen switches); turned on by the user's click, the board is asked for (link.connect: Bluetooth on https, Wi-Fi on http), else (a page load
 *   with it on) the last board is reconnected without asking. Off again: the link is closed, every panel is back on screen, the button and the control go.
 *   The link's states show as notices.
 *   contexts { declared, mount }: TASK 1182, a host's own panes on the board (Shaper's Prepare, esp-prepare.js, the website's). TASK 1183: `declared` ([{ id,
 *   panels }]) goes in the profile (their switches from the start); mount(link) → stop() is called once the profile is mounted (it pushes them by id while they
 *   show), stopped when it goes. None (the default): the Design panels only.
 */
export function mountEspPanelSetting({ hostId, state, ribbon = null, ribbonEl = null, canvas = null, settingsRow = null, notify = undefined, profiles = false, contexts = null, settings = SettingsManager }) {
  let link = null, bs = null, offStage = null, connectRow = null, buttons = [], loading = false, shown = null, stopContexts = null;
  const onStatus = (s) => {
    if (s.state === 'connecting') return;
    if (!(s.state in STATUS_TEXT) || s.state === shown) { // the same state again (a retry), or a problem that changes no state: the Log has it
      if (s.message) logDiagnostic('ui', 'ERR-ESP-01', `ESP panel: ${s.message}`, { state: s.state }, 'warn');
      return;
    }
    shown = s.state;
    const text = STATUS_TEXT[s.state];
    if (!text) return; // the client says it (its toast), or nothing (a quiet link)
    const [level, message] = text(s);
    showNotification(message, level);
  };
  async function start(asked) {
    if (link || loading) return;
    loading = true;
    let mod;
    try { mod = await import('./vendor/esp-panel/panelProfile.js'); }
    catch (e) {
      logDiagnostic('ui', 'ERR-ESP-02', `The ESP panel client could not be loaded: ${e.message}`, {}, 'error');
      showNotification('The ESP panel could not be started (see the Log).', 'error');
      return;
    } finally { loading = false; }
    if (link || !settings.get(ESP_PANEL_SETTING)) return; // turned off while it loaded
    // autoConnect: false: the ONE connect is ours, below. The setting is the user's on / off, and its click must ASK for the board (link.connect);
    // the client's own reconnect on mount would run beside that click's request. A page load with the setting on reconnects to the last board.
    // askText: a tap on a number's value on the board (its `edit`) is not taken up yet: the client would otherwise open the browser's prompt (no popups);
    // answering null leaves the value as it is (the board's - / + still set it). Typing it in the app's own value box is a later phase.
    link = mod.mountPanelProfile(designProfile({ hostId, ribbonEl, profiles, contexts: contexts ? contexts.declared : null }), designAdapter({ state, ribbon, canvas, notify, settings }),
      { storage: localStorage, onStatus, autoConnect: false, askText: () => Promise.resolve(null), toast: (text, kind) => showNotification(text, TOAST_LEVEL[kind] || 'info') }); // TASK 1184: the client's notes, our look
    // TASK 1184 / 1187 / 1189: the client's own connect controls and shared Board modes (boardSettings, declared once here for hosts with the board profile):
    // the full connectControl under the setting's row; the compact connectButton beside the footer's Settings gear (desktop, phone sideways) and in the drawer
    // (phone upright: the footer hides its item there), which opens the shared Board menu showing Mode (Tools [default], Tools + settings, Everything), the
    // BOARD_WINDOW_LAYOUT picture, page-by-page checkboxes, and BOOT/PWR actions (Undo / Redo); shown only while the board is on (hideWhenAway).
    injectConnectStyles();
    const onDesign = () => shownStage() === DESIGN_STAGE;
    const onPrep = () => !!contexts && shownStage() === PREPARE_STAGE;
    const onBoardStage = () => onDesign() || onPrep();
    const layoutNow = () => {
      const stageLayout = onDesign() ? BOARD_WINDOW_LAYOUT.design : onPrep() ? BOARD_WINDOW_LAYOUT.prepare : null;
      return stageLayout ? stageLayout[innerWidth < 640 ? 'phone' : 'wide'] : null;
    };
    const runKeyAction = (action) => () => { runAction(action, { state, notify }); if (ribbon) ribbon.refresh(); };
    bs = link.boardSettings(null, {
      types: [
        { id: 'tools', kind: 'toolbar', label: 'Tools', panels: ['tools', 'add'], when: onBoardStage, site: () => layoutNow()?.tools ?? null },
        { id: 'settings', kind: 'settings', label: 'Tool options', panels: ['options', 'card.*'], when: onBoardStage, onScreen: false, site: () => layoutNow()?.settings ?? null },
        ...(contexts ? [{ id: 'steps', kind: 'steps', label: 'Operations', panels: ['ops'], when: onPrep, site: () => layoutNow()?.steps ?? null }] : []),
        { id: 'quick', kind: 'quick', panels: ['quick'], when: onDesign, onScreen: false, site: null },
      ],
      window: () => {
        const l = layoutNow();
        return { shape: l ? l.shape : (innerWidth < 640 ? 'phone' : 'wide'), parts: l ? l.parts : [] };
      },
      modes: [
        { id: 'tools', label: 'Tools', board: ['tools'], offSite: ['tools'] },
        { id: 'toolsettings', label: 'Tools + settings', board: ['tools', 'settings'], offSite: ['tools'] },
        { id: 'all', label: 'Everything', board: ['tools', 'settings', 'steps', 'quick'], offSite: ['tools', 'steps'] },
      ],
      default: 'tools',
      actions: [
        { id: 'undo', label: 'Undo', run: runKeyAction('edit.undo') },
        { id: 'redo', label: 'Redo', run: runKeyAction('edit.redo') },
      ],
      onChange() {},
    });
    offStage = onStageChange(() => { if (bs) bs.redraw(); });
    connectRow = settingsRow ? link.connectControl(settingsRow) : null;
    for (const [place, look, where] of [[placeBesideSettings, 'outline', 'the footer Settings gear'], [placeInDrawer, 'plain', 'the drawer']]) {
      const handle = link.connectButton(null, { size: look === 'plain' ? 'medium' : 'small', look, hideWhenAway: true });
      const placed = place(handle.element);
      if (!placed) logDiagnostic('ui', 'ERR-ESP-03', `The ESP panel connect button has no place: this page has no ${where}`, { hostId }, 'error');
      buttons.push({ handle, placed });
    }
    if (contexts) stopContexts = contexts.mount(link);
    if (asked) link.connect({ via: 'auto' }); else link.autoConnect();
  }
  function stop() {
    if (!link) return;
    if (offStage) offStage();
    if (bs) bs.destroy();
    if (connectRow) connectRow.remove();
    for (const { handle, placed } of buttons) { handle.remove(); if (placed) placed.remove(); }
    if (stopContexts) stopContexts();
    link.destroy(); // closes the link: every panel is back on screen
    link = null; bs = null; offStage = null; connectRow = null; buttons = []; shown = null; stopContexts = null;
  }
  const follow = (key, value, all, meta) => {
    if (key !== null && key !== ESP_PANEL_SETTING) return;
    const on = !!settings.get(ESP_PANEL_SETTING);
    if (on && !link) start(key === ESP_PANEL_SETTING && meta && meta.source === 'local'); // the user's click on the row: ask for the board
    else if (!on && link) stop();
  };
  const unsub = settings.subscribe(follow);
  if (settings.get(ESP_PANEL_SETTING)) start(false);
  return { destroy() { unsub(); stop(); } };
}
