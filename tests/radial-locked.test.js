(async () => {
  const { analyzeConstraintStatus } = await import('#core/constraint-status.js');
  const { CONSTRAINT_TYPES } = await import('#core/constants.js');
  const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'Assertion failed'); };

  // TASK 1071: the heuristic's radialLocked is retired; a point held at a distance from a FIXED point moves along that circle: the engine's one
  // direction (freedomDir) is its tangent, perpendicular to the radius.
  const tangent = (s, id, rx, ry) => { const d = s.freedomDir.get(id); return !!d && Math.abs(d.x * rx + d.y * ry) < 1e-9; };
  // 1) distance -> anchored fixed => neighbor moves along the circle about it (d1)
  const joints1 = new Map();
  joints1.set('a', { x: 0, y: 0, fixed: true });
  joints1.set('b', { x: 10, y: 0 });
  const constraints1 = [ { type: CONSTRAINT_TYPES.DISTANCE, joints: ['a','b'] } ];
  const s1 = analyzeConstraintStatus({ joints: joints1, shapes: [], constraints: constraints1 });
  assert(tangent(s1, 'b', 10, 0), 'Expected b to move along the tangent of its circle about the fixed a');
  assert(s1.jointDOFs.get('b') === 1, `Expected b to be d1 (was d${s1.jointDOFs.get('b')})`);

  // 2) distance between two free joints -> each still moves anywhere (d2: no one direction)
  const joints2 = new Map();
  joints2.set('p', { x: 0, y: 0 });
  joints2.set('q', { x: 5, y: 0 });
  const constraints2 = [ { type: CONSTRAINT_TYPES.DISTANCE, joints: ['p','q'] } ];
  const s2 = analyzeConstraintStatus({ joints: joints2, shapes: [], constraints: constraints2 });
  assert(!s2.freedomDir.has('p') && !s2.freedomDir.has('q'), 'Neither joint has one direction when both endpoints are free');
  assert(s2.jointDOFs.get('p') === 2 && s2.jointDOFs.get('q') === 2, 'Both joints should remain d2 for free distance constraint');

  // 3) radius constraint (circle) with fixed center -> the rim moves along the circle (d1)
  const joints3 = new Map();
  joints3.set('c', { x: 0, y: 0, fixed: true });
  joints3.set('r', { x: 10, y: 0 });
  const shapes3 = [ { id: 'C1', type: 'circle', joints: ['c','r'] } ];
  const constraints3 = [ { type: CONSTRAINT_TYPES.DISTANCE, isRadius: true, shape: 'C1' } ];
  const s3 = analyzeConstraintStatus({ joints: joints3, shapes: shapes3, constraints: constraints3 });
  assert(tangent(s3, 'r', 10, 0), 'The rim moves along the tangent of its circle when the circle center is fixed');
  assert(s3.jointDOFs.get('r') === 1, `Expected rim to be d1 (was d${s3.jointDOFs.get('r')})`);

  console.log('radial-locked tests passed ✅');
})().catch(e => { console.error('radial-locked test failed ❌', e); process.exit(1); });