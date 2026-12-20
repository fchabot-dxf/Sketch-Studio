// Shaper Prepare — the cut-settings card (SP1f cut-TYPE; SP1g depth/offset/bit rows; U3a units).
// Pure view: it reflects the selected target's cut record (values stored in BASE mm) and emits picks/edits via
// callbacks. Cut params parse/format through #core/units.js per the document unit, and RE-LABEL when DOC_UNIT changes.
// Cut data + gating live in shaper.js; the live records live in prepare-view.js (CUT_PLAN).

import { cutTypeById, cutTypeHasParam, cutTypeShowsParam, cutTypeHasField, OFFSET_PRESETS, CLEARING_CHOICES, SCULPTED_ON, sculptedOnOf, tabIconSvg } from './shaper.js'; // TASK 745: the Clearing choices
import { POCKET_CLEARING } from '#core/pocket-clearing.js'; // TASK 745: the programmed pocket's defaults
import { CLEARING_REFUSED, pocketToolDia } from './cut-plan.js'; // TASK 852d: V-bit pocket tip width
import { STEP_DEPTH, STEP_RESOLUTION, ROUGH_BOUNDARY, CONTOUR_WALLS, CONTOUR_WALL_SIDES, boundaryOf, boundaryCalcOffset, hasLevels, CONTOUR_LEFTOVER, contourLeftover, adaptiveHeights, contourMinStep, restMachining, restIgnoreOf } from '#core/stepped-cut.js'; // TASK 810: Roughing's machining boundary; a Contour's walls
import { SUPPORTS, supportShapeOf, supportsOf, supportSizeDefault, supportSpacingDefault } from '#core/supports.js'; // TASK 1122: a Roughing's supports
import { HOLD_PART, holdDefaults, tabsHaveThickness } from '#core/hold-part.js'; // TASK 742: the Hold part choice and its defaults; TASK 775: an On line cut's tabs have no thickness
import SettingsManager, { docUnit, lengthText, isPrecisionKey } from '#core/settings-manager.js';
import { bindTabKeys } from './tab-keys.js'; // TASK 1118: the one tab-bar arrow-key handler
import { attachStepper } from './number-stepper.js';
import { parse as parseUnit, unitNumber } from '#core/units.js';
import { bindHint, setOffReason } from './hint.js'; // TASK 805: a row's label and its tooltip (the cursor tooltip is installed once by main.js)
import { hintLabel, hintText, choiceId } from './param-hints.js'; // TASK 770: THE table of every row's label and hint
import { bitOfRecord, bitOfCopy, bitCopyState, bitSummary, recordFieldsOf, bitPickFields, missingBit, NO_TOOL_WORDS, vbitTipWidth } from './tool-table.js'; // TASK 842: the Tool row picks from the user's tool table; TASK 1085: the copy's state; TASK 1104: a pick (bitPickFields); TASK 1111: the line under it (bitSummary unsaid), an operation without a bit (missingBit)
import { createTypeTabs, ownedTypes, tabToShow } from './bit-type-tabs.js'; // TASK 1148: the Tool dropdown's type tabs (the same bar as My bits)
import { bitProfileSvg } from './bit-profile.js'; // TASK 1129: THE drawing of a bit's profile
import { pocketScallop } from '#core/cutter-profile.js'; // TASK 852d: pocketScallop
import { mountDisclosure, CARET_SVG } from './disclosure.js'; // TASK 1080: the card folds to its title on a phone (one Prepare panel open at a time)

// TASK 455: each choice of a card menu (a clearing) carries its own icon (TASK 1129: a bit its drawn profile, bit-profile.js) (18x18 inner markup in currentColor); colours are CSS tokens. TASK 1105:
// the card has no cut type menu any more (owner: a type is chosen once, by the operations toolbar's button; the card's title names it)
const iconSvg = (t) => `<svg class="cut-ic" viewBox="0 0 18 18" aria-hidden="true">${(t && t.icon) || ''}</svg>`;

// TASK 715: the Step presets FOLLOW the document unit. VALUES are BASE mm; inches = imperial fractions, any metric unit = round mm.
const IN = 25.4;
const STEP_PRESETS = {
  in: [{ label: '1/32', value: IN / 32 }, { label: '1/16', value: IN / 16 }, { label: '1/8', value: IN / 8 }, { label: '1/4', value: IN / 4 }],
  mm: [{ label: '0.5', value: 0.5 }, { label: '1', value: 1 }, { label: '2', value: 2 }, { label: '3', value: 3 }],
};
const presetsFor = (table) => table[docUnit()] || table.mm;
// TASK 792: a Contour's FINE step presets (base mm values, the unit's own sizes as above)
const CONTOUR_STEP_PRESETS = {
  in: [{ label: '1/64', value: IN / 64 }, { label: '1/32', value: IN / 32 }, { label: '1/16', value: IN / 16 }, { label: '1/8', value: IN / 8 }],
  mm: [{ label: '0.1', value: 0.1 }, { label: '0.25', value: 0.25 }, { label: '0.5', value: 0.5 }, { label: '1', value: 1 }],
};
// TASK 717: the Resolution presets of adaptive stepping (the named maximum deviations, #core STEP_RESOLUTION; values base mm). A typed value = Custom.
const RESOLUTION_PRESETS = STEP_RESOLUTION.levels.map((l) => ({ label: l.label, value: l.mm }));
// TASK 1124: a relief Contour's Leftover presets (#core CONTOUR_LEFTOVER's levels; values base mm), labelled by their length in the document's unit (as the Step depth's:
// the names Fine / Medium / Coarse did not fit the row's buttons, task 889's no-clipped-choice rule); the Operations row names them. A typed value = Custom.
const leftoverPresets = () => CONTOUR_LEFTOVER.levels.map((l) => ({ label: lengthText(l.mm, { show: 'field', fractions: false }), value: l.mm }));
// TASK 730: each stepped field DECLARES its − / + step (in the DOCUMENT unit, per family; number-stepper.js holds the one press / hold / snap code) and min (BASE mm).
// min: the depth may reach 0 (as typing allows); a bit / step / resolution is a size (positive: any value above 0, never 0); the offset has no min (negative = the other side, as today).
export const STEPPERS = { // TASK 1182: exported: the ESP Panel board's steppers step by the same specs (esp-prepare.js)
  cutDepth:      { step: { mm: 0.5, in: 1 / 32 }, min: 0 },
  cutOffset:     { step: { mm: 0.25, in: 1 / 64 } },
  stepDepth:     { step: { mm: 0.5, in: 1 / 32 }, positive: true },
  stepDeviation: { step: { mm: 0.05, in: 0.002 }, positive: true },
  leftover:      { step: { mm: 0.05, in: 0.002 }, min: CONTOUR_LEFTOVER.minMm }, // TASK 1124: never finer than a relief's levels are sliced
  minimumStep:   { step: { mm: 0.05, in: 1 / 128 }, min: 0 },
  restIgnore:    { step: { mm: 0.05, in: 0.002 }, min: 0 }, // TASK 1154: rest machining's Ignore stock less than // TASK 1154: Adaptive heights' Minimum step (0 = as fine as the file writes a depth)
  // TASK 742: Hold part: a tab's width / a tab's or skin's thickness are sizes (positive); the count is a plain number (its unit family ignored: 1 in both)
  tabWidth:      { step: { mm: 1, in: 1 / 16 }, positive: true },
  holdThickness: { step: { mm: 0.5, in: 1 / 64 }, positive: true },
  tabCount:      { step: { mm: 1, in: 1 }, positive: true },
  // TASK 745: the programmed pocket: the stepover is a percentage of the bit (its unit family ignored), the allowance a length that may be 0, the raster angle
  // degrees (0 to 180: a pass has no direction). TASK 750: no step-downs here (the Origin's Pass Depth / AutoPass)
  stepover:      { step: { mm: 5, in: 5 }, min: POCKET_CLEARING.stepoverPct.min, max: POCKET_CLEARING.stepoverPct.max },
  boundaryOffset: { step: { mm: 0.25, in: 1 / 64 } }, // TASK 810: Roughing's boundary offset (signed: no min, as the cut offset)
  topDepth:      { step: { mm: 0.5, in: 1 / 32 }, min: 0 }, // TASK 810: the Heights (depths below the surface; 0 = the surface)
  // TASK 1154: Stock to leave: the sides signed (a negative value cuts into the walls: no min, as the offset), the floor a length that may be 0
  stockSides:    { step: { mm: 0.1, in: 1 / 128 } },
  stockFloor:    { step: { mm: 0.1, in: 1 / 128 }, min: 0 },
  // TASK 1122: a Roughing's supports: the sizes and the spacing are sizes (positive); the grid position is signed (no min, as the offset)
  columnDia:       { step: { mm: 1, in: 1 / 16 }, positive: true },
  ribWidth:        { step: { mm: 1, in: 1 / 16 }, positive: true },
  supportSpacingX: { step: { mm: 5, in: 1 / 4 }, positive: true },
  supportSpacingY: { step: { mm: 5, in: 1 / 4 }, positive: true },
  supportX:        { step: { mm: 1, in: 1 / 16 } },
  supportY:        { step: { mm: 1, in: 1 / 16 } },
};
const CLEARING_CHOICE = (id) => CLEARING_CHOICES.find((c) => c.id === id) || CLEARING_CHOICES[0];
// TASK 742: the Hold part choice (#core HOLD_PART.modes: Off | Tabs | Onion skin) and the count's Auto, as preset buttons (the ONE preset widget)
const HOLD_PRESETS = HOLD_PART.modes.map((m) => ({ hint: choiceId('holdPart', m.id), label: hintLabel(choiceId('holdPart', m.id)), value: m.id }));
export const COUNT_PRESETS = [{ label: 'Auto', value: 'auto' }]; // TASK 1182: exported (the board's Auto)
// TASK 1122: a Roughing's Supports (#core SUPPORTS.shapes: Off | Columns | Lines), the ribs' Direction, the supports' own file (Off | On), as preset buttons (the ONE preset widget)
const SUPPORT_PRESETS = SUPPORTS.shapes.map((m) => ({ hint: choiceId('supports', m.id), label: hintLabel(choiceId('supports', m.id)), value: m.id }));
const SUPPORT_DIR_PRESETS = SUPPORTS.dirs.map((d) => ({ hint: choiceId('supportDir', d.id), label: hintLabel(choiceId('supportDir', d.id)), value: d.id }));
const SUPPORT_FILE_PRESETS = [{ hint: choiceId('supportFile', 'off'), label: hintLabel(choiceId('supportFile', 'off')), value: false }, { hint: choiceId('supportFile', 'on'), label: hintLabel(choiceId('supportFile', 'on')), value: true }];
// the "Cut off" row's two shortcuts: every support by hand / with the Shaper (the record's supportBy; each support's own choice is cleared)
const SUPPORT_BY_PRESETS = [{ hint: 'supportAllHand', label: hintLabel('supportAllHand'), value: 'hand' }, { hint: 'supportAllShaper', label: hintLabel('supportAllShaper'), value: 'shaper' }];
// TASK 810: Roughing's Boundary (#core ROUGH_BOUNDARY.kinds; the Stock greyed, with its reason as its tooltip, while the design has none). TASK 1153: no Layout, Order or Tool rule rows
export const boundaryPresets = (hasStock) => ROUGH_BOUNDARY.kinds.map((k) => (k.id === 'stock' && !hasStock
  ? { hint: 'boundaryNoStock', label: hintLabel('boundaryNoStock'), value: k.id, disabled: true }
  : { hint: choiceId('boundary', k.id), label: hintLabel(choiceId('boundary', k.id)), value: k.id }));
const WALLS_PRESETS = CONTOUR_WALLS.choices.map((w) => ({ hint: choiceId('walls', w.id), label: hintLabel(choiceId('walls', w.id)), value: w.id })); // TASK 810: a Contour's which walls
// TASK S2 (owner turn 2713): a Contour's own WALL SIDE (#core levelsCutAs `wallSide`), where its shape's model does not say it (a drawn shape)
const WALL_SIDE_PRESETS = CONTOUR_WALL_SIDES.map((w) => ({ hint: choiceId('wallSide', w.id), label: hintLabel(choiceId('wallSide', w.id)), value: w.id }));
const wallSideOf = (rec) => (rec && CONTOUR_WALL_SIDES.some((w) => w.id === rec.wallSide) ? rec.wallSide : 'inside'); // the side in effect (none stored = Inside); TASK 1075: + On line
// TASK 898 (owner turn 3703): the Stock's Sculpted parts sit on (shaper.js SCULPTED_ON: Floor | Top), as preset buttons (the ONE preset widget)
const SCULPTED_PRESETS = SCULPTED_ON.choices.map((c) => ({ hint: choiceId('sculptedOn', c.id), label: hintLabel(choiceId('sculptedOn', c.id)), value: c.id }));
/** TASK 1182: each choice row's choices by row (the card's preset buttons, above; the ESP Panel board's selects: esp-prepare.js). The Boundary's: boundaryPresets(hasStock). */
export const CARD_CHOICES = Object.freeze({ holdPart: HOLD_PRESETS, supports: SUPPORT_PRESETS, supportDir: SUPPORT_DIR_PRESETS, supportFile: SUPPORT_FILE_PRESETS,
  supportBy: SUPPORT_BY_PRESETS, walls: WALLS_PRESETS, wallSide: WALL_SIDE_PRESETS, sculptedOn: SCULPTED_PRESETS });
/** TASK 1183: the Clearing choices of the card `current` (cardCurrent), each with `why`: the reason it is refused (the Morphed spiral a pocket with islands / a neck
 *  cannot take: cut-plan.js CLEARING_REFUSED), else null. The card's dropdown greys a refused one with its reason; the ESP Panel board greys it (esp-prepare.js). */
export function clearingChoices(current) {
  const info = typeof current.clearingInfo === 'function' ? current.clearingInfo() : current.clearingInfo;
  return CLEARING_CHOICES.map((c) => ({ ...c, why: c.id === 'morphed' && info && info.morphed ? (CLEARING_REFUSED[info.morphed] || info.morphed) : null }));
}
// TASK 810 (owner turns 2657-2658): the ROUGHING and CONTOUR cards are organised in TABS, as Fusion CAM's operation dialogs: the ONE table of which row lives in which tab
// (a row is its data-row or data-param). Each tab is a FIXED panel: the rows area keeps the height of the tallest tab (applyTabs), so switching tabs moves nothing outside
// the card; a tab none of whose rows shows on this card is not offered. TASK 1107 (owner 2026-12-03: "dont other ops could use tabs too?" -> "Ok"): EVERY operation
// card is tabbed by this table (Fusion's placement: the bit = Tool; the offset, boundary, walls and the hold-part rows = Geometry (Fusion puts Tabs there); the depth rows =
// Heights (the Stock's Sculpted parts sit on: where the part's depths start); the clearing pattern, stepover, allowances, Loop, raster angle, steps and Split into files =
// Passes); a card that would offer ONE tab shows no tab bar (its rows as one panel: the Stock).
// TASK 1131 (owner 2026-12-06: "Tabs should have icons instead of labels, look in ddcs, I have them"): each tab declares its ICON (shaper.js TAB_ICON_BODIES: the owner's DDCS
// drawings); the bar is ICONS ONLY, every tab the same width; a tab's name is its aria-label, and its tooltip (its hint, param-hints.js) starts with the name.
export const CARD_TABS = [
  { id: 'tool', hint: 'tabTool', icon: 'tool', rows: ['bit'] }, // TASK 842: the bit, picked from the tool table; TASK 1111: no Custom diameter / shape rows
  { id: 'geometry', hint: 'tabGeometry', icon: 'geometry', rows: ['boundary', 'boundaryShape', 'boundaryOffset', 'walls', 'wallSide', 'holdPart', 'tabCount', 'tabWidth', 'holdThickness', 'cutOffset'] }, // TASK S2: a Contour's Wall side; TASK 1107: Hold part (Off / Tabs / Onion skin) and its rows; TASK 1122: a Roughing's Supports and their rows, beside Hold part
  { id: 'supports', hint: 'tabSupports', icon: 'supports', rows: ['supports', 'columnDia', 'ribWidth', 'supportDir', 'supportSpacingX', 'supportSpacingY', 'supportX', 'supportY', 'supportBy', 'supportsReset'] }, // TASK 1131 (owner 2026-12-06: "I think support should be its own tab"): a Roughing's Supports rows (TASK 1122), out of Geometry; their own file stays on Passes
  { id: 'heights', hint: 'tabHeights', icon: 'heights', rows: ['cutDepth', 'sculptedOn', 'topDepth'] }, // TASK S2 (owner turn 2740): 810's Bottom row is gone: the Depth is the one depth; TASK 1107: the Stock's Sculpted parts sit on
  { id: 'passes', hint: 'tabPasses', icon: 'passes', rows: ['stepDepth', 'stockSides', 'stockFloor', 'clearing', 'stepover', 'loop', 'adaptiveSteps', 'stepDeviation', 'adaptiveHeights', 'minimumStep', 'leftover', 'splitFiles', 'supportFile', 'restMachining', 'restIgnore'] }, // step depth at the top + stock to leave in Passes for all ops
];
// TASK 1182: each tab's rows are listed in the card's own row order (the order its rows are drawn in: the template below), so the ESP Panel board's page of a tab
// (esp-prepare.js) lists them as the card does (tests/esp-prepare-1182-live.test.js compares the two)
const TAB_OF_ROW = new Map(CARD_TABS.flatMap((t) => t.rows.map((r) => [r, t.id])));
const levelsType = (cutType) => Boolean(cutType && cutTypeById(cutType) && cutTypeById(cutType).levelsOp); // Roughing, Contour (their Depth From model, their Heights rows)

// a field's text: lengthText (the one length-format decider: Length precision, default 3, trailing zeros dropped unless TRAILING_ZEROS, or an inch fraction); the unit is beside it
const fieldText = (baseMM) => lengthText(baseMM, { show: 'field' });
const toDocNum = (baseMM) => unitNumber(baseMM, docUnit());  // BASE mm → doc-unit number
const isUnset = (v) => v === 'unset' || v == null;

// TASK 817: the Preview button's icon per state (16 px, currentColor): refresh (idle, stale), a turning arc (busy: CSS .cut-preview[data-state="busy"]), a check (fresh)
const PREVIEW_REFRESH = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M13.2 1.8v3.4H9.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PREVIEW_ICONS = Object.freeze({
  idle: PREVIEW_REFRESH, stale: PREVIEW_REFRESH,
  busy: '<svg class="cut-spin" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-opacity="0.3" stroke-width="1.8"/><path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  fresh: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
});
// ── TASK 1182: what the card shows, as functions of what it holds (`current`, cardCurrent below), declared once: the card draws it, and the ESP Panel board's card
// (esp-prepare.js) shows the same rows, values and steps from it ──
const NO_CARD = () => ({ mode: null, kind: null, cutType: null, cutDepth: 'unset', cutOffset: 0, toolDia: null, cutterShape: 'endmill', cutterAngle: 90, stepDepth: null, adaptiveSteps: false, stepDeviation: null, holdPart: 'off', tabCount: 'auto', tabWidth: null, holdThickness: null, hold: null, clearing: 'freehand', stepover: null, loop: false, clearingInfo: null, boundaryCtx: { hasStock: false, picking: false }, record: null });
/** What the card holds for a card model (prepare-stage.js cardModel; null: no card): values in BASE mm. */
export function cardCurrent(model) {
  if (!model) return NO_CARD();
  const rec = model.record || {};
  return { kind: model.kind, cutType: rec.cutType || null, cutDepth: rec.cutDepth, cutOffset: rec.cutOffset, toolDia: rec.toolDia, cutterShape: rec.cutterShape || 'endmill', cutterAngle: rec.cutterAngle || 90, stepDepth: rec.stepDepth, adaptiveSteps: rec.adaptiveSteps === true, stepDeviation: rec.stepDeviation, holdPart: rec.holdPart || 'off', tabCount: rec.tabCount ?? 'auto', tabWidth: rec.tabWidth, holdThickness: rec.holdThickness, hold: model.hold || null,
    clearing: rec.clearing || 'freehand', stepover: rec.stepover ?? null, loop: rec.loop === true, clearingInfo: model.clearing || null, clearingSum: model.clearingSum || null, // TASK 745 / 852d (TASK 1153: no Raster angle row)
    mode: model.mode || null, // TASK S2: 'op' (an open operation; TASK S3: the selection-only 'shape' card is gone)
    wallSideFree: model.wallSideFree === true, // TASK S2: a Contour's Wall side applies (a shape whose model does not say it)
    depthFromModel: model.depthFromModel !== false, // TASK S2: a Roughing's / Contour's Depth from the model, or typed (the cut stops there)
    levels: model.levels === true || hasLevels(rec), // TASK 809: the operation cuts a part's levels (its Smoothing row; a Contour's are its part's: model.levels)
    boundaryCtx: { hasStock: Boolean(model.boundary && model.boundary.hasStock), picking: Boolean(model.boundary && model.boundary.picking) }, // TASK 810: does the design have a Stock; is a boundary Pick on
    partDepth: Number(model.partDepth) > 0 ? Number(model.partDepth) : null, // TASK 810: the part's depth (the Bottom's default; a Contour's is its part's)
    walls: model.walls || null, // TASK 810: a Contour's walls { shown, value (in effect), defaultId }
    supportBy: model.supportBy || null, // TASK 1122: the open Roughing's supports by kind ({ hand, shaper } counts: the Cut off shortcut in effect)
    supportEdited: Number(model.supportEdited) || 0, // TASK 1122: how many of its supports are moved or removed (TASK 1125: none has a size of its own)
    record: rec };
}
// TASK 1122: what each support row shows: the spec's value (#core/supports.js supportsOf: unset = the declared default), Off: the document unit's defaults
const supportSpecOf = (current) => supportsOf({ ...(current.record || {}), supports: supportShapeOf(current.record) || 'columns' });
const SUPPORT_FIELD_BASE = {
  columnDia: (current) => (Number(current.record && current.record.columnDia) > 0 ? Number(current.record.columnDia) : supportSizeDefault(docUnit())),
  ribWidth: (current) => (Number(current.record && current.record.ribWidth) > 0 ? Number(current.record.ribWidth) : supportSizeDefault(docUnit())),
  supportSpacingX: (current) => (Number(current.record && current.record.supportSpacingX) > 0 ? Number(current.record.supportSpacingX) : supportSpacingDefault(docUnit(), current.record)),
  supportSpacingY: (current) => (Number(current.record && current.record.supportSpacingY) > 0 ? Number(current.record.supportSpacingY) : supportSpacingDefault(docUnit(), current.record)),
  supportX: (current) => supportSpecOf(current).x,
  supportY: (current) => supportSpecOf(current).y,
};
const boundaryOffsetBaseOf = (current) => { const b = boundaryOf(current.record); return b.offset != null ? b.offset : boundaryCalcOffset({ ...(current.record || {}), levelsOp: 'roughing' }); }; // TASK 810
/** A stepped field's value in BASE mm (its unset value: the default the card shows). */
function fieldBaseOf(current, field) {
  return field === 'cutOffset' ? Number(current.cutOffset) || 0
    : field === 'stepDepth' ? (Number(current.stepDepth) > 0 ? Number(current.stepDepth) : STEP_DEPTH.defaultMm)
    : field === 'tabWidth' ? (Number(current.tabWidth) > 0 ? Number(current.tabWidth) : holdDefaults(docUnit()).tabWidth)
    : field === 'holdThickness' ? (Number(current.holdThickness) > 0 ? Number(current.holdThickness) : holdDefaults(docUnit()).thickness)
    : field === 'stockSides' ? Number(current.record && current.record.stockSides) || 0 // TASK 1154: unset = none
    : field === 'stockFloor' ? Math.max(0, Number(current.record && current.record.stockFloor) || 0)
    : field === 'minimumStep' ? contourMinStep(current.record) // TASK 1154: unset = calculated (a quarter of the Step depth)
    : field === 'restIgnore' ? restIgnoreOf({ ...(current.record || {}), levelsOp: (cutTypeById(current.cutType) || {}).levelsOp }) // TASK 1154: unset = calculated (the record the card holds: its own bits; the calculated value of the operations above is the derivation's)
    : field === 'boundaryOffset' ? boundaryOffsetBaseOf(current) // TASK 810: unset = the calculated offset
    : field === 'topDepth' ? (Number(current.record && current.record.topDepth) > 0 ? Number(current.record.topDepth) : 0) // TASK 810: unset = the surface
    : SUPPORT_FIELD_BASE[field] ? SUPPORT_FIELD_BASE[field](current) // TASK 1122: a support number (its spec's value: unset = the declared default)
    : field === 'leftover' ? contourLeftover(current.record) // TASK 1124: unset = the default
    : (Number(current.stepDeviation) > 0 ? Number(current.stepDeviation) : STEP_RESOLUTION.defaultMm);
}
// TASK 822: the count the row shows: the shape's dragged tabs fix it (their number, not Auto), else the record's number, else null (Auto)
const tabCountShownOf = (current) => (current.record && Array.isArray(current.record.tabsAt) && current.record.tabsAt.length ? current.record.tabsAt.length : Number(current.tabCount) >= 1 ? Math.floor(Number(current.tabCount)) : null);
/** A stepped field's stepper (number-stepper.js): { spec, unit (the stepping unit: the document's, or 'mm' for a count / percentage: its family ignored), toDoc(baseMm),
 *  read() (its exact value in the stepping unit, null = unset), value(stepped) (what onSetField stores) }. */
export function cardStepper(current, field) {
  if (field === 'tabCount') return { spec: STEPPERS.tabCount, unit: 'mm', toDoc: (n) => n, value: (n) => Math.max(1, Math.round(n)), // the count is a number, not a length; from Auto it steps from the count Auto gave (the derivation's, model.hold)
    read: () => (tabCountShownOf(current) ?? (current.hold && current.hold.requested >= 1 ? current.hold.requested : null)) };
  if (field === 'stepover') return { spec: STEPPERS.stepover, unit: 'mm', toDoc: (n) => n, value: (n) => n, // a percentage (its unit family ignored)
    read: () => (Number.isFinite(Number(current.stepover)) && current.stepover !== null ? Number(current.stepover) : POCKET_CLEARING.stepoverPct.default) };
  return { spec: STEPPERS[field], unit: docUnit(), toDoc: toDocNum, value: (n) => parseUnit(String(n), docUnit()), // a doc-unit number -> base mm
    read: () => (field === 'cutDepth' ? (isUnset(current.cutDepth) ? null : toDocNum(Number(current.cutDepth))) : toDocNum(fieldBaseOf(current, field))) }; // the record's exact value (never the rounded text)
}
/**
 * cardRows(current) -> { rows, values, f }: TASK 813's row states of the card (rows[name]: false = no such row on this card; true = shown; a string = shown in its place,
 * greyed and inert, the string its reason), the value each choice / check row shows (values[name]), and the facts they come from (f).
 */
export function cardRows(current) {
  const rec = current.record;
  const curDecl = current.cutType ? cutTypeById(current.cutType) : null;
  const declares = (p) => Boolean(curDecl && (curDecl.params || []).includes(p));
  const partLevels = Boolean(rec && Array.isArray(rec.levels) && rec.levels.length); // TASK 792: a part with levels: Roughing steps every Step depth (adaptive stepping reads a slope's rings)
  // TASK 1153 (d): Adaptive stepping and its Resolution only where they act: a sloped region (a Fusion slope's rings; not a drawn shape, not a part with levels)
  const sloped = Boolean(rec && rec.slope) && !partLevels;
  const adaptive = declares('adaptiveSteps') && sloped && current.adaptiveSteps === true; // TASK 717: the Resolution row replaces the Step depth row
  // TASK 1124: a relief Contour: Adaptive heights (717's row pattern, TASK 813: the row it does not use stays in place, greyed): on, its Leftover ("Ridge between passes",
  // TASK 1153) sets its heights and fill rings and the Step depth is greyed; off, the Step depth as before and the Leftover greyed. Any other Contour: neither row
  // (TASK 1153: the owner keeps the checkbox: item 2g's "always Adaptive heights" was cancelled)
  const isContour = current.cutType === 'contour';
  const reliefContour = declares('adaptiveHeights') && Boolean(current.levels), heightsOn = reliefContour && adaptiveHeights(rec);
  const restRows = declares('restMachining') && (isContour ? Boolean(current.levels) : partLevels); // TASK 1154: a relief Contour's / Roughing's rest machining
  const restOn = restRows && restMachining(rec); // its Ignore row greyed while it is off (TASK 813)
  const splitRows = declares('splitFiles') && (isContour ? Boolean(current.levels) : partLevels); // TASK 1164: relief Roughing & Contour
  // TASK 742: Hold part, for a type that declares it (a plain Outside / Inside): the choice, then the Tabs rows (count, width, thickness) or the Onion skin row (thickness)
  const hold = declares('holdPart') ? (current.holdPart === 'tabs' || current.holdPart === 'skin' ? current.holdPart : 'off') : null;
  const tabsOnly = hold === 'tabs' || 'Choose Tabs in Hold part to set this.'; // TASK 813: the rows of a Hold part choice stay in place, greyed, while it does not use them
  // TASK 1122: a Roughing's Supports (a part with levels, as its Layout): the choice, then its rows in place, greyed while they do not apply (TASK 813)
  const supportRows = declares('supports') && partLevels;
  const sShape = supportShapeOf(rec), sp = supportSpecOf(current);
  const onlyOn = sShape ? true : 'Choose Columns or Lines in Supports to set this.';
  const forShape = (shape, why) => (!sShape ? onlyOn : sShape === shape ? true : why);
  const edits = current.supportBy || null; // the open Roughing's supports by kind (the canvas's: { hand, shaper } counts), null: not known
  // TASK 745: the Clearing choice of a type that declares it (the plain Pocket), then the rows of a computed pattern (TASK 1153 (e): no Raster angle row: Auto)
  const clearing = declares('clearing') ? (CLEARING_CHOICES.some((c) => c.id === current.clearing) ? current.clearing : 'freehand') : null;
  const computed = Boolean(clearing) && clearing !== 'freehand';
  const patternOnly = computed || 'Freehand has no passes: choose Spiral or Raster in Clearing to set this.'; // TASK 813: Freehand has no passes: greyed while it is chosen
  // TASK 810: Roughing's machining boundary (a part with levels): Boundary, the picked Shape (with Shape), Clear around part (TASK 1153 (b): its Tool row is gone)
  const b = boundaryOf(rec), boundaryRows = declares('boundary') && partLevels;
  const heights = levelsType(current.cutType); // TASK 810: the Heights of a Roughing / Contour (any part)
  // TASK 810: a Contour's which walls, where its part's walls come from levels or slope rings (a drawn region's Contour is its one wall); the choice in effect shown
  const wallsRow = isContour && Boolean(current.walls && current.walls.shown);
  const hasBit = cutTypeHasParam(current.cutType, 'toolDia'); // TASK 842: the Tool row (a type with a bit)
  const rows = {
    // TASK 450b: the params this cut type declares (Guide: none; On line: no Offset); TASK 1154: less the type's noRows (a Roughing's / Contour's Offset: Stock to leave)
    cutDepth: cutTypeShowsParam(current.cutType, 'cutDepth'), cutOffset: cutTypeShowsParam(current.cutType, 'cutOffset'),
    adaptiveSteps: declares('adaptiveSteps') && sloped,
    adaptiveHeights: reliefContour,
    stepDepth: declares('stepDepth') ? !adaptive || 'Adaptive stepping sets the steps: set its Resolution instead.' : false, // TASK 1154: a relief Contour's Step depth is read with Adaptive heights on too (the widest spacing)
    minimumStep: reliefContour && heightsOn, // TASK 1154: only with Adaptive heights on
    restMachining: restRows,
    restIgnore: restRows ? restOn || `Turn ${hintLabel('restMachining')} on to set this.` : false,
    splitFiles: splitRows,
    leftover: reliefContour,
    stepDeviation: declares('stepDeviation') && sloped ? adaptive || 'Turn Adaptive stepping on to set its Resolution.' : false,
    sculptedOn: declares('sculptedOn'), // TASK 898: the Stock's Sculpted parts sit on
    holdPart: Boolean(hold),
    tabCount: hold ? tabsOnly : false,
    tabWidth: hold ? tabsOnly : false,
    holdThickness: !hold ? false : (hold === 'tabs' && tabsHaveThickness(current.cutType)) || hold === 'skin' || (hold === 'tabs' ? 'On a line the tabs are uncut gaps: they have no thickness.' : 'Choose Tabs or Onion skin in Hold part to set this.'), // TASK 775: an On line cut's tabs are uncut gaps (no thickness)
    supports: supportRows,
    columnDia: supportRows ? forShape('columns', 'Lines have a rib width: choose Columns in Supports to set this.') : false,
    ribWidth: supportRows ? forShape('lines', 'Columns have a diameter: choose Lines in Supports to set this.') : false,
    supportDir: supportRows ? forShape('lines', 'Only ribs have a direction: choose Lines in Supports to set this.') : false,
    supportSpacingX: supportRows ? (sShape === 'lines' && sp.dir === 'x' ? 'Ribs along X are spaced by Spacing Y.' : onlyOn) : false,
    supportSpacingY: supportRows ? (sShape === 'lines' && sp.dir === 'y' ? 'Ribs along Y are spaced by Spacing X.' : onlyOn) : false,
    supportX: supportRows ? onlyOn : false, supportY: supportRows ? onlyOn : false, supportBy: supportRows ? onlyOn : false, supportsReset: supportRows ? onlyOn : false,
    supportFile: supportRows ? onlyOn : false,
    clearing: Boolean(clearing),
    stepover: clearing ? patternOnly : false, loop: clearing ? patternOnly : false,
    stockSides: declares('stockSides'), stockFloor: declares('stockFloor'), // TASK 1154: a Roughing's / Contour's Stock to leave (TASK 1153 (e): a Pocket's Finish allowance is fixed: no row)
    boundary: boundaryRows, boundaryOffset: boundaryRows,
    boundaryShape: boundaryRows ? b.kind === 'shape' || 'Choose Shape in Boundary to pick a shape.' : false,
    topDepth: heights,
    walls: wallsRow,
    wallSide: isContour ? current.wallSideFree || 'Its shapes’ model says which side: a slope or the STL’s levels.' : false, // TASK S2 (owner turn 2713): greyed where the model of its shapes says the side
    bit: hasBit,
  };
  const values = {
    holdPart: hold, supports: sShape || 'off', supportDir: sp.dir, supportFile: sp.file, sculptedOn: sculptedOnOf(rec),
    supportBy: !edits ? sp.by : edits.shaper && !edits.hand ? 'shaper' : edits.hand && !edits.shaper ? 'hand' : null, // mixed: neither lit
    boundary: b.kind, walls: wallsRow ? current.walls.value : null, wallSide: wallSideOf(rec), clearing,
    loop: computed && current.loop === true, adaptiveSteps: adaptive, adaptiveHeights: heightsOn, restMachining: restOn,
  };
  return { rows, values, f: { declares, partLevels, sloped, adaptive, isContour, reliefContour, heightsOn, restOn, hold, sShape, sp, clearing, computed, b, heights, wallsRow, hasBit } };
}
/** What picking `bit` (a bit of My bits) writes into the operation the card holds: its copy (TASK 1104: a Roughing also takes the bit's step depth; TASK 1124: on a relief
 *  no deeper than RELIEF_ROUGH). The card's Tool menu and the board's bit picker. */
export const bitPickOf = (current, bit) => bitPickFields(bit, current.cutType, { relief: Boolean(current.levels) });
/** The hint (param-hints.js) naming a row on this card: its label's (TASK 472 / 770: a Stock's depth row is its Thickness; with Onion skin the thickness is the skin's). */
export function rowHint(current, row) {
  if (row === 'cutDepth') { const t = current.cutType ? cutTypeById(current.cutType) : null; return (t && t.depthParam) || 'cutDepth'; }
  if (row === 'holdThickness') return cardRows(current).f.hold === 'skin' ? 'skinThickness' : 'holdThickness';
  return { bit: 'toolBit', supportsReset: 'supportEdited' }[row] || row; // the template's data-hint where it is not the row's name
}

export function createCutPanel(hostEl, opts = {}) {
  if (!hostEl) return { update() {}, destroy() {} };
  const onSetField = opts.onSetField || (() => {});
  const onSetFields = opts.onSetFields || ((o) => { for (const [k, v] of Object.entries(o)) onSetField(k, v); }); // TASK 463: several fields = ONE undo step
  // TASK S2: the open operation's card (prepare-stage.js): OK, Cancel (TASK 1105: no Duplicate: the Operations list row's)
  const onOk = opts.onOk || (() => {});
  const onCancel = opts.onCancel || (() => {});
  const onPreview = opts.onPreview || (() => {}); // TASK 817: the open operation's Preview (its paths with the card's settings now, in the background)
  const onResetSupports = opts.onResetSupports || (() => {}); // TASK 1122: Reset supports (every support of the open Roughing back on its grid)
  const onPickBoundary = opts.onPickBoundary || (() => {}); // TASK 810: Roughing's boundary "Pick" (then a click on a closed shape in Prepare); pressed again while picking: cancel
  const getBits = opts.getBits || (() => []); // TASK 842: the user's tool table (tool-table.js loadBits), read each time the Tool menu opens or the card renders
  const onOpenToolTable = opts.onOpenToolTable || (() => {}); // TASK 842: the Tool menu's "Edit my bits..."
  const keepClear = opts.keepClear || []; // TASK 1100 (BUG-901): the panels beside the card's column that its menus never cover (prepare-stage.js: the Operations sheet)
  hostEl.innerHTML = '';

  const card = document.createElement('div');
  card.className = 'cut-card';
  card.hidden = true;
  card.innerHTML = `
    <div class="cut-card-title">Cut</div>
    <div class="cut-op-headrow" hidden><button type="button" class="cut-op-head"><span class="cut-op-title"></span>${CARET_SVG}</button></div><!-- TASK 1105: the title names the type; no Duplicate (the Operations list row's) -->
    <div class="cut-body"><!-- TASK 1080: all under the title (display: contents: laid out as the card's own rows); hidden while the card is folded (a phone) -->
    <div class="cut-tabs cut-tabs-icons" role="tablist" hidden></div>
    <div class="cut-rows">
      <div class="cut-row" data-param="cutDepth">
        <button type="button" class="cut-field-label" data-hint="cutDepth"></button>
        <div class="cut-stepper cut-box">
          <div class="cut-mid"><input type="text" class="cut-num cut-depth" inputmode="decimal" placeholder="unset"><span class="cut-unit">mm</span></div>
        </div>
      </div>
      <div class="cut-row" data-row="sculptedOn"><!-- TASK 898: the Stock's, under its Thickness -->
        <button type="button" class="cut-field-label" data-hint="sculptedOn"></button>
        <div class="cut-presets cut-sculpted-on"></div>
      </div>
      <div class="cut-row" data-row="topDepth">
        <button type="button" class="cut-field-label" data-hint="topDepth"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-top-depth" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-calc-bar"><span class="cut-calc-tag">surface</span><button type="button" class="cut-calc-reset" data-reset="topDepth" hidden>Reset to surface</button></div>
      </div>
      <div class="cut-row" data-row="stepDepth"><!-- Passes tab (owner ruling, task 1172): FIRST on Passes, then Stock to leave: sides, floor; the Passes rows' order is this HTML order -->
        <button type="button" class="cut-field-label" data-hint="stepDepth"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-step-depth" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-presets"></div>
      </div>
      <div class="cut-row" data-row="stockSides"><!-- TASK 1154: Stock to leave on the walls (signed), in Passes -->
        <button type="button" class="cut-field-label" data-hint="stockSides"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-stock-sides" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="stockFloor"><!-- TASK 1154: Stock to leave on the floors (>= 0), in Passes -->
        <button type="button" class="cut-field-label" data-hint="stockFloor"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-stock-floor" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="clearing">
        <button type="button" class="cut-field-label" data-hint="clearing"></button>
        <button type="button" class="cut-clear-trigger" aria-haspopup="listbox" aria-expanded="false">
          <span class="cut-clear-ic"></span><span class="cut-clear-cur"></span><svg class="cut-caret" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
      <div class="cut-row" data-row="stepover">
        <button type="button" class="cut-field-label" data-hint="stepover"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-stepover" inputmode="decimal">
          <span class="cut-unit-fixed">%</span>
        </div>
        <div class="cut-hint cut-stepover-len"></div>
      </div>
      <div class="cut-row" data-row="boundary">
        <button type="button" class="cut-field-label" data-hint="boundary"></button>
        <div class="cut-presets cut-boundary-kinds"></div>
      </div>
      <div class="cut-row" data-row="boundaryShape">
        <button type="button" class="cut-field-label" data-hint="boundaryShape"></button>
        <div class="cut-calc-bar"><span class="cut-calc-tag cut-boundary-state"></span><button type="button" class="cut-calc-reset cut-boundary-pick" data-hint="boundaryPick" aria-pressed="false"></button></div>
      </div>
      <div class="cut-row" data-row="boundaryOffset">
        <button type="button" class="cut-field-label" data-hint="boundaryOffset"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-boundary-offset" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-calc-bar"><span class="cut-calc-tag">calculated</span><button type="button" class="cut-calc-reset" data-reset="boundaryOffset" hidden>Reset to calculated</button></div>
      </div>
      <div class="cut-row" data-row="walls">
        <button type="button" class="cut-field-label" data-hint="walls"></button>
        <div class="cut-presets cut-walls"></div>
      </div>
      <div class="cut-row" data-row="wallSide">
        <button type="button" class="cut-field-label" data-hint="wallSide"></button>
        <div class="cut-presets cut-wall-side"></div>
      </div>
      <div class="cut-row" data-row="loop">
        <label class="cut-check"><input type="checkbox" class="cut-loop"><span data-hint="loop"></span></label>
      </div>
      <div class="cut-row" data-row="adaptiveSteps">
        <label class="cut-check"><input type="checkbox" class="cut-adaptive"><span data-hint="adaptiveSteps"></span></label>
      </div>
      <div class="cut-row" data-row="stepDeviation">
        <button type="button" class="cut-field-label" data-hint="stepDeviation"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-step-deviation" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-presets"></div>
      </div>
      <div class="cut-row" data-row="holdPart">
        <button type="button" class="cut-field-label" data-hint="holdPart"></button>
        <div class="cut-presets cut-hold-modes"></div>
      </div>
      <div class="cut-row" data-row="tabCount">
        <button type="button" class="cut-field-label" data-hint="tabCount"></button>
        <div class="cut-inline cut-box cut-count-box">
          <input type="text" class="cut-num cut-tab-count" inputmode="numeric" placeholder="Auto">
          <span class="cut-presets cut-in-box"></span>
        </div>
      </div>
      <div class="cut-row" data-row="tabWidth">
        <button type="button" class="cut-field-label" data-hint="tabWidth"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-tab-width" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="holdThickness">
        <button type="button" class="cut-field-label" data-hint="holdThickness"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-hold-thickness" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="supports"><!-- TASK 1122: a Roughing's supports (a part with levels) -->
        <button type="button" class="cut-field-label" data-hint="supports"></button>
        <div class="cut-presets cut-support-shapes"></div>
      </div>
      <div class="cut-row" data-row="columnDia">
        <button type="button" class="cut-field-label" data-hint="columnDia"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="columnDia" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="ribWidth">
        <button type="button" class="cut-field-label" data-hint="ribWidth"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="ribWidth" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="supportDir">
        <button type="button" class="cut-field-label" data-hint="supportDir"></button>
        <div class="cut-presets cut-support-dirs"></div>
      </div>
      <div class="cut-row" data-row="supportSpacingX">
        <button type="button" class="cut-field-label" data-hint="supportSpacingX"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="supportSpacingX" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="supportSpacingY">
        <button type="button" class="cut-field-label" data-hint="supportSpacingY"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="supportSpacingY" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="supportX">
        <button type="button" class="cut-field-label" data-hint="supportX"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="supportX" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="supportY">
        <button type="button" class="cut-field-label" data-hint="supportY"></button>
        <div class="cut-inline cut-box"><input type="text" class="cut-num cut-support-num" data-field="supportY" inputmode="decimal"><span class="cut-unit">mm</span></div>
      </div>
      <div class="cut-row" data-row="supportBy">
        <button type="button" class="cut-field-label" data-hint="supportBy"></button>
        <div class="cut-presets cut-support-by"></div>
      </div>
      <div class="cut-row" data-row="supportsReset">
        <button type="button" class="cut-field-label" data-hint="supportEdited"></button>
        <div class="cut-calc-bar"><span class="cut-calc-tag cut-supports-edited"></span><button type="button" class="cut-calc-reset cut-supports-reset" data-hint="supportsReset"></button></div>
      </div>
      <div class="cut-row" data-param="cutOffset">
        <button type="button" class="cut-field-label" data-hint="cutOffset"></button>
        <div class="cut-inline cut-box cut-offset-box">
          <button type="button" class="cut-flip" title="Flip offset direction" aria-label="Flip offset" aria-pressed="false"><svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path d="M2 4h9l-2.5-2.5M12 8H3l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <input type="text" class="cut-num cut-offset" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="bit"><!-- TASK 842: the bit, picked from the user's tool table; TASK 1111: the Tool row, My bits only (no Custom), then one muted line: what the bit's name does not say, or "Choose a tool" -->
        <button type="button" class="cut-field-label" data-hint="toolBit"></button>
        <button type="button" class="cut-bit-trigger" aria-haspopup="listbox" aria-expanded="false">
          <span class="cut-bit-ic"></span><span class="cut-bit-cur"></span><svg class="cut-caret" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="cut-bit-line" hidden></div>
        <div class="cut-bit-changed" hidden><span class="cut-bit-changed-text" data-hint="bitChanged"></span><button type="button" class="cut-bit-update" data-hint="bitUpdate"></button></div><!-- TASK 1085: its copy differs from the bit in My bits -->
        <div class="cut-hint cut-bit-note" role="note" hidden></div>
      </div>
      <div class="cut-row" data-row="adaptiveHeights"><!-- TASK 1124: a relief Contour's Adaptive heights (the 717 Adaptive stepping row's pattern: above the Step depth it greys); TASK 1153: kept (owner), on the Tool tab above the two rows it switches -->
        <label class="cut-check"><input type="checkbox" class="cut-adaptive-heights"><span data-hint="adaptiveHeights"></span></label>
      </div>
      <div class="cut-row" data-row="minimumStep"><!-- TASK 1154: Adaptive heights' Minimum step (shown only with it on; empty = calculated) -->
        <button type="button" class="cut-field-label" data-hint="minimumStep"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-minimum-step" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-calc-bar"><span class="cut-calc-tag">calculated</span><button type="button" class="cut-calc-reset" data-reset="minimumStep" hidden>Reset to calculated</button></div>
      </div>
      <div class="cut-row" data-row="leftover"><!-- TASK 1124: a relief Contour's accuracy (its step and fill rings) -->
        <button type="button" class="cut-field-label" data-hint="leftover"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-leftover" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-presets"></div>
      </div>
      <div class="cut-row" data-row="splitFiles"><!-- TASK 1164: simple Split into files on relief Roughing / Contour -->
        <button type="button" class="cut-field-label" data-hint="splitFiles"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-split-depth" inputmode="decimal" placeholder="one file">
          <span class="cut-unit">mm</span>
        </div>
      </div>
      <div class="cut-row" data-row="supportFile">
        <button type="button" class="cut-field-label" data-hint="supportFile"></button>
        <div class="cut-presets cut-support-file"></div>
      </div>
      <div class="cut-row" data-row="restMachining"><!-- TASK 1154: REST MACHINING (a relief Contour): only where the operations above it leave stock -->
        <label class="cut-check"><input type="checkbox" class="cut-rest"><span data-hint="restMachining"></span></label>
      </div>
      <div class="cut-row" data-row="restIgnore"><!-- TASK 1154: the stock thinner than this is left (empty = calculated) -->
        <button type="button" class="cut-field-label" data-hint="restIgnore"></button>
        <div class="cut-inline cut-box">
          <input type="text" class="cut-num cut-rest-ignore" inputmode="decimal">
          <span class="cut-unit">mm</span>
        </div>
        <div class="cut-calc-bar"><span class="cut-calc-tag">calculated</span><button type="button" class="cut-calc-reset" data-reset="restIgnore" hidden>Reset to calculated</button></div>
      </div>
      <div class="cut-rows-more" hidden><span class="cut-more-btn" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div><!-- TASK 1130: rows continue below the fold: a fade + chevron, at the rows' foot (not a button: it would cover the stepper of a row at the fold) -->
    </div>
    <div class="cut-actions" hidden><button type="button" class="cut-preview" data-hint="opPreview"></button><button type="button" class="cut-cancel" data-hint="opCancel"></button><button type="button" class="cut-ok" data-hint="opOk"></button></div>
    </div>
    <div class="cut-pop cut-offset-pop" hidden></div>
    <div class="cut-pop cut-clear-pop" role="listbox" hidden></div>
    <div class="cut-pop cut-bit-pop" role="listbox" hidden></div>`;
  hostEl.appendChild(card);

  const $ = (sel) => card.querySelector(sel);
  const rowsEl = $('.cut-rows'); // TASK 742: a tall card scrolls its rows: a popover sits at its row as shown (TASK 1098: its place in the card as drawn, whichever box scrolled: the rows, or the body of a card too short for them); TASK 810: the tabs' panel
  const offsetPop = $('.cut-offset-pop');
  const depthInput = $('.cut-depth'), stepInput = $('.cut-step-depth'), offsetInput = $('.cut-offset'), flipBtn = $('.cut-flip'), stepPresetsWrap = $('.cut-row[data-row="stepDepth"] .cut-presets');
  const adaptiveInput = $('.cut-adaptive'), deviationInput = $('.cut-step-deviation'), deviationPresetsWrap = $('.cut-row[data-row="stepDeviation"] .cut-presets'); // TASK 717
  const heightsInput = $('.cut-adaptive-heights'), leftoverInput = $('.cut-leftover'), leftoverPresetsWrap = $('.cut-row[data-row="leftover"] .cut-presets'); // TASK 1124
  const holdModesWrap = $('.cut-hold-modes'), countInput = $('.cut-tab-count'), countPresetsWrap = $('.cut-row[data-row="tabCount"] .cut-presets') /* the Auto button, inside the count box (a row of its own would push the card past a phone's screen) */, tabWidthInput = $('.cut-tab-width'), holdThicknessInput = $('.cut-hold-thickness'); // TASK 742
  const unitEls = card.querySelectorAll('.cut-unit'); // the unit suffix labels — re-labeled to the doc unit (TASK 745: % and \u00b0 are .cut-unit-fixed)
  const clearTrigger = $('.cut-clear-trigger'), clearPop = $('.cut-clear-pop'), clearIc = $('.cut-clear-ic'), clearCur = $('.cut-clear-cur'); // TASK 745
  const bitTrigger = $('.cut-bit-trigger'), bitPop = $('.cut-bit-pop'), bitIc = $('.cut-bit-ic'), bitCur = $('.cut-bit-cur'), bitNoteEl = $('.cut-bit-note'), bitChangedEl = $('.cut-bit-changed'), bitLineEl = $('.cut-bit-line'); // TASK 842 / 852d; TASK 1085; TASK 1111: the line under the Tool menu
  const stepoverInput = $('.cut-stepover'), stepoverLen = $('.cut-stepover-len'), loopInput = $('.cut-loop');
  const sidesInput = $('.cut-stock-sides'), stockFloorInput = $('.cut-stock-floor'), minStepInput = $('.cut-minimum-step'), restInput = $('.cut-rest'), restIgnoreInput = $('.cut-rest-ignore'); // TASK 1154
  const splitDepthInput = $('.cut-split-depth'); // TASK 1164: One file every ___ mm/in of depth (empty = one file)
  // TASK 1153 (owner's settings audit): no Layout, Order, Min terrace width, Smoothing, boundary Tool, Raster angle or Split into files rows any more (their
  // values fixed where an operation starts: cut-plan.js / prepare-view.js; a stored value is kept and honoured)
  $('.cut-sculpted-on').setAttribute('role', 'group'); // TASK 898
  // TASK 1122: a Roughing's Supports rows: the shape / direction / own-file choices and the "Cut off" shortcuts (preset buttons), the sizes and spacing (> 0) and the grid
  // position (signed) in the document unit (base mm stored), Reset supports (every support back on the grid: the stage's own action)
  const supportShapesWrap = $('.cut-support-shapes'), supportDirsWrap = $('.cut-support-dirs'), supportByWrap = $('.cut-support-by'), supportFileWrap = $('.cut-support-file');
  for (const w of [supportShapesWrap, supportDirsWrap, supportByWrap, supportFileWrap]) w.setAttribute('role', 'group');
  const supportInputs = Object.fromEntries([...card.querySelectorAll('.cut-support-num')].map((el) => [el.dataset.field, el]));
  const SIGNED_SUPPORT = new Set(['supportX', 'supportY']);
  for (const [field, input] of Object.entries(supportInputs)) {
    input.addEventListener('change', () => { const n = parseUnit(input.value, docUnit()); if (n != null && Number.isFinite(n) && (SIGNED_SUPPORT.has(field) || n > 0)) onSetField(field, n); else renderFields(); });
  }
  $('.cut-supports-reset').textContent = hintLabel('supportsReset');
  $('.cut-supports-reset').addEventListener('click', () => onResetSupports());
  // TASK S2 (owner rulings turns 2710-2717): the OPEN operation's card: its header ("Pocket 2 · 3 shapes"; TASK 1105: no Duplicate, no type menu: the title names the type), its Shapes (one row each with an X that takes
  // it out), its rows (810's tabs, 813's layout), OK / Cancel (TASK 1153: no notes area). (TASK S3: with shapes selected and no operation open there is no card: the quick flow's
  // type menu that card held is the operations toolbar now, prepare-stage.js.)
  const headRow = $('.cut-op-headrow'), opHead = $('.cut-op-head'), opTitle = $('.cut-op-title'), actionsEl = $('.cut-actions');
  // TASK 1080: on a phone the card is one of Prepare's panels open one at a time (disclosure.js: the Operations sheet, the Mesh card): its title folds and unfolds it,
  // and an operation opening in it opens it (folding the others); on a wider screen it never folds
  const fold = mountDisclosure({ host: card, head: opHead, body: $('.cut-body'), open: true, phoneOnly: true });
  let shownOp = null; // the operation the card shows (null: none)
  const okBtn = $('.cut-ok');
  okBtn.addEventListener('click', () => onOk());
  $('.cut-cancel').addEventListener('click', () => onCancel());
  const previewBtn = $('.cut-preview');
  previewBtn.addEventListener('click', () => onPreview());
  // TASK 810: Roughing's machining boundary rows: the Boundary and Tool choices, the picked shape (Pick), the Offset (empty / Reset = calculated)
  const boundaryKindsWrap = $('.cut-boundary-kinds'), boundaryOffsetInput = $('.cut-boundary-offset'), boundaryState = $('.cut-boundary-state'), boundaryPickBtn = $('.cut-boundary-pick');
  boundaryKindsWrap.setAttribute('role', 'group');
  boundaryPickBtn.addEventListener('click', () => onPickBoundary());
  boundaryOffsetInput.addEventListener('change', () => {
    const raw = boundaryOffsetInput.value.trim();
    if (raw === '') { onSetField('boundaryOffset', null); return; }
    const n = parseUnit(raw, docUnit());
    if (n != null && Number.isFinite(n)) onSetField('boundaryOffset', n); else renderFields();
  });
  // TASK 810: the Heights rows: Top (empty / Reset = the surface), Bottom (empty / Reset = the part's depth), Floor allowance (>= 0)
  const topInput = $('.cut-top-depth');
  topInput.addEventListener('change', () => {
    const raw = topInput.value.trim();
    if (raw === '') { onSetField('topDepth', null); return; }
    const n = parseUnit(raw, docUnit());
    if (n != null && Number.isFinite(n) && n >= 0) onSetField('topDepth', n > 0 ? n : null); else renderFields(); // 0 = the surface: the default
  });
  // TASK 1154: Stock to leave: the sides any number (a negative one cuts into the walls), the floor 0 or more
  sidesInput.addEventListener('change', () => { const n = parseUnit(sidesInput.value, docUnit()); if (n != null && Number.isFinite(n)) onSetField('stockSides', n); else renderFields(); });
  stockFloorInput.addEventListener('change', () => { const n = parseUnit(stockFloorInput.value, docUnit()); if (n != null && Number.isFinite(n) && n >= 0) onSetField('stockFloor', n); else renderFields(); });
  // TASK 1154: Adaptive heights' Minimum step: 0 or more (0 = the file's own depth step); empty = calculated (Reset to calculated)
  minStepInput.addEventListener('change', () => { const raw = minStepInput.value.trim(); if (raw === '') { onSetField('minimumStep', null); return; } const n = parseUnit(raw, docUnit()); if (n != null && Number.isFinite(n) && n >= 0) onSetField('minimumStep', n); else renderFields(); });
  // TASK 1154: rest machining: the checkbox; Ignore stock less than 0 or more, empty = calculated
  restInput.addEventListener('change', () => onSetField('restMachining', restInput.checked));
  restIgnoreInput.addEventListener('change', () => { const raw = restIgnoreInput.value.trim(); if (raw === '') { onSetField('restIgnore', null); return; } const n = parseUnit(raw, docUnit()); if (n != null && Number.isFinite(n) && n >= 0) onSetField('restIgnore', n); else renderFields(); });
  const calcBars = Object.fromEntries(['boundaryOffset', 'topDepth', 'minimumStep', 'restIgnore'].map((f) => [f, {
    tag: card.querySelector(`.cut-row[data-row="${f}"] .cut-calc-tag`),
    reset: card.querySelector(`.cut-row[data-row="${f}"] .cut-calc-reset`),
  }]));
  for (const [f, b] of Object.entries(calcBars)) b.reset.addEventListener('click', () => onSetField(f, null));
  // TASK 810: the tab bar of an operation's card (CARD_TABS; TASK 1107: every type's): a tab = its name (the table's label; its hint the tooltip). TASK 1131: its icon (the name its aria-label). TASK 1119 (owner 2026-12-04: "forget the dot. Remove it"): no dot; the OK button lights while the operation holds a change (renderOpParts)
  const tabsEl = $('.cut-tabs');
  let activeTab = CARD_TABS[0].id; // the tab shown; kept while the page lives (another card that offers it opens on the same tab)
  const tabButtons = {};
  for (const t of CARD_TABS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cut-tab'; b.dataset.tab = t.id; b.setAttribute('role', 'tab'); b.id = `cut-tab-${t.id}`;
    b.innerHTML = `<span class="cut-tab-ico" data-hint="${t.hint}" data-hint-icon>${tabIconSvg(t.icon)}</span>`; // TASK 1131: the icon only (its name: aria-label, set in applyTabs)
    b.addEventListener('click', () => { if (activeTab === t.id) return; activeTab = t.id; rowsEl.scrollTop = 0; applyTabs(); });
    tabsEl.appendChild(b);
    tabButtons[t.id] = { button: b };
  }
  bindTabKeys({ // the arrow keys move along the offered tabs (the tablist pattern)
    bar: tabsEl, ids: () => CARD_TABS.filter((t) => !tabButtons[t.id].button.hidden).map((t) => t.id), current: () => activeTab,
    select: (id) => { activeTab = id; applyTabs(); }, button: (id) => tabButtons[id].button,
  });
  // TASK 805: every row's label comes from the table (param-hints.js) and its hint shows as a tooltip at the cursor (hint.js; installed once by main.js): the card holds
  // the label only, no hint text. A row's label is its data-hint element; a choice (a menu row, a Hold part button ...) carries its own data-hint.
  holdModesWrap.setAttribute('role', 'group');
  const hints = {};
  for (const t of card.querySelectorAll('[data-hint]')) hints[t.dataset.hint] = bindHint({ el: t, iconOnly: 'hintIcon' in t.dataset }); // TASK 1131: an icon (a tab's) keeps its picture: no label text
  // TASK 817 (owner turns 2747-2748): the Preview button, in the action bar left of Cancel / OK: its icon (refresh; a spinner while its paths are generating; a check
  // while they show the card's settings) in a box of its own size, then its name, so the bar never moves when the icon changes
  previewBtn.innerHTML = '<span class="cut-preview-ic" aria-hidden="true"></span><span class="cut-preview-label"></span>';
  previewBtn.querySelector('.cut-preview-label').textContent = hintLabel('opPreview');
  hints.holdPart.trigger.id = 'cut-hold-label';
  holdModesWrap.setAttribute('aria-labelledby', 'cut-hold-label');
  // TASK 805: a menu row = its icon and its name (the table's label); its hint is the tooltip (data-hint = the choice's entry)
  const optionBody = (opt, icon, param, id, nameClass = '') => {
    opt.innerHTML = `${icon}<span class="cut-opt-name ${nameClass}"></span>`;
    opt.querySelector('.cut-opt-name').textContent = hintLabel(choiceId(param, id));
    opt.dataset.hint = choiceId(param, id);
  };

  let current = cardCurrent(null); // TASK 1182: what the card holds (cardCurrent, above)

  // TASK 455: popovers open to the LEFT of the card, aligned with the row that opened them (the card is their positioned parent)
  const pops = [offsetPop, clearPop, bitPop];
  const syncOpenState = () => {
    clearTrigger.setAttribute('aria-expanded', String(!clearPop.hidden)); clearTrigger.classList.toggle('is-open', !clearPop.hidden);
    bitTrigger.setAttribute('aria-expanded', String(!bitPop.hidden)); bitTrigger.classList.toggle('is-open', !bitPop.hidden);
  };
  const closePops = (except) => { for (const p of pops) if (p !== except) p.hidden = true; syncOpenState(); };
  const openPop = (pop, anchor) => { closePops(pop); const row = anchor.closest('.cut-row') || anchor; pop.style.top = (row.getBoundingClientRect().top - card.getBoundingClientRect().top) + 'px'; pop.hidden = false; keepOnScreen(pop); syncOpenState(); };
  // TASK 770 / 805: a menu taller than the room below its row (the cutter shape row is the last of the card) moves up to end where its room ends, and scrolls when it is
  // taller than its room; one that fits stays at its row. TASK 1100 (BUG-901): its room is the card's column as laid out (it ends above the phone's Operations bar),
  // less whatever of keepClear lies across the strip the menu opens in (the phone turned: the folded Operations bar beside the column's top): one above the menu's row
  // moves the room's top below it, one below the row its bottom above it, the panels' 12 px apart (upright, the column already ends 12 px above the bar); one beside
  // the row itself, or not across the strip, leaves the room as it was
  const PANEL_GAP = 12;
  const keepOnScreen = (pop) => {
    const col = hostEl.getBoundingClientRect(), at = pop.getBoundingClientRect();
    let top = col.top, bottom = col.bottom;
    for (const el of keepClear) {
      const p = el.getBoundingClientRect();
      if (!p.width || !p.height || p.right <= at.left || p.left >= at.right) continue;
      if (p.bottom + PANEL_GAP <= at.top) top = Math.max(top, p.bottom + PANEL_GAP);
      else if (p.top - PANEL_GAP >= at.top) bottom = Math.min(bottom, p.top - PANEL_GAP);
    }
    pop.style.maxHeight = `${bottom - top}px`;
    const r = pop.getBoundingClientRect(), over = r.bottom - bottom;
    if (over > 0) pop.style.top = `${parseFloat(pop.style.top) - Math.min(over, r.top - top)}px`;
  };

  const onDocClick = (e) => { if (!e.composedPath().includes(card)) closePops(null); }; // composedPath: a clicked row may already be re-rendered away
  document.addEventListener('click', onDocClick);

  // ── param rows (SP1g + U3a units) — values stored/emitted in BASE mm ──
  // ONE preset widget for the bit and the step rows: a button per preset (value in BASE mm), the one equal to the field's value is_active
  // TASK 1096 (BUG-711): a render that offers the SAME presets keeps their buttons (only which one is active changes). A typed value is committed by its
  // `change`, which fires when a press elsewhere takes the focus (the press's mousedown): the card re-renders inside that press, and a rebuilt row lost the
  // pressed button (its release landed on a new one: no click) or, emptied for a moment, the rows' scroll (a finger's release landed on another row).
  const presetsShown = new WeakMap(); // wrap -> the presets its buttons show (value, label, hint, disabled)
  const renderPresets = (wrap, presets, field, value) => {
    const key = JSON.stringify(presets.map((p) => [p.value, p.label, p.hint || '', !!p.disabled]));
    if (presetsShown.get(wrap) !== key) {
      presetsShown.set(wrap, key);
      wrap.innerHTML = '';
      for (const p of presets) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'cut-preset'; b.dataset.value = String(p.value); b.textContent = p.label;
        if (p.hint) b.dataset.hint = p.hint; // TASK 805: a choice with a hint of its own (Hold part modes, Contour, Layout) shows it as a tooltip
        if (p.disabled) { b.classList.add('is-disabled'); b.setAttribute('aria-disabled', 'true'); wrap.appendChild(b); continue; } // TASK 810: greyed, its reason in its tooltip (not `disabled`: it keeps its tooltip)
        b.addEventListener('click', () => onSetField(field, p.value)); // base mm
        wrap.appendChild(b);
      }
    }
    presets.forEach((p, i) => { // TASK 742: a choice preset (a string value) is active when equal
      wrap.children[i].classList.toggle('is-active', typeof p.value === 'number' ? Math.abs(p.value - value) < 1e-6 : p.value === value);
    });
  };
  // ONE stepper widget (number-stepper.js) for every stepped field: it reads the record's exact value (never the rounded text) and commits a doc-unit number -> base mm
  // TASK 1182: the field's stepper is cardStepper's (above: the board's steppers use the same), read on what the card holds at each press
  const stepperFor = (field, input, label, opts) => attachStepper(input, STEPPERS[field], {
    unit: () => cardStepper(current, field).unit, toDoc: (n) => cardStepper(current, field).toDoc(n),
    read: () => cardStepper(current, field).read(),
    commit: (n) => onSetField(field, cardStepper(current, field).value(n)),
  }, { label, ...opts });
  const fieldBase = (field) => fieldBaseOf(current, field);
  const supportSpec = () => supportSpecOf(current);
  depthInput.addEventListener('change', () => { const v = depthInput.value.trim(), model = levelsType(current.cutType) ? null : 'unset'; onSetField('cutDepth', v === '' ? model : (parseUnit(v, docUnit()) ?? model)); }); // TASK S2: a Roughing / Contour emptied = From model (null: cut-plan.js setOpFields)
  // TASK 714: the STEP DEPTH of a stepped cut (doc unit in, base mm stored)
  stepInput.addEventListener('change', () => { const n = parseUnit(stepInput.value, docUnit()); if (n != null && Number.isFinite(n) && n > 0) onSetField('stepDepth', n); else renderFields(); });
  // TASK 717: ADAPTIVE stepping (per record) and its RESOLUTION (the maximum deviation: doc unit in, base mm stored)
  adaptiveInput.addEventListener('change', () => onSetField('adaptiveSteps', adaptiveInput.checked));
  deviationInput.addEventListener('change', () => { const n = parseUnit(deviationInput.value, docUnit()); if (n != null && Number.isFinite(n) && n > 0) onSetField('stepDeviation', n); else renderFields(); });
  heightsInput.addEventListener('change', () => onSetField('adaptiveHeights', heightsInput.checked)); // TASK 1124
  // TASK 1124: a relief Contour's LEFTOVER (doc unit in, base mm stored; never finer than the relief's levels: CONTOUR_LEFTOVER.minMm)
  leftoverInput.addEventListener('change', () => { const n = parseUnit(leftoverInput.value, docUnit()); if (n != null && Number.isFinite(n) && n >= CONTOUR_LEFTOVER.minMm - 1e-9) onSetField('leftover', n); else renderFields(); });
  // TASK 1164: simple Split into files (empty = one file; positive number = By depth every N in doc unit)
  splitDepthInput.addEventListener('change', () => {
    const v = splitDepthInput.value.trim();
    if (v === '') { onSetField('splitFiles', 'off'); onSetField('splitDepth', null); return; }
    const n = parseUnit(v, docUnit());
    if (n != null && Number.isFinite(n) && n > 0) { onSetField('splitFiles', 'depth'); onSetField('splitDepth', n); }
    else renderFields();
  });
  // offset presets popover (3x2): opens on focus (the value is selected so typing replaces it), closes on blur / pick
  const buildOffsetPop = () => {
    offsetPop.innerHTML = '<div class="cut-pop-title">presets</div><div class="cut-pop-grid"></div>';
    const grid = offsetPop.querySelector('.cut-pop-grid');
    for (const p of OFFSET_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cut-preset'; b.dataset.mm = String(p.mm);
      b.textContent = docUnit() === 'in' ? p.label : fieldText(p.mm); // mm/cm docs show the converted values (UNVERIFIED vs Studio)
      if (Math.abs(Math.abs(Number(current.cutOffset) || 0) - p.mm) < 1e-6) b.classList.add('is-active');
      b.addEventListener('click', () => { onSetField('cutOffset', p.mm); closePops(null); });
      grid.appendChild(b);
    }
  };
  offsetPop.addEventListener('mousedown', (e) => e.preventDefault()); // keep the field focused while picking
  offsetInput.addEventListener('focus', () => { buildOffsetPop(); openPop(offsetPop, offsetInput); offsetInput.select(); });
  offsetInput.addEventListener('blur', () => { offsetPop.hidden = true; syncOpenState(); });
  offsetInput.addEventListener('change', () => onSetField('cutOffset', parseUnit(offsetInput.value, docUnit()) ?? 0));
  flipBtn.addEventListener('click', () => onSetField('cutOffset', -(Number(current.cutOffset) || 0))); // sign flip (base mm)
  // TASK 742: Hold part sizes (doc unit in, base mm stored; > 0 only, as the other sizes) and the tab count (Auto when empty / "auto", else a whole number >= 1)
  tabWidthInput.addEventListener('change', () => { const n = parseUnit(tabWidthInput.value, docUnit()); if (n != null && Number.isFinite(n) && n > 0) onSetField('tabWidth', n); else renderFields(); });
  holdThicknessInput.addEventListener('change', () => { const n = parseUnit(holdThicknessInput.value, docUnit()); if (n != null && Number.isFinite(n) && n > 0) onSetField('holdThickness', n); else renderFields(); });
  countInput.addEventListener('change', () => {
    const v = countInput.value.trim().toLowerCase(), n = Number(v);
    if (v === '' || v === 'auto') onSetField('tabCount', 'auto');
    else if (Number.isInteger(n) && n >= 1) onSetField('tabCount', n);
    else renderFields();
  });

  stepperFor('cutDepth', depthInput, 'depth', { box: depthInput.closest('.cut-box'), before: depthInput.closest('.cut-mid') });
  stepperFor('stepDepth', stepInput, 'step depth', { box: stepInput.closest('.cut-box') });
  stepperFor('stepDeviation', deviationInput, 'resolution', { box: deviationInput.closest('.cut-box') });
  stepperFor('leftover', leftoverInput, 'leftover', { box: leftoverInput.closest('.cut-box') }); // TASK 1124
  stepperFor('cutOffset', offsetInput, 'offset', { box: offsetInput.closest('.cut-box') });
  stepperFor('tabWidth', tabWidthInput, 'tab width', { box: tabWidthInput.closest('.cut-box') });
  stepperFor('holdThickness', holdThicknessInput, 'thickness', { box: holdThicknessInput.closest('.cut-box') });
  const tabCountShown = () => tabCountShownOf(current); // TASK 822 (TASK 1182: tabCountShownOf, above)
  // the count is a number, not a length: the same stepper with no unit conversion; from Auto it steps from the count Auto gave (cardStepper)
  stepperFor('tabCount', countInput, 'tab count', { box: countInput.closest('.cut-box') });

  // TASK 842: the BIT menu: every bit of the user's tool table (its type's glyph, its name, its size), then "Edit my bits...". TASK 1111: nothing else (no Custom:
  // an operation's bit is a bit of My bits). Picking a bit copies its settings into the operation (tool-table.js recordFieldsOf: ONE undo step with the rest of the session).
  // TASK 1081: each row's glyph is its bit's profile picture; its size line is the ONE short line (tool-table.js bitSummary; TASK 1148: no type word, the tab says it).
  // TASK 1148: the menu has one TAB per bit type the user has (bit-type-tabs.js; one type = no strip), its rows the bits of the open tab; it opens on the tab of the
  // operation's current bit (else the tab chosen last: kept while the page lives)
  const bitTabsEl = document.createElement('div'); bitTabsEl.className = 'bit-tabs bit-type-tabs cut-bit-tabs'; bitTabsEl.setAttribute('role', 'tablist'); bitTabsEl.setAttribute('aria-label', 'Bit types');
  let bitTab = null;
  const bitTabs = createTypeTabs({ doc: document, bar: bitTabsEl, idPrefix: 'cut-bit-tab', cls: 'cut-bit-tab', base: 'bit-tab', select: (id) => { bitTab = id; buildBitPop(); } });
  const buildBitPop = () => {
    bitPop.innerHTML = '';
    const rec = current.record || {}, bits = getBits(), types = ownedTypes(bits);
    bitTab = tabToShow(types, bitTab);
    bitTabs.render(types, bitTab);
    bitPop.appendChild(bitTabsEl);
    for (const bit of bits.filter((b) => b.type === bitTab)) {
      const opt = document.createElement('button');
      opt.type = 'button'; opt.className = 'cut-type-opt cut-bit-opt' + (rec.bitId === bit.id ? ' is-current' : ''); opt.setAttribute('role', 'option'); opt.dataset.bit = bit.id; opt.dataset.type = bit.type;
      opt.innerHTML = `${bitProfileSvg(bit)}<span class="cut-bit-text"><span class="cut-opt-name"></span><span class="cut-bit-size"></span></span>`; // TASK 1129: its profile in a column of its own
      opt.querySelector('.cut-opt-name').textContent = bit.name; opt.querySelector('.cut-bit-size').textContent = bitSummary(bit); // TASK 1148: one short line; the tab says the type
      opt.addEventListener('click', () => { closePops(null); onSetFields(bitPickOf(current, bit)); }); // TASK 1124: on a relief no deeper than RELIEF_ROUGH; TASK 1104: a Roughing also takes the bit's step depth
      bitPop.appendChild(opt);
    }
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'cut-bit-edit'; edit.dataset.hint = 'toolTableEdit'; edit.textContent = hintLabel('toolTableEdit');
    edit.addEventListener('click', () => { closePops(null); onOpenToolTable(); });
    bitPop.appendChild(edit);
  };
  bitTrigger.addEventListener('click', (e) => { e.stopPropagation(); if (bitPop.hidden) { const own = bitOfRecord(current.record, getBits()); bitTab = own ? own.type : bitTab; buildBitPop(); openPop(bitPop, bitTrigger); } else closePops(null); });
  // TASK 1085 (BUG-730): Update = the bit's copy now (as picking it again in the Tool menu: an edit of the open operation, ONE undo step with its session)
  $('.cut-bit-update').addEventListener('click', () => { const bit = bitOfRecord(current.record, getBits()); if (bit) onSetFields(recordFieldsOf(bit)); });

  // TASK 745: the Clearing dropdown (the card's own popover widget, as the cut type / cutter shape): Freehand | Spiral (TASK 749) | Raster | Morphed spiral, each
  // with its pattern's icon; a choice the target cannot take (the Morphed spiral on a pocket with islands / a neck) stays listed, greyed, with its reason under it
  const buildClearPop = () => {
    clearPop.innerHTML = '';
    for (const c of clearingChoices(current)) { // TASK 1183: the one refusal rule (clearingChoices)
      const why = c.why;
      const opt = document.createElement('button');
      opt.type = 'button'; opt.className = 'cut-type-opt cut-clear-opt' + (c.id === current.clearing ? ' is-current' : '') + (why ? ' is-disabled' : '');
      opt.setAttribute('role', 'option'); opt.dataset.clearing = c.id;
      optionBody(opt, iconSvg(c), 'clearing', c.id, 'cut-clear-name');
      if (why) { opt.setAttribute('aria-disabled', 'true'); setOffReason(opt, why); } // TASK 813: greyed; its reason is its tooltip (not `disabled`: it keeps the tooltip), no line under it
      else opt.addEventListener('click', () => { closePops(null); onSetField('clearing', c.id); });
      clearPop.appendChild(opt);
    }
  };
  clearTrigger.addEventListener('click', (e) => { e.stopPropagation(); if (clearPop.hidden) { buildClearPop(); openPop(clearPop, clearTrigger); } else closePops(null); });
  // the rows of a computed pattern: the stepover (%; its length in the doc unit beside it), the Loop toggle (TASK 750); a Roughing's finish allowance (>= 0)
  stepoverInput.addEventListener('change', () => { const n = Number(stepoverInput.value.trim().replace('%', '')); if (Number.isFinite(n) && n >= POCKET_CLEARING.stepoverPct.min && n <= POCKET_CLEARING.stepoverPct.max) onSetField('stepover', n); else renderFields(); });
  loopInput.addEventListener('change', () => onSetField('loop', loopInput.checked)); // TASK 750: the card's toggle widget (as Adaptive stepping)
  // the stepover is a percentage (its unit family ignored); TASK 1153: the Raster angle row that shared this stepper is gone (a new Raster pocket is Auto)
  stepperFor('stepover', stepoverInput, 'stepover', { box: stepoverInput.closest('.cut-box') }); // (cardStepper: a percentage)
  stepperFor('restIgnore', restIgnoreInput, 'ignore stock less than', { box: restIgnoreInput.closest('.cut-box') }); // TASK 1154
  stepperFor('minimumStep', minStepInput, 'minimum step', { box: minStepInput.closest('.cut-box') }); // TASK 1154: from the calculated value while it is unset
  stepperFor('stockSides', sidesInput, 'stock to leave on the sides', { box: sidesInput.closest('.cut-box') }); // TASK 1154
  stepperFor('stockFloor', stockFloorInput, 'stock to leave on the floor', { box: stockFloorInput.closest('.cut-box') });
  stepperFor('boundaryOffset', boundaryOffsetInput, 'boundary offset', { box: boundaryOffsetInput.closest('.cut-box') }); // TASK 810: from the calculated value while it is unset
  stepperFor('topDepth', topInput, 'top', { box: topInput.closest('.cut-box') }); // TASK 810: from the surface (0) while unset
  for (const [field, input] of Object.entries(supportInputs)) stepperFor(field, input, hintLabel(field).toLowerCase(), { box: input.closest('.cut-box') }); // TASK 1122

  // TASK 1130: the rows' scroll box (a card taller than its column): moreBelow(box, shown) -> sync(): the fade + chevron sign (`shown`) show while lines lie below the box's
  // foot; re-checked on a scroll and when the box's size changes. (TASK 1153: the notes area that had the same sign is gone.)
  const moreBelow = (box, shown) => {
    const sync = () => {
      const more = box.scrollHeight - box.clientHeight > 1 && box.scrollTop + box.clientHeight < box.scrollHeight - 1;
      for (const e of shown) e.hidden = !more;
    };
    box.addEventListener('scroll', sync);
    if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(box); // the card shown / a width change re-wraps the lines
    return sync;
  };
  const moreEl = $('.cut-rows-more');
  const syncRowsMore = moreBelow(rowsEl, [moreEl]);
  // TASK 813: a row's state on this card: false = the card has no such row (another operation / target); true = shown; a string = shown IN ITS PLACE but greyed and inert (it
  // does not apply to the current settings), the string its reason: the start of its label's tooltip. So changing a setting never moves the rows below it.
  const place = (name, state) => {
    const row = card.querySelector(`.cut-row[data-row="${name}"], .cut-row[data-param="${name}"]`), off = typeof state === 'string' ? state : null; // TASK S2: + the Depth row (data-param)
    row.style.display = state === false ? 'none' : '';
    row.classList.toggle('is-off', Boolean(off));
    if (off) { row.dataset.off = ''; row.setAttribute('aria-disabled', 'true'); } else { delete row.dataset.off; row.removeAttribute('aria-disabled'); }
    for (const part of row.children) {
      if (part.classList.contains('cut-field-label')) setOffReason(part, off);
      else if (part.classList.contains('cut-check')) { part.querySelector('input').disabled = Boolean(off); setOffReason(part.querySelector('[data-hint]'), off); }
      else part.toggleAttribute('inert', Boolean(off)); // the label stays live: it carries the tooltip
    }
  };
  const syncCalcBar = (f, isCalculated) => { calcBars[f].tag.hidden = !isCalculated; calcBars[f].reset.hidden = isCalculated; }; // a calculated value: its tag, else Reset to calculated
  // TASK 810: show the active tab's rows of an operation's card (the rows the card logic shows, CARD_TABS) and the panel's fixed height (the tallest tab's
  // rows, measured: every tab is laid out once, the rows area then keeps that height as its flex basis, shrinking and scrolling only where the panel is shorter). (TASK 1153: no
  // notes area under them any more.) TASK 1107: a card whose rows are on ONE tab (the Stock), or no type: no tab bar,
  // every row as the card logic left it (one panel).
  const rowKey = (row) => row.dataset.row || row.dataset.param;
  function applyTabs() { layoutTabs(); syncRowsMore(); } // TASK 1130: the rows' fade follows the tab shown (its rows change the box's content, not its size)
  function layoutTabs() {
    const rows = [...rowsEl.children].filter((el) => el.classList.contains('cut-row'));
    const shown = rows.filter((r) => r.style.display !== 'none');
    const offered = current.cutType && cutTypeById(current.cutType) ? CARD_TABS.filter((t) => shown.some((r) => TAB_OF_ROW.get(rowKey(r)) === t.id)) : [];
    rowsEl.style.flex = '';
    tabsEl.hidden = offered.length < 2;
    if (offered.length < 2) { for (const r of rows) delete r.dataset.offTab; rowsEl.removeAttribute('role'); rowsEl.removeAttribute('aria-labelledby'); return; }
    const tab = offered.some((t) => t.id === activeTab) ? activeTab : (offered[0] || CARD_TABS[0]).id; // the stored tab when this card offers it
    for (const t of CARD_TABS) {
      const tb = tabButtons[t.id], on = t.id === tab;
      tb.button.hidden = !offered.includes(t);
      tb.button.classList.toggle('is-active', on); tb.button.setAttribute('aria-selected', String(on)); tb.button.tabIndex = on ? 0 : -1;
      tb.button.setAttribute('aria-label', hintLabel(t.hint));
    }
    const showTab = (id) => { for (const r of rows) { if (TAB_OF_ROW.get(rowKey(r)) === id) delete r.dataset.offTab; else r.dataset.offTab = ''; } };
    let tallest = 0;
    const scrolled = rowsEl.scrollTop; // TASK 1096 (BUG-711): laying out a shorter tab to measure it clamps the rows' scroll; the shown tab gets it back
    for (const t of offered) { showTab(t.id); tallest = Math.max(tallest, rowsEl.scrollHeight); }
    showTab(tab);
    rowsEl.scrollTop = scrolled;
    rowsEl.setAttribute('role', 'tabpanel'); rowsEl.setAttribute('aria-labelledby', `cut-tab-${tab}`);
    if (tallest > 0) rowsEl.style.flex = `0 1 ${tallest}px`;
  }

  // Re-format the displayed values (BASE mm → doc unit). Called on selection change AND on DOC_UNIT change (re-label).
  const renderFields = () => {
    depthInput.value = isUnset(current.cutDepth) ? '' : fieldText(current.cutDepth);
    // TASK 1182: every row's state (TASK 813: hidden, shown, or in place greyed with its reason), the choices' values and the facts they come from: cardRows (above),
    // the one declaration of them (the ESP Panel board's card reads the same)
    const { rows, values, f } = cardRows(current);
    for (const [name, state] of Object.entries(rows)) place(name, state);
    const { declares, adaptive, isContour, reliefContour, hold, clearing, b, heights, wallsRow } = f;
    heightsInput.checked = values.adaptiveHeights;
    restInput.checked = values.restMachining;
    restIgnoreInput.value = lengthText(fieldBase('restIgnore'), { show: 'field', fractions: false });
    syncCalcBar('restIgnore', !(current.record && current.record.restIgnore != null && current.record.restIgnore !== ''));
    const splitMode = current.record && current.record.splitFiles;
    splitDepthInput.value = splitMode === 'depth' && Number(current.record.splitDepth) > 0 ? fieldText(Number(current.record.splitDepth)) : '';
    splitDepthInput.placeholder = splitMode === 'levels' ? 'by levels' : 'one file';
    minStepInput.value = lengthText(contourMinStep(current.record), { show: 'field', fractions: false }); // a tolerance-like length: always decimals
    syncCalcBar('minimumStep', !(current.record && current.record.minimumStep != null && current.record.minimumStep !== ''));
    leftoverInput.value = lengthText(contourLeftover(current.record), { show: 'field', fractions: false }); // a tolerance: always decimals, as the Resolution
    adaptiveInput.checked = adaptive;
    stepInput.value = fieldText(Number(current.stepDepth) > 0 ? Number(current.stepDepth) : STEP_DEPTH.defaultMm);
    const deviation = Number(current.stepDeviation) > 0 ? Number(current.stepDeviation) : STEP_RESOLUTION.defaultMm;
    deviationInput.value = lengthText(deviation, { show: 'field', fractions: false }); // 0.1 mm = 0.0039 in: a tolerance finer than 1/64, always decimals
    // TASK 898: the Stock's Sculpted parts sit on (the choice in effect: unset = the default, Floor)
    renderPresets($('.cut-sculpted-on'), declares('sculptedOn') ? SCULPTED_PRESETS : [], 'sculptedOn', values.sculptedOn);
    // TASK 742: Hold part: the choice, then the Tabs rows (count, width, thickness) or the Onion skin row (thickness)
    hints.tabWidth.refresh({ online: Boolean(hold) && !tabsHaveThickness(current.cutType) });
    hints.holdThickness.setId(rowHint(current, 'holdThickness')); // TASK 770: the row is the skin's thickness with Onion skin
    renderPresets(holdModesWrap, hold ? HOLD_PRESETS : [], 'holdPart', hold); // hidden rows keep no preset buttons
    renderPresets(countPresetsWrap, hold ? COUNT_PRESETS : [], 'tabCount', tabCountShown() ?? 'auto'); // TASK 822: Auto (also with Auto set) lays dragged tabs out again
    countInput.value = tabCountShown() != null ? String(tabCountShown()) : '';
    countInput.placeholder = current.hold && current.hold.requested >= 1 && tabCountShown() == null ? `Auto (${current.hold.requested})` : 'Auto';
    tabWidthInput.value = fieldText(fieldBase('tabWidth'));
    holdThicknessInput.value = fieldText(fieldBase('holdThickness'));
    // TASK 1122: a Roughing's Supports: the choice, then its rows (their states: cardRows)
    const supportRows = rows.supports;
    renderPresets(supportShapesWrap, supportRows ? SUPPORT_PRESETS : [], 'supports', values.supports);
    renderPresets(supportDirsWrap, supportRows ? SUPPORT_DIR_PRESETS : [], 'supportDir', values.supportDir);
    renderPresets(supportByWrap, supportRows ? SUPPORT_BY_PRESETS : [], 'supportBy', values.supportBy); // mixed: neither lit
    renderPresets(supportFileWrap, supportRows ? SUPPORT_FILE_PRESETS : [], 'supportFile', values.supportFile);
    for (const [field, input] of Object.entries(supportInputs)) input.value = fieldText(fieldBase(field));
    $('.cut-supports-edited').textContent = current.supportEdited > 0 ? String(current.supportEdited) : 'none';
    hints.stepDepth.refresh({ contour: isContour });
    // TASK 810: Roughing's machining boundary: Boundary, the picked Shape (with Shape), Clear around part
    renderPresets(boundaryKindsWrap, rows.boundary ? boundaryPresets(current.boundaryCtx.hasStock) : [], 'boundary', values.boundary);
    boundaryState.textContent = current.boundaryCtx.picking ? 'click a closed shape' : b.shape ? 'picked' : 'none picked';
    hints.boundaryPick.setId(current.boundaryCtx.picking ? 'boundaryPickCancel' : 'boundaryPick');
    boundaryPickBtn.setAttribute('aria-pressed', String(Boolean(current.boundaryCtx.picking)));
    boundaryOffsetInput.value = fieldText(fieldBase('boundaryOffset'));
    syncCalcBar('boundaryOffset', b.offset == null);
    // TASK 810: the Heights of a Roughing / Contour (any part): Top, Bottom (empty = the surface / the part's depth, shown greyed), Floor allowance
    const hr = current.record || {};
    topInput.value = Number(hr.topDepth) > 0 ? fieldText(Number(hr.topDepth)) : ''; topInput.placeholder = fieldText(0);
    syncCalcBar('topDepth', !(Number(hr.topDepth) > 0));
    renderPresets($('.cut-walls'), wallsRow ? WALLS_PRESETS : [], 'walls', values.walls);
    renderPresets($('.cut-wall-side'), isContour ? WALL_SIDE_PRESETS : [], 'wallSide', values.wallSide); // TASK S2 (owner turn 2713): a Contour's own Wall side
    hints.cutOffset.refresh({ contour: isContour }); // TASK 1075: what the Offset does on a Contour's walls
    // TASK S2 (owner turn 2740): a Roughing's / Contour's Depth is its ONE depth, a live row: empty = From model (each shape to its own model depth), a value = the cut stops there
    if (heights) { depthInput.value = current.depthFromModel ? '' : fieldText(Number(current.cutDepth)); depthInput.placeholder = Number(current.partDepth) > 0 && current.depthFromModel ? `${hintLabel('depthFromModel')} (${fieldText(Number(current.partDepth))})` : hintLabel('depthFromModel'); } // TASK 1131: the words are the table's (the canvas's depth chip reads the same) else depthInput.placeholder = 'unset'; // From model: the model's depth beside it when it is known
    const choice = CLEARING_CHOICE(clearing || 'freehand');
    clearIc.innerHTML = iconSvg(choice); clearCur.textContent = hintLabel(choiceId('clearing', choice.id));
    const pct = Number(current.stepover) > 0 ? Number(current.stepover) : POCKET_CLEARING.stepoverPct.default;
    stepoverInput.value = String(Math.round(pct * 100) / 100);
    const planDia = pocketToolDia({ cutType: current.cutType, ...(current.record || {}), cutterShape: current.cutterShape, toolDia: current.toolDia });
    stepoverLen.textContent = clearing ? `= ${lengthText((pct / 100) * planDia, { show: 'unit', fractions: false })}` : '';
    sidesInput.value = fieldText(fieldBase('stockSides')); stockFloorInput.value = fieldText(fieldBase('stockFloor')); // TASK 1154
    loopInput.checked = values.loop;
    hints.cutDepth.setId(rowHint(current, 'cutDepth')); // TASK 472 / 770: a Stock's depth row is its Thickness (its own table entry)
    const off = Number(current.cutOffset) || 0;
    offsetInput.value = fieldText(off);
    flipBtn.classList.toggle('is-on', off < 0);
    flipBtn.setAttribute('aria-pressed', String(off < 0));
    // hidden rows keep no preset buttons
    renderPresets(stepPresetsWrap, declares('stepDepth') ? presetsFor(isContour ? CONTOUR_STEP_PRESETS : STEP_PRESETS) : [], 'stepDepth', Number(current.stepDepth) > 0 ? Number(current.stepDepth) : STEP_DEPTH.defaultMm);
    renderPresets(deviationPresetsWrap, declares('stepDeviation') ? RESOLUTION_PRESETS : [], 'stepDeviation', deviation);
    renderPresets(leftoverPresetsWrap, reliefContour ? leftoverPresets() : [], 'leftover', contourLeftover(current.record)); // TASK 1124
    // TASK 842: the Tool row (a type with a bit; its state: cardRows): the picked table bit's name (its copy in the operation: still named when it has left the table). TASK 1111: the
    // card's ONLY bit setting (no Custom, typed diameter or shape: an operation's bit is a bit of My bits); under it ONE muted line, what the name does not say
    // (tool-table.js bitSummary unsaid: the copy's type, sizes and cutting length; none when the name says it all), ellipsised on a phone with its whole text in its
    // title (as TASK 1115's shape names). An operation without a bit (missingBit: it makes no toolpath) shows "No tool", and the line asks: "Choose a tool" (as its Operations list row)
    const hasBit = rows.bit, bitRec = current.record || {}, picked = hasBit && Boolean(bitRec.bitId), noBit = hasBit && missingBit({ ...bitRec, cutType: current.cutType });
    bitIc.innerHTML = picked ? bitProfileSvg(bitOfCopy(bitRec, (bitOfRecord(bitRec, getBits()) || { unit: docUnit() }).unit)) : ''; // TASK 1129: the copy's own profile
    // TASK 1085 (BUG-730): the copy against My bits now (tool-table.js bitCopyState): deleted there = "(not in My bits)"; changed there = "Changed in My bits" + Update
    const bits = getBits(), copy = picked ? bitCopyState(bitRec, bits) : 'none';
    bitCur.textContent = picked ? `${bitRec.bitName}${copy === 'gone' ? ' (not in My bits)' : ''}` : NO_TOOL_WORDS;
    bitTrigger.setAttribute('aria-label', `${hintLabel('toolBit')}: ${bitCur.textContent}`);
    bitTrigger.classList.toggle('is-missing', noBit);
    const line = picked ? bitSummary(bitOfCopy(bitRec, (bitOfRecord(bitRec, bits) || { unit: docUnit() }).unit), { unsaid: true }) : noBit ? hintLabel('bitMissing') : '';
    bitLineEl.textContent = line; bitLineEl.title = noBit ? hintText('bitMissing') : line; bitLineEl.hidden = !line; bitLineEl.classList.toggle('is-missing', noBit); // (TASK 1115: an ellipsised text's whole words in its title)
    bitChangedEl.hidden = copy !== 'changed';
    const u = docUnit();
    let bitNote = '';
    if (picked && clearing && clearing !== 'freehand') { // TASK 1111: a note about the bit only when there is one
      if (current.cutterShape === 'vbit') {
        const s = current.clearingSum;
        if (s && !s.refused) {
          const passes = s.pattern === 'raster' ? s.passes : s.pattern === 'morphed' ? s.turns : s.loops;
          if (passes > 0) bitNote = hintText('vbitPocketNote', { passes, tip: `${lengthText(vbitTipWidth(bitRec), { unit: u, show: 'field', fractions: false })} ${u}` });
        }
      } else if (current.cutterShape === 'ballnose' || current.cutterShape === 'bowl') {
        const sc = pocketScallop(current.cutterShape, current.toolDia, (pct / 100) * (Number(current.toolDia) || 0), bitRec);
        if (sc) {
          const fmt = (mm) => `${lengthText(mm, { unit: u, show: 'field', fractions: false })} ${u}`;
          bitNote = hintText('pocketScallopNote', { flat: fmt(sc.flatWidth), scallop: fmt(sc.scallopHeight) });
        }
      }
    }
    bitNoteEl.textContent = bitNote;
    bitNoteEl.hidden = !bitNote;
    unitEls.forEach((el) => { el.textContent = u; });
    applyTabs(); // TASK 810: last, on the rows the card logic shows (TASK S3: the card is the open operation's only: a selection shows no card)
  };
  // TASK S2: the header, the Geometry row and a Contour's part line of the card in hand (see above)
  function renderOpParts(model) {
    const op = model.mode === 'op';
    headRow.hidden = !op; opTitle.textContent = op ? model.title : '';
    actionsEl.hidden = !op;
    okBtn.classList.toggle('is-lit', op && model.changed === true); // TASK 1119: the operation holds a change OK would save (prepare-stage.js sessionChanged); never greyed: OK always works
    // TASK 817: the Preview's state (prepare-stage.js): 'idle' (none), 'busy' (generating), 'fresh' (drawn: the card's settings now), 'stale' (drawn faded: changed since)
    const pv = op ? model.preview || 'idle' : 'idle';
    if (previewBtn.dataset.state !== pv) {
      previewBtn.dataset.state = pv;
      previewBtn.querySelector('.cut-preview-ic').innerHTML = PREVIEW_ICONS[pv];
      previewBtn.setAttribute('aria-busy', pv === 'busy' ? 'true' : 'false');
      previewBtn.setAttribute('aria-pressed', pv === 'fresh' ? 'true' : 'false');
    }
  }

  // update(model | null): null → hide the card; else show + reflect the selected target's record (values in BASE mm).
  const update = (model) => {
    current = cardCurrent(model); // TASK 1182: what the card holds (cardCurrent, above)
    if (!model) { card.hidden = true; shownOp = null; return; }
    const rec = current.record;
    card.hidden = false;
    if (model.opId !== shownOp) { // TASK 1080: an operation opening shows its whole card (on a phone the other panels fold)
      shownOp = model.opId; fold.setOpen(true);
      if (missingBit(rec)) activeTab = 'tool'; // TASK 1111: an operation without a bit opens on its Tool tab, which asks for one
    }
    renderOpParts(model);
    if (!clearPop.hidden) buildClearPop();
    if (!bitPop.hidden) buildBitPop();
    renderFields();
  };

  // U3a / TASK 770: re-label the cut params live when the document unit or display precision / trailing zeros changes.
  const unsub = (typeof SettingsManager.subscribe === 'function')
    ? SettingsManager.subscribe((key) => { if ((key === null || key === 'DOC_UNIT' || isPrecisionKey(key)) && !card.hidden) renderFields(); })
    : () => {};

  return { update, destroy() { document.removeEventListener('click', onDocClick); try { unsub(); } catch (_) {} hostEl.innerHTML = ''; } };
}
