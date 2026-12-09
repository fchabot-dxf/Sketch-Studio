// apps/shaper/src/operations.js — TASK 743: Shaper's OPERATIONS (owner turns 2099-2101 + 2145: "an op list"; send-back ruling: "I didn't mean to use actual
// SVG groups, just display groups as toolpaths"). DISPLAY ONLY: they group and order what Prepare's list and the Export step's 2D list show (the user's job
// plan); the downloaded / synced SVG never changes (export-payload.js: only the 2D view's PREVIEW copy tags each element with its operation, data-op).
// TASK S1 (docs/OPERATIONS-MODEL.md): the operations are STORED (operations-store.js, in list order); this module DESCRIBES them (describeOperations: their
// cuts and words) and keeps the operation KEY (opKeyOf) = the TOOL (cutter shape + bit diameter, + the angle of a V-bit), the CUT TYPE and the CUTTING SETTINGS
// the type declares (CUT_TYPES[].fields): a shape joins the operation of its key (cut-plan.js fileShape), and the v2 migration groups the records of an old
// document by it (shaper-doc.js). Guides and the Stock are not cut (no tool), under the heading "Not cut"; a Guide's settings are its depth / offset / bit
// (advisor ruling 1, task S1: they are written per element, so Guides with different values are different operations).
//
// DEFAULT ORDER (no order stored, and where a NEW operation slots into a stored one):
//  1. by tool: the tools whose LAST cut frees the least come first, so the cut that frees the part (outside) is in the last tool's group and every
//     hole / pocket is cut while the part is still held. A tool's rank = the highest opRank (shaper.js CUT_TYPES) of its operations; ties: the
//     smaller bit first (fine detail before the heavy cut), then cutter shape, then V-bit angle. Not "smallest bit first" alone: that would put an
//     outside cut with a 1/8 in bit before a 1/4 in bit's inside holes, freeing the part before its holes are cut. Not "as first used": the plan's
//     order is the order the user happened to click regions in, which says nothing about the cutting order.
//  2. inside one tool: by opRank (on line, pockets, inside = holes, outside last: holes before the part is freed, pockets before through cuts),
//     then shallow before deep (unset depth last), then the smaller offset, then the plan's order.
//  A NEW operation slots into the stored list by the same rule, once, when it is made (newOpIndex): when the list already has operations with its tool, it joins
//  them (before the first of them that the in-tool rule puts after it, else after the last of them: no extra tool change); a new tool goes right after the
//  operation that comes before it in the default order (at the top when none does). The v2 migration orders an old document's operations by its stored order.
// An operation's regions are listed in the plan's order.
import { cutTypeById, cutTypeHasParam, effectiveCutRecord, defaultCutRecord, CUTTER_SHAPES, BIT_PRESETS, CUT_TYPES, STOCK_TYPE_ID } from './shaper.js';
import { parseKey, loopsWithPolygons, clearingWords, planEntries, frameEntries, frameEntry, recordOf, resolveEntry, pathsCtx, entryItemOf, entryOutOfDate, nothingToCutWords, holdRefusalWords, holdShortfallWords, CLEARING_REFUSED } from './cut-plan.js'; // TASK 745: clearingWords; TASK S1: the store's entries; TASK 817: the generated paths
import { storeOps, planKeyOf } from './operations-store.js'; // TASK S1: the stored operations
import { ownedLoopIds, OUTLINE_PICK } from '#core/profile-model.js'; // TASK 1163: OUTLINE_PICK (a vector's words)
import { deriveCuts, terraceOptions, resolutionLevel, STEP_DEPTH, LEVELS, stockSidesOf, stockFloorOf, hasLevels, roughLayout, roughOrder, ROUGH_ORDER, boundaryOf, ROUGH_BOUNDARY, wallsDefault, adaptiveHeights, contourLeftover, contourStep, contourMinStep, restMachining, restIgnoreOf, CONTOUR_LEFTOVER } from '#core/stepped-cut.js'; // TASK 810: a Roughing's boundary; a Contour's walls; TASK 1077: its Order
import { smoothingOf } from '#core/level-smooth.js'; // TASK 809
import { splitOf, chunksOf, chunkKey, chunkKeyOfCut, levelsOf, elementDepth, isSupportPass } from './split-files.js'; // TASK 888 / 1164: Split into files
import { holdMode, tabsHaveThickness } from '#core/hold-part.js';
import { supportsOf } from '#core/supports.js'; // TASK 1122: a Roughing's supports are one of its settings
import { POCKET_CLEARING, clearingPattern, clearingSettings } from '#core/pocket-clearing.js'; // TASK 745: a programmed pocket's clearing is one of its settings
import { docUnit, lengthText, angleText } from '#core/settings-manager.js';
import { isTaperedCutter } from '#core/cutter-profile.js'; // TASK 842: a tapered bit (its tool key carries its cone)
import { hintLabel } from './param-hints.js'; // TASK 1111: an operation without a bit asks with its card's words (bitMissing)
import { vbitTipWidth, missingBit, NO_TOOL_WORDS, cutLengthNote } from './tool-table.js'; // TASK 1082 (BUG-732): a V-bit's flat tip, for its profile (not its key); TASK 1111: an operation without a bit

const round6 = (n) => Math.round(Number(n) * 1e6) / 1e6;
const isSet = (d) => d != null && d !== 'unset' && Number.isFinite(Number(d));
const depthOf = (d) => (isSet(d) ? round6(d) : 'unset');

/** A length in the document unit as an operation's words write it ("6 mm", "0.25 in", 1/16 in in Fractional): TASK 757, the one length-format decider (lengthText,
 *  TASK 728) at the cut card's precision (3 decimals while Length precision is Auto: its fields, its depth chips and the Export list show the same digits),
 *  trailing zeros dropped, the unit written after it as the card's notes write it. */
export function lengthLabel(mm) {
  const u = docUnit();
  return `${lengthText(mm, { unit: u, show: 'field' })} ${u}`;
}

/** A tool's name: "¼″ end mill", "6 mm ball nose", "⅛″ 60° V-bit" (a bit of a BIT_PRESETS size goes by its fraction). TASK 842: a bit picked from the tool
 *  table goes by its NAME ("1/8 upcut"); a tapered bit without one by its tip and its taper per side ("1 mm 3.5° tapered ball nose"). */
function toolName(tool) {
  if (tool.name) return tool.name;
  const preset = BIT_PRESETS.find((p) => Math.abs(p.value - tool.dia) < 1e-6);
  const size = tool.dia > 0 ? (preset ? `${preset.label}″` : lengthLabel(tool.dia)) : 'no bit size';
  return [size, tool.angle != null ? angleText(tool.angle, { show: 'deg' }) : null, CUTTER_SHAPES.find((s) => s.id === tool.shape).label].filter(Boolean).join(' ');
}

/** The TOOL of a stored record: null for a type that is not cut (Guide, Stock); else { key, shape, dia, angle, label } (label: its name, toolName). */
export function toolOf(rec) {
  const t = rec && cutTypeById(rec.cutType);
  if (!t || t.opRank === 0) return null;
  const shape = CUTTER_SHAPES.some((s) => s.id === rec.cutterShape) ? rec.cutterShape : 'endmill';
  const dia = Number(rec.toolDia) > 0 ? round6(rec.toolDia) : 0;
  const tapered = isTaperedCutter(shape); // TASK 842: a tapered bit's tool is also its cone (taper per side, shank)
  const angle = shape === 'vbit' ? Number(rec.cutterAngle) || 90 : tapered ? round6(Number(rec.taperAngle) || 0) : null;
  const corner = shape === 'bowl' ? round6(Number(rec.cornerRadius) || 0) : null; // TASK 852: a bowl bit's corner radius makes another tool
  const shank = tapered ? round6(Number(rec.shankDia) || 0) : null;
  const name = typeof rec.bitName === 'string' && rec.bitName ? rec.bitName : null; // TASK 842: a table bit's name (its copy in the record): two bits of one size are two tools
  const tool = { key: `${shape}|${dia}|${angle ?? ''}${tapered ? `|${shank}` : ''}${corner != null ? `|c${corner}` : ''}${name ? `|${name}` : ''}`, shape, dia, angle, ...(tapered ? { shank } : {}), ...(corner != null ? { corner } : {}), ...(name ? { name } : {}) };
  if (shape === 'vbit') tool.tip = vbitTipWidth(rec); // TASK 1082 (BUG-732): its flat tip shapes its groove (#core cutter-profile); not in its key (the tool it was)
  return { ...tool, label: toolName(tool) };
}

// TASK 812: the SETTINGS FIELDS, each computed from a stored record in ONE place: `eff` = effectiveCutRecord(rec), `rec` = the stored record. A cut type
// DECLARES which of them it has (shaper.js CUT_TYPES[].fields, the one table: docs/OPERATIONS-MODEL.md 1.5); a field answers undefined when it adds nothing (the
// key stays the one before the setting existed). The ORDER of a type's `fields` is the order of the key's settings.
const SETTING_FIELDS = {
  depth: (rec) => depthOf(rec.cutDepth),
  offset: (rec, eff) => (eff.levelsOp === 'contour' && !(Number(rec.cutOffset) || 0) ? undefined : round6(Number(rec.cutOffset) || 0)), // TASK 1075: a Contour's offset (0 adds nothing: its key before 1075)
  bit: (rec) => round6(Number(rec.toolDia) || 0), // TASK S1: a type that is not cut has no tool, yet a Guide's bit is written to the file (its settings)
  steps: (rec, eff) => {
    if (eff.terraceAs) { // a sloped Roughing (TASK 714's stepped cut): the step depth, or the adaptive resolution (#core terraceOptions: what the terraces are made with)
      const o = terraceOptions(eff);
      return o.deviation != null ? { deviation: round6(o.deviation) } : { step: round6(Number(o.step) > 0 ? o.step : STEP_DEPTH.defaultMm) };
    }
    if (eff.levelsOp === 'contour' && hasLevels(eff) && adaptiveHeights(eff)) return { leftover: round6(contourLeftover(eff)), step: round6(contourStep(eff)), min: round6(contourMinStep(eff)) }; // TASK 1154: + its Step depth (the widest spacing) and Minimum step // TASK 1124: a relief Contour's Adaptive heights: its Leftover (off: its step, the key of before)
    if (eff.levelsOp) return { step: round6(Number(rec.stepDepth) > 0 ? rec.stepDepth : eff.levelsOp === 'contour' ? LEVELS.contourStepMm : STEP_DEPTH.defaultMm) }; // TASK 792: Roughing / Contour
    return undefined;
  },
  rest: (rec, eff) => (eff.levelsOp && restMachining(eff) ? { ignore: round6(restIgnoreOf(eff)) } : undefined), // TASK 1154: Only cut what is left (off adds nothing)
  stock: (rec, eff) => { // TASK 1154: a Roughing's / Contour's Stock to leave (each 0 adds nothing; TASK 792's `allowance` was a Roughing's sides)
    const sides = stockSidesOf(eff), floor = stockFloorOf(eff);
    return sides || floor ? { ...(sides ? { sides: round6(sides) } : {}), ...(floor ? { floor: round6(floor) } : {}) } : undefined;
  },
  layout: (rec, eff) => (eff.levelsOp === 'roughing' && hasLevels(eff) && roughLayout(eff) === 'nested' ? 'nested' : undefined), // TASK 792 (owner turn 2604): the Nested layout (Terraces, the default, adds nothing)
  order: (rec, eff) => (eff.levelsOp === 'roughing' && hasLevels(eff) && roughOrder(eff) !== ROUGH_ORDER.defaultId ? roughOrder(eff) : undefined), // TASK 1077: Deepest first (Shallow first, the default, adds nothing)
  minWidth: (rec, eff) => (eff.levelsOp === 'roughing' && hasLevels(eff) && roughLayout(eff) === 'terraces' && Number(rec.minTerraceWidth) > 0 ? round6(rec.minTerraceWidth) : undefined), // TASK 792: the Min terrace width (0 adds nothing)
  smoothing: (rec, eff) => (eff.levelsOp && smoothingOf(eff.levelsOp, rec.smoothing) !== smoothingOf(eff.levelsOp, undefined) ? round6(smoothingOf(eff.levelsOp, rec.smoothing)) : undefined), // TASK 809: a Smoothing other than the operation's default (the default adds nothing)
  walls: (rec, eff) => (eff.levelsOp === 'contour' && (rec.walls === 'all' || rec.walls === 'sloped') && rec.walls !== wallsDefault(eff) ? rec.walls : undefined), // TASK 810: a Contour's which walls off its default (today's choice adds nothing)
  heights: (rec, eff) => { // TASK 810: a Roughing / Contour's Heights, each off its default (the Surface, the part's depth, no floor allowance add nothing)
    if (!eff.levelsOp) return undefined;
    const o = {};
    if (Number(rec.topDepth) > 0) o.top = round6(rec.topDepth);
    if (rec.bottomDepth != null && Number(rec.bottomDepth) > 0) o.bottom = round6(rec.bottomDepth);
    if (Number(rec.floorAllowance) > 0) o.floor = round6(rec.floorAllowance);
    return Object.keys(o).length ? o : undefined;
  },
  split: (rec, eff) => { // TASK 888: Split into files (Off adds nothing): its mode and number (split-files.js splitOf; an unset number = its default, by the unit)
    const sp = eff.levelsOp ? splitOf(rec, docUnit()) : null;
    return sp ? { mode: sp.mode, every: sp.mode === 'depth' ? round6(sp.every) : sp.every } : undefined;
  },
  boundary: (rec, eff) => { // TASK 810: a Roughing's machining boundary (a part with levels), each part off its default (Silhouette, Outside, the calculated offset add nothing)
    if (eff.levelsOp !== 'roughing' || !hasLevels(eff)) return undefined;
    const b = boundaryOf(rec), o = {};
    if (b.kind !== ROUGH_BOUNDARY.defaultKind) o.kind = b.kind;
    if (b.kind === 'shape' && b.shape) o.shape = b.shape;
    if (b.tool !== ROUGH_BOUNDARY.defaultTool) o.tool = b.tool;
    if (b.offset != null) o.offset = round6(b.offset);
    return Object.keys(o).length ? o : undefined;
  },
  supports: (rec, eff) => { // TASK 1122: a Roughing's supports (a part with levels; Off adds nothing): the spec (#core/supports.js supportsOf), its own file included
    const sp = eff.levelsOp === 'roughing' && hasLevels(eff) ? supportsOf(rec) : null;
    return sp ? { shape: sp.shape, size: round6(sp.size), x: round6(sp.sx), y: round6(sp.sy), ...(sp.shape === 'lines' ? { dir: sp.dir } : {}), at: [round6(sp.x), round6(sp.y)], by: sp.by, ...(sp.file ? { file: true } : {}) } : undefined;
  },
  hold: (rec, eff) => { // TASK 742: a held cut's mode and its values (Off adds nothing)
    const m = holdMode(eff);
    if (m === 'tabs') return { mode: m, count: rec.tabCount === 'auto' || !(Number(rec.tabCount) >= 1) ? 'auto' : Math.floor(Number(rec.tabCount)), width: round6(rec.tabWidth), ...(tabsHaveThickness(rec.cutType) ? { thickness: round6(rec.holdThickness) } : {}) }; // TASK 775: an On line cut's tabs have no thickness
    if (m === 'skin') return { mode: m, thickness: round6(rec.holdThickness) };
    return undefined;
  },
  clearing: (rec, eff) => { // TASK 745: a programmed pocket's clearing and the values it is computed with (Freehand adds nothing: the key is the one before 745)
    const pat = clearingPattern(eff);
    if (pat === 'freehand') return undefined;
    const c = clearingSettings(eff);
    // TASK 750: no step-downs here; Loop on adds `loop` (off adds nothing); TASK 812: the Loop's arm pitch (it changes the cuts: pocket-clearing.js; the default adds nothing)
    return { pattern: pat, stepover: round6(c.stepoverPct), allowance: round6(c.allowance), ...(pat === 'raster' ? { angle: c.angle === 'auto' ? 'auto' : round6(c.angle) } : {}), ...(c.loop ? { loop: true, ...(c.pitch !== POCKET_CLEARING.loopPitch.default ? { loopPitch: round6(c.pitch) } : {}) } : {}) };
  },
};

/** The SETTINGS of a record that make two records one operation (the settings its type declares, CUT_TYPES[].fields, base mm), or null for a type that declares none. */
export function settingsOf(rec) {
  const t = rec && cutTypeById(rec.cutType);
  if (!t || !t.fields.length) return null;
  const eff = effectiveCutRecord(rec);
  const s = {};
  for (const f of t.fields) { const v = SETTING_FIELDS[f](rec, eff); if (v !== undefined) s[f] = v; }
  return s;
}

/** The operation key of a stored record: tool + cut type + settings (Guide / Stock: the type alone). */
export function opKeyOf(rec) {
  const tool = toolOf(rec);
  return JSON.stringify([tool ? tool.key : null, rec.cutType, settingsOf(rec)]);
}

const rankOf = (op) => op.rank ?? (cutTypeById(op.cutType) || {}).opRank ?? 9; // TASK 792: a Roughing / Contour operation's rank is derived (planOperations)
const cutSettings = (op) => ((cutTypeById(op.cutType) || {}).opRank > 0 ? op.settings : null); // TASK S1: a Guide's settings (declared since S1) never order it: what is not cut keeps the plan's order
const depthNum = (op) => { const s = cutSettings(op); return s && isSet(s.depth) ? s.depth : Infinity; };
const shapeIndex = (tool) => CUTTER_SHAPES.findIndex((s) => s.id === tool.shape);
const toolKeyOf = (op) => (op.missingBit ? '__missing__' : op.tool ? op.tool.key : '');
// inside one tool: on line, pockets, inside, outside (opRank); shallow before deep; the smaller offset; the plan's order
const offsetNum = (op) => { const s = cutSettings(op); return (s && s.offset) || 0; };
const inTool = (a, b) => rankOf(a) - rankOf(b) || depthNum(a) - depthNum(b) || offsetNum(a) - offsetNum(b) || (a.first === b.first ? 0 : a.first - b.first); // TASK S2: an empty operation has no file place (Infinity): after the others

/** The DEFAULT order of `ops` (see the header). */
export function defaultOpOrder(ops) {
  const tools = new Map(); // tool key ('' = not cut; '__missing__' = no tool yet) → { tool, missing, ops, rank }
  for (const op of ops) {
    const k = toolKeyOf(op);
    if (!tools.has(k)) tools.set(k, { tool: op.tool, missing: Boolean(op.missingBit), ops: [], rank: -1 });
    const g = tools.get(k);
    g.ops.push(op); g.rank = Math.max(g.rank, rankOf(op));
  }
  const byTool = (a, b) => (!a.tool && !a.missing ? -1 : !b.tool && !b.missing ? 1 : a.missing !== b.missing ? (a.missing ? 1 : -1) : a.rank - b.rank || a.tool.dia - b.tool.dia || shapeIndex(a.tool) - shapeIndex(b.tool) || (a.tool.angle ?? 0) - (b.tool.angle ?? 0));
  return [...tools.values()].sort(byTool).flatMap((g) => g.ops.sort(inTool));
}

/** `ops` in the order `keys`; an operation not in it slots in by the default rule (see the header). */
export function orderOps(ops, keys) {
  const def = defaultOpOrder(ops.slice());
  const byKey = new Map(ops.map((op) => [op.key, op]));
  const out = [];
  for (const k of keys) if (byKey.has(k) && !out.includes(k)) out.push(k);
  if (!out.length) return def;
  def.forEach((op, i) => {
    if (out.includes(op.key)) return;
    const sameTool = out.map((k, at) => ({ op: byKey.get(k), at })).filter((x) => toolKeyOf(x.op) === toolKeyOf(op));
    let at = 0;
    if (sameTool.length) { const later = sameTool.find((x) => inTool(op, x.op) < 0); at = later ? later.at : sameTool[sameTool.length - 1].at + 1; }
    else for (let j = i - 1; j >= 0; j--) { const p = out.indexOf(def[j].key); if (p >= 0) { at = p + 1; break; } }
    out.splice(at, 0, op.key);
  });
  return out.map((k) => byKey.get(k));
}

/** TASK 1154 (round 2): a Roughing's / Contour's Stock to leave on its Operations row, in the card's own names (param-hints.js stockSides / stockFloor, the one wording
 *  source): ", stock to leave: sides 0.5 mm, floor 0.3 mm" (each 0 left out; the floor alone: ", stock to leave: floor 0.3 mm"). */
export function stockWords(stock, len) {
  const sidesL = hintLabel('stockSides'), floorL = hintLabel('stockFloor'), head = sidesL.slice(0, sidesL.indexOf(':') + 1).toLowerCase(); // "stock to leave:"
  const parts = [...(stock.sides ? [`${sidesL.slice(sidesL.indexOf(':') + 2)} ${len(stock.sides)}`] : []), ...(stock.floor ? [`${floorL.slice(floorL.indexOf(':') + 2)} ${len(stock.floor)}`] : [])];
  return parts.length ? `, ${head} ${parts.join(', ')}` : '';
}
/** TASK 1163 (owner rulings turns 4947-4959: "the card title / row say which"): THE words of what an operation holds, from its targets ({ kind, id, pick? }: its records', or
 *  cut-plan.js targetOf of its memberships): a VECTOR (the line tapped, pick 'outline': that loop alone) = "shape(s)"; an AREA (a tap inside: the loop with its holes,
 *  every membership saved before 1163) = "region(s)", the row's word before 1163, so a saved operation reads exactly as before and a saved Outside that still cuts its
 *  holes automatically says "1 region" where a new one says "1 shape"; open lines alone = "path(s)". Mixed: "1 region, 2 shapes". Without a vector: the words before 1163. */
export function shapesWords(targets) {
  const n = targets.length, vec = targets.filter((t) => t && t.pick === OUTLINE_PICK).length, chains = targets.filter((t) => t && t.kind === 'chain').length;
  const pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  if (!vec) return chains === n ? pl(n, 'path') : pl(n, 'region');
  return [n - vec - chains ? pl(n - vec - chains, 'region') : null, pl(vec, 'shape'), chains ? pl(chains, 'path') : null].filter(Boolean).join(', ');
}
/** TASK S2: the sub-line of an operation with no shapes yet (docs/OPERATIONS-MODEL.md section 0). */
export const EMPTY_WORDS = 'no shapes yet: click shapes to add';
// the words of an operation: { depthText, detail, regions, rowText, label }
function describe(op) {
  const len = lengthLabel;
  const type = cutTypeById(op.cutType);
  const typeLabel = (type && type.menuLabel) || op.cutType;
  const s = op.cutType === 'stock' ? {} : op.settings || {}; // the Stock: its plain row. TASK 825 (V4): a Guide's words show the values that make it its own operation (S1: depth / offset / bit are written per element), as the cut types show theirs
  const regions = shapesWords(op.records.map((r) => r.target)); // TASK 1163: a vector says shape(s), an area region(s)
  // TASK 1153 (PART 5): a Roughing's / Contour's Depth with no value IS From model (each shape to its own model depth): the row says so in the card's and the canvas chip's words
  // (param-hints.js depthFromModel, ONE label), not "depth unset"
  let depthText = s.depth === undefined ? null : s.depth === 'unset' ? (type && type.levelsOp ? hintLabel('depthFromModel') : 'depth unset') : len(s.depth);
  if (op.cutType === 'guide' && s.depth === 'unset') depthText = null; // TASK 825 (V4): a Guide drawn without a depth keeps its plain row (every Guide starts so: nothing to tell apart)
  let detail = null;
  if (type && type.levelsOp) { // TASK 792: a Roughing / Contour operation: its levels (the depths its cuts are made at, from the derivation) and the step / resolution
    const levelsOf = (r) => [...new Set(r.cuts.map((c) => Number(c.terrace ? c.terrace.depth : c.rec && c.rec.cutDepth)).filter(Number.isFinite))];
    const counts = op.records.map((r) => levelsOf(r).length), depths = op.records.flatMap(levelsOf);
    if (depths.length) depthText = `${Math.min(...depths) === Math.max(...depths) ? '' : len(Math.min(...depths)).split(' ')[0] + '–'}${len(Math.max(...depths))}`;
    const lo = Math.min(...counts), hi = Math.max(...counts);
    if (counts.length) detail = `${lo === hi ? lo : `${lo}–${hi}`} level${hi === 1 ? '' : 's'}` + (s.steps && s.steps.deviation != null ? `, adaptive ${(resolutionLevel(s.steps.deviation) || { label: 'Custom' }).label}` : '')
      + (s.steps && s.steps.leftover != null ? `, adaptive heights ${(CONTOUR_LEFTOVER.levels.find((l) => Math.abs(l.mm - s.steps.leftover) < 1e-9) || { label: 'Custom' }).label}` : '') // TASK 1124
      + (s.stock ? stockWords(s.stock, len) : '') + (s.layout ? ', nested' : '') + (s.order ? `, ${ROUGH_ORDER.choices.find((c) => c.id === s.order).label.toLowerCase()}` : ''); // TASK 1077: Deepest first (its declared label); TASK 1154: its Stock to leave (stockWords)
  }
  if (s.hold) { // a held operation: its pass and its gap strips (summed over its regions), from the derivation
    const holds = op.records.map((r) => (r.cuts.find((c) => c.hold && c.hold.role !== 'strip') || {}).hold).filter(Boolean);
    const pass = holds.find((h) => h.role === 'pass');
    const stroke = holds.find((h) => h.role === 'stroke'); // TASK 775: an On line cut's tabs (its strokes; the gaps between them left uncut)
    if (stroke) { const tabs = holds.filter((h) => h.role === 'stroke').reduce((t, h) => t + h.count, 0); detail = `${tabs} tab${tabs === 1 ? '' : 's'} (gaps ${len(stroke.width)} left uncut)`; }
    if (pass) {
      const gaps = op.records.reduce((sum, r) => sum + r.cuts.filter((c) => c.hold && c.hold.role === 'strip').length, 0);
      depthText = pass.mode === 'skin' ? `pass ${len(pass.depth)}` : `pass ${len(pass.depth)} + gaps ${len(Number(pass.fullDepth))}`;
      detail = pass.mode === 'skin' ? `onion skin ${len(pass.thickness)}` : `${gaps} gap${gaps === 1 ? '' : 's'} (tabs ${len(pass.width)} wide, ${len(pass.thickness)} thick)`;
    }
    // TASK 1153: what the card's note said of a refused or short Hold part, on the row (THE words: cut-plan.js holdRefusalWords / holdShortfallWords)
    const refused = holds.filter((h) => h.role === 'refused');
    if (refused.length) detail = (detail ? detail + ', ' : '') + holdRefusalWords(refused[0]) + (holds.length > 1 ? ` (on ${refused.length} of ${holds.length})` : '');
    const short = holds.map(holdShortfallWords).find(Boolean);
    if (short) detail = (detail ? detail + ', ' : '') + short;
  }
  let typeWords = typeLabel;
  if (s.clearing) { // TASK 745: a programmed pocket: "Pocket (spiral)" and its clearing from the derivation ("spiral, 12 turns in 1 line + wall"), summed words per region
    const sums = op.records.map((r) => (r.cuts.find((c) => c.clearing && c.clearing.summary) || {}).clearing).filter(Boolean); // the cut that carries the plan (TASK 749: a Spiral's last line)
    typeWords = `${typeLabel} (${POCKET_CLEARING.patterns.find((p) => p.id === s.clearing.pattern).label.toLowerCase()})`; // TASK 749: the pattern's own label
    const words = [...new Set(sums.filter((c) => c.role !== 'refused').map((c) => clearingWords(c.summary)))];
    const refused = sums.filter((c) => c.role === 'refused');
    // TASK 1153: why a clearing (or its Loop) was refused, on the row (the card's note said it; THE words: cut-plan.js CLEARING_REFUSED)
    const why = (k) => CLEARING_REFUSED[k] || k;
    const loopRefused = sums.map((c) => c.role !== 'refused' && c.summary && c.summary.loopRefused).find(Boolean);
    detail = [words.join('; '), refused.length ? `refused${sums.length > 1 ? ` on ${refused.length}` : ''}: ${why(refused[0].refused)}; cut as Freehand` : null, loopRefused ? `loop refused: ${why(loopRefused)}` : null].filter(Boolean).join(', ') || null;
  }
  if (s.offset) detail = (detail ? detail + ', ' : '') + `offset ${len(s.offset)}`;
  if (op.cutType !== 'stock' && !op.tool && !op.missingBit && s.bit > 0 && Math.abs(s.bit - defaultCutRecord().toolDia) > 1e-6) detail = (detail ? detail + ', ' : '') + `bit ${len(s.bit)}`; // TASK 825 (V4): a Guide's own bit (it is no tool heading: a Guide is not cut) when it is not the default one
  // TASK 1153: deeper than its bit's cutting length (tool-table.js cutLengthNote, the card's note line: never a refusal, but the cut is not what the bit can do), on the row
  const deepest = Math.max(0, ...op.records.flatMap((r) => r.cuts.map((c) => Number(c.terrace ? c.terrace.depth : c.hold && c.hold.fullDepth != null ? c.hold.fullDepth : c.rec && c.rec.cutDepth)).filter(Number.isFinite)));
  const deep = op.records.length && deepest > 0 ? cutLengthNote(op.records[0].rec, deepest, docUnit()) : null;
  if (deep) detail = (detail ? detail + ', ' : '') + deep;
  const what = [typeWords, depthText].filter(Boolean).join(' · ');
  const tail = detail ? ` · ${detail}` : '';
  return { typeLabel, depthText, detail, regions,
    rowText: what,                                                             // the row (the tool is its heading)
    label: `${op.tool ? op.tool.label + ' · ' : ''}${what} (${regions})${tail}` }; // "¼″ end mill · Pocket · 6 mm (3 regions)"
}

/** The heading of a run of operations with this tool: "Change to ¼″ end mill", or "Not cut" (Guide / Stock). */
export const toolHeading = (tool) => (tool ? `Change to ${tool.label}` : 'Not cut');

// TASK 792: a Roughing / Contour operation ranks as the plain cuts it makes (pockets 2, inside 3, outside 4: an outline's roughing frees the part); a Contour (the finish) after them
function levelsRank(op) {
  const t = cutTypeById(op.cutType);
  if (!t || !t.levelsOp) return undefined;
  const ranks = op.records.flatMap((r) => r.cuts.map((c) => (cutTypeById(c.rec && c.rec.cutType) || {}).opRank)).filter(Number.isFinite);
  return Math.max(t.opRank, ...ranks) + (t.levelsOp === 'contour' ? 0.5 : 0);
}
// each entry's cuts (#core/stepped-cut deriveCuts, as the exporter, Prepare and the 3D Review derive them), grouped by operation id: Map(opId -> [{ planKey, target, pick, rec, cuts, i }])
// TASK 817: read off the GENERATED paths (cut-plan.js entryPathsOf: the same derivation, made in the background on OK); an entry whose paths are not there yet adds
// its operation to `pending` and gives no cuts. `direct`: derived here, at once (the v2 migration's order, a document being read; no sketch: nothing to derive).
function entryCutsByOp(state, entries, geo = null, { pending = null, outOfDate = null, direct = false, opId = null, nothing = null } = {}) { // TASK 1153: `nothing` = Map(opId -> [why]): the entries that make nothing, and why (nothingToCutWords)
  const ents = (entries || []).filter((e) => e && e.target && e.rec && e.rec.cutType);
  const byOp = new Map();
  if (!ents.length) return byOp;
  const g = geo || plannedGeometry(state, ents);
  const { loops, loopPolys, owned } = g;
  const ctx = direct ? null : g.ctx || (g.ctx = pathsCtx(state, g));
  ents.forEach((e, i) => {
    let cuts;
    if (direct) cuts = deriveCuts(e.target, effectiveCutRecord(e.rec), state, loops, loopPolys, owned) || [];
    else {
      const it = entryItemOf(e.target, e.rec, ctx, { opId: opId || e.opId, item: e.key }); // (read for its operation: the open one's are generated on OK; TASK S3: for its membership)
      const d = it === undefined ? undefined : it.paths;
      if (d === undefined) { // TASK S3: OUT OF DATE (its inputs changed since it was generated: nothing is generated until Recalculate), else generating
        if (outOfDate && entryOutOfDate(e.target, e.rec, ctx, e.key, opId || e.opId)) outOfDate.add(e.opId); else if (pending) pending.add(e.opId);
        return;
      }
      cuts = d ? d.cuts : [];
      if (!cuts.length && nothing) { const why = nothingToCutWords(e.rec, it.levels); if (why) nothing.set(e.opId, [...(nothing.get(e.opId) || []), why]); }
    }
    if (!cuts.length) return;
    if (!byOp.has(e.opId)) byOp.set(e.opId, []);
    byOp.get(e.opId).push({ planKey: e.planKey, target: e.target, pick: parseKey(e.planKey), rec: e.rec, cuts, i }); // TASK 792: a Contour's planKey is `contour:<part key>`
  });
  return byOp;
}

/**
 * describeOperations(state, entries = planEntries(), frame = null, { every = true } = {}) → the STORED operations (operations-store.js, in list order) with their cuts and words on the solved sketch
 * `state`: [{ key (= id), id, tool, cutType, settings, records: [{ planKey, target, rec, cuts }], first, label, rowText, depthText, detail, regions, heading }]
 * (the words in the doc unit at the Length precision setting). A shape that derives to no cut (a stale target) is in no row; an operation none of whose shapes
 * derives a cut is not listed (S1: the list as before) unless `every` (TASK S2, the default: Prepare's list shows every stored operation, an empty one, one that cuts
 * nothing; the export's list of its ticked entries passes every: false, only the operations with cuts in them). TASK 798: + `on` (its tick, cut-plan.js isTicked) and `tickable` (false for the Stock: always exported, the
 * board every file is placed by); `frame` = the whole plan's entries when `entries` are the ticked ones (the hole ownership stays the whole plan's, as the export).
 */
/** TASK 898 (owner turns 3710-3712): THE NUMBER of each operation in the Operations list, and so in a file's name (export-payload.js tickedNamePart /
 *  chunkFileName): its place among the CUTTING operations, 1, 2, 3 ... in list order; the Stock is UNNUMBERED (null: a header-like row at the top of the list, as a
 *  setup's stock in Fusion CAM), so a design's operations keep their numbers whether it has a Stock or not. `ops` = the stored operations in list order (their
 *  `type`). -> Map(id -> number | null). */
export function listNumbers(ops) {
  const out = new Map();
  let n = 0;
  for (const op of ops) out.set(op.id, op.type === STOCK_TYPE_ID ? null : ++n);
  return out;
}

/** TASK 1164: depth-group chunks for a split operation's collapsible sub-list in the Operations list. */
function opChunks(stored, records, unit) {
  if (!records.length || !(cutTypeById(stored.type) || {}).levelsOp) return null;
  const cuts = records.flatMap((r) => r.cuts || []);
  const split = splitOf(stored.settings, unit);
  const supDepths = cuts.filter((c) => isSupportPass(c)).map(elementDepth);
  const own = Boolean(stored.settings && stored.settings.supportFile === true && cutTypeHasParam(stored.type, 'supports') && supDepths.length > 0);
  if (!split && !own) return null;
  const nonSupDepths = cuts.filter((c) => !isSupportPass(c)).map(elementDepth);
  const by = split || { mode: 'levels', every: Math.max(1, levelsOf(nonSupDepths).length) };
  const chunks = chunksOf(nonSupDepths, by).map((c) => ({ mode: by.mode, every: by.every, ...c }));
  const ordered = stored.type === 'roughing' && roughOrder(stored.settings) === 'deepest' ? [...chunks].reverse() : chunks;
  const off = new Set(Array.isArray(stored.offChunks) ? stored.offChunks : []);
  const out = ordered.map((c) => {
    const key = chunkKey(c);
    const passCount = cuts.filter((cut) => chunkKeyOfCut(cut, ordered, { supportsOwn: own }) === key).length;
    const label = c.mode === 'depth' ? `${lengthText(c.from, { fractions: false })}-${lengthText(c.to, { show: 'unit', fractions: false })}` : (c.first === c.last ? `level ${c.first}` : `levels ${c.first}-${c.last}`);
    return { key, chunk: c, label, passCount, subText: `${passCount} pass${passCount === 1 ? '' : 'es'}`, on: !off.has(key) };
  });
  if (own) out.push({ key: 'supports', chunk: { mode: 'supports' }, label: 'supports', passCount: supDepths.length, subText: `${supDepths.length} pass${supDepths.length === 1 ? '' : 'es'}`, on: !off.has('supports') });
  return out;
}

export function describeOperations(state, entries = planEntries(), frame = frameEntries(), { every = true } = {}) { // TASK 1111: the frame by default (an operation without a bit keeps its holes)
  const numbers = listNumbers(storeOps()); // TASK 898: the list's numbers (the Stock none)
  const ents = (entries || []).filter((e) => e && e.target && e.rec && e.rec.cutType);
  const pending = new Set(); // TASK 817: the operations whose paths are being generated (or, open, wait for their OK)
  const outOfDate = new Set(); // TASK S3: the operations whose inputs changed since they were generated (Recalculate)
  const nothing = new Map(); // TASK 1153: why an operation's shapes make nothing (its row says it)
  const byOp = entryCutsByOp(state, entries, frame && frame.length > ents.length ? plannedGeometry(state, frame.filter((e) => e && e.target && e.rec && e.rec.cutType)) : null, { pending, outOfDate, nothing }); // TASK 798: the whole plan's hole ownership
  const ops = [];
  for (const stored of storeOps()) {
    const records = (byOp.get(stored.id) || []).map(({ i, ...r }) => r);
    if (!records.length && !every && !pending.has(stored.id) && !outOfDate.has(stored.id)) continue; // TASK S2: an export's list (every: false): only what it cuts
    const storedRec = { cutType: stored.type, ...stored.settings };
    const noBit = missingBit(storedRec); // TASK 1111: an operation without a bit: no tool heading, no paths (cut-plan.js resolveEntry), its row asks for one
    const framed = noBit && (frame || []).find((e) => e && e.opId === stored.id); // TASK 1111: an operation without a bit has no records: its words read its frame entry (a relief's depth)
    const rec = records.length ? records[0].rec : framed ? framed.rec : storedRec; // TASK S2: EVERY operation is listed (an empty one, one that cuts nothing), with its own settings
    const op = { key: stored.id, id: stored.id, tool: noBit ? null : toolOf(storedRec), missingBit: noBit, cutType: stored.type, settings: settingsOf(rec), records, shapes: stored.geometry.map((r) => r.key), first: records.length ? byOp.get(stored.id)[0].i : Infinity, on: stored.type === STOCK_TYPE_ID || stored.on !== false, suppressed: Boolean(stored.suppressed), tickable: stored.type !== STOCK_TYPE_ID, number: numbers.get(stored.id) }; // TASK 898: `number` = its list number (listNumbers; the Stock null); TASK 798: its tick (the Stock: always, not tickable); TASK S2: `shapes` = its geometry keys
    op.rank = levelsRank(op);
    op.pending = pending.has(stored.id); // TASK 817: its paths are not generated yet (its row spins while they are generating)
    op.outOfDate = outOfDate.has(stored.id); // TASK S3: its inputs changed since it was generated (its row's mark; Recalculate)
    Object.assign(op, describe(op), { heading: noBit ? NO_TOOL_WORDS : toolHeading(op.tool) });
    if (noBit) { const n = stored.geometry.length; op.regions = `${hintLabel('bitMissing')} · ${n ? `${n} shape${n === 1 ? '' : 's'}` : EMPTY_WORDS}`; } // TASK 1111: an operation without a bit asks for one (its card's words)
    else if (!stored.geometry.length) op.regions = EMPTY_WORDS; // TASK S2
    else if (op.pending || op.outOfDate) { const n = stored.geometry.length; op.regions = `${n} shape${n === 1 ? '' : 's'}`; } // TASK 817: what it cuts is told when its paths are there
    else if (!records.length) { const n = stored.geometry.length, why = [...new Set(nothing.get(stored.id) || [])].join('; '); op.regions = `${n} shape${n === 1 ? '' : 's'}: nothing to cut${why ? `: ${why}` : ''}`; } // TASK S2: listed all the same (it is opened from its row); TASK 1153: and why (the card's note said it)
    if (stored.suppressed) op.regions = 'suppressed'; // TASK 1132: the row's plain mark (it makes no records: its paths are not generated)
    const chunks = stored.suppressed ? null : opChunks(stored, records, docUnit()); // TASK 1164: collapsible depth-group sub-rows
    if (chunks && chunks.length) op.chunks = chunks;
    if (Array.isArray(stored.offChunks) && stored.offChunks.length) op.offChunks = [...stored.offChunks];
    ops.push(op);
  }
  return ops;
}

// an operation as the default-order rule reads it: { key, tool, cutType, settings, rank, first } (its shapes' records and cuts on `state`)
const EMPTY_STATE = Object.freeze({ joints: new Map(), shapes: [], constraints: [], profiles: [] });
// the loops of `state` and the loops the entries own (#core ownedLoopIds: never cut again as a hole)
function plannedGeometry(state, entries) {
  const { loops, loopPolys } = loopsWithPolygons(state);
  return { loops, loopPolys, owned: ownedLoopIds(entries, state, loops, loopPolys, CUT_TYPES) };
}
function orderView(state, op, entries, geo) {
  const recs = op.geometry.map((ref) => resolveEntry(planKeyOf(op, ref), recordOf(op, ref))).filter(Boolean);
  const storedRec = { cutType: op.type, ...op.settings };
  const rec = recs.length ? recs[0].rec : storedRec;
  const levels = Boolean((cutTypeById(op.type) || {}).levelsOp); // only a Roughing / Contour ranks by its cuts
  const mine = levels ? entries.filter((e) => op.geometry.some((ref) => e.planKey === planKeyOf(op, ref))) : [];
  const pending = new Set(); // TASK 817: a Roughing / Contour ranks by its GENERATED cuts: not there yet = its rank is not known (`unknown`)
  const records = [...(entryCutsByOp(state, mine.map((e) => ({ ...e, opId: 'x' })), levels ? geo() : null, { pending, direct: state === EMPTY_STATE, opId: op.id }).get('x') || [])];
  const unknown = pending.size > 0, derived = levelsRank({ cutType: op.type, records });
  if (levels && !unknown) LAST_RANK.set(op, derived);
  const was = unknown ? LAST_RANK.get(op) : undefined; // TASK 817: while its new paths are generating (or it is open), the rank its last generated cuts gave (`provisional`)
  const noBit = missingBit(storedRec);
  return { key: op.id, tool: noBit ? null : toolOf(storedRec), missingBit: noBit, cutType: op.type, settings: settingsOf(rec), rank: was !== undefined ? was : derived, first: Math.min(...op.geometry.map((r) => r.seq)), unknown, provisional: unknown && was !== undefined };
}
const LAST_RANK = new WeakMap(); // TASK 817: a stored operation -> the rank its generated cuts last gave
const OLD_GUIDE_KEY = JSON.stringify([null, 'guide', null]); // the one Guide operation's key before task S1 (a Guide declared no settings)
/**
 * migrationOrder(state, groups, storedOrder) -> the group keys in list order — TASK S1, docs/OPERATIONS-MODEL.md section 3 step 6: the v2 migration's operations
 * (`groups` = [{ key: the operation key, entries: [{ planKey, target, rec, n (the record's place in the plan) }] }]) ordered as the list showed them: orderOps over
 * the operations that derive a cut on the solved sketch `state` (as planOperations listed them before S1), in the stored order (old keys mapped by the caller; the
 * Guide key of before S1 stands for every Guide operation, in the default order); the groups that derive nothing (stale) after them, in plan order. Without a
 * state every group is listed (nothing is derived).
 */
export function migrationOrder(state, groups, storedOrder) {
  const all = groups.flatMap((g) => g.entries.map((e) => ({ ...e, opId: g.key }))).sort((a, b) => a.n - b.n);
  const byOp = state ? entryCutsByOp(state, all, null, { direct: true }) : new Map(); // TASK 817: a document being read is ordered at once (derived here)
  const views = [], stale = [];
  for (const g of groups) {
    const records = byOp.get(g.key) || [];
    if (state && !records.length) { stale.push(g.key); continue; }
    const rec = g.entries[0].rec;
    views.push({ key: g.key, tool: toolOf(rec), cutType: rec.cutType, settings: settingsOf(rec), rank: levelsRank({ cutType: rec.cutType, records }), first: records.length ? records[0].i : all.findIndex((e) => e.opId === g.key) });
  }
  const guides = defaultOpOrder(views.filter((v) => v.cutType === 'guide')).map((v) => v.key);
  const keys = (storedOrder || []).flatMap((k) => (k === OLD_GUIDE_KEY ? guides : [k]));
  return [...orderOps(views, keys).map((v) => v.key), ...stale];
}

/** TASK S1 (listOrder 'default', advisor ruling turn 2702): the stored operations' ids in the DEFAULT order (defaultOpOrder) on the solved sketch `state`: what the
 *  list is while the user has never reordered it, as before S1 (re-sorted after every change). TASK 817: { ids, waits }: `waits` = a Roughing's / Contour's rank waits
 *  for its generated cuts (cut-plan.js settleOrder sorts again when they are there); meanwhile `ids` sorts it by the rank its last generated cuts gave, or is null
 *  when it never had one. */
export function defaultOrderIds(state) {
  const st = state || EMPTY_STATE;
  const entries = planEntries();
  let g = null; const geo = () => g || (g = plannedGeometry(st, frameEntries())); // only a Roughing / Contour ranks by its cuts: the loops are read for one only; TASK 1111: the frame's ownership
  const views = storeOps().map((op) => orderView(st, op, entries, geo));
  const waits = views.some((v) => v.unknown);
  if (views.some((v) => v.unknown && !v.provisional)) return { ids: null, waits };
  return { ids: defaultOpOrder(views).map((v) => v.key), waits };
}

/** TASK S1: where a NEW operation (`draft` = { type, settings, geometry }) goes in the stored list: the default-order rule applied once (see the header), on the solved
 *  sketch `state` (a Roughing / Contour ranks by the cuts it makes). */
export function newOpIndex(state, draft) { return newOpPlace(state, draft).index; }
/** TASK 817: newOpIndex's place and whether it is final: { index, known } (known false: a Roughing's / Contour's rank waits for its generated cuts; the index is the
 *  rule applied with its type's own rank, and cut-plan.js places it again by the rule when its cuts are there). `without`: the id of a stored operation placed
 *  again (it is left out of the list it is placed in). */
export function newOpPlace(state, draft, { without = null } = {}) {
  const st = state || EMPTY_STATE;
  const ops = storeOps().filter((op) => op.id !== without);
  const entries = planEntries();
  const draftEntries = draft.geometry.map((ref) => { const pk = planKeyOf(draft, ref), e = resolveEntry(pk, recordOf(draft, ref)); return e ? { ...e, planKey: pk } : null; }).filter(Boolean);
  const draftFrame = draft.geometry.map((ref) => frameEntry(planKeyOf(draft, ref), recordOf(draft, ref))).filter(Boolean); // TASK 1111: its loops are its own whatever its bit
  let g = null; const geo = () => g || (g = plannedGeometry(st, [...frameEntries(), ...draftFrame]));
  const views = ops.map((op) => orderView(st, op, entries, geo));
  const mine = { ...orderView(st, { ...draft, id: '\u0000new' }, draftEntries, geo), key: '\u0000new' };
  const ordered = orderOps([...views, mine], ops.map((op) => op.id));
  return { index: ordered.indexOf(mine), known: !mine.unknown && !views.some((v) => v.unknown) };
}
