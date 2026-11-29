// packages/core/solver/radius-operand.js - TASK 1060: THE radius operand and THE size term of a solver row, moved verbatim from definitions.js so
// the constraint-type modules (#core/point-on-line.js, #core/tangent.js, #core/equal.js) and the Definitions still written in definitions.js
// (symmetric, offset, the patterns, a body point on a circle) read the same ones. PURE, imports only grad.js.
//
// THE radius operand of a row (one formulation for point-on-circle and every tangent form): a CIRCLE's radius is its unknown,
// positions[at] (params.radiusAt, or radiiAt[i]); an ARC's radius is LIVE, |rim - centre| measured from its joints (params.rimJoint,
// or rimJoints[i], with the row's centre joint), so the rim and centre columns carry its derivative; otherwise the constant
// params.radius (or radii[i]).

import { addGrad } from './grad.js';

// The radius a row uses: the circle's unknown, the arc's |rim - centre|, else the constant.
export const radiusValue = (positions, at, constant, rim, centre) => {
  if (typeof at === 'number') return positions[at];
  if (typeof rim === 'number' && typeof centre === 'number') {
    return Math.hypot(positions[rim*2] - positions[centre*2], positions[rim*2+1] - positions[centre*2+1]);
  }
  return Number(constant) || 0;
};
// ACCUMULATE coef * d(radius)/d(variable) into outRow for the same operand (a constant radius has no columns).
export const addRadiusDerivative = (outRow, positions, coef, at, rim, centre) => {
  if (typeof at === 'number') { outRow[at] += coef; return; }
  if (typeof rim === 'number' && typeof centre === 'number') {
    const rx = positions[rim*2] - positions[centre*2], ry = positions[rim*2+1] - positions[centre*2+1];
    const rd = Math.hypot(rx, ry) || 1e-12;
    addGrad(outRow, rim, coef * rx / rd, coef * ry / rd);
    addGrad(outRow, centre, -coef * rx / rd, -coef * ry / rd);
  }
};

// THE size of a shape in a row (equal with a circle operand, the symmetric circle form): a term { at } is a circle's radius unknown,
// { radius } is a constant (locked or rigid-block) circle radius, { a, b } the length |a - b| (a line, or an arc's centre-rim pair).
export const sizeValue = (t, positions) => (typeof t.at === 'number' ? positions[t.at]
  : typeof t.radius === 'number' ? t.radius
  : Math.hypot(positions[t.a*2] - positions[t.b*2], positions[t.a*2+1] - positions[t.b*2+1]));
// ACCUMULATE sg * d(size)/d(variables) into outRow (the two terms of a row may share a joint).
export const addSizeGrad = (outRow, t, sg, positions) => {
  if (typeof t.at === 'number') { outRow[t.at] += sg; return; }
  if (typeof t.radius === 'number') return; // constant radius (locked or rigid-block circle)
  const dx = positions[t.a*2] - positions[t.b*2], dy = positions[t.a*2+1] - positions[t.b*2+1];
  const l = Math.hypot(dx, dy) || 1e-12;
  addGrad(outRow, t.a, sg * dx / l, sg * dy / l);
  addGrad(outRow, t.b, -sg * dx / l, -sg * dy / l);
};
