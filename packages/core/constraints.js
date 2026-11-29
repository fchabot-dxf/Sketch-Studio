// ═══════════════════════════════════════════════════════════════════════════════
// CONSTRAINTS - Constraint creation, validation, and management
// ═══════════════════════════════════════════════════════════════════════════════

import { dbg } from './debug.js';
import { ConstraintManager } from './constraint-manager.js';
import { isDimension, nextDimensionName } from './parameters.js';
import { defaultLabelPlacement, labelOf } from './dim-label.js'; // TASK 1065: a type whose new dimensions take the default placement (dimension.label.defaultPlacement)
import { constraintType } from './constraint-registry.js'; // TASK 1056: the declared constraint types (#core/constraint-registry.js)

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
    }
    return { joints: constraintJoints, shapes: constraintShapes };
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
    dbg.warn('app', 'Unknown constraint type:', type);
    return null;
}

/**
 * Check if a constraint already exists (duplicate detection)
 * @param {array} constraints - Existing constraints array
 * @param {string} type - Constraint type to check
 * @param {object} params - Constraint parameters
 * @returns {boolean} True if duplicate exists
 */
export function hasConstraint(constraints, type, params) {
    const declared = constraintType(type);
    for (const c of constraints) {
        if (c.type !== type) continue;
        // TASK 1056: a declared type's duplicate test is its entry's (#core/constraint-registry.js same; TASK 1063: null ends the search)
        const same = declared ? declared.same(c, params) : false;
        if (same === null) return false;
        if (same) {
            if (!declared.sameLogs) dbg.log('constraints', `[hasConstraint] Duplicate found (${type}):`, c);
            return true;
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
    if ((labelOf({ type }) || {}).defaultPlacement && params && !Number.isFinite(params.offset) && !params.glyphPos && !params.__pos && !params.labelPos && !Number.isFinite(params.labelAngle) && !Number.isFinite(params.labelSlide)) {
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
    
    // An object that stands for several constraints is added as them, so solver and UI treat them consistently (TASK 1059: declared by its
    // type, #core/constraint-registry.js expand: a multi-joint coincident is added pairwise)
    const declared = constraintType(constraintObj.type);
    const parts = declared && declared.expand ? declared.expand(constraintObj) : null;
    if (parts) {
        let added = false;
        for (const part of parts) {
            const ok = add(state, constraintObj.type, part);
            added = added || ok;
        }
        return added;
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