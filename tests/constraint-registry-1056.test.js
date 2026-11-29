// tests/constraint-registry-1056.test.js - TASK 1056 GUARD: ONE declared list of constraint types (#core/constraint-registry.js).
//   A  every declared entry carries the facets the consumers read (docs/CONSTRAINT-REGISTRY-1056.md, the entry shape)
//   B  the keyed tables take a declared type's row from its entry (the same object, nowhere else): solver Definitions, TRANSFORM_EFFECT,
//      CONSTRAINT_GLYPH, the ConstraintManager's names and params test, the Design panel's icon + label
//   C  no consumer hand-rolls a declared type again: every reference to a declared type left in packages/ and apps/ is one of the reasons
//      the design keeps per type for now (phase 2), counted per file. A NEW per-type branch for a declared type fails here: read the entry.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONSTRAINT_REGISTRY, constraintType, registryFacet, registryTypesWith } from '#core/constraint-registry.js';
import { CONSTRAINT_TYPES } from '#core/constants.js';
import { Definitions } from '#core/solver/definitions.js';
import { TRANSFORM_EFFECT, effectKey } from '#core/transform.js';
import { ConstraintManager } from '#core/constraint-manager.js';
import { CONSTRAINT_GLYPH } from '#ui/fusion-glyphs.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const fn = (v) => typeof v === 'function';

// ------------------------------------------------------------------------------------------------ A the entries
const declared = Object.values(CONSTRAINT_REGISTRY);
ok(JSON.stringify(Object.keys(CONSTRAINT_REGISTRY)) === JSON.stringify(['parallel', 'polygon']), 'A: phase 1 declares parallel and polygon');
for (const e of declared) {
  const t = e.type;
  ok(Object.values(CONSTRAINT_TYPES).includes(t) && CONSTRAINT_REGISTRY[t] === e && constraintType(t) === e, `A ${t}: a CONSTRAINT_TYPES value, keyed by itself`);
  ok(Object.isFrozen(e), `A ${t}: the entry is frozen`);
  ok(typeof e.label === 'string' && e.label && typeof e.icon === 'string' && e.icon, `A ${t}: label and icon`);
  ok(typeof e.structural === 'boolean', `A ${t}: structural is declared`);
  ok(e.validate === undefined || fn(e.validate), `A ${t}: validate is a function or absent`);
  ok(fn(e.record) && fn(e.same) && fn(e.geometry) && fn(e.residual), `A ${t}: record, same, geometry, residual`);
  ok(e.prepare === undefined || fn(e.prepare), `A ${t}: prepare is a function or absent`);
  ok(e.solver && (typeof e.solver.rows === 'number' || fn(e.solver.rows)) && fn(e.solver.computeError) && fn(e.solver.computeJacobian)
    && (e.solver.operands === undefined || fn(e.solver.operands)), `A ${t}: the solver Definition (rows, computeError, computeJacobian, operands)`);
  ok(e.transform && ['keep', 'swapAt90', 'refuse'].includes(e.transform.rotate) && ['keep', 'scaleValue', 'refuse'].includes(e.transform.scale), `A ${t}: the transform effect`);
  ok(e.glyph && typeof e.glyph.id === 'string' && ['eachShape', 'joint'].includes(e.glyph.anchor) && (e.glyph.anchor !== 'joint' || fn(e.glyph.joint)), `A ${t}: the glyph (id, anchor)`);
  ok(e.bodyJoints === undefined || fn(e.bodyJoints), `A ${t}: bodyJoints is a function or absent`);
  const known = new Set(['type', 'label', 'icon', 'structural', 'validate', 'record', 'same', 'geometry', 'prepare', 'solver', 'residual', 'transform', 'jointPairs', 'glyph', 'filletKeepsSharp', 'bodyJoints']);
  ok(Object.keys(e).every((k) => known.has(k)), `A ${t}: only documented facets (${Object.keys(e).filter((k) => !known.has(k))})`);
}
ok(constraintType('perpendicular') === null && constraintType('constructor') === null && constraintType(undefined) === null, 'A: an undeclared type (or a prototype key) has no entry');

// ------------------------------------------------------------------------------------------------ B the tables read the entries
for (const e of declared) {
  const t = e.type;
  ok(Definitions[t] === e.solver, `B ${t}: Definitions[${t}] IS the entry's solver`);
  ok(TRANSFORM_EFFECT[effectKey({ type: t })] === e.transform, `B ${t}: TRANSFORM_EFFECT row IS the entry's transform`);
  ok(CONSTRAINT_GLYPH[t] === e.glyph.id, `B ${t}: CONSTRAINT_GLYPH = the entry's glyph id`);
  ok(ConstraintManager._friendlyName(t) === e.label, `B ${t}: the notices' name = the entry's label`);
}
ok(JSON.stringify(registryFacet('transform')) === JSON.stringify({ parallel: { rotate: 'keep', scale: 'keep' }, polygon: { rotate: 'keep', scale: 'keep' } }), 'B: registryFacet collects one facet per declared type');
ok(JSON.stringify(registryTypesWith('structural')) === JSON.stringify(['parallel']), 'B: parallel is structural, polygon is not (as before task 1056)');
ok(ConstraintManager.validateParams('parallel', { shapes: ['a', 'b'] }) === true && !ConstraintManager.validateParams('parallel', { shapes: ['a'] }), 'B: parallel params test');
ok(ConstraintManager.validateParams('polygon', { joints: ['c', 'a', 'b', 'd'], shapes: ['1', '2', '3'] }) === false, 'B: the ConstraintManager path refuses a polygon (made by its maker only, as before)');

// ------------------------------------------------------------------------------------------------ C no per-type branch left for a declared type
// Every reference to a declared type's constant or string in packages/ and apps/ (comments skipped), counted per file, must be one of these.
const KEEP = {
  'packages/core/constants.js': { parallel: 1, polygon: 1, why: 'CONSTRAINT_COLORS (read by nothing: phase 2 removes it)' },
  'packages/core/parallel.js': { parallel: 2, why: 'the entry (its type, its record)' },
  'packages/core/polygon.js': { polygon: 2, why: 'the entry (its type) and polygonConstraintRecord' },
  'packages/core/constraint-manager.js': { parallel: 6, why: "the math pre-check (_mathPreCheck): rules BETWEEN types (parallel vs perpendicular / angle / H-V), phase 2's relation table" },
  'packages/core/constraint-status.js': { parallel: 1, why: "the DOF heuristic's line-orientation rule, shared with perpendicular / collinear (phase 2)" },
  'packages/core/creation-placement.js': { parallel: 3, why: 'creation placement: placementKey + PLACE, keyed by the fitted placement group, and the H / V of one line placed as its parallel to the axis (task 1052) (phase 2, with the fitted table)' },
  'packages/core/creation-placement-table.js': { parallel: 1, why: 'the placement table FITTED from the Fusion oracle (scripts/fusion-oracle/fit-placement-table.mjs writes it)' },
  'packages/core/shapes.js': { parallel: 4, polygon: 1, why: 'makers: the rectangles and the polygon create these constraints' },
  'packages/core/slot.js': { parallel: 1, why: 'maker: the slot creates a parallel' },
  'packages/core/templates.js': { parallel: 1, why: 'maker: the template recipe builder d.parallel' },
  'packages/ui/design-info-panel.js': { parallel: 1, why: "the panel's ORDER slot (GROUP_ORDER): its icon + label come from the entry (declaredMeta)" },
  'packages/ui/design-hints.js': { parallel: 1, why: "the Parallel TOOL's ribbon hint (RIBBON_HINTS, keyed by tool)" },
  'packages/ui/input-handlers/constraint-tools.js': { parallel: 1, why: 'the Parallel TOOL (picks two lines, creates the constraint)' },
  'packages/ui/input-handlers/line-tool.js': { parallel: 3, why: "the Line tool's parallel inference creates the constraint" },
  'packages/ui/svg-renderer.js': { parallel: 5, why: "the Parallel TOOL's previews and the inference hint glyph (tool / inference side, not the stored constraint)" },
};
const RE = { parallel: /\b(CONSTRAINT_TYPES|T|CT)\.PARALLEL\b|type\s*[!=]==?\s*['"]parallel['"]|['"]parallel['"]\s*[!=]==?|case ['"]parallel['"]|^\s*['"]?parallel['"]?\s*:|\[\s*CONSTRAINT_TYPES\.PARALLEL\s*\]/,
  polygon: /\b(CONSTRAINT_TYPES|T|CT)\.POLYGON\b|type\s*[!=]==?\s*['"]polygon['"]\s*&&\s*\w+\.(joints|shapes)|case CONSTRAINT_TYPES\.POLYGON|^\s*polygon\s*:\s*\{\s*(rows|rotate|icon)|\[\s*CONSTRAINT_TYPES\.POLYGON\s*\]/ };
const files = [];
const walk = (d) => { for (const x of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const rel = d + '/' + x.name; if (x.isDirectory()) { if (!/^(node_modules|tests|vendor|dist)$/.test(x.name)) walk(rel); } else if (rel.endsWith('.js')) files.push(rel); } };
walk('packages'); walk('apps');
const found = {};
for (const f of files) {
  fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/).forEach((l) => {
    if (/^\s*(\/\/|\*)/.test(l)) return;
    for (const [t, re] of Object.entries(RE)) {
      // TOOL_MODES.POLYGON / TOOL_MODES.PARALLEL and INFERENCE_TYPES.PARALLEL name a tool / an inference, not the constraint type
      const line = l.replace(/\b(TOOL_MODES|INFERENCE_TYPES)\.(POLYGON|PARALLEL)\b/g, '');
      if (re.test(line)) ((found[f] ||= {})[t] = (found[f]?.[t] || 0) + 1);
    }
  });
}
for (const [f, m] of Object.entries(found)) for (const [t, n] of Object.entries(m)) {
  const keep = KEEP[f] && KEEP[f][t];
  ok(keep === n, `C ${f}: ${n} reference(s) to the declared type '${t}' (kept by the design: ${keep || 0}). A new per-type branch? Read #core/constraint-registry.js instead${KEEP[f] ? ' (' + KEEP[f].why + ')' : ''}`);
}
for (const [f, m] of Object.entries(KEEP)) for (const t of ['parallel', 'polygon']) if (m[t]) ok(found[f] && found[f][t] === m[t], `C ${f}: the kept '${t}' references are still there (${m[t]}): update KEEP when phase 2 moves them`);

console.log(`constraint-registry-1056: ${checks} checks passed (${declared.length} declared types: ${declared.map((e) => e.type).join(', ')})`);
