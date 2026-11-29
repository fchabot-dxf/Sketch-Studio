// ═══════════════════════════════════════════════════════════════════════════════
// CONSTRAINTS - Constraint creation, validation, and management
// ═══════════════════════════════════════════════════════════════════════════════

import { dbg } from './debug.js';
import { CONSTRAINT_TYPES } from './constants.js';
import { ConstraintManager } from './constraint-manager.js';
import { SolverConfig } from './solver-config.js';
import { isDimension, nextDimensionName } from './parameters.js';
import { angleSectorOf } from './angle-sector.js';
import { offsetConstraintRecord } from './offset.js';
import { defaultLabelPlacement } from './dim-label.js';
import { patternConstraintRecord, patternRefs } from './pattern.js';
import { constraintType } from './constraint-registry.js'; // TASK 1056: the declared constraint types (parallel, polygon)

/**
 * Given a constraint and the list of shapes, returns the joints and shapes affected by the constraint.
 * @param {object} constraint - The constraint object
 * @param {Array} shapes - The array of shape objects
 * @returns {{joints: Set<string>, shapes: Set<string>}}
 */
export function getConstrainedGeometry(constraint, shapes) {
    const constraintJoints = new Set();
    const constraintShapes = new Set();
    
    if (!constraint) return { joints: constraintJoints, shapes: constraintShapes };
    
    // Debug: log constraint type and ids
    if (typeof window !== 'undefined' && window.console) {
        dbg.log('constraints', '[getConstrainedGeometry] type:', constraint.type, 'joints:', constraint.joints, 'shapes:', constraint.shapes, 'constraint:', constraint);
    }
    
    // TASK 1056: a declared type names its geometry in its entry (#core/constraint-registry.js geometry)
    const declared = constraintType(constraint.type);
    if (declared) {
        const g = declared.geometry(constraint, shapes);
        for (const jid of g.joints) constraintJoints.add(jid);
        for (const sid of g.shapes) constraintShapes.add(sid);
        return { joints: constraintJoints, shapes: constraintShapes };
    }

    switch (constraint.type) {
        case CONSTRAINT_TYPES.COINCIDENT:
        case CONSTRAINT_TYPES.HORIZONTAL:
        case CONSTRAINT_TYPES.VERTICAL:
            if (constraint.joints) {
                for (const jid of constraint.joints) constraintJoints.add(jid);
                for (const s of shapes) {
                    if (s.joints && s.joints.some(jid => constraintJoints.has(jid))) {
                        constraintShapes.add(s.id);
                    }
                }
            }
            break;
            
        case CONSTRAINT_TYPES.PERPENDICULAR:
            if (constraint.shapes) {
                for (const sid of constraint.shapes) constraintShapes.add(sid);
            }
            break;
            
        case CONSTRAINT_TYPES.COLLINEAR:
            if (constraint.shapes) for (const sid of constraint.shapes) constraintShapes.add(sid);
            if (constraint.joints) {
                for (const jid of constraint.joints) constraintJoints.add(jid);
                for (const s of shapes) {
                    if (s.joints && s.joints.some(jid => constraintJoints.has(jid))) {
                        constraintShapes.add(s.id);
                    }
                }
            }
            break;
            
        case CONSTRAINT_TYPES.TANGENT:
            if (constraint.line) constraintShapes.add(constraint.line);
            if (constraint.circle) constraintShapes.add(constraint.circle);
            if (constraint.shapes) for (const sid of constraint.shapes) constraintShapes.add(sid);
            break;
            
        case CONSTRAINT_TYPES.POINT_ON_LINE:
            if (constraint.joint) constraintJoints.add(constraint.joint);
            if (constraint.shape) constraintShapes.add(constraint.shape);
            break;
            
        case CONSTRAINT_TYPES.DISTANCE:
                if (constraint.joints) {
                    for (const jid of constraint.joints) constraintJoints.add(jid);
                    for (const s of shapes) {
                        if (s.joints && s.joints.some(jid => constraintJoints.has(jid))) {
                            constraintShapes.add(s.id);
                        }
                    }
                }
                // Radius-style distance constraints may reference a shape
                if (constraint.shape) {
                    constraintShapes.add(constraint.shape);
                }
                // Line-Line distance
                if (constraint.shapes) {
                    for (const sid of constraint.shapes) constraintShapes.add(sid);
                }
            break;

        case CONSTRAINT_TYPES.MIDPOINT:
            if (constraint.joints) {
                for (const jid of constraint.joints) constraintJoints.add(jid);
                for (const s of shapes) {
                    if (s.joints && s.joints.some(jid => constraintJoints.has(jid))) constraintShapes.add(s.id);
                }
            }
            // task 875: the arc form { joint, shape }, as point-on-line
            if (constraint.joint) constraintJoints.add(constraint.joint);
            if (constraint.shape) constraintShapes.add(constraint.shape);
            break;

        case CONSTRAINT_TYPES.EQUAL:
            // Two input modes (mirrors constraints.js's addConstraint): shapes (the usual case) OR
            // explicit joints (an arc's structural center<->rim equal-radius, one shape, no peer to
            // be "equal" to).
            if (constraint.shapes) {
                for (const sid of constraint.shapes) constraintShapes.add(sid);
            }
            if (constraint.joints) {
                for (const jid of constraint.joints) constraintJoints.add(jid);
                for (const s of shapes) {
                    if (s.joints && s.joints.some(jid => constraintJoints.has(jid))) constraintShapes.add(s.id);
                }
            }
            break;

        case CONSTRAINT_TYPES.ANGLE:
            if (constraint.shapes) {
                for (const sid of constraint.shapes) constraintShapes.add(sid);
            }
            break;

        case CONSTRAINT_TYPES.OFFSET:
            // task 650: the source pieces and their offset pieces (TASK 1046: a deleted piece is null)
            if (constraint.shapes) for (const sid of constraint.shapes) if (sid != null) constraintShapes.add(sid);
            break;

        case CONSTRAINT_TYPES.CIRCULAR_PATTERN:
        case CONSTRAINT_TYPES.RECTANGULAR_PATTERN: {
            // task 658: the sources, every copy, the centre / the direction lines (#core/pattern.js patternRefs)
            const refs = patternRefs(constraint);
            refs.joints.forEach((j) => constraintJoints.add(j));
            refs.shapes.forEach((s) => constraintShapes.add(s));
            break;
        }

        case CONSTRAINT_TYPES.SYMMETRIC:
            // the two entities (points, or shapes) and the symmetry line
            if (constraint.joints) for (const jid of constraint.joints) constraintJoints.add(jid);
            if (constraint.shapes) for (const sid of constraint.shapes) constraintShapes.add(sid);
            if (constraint.line) constraintShapes.add(constraint.line);
            break;
    }
    
    return { joints: constraintJoints, shapes: constraintShapes };
}

/**
 * The state every dimension (distance of any mode, radius, angle) carries besides its geometry and value: the driving / reference
 * flags (+ reason), the H/V side lock, and the label placement. ONE place, so save / load and undo (which rebuild each constraint
 * through createConstraint) keep all of it for every dimension mode.
 */
function withDimensionState(obj, params) {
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

/**
 * THE decision of what a circle or an arc is dimensioned as (task 1008, Fusion's Sketch Dimension): a CIRCLE gets a DIAMETER (the dimension
 * reads the whole width, value = 2 x the radius), an ARC a RADIUS. Every creator of this dimension (the Dimension tool, D with the shape
 * selected, the circle's draw-time box, tool-ops) takes its params from here; a saved dimension is read as stored (no migration).
 */
export function radialDimensionParams(shape, radius) {
    const diameter = shape.type === 'circle';
    return { shape: shape.id, isRadius: true, ...(diameter ? { isDiameter: true } : {}), value: diameter ? radius * 2 : radius };
}

/**
 * Create a constraint object with validation
 * @param {string} type - Constraint type
 * @param {object} params - Constraint parameters
 * @returns {object|null} Constraint object or null if invalid
 */
export function createConstraint(type, params) {
    // TASK 1056: a declared type's stored record is its entry's (#core/constraint-registry.js record)
    const declared = constraintType(type);
    if (declared) return declared.record(params);
    switch (type) {
        case CONSTRAINT_TYPES.COINCIDENT:
            {
                if (!params.joints) return null;
                // Coerce joint references to primitive ids when possible
                let ids = [];
                try{
                    ids = Array.isArray(params.joints) ? params.joints.map(j => (j && j.id) ? j.id : j) : Array.from(params.joints);
                }catch(_){ ids = params.joints; }
                // Filter out falsy entries
                ids = ids.filter(Boolean);
                if (ids.length < 2) {
                    dbg.warn('app', '[createConstraint] coincident rejected - insufficient joint ids', ids);
                    return null;
                }
                if (ids[0] === ids[1]) {
                    dbg.warn('app', '[createConstraint] coincident rejected - identical joint ids', ids);
                    return null;
                }
                return { type: CONSTRAINT_TYPES.COINCIDENT, joints: ids };
            }
            
        case CONSTRAINT_TYPES.POINT_ON_LINE:
            if (!params.joint || !params.shape) return null;
            const pol = { type: CONSTRAINT_TYPES.POINT_ON_LINE, joint: params.joint, shape: params.shape };
            return pol;
            
        case CONSTRAINT_TYPES.HORIZONTAL:
        case CONSTRAINT_TYPES.VERTICAL:
            if (!params.joints || params.joints.length < 2) return null;
            return { type, joints: params.joints.slice() };
            
        case CONSTRAINT_TYPES.PERPENDICULAR: {
            if (!params.shapes || params.shapes.length < 2) return null;
            const out = { type, shapes: params.shapes };
            // Branch lock: preserve handedness sign (+1 or -1) for perpendicular.
            if (type === CONSTRAINT_TYPES.PERPENDICULAR && (params.branch === 1 || params.branch === -1)) {
                out.branch = params.branch;
            }
            return out;
        }
            
        case CONSTRAINT_TYPES.COLLINEAR:
            if (params.shapes && params.shapes.length >= 2) {
                return { type: CONSTRAINT_TYPES.COLLINEAR, shapes: params.shapes.slice() };
            }
            if (!params.joints) return null;
            // Deduplicate joints to prevent solver singularities (zero-length segments)
            const uniqueJoints = [...new Set(params.joints)];
            if (uniqueJoints.length < 3) return null;
            return { type: CONSTRAINT_TYPES.COLLINEAR, joints: uniqueJoints };
            
        case CONSTRAINT_TYPES.TANGENT: {
            // Support multiple parameterizations:
            // - { line: '<id>', circle: '<id>' }
            // - { shapes: ['id1','id2'] } where each shape is a circle or arc or one is a line and the other is a circle/arc
            // Branch lock: preserve 'external' (default) vs 'internal' for circle-circle tangent.
            if (params.line && params.circle) {
                const out = { type: CONSTRAINT_TYPES.TANGENT, line: params.line, circle: params.circle };
                if (Array.isArray(params.shapes) && params.shapes.length === 2) out.shapes = params.shapes.slice();
                if (params.branch === 'external' || params.branch === 'internal') out.branch = params.branch;
                return out;
            }
            if (params.shapes && params.shapes.length === 2) {
                const out = { type: CONSTRAINT_TYPES.TANGENT, shapes: params.shapes.slice() };
                if (params.branch === 'external' || params.branch === 'internal') out.branch = params.branch;
                return out;
            }
            return null;
        }
            
        case CONSTRAINT_TYPES.DISTANCE:
            // Support both legacy joint-to-joint distance and radius-style distance (shape-based)
            // Preserve 'isDriven' and optional visual placement fields so import/export round-trips keep
            // reference dimensions and label placement intact.
            if (params.isRadius) {
                if (!params.shape) return null;
                return withDimensionState({
                    type: CONSTRAINT_TYPES.DISTANCE,
                    shape: params.shape,
                    value: params.value,
                    offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30),
                    isRadius: true
                }, params);
            }
            // Line-Line Distance (Parallel)
            if (params.shapes && params.shapes.length === 2) {
                return withDimensionState({
                    type: CONSTRAINT_TYPES.DISTANCE,
                    shapes: params.shapes.slice(),
                    value: params.value,
                    offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30)
                }, params);
            }
            if (!params.joints || params.joints.length < 2) return null;
            return withDimensionState({
                type: CONSTRAINT_TYPES.DISTANCE,
                joints: params.joints,
                value: params.value,
                offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.DIMENSION_OFFSET || 30),
                isRadius: params.isRadius || false
            }, params);
        case CONSTRAINT_TYPES.EQUAL:
            // Equality normally operates on two shapes (lines or circles) -- engine.js synthesizes
            // joints from `shapes` at solve time. An arc's two rim points are ONE shape apiece (no
            // second shape to be equal to), so makeArc()'s structural equal-radius constraint needs
            // the definition's OTHER supported input mode directly: explicit joints [a,b,c,d] ->
            // len(a,b) == len(c,d) (packages/core/solver/definitions.js's `equal.computeError`
            // already prefers this form when present). Mirrors DISTANCE's existing joints/shapes dual mode.
            if (params.joints && params.joints.length >= 4) {
                return { type: CONSTRAINT_TYPES.EQUAL, joints: params.joints.slice() };
            }
            if (!params.shapes || params.shapes.length < 2) return null;
            return { type: CONSTRAINT_TYPES.EQUAL, shapes: params.shapes.slice() };

        case CONSTRAINT_TYPES.ANGLE: {
            if (!params.shapes || params.shapes.length !== 2) return null;
            const angle = withDimensionState({
                type: CONSTRAINT_TYPES.ANGLE,
                shapes: params.shapes.slice(),
                value: params.value,
                offset: Number.isFinite(params.offset) ? params.offset : (SolverConfig.ANGLE_OFFSET || 40)
            }, params);
            // TASK 553: a DRIVING angle measures one stored sector (#core/angle-sector.js), the default when none was given; a reference
            // measures the sector its label sits in and stores none
            if (!angle.isDriven) angle.sector = angleSectorOf(params);
            return angle;
        }

        case CONSTRAINT_TYPES.MIDPOINT:
            // task 875: a point on an ARC's sweep midpoint is { joint, shape } (Fusion's addMidPoint(point, arc)); a line's is joints [a, b, m]
            if (params.joint && params.shape && !params.joints) return { type: CONSTRAINT_TYPES.MIDPOINT, joint: params.joint, shape: params.shape };
            if (!params.joints || params.joints.length !== 3) return null;
            return { type: CONSTRAINT_TYPES.MIDPOINT, joints: params.joints.slice() };

        case CONSTRAINT_TYPES.SYMMETRIC: {
            // task 563 (#core/symmetric.js): points { joints: [p, q], line }; lines and circles / arcs { shapes, line }. Fields in this one order
            // (byte-stable saves). Task 572: the line form mirrors the infinite lines, so it has no end pairs; the joints a task-563 file stored
            // with two lines ([p1, q1, p2, q2]) are dropped here, where every stored constraint (load, undo, paste) becomes one.
            if (!params.line) return null;
            if (Array.isArray(params.shapes) && params.shapes.length === 2) return { type: CONSTRAINT_TYPES.SYMMETRIC, shapes: params.shapes.slice(), line: params.line };
            if (Array.isArray(params.joints) && params.joints.length === 2) return { type: CONSTRAINT_TYPES.SYMMETRIC, joints: params.joints.slice(), line: params.line };
            return null;
        }

        case CONSTRAINT_TYPES.OFFSET: {
            // task 650: the stored form is #core/offset.js offsetConstraintRecord's, plus the dimension state
            const rec = offsetConstraintRecord(params);
            return rec ? withDimensionState(rec, params) : null;
        }

        case CONSTRAINT_TYPES.CIRCULAR_PATTERN:
        case CONSTRAINT_TYPES.RECTANGULAR_PATTERN:
            // task 658: the stored form is #core/pattern.js patternConstraintRecord's (load, undo, paste)
            return patternConstraintRecord({ ...params, type });

        default:
            dbg.warn('app', 'Unknown constraint type:', type);
            return null;
    }
}

/**
 * Check if a constraint already exists (duplicate detection)
 * @param {array} constraints - Existing constraints array
 * @param {string} type - Constraint type to check
 * @param {object} params - Constraint parameters
 * @returns {boolean} True if duplicate exists
 */
export function hasConstraint(constraints, type, params) {
    const declared = constraintType(type); // TASK 1056: a declared type's duplicate test is its entry's (#core/constraint-registry.js same)
    for (const c of constraints) {
        if (c.type !== type) continue;
        if (declared) {
            if (declared.same(c, params)) {
                dbg.log('constraints', `[hasConstraint] Duplicate found (${type}):`, c);
                return true;
            }
            continue;
        }
        
        switch (type) {
            case CONSTRAINT_TYPES.COINCIDENT:
                // Check both orderings
                if (c.joints && params.joints) {
                    const [a, b] = c.joints;
                    const [x, y] = params.joints;
                    if ((a === x && b === y) || (a === y && b === x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (coincident):', c);
                        return true;
                    }
                }
                break;
                
            case CONSTRAINT_TYPES.POINT_ON_LINE:
                if (c.joint === params.joint && c.shape === params.shape) return true;
                break;
                
            case CONSTRAINT_TYPES.HORIZONTAL:
            case CONSTRAINT_TYPES.VERTICAL:
                // Same joints in any order
                if (c.joints && params.joints) {
                    const cSet = new Set(c.joints);
                    if (params.joints.every(j => cSet.has(j)) && params.joints.length === c.joints.length) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (H/V):', c);
                        return true;
                    }
                }
                break;
                
            case CONSTRAINT_TYPES.PERPENDICULAR:
                if (c.shapes && params.shapes) {
                    const [a, b] = c.shapes;
                    const [x, y] = params.shapes;
                    if ((a === x && b === y) || (a === y && b === x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (parallel/perp):', c);
                        return true;
                    }
                }
                break;
                
            case CONSTRAINT_TYPES.COLLINEAR:
                if (c.shapes && params.shapes) {
                    const [a, b] = c.shapes; const [x, y] = params.shapes;
                    if ((a === x && b === y) || (a === y && b === x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (collinear shapes):', c);
                        return true;
                    }
                }
                // Fallthrough to check joints if mixed (legacy)
                break;

            case CONSTRAINT_TYPES.TANGENT:
                // Line+Circle form
                if (c.line && c.circle && params.line && params.circle) {
                    if (c.line === params.line && c.circle === params.circle) return true;
                }
                // Shapes form
                if (c.shapes && params.shapes) {
                    const [a, b] = c.shapes; const [x, y] = params.shapes;
                    if ((a === x && b === y) || (a === y && b === x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (tangent):', c);
                        return true;
                    }
                }
                break;
            case CONSTRAINT_TYPES.DISTANCE:
                if (params.isRadius && c.isRadius) {
                    // a REFERENCE radial dimension never blocks a new DRIVING one on the same shape (task 1008, D-13: the same as a shape with none)
                    if (c.shape && params.shape && c.shape === params.shape) return !((c.isDriven || c.driven) && !(params.isDriven || params.driven));
                } else if (c.shapes && params.shapes) {
                    // Line-Line distance check
                    const [a, b] = c.shapes; const [x, y] = params.shapes;
                    if ((a === x && b === y) || (a === y && b === x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (distance shapes):', c);
                        return true;
                    }
                } else if (c.joints && params.joints) {
                    // legacy joint-based distance duplicate check
                    const cSet = new Set(c.joints);
                    if (params.joints.every(j => cSet.has(j)) && params.joints.length === c.joints.length) {
                        // Check dimMode to allow multiple dimensions (Aligned/Horizontal/Vertical) on same joints
                        const m1 = c.dimMode || 'aligned';
                        const m2 = params.dimMode || 'aligned';
                        if (m1 !== m2) return false;

                        dbg.log('constraints', '[hasConstraint] Duplicate found (distance joints):', c);
                        return true;
                    }
                }
                break;
            case CONSTRAINT_TYPES.EQUAL:
                if (c.shapes && params.shapes) {
                    const [a,b] = c.shapes; const [x,y] = params.shapes;
                    if ((a===x && b===y) || (a===y && b===x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (angle/equal):', c, 'vs params:', params);
                        return true;
                    }
                } else if (c.joints && params.joints && c.joints.length === 4 && params.joints.length === 4) {
                    // Joints-based EQUAL (an arc's structural center<->rim pair) -- same 4 joints, either
                    // pair order, is the same constraint.
                    const samePair = (p, q) => (p[0] === q[0] && p[1] === q[1]) || (p[0] === q[1] && p[1] === q[0]);
                    const cP1 = [c.joints[0], c.joints[1]], cP2 = [c.joints[2], c.joints[3]];
                    const pP1 = [params.joints[0], params.joints[1]], pP2 = [params.joints[2], params.joints[3]];
                    if ((samePair(cP1, pP1) && samePair(cP2, pP2)) || (samePair(cP1, pP2) && samePair(cP2, pP1))) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (equal joints):', c, 'vs params:', params);
                        return true;
                    }
                }
                break;

            case CONSTRAINT_TYPES.ANGLE:
                if (c.shapes && params.shapes) {
                    const [a,b] = c.shapes; const [x,y] = params.shapes;
                    if ((a===x && b===y) || (a===y && b===x)) {
                        dbg.log('constraints', '[hasConstraint] Duplicate found (angle/equal):', c, 'vs params:', params);
                        return true;
                    }
                }
                break;
            
            case CONSTRAINT_TYPES.SYMMETRIC: {
                // the same symmetry line and the same two entities, in either pick order
                if (c.line !== params.line) break;
                const pair = (x) => (Array.isArray(x.shapes) && x.shapes.length === 2 ? x.shapes : Array.isArray(x.joints) && x.joints.length === 2 ? x.joints : null);
                const a = pair(c), b = pair(params);
                if (a && b && ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]))) return true;
                break;
            }

            case CONSTRAINT_TYPES.MIDPOINT:
                if (c.joints && params.joints && c.joints.length === 3 && params.joints.length === 3) {
                    // joints[2] is the midpoint joint — must match exactly
                    if (c.joints[2] !== params.joints[2]) break;
                    // Endpoints (joints[0], joints[1]) can be in either order
                    const cEnds = new Set([c.joints[0], c.joints[1]]);
                    if (cEnds.has(params.joints[0]) && cEnds.has(params.joints[1])) {
                        return true;
                    }
                }
                // task 875: the arc form, the same point on the same arc
                if (c.joint && c.shape && c.joint === params.joint && c.shape === params.shape) return true;
                break;
        }
    }
    
    return false;
}

/**
 * Add a constraint to the state if it doesn't already exist
 * @param {object} state - App state with constraints array
 * @param {string} type - Constraint type
 * @param {object} params - Constraint parameters
 * @returns {boolean} True if constraint was added
 */
export function addConstraint(state, type, params) {
    // Ignore preview constraints (synthetic previews should never be persisted)
    if (params && params.__isPreview) {
        dbg.log('constraints', '[addConstraint] Ignoring preview constraint:', type, params);
        return false;
    }
    
    // Check for duplicates
    if (hasConstraint(state.constraints, type, params)) {
        dbg.log('constraints', '[addConstraint] Duplicate constraint rejected:', type, params);
        return false;
    }
    // R1-15 / R1-11: a distance CREATED with no placement of its own (a draw-time box, a tool's typed size) takes the default placement among the
    // existing labels and shapes (#core/dim-label.js), HERE and not in pushConstraint (a restore puts back exactly what was saved, task 1019). A
    // dimension a tool places itself (the Dimension tool) carries its offset and is untouched.
    if (type === CONSTRAINT_TYPES.DISTANCE && params && !Number.isFinite(params.offset) && !params.glyphPos && !params.__pos && !params.labelPos && !Number.isFinite(params.labelAngle) && !Number.isFinite(params.labelSlide)) {
        return pushConstraint(state, type, { ...params, ...(defaultLabelPlacement({ type, ...params }, state) || {}) });
    }
    return pushConstraint(state, type, params);
}

// Validate, name and push ONE constraint (no duplicate check): addConstraint after its duplicate check, and restoreConstraintObject
// (its object form refuses a preview first, addObjectWith). ONLY what a restore needs too: a step for a NEW constraint (a default, a
// placement) belongs in addConstraint, never here (a restore puts back exactly what was saved, task 1019).
function pushConstraint(state, type, params) {
    // Normalize params for robustness (accept Sets or joint objects)
    const normalized = Object.assign({}, params || {});
    try{
        if (normalized.joints && !Array.isArray(normalized.joints)) {
            if (normalized.joints instanceof Set) normalized.joints = Array.from(normalized.joints);
            else if (normalized.joints instanceof Map) normalized.joints = Array.from(normalized.joints.keys());
            else normalized.joints = Array.from(normalized.joints);
        }
        if (Array.isArray(normalized.joints) && normalized.joints.length > 0 && typeof normalized.joints[0] === 'object') {
            // Support joint objects {id: 'j1'} => convert to ids
            normalized.joints = normalized.joints.map(j => (j && j.id) ? j.id : j);
        }
    }catch(_){ }

    // TASK 535: every dimension has a name; one without (a new dimension, or a version-1 file) gets the next automatic one HERE, the
    // only place. It goes in BEFORE createConstraint so withDimensionState writes name and expression in one fixed order (byte-stable saves).
    if (isDimension({ ...normalized, type }) && !normalized.name) normalized.name = nextDimensionName(state.constraints, state.parameters);

    // Create validated constraint
    const constraint = createConstraint(type, normalized);
    if (!constraint) {
        // Provide extra diagnostic information to make debugging easier
        try{
            dbg.warn('constraints', '[addConstraint] Invalid constraint:', type, params, 'normalized:', normalized);
        }catch(_){
            dbg.warn('constraints', '[addConstraint] Invalid constraint:', type);
        }
        return false;
    }
    
    dbg.log('constraints', '[addConstraint] Adding constraint:', constraint);
    state.constraints.push(constraint);
    return true;
}

/**
 * Safely add a ready-made constraint object into the state.
 * This validates, performs duplicate-checking and delegates to `addConstraint`.
 * @param {object} state
 * @param {object} constraintObj
 * @returns {boolean} True if added
 */
export function addConstraintObject(state, constraintObj) {
    return addObjectWith(state, constraintObj, addConstraint);
}

/**
 * TASK 1019 (R2-02): put back a constraint object that was IN the state (an undo / redo snapshot, sketch-state.js _restoreSnapshot; a saved
 * document, document.js deserializeDocument): the same validation as addConstraintObject (createConstraint's fields, the multi-joint
 * coincident expansion, a missing dimension name) but NO duplicate check, so what was saved comes back exactly. The duplicate check
 * belongs to creation (addConstraintObject, ConstraintManager): it took a reference dimension placed beside an edge's driving one, or a
 * second reference of the same edge, for a duplicate and dropped it.
 * @returns {boolean} True if added
 */
export function restoreConstraintObject(state, constraintObj) {
    return addObjectWith(state, constraintObj, pushConstraint);
}

function addObjectWith(state, constraintObj, add) {
    if (!constraintObj || typeof constraintObj !== 'object') return false;
    if (constraintObj.__isPreview) {
        dbg.log('constraints', '[addConstraintObject] Ignoring preview constraint object', constraintObj);
        return false;
    }
    
    if (!constraintObj.type) {
        dbg.warn('constraints', '[addConstraintObject] Missing type on constraint object', constraintObj);
        return false;
    }
    
    // Expand multi-joint coincident into pairwise constraints so solver and UI treat them consistently
    if (constraintObj.type === CONSTRAINT_TYPES.COINCIDENT && Array.isArray(constraintObj.joints)) {
        const ids = constraintObj.joints.map(j => (j && j.id) ? j.id : j).filter(Boolean);
        if (ids.length > 2) {
            const anchor = ids[0];
            let added = false;
            for (let i = 1; i < ids.length; i++) {
                const ok = add(state, constraintObj.type, { ...constraintObj, joints: [anchor, ids[i]] });
                added = added || ok;
            }
            return added;
        }
    }

    // the canonical path: validate (and, for addConstraintObject, dedupe) and push
    return add(state, constraintObj.type, constraintObj);
}

// Convenience helpers for common constraints operating on shapes or joints
export function addHorizontal(state, shapeOrJoints) {
    // DEPRECATION: Use ConstraintManager.addHorizontal or ConstraintManager.addHorizontalOrVertical instead
    try{ dbg.warn('constraints', '[DEPRECATION] addHorizontal() is deprecated; use ConstraintManager.addHorizontal(state, joints, { source, autoSolve })'); }catch(_){ }
    try{
        // If a shape id is provided, look up its joints
        if (typeof shapeOrJoints === 'string') {
            const s = state.shapes.find(xx => xx.id === shapeOrJoints);
            if (!s || !s.joints || s.joints.length < 2) return false;
            return ConstraintManager.addHorizontal(state, [s.joints[0], s.joints[1]]);
        }
        // Otherwise assume array of joint ids
        if (Array.isArray(shapeOrJoints)) return ConstraintManager.addHorizontal(state, shapeOrJoints);
    }catch(_){ }
    return false;
}

export function addVertical(state, shapeOrJoints) {
    // DEPRECATION: Use ConstraintManager.addVertical instead
    try{ dbg.warn('constraints', '[DEPRECATION] addVertical() is deprecated; use ConstraintManager.addVertical(state, joints, { source, autoSolve })'); }catch(_){ }
    try{
        if (typeof shapeOrJoints === 'string') {
            const s = state.shapes.find(xx => xx.id === shapeOrJoints);
            if (!s || !s.joints || s.joints.length < 2) return false;
            return ConstraintManager.addVertical(state, [s.joints[0], s.joints[1]]);
        }
        if (Array.isArray(shapeOrJoints)) return ConstraintManager.addVertical(state, shapeOrJoints);
    }catch(_){ }
    return false;
}

export function addPerpendicular(state, shapeA, shapeB) {
    // DEPRECATION: Use ConstraintManager.addPerpendicular instead
    try{ dbg.warn('constraints', '[DEPRECATION] addPerpendicular() is deprecated; use ConstraintManager.addPerpendicular(state, shapeA, shapeB, { source, autoSolve })'); }catch(_){ }
    try{
        // Accept either shape ids or shape objects
        const aId = typeof shapeA === 'string' ? shapeA : (shapeA && shapeA.id);
        const bId = typeof shapeB === 'string' ? shapeB : (shapeB && shapeB.id);
        if (!aId || !bId) return false;
        return ConstraintManager.addPerpendicular(state, aId, bId);
    }catch(_){ }
    return false;
}