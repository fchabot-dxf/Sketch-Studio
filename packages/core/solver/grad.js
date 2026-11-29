// packages/core/solver/grad.js - THE one way a solver row writes a joint's derivative (task 533). PURE, imports nothing: the solver Definitions
// (solver/definitions.js) and the rows a constraint-type module declares (TASK 1056, #core/constraint-registry.js: #core/parallel.js,
// #core/polygon.js) both use it.
//
// ACCUMULATE (gx, gy) into that joint's two columns, never assign. A row can name the same joint more than once (two lines sharing a corner,
// the same line twice, a point that is an end of its own line, a line ending on a circle's centre): each occurrence adds its own partial.
// Assigning let the last write overwrite the others (F6: parallel of two lines sharing a corner, |J - fd| = 29; turn 404 for equal). The
// caller hands every row zeroed (engine._assemble allocates a fresh zero-filled row per constraint).
export const addGrad = (outRow, j, gx, gy) => { outRow[j*2 + 0] += gx; outRow[j*2 + 1] += gy; };
