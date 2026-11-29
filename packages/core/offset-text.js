// packages/core/offset-text.js - TASK 1063: the Offset box's TEXT: a typed signed distance (a number, a unit, a formula, `name = expr`) read through
// the parameter model's box evaluator (#core/parameters.js evaluateBoxText) and the offset's value rule (#core/offset.js offsetDistanceRefusal).
// Moved verbatim from #core/offset.js: the box's input belongs with the box, not with the constraint entry, and the entry module must not import
// #core/parameters.js (it reads #core/constraint-registry.js, whose entry offset.js is: an import cycle).

import { evaluateBoxText } from './parameters.js';
import { offsetDistanceRefusal } from './offset.js';

/** TASK 1013 (B-19e): evaluate a signed offset distance expression (number, unit, formula `d1 / 2`, `-d1 / 2`, or `name = expr`) through evaluateBoxText. */
export function evaluateOffsetDistance(state, str, unit = 'mm') {
  const r = evaluateBoxText(state, str, 'length', { unit, allowAssign: !!state });
  if (!r.ok) return r;
  const why = offsetDistanceRefusal(r.v);
  if (why) return { ok: false, code: 'OUT_OF_RANGE', message: why };
  return r;
}
/** A typed distance in the document unit (a suffix overrides; with `state`, formulas like `d1 / 2` resolve too) -> world mm, SIGNED (task 690), or null when invalid or 0. */
export function parseOffsetDistance(str, unit = 'mm', state = null) {
  const r = evaluateOffsetDistance(state, str, unit);
  return r.ok ? r.v : null;
}
