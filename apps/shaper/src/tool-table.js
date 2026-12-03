// apps/shaper/src/tool-table.js — TASK 842 (TASK 852: shown to the user as "My bits"; the bit TYPES (CUTTER_SHAPES) are its templates; code names and the storage key stay) (owner turns 3079-3081: "What about a tool table"; "Ballnoses, tapered too"; "Mm or inches right?"): Shaper's TOOL
// TABLE, the user's bit library. PURE model + its storage; the window is tool-table-window.js, the cut card's bit pick is cut-panel.js.
//
// A BIT = { id, name, type, unit, <the size fields of its type>, cutLength?, stepDepth?, notes? }:
//   type    a CUTTER_SHAPES id (shaper.js: end mill | ball nose | bowl | V-bit | tapered ball nose | tapered end mill); the type's `fields` declare its size fields:
//           diameter (mm) | cornerRadius (mm, a bowl bit: 0 < cornerRadius <= diameter / 2) | angle (a V-bit's INCLUDED angle, degrees) | tipDiameter, taperAngle (degrees PER SIDE), shankDiameter (a tapered bit)
//   unit    'mm' | 'in': the unit the bit was ENTERED in, declared once per bit (the owner: a 1/4 in bit stays "1/4 in", a 6 mm bit "6 mm", whatever the
//           document's unit). Every length is STORED in base mm, exactly as the units parser gives it (1/4 in = 0.25 x 25.4 mm), and shown in the bit's unit
//           (bitLengthText: an inch size that is an exact 64th as a fraction, else decimals), the other unit in brackets in the list (bitSizeText).
//   cutLength  the cutting length (the deepest the flutes reach, mm), optional: an operation deeper than it gets one plain note line (cutLengthNote; never blocks)
//   stepDepth  TASK 1104 (owner 2026-12-03: "For roughing it should be using a bit's default"): the bit's STEP DEPTH (mm), optional; empty = its diameter (a
//              tapered bit: its tip), the Origin's own rule (AutoPass's Pass Depth defaults to the bit diameter: docs/ORIGIN-MANUAL.md). A STARTING value only: a
//              Roughing that picks the bit starts its Step depth from it (bitPickFields); it is NOT part of the operation's copy of the bit (recordFieldsOf,
//              bitCopyState, the Updates never touch an operation's Step depth)
//   notes   free text, optional
// THE TABLE is saved ONCE for all the user's designs: the per-user settings store (#core/settings-manager.js, key SHAPER_TOOL_TABLE = { v: 1, bits: [...] }),
// which is this browser's local storage and, while the user is signed in, follows him to his other devices through his Google Drive (TASK 773: the key is a
// synced setting). Nothing stored (first use) = DEFAULT_BITS (the standard inch end mills; a stored table is never touched). A DOCUMENT never refers to the table for its cuts: an operation that picks a bit takes a COPY of its
// settings into its own record (recordFieldsOf: toolDia / cutterShape / cutterAngle / cornerRadius / taperAngle / shankDia, + bitId / bitName / cutLength), so a design opens and
// cuts the same after the bit is changed or deleted in the table. TASK 1085 (BUG-730): the copy is never changed silently, but a copy that differs from its bit
// is SAID (bitCopyState 'changed': the card's "Changed in My bits" + Update, the Operations list row's mark) and saving a changed bit in My bits asks whether the
// operations of the open design that use it take the new settings (Update, one undo step) or keep their copy.

import { CUTTER_SHAPES, cutTypeById } from './shaper.js';
import { parse as parseUnit, formatFraction, basePer } from '#core/units.js';
import SettingsManager, { lengthText, angleText } from '#core/settings-manager.js';
import { dbg } from '#core/debug.js';

export const TOOL_TABLE_KEY = 'SHAPER_TOOL_TABLE';
export const TOOL_TABLE_VERSION = 1;
export const BIT_UNITS = Object.freeze(['mm', 'in']);
/** TASK 852d: default V-bit flat tip width (0.02 in = 0.508 mm) for new V-bits and read-time fallback for stored V-bits/records without one. */
export const DEFAULT_VBIT_TIP_WIDTH_MM = 0.508;
/** The cut-record fields a bit sets (recordFieldsOf): the bit's copy in an operation. */
export const BIT_RECORD_FIELDS = Object.freeze(['bitId', 'bitName', 'toolDia', 'cutterShape', 'cutterAngle', 'tipWidth', 'cornerRadius', 'taperAngle', 'shankDia', 'cutLength']);
/** TASK 1111: the per-kind last-picked My-bits bit memory (one id per kind: roughing / contour / 2d). */
export const LAST_BIT_KEY = 'shaper-last-bit';
const NAME_MAX = 60;

/** A bit type's declaration (CUTTER_SHAPES entry), or null. */
export const bitType = (id) => CUTTER_SHAPES.find((s) => s.id === id) || null;
/** The size fields of a bit type (its declared `fields`). */
export const typeFields = (type) => (bitType(type) || { fields: [] }).fields;
const isTapered = (type) => typeFields(type).includes('taperAngle');

// an exact length from its text in a unit (the one parser, #core/units.js): '1/4' in -> 6.35 mm, '6' mm -> 6
const len = (text, unit) => parseUnit(text, unit);

/**
 * The bits a user starts with (first use: nothing stored): the standard inch END MILLS (owner turn 3184: 1/16, 1/8, 1/4, 3/8, 1/2 in). Every other kind of bit
 * (ball nose, bowl, V-bit, tapered) is a TYPE template: the user adds the sizes he owns (the window's Add bit). No cutting length is assumed.
 */
export const DEFAULT_BITS = Object.freeze([
  ...[['1-16', '1/16'], ['1-8', '1/8'], ['1-4', '1/4'], ['3-8', '3/8'], ['1-2', '1/2']].map(([id, f]) => ({ id: `em-${id}in`, name: `${f} in end mill`, type: 'endmill', unit: 'in', diameter: len(f, 'in') })),
].map((b) => Object.freeze(b)));

/**
 * TASK 1081 (owner 2026-11-30: "add common tools to add and I'll decide which I want to add in my table"): THE CATALOGUE of common bits for the Shaper Origin (the
 * shanks it takes: 1/8 in, 1/4 in, 6 mm, 8 mm), in the same BIT form as the table, ids 'cat-...' (stable), grouped by type in the CUTTER_SHAPES order. Each name is
 * its size + its type, as the window suggests it (suggestBitName). Every length is the units parser's base mm of the size as written in the bit's unit. No cutting
 * length (it differs from one bit to the next of the same size: the user types his own). NOTHING here is added by itself: an entry becomes a bit of the user's
 * table only by his Add in My bits (catalogueCopy: a copy with its own id); DEFAULT_BITS stays the first-use list and a stored table is never touched.
 * V-bit tip widths: the small flat a ground V point has (0.005 in on the sharp 30 / 60 degree engraving bits, 0.01 in on the wide 90 / 120 degree ones).
 */
const cat = (id, name, type, unit, sizes) => Object.freeze({ id: `cat-${id}`, name, type, unit,
  ...Object.fromEntries(Object.entries(sizes).map(([f, v]) => [f, typeof v === 'string' ? len(v, unit) : v])) }); // a length as its text in the bit's unit, an angle in degrees
const inSize = (f) => f.replace('/', '-'); // '1/8' -> '1-8' (an id part)
export const BIT_CATALOGUE = Object.freeze([
  ...['1/16', '1/8', '3/16', '1/4', '3/8', '1/2'].map((f) => cat(`em-${inSize(f)}in`, `${f} in end mill`, 'endmill', 'in', { diameter: f })),
  ...['3', '6', '8'].map((d) => cat(`em-${d}mm`, `${d} mm end mill`, 'endmill', 'mm', { diameter: d })),
  ...['1/16', '1/8', '1/4', '1/2'].map((f) => cat(`bn-${inSize(f)}in`, `${f} in ball nose`, 'ballnose', 'in', { diameter: f })),
  ...['3', '6'].map((d) => cat(`bn-${d}mm`, `${d} mm ball nose`, 'ballnose', 'mm', { diameter: d })),
  cat('bowl-1-4in', '1/4 in bowl bit, 1/16 in corner', 'bowl', 'in', { diameter: '1/4', cornerRadius: '1/16' }),
  cat('bowl-1-2in', '1/2 in bowl bit, 1/8 in corner', 'bowl', 'in', { diameter: '1/2', cornerRadius: '1/8' }),
  cat('vbit-30', '1/4 in 30° V-bit', 'vbit', 'in', { diameter: '1/4', angle: 30, tipWidth: '0.005' }),
  cat('vbit-60', '1/2 in 60° V-bit', 'vbit', 'in', { diameter: '1/2', angle: 60, tipWidth: '0.005' }),
  cat('vbit-90', '1/2 in 90° V-bit', 'vbit', 'in', { diameter: '1/2', angle: 90, tipWidth: '0.01' }),
  cat('vbit-120', '1/2 in 120° V-bit', 'vbit', 'in', { diameter: '1/2', angle: 120, tipWidth: '0.01' }),
  cat('tbn-1-32in', '1/32 in 3.6° tapered ball nose', 'taperball', 'in', { tipDiameter: '1/32', taperAngle: 3.6, shankDiameter: '1/4' }),
  cat('tbn-1-16in', '1/16 in 3.6° tapered ball nose', 'taperball', 'in', { tipDiameter: '1/16', taperAngle: 3.6, shankDiameter: '1/4' }),
  cat('tbn-0.5mm', '0.5 mm 5° tapered ball nose', 'taperball', 'mm', { tipDiameter: '0.5', taperAngle: 5, shankDiameter: '6' }),
  cat('tem-1-16in', '1/16 in 3.6° tapered end mill', 'taperflat', 'in', { tipDiameter: '1/16', taperAngle: 3.6, shankDiameter: '1/4' }),
  cat('tem-1mm', '1 mm 5° tapered end mill', 'taperflat', 'mm', { tipDiameter: '1', taperAngle: 5, shankDiameter: '6' }),
]);
const sameSize = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
/**
 * The bit of `bits` that IS this catalogue entry, or null: the same type and every size of that type equal (in base mm, so a 1/4 in bit and a 6.35 mm one are the
 * same bit), whatever its name (a renamed copy is still that bit: the catalogue shows it "in My bits" and offers no second Add).
 */
export function catalogueMatch(entry, bits) {
  const e = normalizeBit(entry), fields = typeFields(e.type);
  return bits.find((b) => b && b.type === e.type && fields.every((f) => b[f] != null && sameSize(Number(b[f]), e[f]))) || null;
}
/** The copy of a catalogue entry the user's Add puts in his table: its own new id, the entry's name (or, when a bit of his already has that name, the first free "name 2"). */
export const catalogueCopy = (entry, bits) => ({ ...normalizeBit(entry), id: newBitId(bits), name: unusedName(normalizeBit(entry).name, bits) });

/** A bit with ONLY the fields its type has (+ id, name, type, unit, cutLength, stepDepth, notes); anything else is dropped. Numbers stay as given (never rounded). */
export function normalizeBit(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const out = { id: String(b.id ?? ''), name: String(b.name ?? '').trim(), type: String(b.type ?? ''), unit: BIT_UNITS.includes(b.unit) ? b.unit : 'mm' };
  for (const f of typeFields(out.type)) out[f] = b[f] == null || b[f] === '' ? null : Number(b[f]);
  if (b.cutLength != null && b.cutLength !== '') out.cutLength = Number(b.cutLength);
  if (b.stepDepth != null && b.stepDepth !== '') out.stepDepth = Number(b.stepDepth); // TASK 1104: empty = none (its diameter: bitStepDepth)
  if (typeof b.notes === 'string' && b.notes.trim()) out.notes = b.notes;
  return out;
}

const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
/**
 * The ONE validation of a bit: [] when it is valid, else its plain refusal lines (one per problem). `others` = the other bits of the table (a name is used once:
 * the operation names and the tool changes say it).
 */
export function validateBit(raw, others = []) {
  const b = normalizeBit(raw), out = [];
  if (!b.name) out.push('Give the bit a name.');
  else if (b.name.length > NAME_MAX) out.push(`Keep the name to ${NAME_MAX} characters.`);
  else if (others.some((o) => o && o.id !== b.id && String(o.name).trim().toLowerCase() === b.name.toLowerCase())) out.push(`Another bit is already named “${b.name}”.`);
  const t = bitType(b.type);
  if (!t) { out.push('Pick the bit’s type.'); return out; }
  const has = (f) => t.fields.includes(f);
  if (has('diameter') && !positive(b.diameter)) out.push('The diameter must be more than 0.');
  if (has('cornerRadius')) {
    if (!positive(b.cornerRadius)) out.push('The corner radius must be more than 0.');
    else if (positive(b.diameter) && b.cornerRadius > b.diameter / 2 * (1 + 1e-12)) out.push('The corner radius can be at most half the diameter.');
  }
  if (has('angle') && !(positive(b.angle) && b.angle < 180)) out.push('The V-bit’s angle must be between 0° and 180°.');
  if (has('tipWidth')) {
    if (!positive(b.tipWidth)) out.push('The tip width must be more than 0.');
    else if (positive(b.diameter) && !(b.tipWidth < b.diameter)) out.push('The tip width must be smaller than the diameter.');
  }
  if (has('tipDiameter') && !positive(b.tipDiameter)) out.push('The tip diameter must be more than 0.');
  if (has('taperAngle') && !(positive(b.taperAngle) && b.taperAngle < 90)) out.push('The taper angle (per side) must be between 0° and 90°.');
  if (has('shankDiameter')) {
    if (!positive(b.shankDiameter)) out.push('The shank diameter must be more than 0.');
    else if (positive(b.tipDiameter) && !(b.shankDiameter > b.tipDiameter)) out.push('The shank must be wider than the tip.');
  }
  if (b.cutLength != null && !positive(b.cutLength)) out.push('The cutting length must be more than 0 (or empty).');
  if (b.stepDepth != null && !positive(b.stepDepth)) out.push('The step depth must be more than 0 (or empty).'); // TASK 1104
  return out;
}

/** The bit's DIAMETER as an operation takes it (its toolDia, written to the file as shaper:toolDia): a tapered bit's TIP (see recordFieldsOf). */
export const bitToolDia = (bit) => (isTapered(bit.type) ? bit.tipDiameter : bit.diameter);
/** TASK 852d: a V-bit record's tip width (mm), reading DEFAULT_VBIT_TIP_WIDTH_MM when an old record or Custom V-bit has none. */
export const vbitTipWidth = (rec) => (rec && Number(rec.tipWidth) > 0 ? Number(rec.tipWidth) : DEFAULT_VBIT_TIP_WIDTH_MM);

/**
 * The cut-record fields an operation takes from a bit (its COPY of the bit): bitId, bitName, cutterShape = the type, toolDia (a tapered bit: its TIP diameter:
 * the Origin offsets an inside / outside cut by half the toolDia, and the tip is what cuts at the bottom of the cut, on the line; the cone above it is the
 * wall's draft), cutterAngle (a V-bit), tipWidth (a V-bit: TASK 852d), cornerRadius (a bowl bit), taperAngle + shankDia (a tapered bit), cutLength (when set). A field the bit does not have is `undefined` (the
 * operation's own field is removed: setOpFields), except cutterAngle, which only a V-bit sets.
 */
export function recordFieldsOf(bit) {
  const b = normalizeBit(bit), tapered = isTapered(b.type);
  return {
    bitId: b.id, bitName: b.name, cutterShape: b.type, toolDia: bitToolDia(b),
    ...(b.type === 'vbit' ? { cutterAngle: b.angle, tipWidth: b.tipWidth } : { tipWidth: undefined }),
    cornerRadius: b.type === 'bowl' ? b.cornerRadius : undefined,
    taperAngle: tapered ? b.taperAngle : undefined,
    shankDia: tapered ? b.shankDiameter : undefined,
    cutLength: positive(b.cutLength) ? b.cutLength : undefined,
  };
}
/** TASK 1104: the STEP DEPTH a bit starts a Roughing with (mm): its own, else its diameter (a tapered bit: its TIP, bitToolDia), as the Origin's Pass Depth. */
export const bitStepDepth = (bit) => { const b = normalizeBit(bit); return positive(b.stepDepth) ? b.stepDepth : bitToolDia(b); };
/**
 * TASK 1104 (owner 2026-12-03: "For roughing it should be using a bit's default"): THE fields a PICK of `bit` in the Tool menu sets on an operation of type `cutType`:
 * its copy (recordFieldsOf), and on a ROUGHING (a levelsOp 'roughing' type) also its Step depth (bitStepDepth): one change, one undo step. Every other type
 * (a Contour keeps its own fine step) takes the copy only. The step depth is a starting value: the Updates (recordFieldsOf) never set it.
 */
export const bitPickFields = (bit, cutType) => ({ ...recordFieldsOf(bit), ...((cutTypeById(cutType) || {}).levelsOp === 'roughing' ? { stepDepth: bitStepDepth(bit) } : {}) });
/** TASK 1111: THE one rule of whether an operation type needs a My-bits tool (every cutting type: opRank > 0; not Stock or Guide). */
export const needsBit = (cutType) => { const t = cutTypeById(cutType); return Boolean(t && t.opRank > 0); };
/** TASK 1111: whether a record has a My-bits tool (its copy, even if the bit was later deleted from My bits). */
export const hasBit = (rec) => Boolean(rec && typeof rec.bitId === 'string' && rec.bitId);
/** TASK 1111: whether a record is a cutting operation with NO My-bits tool (makes no toolpath, asks the user to choose a tool). */
export const missingBit = (rec) => Boolean(rec && needsBit(rec.cutType) && !hasBit(rec));
/** TASK 1111: a bit-shaped view of an operation's copy of its bit (used by bitSummary on the card, so deleted/changed copies describe what the op actually cuts with). */
export function bitFromRecord(rec, unit = 'mm') {
  if (!hasBit(rec)) return null;
  const type = rec.cutterShape || 'endmill', tapered = isTapered(type);
  return normalizeBit({
    id: rec.bitId, name: rec.bitName || '', type, unit: BIT_UNITS.includes(unit) ? unit : 'mm',
    ...(tapered ? { tipDiameter: rec.toolDia, taperAngle: rec.taperAngle, shankDiameter: rec.shankDia } : { diameter: rec.toolDia }),
    ...(type === 'vbit' ? { angle: rec.cutterAngle, tipWidth: vbitTipWidth(rec) } : {}),
    ...(type === 'bowl' ? { cornerRadius: rec.cornerRadius } : {}),
    ...(rec.cutLength != null ? { cutLength: rec.cutLength } : {}),
  });
}
/** The table bit an operation's record picked (its bitId), or null (no bitId, or the bit is no longer in the table). */
export const bitOfRecord = (rec, bits) => (hasBit(rec) ? bits.find((b) => b.id === rec.bitId) || null : null);
// one field of a bit's copy against the record's: both unset, the same text, or the same number within 1e-9 (lengths in base mm, angles in degrees)
const sameField = (a, b) => (a == null || b == null ? a == null && b == null : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 : a === b);
/**
 * TASK 1085 (BUG-730) / TASK 1111: THE state of an operation's COPY of its bit against My bits now (`bits`: the table, loadBits), read by every place that shows or offers it:
 *   'none'     no bitId: the operation has no My-bits bit (old Custom / pre-My-bits / fresh with no memory)
 *   'gone'     its bitId names no bit of the table (deleted there): the card's "(not in My bits)" (NOT broken: it keeps its copy)
 *   'same'     the bit's copy now (recordFieldsOf) equals the record's, field by field (type, sizes, angle, tip, taper, corner, cutting length, name)
 *   'changed'  the bit was changed in My bits after the operation took its copy: the card's "Changed in My bits" with Update, the Operations list row's mark, and
 *              saving the bit in My bits asks whether to update the operations of the open design
 * A V-bit record's tip width is read as the cut reads it (vbitTipWidth: a record made before TASK 852d has none and cuts with the default).
 */
export function bitCopyState(rec, bits) {
  if (!hasBit(rec)) return 'none';
  const bit = bitOfRecord(rec, bits);
  if (!bit) return 'gone';
  const recValue = (f) => (f === 'tipWidth' && rec.cutterShape === 'vbit' ? vbitTipWidth(rec) : rec[f]);
  return Object.entries(recordFieldsOf(bit)).every(([f, v]) => sameField(v, recValue(f))) ? 'same' : 'changed';
}

// ── TASK 1111: ONE per-kind memory of the last picked My-bits tool (Roughing / Contour / the 2D types) ──
export const bitKindOf = (cutType) => { const t = cutTypeById(cutType); return t && t.opRank > 0 ? (t.levelsOp || '2d') : null; };
let lastBitMem = {};
const hasLocalStorage = () => typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function';
function readLastBits() {
  if (!hasLocalStorage()) return { ...lastBitMem };
  try {
    const raw = localStorage.getItem(LAST_BIT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? { ...parsed } : {};
  } catch (err) {
    dbg.warn('shaper', 'LAST_BIT_KEY read failed', err && err.message);
    return { ...lastBitMem };
  }
}
function writeLastBits(map) {
  lastBitMem = { ...map };
  if (!hasLocalStorage()) return;
  try {
    if (Object.keys(map).length) localStorage.setItem(LAST_BIT_KEY, JSON.stringify(map));
    else localStorage.removeItem(LAST_BIT_KEY);
  } catch (err) {
    dbg.warn('shaper', 'LAST_BIT_KEY write failed', err && err.message);
  }
}
/** Remember `bitId` as the last picked My-bits tool for `cutType`'s kind (roughing / contour / 2d). */
export function rememberBit(cutType, bitId) {
  const kind = bitKindOf(cutType);
  if (!kind || !bitId) return;
  const map = readLastBits();
  map[kind] = String(bitId);
  writeLastBits(map);
}
/** The last picked My-bits tool for `cutType`'s kind, ONLY when that bit still exists in `bits` (loadBits); else null. */
export function lastBitFor(cutType, bits = loadBits()) {
  const kind = bitKindOf(cutType);
  if (!kind) return null;
  const id = readLastBits()[kind];
  return id ? bits.find((b) => b && b.id === id) || null : null;
}
/** Clear the per-kind last-bit memory (tests / fresh profile reset). */
export function clearLastBits() { writeLastBits({}); }

// ── display, in the BIT'S unit ──
const EXACT_DEN = 64; // an inch size that is a whole number of 64ths is shown as its fraction (1/8, 1/4, 3/8, 1 1/2 ...)
/** A bit length (base mm) as text in `unit` without the unit: inches as a fraction when it is an exact 64th, else decimals (the Length precision setting). */
export function bitLengthText(mm, unit) {
  if (mm == null || !Number.isFinite(Number(mm))) return '';
  if (unit === 'in') {
    const v = Number((Number(mm) / basePer('in')).toPrecision(12));
    if (v > 0 && Math.abs(v * EXACT_DEN - Math.round(v * EXACT_DEN)) < 1e-9) return formatFraction(v, EXACT_DEN);
  }
  return lengthText(mm, { unit, show: 'field', fractions: false });
}
const otherUnit = (unit) => (unit === 'in' ? 'mm' : 'in');
/** "1/4 in (6.35 mm)", "6 mm (0.236 in)": a size in the bit's unit, the other unit in brackets. */
export const bitSizeText = (mm, unit) => `${bitLengthText(mm, unit)} ${unit} (${lengthText(mm, { unit: otherUnit(unit), show: 'field', fractions: false })} ${otherUnit(unit)})`;
/** Parse a typed bit length in the bit's unit (a fraction, a mixed number, decimals; a typed unit suffix wins): base mm, or null. */
export const parseBitLength = (text, unit) => {
  const n = parseUnit(String(text ?? '').trim(), unit);
  return n != null && Number.isFinite(n) ? n : null;
};
const UNICODE_FRACS = { '⅛': 1 / 8, '¼': 1 / 4, '⅜': 3 / 8, '½': 1 / 2, '⅝': 5 / 8, '¾': 3 / 4, '⅞': 7 / 8 };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
// Extract numeric lengths (mm) and angles (deg) explicitly mentioned in a bit's name so bitSummary({ forCard: true }) omits what the name already says.
function nameTokens(name, defaultUnit) {
  const s = String(name || '');
  const angles = [];
  const noAngles = s.replace(/(\d+(?:\.\d+)?)\s*(?:°|deg\b)/gi, (_, n) => { angles.push(Number(n)); return ' '; });
  const lengths = [];
  const re = /(?:(\d+)\s+(\d+)\s*\/\s*(\d+)|(\d+)\s*\/\s*(\d+)|([⅛¼⅜½⅝¾⅞])|(?<![a-zA-Z0-9.])(\d*\.?\d+)(?![a-zA-Z0-9./]))(?:\s*(mm|cm|in|″|")(?![a-zA-Z]))?/gi;
  for (const m of noAngles.matchAll(re)) {
    let val;
    if (m[1] != null) val = Number(m[1]) + Number(m[2]) / Number(m[3]);
    else if (m[4] != null) val = Number(m[4]) / Number(m[5]);
    else if (m[6] != null) val = UNICODE_FRACS[m[6]];
    else val = Number(m[7]);
    if (!Number.isFinite(val) || !(val > 0)) continue;
    const uRaw = (m[8] || '').toLowerCase();
    const scale = uRaw === 'mm' ? 1 : uRaw === 'cm' ? 10 : (uRaw === 'in' || uRaw === '″' || uRaw === '"') ? 25.4 : basePer(defaultUnit);
    lengths.push(val * scale);
  }
  return { lengths, angles };
}
/**
 * THE one bit summary formatter:
 * - default (forCard false): the dual-unit size listed in My bits, the catalogue and the Tool dropdown ("1/4 in (6.35 mm)", "tip 1 mm (0.039 in), 3.5° per side").
 * - forCard true (TASK 1111): ONE muted describing line under the card's Tool dropdown, ONLY with what the bit's name does not already say:
 *   the type (nameSaysType), the sizes that shape the cut (diameter; V angle + tip width; taper angle per side + tip + shank; bowl radius), and its cutting length when set;
 *   '' when there is nothing to add.
 */
export function bitSummary(bit, { forCard = false } = {}) {
  const b = normalizeBit(bit);
  if (!forCard) {
    if (isTapered(b.type)) return `tip ${bitSizeText(b.tipDiameter, b.unit)}, ${angleText(b.taperAngle, { show: 'deg' })} per side`;
    if (b.type === 'bowl') return `${bitSizeText(b.diameter, b.unit)}, ${bitSizeText(b.cornerRadius, b.unit)} corner`;
    return `${bitSizeText(b.diameter, b.unit)}${b.type === 'vbit' ? ` ${angleText(b.angle, { show: 'deg' })}` : ''}`;
  }
  const { lengths, angles } = nameTokens(b.name, b.unit);
  const takeLength = (mm) => {
    const i = lengths.findIndex((v) => Math.abs(v - mm) <= Math.max(0.005, mm * 1e-3));
    if (i < 0) return false;
    lengths.splice(i, 1);
    return true;
  };
  const takeAngle = (deg) => {
    const i = angles.findIndex((v) => Math.abs(v - deg) <= 0.05);
    if (i < 0) return false;
    angles.splice(i, 1);
    return true;
  };
  const L = (mm) => `${bitLengthText(mm, b.unit)} ${b.unit}`, A = (deg) => angleText(deg, { show: 'deg' });
  const parts = [];
  if (!nameSaysType(b) && typeWord(b.type)) parts.push(cap(typeWord(b.type)));
  if (isTapered(b.type)) {
    if (positive(b.tipDiameter) && !takeLength(b.tipDiameter)) parts.push(`tip ${L(b.tipDiameter)}`);
    if (positive(b.taperAngle) && !takeAngle(b.taperAngle)) parts.push(`${A(b.taperAngle)} per side`);
    if (positive(b.shankDiameter) && !takeLength(b.shankDiameter)) parts.push(`shank ${L(b.shankDiameter)}`);
  } else if (b.type === 'bowl') {
    if (positive(b.diameter) && !takeLength(b.diameter)) parts.push(`Ø ${L(b.diameter)}`);
    if (positive(b.cornerRadius) && !takeLength(b.cornerRadius)) parts.push(`R ${L(b.cornerRadius)}`);
  } else if (b.type === 'vbit') {
    if (positive(b.diameter) && !takeLength(b.diameter)) parts.push(`Ø ${L(b.diameter)}`);
    if (positive(b.angle) && !takeAngle(b.angle)) parts.push(A(b.angle));
    if (positive(b.tipWidth) && !takeLength(b.tipWidth)) parts.push(`tip ${L(b.tipWidth)}`);
  } else {
    if (positive(b.diameter) && !takeLength(b.diameter)) parts.push(`Ø ${L(b.diameter)}`);
  }
  if (positive(b.cutLength) && !takeLength(b.cutLength)) parts.push(`cuts ${L(b.cutLength)} deep`);
  return parts.join(' · ');
}

/**
 * The name the window suggests for a bit from its sizes ('' while a size is missing): "1/4 in end mill", "3 mm ball nose", "1/4 in bowl bit, 1/16 in corner",
 * "1/4 in 60° V-bit", "1 mm 3.5° tapered ball nose". Lengths in the bit's unit (bitLengthText).
 */
export function suggestBitName(bit) {
  const b = normalizeBit(bit), L = (mm) => `${bitLengthText(mm, b.unit)} ${b.unit}`, t = bitType(b.type);
  const need = b.type === 'vbit' ? ['diameter', 'angle'] : t ? t.fields : [];
  if (!t || need.some((f) => !positive(b[f]))) return '';
  const label = typeWord(b.type);
  if (b.type === 'bowl') return `${L(b.diameter)} ${label}, ${L(b.cornerRadius)} corner`;
  if (isTapered(b.type)) return `${L(b.tipDiameter)} ${angleText(b.taperAngle, { show: 'deg' })} ${label}`;
  if (b.type === 'vbit') return `${L(b.diameter)} ${angleText(b.angle, { show: 'deg' })} ${label}`;
  return `${L(b.diameter)} ${label}`;
}
/** The words a bit's NAME uses for its type (suggestBitName): the type's label; a bowl is a "bowl bit". */
const typeWord = (type) => (type === 'bowl' ? 'bowl bit' : (bitType(type) || { label: '' }).label);
/**
 * TASK 1081: does the bit's NAME say its type? The type its name says is the LONGEST type word in it ("1 mm tapered ball nose" says tapered ball nose, not ball
 * nose), and it must be the bit's own. The cut card's Bit menu adds the type to a row whose name does not say it ("1/8 upcut": end mill).
 */
export function nameSaysType(bit) {
  const n = String((bit && bit.name) || '').toLowerCase();
  const said = CUTTER_SHAPES.map((t) => t.id).filter((id) => typeWord(id) && n.includes(typeWord(id).toLowerCase())).sort((a, b) => typeWord(b).length - typeWord(a).length)[0];
  return said === bit.type;
}
/** The one plain line the window shows under a bit's sizes when it is valid but another type fits better, else null: a bowl corner of half the diameter IS a ball nose. */
export function bitNote(bit) {
  const b = normalizeBit(bit);
  return b.type === 'bowl' && positive(b.diameter) && positive(b.cornerRadius) && Math.abs(b.cornerRadius - b.diameter / 2) <= b.diameter * 1e-9
    ? 'A corner radius of half the diameter is a ball nose: pick the Ball nose type for it.' : null;
}

// ── the stored table ──
/**
 * The user's table: [bit] from the settings store (`settings` injectable for a node test). Nothing stored = DEFAULT_BITS (copies). A stored bit that fails the
 * validation (an older or a hand-edited store) is left out with a console warning; the store itself is never rewritten by reading it.
 */
export function loadBits(settings = SettingsManager) {
  const v = settings.get(TOOL_TABLE_KEY);
  if (v == null) return DEFAULT_BITS.map((b) => ({ ...b }));
  if (!v || typeof v !== 'object' || !Array.isArray(v.bits)) { console.warn('[tool-table] the stored table is not { v, bits }: the defaults are shown'); return DEFAULT_BITS.map((b) => ({ ...b })); }
  const out = [];
  for (const raw of v.bits) {
    const withDefaults = raw && raw.type === 'vbit' && (raw.tipWidth == null || raw.tipWidth === '') ? { ...raw, tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM } : raw; // TASK 852d: read-time default for stored V-bits without tipWidth (stored table untouched)
    const b = normalizeBit(withDefaults), why = validateBit(b, out);
    if (!b.id || why.length) { console.warn('[tool-table] a stored bit was left out:', b.name || b.id, why.join(' ')); continue; }
    out.push(b);
  }
  return out;
}
/** Save the whole table (every bit validated first: throws on an invalid one, the store is then unchanged). */
export function saveBits(bits, settings = SettingsManager) {
  const clean = bits.map(normalizeBit);
  clean.forEach((b, i) => { const why = validateBit(b, clean.slice(0, i)); if (!b.id || why.length) throw new Error(`tool-table: invalid bit ${b.name || b.id}: ${why.join(' ')}`); });
  settings.set(TOOL_TABLE_KEY, { v: TOOL_TABLE_VERSION, bits: clean }, { persist: 'local' });
  return clean;
}
/** A new bit id, unique in `bits`. */
export function newBitId(bits) {
  let n = bits.length + 1;
  while (bits.some((b) => b.id === `bit-${n}`)) n++;
  return `bit-${n}`;
}
/** `base`, or (a bit of `bits` already has that name) the first of "base 2", "base 3" ... no bit has. */
function unusedName(base, bits) {
  let name = base, k = 2;
  while (bits.some((b) => String(b.name).trim().toLowerCase() === name.toLowerCase())) name = `${base} ${k++}`;
  return name;
}
/** A copy of `bit` for the table (Duplicate): a new id and a name not used yet ("… copy", "… copy 2"). */
export function duplicateBit(bit, bits) {
  return { ...normalizeBit(bit), id: newBitId(bits), name: unusedName(`${normalizeBit(bit).name} copy`, bits) };
}

/** TASK 842 item 6: the one plain note line when an operation goes deeper than its bit's cutting length (`depth` in mm), else null. Never a refusal. */
export function cutLengthNote(rec, depth, unit) {
  const L = Number(rec && rec.cutLength), d = Number(depth);
  if (!(L > 0) || !(d > L + 1e-9)) return null;
  const f = (mm) => `${lengthText(mm, { unit, show: 'field' })} ${unit}`;
  return `This cut goes ${f(d)} deep, deeper than the ${f(L)} cutting length of ${rec.bitName || 'its bit'}.`;
}
