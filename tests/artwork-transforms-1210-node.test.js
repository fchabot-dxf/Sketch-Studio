// tests/artwork-transforms-1210-node.test.js — TASK 1210b (Slice 2):
// Move (0 solver calls on pure-artwork drag; mixed selection moves both and still solves),
// marquee (window & crossing), rotate/scale box (group + lone ungrouped artwork),
// mirror, copy/paste (keeps paint, no subpaths aliasing), lock (refuses drag & transform),
// undo/redo exact subpaths, labels/readout, and Break apart after rotate at rotated coords.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import { artworkBounds, breakApartArtwork, mapArtworkPoints } from '#core/artwork.js';
import { mirrorObjects, mirrorObjectsOf } from '#core/mirror.js';
import { isShapeLocked, lockTargets } from '#core/lock-state.js';
import { planGroupTransform, runGroupTransform } from '#core/transform.js';
import { snapshotSolverState, restoreSolverState } from '#core/solver/engine.js';
import { boxTargets, commitTransform, transformBoxMarkup } from '#ui/transform-box.js';
import { selectionToEnvelope, envelopeToText, parseClipboardText, pasteDocument, PASTE_STEP_MM } from '#ui/clipboard.js';
import { shapeWord } from '#ui/geometry-labels.js';
import { selectionReadout } from '#ui/selection-readout.js';
import { toggleFixedSelection, selectionLockState } from '#ui/input-manager.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { userToWorldY } from '#core/units.js';

const RING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="120mm" viewBox="0 0 180 120">
  <path d="M 20 20 L 60 20 L 60 60 L 20 60 Z M 30 30 L 50 30 L 50 50 L 30 50 Z" fill="#1e48d8" stroke="#1e48d8" fill-rule="evenodd"/>
  <rect x="90" y="20" width="30" height="20" fill="#e02828" stroke="#e02828"/>
</svg>`;

const app = await open({ host: 'penplotter' });
try {
  const st = app.state;
  const imp = app.importFile(RING_SVG, 'ring-tx.svg');
  assert.equal(imp.ok, true, 'import succeeded');
  assert.equal(st.shapes.length, 2, '2 artwork shapes imported');
  const [ring, rect] = st.shapes;
  assert.equal(ring.type, 'artwork');
  assert.equal(rect.type, 'artwork');

  // ── 1. Labels & selection readout ──
  assert.equal(shapeWord('artwork'), 'Artwork', 'shapeWord names artwork');
  st.selectedShapes.clear();
  st.selectedShapes.add(ring.id);
  const r1 = selectionReadout(st);
  assert.ok(r1 && /Artwork.*2 subpaths/i.test(r1.text), `single artwork readout: ${r1 && r1.text}`);
  st.selectedShapes.add(rect.id);
  const r2 = selectionReadout(st);
  assert.ok(r2 && /2 artwork/i.test(r2.text), `multi artwork readout: ${r2 && r2.text}`);
  st.selectedShapes.clear();
  console.log('PASS 1: labels & selection readout');

  // ── 2. Pure-artwork drag moves subpaths with ZERO engine.solve calls ──
  const origRingB = artworkBounds(ring);
  const origRectB = artworkBounds(rect);
  let solveCalls = 0;
  const realSolve = st.engine.solve.bind(st.engine);
  st.engine.solve = (...args) => { solveCalls++; return realSolve(...args); };

  const p0 = app.toScreen(20, 40);
  const p1 = app.toScreen(35, 50);
  // Click selects file group; drag moves both artwork shapes
  app.drag(p0, p1);
  const afterDragRingB = artworkBounds(ring);
  const afterDragRectB = artworkBounds(rect);
  assert.equal(solveCalls, 0, `pure-artwork drag must call engine.solve 0 times, got ${solveCalls}`);
  assert.ok(Math.abs((afterDragRingB.minX - origRingB.minX) - 15) < 1.5, `ring moved +15 in X, got ${afterDragRingB.minX - origRingB.minX}`);
  assert.ok(Math.abs((afterDragRingB.minY - origRingB.minY) - 10) < 1.5, `ring moved +10 in Y, got ${afterDragRingB.minY - origRingB.minY}`);
  assert.ok(Math.abs((afterDragRectB.minX - origRectB.minX) - 15) < 1.5, `rect moved with group`);

  const byId = (id) => st.shapes.find((s) => s.id === id);
  // Undo / redo exact subpaths
  app.undo();
  assert.deepEqual(artworkBounds(byId(ring.id)), origRingB, 'undo restores exact ring bounds');
  app.redo();
  assert.deepEqual(artworkBounds(byId(ring.id)), afterDragRingB, 'redo restores exact moved bounds');
  app.undo();
  assert.deepEqual(artworkBounds(byId(ring.id)), origRingB, 'second undo returns to origin');
  st.engine.solve = realSolve;
  console.log('PASS 2: pure-artwork drag (0 solve calls) + undo/redo');

  // ── 3. Mixed selection (artwork + constrained line) moves both & constrained line still solves ──
  {
    // Ungroup first so we can select rect + constrained line directly
    const savedGroups = st.groups.map((g) => ({ ...g }));
    const savedUserGroups = st.shapes.map((s) => s.userGroupId);
    st.groups.length = 0;
    for (const s of st.shapes) delete s.userGroupId;

    const ja = st.genJ(), jb = st.genJ();
    st.joints.set(ja, { x: 20, y: 80, fixed: false });
    st.joints.set(jb, { x: 50, y: 80, fixed: false });
    const line = { id: 'mix_line_1', type: 'line', joints: [ja, jb] };
    st.shapes.push(line);
    ConstraintManager.createConstraint(st, CONSTRAINT_TYPES.HORIZONTAL, { joints: [ja, jb] }, { source: 'design' });
    ConstraintManager.createConstraint(st, CONSTRAINT_TYPES.DISTANCE, { joints: [ja, jb], value: 30 }, { source: 'design' });
    st.engine.solve(200);

    st.selectedShapes.clear();
    st.selectedShapes.add(rect.id);
    st.selectedShapes.add(line.id);

    let mixSolves = 0;
    st.engine.solve = (...args) => { mixSolves++; return realSolve(...args); };
    const beforeRect = artworkBounds(byId(rect.id));
    const m0 = app.toScreen(35, 80);
    const m1 = app.toScreen(45, 92);
    app.drag(m0, m1);
    st.engine.solve = realSolve;

    const aAfter = st.joints.get(ja), bAfter = st.joints.get(jb);
    const afterRect = artworkBounds(byId(rect.id));
    assert.ok(mixSolves > 0, `mixed drag must solve constrained line, got ${mixSolves} solve calls`);
    assert.ok(Math.abs(aAfter.y - bAfter.y) < 1e-3, `line stayed horizontal: ${aAfter.y} vs ${bAfter.y}`);
    assert.ok(Math.abs(Math.hypot(bAfter.x - aAfter.x, bAfter.y - aAfter.y) - 30) < 1e-2, 'line kept length 30');
    assert.ok(Math.abs((aAfter.x - 20) - 10) < 1.5 && Math.abs((aAfter.y - 80) - 12) < 1.5, `line moved (+10, +12), got (${aAfter.x - 20}, ${aAfter.y - 80})`);
    assert.ok(Math.abs((afterRect.minX - beforeRect.minX) - (aAfter.x - 20)) < 0.5, `artwork moved with line in X`);
    assert.ok(Math.abs((afterRect.minY - beforeRect.minY) - (aAfter.y - 80)) < 0.5, `artwork moved with line in Y`);

    // Clean up mixed test line & restore groups
    app.undo();
    st.constraints.length = 0;
    st.shapes.splice(st.shapes.indexOf(line), 1);
    st.joints.delete(ja); st.joints.delete(jb);
    st.groups.push(...savedGroups);
    st.shapes.forEach((s, i) => { if (savedUserGroups[i]) s.userGroupId = savedUserGroups[i]; });
  }
  console.log('PASS 3: mixed selection (artwork + constrained line) moves together & solves');

  // ── 4. Marquee select (window & crossing) on ungrouped artwork ──
  {
    const savedGroups = st.groups.map((g) => ({ ...g }));
    const savedUserGroups = st.shapes.map((s) => s.userGroupId);
    st.groups.length = 0;
    for (const s of st.shapes) delete s.userGroupId;

    // Window marquee (left -> right) enclosing ONLY ring ([15,15]..[65,65])
    st.selectedShapes.clear();
    const w0 = app.toScreen(15, 15), w1 = app.toScreen(65, 65);
    app.drag(w0, w1);
    assert.deepEqual([...st.selectedShapes], [ring.id], 'window marquee selects only fully enclosed ring');

    // Crossing marquee (right -> left) touching rect edge ([125,25] -> [115,35])
    st.selectedShapes.clear();
    const c0 = app.toScreen(125, 25), c1 = app.toScreen(115, 35);
    app.drag(c0, c1);
    assert.deepEqual([...st.selectedShapes], [rect.id], 'crossing marquee selects touched rect');

    st.groups.push(...savedGroups);
    st.shapes.forEach((s, i) => { if (savedUserGroups[i]) s.userGroupId = savedUserGroups[i]; });
  }
  console.log('PASS 4: marquee window & crossing selection');

  // ── 5. Transform box (lone ungrouped artwork + group): rotate 90° + scale 2× + rollback + Break apart ──
  {
    const savedGroups = st.groups.map((g) => ({ ...g }));
    const savedUserGroups = st.shapes.map((s) => s.userGroupId);
    st.groups.length = 0;
    for (const s of st.shapes) delete s.userGroupId;

    // Lone ungrouped artwork gets a transform box (lone non-artwork line does NOT)
    st.selectedShapes.clear();
    st.selectedShapes.add(rect.id);
    const loneTargets = boxTargets(st);
    assert.equal(loneTargets.length, 1, 'lone ungrouped artwork gets a transform box');
    assert.equal(loneTargets[0].shapeId, rect.id);
    assert.ok(transformBoxMarkup(st, 0.2).includes('data-handle="rotate"'), 'transformBoxMarkup renders rotate handle for lone artwork');

    // snapshotSolverState / restoreSolverState preserves artwork subpaths
    const rectB0 = artworkBounds(byId(rect.id));
    const snap = snapshotSolverState(st.joints, st.shapes, st.constraints);
    await commitTransform(st, null, { pivot: { x: 105, y: 30 }, angle: Math.PI / 2, scale: 1 }, { shapeId: rect.id });
    const rectRot90 = artworkBounds(byId(rect.id));
    assert.ok(Math.abs(rectRot90.w - 20) < 1e-4 && Math.abs(rectRot90.h - 30) < 1e-4, `30x20 rect rotated 90° becomes 20x30: ${JSON.stringify(rectRot90)}`);
    restoreSolverState(st.joints, st.shapes, snap);
    assert.deepEqual(artworkBounds(byId(rect.id)), rectB0, 'restoreSolverState rolls back artwork subpaths');

    // Scale 2x + rotate 90° on lone artwork, then undo/redo, then Break apart at rotated place
    await commitTransform(st, null, { pivot: { x: 105, y: 30 }, angle: Math.PI / 2, scale: 2 }, { shapeId: rect.id });
    const rectRotScale = artworkBounds(byId(rect.id));
    assert.ok(Math.abs(rectRotScale.w - 40) < 1e-4 && Math.abs(rectRotScale.h - 60) < 1e-4, `30x20 rect rotated 90° & scaled 2x becomes 40x60: ${JSON.stringify(rectRotScale)}`);
    const brk = breakApartArtwork(st, [rect.id]);
    assert.equal(brk.brokenCount, 1);
    assert.equal(brk.piecesCount, 4);
    const pieceXs = brk.replacements[0].newShapes.flatMap((s) => s.joints.map((jid) => st.joints.get(jid).x));
    const pieceYs = brk.replacements[0].newShapes.flatMap((s) => s.joints.map((jid) => st.joints.get(jid).y));
    assert.ok(Math.abs((Math.max(...pieceXs) - Math.min(...pieceXs)) - 40) < 1e-3, 'broken-apart pieces sit at rotated/scaled width 40');
    assert.ok(Math.abs((Math.max(...pieceYs) - Math.min(...pieceYs)) - 60) < 1e-3, 'broken-apart pieces sit at rotated/scaled height 60');

    // Undo break apart + undo transform restores original rect
    app.undo();
    app.undo();
    const restoredRect = st.shapes.find((s) => s.id === rect.id);
    assert.ok(restoredRect && restoredRect.type === 'artwork', 'undo restored artwork rect');
    assert.ok(Math.abs(artworkBounds(restoredRect).w - 30) < 1e-4, 'undo restored original 30x20 bounds');

    st.groups.push(...savedGroups);
    st.shapes.forEach((s, i) => { if (savedUserGroups[i]) s.userGroupId = savedUserGroups[i]; });

    // Group transform also works
    const gid = st.groups[0].id;
    const grpRes = runGroupTransform(st, gid, { pivot: { x: 70, y: 40 }, angle: Math.PI / 2, scale: 1 });
    assert.equal(grpRes.ok, true, 'runGroupTransform succeeds on artwork group');
    const backRes = runGroupTransform(st, gid, { pivot: { x: 70, y: 40 }, angle: -Math.PI / 2, scale: 1 });
    assert.equal(backRes.ok, true);
  }
  console.log('PASS 5: rotate/scale box (lone artwork + group), solver rollback, Break apart at rotated place');

  // ── 6. Mirror artwork ──
  {
    const ringBefore = byId(ring.id);
    const srcSubpathsBefore = JSON.parse(JSON.stringify(ringBefore.subpaths));
    const expectedReflected = mapArtworkPoints(srcSubpathsBefore, (p) => ({ x: -p.x, y: p.y }));
    const mRes = mirrorObjects(st, mirrorObjectsOf([ring.id], []), 'ref_axis_y');
    assert.equal(mRes.ok, true, `mirror artwork ok: ${mRes.reason}`);
    assert.equal(mRes.shapes.length, 1);
    assert.equal(mRes.constraints.length, 0, 'artwork mirror adds 0 solver constraints');
    const copy = st.shapes.find((s) => s.id === mRes.shapes[0]);
    assert.equal(copy.type, 'artwork');
    assert.deepEqual(copy.joints, []);
    assert.deepEqual(copy.paint, ring.paint, 'mirrored artwork keeps paint');
    assert.equal(copy.fillRule, 'evenodd', 'mirrored artwork keeps fillRule');
    const ringNow = byId(ring.id);
    assert.deepEqual(copy.subpaths, expectedReflected, 'mirrored artwork copy subpaths equal the reflected source');
    assert.deepEqual(ringNow.subpaths, srcSubpathsBefore, 'mirror leaves source artwork subpaths untouched');
    const bOrig = artworkBounds(ringNow), bCopy = artworkBounds(copy);
    assert.ok(Math.abs(bCopy.minX + bOrig.maxX) < 1e-4 && Math.abs(bCopy.maxX + bOrig.minX) < 1e-4, `mirrored across Y axis: ${JSON.stringify(bCopy)} vs ${JSON.stringify(bOrig)}`);
    // Remove mirrored copy
    st.shapes.splice(st.shapes.indexOf(copy), 1);
  }
  console.log('PASS 6: mirror artwork');

  // ── 7. Copy / Paste artwork (keeps paint, subpaths not aliased) ──
  {
    st.selectedShapes.clear();
    st.selectedShapes.add(ring.id);
    const env = selectionToEnvelope(st);
    assert.ok(env, 'selectionToEnvelope succeeds on artwork');
    const parsed = parseClipboardText(envelopeToText(env));
    assert.equal(parsed.ok, true, 'parseClipboardText accepts v4 artwork clipboard');
    const pasted = pasteDocument(st, parsed.document, { step: 1 });
    assert.equal(pasted.ok, true);
    assert.equal(pasted.shapes.length, 1);
    const copy = st.shapes.find((s) => s.id === pasted.shapes[0]);
    assert.equal(copy.type, 'artwork');
    assert.deepEqual(copy.paint, ring.paint, 'pasted artwork keeps paint');
    assert.equal(copy.fillRule, 'evenodd', 'pasted artwork keeps fillRule');
    const ringNow = byId(ring.id);
    const b0 = artworkBounds(ringNow), b1 = artworkBounds(copy);
    const expectedDy = userToWorldY(-PASTE_STEP_MM);
    assert.ok(Math.abs((b1.minX - b0.minX) - PASTE_STEP_MM) < 1e-4, 'paste shifted X by PASTE_STEP_MM');
    assert.ok(Math.abs((b1.minY - b0.minY) - expectedDy) < 1e-4, 'paste shifted Y by PASTE_STEP_MM');
    // Mutating pasted subpaths must NOT mutate original
    copy.subpaths[0].segs[0][1] += 123;
    assert.equal(ringNow.subpaths[0].segs[0][1], b0.minX, 'pasted subpaths do not alias original');
    app.undo();
  }
  console.log('PASS 7: copy/paste artwork (paint kept, no aliasing)');

  // ── 8. Lock refuses drag & transform; unlock restores both ──
  {
    const ringNow = byId(ring.id);
    st.selectedShapes.clear();
    st.selectedShapes.add(ringNow.id);
    assert.equal(isShapeLocked(st, ringNow), false);
    assert.equal(lockTargets(st, true).circles.includes(ringNow), true, 'lockTargets includes artwork');
    toggleFixedSelection(st);
    assert.equal(ringNow.fixed, true);
    assert.equal(isShapeLocked(st, ringNow), true);
    assert.equal(selectionLockState(st, true).locked, true);

    // Locked artwork refuses transform
    const planRef = planGroupTransform(st, st.groups[0].id, { pivot: { x: 40, y: 40 }, angle: 0.5, scale: 1 });
    assert.equal(planRef.ok, false, 'planGroupTransform refuses locked artwork');
    const loneRef = await commitTransform(st, null, { pivot: { x: 40, y: 40 }, angle: 0.5, scale: 1 }, { shapeId: ringNow.id });
    assert.equal(loneRef.ok, false, 'commitTransform refuses locked lone artwork');

    // Locked artwork refuses drag
    const lockedB0 = artworkBounds(ringNow);
    const l0 = app.toScreen(20, 40), l1 = app.toScreen(40, 60);
    app.drag(l0, l1);
    assert.deepEqual(artworkBounds(byId(ring.id)), lockedB0, 'locked artwork does not move on drag');

    // Unlock restores drag (press at a distinct point on the ring so it doesn't pair with the previous press as a double-click)
    st.selectedShapes.clear();
    st.selectedShapes.add(ringNow.id);
    toggleFixedSelection(st);
    assert.equal(isShapeLocked(st, byId(ring.id)), false);
    const l0b = app.toScreen(60, 40), l1b = app.toScreen(80, 60);
    app.drag(l0b, l1b);
    assert.ok(artworkBounds(byId(ring.id)).minX > lockedB0.minX + 10, 'unlocked artwork moves again on drag');
  }
  console.log('PASS 8: lock refuses drag & transform, unlock restores');

  console.log('artwork-transforms-1210-node: ALL PASSED');
} finally {
  await app.close();
}
