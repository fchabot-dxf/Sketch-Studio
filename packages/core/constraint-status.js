import { constraintReferencesAxis, sceneJoints, sceneShapes } from './reference-lines.js';
import { NewtonSolver } from './solver/engine.js';
import { rigidBlocks } from './group-model.js';

// The nullspace only changes when the geometry, constraints or joint positions change, so the last result is
// reused while that signature is identical (the renderer calls analyzeConstraintStatus every frame).
// TASK 752: the user groups (groupState = { groups, enteredGroupId }) are the engine's: every group that is not entered is ONE rigid block
// the solver only translates, so this nullspace is built over the same blocks (the solver derives them from groupState: group-model
// rigidBlocks) and the signature holds the block list (entering / leaving a group changes the answer).
let lastFreedom = { key: null, value: null };
function cachedFreedom(joints, shapes, constraints, groupState) {
  const parts = [];
  for (const [id, j] of joints) parts.push(id, j.x, j.y, j.fixed ? 1 : 0);
  const blocks = groupState ? rigidBlocks({ shapes, groups: groupState.groups, enteredGroupId: groupState.enteredGroupId }) : [];
  const key = JSON.stringify([parts, constraints.filter(c => !c.isDriven && !c.driven),
    shapes.map(s => [s.id, s.type, s.joints, s.radius, s.fixed ? 1 : 0]), blocks.map(b => [b.id, b.shapes.map(s => s.id)])]);
  if (lastFreedom.key !== key) {
    lastFreedom = { key, value: new NewtonSolver(joints, constraints, shapes, { groupState }).jointFreedom() };
  }
  return lastFreedom.value;
}


// THE status of a sketch's joints and shapes, read from the ENGINE (the nullspace of the global constraint Jacobian, NewtonSolver.jointFreedom):
// every joint's freedom (0 | 1 | 2), its locked axes, the one direction a joint of freedom 1 moves along, and the sketch's DOF (the nullity).
// TASK 1071 (constraint registry batch 2g, the advisor's ruling on docs/CONSTRAINT-REGISTRY-1056.md 13e): the per-type DOF propagation that ran
// here first (its axis / radial locks and its provenance, `dofSources`) is RETIRED: its answer was overwritten by the engine's, and its own
// leftovers (radialLocked, radialConstraints, dofSources) were read only by the renderer's debug overlay, which reads freedomDir now.
// groups / enteredGroupId (TASK 752): the sketch state's user groups (state.groups, state.enteredGroupId): a member of a group that is not
// entered moves only with its whole block, and its DOF is the block's. Omitted: no group.
export function analyzeConstraintStatus({ joints, shapes, constraints, groups = null, enteredGroupId = null }) {
    // a sketch with a constraint on an axis resolves it in the scene (task 539); any other sketch is analysed exactly as before
    if ((constraints || []).some(constraintReferencesAxis)) { joints = sceneJoints(joints); shapes = sceneShapes(shapes || []); }
    const jointDOFs = new Map();
    const fixedJoints = new Set();
    const constrainedJoints = new Set();
    const fixedShapes = new Set();
    const constrainedShapes = new Set();
    const lockedAxisX = new Set();
    const lockedAxisY = new Set();
    const freedomDir = new Map(); // jointId -> { x, y }: the unit direction a joint of freedom 1 moves along (the sign is arbitrary)

    const truth = cachedFreedom(joints, shapes || [], constraints || [], groups && groups.length ? { groups, enteredGroupId } : null);
    for (const [id] of joints) {
        const f = truth.freedom.get(id) ?? 2;
        jointDOFs.set(id, f);
        if (f === 0) { fixedJoints.add(id); constrainedJoints.add(id); }
        if (!truth.freeX.has(id) && f !== 2) lockedAxisX.add(id);
        if (!truth.freeY.has(id) && f !== 2) lockedAxisY.add(id);
        const d = truth.dir.get(id);
        if (d) freedomDir.set(id, { x: d[0], y: d[1] });
    }

    // Shape Logic — all shape types (lines, circles, arcs). A circle's radius is a solver unknown too: the circle is fixed /
    // fully constrained only when its centre is AND its radius is not free (truth.radiusFree).
    for (const s of shapes) {
        if (!s.joints || s.joints.length === 0) continue;
        // A bezier's two control points are plain shape data (shapes.js): no constraint holds them and the solver does not move them, so
        // they are free however its two ends are held. A bezier is therefore never fixed / fully constrained (B-20b).
        const radiusFree = truth.radiusFree.has(s.id) || s.type === 'bezier';

        const allFixed = !radiusFree && s.joints.every(jid => fixedJoints.has(jid));
        if (allFixed) fixedShapes.add(s.id);

        const allConstrained = !radiusFree && s.joints.every(jid => constrainedJoints.has(jid));
        if (allConstrained) constrainedShapes.add(s.id);
    }

    return { 
        fixedJoints, 
        constrainedJoints, 
        fixedShapes, 
        constrainedShapes, 
        jointDOFs,
        // Expose axis-specific locks so UI can apply directional masking
        lockedAxisX: lockedAxisX, 
        lockedAxisY: lockedAxisY,
        freedomDir,
        // Global DOF of the sketch = nullity of the constraint Jacobian (NOT the sum of per-joint freedoms)
        dof: truth.nullity
    };
}
