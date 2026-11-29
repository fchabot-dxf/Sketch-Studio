// tests/constraint-registry-1056.test.js - TASK 1056 GUARD: ONE declared list of constraint types (#core/constraint-registry.js). TASK 1059 (phase 2,
// batches 2a + 2b): perpendicular, collinear, horizontal, vertical, coincident declared too.
//   A  every declared entry carries the facets the consumers read (docs/CONSTRAINT-REGISTRY-1056.md, the entry shape)
//   B  the keyed tables take a declared type's row from its entry (the same object, nowhere else): solver Definitions, TRANSFORM_EFFECT,
//      CONSTRAINT_GLYPH, the ConstraintManager's names and params test, the Design panel's icon + label; and the consumers read the new facets
//      (TASK 1059: expand, justAdded, a refusing prepare, quarterTurn, lineEnds, jointsArePoints)
//   C  no consumer hand-rolls a declared type again: every reference to a declared type left in packages/ and apps/ is one of the reasons
//      the design keeps per type for now (phase 2), counted per file. A NEW per-type branch for a declared type fails here: read the entry.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONSTRAINT_REGISTRY, constraintType, registryFacet, registryTypesWith } from '#core/constraint-registry.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { Definitions } from '#core/solver/definitions.js';
import { TRANSFORM_EFFECT, effectKey, applyGroupTransform } from '#core/transform.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { addConstraintObject, getConstrainedGeometry } from '#core/constraints.js';
import { transferOrientationConstraints } from '#core/break.js';
import { constraintGeometryText } from '#ui/geometry-labels.js';
import { CONSTRAINT_GLYPH } from '#ui/fusion-glyphs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const fn = (v) => typeof v === 'function';

// ------------------------------------------------------------------------------------------------ A the entries
const DECLARED = ['parallel', 'polygon', 'perpendicular', 'collinear', 'horizontal', 'vertical', 'coincident'];
const declared = Object.values(CONSTRAINT_REGISTRY);
ok(JSON.stringify(Object.keys(CONSTRAINT_REGISTRY)) === JSON.stringify(DECLARED), 'A: phase 1 declares parallel and polygon; TASK 1059 perpendicular, collinear, horizontal, vertical, coincident');
const ANCHORS = ['eachShape', 'eachShapeOrMiddle', 'eachLine', 'joint', 'point', 'pair'];
for (const e of declared) {
  const t = e.type;
  ok(Object.values(CONSTRAINT_TYPES).includes(t) && CONSTRAINT_REGISTRY[t] === e && constraintType(t) === e, `A ${t}: a CONSTRAINT_TYPES value, keyed by itself`);
  ok(Object.isFrozen(e), `A ${t}: the entry is frozen`);
  ok(typeof e.label === 'string' && e.label && typeof e.icon === 'string' && e.icon, `A ${t}: label and icon`);
  ok(typeof e.structural === 'boolean', `A ${t}: structural is declared`);
  ok(e.validate === undefined || fn(e.validate), `A ${t}: validate is a function or absent`);
  ok(fn(e.record) && fn(e.same) && fn(e.geometry) && fn(e.residual), `A ${t}: record, same, geometry, residual`);
  ok(e.justAdded === undefined || fn(e.justAdded), `A ${t}: justAdded is a function or absent`);
  ok(e.expand === undefined || fn(e.expand), `A ${t}: expand is a function or absent`);
  ok(e.prepare === undefined || fn(e.prepare), `A ${t}: prepare is a function or absent`);
  ok(e.solver && (typeof e.solver.rows === 'number' || fn(e.solver.rows)) && fn(e.solver.computeError) && fn(e.solver.computeJacobian)
    && (e.solver.operands === undefined || fn(e.solver.operands)), `A ${t}: the solver Definition (rows, computeError, computeJacobian, operands)`);
  ok(e.transform && ['keep', 'swapAt90', 'refuse'].includes(e.transform.rotate) && ['keep', 'scaleValue', 'refuse'].includes(e.transform.scale), `A ${t}: the transform effect`);
  ok((e.quarterTurn === undefined) === (e.transform.rotate !== 'swapAt90') && (e.quarterTurn === undefined || !!constraintType(e.quarterTurn)), `A ${t}: a quarterTurn exactly when it swaps at 90 degrees, to a declared type`);
  ok(e.axis === undefined || ['H', 'V'].includes(e.axis), `A ${t}: axis is 'H', 'V' or absent`);
  ok(e.glyph && typeof e.glyph.id === 'string' && ANCHORS.includes(e.glyph.anchor) && (!['joint', 'point'].includes(e.glyph.anchor) || fn(e.glyph.joint))
    && (e.glyph.spot === undefined || fn(e.glyph.spot)), `A ${t}: the glyph (id, anchor, joint for a glyph at a point, spot)`);
  ok(e.bodyJoints === undefined || fn(e.bodyJoints), `A ${t}: bodyJoints is a function or absent`);
  const known = new Set(['type', 'label', 'icon', 'structural', 'validate', 'record', 'same', 'justAdded', 'expand', 'geometry', 'prepare', 'solver', 'residual',
    'transform', 'quarterTurn', 'axis', 'jointPairs', 'lineEnds', 'jointsArePoints', 'glyph', 'filletKeepsSharp', 'bodyJoints']);
  ok(Object.keys(e).every((k) => known.has(k)), `A ${t}: only documented facets (${Object.keys(e).filter((k) => !known.has(k))})`);
}
ok(constraintType('tangent') === null && constraintType('constructor') === null && constraintType(undefined) === null, 'A: an undeclared type (or a prototype key) has no entry');

// ------------------------------------------------------------------------------------------------ B the tables read the entries
for (const e of declared) {
  const t = e.type;
  ok(Definitions[t] === e.solver, `B ${t}: Definitions[${t}] IS the entry's solver`);
  ok(TRANSFORM_EFFECT[effectKey({ type: t })] === e.transform, `B ${t}: TRANSFORM_EFFECT row IS the entry's transform`);
  ok(CONSTRAINT_GLYPH[t] === e.glyph.id, `B ${t}: CONSTRAINT_GLYPH = the entry's glyph id`);
  ok(ConstraintManager._friendlyName(t) === e.label, `B ${t}: the notices' name = the entry's label`);
}
const kept = { rotate: 'keep', scale: 'keep' }, swaps = { rotate: 'swapAt90', scale: 'keep' };
ok(JSON.stringify(registryFacet('transform')) === JSON.stringify({ parallel: kept, polygon: kept, perpendicular: kept, collinear: kept, horizontal: swaps, vertical: swaps, coincident: kept }), 'B: registryFacet collects one facet per declared type');
ok(JSON.stringify(registryTypesWith('structural')) === JSON.stringify(['parallel', 'perpendicular', 'collinear', 'horizontal', 'vertical', 'coincident']), 'B: every declared type but polygon is structural (as before task 1056 / 1059)');
ok(ConstraintManager.validateParams('parallel', { shapes: ['a', 'b'] }) === true && !ConstraintManager.validateParams('parallel', { shapes: ['a'] }), 'B: parallel params test');
ok(ConstraintManager.validateParams('polygon', { joints: ['c', 'a', 'b', 'd'], shapes: ['1', '2', '3'] }) === false, 'B: the ConstraintManager path refuses a polygon (made by its maker only, as before)');
ok(ConstraintManager.validateParams('collinear', { joints: ['a', 'b', 'c'] }) && ConstraintManager.validateParams('collinear', { shapes: ['1', '2'] }) && !ConstraintManager.validateParams('collinear', { joints: ['a', 'b'] }), 'B: collinear params test (two lines, or 3+ points)');
ok(ConstraintManager.validateParams('horizontal', { joints: ['a', 'b'] }) && ConstraintManager.validateParams('coincident', { joints: ['a', 'b'] }) && !ConstraintManager.validateParams('vertical', { joints: ['a'] }), 'B: joint-pair params test');

// TASK 1059: the new facets, read by their consumers
{
  // expand: a 3-joint coincident is added as the pairs (first, each other one)
  const st = { joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 0, y: 0 }], ['c', { x: 0, y: 0 }]]), shapes: [], constraints: [] };
  ok(addConstraintObject(st, { type: 'coincident', joints: ['a', 'b', 'c'] }) && JSON.stringify(st.constraints) === JSON.stringify([{ type: 'coincident', joints: ['a', 'b'] }, { type: 'coincident', joints: ['a', 'c'] }]), 'B: a 3-joint coincident object is added pairwise (constraints.js addConstraintObject reads expand)');
  // geometry: a joint-pair constraint names its joints and the line with them; a collinear its lines first, then the shapes of its points
  const shapes = [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] }];
  const g = getConstrainedGeometry({ type: 'horizontal', joints: ['a', 'b'] }, shapes);
  ok(JSON.stringify([[...g.joints], [...g.shapes]]) === JSON.stringify([['a', 'b'], ['L']]), 'B: an H names its joints and its line (getConstrainedGeometry reads geometry)');
  const gc = getConstrainedGeometry({ type: 'collinear', shapes: ['M'], joints: ['a', 'c', 'e'] }, shapes);
  ok(JSON.stringify([...gc.shapes]) === JSON.stringify(['M', 'L']), 'B: a collinear names its lines first, then the shapes of its points');
  // justAdded: the joint-pair types find the one just added by "names every joint", a collinear takes the newest
  ok(constraintType('horizontal').justAdded({ joints: ['a', 'b', 'c'] }, { joints: ['b', 'a'] }) && !constraintType('horizontal').same({ joints: ['a', 'b', 'c'] }, { joints: ['b', 'a'] }), 'B: H justAdded (a subset) is not its duplicate test (the same set)');
  ok(constraintType('collinear').justAdded({ joints: ['a', 'b', 'c'] }, { shapes: ['L', 'M'] }) === true && constraintType('perpendicular').justAdded === undefined, 'B: a collinear takes the newest; a perpendicular uses its duplicate test');
  // prepare refusing: a collinear of an H line and a V line is refused with the over-constrained notice, nothing added
  const s2 = { joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 10, y: 0 }], ['c', { x: 20, y: 0 }], ['d', { x: 20, y: 10 }]]), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }, { id: 'M', type: 'line', joints: ['c', 'd'] }], constraints: [] };
  ok(constraintType('collinear').prepare(s2, { shapes: ['L', 'M'] }) === 'perpendicular axis-aligned lines (H vs V)', 'B: the collinear prepare refuses a level and a plumb line');
  ok(ConstraintManager.createConstraint(s2, 'collinear', { shapes: ['L', 'M'] }, { autoSolve: false }) === null && s2.constraints.length === 0, 'B: the ConstraintManager refuses it (nothing added)');
  // quarterTurn: a quarter turn swaps H and V (transform.js applyGroupTransform)
  const h = { type: 'horizontal', joints: ['a', 'b'] }, v = { type: 'vertical', joints: ['c', 'd'] };
  applyGroupTransform({ joints: new Map(), shapes: [], constraints: [h, v] }, { shapeIds: [], swaps: [h, v], scales: [], references: [], removes: [] }, { pivot: { x: 0, y: 0 }, angle: Math.PI / 2, scale: 1 });
  ok(h.type === 'vertical' && v.type === 'horizontal', 'B: a quarter turn swaps H and V (applyGroupTransform reads quarterTurn)');
  // lineEnds: each piece of a broken line takes the H (break.js transferOrientationConstraints); a perpendicular is not a line's own
  const s3 = { constraints: [{ type: 'horizontal', joints: ['a', 'b'] }, { type: 'perpendicular', shapes: ['L', 'M'] }] };
  transferOrientationConstraints(s3, ['a', 'b'], [['a', 'm'], ['m', 'b']]);
  ok(JSON.stringify(s3.constraints.map((c) => c.joints || c.shapes)) === JSON.stringify([['a', 'm'], ['L', 'M'], ['m', 'b']]), 'B: a break puts the H on each piece (reads lineEnds)');
  // jointsArePoints: the Design panel row names a coincident's two points; an H on the same pair names its line
  const label = (q) => (q.joint ? 'P' + q.joint : 'S' + q.shape);
  ok(constraintGeometryText({ type: 'coincident', joints: ['a', 'b'] }, shapes, label) === 'Pa – Pb' && constraintGeometryText({ type: 'horizontal', joints: ['a', 'b'] }, shapes, label) === 'SL',
    'B: the panel row names a coincident\'s points (geometry-labels reads jointsArePoints), an H its line');
}

// ------------------------------------------------------------------------------------------------ C no per-type branch left for a declared type
// Every reference to a declared type's constant or string in packages/ and apps/ (comments skipped), counted per file, must be one of these.
const REL = "rules BETWEEN types, phase 2f's relation table";
const KEEP = {
  // the entries themselves
  'packages/core/parallel.js': { parallel: 2, why: 'the entry (its type, its record)' },
  'packages/core/polygon.js': { polygon: 2, why: 'the entry (its type) and polygonConstraintRecord' },
  'packages/core/perpendicular.js': { perpendicular: 2, why: 'the entry (its type, its record)' },
  'packages/core/collinear.js': { collinear: 3, why: 'the entry (its type, its record: two forms)' },
  'packages/core/horizontal-vertical.js': { horizontal: 2, vertical: 2, why: 'the two entries (each type, and the type a quarter turn makes it)' },
  'packages/core/coincident.js': { coincident: 2, why: 'the entry (its type, its record)' },
  'packages/core/constants.js': { parallel: 1, polygon: 1, perpendicular: 1, collinear: 1, horizontal: 1, vertical: 1, coincident: 1, why: 'CONSTRAINT_COLORS (read by nothing: phase 2f removes it)' },
  // cross-type rules and heuristics (phase 2f)
  'packages/core/constraint-manager.js': { parallel: 6, perpendicular: 6, horizontal: 12, vertical: 12, coincident: 2,
    why: `the math pre-check (_mathPreCheck: parallel vs perpendicular / angle, H vs V, a coincident chain to a fixed point; ${REL}) and the makers addHorizontal / addVertical / addPerpendicular / addHorizontalOrVertical` },
  'packages/core/constraint-status.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 5, vertical: 4, coincident: 3, why: "the DOF heuristic's propagation rules (the line-orientation family, H / V axis locks, coincident clusters; phase 2f: a dofRule facet, or retire it)" },
  'packages/core/creation-placement.js': { parallel: 3, perpendicular: 2, collinear: 2, horizontal: 4, vertical: 3, coincident: 4, why: 'creation placement: placementKey + PLACE, keyed by the fitted placement group, the hold classes (hv, attached, the coincident partners), and the H / V of one line placed as its parallel to the axis (task 1052) (phase 2f, with the fitted table)' },
  'packages/core/creation-placement-table.js': { parallel: 1, perpendicular: 1, collinear: 1, why: 'the placement table FITTED from the Fusion oracle (scripts/fusion-oracle/fit-placement-table.mjs writes it)' },
  // the coincidence RELATION (which joints are one point): topology readers of the stored coincidents, each reads it its own way (pairs or every
  // joint of a 3+ joint record): one cluster reader is a behaviour decision (phase 2f), not a facet of one constraint
  'packages/core/solver/engine.js': { coincident: 1, why: 'the coincidence relation: the solver packs a coincident cluster as one unknown (_pack)' },
  'packages/core/joints.js': { coincident: 1, why: 'the coincidence relation: getCoincidentJoints' },
  'packages/core/geometry.js': { coincident: 1, why: 'the coincidence relation: isCoincidentConstraint (imported by the renderer, called by nothing)' },
  'packages/core/loop-finder.js': { coincident: 1, why: 'the coincidence relation: the loop finder joins coincident ends' },
  'packages/core/fillet.js': { coincident: 2, why: "the coincidence relation: the fillet's corner cluster and its internal coincidents" },
  'packages/core/shared-point.js': { coincident: 1, why: 'the coincidence relation: joinsAt, the coincidents that glue a spot' },
  'packages/core/close-path.js': { coincident: 3, why: 'the coincidence relation (its cluster index) and the maker (Close Path joins the ends with a coincident)' },
  'packages/ui/profile-fill.js': { coincident: 1, why: "the coincidence relation: the profile cache's hash of the coincident joints" },
  'packages/ui/snap-detection.js': { coincident: 1, why: "the coincidence relation: a snap's coincident cluster" },
  'packages/ui/input-handlers/selection-tools.js': { coincident: 1, horizontal: 1, vertical: 1, why: "the coincidence relation (a cluster's coincident glyphs shown on select) and the drag's H / V INFERENCE (it creates the constraint)" },
  // makers (they name a type to CREATE it) and the TOOLS / inference (about a tool, not the stored constraint)
  'packages/core/shapes.js': { parallel: 4, polygon: 1, horizontal: 3, vertical: 2, perpendicular: 2, why: 'makers: the rectangles and the polygon create these constraints' },
  'packages/core/slot.js': { parallel: 1, why: 'maker: the slot creates a parallel' },
  'packages/core/templates.js': { parallel: 1, horizontal: 2, vertical: 2, coincident: 1, why: 'maker: the template recipe builder (d.parallel, d.h / d.v, d.coincident)' },
  'packages/core/break.js': { collinear: 1, why: "maker: a broken line's two pieces are made collinear" },
  'packages/core/snap-constraints.js': { coincident: 4, why: 'maker: a snap creates a coincident (and its preview)' },
  'packages/ui/sketch-canvas.js': { coincident: 2, why: 'maker: the design seed creates coincidents' },
  'packages/ui/design-info-panel.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 1, vertical: 1, coincident: 1, why: "the panel's ORDER slot (GROUP_ORDER): its icon + label come from the entry (declaredMeta)" },
  'packages/ui/design-hints.js': { parallel: 1, perpendicular: 1, collinear: 1, coincident: 1, why: "the TOOLS' ribbon hints (RIBBON_HINTS, keyed by tool)" },
  'packages/ui/input-handlers/constraint-tools.js': { parallel: 1, perpendicular: 1, collinear: 1, horizontal: 4, vertical: 2, coincident: 1, why: 'the constraint TOOLS (their picks create the constraint)' },
  'packages/ui/input-handlers/line-tool.js': { parallel: 3, perpendicular: 2, horizontal: 2, vertical: 2, why: "the Line tool's inference creates these constraints" },
  'packages/ui/svg-renderer.js': { parallel: 5, perpendicular: 2, collinear: 6, horizontal: 1, vertical: 1, coincident: 9,
    why: "the TOOLS' previews, the snap preview icon, the constraint-tool list and the inference hint glyphs (tool / inference side); the coincidence relation (the closed-shape clusters, the origin's coincident points); the debug overlay's freedom direction (a DOF heuristic, phase 2f)" },
};
const KEYS = { parallel: 'PARALLEL', perpendicular: 'PERPENDICULAR', collinear: 'COLLINEAR', horizontal: 'HORIZONTAL', vertical: 'VERTICAL', coincident: 'COINCIDENT' };
const RE = Object.fromEntries(Object.entries(KEYS).map(([t, K]) => [t, new RegExp(`\\b(CONSTRAINT_TYPES|T|CT)\\.${K}\\b|type\\s*[!=]==?\\s*['"]${t}['"]|['"]${t}['"]\\s*[!=]==?|case ['"]${t}['"]|^\\s*['"]?${t}['"]?\\s*:|\\[\\s*CONSTRAINT_TYPES\\.${K}\\s*\\]`)]));
RE.polygon = /\b(CONSTRAINT_TYPES|T|CT)\.POLYGON\b|type\s*[!=]==?\s*['"]polygon['"]\s*&&\s*\w+\.(joints|shapes)|case CONSTRAINT_TYPES\.POLYGON|^\s*polygon\s*:\s*\{\s*(rows|rotate|icon)|\[\s*CONSTRAINT_TYPES\.POLYGON\s*\]/;
ok(JSON.stringify(Object.keys(RE).sort()) === JSON.stringify([...DECLARED].sort()), 'C: the scan covers every declared type');
const files = [];
const walk = (d) => { for (const x of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const rel = d + '/' + x.name; if (x.isDirectory()) { if (!/^(node_modules|tests|vendor|dist)$/.test(x.name)) walk(rel); } else if (rel.endsWith('.js')) files.push(rel); } };
walk('packages'); walk('apps');
const found = {};
for (const f of files) {
  fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/).forEach((l) => {
    if (/^\s*(\/\/|\*)/.test(l)) return;
    // TOOL_MODES.<X> (a tool: PERPENDICULAR = 'perp', HORIZONTAL_VERTICAL = 'hv', ...) and INFERENCE_TYPES.<X> (an inference) are not the constraint type
    const line = l.replace(/\b(TOOL_MODES|INFERENCE_TYPES)\.[A-Z_]+\b/g, '');
    for (const [t, re] of Object.entries(RE)) if (re.test(line)) ((found[f] ||= {})[t] = (found[f]?.[t] || 0) + 1);
  });
}
for (const [f, m] of Object.entries(found)) for (const [t, n] of Object.entries(m)) {
  const keep = KEEP[f] && KEEP[f][t];
  ok(keep === n, `C ${f}: ${n} reference(s) to the declared type '${t}' (kept by the design: ${keep || 0}). A new per-type branch? Read #core/constraint-registry.js instead${KEEP[f] ? ' (' + KEEP[f].why + ')' : ''}`);
}
for (const [f, m] of Object.entries(KEEP)) for (const t of DECLARED) if (m[t]) ok(found[f] && found[f][t] === m[t], `C ${f}: the kept '${t}' references are still there (${m[t]}): update KEEP when phase 2 moves them`);

console.log(`constraint-registry-1056: ${checks} checks passed (${declared.length} declared types: ${declared.map((e) => e.type).join(', ')})`);
