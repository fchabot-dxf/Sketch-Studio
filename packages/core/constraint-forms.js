// packages/core/constraint-forms.js - TASK 1056: the operand FORMS that several constraint types share, ONE reader each. PURE, imports nothing.
// A constraint-type entry (#core/constraint-registry.js) builds its facets from these; the code of a type not migrated yet that reads the same
// form calls the same reader (solver/engine.js: the joints of a pair of lines), so a form is written once.

/** Two unordered pairs are the same pair: [a, b] is [x, y] in either order (a constraint between two shapes picked in either order). */
export const sameUnorderedPair = ([a, b], [x, y]) => (a === x && b === y) || (a === y && b === x);

/**
 * The joints of a constraint's `shapes` as the solver rows read two lines POSITIONALLY: [a, b, c, d] (each shape's first two joints; a shape
 * with one joint gives that joint; a missing shape or one without joints gives nothing). Joint ids, in shape order; a joint two lines share
 * appears twice (a row reads [a, b, c, d] by position: deduping a shared corner would leave 3).
 */
export function shapeEndJoints(c, shapeOf) {
  const out = [];
  for (const sid of c.shapes || []) {
    const s = shapeOf(sid);
    if (!s || !s.joints) continue;
    if (s.joints.length >= 2) out.push(s.joints[0], s.joints[1]);
    else if (s.joints.length === 1) out.push(s.joints[0]);
  }
  return out;
}

/**
 * TASK 1059: the shapes a constraint stored by its JOINTS constrains besides them: every shape (in `shapes` order) with a joint among `jointIds`
 * (a horizontal / vertical / coincident's line ends, a joints-form collinear's points).
 */
export function shapesTouching(jointIds, shapes) {
  const ids = new Set(jointIds || []);
  const out = [];
  for (const s of shapes) if (s.joints && s.joints.some((jid) => ids.has(jid))) out.push(s.id);
  return out;
}

/** TASK 1059: stored record `c` names every joint of `joints` (its joint list holds them all, in any order; it may name more): how the
 *  ConstraintManager finds the joint-pair constraint (horizontal, vertical, coincident) it just added. */
export const holdsJoints = (c, joints) => { const held = new Set(c.joints || []); return (joints || []).every((j) => held.has(j)); };

/** TASK 1060: the { joint, shape } FORM: a point held ON a curve (a point-on-line; a midpoint of an arc) -> { joint, shape }, or null (the
 *  record names no such pair). The entries' `onCurve` facet: curve-cuts.js heldJointsOn, break.js heldBy, the renderer's open-end rule, the
 *  Design panel row ("P on Curve"). */
export const jointOnShape = (c) => (c.joint && c.shape ? { joint: c.joint, shape: c.shape } : null);

/** TASK 1068: an unordered id pair as ONE key ("a|b", the smaller id first), and the stored records whose first two `field` ids (`joints` |
 *  `shapes`) are the pair a, b in either order: the math pre-check's same-operand test (moved verbatim from ConstraintManager._mathPreCheck,
 *  its onJointPair / onShapePair / _hasConstraintType): read by #core/constraint-relations.js and the distance entry's impossible. */
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const recordsOnPair = (records, field, a, b) => {
  const key = pairKey(a, b);
  return records.filter((c) => !!(c[field] && c[field].length >= 2) && pairKey(c[field][0], c[field][1]) === key);
};
