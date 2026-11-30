// Unified constraint creation service
import { constraintReferencesAxis, referenceView } from './reference-lines.js';
import { dbg } from './debug.js';
import { CONSTRAINT_TYPES } from './constants.js';
import * as constraints from './constraints.js';
import { SolverConfig } from './solver-config.js';
import { measureResidual, measureShapeSizes, findCollapsedShape, withIndefiniteArticle, unsatisfiedConstraints } from './constraint-verifier.js';
import { relationConflict } from './constraint-relations.js'; // TASK 1068: the rules BETWEEN two types (the math pre-check)
import { snapshotSolverState, restoreSolverState } from './solver/engine.js';
import { placeForCreation as placeByTable, constraintOperands } from './creation-placement.js';
import { constraintType, registryTypesWith, dimensionOf } from './constraint-registry.js'; // TASK 1056: the declared constraint types (#core/constraint-registry.js)
import { EDGE_REFERENCE, REDUNDANT_REFERENCE } from './dimension-determined.js';
import { curveRefusal } from './curve-kinds.js'; // TASK 762: a point held on a curve kind that cannot hold one
import { textConstraintRefusal } from './text.js'; // TASK 845: only a text's anchor point takes a constraint
import { coincidentClusters } from './coincident-clusters.js'; // TASK 1073: THE reader of the coincidence relation (a fixed point through a coincident chain)

// Notification seam: the shell injects a notifier via setConstraintNotifier(); the
// brain stays headless (default no-op) so core never imports the UI layer.
let notify = () => {};
export function setConstraintNotifier(fn) { notify = typeof fn === 'function' ? fn : () => {}; }

// A distance that comes in as a REFERENCE because the sketch already determines it (createConstraint below): its reason and its notice.
// (TASK 1067: the two reasons live in #core/dimension-determined.js: the placement reads them too)
const REFERENCE_NOTICES = {
    [EDGE_REFERENCE]: 'Dimension added as reference — this edge already has a driving dimension.',
    [REDUNDANT_REFERENCE]: 'Dimension added as reference — already determined by the existing dimensions.',
};
// TASK 589: shows that notice for `c` (nothing when it is not such a reference). createConstraint shows it when the distance is created,
// unless the caller passes { quietReference: true }: the dimension tool's line-length PREVIEW, which a second pick may still turn into
// another dimension; the tool shows it when that preview is placed (Fusion asks about a driven dimension on placement, not on the pick).
export function announceReference(c) {
    const msg = c && REFERENCE_NOTICES[c.drivenReason];
    if (msg) dbg.log('constraints', `[ConstraintManager] ${msg}`, { id: c && c.id, drivenReason: c && c.drivenReason });
}

// The ONE over-constrained notice (owner turns 3418-3420, Fusion's own wording and look): shown whenever a constraint the user asked for
// would over-constrain the sketch: an exact duplicate, a contradiction, a conflict. The notifier draws it (type 'overconstrained': the
// light panel, the red circle with the X, "1 error(s)"); the reason and the ERR code stay in the debug log, never in the toast.
export const OVER_CONSTRAINED_TEXT = 'Sketch geometry over constrained';
export function announceOverConstrained() { notify(OVER_CONSTRAINED_TEXT, 'overconstrained', 3000); }

// Structural constraint types — cannot be driven, must be rejected on conflict (TASK 1056: every declared type whose entry says so,
// #core/constraint-registry.js structural; TASK 1062: the symmetric too: no type is written here any more)
const STRUCTURAL_TYPES = new Set([
    ...registryTypesWith('structural')
]);

// TASK 1068: the math pre-check's order (_mathPreCheck): the relations on the same operand pair, the type's own impossibility, then the relations
// with the H / V of its lines, across a parallel, of the driving sizes (#core/constraint-relations.js forms): the old per-type switch's order
const PRE_CHECK_ORDER = Object.freeze(['samePair', 'impossible', 'lineAxes', 'acrossVia', 'sameSize']);

export class ConstraintManager {
    static canAddConstraint(state, type, params, options = {}) {
        const opts = { full: false, solveIterations: SolverConfig.SANDBOX_ITERATIONS || 20, ...options };
        if (!state || !type || !params) return { ok: false, reason: 'invalid input' };

        if (!this.validateParams(type, params)) {
            return { ok: false, reason: 'invalid params' };
        }

        const normalized = this.normalizeParams(type, params);
        const mathConflict = this._mathPreCheck(state, type, normalized);
        if (mathConflict) return { ok: false, reason: mathConflict, conflictType: 'math' };

        if (opts.full && state.engine && typeof state.engine.solve === 'function') {
            const solverConflict = this._sandboxVerify(state, type, normalized, opts.solveIterations);
            if (solverConflict) return { ok: false, reason: 'creates a conflict', conflictType: 'sandbox' };
        }

        return { ok: true };
    }
    // True if EVERY joint a constraint touches (directly via joints, or via its shapes/shape/line/circle)
    // is fixed (or the anchored origin) — i.e. the constraint has NO degrees of freedom to satisfy it, so
    // an unsatisfied one is genuinely infeasible (vs merely slow / not-yet-assembled).
    static _allConstraintJointsFixed(state, c) {
        if (!c) return false;
        const ids = new Set();
        (c.joints || []).forEach(id => ids.add(id));
        const addShapeJoints = (sid) => {
            const sh = state.shapes && state.shapes.find(s => s.id === sid);
            if (sh && Array.isArray(sh.joints)) sh.joints.forEach(id => ids.add(id));
        };
        (c.shapes || []).forEach(addShapeJoints);
        if (c.shape) addShapeJoints(c.shape);
        if (c.line) addShapeJoints(c.line);
        if (c.circle) addShapeJoints(c.circle);
        if (ids.size === 0) return false;
        for (const id of ids) {
            const j = state.joints.get(id);
            if (!j) return false;
            if (!j.fixed && id !== 'j_origin') return false;
        }
        return true;
    }

    static createConstraint(state, type, params, options = {}) {
        // a constraint naming an axis is validated and placed against the scene (real + the two built-in reference lines, task 539); any other is untouched
        if (constraintReferencesAxis(params)) state = referenceView(state);
        const opts = {
            autoSolve: true,
            solveIterations: 500,
            source: 'unknown',
            skipVerify: false,
            quietReference: false, // TASK 589: see announceReference
            ...options
        };

        // Basic validation
        if (!this.validateParams(type, params)) {
            dbg.warn('constraints', `[ConstraintManager] Invalid params for ${type}:`, params);
            return null;
        }

        // TASK 762: a point ON a curve whose kind cannot hold one (#core/curve-kinds.js CURVE_REFUSALS pointOnCurve: a Bezier, its control points are
        // shape data, not solver unknowns) is refused with the reason; the point stays where it was placed
        // TASK 845: a constraint on a text's insides (a letter's curve or point, the text shape) is refused the same way: its letters are derived
        // from the text (#core/text.js textConstraintRefusal); only its anchor point takes one
        const onCurveWhy = this.pointOnCurveRefusal(state, type, params) || textConstraintRefusal(state, params);
        if (onCurveWhy) {
            notify(onCurveWhy, 'warning', 3500);
            dbg.warn('constraints', `[ConstraintManager] ${type} refused: ${onCurveWhy}`);
            return null;
        }

        // Normalize params
        const normalized = this.normalizeParams(type, params);

        // TASK 1056: a declared type prepares its new constraint itself (#core/constraint-registry.js prepare: a PARALLEL turns an anti-parallel
        // second line round, so the solver never flips it; TASK 1059: a PERPENDICULAR locks its branch, a COLLINEAR of a horizontal and a vertical
        // line is refused; TASK 1060: a TANGENT of two circles / arcs locks its side, #core/tangent.js lockTangentBranch). A returned reason refuses
        // it: it would over-constrain the sketch (the over-constrained notice; nothing is added).
        const declared = constraintType(type);
        const refusal = declared && declared.prepare ? declared.prepare(state, normalized) : null;
        if (refusal) {
            announceOverConstrained();
            dbg.warn('constraints', `[ConstraintManager] ${type} refused: ${refusal}`);
            return null;
        }

        // Check duplicates
        if (constraints.hasConstraint(state.constraints, type, normalized)) {
            dbg.log('constraints', `[ConstraintManager] Duplicate ${type} constraint rejected`);
            if (opts.source === 'toolbar') announceOverConstrained(); // a tool's request is told; a snap's or a tool-internal duplicate stays silent
            return null;
        }

        // One driving dimension per edge: a 2nd DISTANCE on a joint-pair/edge (or radius shape) that
        // already has a DRIVING distance comes in as a REFERENCE, never a silent 2nd driver.
        // (hasConstraint above only dedups same-dimMode exact dups; a different-dimMode distance that
        // happens to agree numerically otherwise slips through as a 2nd driver — the root of the user's
        // ERR-DRIVE-01: two drivers already fighting on the edge.)
        // (TASK 1063: the dimension's own rule, #core/constraint-registry.js dimension.heldBy: a distance)
        const dimension = dimensionOf({ type });
        if (dimension && dimension.heldBy && !normalized.isDriven && !normalized.driven &&
            dimension.heldBy(state, normalized)) {
            normalized.isDriven = true;
            normalized.driven = true;
            normalized.drivenReason = EDGE_REFERENCE;
            if (!opts.quietReference) announceReference(normalized);
            dbg.log('constraints', `[ConstraintManager] 2nd distance on a driven edge -> reference`);
        }

        // Generalize (subsumes the same-edge case): a new DRIVING distance whose Jacobian row is
        // RANK-REDUNDANT against the existing non-driven constraints is already DETERMINED (e.g. the
        // opposite edge of an already-dimensioned rect — fixed by the facing edge + the two verticals).
        // Bring it in as a REFERENCE, not a 2nd driver. Uses rank-INCREASE of the new row, NOT the global
        // rankDeficient flag (which is also true whenever a legit DOF like an undimensioned height is free).
        // TASK 1006 (B-9 / D-25): ONE rule for every dimension the rank test reads (isDimensionDetermined's types): an ANGLE too.
        // (TASK 1063: every dimension that can be a reference, #core/constraint-registry.js dimension.driven)
        if (dimension && dimension.driven && !normalized.isDriven && !normalized.driven &&
            state.engine && typeof state.engine.isDistanceRedundant === 'function' &&
            state.engine.isDistanceRedundant({ ...normalized, type })) {
            normalized.isDriven = true;
            normalized.driven = true;
            normalized.drivenReason = REDUNDANT_REFERENCE;
            if (!opts.quietReference) announceReference(normalized);
            dbg.log('constraints', `[ConstraintManager] rank-redundant ${type} -> reference`);
        }

        // ── Conflict detection ─────────────────────────────────────────
        // Two layers:
        //   1. Math pre-check — catches common contradictions instantly (µs)
        //   2. Sandbox fallback — catches complex multi-constraint conflicts (~60 solver iterations)
        if (!opts.skipVerify) {
            // Layer 1: Pure math check against existing constraints
            const mathConflict = this._mathPreCheck(state, type, normalized);
            if (mathConflict) {
                const isStructural = STRUCTURAL_TYPES.has(type);
                if (isStructural) {
                    // an invalid pick (a symmetric of the same point twice ...: TASK 1062, the entry's pickRefusal) says so; every other refusal
                    // is a conflict with the sketch
                    if (!(declared && declared.pickRefusal && declared.pickRefusal(mathConflict))) announceOverConstrained();
                    else notify(`${this._friendlyName(type)} rejected — ${mathConflict}`, 'error', 3000);
                    dbg.warn('constraints', `[ConstraintManager] ${type} math-rejected: ${mathConflict} [ERR-CMATH-01]`);
                    return null;
                } else {
                    normalized.isDriven = true;
                    normalized.driven = true;
                    normalized.drivenReason = `math-precheck: ${mathConflict} [ERR-CMATH-02]`;
                    dbg.log('constraints', `[ConstraintManager] ${type} auto-driven: ${mathConflict} [ERR-CMATH-02]`);
                }
            }

            // SYMMETRIC (task 563; TASK 1062: a type whose entry says refuseRedundant): refused when the sketch already determines it (no row of it
            // raises the rank of the existing driving constraints, the engine's rank test): already symmetric (redundant), or a contradiction of
            // what already holds the entities.
            if (!mathConflict && declared && declared.refuseRedundant && state.engine && typeof state.engine.isDistanceRedundant === 'function'
                && state.engine.isDistanceRedundant({ ...normalized, type })) {
                const satisfied = measureResidual({ ...normalized, type }, state.joints, state.shapes) <= (SolverConfig.VERIFIER_TOLERANCE || 0.001);
                announceOverConstrained();
                dbg.warn('constraints', `[ConstraintManager] ${type} refused: rank-redundant (${satisfied ? 'already satisfied' : 'unsatisfied'})`);
                return null;
            }

            // Layer 2: Sandbox solver check (only if math didn't already catch it)
            if (!mathConflict && state.engine && typeof state.engine.solve === 'function') {
                const solverConflict = this._sandboxVerify(state, type, normalized, opts.solveIterations);
                if (solverConflict) {
                    const isStructural = STRUCTURAL_TYPES.has(type);

                    // Try to gather diagnostic payload from last sandbox run (attached by _sandboxVerify)
                    const diag = (state && state._lastSandboxDiagnostic) ? state._lastSandboxDiagnostic : null;
                    const diagMsg = diag && diag.residual !== undefined ? ` (res: ${Number(diag.residual).toFixed(4)}${diag.id ? `, id: ${diag.id}` : ''})` : '';

                    if (isStructural) {
                        announceOverConstrained();
                        dbg.warn('constraints', `[ConstraintManager] ${this._friendlyName(type)} rejected: creates a conflict${diagMsg} [ERR-CSOLVE-01]`, diag || 'no-diag');
                        return null;
                    } else {
                        normalized.isDriven = true;
                        normalized.driven = true;
                        normalized.drivenReason = `sandbox-conflict [ERR-CSOLVE-02]`;
                        dbg.log('constraints', `[ConstraintManager] ${type} auto-driven (sandbox) [ERR-CSOLVE-02]`, diag || 'no-diag');
                    }
                }
            }
        }

        // Snapshot the solver state (joint positions and circle radii) BEFORE persisting, so a genuinely over-constraining ADD can be
        // handled below: an over-constraining DIMENSION is KEPT as a driven reference (a measurement is useful and, now
        // that the engine skips driven rows, harmless); a non-dimension GEOMETRIC constraint is refused +
        // reverted to this last-valid shape.
        const _tol = SolverConfig.VERIFIER_TOLERANCE || 0.001;
        const _unsatisfiedBefore = new Set(unsatisfiedConstraints(state.constraints, state.joints, state.shapes, _tol));
        const _preAdd = snapshotSolverState(state.joints, state.shapes, state.constraints);
        const _sizesBefore = measureShapeSizes(state);

        // Fusion parity: the operand that gives way is placed on its target BEFORE the solve (placeForCreation, task 525).
        this.placeForCreation(state, type, normalized);

        // Use existing canonical addConstraint path to validate and persist
        const added = constraints.addConstraint(state, type, normalized);
        if (!added) {
            dbg.warn('constraints', `[ConstraintManager] Failed to add ${type} constraint via addConstraint()`);
            return null;
        }

        // Find the constraint we just added
        let created = null;
        for (let i = state.constraints.length - 1; i >= 0; i--) {
            const c = state.constraints[i];
            if (c.type !== type) continue;
            // Heuristic match: compare keys (TASK 1056: a declared type by its entry's test, #core/constraint-registry.js justAdded, else same)
            if (declared) {
                if ((declared.justAdded || declared.same)(c, normalized)) { created = c; break; }
            } else {
                created = c; break;
            }
        }

        // Auto-solve if requested
        let _solveRes = null;
        if (opts.autoSolve && state.engine && typeof state.engine.solve === 'function') {
            try {
                _solveRes = state.engine.solve(opts.solveIterations);
            } catch (e) {
                console.error('[ConstraintManager] Solver error:', e);
            }
        }

        // A solve that satisfied the new constraint by collapsing a line / arc / circle to a point destroyed geometry: refuse + revert,
        // for every constraint type (task 521; a shape the user sized on purpose is exempt, see findCollapsedShape).
        const collapsed = created && typeof created === 'object' ? findCollapsedShape(state, _sizesBefore) : null;
        if (collapsed) {
            const ci = state.constraints.indexOf(created);
            if (ci >= 0) state.constraints.splice(ci, 1);
            restoreSolverState(state.joints, state.shapes, _preAdd);
            if (opts.autoSolve && state.engine && typeof state.engine.solve === 'function') {
                try { state.engine.solve(opts.solveIterations); } catch (e) { console.error('[ConstraintManager] Solver error:', e); }
            }
            notify(`Can't add ${this._friendlyName(type)} — it would collapse ${withIndefiniteArticle(collapsed.type)} to a point. Reverted.`, 'warning', 3500);
            dbg.warn('constraints', `[ConstraintManager] ${type} ADD refused + reverted (collapsed ${collapsed.type} ${collapsed.id})`);
            return null;
        }

        // Over-constraining ADD → REFUSE + REVERT. A new DRIVING distance that leaves the sketch
        // non-converged is a GENUINE conflict (redundant dims became references above and DO converge;
        // structural conflicts were rejected above). Remove it, restore the last-valid geometry, re-solve,
        // and surface a clear error — never leave the sketch silently non-converged. (The EDIT-path analogue
        // lives in numeric-input-manager handleCommit.)
        const _newlyUnsatisfied = () => unsatisfiedConstraints(state.constraints, state.joints, state.shapes, _tol)
            .some(oc => oc === created || !_unsatisfiedBefore.has(oc));
        if (_preAdd && created && typeof created === 'object' &&
            _solveRes && _solveRes.converged === false && _newlyUnsatisfied()) {
            if (dimension && dimension.driven) {
                // Over-constraining DIMENSION → KEEP it as a driven REFERENCE (never delete a measurement).
                // The engine skips driven rows, so re-solving lets the geometry settle (the reference no
                // longer fights) and the reference displays the actual measured value.
                created.isDriven = true; created.driven = true;
                created.drivenReason = 'over-constrained — kept as reference (driven by geometry)';
                if (opts.autoSolve && state.engine && typeof state.engine.solve === 'function') {
                    try { state.engine.solve(opts.solveIterations); } catch (_) {}
                }
                notify('Added as reference (driven by geometry).', 'warning', 3000);
                dbg.log('constraints', `[ConstraintManager] over-constraining ${type} ADD kept as reference`);
                return created;
            }
            // Non-dimension GEOMETRIC constraint (any type) → never leave it silently non-converged, but
            // distinguish a DESTRUCTIVE conflict from a harmlessly-unsatisfied one:
            //  1. Re-solve with a HIGH budget so a merely SLOW nonlinear constraint (tangent, …) can settle
            //     and the geometry gets a fair chance to re-satisfy the pre-existing constraints.
            //  2. If it now converges → KEEP silently (it was slow).
            //  3. Else inspect whether the add MANGLED the sketch — i.e. a PRE-EXISTING (non-driven)
            //     constraint that was satisfied is now violated:
            //       • mangled  → REFUSE + REVERT (remove + restore last valid) + a clear error.
            //       • not mangled (the new constraint is just unsatisfied/inert — e.g. a constraint the
            //         solver can't assemble) → KEEP it but show a soft notice (never silent, never deforms).
            const HIGH = Math.max(4000, (SolverConfig.ITERATIONS || 500) * 8);
            let highRes = _solveRes;
            if (state.engine && typeof state.engine.solve === 'function') {
                try { highRes = state.engine.solve(HIGH); } catch (_) {}
            }
            if (highRes && highRes.converged === false && _newlyUnsatisfied()) {
                // REFUSE + REVERT when the add is genuinely infeasible — either its geometry is FULLY PINNED
                // (no DOF, so it can never be satisfied) or it MANGLED a pre-existing constraint (deformed the
                // sketch). Otherwise it's merely unsatisfied WITHOUT deforming anything (free DOF remain, or
                // the solver can't assemble it, like a line-circle-shapes tangent) → KEEP it with a soft
                // notice. Never silent, never destructive.
                const tol = SolverConfig.CONFLICT_THRESHOLD || 0.005;
                const pinned = this._allConstraintJointsFixed(state, created);
                let mangled = null;
                if (!pinned) {
                    for (const oc of state.constraints) {
                        if (oc === created || oc.isDriven || oc.driven || _unsatisfiedBefore.has(oc)) continue;
                        if (measureResidual(oc, state.joints, state.shapes) > tol) { mangled = oc; break; }
                    }
                }
                if (pinned || mangled) {
                    const reason = pinned ? 'the geometry is fully fixed' : `conflicts with ${this._friendlyName(mangled.type)}`;
                    const ci = state.constraints.indexOf(created);
                    if (ci >= 0) state.constraints.splice(ci, 1);
                    restoreSolverState(state.joints, state.shapes, _preAdd);
                    if (opts.autoSolve && state.engine && typeof state.engine.solve === 'function') {
                        try { state.engine.solve(opts.solveIterations); } catch (_) {}
                    }
                    announceOverConstrained();
                    dbg.warn('constraints', `[ConstraintManager] Can't add ${this._friendlyName(type)}: ${reason}. Reverted. infeasible ${type} ADD refused + reverted (${pinned ? 'fully pinned' : 'mangled ' + mangled.type})`);
                    return null;
                }
                // Unsatisfied but non-destructive (free DOF / solver can't assemble it) → keep, never silent.
                notify(`${this._friendlyName(type)} added, but it can't be fully satisfied with the current constraints.`, 'warning', 3000);
                dbg.log('constraints', `[ConstraintManager] ${type} ADD kept (unsatisfied but non-destructive)`);
            }
        }

        dbg.log('constraints', `[ConstraintManager] Added ${type} constraint from ${opts.source}:`, created || { type, params: normalized });
        return created || true;
    }

    /**
     * Sandbox verification using divergence detection.
     *
     * Instead of running 500 iterations and measuring residuals, we:
     *   1. Snapshot joint positions
     *   2. Add the candidate constraint temporarily
     *   3. Run 3 short bursts of 15 iterations each (45 total)
     *   4. After each burst, measure total constraint error
     *   5. If error is GROWING or STUCK HIGH → conflict detected
     *      If error is SHRINKING toward zero → valid
     *   6. Rollback everything
     *
     * This is ~10x faster than full-solve verification and catches conflicts
     * earlier by detecting the solver fighting itself.
     */
    /**
     * Collect all active constraints in the same connected component as `seed`
     * (walking non-fixed joints and shared shapes/circle radii) so a conflict on
     * disconnected geometry never blocks adding a constraint here (UX-21).
     */
    static _componentConstraints(state, seed) {
        const comp = new Set([seed]);
        const seenJ = new Set();
        const seenC = new Set();
        const queue = [seed];
        const active = (state.constraints || []).filter(c => c && !c.isDriven && !c.driven);
        const byJoint = new Map();
        const byCircle = new Map();
        const shapesAtJoint = new Map();
        for (const s of (state.shapes || [])) {
            for (const jid of (s.joints || [])) {
                if (!shapesAtJoint.has(jid)) shapesAtJoint.set(jid, []);
                shapesAtJoint.get(jid).push(s);
            }
        }
        for (const c of active) {
            const ops = constraintOperands(state, c);
            for (const jid of [...ops.joints, ...ops.references]) {
                if (!byJoint.has(jid)) byJoint.set(jid, []);
                byJoint.get(jid).push(c);
            }
            for (const sid of ops.circles) {
                if (!byCircle.has(sid)) byCircle.set(sid, []);
                byCircle.get(sid).push(c);
            }
        }
        const pushJoint = (jid) => {
            if (!jid || seenJ.has(jid)) return;
            seenJ.add(jid);
            const j = state.joints && state.joints.get(jid);
            // Fixed joints (including j_origin) act as rigid boundaries between unrelated groups.
            if (j && j.fixed) return;
            for (const c of (byJoint.get(jid) || [])) {
                if (!comp.has(c)) { comp.add(c); queue.push(c); }
            }
            for (const s of (shapesAtJoint.get(jid) || [])) {
                for (const sj of (s.joints || [])) pushJoint(sj);
            }
        };
        while (queue.length > 0) {
            const cur = queue.shift();
            const ops = constraintOperands(state, cur);
            for (const jid of [...ops.joints, ...ops.references]) pushJoint(jid);
            for (const sid of ops.circles) {
                if (seenC.has(sid)) continue;
                seenC.add(sid);
                for (const c of (byCircle.get(sid) || [])) {
                    if (!comp.has(c)) { comp.add(c); queue.push(c); }
                }
            }
        }
        return comp;
    }

    static _sandboxVerify(state, type, params, _unused) {
        try {
            // 1. Snapshot the solver state (joint positions, circle radii and constraint scalar unknowns)
            const saved = snapshotSolverState(state.joints, state.shapes, state.constraints);
            const sizesBefore = measureShapeSizes(state);
            const baseline = new Map();
            for (const c of (state.constraints || [])) {
                if (c && !c.isDriven && !c.driven) baseline.set(c, measureResidual(c, state.joints, state.shapes));
            }

                // 1b. Start from the pose creation will start from (placeForCreation, the one place), so the check judges
            // the real add; the positions are restored below either way.
            this.placeForCreation(state, type, params);

            // 2. Temporarily add the constraint
            const tempC = { ...params, type, __sandbox: true };
            state.constraints.push(tempC);
            const comp = this._componentConstraints(state, tempC);

            // 3. Run short bursts and track error trajectory (component-scoped when a conflict already exists elsewhere, UX-21)
            const BURSTS = 3;
            const ITERS_PER_BURST = SolverConfig.SANDBOX_ITERATIONS || 20; // Must align with solver's convergence check interval (k%20)
            const CONFLICT_THRESHOLD = SolverConfig.CONFLICT_THRESHOLD; // world units — same as verifier tolerance
            const hasPreExistingConflict = [...baseline.values()].some(v => v > CONFLICT_THRESHOLD);
            const errors = [];

            let hasConflict = false;
            try {
                for (let b = 0; b < BURSTS; b++) {
                    const result = state.engine.solve(ITERS_PER_BURST);
                    // Defensive: handle engines that return undefined or malformed results
                    if (!result || typeof result.error !== 'number') {
                        // Treat as non-conflict but abort further verification
                        break;
                    }
                    let compErr = 0;
                    for (const oc of comp) {
                        const r = measureResidual(oc, state.joints, state.shapes);
                        const base = baseline.get(oc);
                        const eff = (base !== undefined && base > CONFLICT_THRESHOLD) ? Math.max(0, r - base) : r;
                        if (eff > compErr) compErr = eff;
                    }
                    errors.push(hasPreExistingConflict ? compErr : result.error);

                    // Early exit: if already converged, no conflict
                    if (hasPreExistingConflict ? compErr < 1e-6 : (result.converged && result.error < 1e-6)) break;
                }

                // 4. Analyze trajectory only if we have numeric errors
                if (errors.length > 0) {
                    hasConflict = this._detectConflict(errors, CONFLICT_THRESHOLD);
                    // A solve that "converges" by collapsing a shape to a point is not a solution (task 521).
                    if (!hasConflict && findCollapsedShape(state, sizesBefore)) hasConflict = true;

                    // Attach last-sandbox diagnostic for UI/notifications (residual + best failing constraint id when available)
                    try {
                        const final = errors[errors.length - 1];
                        const diag = { residual: final };
                        if (state && state.engine && typeof state.engine.getSolveStats === 'function') {
                            try {
                                const stats = state.engine.getSolveStats();
                                if (stats && Array.isArray(stats.constraintErrors) && stats.constraintErrors.length > 0) {
                                    diag.id = stats.constraintErrors[0].id;
                                }
                            } catch(_) { /* best-effort */ }
                        }
                        state._lastSandboxDiagnostic = diag;
                    } catch(_) { /* ignore diagnostic attach errors */ }
                } else {
                    hasConflict = false; // Fail-open if engine can't report errors
                    // Clear any previous sandbox diagnostic
                    if (state && state._lastSandboxDiagnostic) delete state._lastSandboxDiagnostic;
                }
            } finally {
                // 5. Remove temp constraint
                const idx = state.constraints.indexOf(tempC);
                if (idx !== -1) state.constraints.splice(idx, 1);

                // 6. Restore the solver state
                restoreSolverState(state.joints, state.shapes, saved);
            }

            return hasConflict;
        } catch (e) {
            dbg.warn('constraints', '[ConstraintManager] Sandbox verify error:', e);
            return false; // Fail-open
        }
    }

    /**
     * Detect conflict from error trajectory.
     *
     * Conflict signals:
     *   - Error growing between bursts (solver fighting itself)
     *   - Error stuck above threshold (solver can't reduce it)
     *   - Final error still above threshold after all bursts
     *
     * Valid signals:
     *   - Error shrinking toward zero across bursts
     *   - Final error below threshold
     */
    static _detectConflict(errors, threshold) {
        if (errors.length === 0) return false;

        const final = errors[errors.length - 1];

        // Fast path: converged below threshold
        if (final < threshold) return false;

        if (errors.length >= 2) {
            const first = errors[0];
            // Diverging or stagnating: didn't shrink by at least 20%
            const notConverging = final >= first * 0.8;
            if (notConverging && final > threshold) return true;

            // Stagnation: negligible reduction across all bursts
            const reduction = (first - final) / (first || 1);
            if (reduction < 0.1 && final > threshold) return true;
        }

        // Final error still high after all bursts
        if (final > threshold) return true;

        return false;
    }

    /** Human-readable constraint name for notifications (TASK 1056: a declared type's is its entry's label, #core/constraint-registry.js) */
    static _friendlyName(type) {
        const declared = constraintType(type);
        if (declared) return declared.label;
        return type;
    }

    // ── Math Pre-Check ────────────────────────────────────────────────
    // Pure geometry checks that catch contradictions in microseconds.
    // Returns a reason string if conflict found, null if ok.

    /**
     * Math pre-check: test the new constraint against existing constraints
     * for common geometric contradictions.
     *
     * Returns a reason string (conflict found) or null (ok).
     *
     * TASK 1068 (batch 2f): no per-type rule here. A rule BETWEEN two types is a row of #core/constraint-relations.js CONSTRAINT_RELATIONS
     * (read through relationConflict, one form at a time), a type's rule with its own records / fixed points is its entry's `impossible`
     * (#core/constraint-registry.js). PRE_CHECK_ORDER is the order the old per-type switch tested them in (the first reason wins).
     */
    static _mathPreCheck(state, type, params) {
        const constraints = state.constraints;
        const joints = state.joints;
        const shapes = state.shapes;

        // Helper: check if a joint is fully fixed (DOF 0)
        const isFixed = (jid) => {
            const j = joints.get(jid);
            return j && (j.fixed || jid === 'j_origin');
        };

        // Helper: check if a joint is fixed by coincident chain to a fixed joint (TASK 1073: its coincident partners, #core/coincident-clusters.js,
        // read once per pre-check)
        let coincident = null;
        const isEffectivelyFixed = (jid) => {
            if (isFixed(jid)) return true;
            if (!coincident) coincident = coincidentClusters(constraints);
            // Walk full coincident chain (BFS for multi-hop)
            const visited = new Set([jid]);
            const queue = [jid];
            while (queue.length > 0) {
                const current = queue.shift();
                for (const other of coincident.partnersOf(current)) {
                    if (other === current || visited.has(other)) continue;
                    if (isFixed(other)) return true;
                    visited.add(other);
                    queue.push(other);
                }
            }
            return false;
        };

        const declared = constraintType(type);
        const ctx = { joints, shapes, constraints, fixed: isEffectivelyFixed, pinned: isFixed, tol: SolverConfig.GEOMETRY_TOLERANCE || 0.05,
            matchTol: SolverConfig.DIMENSION_MATCH_TOL || 0.01 };
        for (const step of PRE_CHECK_ORDER) {
            const reason = step === 'impossible' ? (declared && declared.impossible ? declared.impossible(params, ctx) : null) : relationConflict(step, type, params, ctx);
            if (reason) return reason;
        }
        return null;
    }

    static addHorizontal(state, joints, options = {}) {
        return this.createConstraint(state, CONSTRAINT_TYPES.HORIZONTAL, { joints }, { source: 'helper', ...options });
    }

    static addVertical(state, joints, options = {}) {
        return this.createConstraint(state, CONSTRAINT_TYPES.VERTICAL, { joints }, { source: 'helper', ...options });
    }

    static addPerpendicular(state, shape1, shape2, options = {}) {
        return this.createConstraint(state, CONSTRAINT_TYPES.PERPENDICULAR, { shapes: [shape1, shape2] }, { source: 'helper', ...options });
    }

    static addHorizontalOrVertical(state, joints, options = {}) {
        const [j1Id, j2Id] = joints;
        const j1 = state.joints.get(j1Id);
        const j2 = state.joints.get(j2Id);
        if (!j1 || !j2) {
            dbg.warn('constraints', '[ConstraintManager] Invalid joints for H/V constraint');
            return null;
        }
        const dx = Math.abs(j2.x - j1.x);
        const dy = Math.abs(j2.y - j1.y);
        const type = dx > dy ? CONSTRAINT_TYPES.HORIZONTAL : CONSTRAINT_TYPES.VERTICAL;
        return this.createConstraint(state, type, { joints }, { source: 'toolbar', ...options });
    }

    /** TASK 762: the reason a point-on-line constraint `params` ({ joint, shape }) cannot be held (its shape's kind holds no point: CURVE_REFUSALS
     *  pointOnCurve), or null. createConstraint refuses it; the snap path (#core/snap-constraints.js) asks first, so its rank probe never reads it.
     *  TASK 1060: the row its type checks the curve against is declared by the type (#core/constraint-registry.js curveRefusal). */
    static pointOnCurveRefusal(state, type, params) {
        const refusal = (constraintType(type) || {}).curveRefusal;
        if (!refusal || !params || !params.shape || !state || !Array.isArray(state.shapes)) return null;
        return curveRefusal(state.shapes.find(s => s && s.id === params.shape), refusal);
    }

    static validateParams(type, params) {
        // TASK 1056: a declared type's params test is its entry's (#core/constraint-registry.js validate; none: this path refuses the type)
        const declared = constraintType(type);
        if (declared) return declared.validate ? declared.validate(params) : false;
        return false;
    }

    // CREATION placement, the one place (task 525): which operand gives way and where it goes, read from the declared who-moves table
    // (creation-placement.js + the generated creation-placement-table.js). Called by createConstraint before the solve, by _sandboxVerify, and
    // by a dimension's value edit (commitDimensionEdit). Returns true when an operand was placed.
    static placeForCreation(state, type, normalized) {
        return placeByTable(state, type, normalized);
    }

    static normalizeParams(type, params) {
        const normalized = { ...params };
        try{
            if (normalized.joints && Array.isArray(normalized.joints)) {
                normalized.joints = normalized.joints.map(j => (typeof j === 'object' && j.id) ? j.id : j);
            }
            if (normalized.shapes && Array.isArray(normalized.shapes)) {
                normalized.shapes = normalized.shapes.map(s => (typeof s === 'object' && s.id) ? s.id : s);
            }
        }catch(_){ }
        return normalized;
    }
}
