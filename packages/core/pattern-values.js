// packages/core/pattern-values.js - task 694: the VALUES of a sketch pattern record (#core/pattern.js) as named document parameters, like
// Fusion (advisor-measured with the Fusion API: a rectangular pattern makes quantityOne d1, quantityTwo d2, distanceOne d3, distanceTwo d4; a
// circular one quantity and totalAngle). PURE. TASK 1066: the readers of a type's declared values, through #core/constraint-registry.js
// valuesOf (the entry's `values` group: #core/pattern.js CIRCULAR_VALUES / RECTANGULAR_VALUES). It reads the registry, so NO entry module
// imports it (the 1063 rule: registry -> pattern -> pattern-values -> registry would be a cycle): the pattern module reads its own slots, and the
// leaf #core/dimension-names.js reads a record's stored names.
//
// THE DECLARATION (values.slots, in each entry): its values in Fusion's order (the order their automatic names d<n> are given in):
//   { slot, kind: 'count' | 'length' | 'angle', field, k? (the index into an array field), label }
// THE STORED NAMES / FORMULAS: the record carries `names: { slot: name }` (every slot, always) and `expressions: { slot: text }` (only the
// slots a formula drives), the dimension's `name` / `expression` one per value. Neither object is ever changed in place (the undo snapshot
// copies a constraint shallowly): a writer assigns a new object.
import { valuesOf } from './constraint-registry.js';
import { nameValueSlots } from './dimension-names.js';

/** The declared values of `c` (a pattern record), in Fusion's order; [] for anything else. */
export const patternValueSlots = (c) => { const v = valuesOf(c); return v ? v.slots : []; };
/** The declaration of one value of `c`, or null. */
export const patternSlot = (c, slot) => patternValueSlots(c).find((s) => s.slot === slot) || null;
/** The current number of one value (a count, world mm, user degrees). */
export function patternSlotValue(c, slot) {
  const s = patternSlot(c, slot);
  if (!s) return NaN;
  const v = c[s.field];
  return s.k == null ? v : (Array.isArray(v) ? v[s.k] : NaN);
}
/** The record changes (#core/pattern.js editPattern's `changes`) that give the values `values` ({ slot: number }); array fields copied, never mutated. */
export function patternSlotChanges(c, values) {
  const out = {};
  for (const s of patternValueSlots(c)) {
    if (!Object.prototype.hasOwnProperty.call(values || {}, s.slot)) continue;
    if (s.k == null) { out[s.field] = values[s.slot]; continue; }
    if (!out[s.field]) out[s.field] = (Array.isArray(c[s.field]) ? c[s.field] : []).slice();
    out[s.field][s.k] = values[s.slot];
  }
  return out;
}
/** Split an editPattern `changes` object: the declared values it CHANGES ({ slot: number }) and the rest (every other field). */
export function patternValuesIn(c, changes) {
  const values = {}, rest = { ...(changes || {}) };
  for (const s of patternValueSlots(c)) {
    if (!Object.prototype.hasOwnProperty.call(rest, s.field)) continue;
    const v = s.k == null ? rest[s.field] : (Array.isArray(rest[s.field]) ? rest[s.field][s.k] : undefined);
    if (v !== undefined && v !== patternSlotValue(c, s.slot)) values[s.slot] = v;
  }
  for (const s of patternValueSlots(c)) delete rest[s.field];
  return { values, rest };
}
/** TASK 694 / 1066: give every declared value of `c` that has no name the next automatic one (#core/dimension-names.js nameValueSlots, with
 *  c's declared slots; moved from dimension-names.js, #core/parameters.js re-exports it). -> the names given. */
export const namePatternValues = (constraints, c, parameters = []) => nameValueSlots(constraints, c, patternValueSlots(c), parameters);
