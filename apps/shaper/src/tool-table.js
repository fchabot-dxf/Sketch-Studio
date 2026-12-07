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
//   source  TASK 1112 (owner 2026-12-03: "In my bit i dont want to change a preprogrammed bit either"): where a PRE-PROGRAMMED bit came from, declared once:
//           { kind: 'default', id } (DEFAULT_BITS, the first-use list) | { kind: 'catalogue', id } (catalogueCopy: the user's Add of a BIT_CATALOGUE entry). Its
//           type and sizes are its entry's and never change (presetOf, validateBit); its name, unit, cutting length, step depth and notes stay the user's. No source =
//           the user's own bit (New bit, Duplicate): its sizes are his to change. EVERY bit's TYPE is fixed once it is made (changeRefusals: "a bit profile can never
//           be edited"). A table stored before TASK 1112 (v 1, no source) reads a bit whose type and sizes ARE a default or catalogue entry as that entry's
//           (legacySource); the store is only rewritten by the user's next save (v 2).
// THE TABLE is saved ONCE for all the user's designs: the per-user settings store (#core/settings-manager.js, key SHAPER_TOOL_TABLE = { v: 1, bits: [...] }),
// which is this browser's local storage and, while the user is signed in, follows him to his other devices through his Google Drive (TASK 773: the key is a
// synced setting). Nothing stored (first use) = DEFAULT_BITS (the standard inch end mills; a stored table is never touched). A DOCUMENT never refers to the table for its cuts: an operation that picks a bit takes a COPY of its
// settings into its own record (recordFieldsOf: toolDia / cutterShape / cutterAngle / cornerRadius / taperAngle / shankDia, + bitId / bitName / cutLength), so a design opens and
// cuts the same after the bit is changed or deleted in the table. TASK 1085 (BUG-730): the copy is never changed silently, but a copy that differs from its bit
// is SAID (bitCopyState 'changed': the card's "Changed in My bits" + Update, the Operations list row's mark) and saving a changed bit in My bits asks whether the
// operations of the open design that use it take the new settings (Update, one undo step) or keep their copy.

import { CUTTER_SHAPES, cutTypeById } from './shaper.js';
import { reliefRoughStep } from '#core/stepped-cut.js'; // TASK 1124: a relief's Roughing step
import { parse as parseUnit, formatFraction, basePer } from '#core/units.js';
import SettingsManager, { lengthText, angleText } from '#core/settings-manager.js';

export const TOOL_TABLE_KEY = 'SHAPER_TOOL_TABLE';
export const TOOL_TABLE_VERSION = 2; // TASK 1112: v 2 carries each bit's `source`; a v 1 table reads its pre-programmed bits by their sizes (legacySource)
export const BIT_UNITS = Object.freeze(['mm', 'in']);
/** TASK 852d: default V-bit flat tip width (0.02 in = 0.508 mm) for new V-bits and read-time fallback for stored V-bits/records without one. */
export const DEFAULT_VBIT_TIP_WIDTH_MM = 0.508;
/** The cut-record fields a bit sets (recordFieldsOf): the bit's copy in an operation. */
export const BIT_RECORD_FIELDS = Object.freeze(['bitId', 'bitName', 'toolDia', 'cutterShape', 'cutterAngle', 'tipWidth', 'cornerRadius', 'taperAngle', 'shankDia', 'cutLength']);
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
  ...[['1-16', '1/16'], ['1-8', '1/8'], ['1-4', '1/4'], ['3-8', '3/8'], ['1-2', '1/2']].map(([id, f]) => ({ id: `em-${id}in`, name: `${f} in end mill`, type: 'endmill', unit: 'in', diameter: len(f, 'in'),
    source: Object.freeze({ kind: 'default', id: `em-${id}in` }) })), // TASK 1112: pre-programmed (its sizes are fixed)
].map((b) => Object.freeze(b)));

/**
 * TASK 1081 (owner 2026-11-30: "add common tools to add and I'll decide which I want to add in my table"): THE CATALOGUE of common bits for the Shaper Origin (the
 * shanks it takes: 1/8 in, 1/4 in, 6 mm, 8 mm; cutters up to 1 in: docs/ORIGIN-MANUAL.md), in the same BIT form as the table, ids 'cat-...' (stable), grouped by
 * type in the CUTTER_SHAPES order. Every length is the units parser's base mm of the size as written in the bit's unit. No cutting length (it differs from one bit
 * to the next of the same size: the user types his own). NOTHING here is added by itself: an entry becomes a bit of the user's table only by his Add in My bits
 * (catalogueCopy: a copy with its own id and its `source`: a PRE-PROGRAMMED bit, TASK 1112); DEFAULT_BITS stays the first-use list and a stored table is never touched.
 * TASK 1112 (owner 2026-12-03: "Look at common brands library", "ideally i dont want user to create bits"): the catalogue is the MAIN way to get a bit, built from
 * the makers' own catalogues and tool libraries (Shaper Tools, Amana Tool's Vectric and Fusion 360 libraries, Whiteside's catalogue, Freud, Bits & Bits, SpeTool,
 * Genmitsu, PwnCNC): every entry is a geometry at least one of them sells, its sources in docs/BIT-CATALOGUE-SOURCES.md; names stay generic (size + type, no brand).
 * Each name is its size + its type (suggestBitName's words) and, where two entries would share it, what tells them apart: a V-bit's flat tip, a tapered bit's shank.
 * V-bit tip widths: the maker's flat; a POINTED (zero point) V-bit has the small flat a ground point has (the TASK 1081 rule: pointedTip).
 * The 1081 entries no maker sells were dropped in TASK 1112 (cat-vbit-120, cat-tbn-1-32in, cat-tbn-1-16in, cat-tbn-0.5mm, cat-tem-1-16in, cat-tem-1mm).
 */
const cat = (id, name, type, unit, sizes) => Object.freeze({ id: `cat-${id}`, name, type, unit,
  ...Object.fromEntries(Object.entries(sizes).map(([f, v]) => [f, typeof v === 'string' ? len(v, unit) : v])) }); // a length as its text in the bit's unit (a typed unit suffix wins), an angle in degrees
const inSize = (f) => f.replace('/', '-'); // '1/8' -> '1-8' (an id part)
/** TASK 1081 rule, TASK 1112 named: the flat of a POINTED V-bit (the maker gives none): 0.005 in on the sharp ones (60° and less), 0.01 in on the wide ones. */
const pointedTip = (angle) => (angle <= 60 ? '0.005' : '0.01');
// a V-bit in inches: [diameter, included angle, the maker's flat (in) or null = pointed, id (the 1081 ids kept)]
const vIn = (d, a, tip, id) => cat(id || `vbit-${inSize(d)}in-${a}${tip ? `-${tip.replace('0.', '')}` : ''}`, `${d} in ${a}° V-bit${tip ? `, ${bitTipName(tip)} in tip` : ''}`, 'vbit', 'in', { diameter: d, angle: a, tipWidth: tip || pointedTip(a) });
const bitTipName = (t) => (t === '0.0625' ? '1/16' : t); // the one flat that is a 64th
// a tapered bit: [type, unit, tip, taper per side (degrees), shank (text, a unit suffix when it is not the tip's unit)]
const TAPER_ID = { taperball: 'tbn', taperflat: 'tem' };
const TAPER_WORD = { taperball: 'tapered ball nose', taperflat: 'tapered end mill' };
const taper = (type, unit, tip, deg, shank) => {
  const shankName = /in$/.test(shank) ? shank.replace(/\s*in$/, ' in') : `${shank} ${unit}`;
  return cat(`${TAPER_ID[type]}-${inSize(tip)}${unit}-${deg}-${inSize(shankName.replace(/\s/g, ''))}`, `${tip} ${unit} ${deg}° ${TAPER_WORD[type]}, ${shankName} shank`, type, unit, { tipDiameter: tip, taperAngle: deg, shankDiameter: shank });
};
export const BIT_CATALOGUE = Object.freeze([
  // END MILLS (flat): inch every 1/8 in to 1 in that the makers sell on a 1/4 in shank (7/8 in: none found), the common small sizes, metric 2 to 8 mm
  ...['1/32', '1/16', '3/32', '1/8', '5/32', '3/16', '7/32', '1/4', '5/16', '3/8', '7/16', '1/2', '5/8', '3/4', '1'].map((f) => cat(`em-${inSize(f)}in`, `${f} in end mill`, 'endmill', 'in', { diameter: f })),
  ...['2', '3', '4', '5', '6', '8'].map((d) => cat(`em-${d}mm`, `${d} mm end mill`, 'endmill', 'mm', { diameter: d })),
  // BALL NOSE (spiral ball nose; 5/16 in and up: the core box / round nose bits)
  ...['1/16', '1/8', '3/16', '1/4', '5/16', '3/8', '1/2', '5/8', '3/4', '1'].map((f) => cat(`bn-${inSize(f)}in`, `${f} in ball nose`, 'ballnose', 'in', { diameter: f })),
  ...['3', '6'].map((d) => cat(`bn-${d}mm`, `${d} mm ball nose`, 'ballnose', 'mm', { diameter: d })),
  // BOWL / tray / dish carving bits on a 1/4 in shank (TASK 1112: shown as Diameter and Radius; the bigger ones are sold on 1/2 in shanks only)
  cat('bowl-1-4in', '1/4 in bowl bit, 1/16 in radius', 'bowl', 'in', { diameter: '1/4', cornerRadius: '1/16' }),
  cat('bowl-7-16in-1-8in', '7/16 in bowl bit, 1/8 in radius', 'bowl', 'in', { diameter: '7/16', cornerRadius: '1/8' }),
  cat('bowl-1-2in', '1/2 in bowl bit, 1/8 in radius', 'bowl', 'in', { diameter: '1/2', cornerRadius: '1/8' }),
  cat('bowl-3-4in-1-4in', '3/4 in bowl bit, 1/4 in radius', 'bowl', 'in', { diameter: '3/4', cornerRadius: '1/4' }),
  // V-BITS: engraving bits (a flat tip) and V-groove / sign bits (pointed); the included angle
  vIn('1/8', 30, '0.005'),
  vIn('1/4', 15, '0.005'), vIn('1/4', 15, '0.02'), vIn('1/4', 15, '0.0625'), vIn('1/4', 18, null), vIn('1/4', 22, null),
  vIn('1/4', 30, null, 'vbit-30'), vIn('1/4', 30, '0.01'), vIn('1/4', 30, '0.02'), vIn('1/4', 30, '0.03'), vIn('1/4', 30, '0.04'), vIn('1/4', 30, '0.06'), vIn('1/4', 30, '0.09'),
  vIn('1/4', 45, null), vIn('1/4', 45, '0.025'), vIn('1/4', 45, '0.042'),
  vIn('1/4', 60, null), vIn('1/4', 60, '0.01'), vIn('1/4', 60, '0.02'), vIn('1/4', 60, '0.03'), vIn('1/4', 60, '0.04'), vIn('1/4', 60, '0.09'),
  vIn('1/4', 90, null), vIn('1/4', 120, '0.015'),
  vIn('3/8', 30, null), vIn('3/8', 90, null),
  vIn('1/2', 60, null, 'vbit-60'), vIn('1/2', 90, null, 'vbit-90'),
  vIn('3/4', 60, null), vIn('3/4', 90, null), vIn('3/4', 120, null),
  vIn('1', 90, null), vIn('1', 120, null),
  ...[[20, '0.1'], [30, '0.1'], [45, '0.2'], [60, '0.1'], [60, '0.2']].map(([a, tip]) => cat(`vbit-3.175mm-${a}-${tip}`, `3.175 mm ${a}° V-bit, ${tip} mm tip`, 'vbit', 'mm', { diameter: '3.175', angle: a, tipWidth: tip })), // the 1/8 in shank engraving set
  // TAPERED BALL NOSE (carving bits): the tip (the ball's diameter), the taper PER SIDE, the shank
  ...[['1/32', 6], ['1/32', 6.2], ['1/16', 3.5], ['1/16', 5.4], ['1/16', 5.5], ['1/16', 6], ['1/8', 1], ['1/8', 3.5], ['1/8', 3.6], ['1/8', 5], ['1/8', 6], ['1/8', 7], ['3/16', 1]]
    .map(([tip, deg]) => taper('taperball', 'in', tip, deg, '1/4 in')),
  taper('taperball', 'in', '1/32', 6.2, '1/8 in'), taper('taperball', 'in', '1/16', 5.4, '1/8 in'),
  taper('taperball', 'mm', '1', 5.4, '1/4 in'),
  ...[['0.5', 5.8], ['0.5', 6.2], ['0.8', 6.2], ['1.5', 5.4], ['3.2', 1]].map(([tip, deg]) => taper('taperball', 'mm', tip, deg, '6')),
  // TAPERED END MILLS (flat tip carving bits)
  taper('taperflat', 'in', '1/32', 6.2, '1/4 in'), taper('taperflat', 'in', '1/32', 6.2, '1/8 in'), taper('taperflat', 'in', '1/16', 5.4, '1/4 in'),
  taper('taperflat', 'in', '1/8', 3.6, '1/4 in'), taper('taperflat', 'in', '1/8', 7, '1/4 in'),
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
/** The copy of a catalogue entry the user's Add puts in his table: its own new id, the entry's name (or, when a bit of his already has that name, the first free "name 2"),
 *  TASK 1112: and its `source` (the entry: a PRE-PROGRAMMED bit, its type and sizes fixed). */
export const catalogueCopy = (entry, bits) => ({ ...normalizeBit(entry), id: newBitId(bits), name: unusedName(normalizeBit(entry).name, bits), source: { kind: 'catalogue', id: entry.id } });

// ── TASK 1112: PRE-PROGRAMMED bits (a default or a catalogue copy): their type and sizes are their entry's ──
const SOURCE_LISTS = Object.freeze({ default: DEFAULT_BITS, catalogue: BIT_CATALOGUE }); // a `source` kind -> the declared list its id names
/** The default or catalogue entry a bit was made from (its `source`), or null: the user's own bit (no source; or an entry no longer in its list). */
export const presetOf = (bit) => {
  const src = bit && bit.source;
  return (src && SOURCE_LISTS[src.kind] && SOURCE_LISTS[src.kind].find((e) => e.id === src.id)) || null;
};
/** Is the bit pre-programmed (its type and sizes locked in My bits)? */
export const isPreset = (bit) => Boolean(presetOf(bit));
/** A table stored before TASK 1112 (v 1, no `source`): the source a bit IS by its type and sizes (catalogueMatch: whatever its name and unit), a default entry
 *  first, then a catalogue entry; null: the user's own (editable) bit. */
export function legacySource(bit) {
  for (const kind of ['default', 'catalogue']) {
    const entry = SOURCE_LISTS[kind].find((e) => catalogueMatch(e, [bit]));
    if (entry) return { kind, id: entry.id };
  }
  return null;
}
const sameSource = (a, b) => (a && b ? a.kind === b.kind && a.id === b.id : !a && !b);
/**
 * TASK 1112: the refusal lines of SAVING `bit` over `before` (the same id in the stored table, or null: a new bit), [] when it may be saved. The one rule of what
 * never changes, read by the window and by saveBits (so a forced save is refused too): EVERY bit's type once it is made ("a bit profile can never be edited");
 * a pre-programmed bit's source (it stays that entry's bit). Its sizes are validateBit's (they must be its entry's).
 */
export function changeRefusals(bit, before) {
  if (!before) return [];
  const out = [];
  if (String(bit.type) !== String(before.type)) out.push('A bit’s type can’t be changed. Make a new bit of the other type.');
  if (isPreset(before) && !sameSource(bit.source, before.source)) out.push('A pre-programmed bit stays pre-programmed. Duplicate it to make your own.');
  return out;
}

/** A bit with ONLY the fields its type has (+ id, name, type, unit, cutLength, stepDepth, notes); anything else is dropped. Numbers stay as given (never rounded). */
export function normalizeBit(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const out = { id: String(b.id ?? ''), name: String(b.name ?? '').trim(), type: String(b.type ?? ''), unit: BIT_UNITS.includes(b.unit) ? b.unit : 'mm' };
  for (const f of typeFields(out.type)) out[f] = b[f] == null || b[f] === '' ? null : Number(b[f]);
  if (b.cutLength != null && b.cutLength !== '') out.cutLength = Number(b.cutLength);
  if (b.stepDepth != null && b.stepDepth !== '') out.stepDepth = Number(b.stepDepth); // TASK 1104: empty = none (its diameter: bitStepDepth)
  if (typeof b.notes === 'string' && b.notes.trim()) out.notes = b.notes;
  if (b.source && typeof b.source === 'object' && SOURCE_KINDS.includes(b.source.kind) && typeof b.source.id === 'string' && b.source.id) out.source = { kind: b.source.kind, id: b.source.id }; // TASK 1112
  return out;
}
const SOURCE_KINDS = Object.freeze(['default', 'catalogue']); // TASK 1112: a bit's `source` kinds (SOURCE_LISTS)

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
  if (has('cornerRadius')) { // TASK 1112: a bowl bit's two sizes are its Diameter and its Radius (the stored field stays cornerRadius)
    if (!positive(b.cornerRadius)) out.push('The radius must be more than 0.');
    else if (positive(b.diameter) && b.cornerRadius > b.diameter / 2 * (1 + 1e-12)) out.push('The radius can be at most half the diameter.');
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
  const preset = presetOf(b); // TASK 1112: a pre-programmed bit is its entry's type and sizes (catalogueMatch: equal in base mm)
  if (preset && !catalogueMatch(preset, [b])) out.push('A pre-programmed bit’s size can’t be changed. Duplicate it to make your own.');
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
 * (a Contour keeps its own fine step) takes the copy only. The step depth is a starting value: the Updates (recordFieldsOf) never set it. TASK 1124: `relief` (the operation's part has levels): the
 * step no deeper than #core RELIEF_ROUGH (reliefRoughStep).
 */
export const bitPickFields = (bit, cutType, { relief = false } = {}) => ({ ...recordFieldsOf(bit), ...((cutTypeById(cutType) || {}).levelsOp === 'roughing' ? { stepDepth: relief ? reliefRoughStep(bitStepDepth(bit)) : bitStepDepth(bit) } : {}) }); // TASK 1124: on a relief (a part with levels) no deeper than #core RELIEF_ROUGH
/** TASK 1111 (owner 2026-12-03: "remove custom bit and let toolpath break, ask to change bit"): does an operation of `cutType` need a bit (a type that is CUT:
 *  opRank > 0; the Stock and a Guide are not cut)? */
export const needsBit = (cutType) => (cutTypeById(cutType) || {}).opRank > 0;
/** TASK 1111: THE rule of an operation WITHOUT A BIT: a type that is cut whose record has no My-bits bit (no bitId: it used Custom, or predates My bits, or was made
 *  with no bit to start from). It makes no toolpath (cut-plan.js resolveEntry, the one gate) and asks for a tool; its stored values stay until a bit is picked. An
 *  operation whose bit was later deleted from My bits keeps its copy (bitId set): it is NOT without a bit. */
export const missingBit = (rec) => Boolean(rec) && needsBit(rec.cutType) && !rec.bitId;
/** TASK 1111: what an operation without a bit shows where its bit's name goes (the card's Tool menu, its Operations list heading). */
export const NO_TOOL_WORDS = 'No tool';
/** TASK 1111: an operation's COPY of its bit (its record's recordFieldsOf fields) as a bit, in `unit`: what the card describes (the copy is what it cuts with, also
 *  when the bit was changed or deleted in My bits), or null without a bit. */
export function bitOfCopy(rec, unit) {
  if (!rec || !rec.bitId) return null;
  const type = rec.cutterShape || 'endmill';
  return normalizeBit({
    id: rec.bitId, name: rec.bitName || '', type, unit,
    ...(isTapered(type) ? { tipDiameter: rec.toolDia, taperAngle: rec.taperAngle, shankDiameter: rec.shankDia } : { diameter: rec.toolDia }),
    ...(type === 'vbit' ? { angle: rec.cutterAngle, tipWidth: vbitTipWidth(rec) } : {}),
    ...(type === 'bowl' ? { cornerRadius: rec.cornerRadius } : {}),
    cutLength: rec.cutLength,
  });
}
/** The table bit an operation's record picked (its bitId), or null (no bit, or the bit is no longer in the table). */
export const bitOfRecord = (rec, bits) => (rec && rec.bitId ? bits.find((b) => b.id === rec.bitId) || null : null);
// one field of a bit's copy against the record's: both unset, the same text, or the same number within 1e-9 (lengths in base mm, angles in degrees)
const sameField = (a, b) => (a == null || b == null ? a == null && b == null : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 : a === b);
/**
 * TASK 1085 (BUG-730) / TASK 1111: THE state of an operation's COPY of its bit against My bits now (`bits`: the table, loadBits), read by every place that shows or offers it:
 *   'none'     no bitId: the operation has no bit (TASK 1111: missingBit; it asks for a tool)
 *   'gone'     its bitId names no bit of the table (deleted there): the card's "(not in My bits)" (NOT broken: it keeps its copy)
 *   'same'     the bit's copy now (recordFieldsOf) equals the record's, field by field (type, sizes, angle, tip, taper, corner, cutting length, name)
 *   'changed'  the bit was changed in My bits after the operation took its copy: the card's "Changed in My bits" with Update, the Operations list row's mark, and
 *              saving the bit in My bits asks whether to update the operations of the open design
 * A V-bit record's tip width is read as the cut reads it (vbitTipWidth: a record made before TASK 852d has none and cuts with the default).
 */
export function bitCopyState(rec, bits) {
  if (!rec || !rec.bitId) return 'none';
  const bit = bitOfRecord(rec, bits);
  if (!bit) return 'gone';
  const recValue = (f) => (f === 'tipWidth' && rec.cutterShape === 'vbit' ? vbitTipWidth(rec) : rec[f]);
  return Object.entries(recordFieldsOf(bit)).every(([f, v]) => sameField(v, recValue(f))) ? 'same' : 'changed';
}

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
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** TASK 1111: does the bit's NAME say `text` (a size or an angle written as the window writes them: bitLengthText, angleText), as a whole number: "1/8 upcut" says 1/8,
 *  "1 mm 5° tapered end mill" says 1 and 5°; a number never matches inside a longer one ("1/16" does not say 1/1 or 16, "3.5°" does not say the length 3.5). */
const nameSays = (name, text) => Boolean(text) && new RegExp(`(^|[^\\d./])${escapeRe(text)}(?![\\d./°])`, 'i').test(String(name || ''));
/**
 * THE bit summary (one formatter):
 * - TASK 1148 (owner 2026-12-06: "in the tool drop down bowl bit have too much label"): the ONE SHORT SIZE LINE a bit is LISTED with (My bits, the catalogue, the Tool
 *   menu's rows), the same rule for every type; the bit's TYPE is the open tab's, so the line never says it: end mill / ball nose "1/4 in"; bowl bit "1/2 in · R 1/8 in"
 *   (diameter, corner radius); V-bit "1/4 in · 60°" (diameter, included angle); tapered "tip 1/16 in · 5.4°/side" (tip, taper per side). Lengths in the bit's unit;
 *   `{ other: true }` (the wide rows: My bits' list, the catalogue) adds the other unit in brackets after the FIRST size only ("1/2 in (12.7 mm) · R 1/8 in"); the
 *   narrow Tool menu leaves it out.
 * - TASK 1111 `{ unsaid: true }`: the card's ONE describing line under its Tool dropdown, with only what the bit's NAME does not already say (nameSaysType, nameSays):
 *   its type, the sizes that shape the cut (a diameter; a V-bit's angle and tip width; a tapered bit's tip, taper per side and shank; a bowl bit's radius), in
 *   the bit's unit, and its cutting length when set: "Ball nose · Ø 3.175 mm · cuts 12.7 mm deep". '' when the name says it all.
 */
export function bitSummary(bit, { unsaid = false, other = false } = {}) {
  const b = normalizeBit(bit);
  if (!unsaid) {
    const L = (mm) => `${bitLengthText(mm, b.unit)} ${b.unit}`, first = (mm) => (other ? bitSizeText(mm, b.unit) : L(mm));
    if (isTapered(b.type)) return `tip ${first(b.tipDiameter)} · ${angleText(b.taperAngle, { show: 'deg' })}/side`;
    if (b.type === 'bowl') return `${first(b.diameter)} · R ${L(b.cornerRadius)}`; // TASK 1112: Diameter and Radius
    return b.type === 'vbit' ? `${first(b.diameter)} · ${angleText(b.angle, { show: 'deg' })}` : first(b.diameter);
  }
  const num = (mm) => bitLengthText(mm, b.unit), deg = (d) => angleText(d, { show: 'deg' });
  const size = (mm, words) => (positive(mm) && !nameSays(b.name, num(mm)) ? words(`${num(mm)} ${b.unit}`) : null);
  const ang = (d, words) => (positive(d) && !nameSays(b.name, deg(d)) ? words(deg(d)) : null);
  const sizes = isTapered(b.type) ? [size(b.tipDiameter, (t) => `tip ${t}`), ang(b.taperAngle, (t) => `${t} per side`), size(b.shankDiameter, (t) => `shank ${t}`)]
    : [size(b.diameter, (t) => `Ø ${t}`), ...(b.type === 'vbit' ? [ang(b.angle, (t) => t), size(b.tipWidth, (t) => `tip ${t}`)] : []), ...(b.type === 'bowl' ? [size(b.cornerRadius, (t) => `${t} radius`)] : [])];
  return [nameSaysType(b) ? null : cap(typeWord(b.type)), ...sizes, positive(b.cutLength) ? `cuts ${num(b.cutLength)} ${b.unit} deep` : null].filter(Boolean).join(' · ');
}

/**
 * The name the window suggests for a bit from its sizes ('' while a size is missing): "1/4 in end mill", "3 mm ball nose", "1/4 in bowl bit, 1/16 in radius",
 * "1/4 in 60° V-bit", "1 mm 3.5° tapered ball nose". Lengths in the bit's unit (bitLengthText).
 */
export function suggestBitName(bit) {
  const b = normalizeBit(bit), L = (mm) => `${bitLengthText(mm, b.unit)} ${b.unit}`, t = bitType(b.type);
  const need = b.type === 'vbit' ? ['diameter', 'angle'] : t ? t.fields : [];
  if (!t || need.some((f) => !positive(b[f]))) return '';
  const label = typeWord(b.type);
  if (b.type === 'bowl') return `${L(b.diameter)} ${label}, ${L(b.cornerRadius)} radius`; // TASK 1112
  if (isTapered(b.type)) return `${L(b.tipDiameter)} ${angleText(b.taperAngle, { show: 'deg' })} ${label}`;
  if (b.type === 'vbit') return `${L(b.diameter)} ${angleText(b.angle, { show: 'deg' })} ${label}`;
  return `${L(b.diameter)} ${label}`;
}
/** The words a bit's NAME uses for its type (suggestBitName): the type's label (TASK 1112: a bowl's label is "bowl bit"). */
const typeWord = (type) => (bitType(type) || { label: '' }).label;
/**
 * TASK 1081: does the bit's NAME say its type? The type its name says is the LONGEST type word in it ("1 mm tapered ball nose" says tapered ball nose, not ball
 * nose), and it must be the bit's own. The cut card's Tool menu adds the type to a row whose name does not say it ("1/8 upcut": end mill).
 */
export function nameSaysType(bit) {
  const n = String((bit && bit.name) || '').toLowerCase();
  const said = CUTTER_SHAPES.map((t) => t.id).filter((id) => typeWord(id) && n.includes(typeWord(id).toLowerCase())).sort((a, b) => typeWord(b).length - typeWord(a).length)[0];
  return said === bit.type;
}
/** The one plain line the window shows under a bit's sizes when it is valid but another type fits better, else null: a bowl radius of half the diameter IS a ball nose. */
export function bitNote(bit) {
  const b = normalizeBit(bit);
  return b.type === 'bowl' && positive(b.diameter) && positive(b.cornerRadius) && Math.abs(b.cornerRadius - b.diameter / 2) <= b.diameter * 1e-9
    ? 'A radius of half the diameter is a ball nose: make it a Ball nose instead.' : null; // TASK 1112: a bit's type is picked when it is made
}

// ── the stored table ──
/**
 * The user's table: [bit] from the settings store (`settings` injectable for a node test). Nothing stored = DEFAULT_BITS (copies). A stored bit that fails the
 * validation (an older or a hand-edited store) is left out with a console warning; the store itself is never rewritten by reading it. TASK 1112: a table stored
 * before v 2 (no `source`) reads each bit's source by its sizes (legacySource: a default or catalogue entry's bit is pre-programmed, anything else the user's own).
 */
export function loadBits(settings = SettingsManager) {
  const v = settings.get(TOOL_TABLE_KEY);
  if (v == null) return defaultBits();
  if (!v || typeof v !== 'object' || !Array.isArray(v.bits)) { console.warn('[tool-table] the stored table is not { v, bits }: the defaults are shown'); return defaultBits(); }
  const legacy = !(v.v >= 2); // TASK 1112
  const out = [];
  for (const raw of v.bits) {
    const withDefaults = raw && raw.type === 'vbit' && (raw.tipWidth == null || raw.tipWidth === '') ? { ...raw, tipWidth: DEFAULT_VBIT_TIP_WIDTH_MM } : raw; // TASK 852d: read-time default for stored V-bits without tipWidth (stored table untouched)
    const read = normalizeBit(withDefaults), src = legacy ? legacySource(read) : null;
    const b = src ? { ...read, source: src } : read, why = validateBit(b, out);
    if (!b.id || why.length) { console.warn('[tool-table] a stored bit was left out:', b.name || b.id, why.join(' ')); continue; }
    out.push(b);
  }
  return out;
}
const defaultBits = () => DEFAULT_BITS.map((b) => normalizeBit(b)); // the first-use table: copies (TASK 1112: with their source)
/** Save the whole table (every bit validated first: throws on an invalid one, the store is then unchanged). TASK 1112: and against the stored table (changeRefusals:
 *  no bit's type changes, a pre-programmed bit stays its entry's), so a forced save of a locked field is refused too. */
export function saveBits(bits, settings = SettingsManager) {
  const clean = bits.map(normalizeBit), stored = loadBits(settings);
  clean.forEach((b, i) => {
    const why = [...validateBit(b, clean.slice(0, i)), ...changeRefusals(b, stored.find((s) => s.id === b.id) || null)];
    if (!b.id || why.length) throw new Error(`tool-table: invalid bit ${b.name || b.id}: ${why.join(' ')}`);
  });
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
/** A copy of `bit` for the table (Duplicate): a new id and a name not used yet ("… copy", "… copy 2"). TASK 1112: the copy is the USER'S OWN (no `source`: its sizes
 *  are his to change, its type stays the bit's), also of a pre-programmed bit: the way to make a variant of one. */
export function duplicateBit(bit, bits) {
  const { source, ...own } = normalizeBit(bit); // eslint-disable-line no-unused-vars
  return { ...own, id: newBitId(bits), name: unusedName(`${own.name} copy`, bits) };
}

/** TASK 842 item 6: the one plain note line when an operation goes deeper than its bit's cutting length (`depth` in mm), else null. Never a refusal. */
export function cutLengthNote(rec, depth, unit) {
  const L = Number(rec && rec.cutLength), d = Number(depth);
  if (!(L > 0) || !(d > L + 1e-9)) return null;
  const f = (mm) => `${lengthText(mm, { unit, show: 'field' })} ${unit}`;
  return `This cut goes ${f(d)} deep, deeper than the ${f(L)} cutting length of ${rec.bitName || 'its bit'}.`;
}
