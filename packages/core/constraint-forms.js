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
