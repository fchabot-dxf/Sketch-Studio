// packages/core/dimension-state.js - TASK 1062: THE state every dimension carries besides its geometry and value, written once. PURE, a leaf (no
// imports), so the dimension kinds' record builders share it without an import cycle: constraints.js createConstraint (a distance of any mode, a
// radius, an angle) and #core/offset.js OFFSET_TYPE.record (an offset is a driving distance dimension too). Moved verbatim from constraints.js.

/**
 * The state every dimension (distance of any mode, radius, angle) carries besides its geometry and value: the driving / reference
 * flags (+ reason), the H/V side lock, and the label placement. ONE place, so save / load and undo (which rebuild each constraint
 * through createConstraint) keep all of it for every dimension mode.
 */
export function withDimensionState(obj, params) {
    const driven = !!(params.isDriven || params.driven);
    obj.isDriven = driven;
    obj.driven = driven;
    if (params.isDiameter) obj.isDiameter = true;
    if (params.drivenReason) obj.drivenReason = params.drivenReason;
    if (params.dimMode !== undefined) obj.dimMode = params.dimMode;
    if (params.dimSign === 1 || params.dimSign === -1) obj.dimSign = params.dimSign;
    if (params.dimSignMode !== undefined) obj.dimSignMode = params.dimSignMode;
    if (params.glyphPos) obj.glyphPos = params.glyphPos;
    if (params.__pos) obj.__pos = params.__pos;
    if (Number.isFinite(params.labelAngle)) obj.labelAngle = params.labelAngle;
    if (Number.isFinite(params.labelSlide)) obj.labelSlide = params.labelSlide;
    if (params.labelPos) obj.labelPos = { ...params.labelPos };
    // TASK 535: the dimension's NAME (d1, d2, ... or the user's) and its FORMULA (only when one was typed) travel here, once, for every mode
    if (typeof params.name === 'string' && params.name) obj.name = params.name;
    if (typeof params.expression === 'string' && params.expression) obj.expression = params.expression;
    return obj;
}
