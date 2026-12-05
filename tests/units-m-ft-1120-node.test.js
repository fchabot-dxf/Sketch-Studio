// tests/units-m-ft-1120-node.test.js — TASK 1120 point 13 (owner: "add meter and feets"): m (1000 mm) and ft (304.8 mm) are LENGTH units a value or a formula
// is typed in (#core/units.js UNIT_TABLE, decision O18), never a design unit. A unit word right after a value is the unit ("4m", "4 m", "(2+1) ft",
// "1/2 ft", "2 ft + 3 in"); a unit word where a VALUE is expected is a NAME (#core/expression.js parsePrimary), so a document that already has a parameter
// or a dimension named m, M, ft or FT keeps reading it in every formula. A NEW name m / ft (any case) is refused, as mm / in are. Stored formulas keep the
// unit as typed (canonicalize).
import assert from 'node:assert/strict';
import { parseInput, evaluate, canonicalize, validateName, dependencies } from '#core/expression.js';
import { evaluateAll, planChange } from '#core/parameters.js';
import { serializeDocument, deserializeDocument } from '#core/document.js';
import { parse as parseLength, designUnitOf, UNITS } from '#core/units.js';
import * as ops from '#core/tool-ops.js';

const failures = [];
const check = (name, fn) => { try { fn(); console.log('  ok: ' + name); } catch (e) { failures.push(name); console.log('  FAIL: ' + name + ': ' + String(e.message).split('\n')[0]); } };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const lengthOf = (text, unit = 'mm') => {
  const p = parseInput(text, { allowAssign: false });
  assert.ok(p.ok, `"${text}" parses: ${p.message || ''}`);
  const r = evaluate(p.ast, () => undefined, { target: 'length', unit });
  assert.ok(r.ok, `"${text}" evaluates: ${r.message || ''}`);
  return r.v;
};

check('1 m and ft after a value are units: 4m, 4 m, 4M, 1.5ft, 2 ft + 3 in, 1/2 ft, (2+1) ft, 1 1/2 ft', () => {
  near(lengthOf('4m'), 4000, '4m'); near(lengthOf('4 m'), 4000, '4 m'); near(lengthOf('4M'), 4000, '4M');
  near(lengthOf('1.5ft'), 457.2, '1.5ft'); near(lengthOf('2 ft + 3 in'), 685.8, '2 ft + 3 in'); near(lengthOf('1/2 ft'), 152.4, '1/2 ft');
  near(lengthOf('(2+1) ft'), 914.4, '(2+1) ft'); near(lengthOf('1 1/2 ft'), 457.2, '1 1/2 ft'); near(lengthOf('2 FT', 'in'), 609.6, '2 FT in an inch design');
  near(parseLength('3 m', 'in'), 3000, 'a length field (units.js parse) takes 3 m'); near(parseLength('2ft', 'mm'), 609.6, 'and 2ft');
});
check('2 a stored formula keeps the unit as typed', () => {
  const stored = (t) => canonicalize(parseInput(t, { allowAssign: false }).ast, () => undefined, { target: 'length', unit: 'in' }).text;
  for (const t of ['4 m', '2 ft + 3 in', '0.5 ft']) assert.equal(stored(t), t, `"${t}" is stored as typed`);
  assert.equal(stored('1/2 ft'), stored('1/2 in').replace(' in', ' ft'), 'a fraction of a foot is stored as a fraction of an inch is (O20)');
});
check('3 m / ft are no design unit', () => {
  assert.deepEqual(UNITS, ['mm', 'in']);
  assert.deepEqual([designUnitOf('m'), designUnitOf('ft')], [null, null]);
  assert.ok(!('unit' in serializeDocument(ops.newSketchState(), { unit: 'ft' })), 'never written as a design unit');
});
check('4 a NEW name m / ft (any case) is refused like mm / in; mx and ftop are names', () => {
  for (const n of ['m', 'M', 'ft', 'FT', 'Ft', 'mm', 'in']) assert.equal(validateName(n).code, 'RESERVED_NAME', `${n} is refused`);
  for (const n of ['mx', 'ftop', 'm2', 'feet', 'meter']) assert.ok(validateName(n).ok, `${n} is a name`);
  assert.deepEqual(dependencies(parseInput('mx * 2 + ftop', { allowAssign: false })), ['mx', 'ftop'], 'mx and ftop read as names');
});
check('5 a unit word where a value is expected is a NAME: 2 * m, m + 1 mm, FT / 2, max(m; ft)', () => {
  assert.deepEqual(dependencies(parseInput('2 * m', { allowAssign: false })), ['m']);
  assert.deepEqual(dependencies(parseInput('m + 1 mm', { allowAssign: false })), ['m']);
  assert.deepEqual(dependencies(parseInput('FT / 2', { allowAssign: false })), ['FT'], 'names are case-sensitive (O6)');
  assert.deepEqual(dependencies(parseInput('max(m; ft)', { allowAssign: false })), ['m', 'ft']);
  assert.deepEqual(dependencies(parseInput('4 m', { allowAssign: false })), [], 'after a value it is the unit');
});
check('6 an existing document with parameters named m and FT loads and evaluates unchanged; m can be edited, its readers renamed', () => {
  const doc = {
    version: 3, hosts: {},
    geometry: {
      joints: [['a', { x: 0, y: 0 }], ['b', { x: 72, y: 0 }]],
      shapes: [{ id: 'l1', type: 'line', joints: ['a', 'b'] }],
      parameters: [
        { name: 'm', unit: 'mm', expression: '36 mm' },
        { name: 'FT', unit: 'in', expression: '12 in' },
        { name: 'mx', unit: 'mm', expression: '2 * m' },
        { name: 'ftop', unit: 'in', expression: 'FT / 2 + 1 in' },
      ],
      constraints: [{ id: 'c1', type: 'distance', name: 'd1', joints: ['a', 'b'], value: 72, expression: 'mx' }],
    },
  };
  const s = ops.newSketchState();
  assert.ok(deserializeDocument(JSON.parse(JSON.stringify(doc)), s).ok, 'it loads');
  const ev = evaluateAll(s, { unit: 'mm' });
  assert.deepEqual([...ev.errors.keys()], [], 'no formula error: ' + [...ev.errors.values()].map((e) => e.message).join(' | '));
  near(ev.values.get('m').v, 36, 'm'); near(ev.values.get('mx').v, 72, 'mx = 2 * m'); near(ev.values.get('FT').v, 304.8, 'FT');
  near(ev.values.get('ftop').v, 177.8, 'ftop = FT / 2 + 1 in'); near(ev.values.get('d1').v, 72, 'd1 = mx');
  const plan = planChange(s, { type: 'setParameter', name: 'm', text: '40 mm' }, { unit: 'mm' });
  assert.ok(plan.ok, 'the parameter m can still be edited: ' + (plan.message || ''));
  assert.ok(plan.edits.some((e) => e.name === 'd1' && Math.abs(e.value - 80) < 1e-9), 'and d1 follows it (2 * 40)');
  const renamed = planChange(s, { type: 'renameParameter', name: 'mx', to: 'width' }, { unit: 'mm' });
  assert.ok(renamed.ok && renamed.edits.some((e) => e.expression === 'width'), 'a rename rewrites its readers');
  const typed = planChange(s, { type: 'setDimension', name: 'd1', text: 'm + FT' }, { unit: 'mm' });
  assert.ok(typed.ok && typed.edits[0].expression === 'm + FT', 'a new formula typed with the names m and FT: ' + JSON.stringify(typed.edits && typed.edits[0]));
});

if (failures.length) { console.error(`units-m-ft-1120: ${failures.length} failed`); process.exitCode = 1; } else console.log('units-m-ft-1120: all passed');
