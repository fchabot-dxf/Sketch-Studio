// tests/selection-readout-1174-node.test.js: TASK 1174, the selection readout's text (#ui/selection-readout.js selectionReadout) and the measures it reads
// (#core/curve-kinds.js curveMeasure: the curve kinds' declared `length`):
//  1. one line / arc (both directions, a large sweep) / circle / bezier, several curves (total), in mm and in inch (decimal and fractional), the Length
//     precision and trailing zeros (lengthText, the dimensions' text)
//  2. no readout: nothing selected, only points / constraints, a text record, a selected id that is no shape (an axis); a mixed selection counts its curves only
//  3. the parts: the label words are marked (a phone drops them), the numbers are not
//  4. the measures kept per shape follow its geometry (a moved joint, control point, radius, direction)
import assert from 'node:assert';
import SettingsManager from '#core/settings-manager.js';
import { curveMeasure, CURVE_KINDS } from '#core/curve-kinds.js';
import { selectionReadout, selectionReadoutText } from '#ui/selection-readout.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, m, tol = 1e-9) => { assert.ok(typeof a === 'number' && Math.abs(a - b) < tol, `${m}: ${a} vs ${b}`); checks++; };
const set = (k, v) => SettingsManager.set(k, v, { persist: false });
const units = (unit, { display = 'decimal', den = 16, precision = 3, zeros = false } = {}) => {
  set('DOC_UNIT', unit); set('INCH_DISPLAY', display); set('LENGTH_FRACTION', den); set('LENGTH_PRECISION', precision); set('TRAILING_ZEROS', zeros);
};

// a sketch: a 30-40-50 line, a quarter arc of radius 10 (counter-clockwise, sweep true), the same arc the long way round (sweep false), a circle of
// radius 10, a straight bezier (control points on its chord, so its length is exactly its chord), a curved bezier, a text record
const joints = new Map([
  ['a', { x: 0, y: 0 }], ['b', { x: 30, y: 40 }],
  ['c', { x: 100, y: 0 }], ['s', { x: 110, y: 0 }], ['e', { x: 100, y: 10 }],
  ['o', { x: 0, y: 100 }],
  ['p', { x: 0, y: 200 }], ['q', { x: 60, y: 200 }],
  ['u', { x: 0, y: 300 }], ['v', { x: 100, y: 300 }],
]);
const shapes = [
  { id: 'L', type: 'line', joints: ['a', 'b'] },
  { id: 'A', type: 'arc', joints: ['c', 's', 'e'], sweep: true },
  { id: 'A2', type: 'arc', joints: ['c', 's', 'e'], sweep: false },
  { id: 'C', type: 'circle', joints: ['o'], radius: 10 },
  { id: 'B', type: 'bezier', joints: ['p', 'q'], c1: [20, 200], c2: [40, 200] },
  { id: 'B2', type: 'bezier', joints: ['u', 'v'], c1: [0, 400], c2: [100, 400] },
  { id: 'T', type: 'text', joints: ['a'], text: 'hi' },
];
const state = (...ids) => ({ joints, shapes, selectedShapes: new Set(ids), selectedJoints: new Set(), selectedConstraints: new Set() });

// 0. the measures (#core/curve-kinds.js)
const st = state();
near(curveMeasure(shapes[0], st).length, 50, 'line length = its chord');
near(curveMeasure(shapes[1], st).length, 5 * Math.PI, 'quarter arc r 10 = 5 pi');
near(curveMeasure(shapes[1], st).radius, 10, 'arc radius');
near(curveMeasure(shapes[2], st).length, 15 * Math.PI, 'the same arc the long way round (sweep false) = 15 pi: the stored direction');
near(curveMeasure(shapes[3], st).length, 20 * Math.PI, 'circle r 10 circumference = 20 pi');
near(curveMeasure(shapes[3], st).radius, 10, 'circle radius');
near(curveMeasure(shapes[4], st).length, 60, 'a straight bezier = its chord', 1e-9);
// the curved bezier: its exact length by a fine numeric integral of |B'(t)| (Simpson, 20000 steps) vs the declared length (the CURVE_TOLERANCE_MM polyline)
{
  const P = [{ x: 0, y: 300 }, { x: 0, y: 400 }, { x: 100, y: 400 }, { x: 100, y: 300 }];
  const speed = (t) => { const u = 1 - t; const dx = 3 * (u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x)); const dy = 3 * (u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y)); return Math.hypot(dx, dy); };
  const N = 20000; let I = speed(0) + speed(1);
  for (let i = 1; i < N; i++) I += (i % 2 ? 4 : 2) * speed(i / N);
  near(curveMeasure(shapes[5], st).length, (I / N) / 3, 'curved bezier: the polyline length within 0.01 mm of the exact arc length', 0.01);
}
eq(curveMeasure(shapes[6], st), null, 'a text record has no measure');
eq(curveMeasure({ id: 'X', type: 'line', joints: ['a', 'gone'] }, st), null, 'a line missing a joint has no measure');
eq(typeof CURVE_KINDS.line.length, 'function', 'line declares length');
eq(typeof CURVE_KINDS.arc.length, 'function', 'arc declares length');
eq(typeof CURVE_KINDS.bezier.length, 'function', 'bezier declares length');

// 1. the text, mm, the defaults (Length precision 3, trailing zeros off)
units('mm');
eq(selectionReadoutText(state('L')), 'Line · Length 50 mm', 'one line');
eq(selectionReadoutText(state('A')), 'Arc · Length 15.708 mm · R 10 mm', 'one arc');
eq(selectionReadoutText(state('A2')), 'Arc · Length 47.124 mm · R 10 mm', 'one arc, the long way round');
eq(selectionReadoutText(state('C')), 'Circle · Circumference 62.832 mm · Ø 20 mm', 'one circle');
eq(selectionReadoutText(state('B')), 'Bezier · Length 60 mm', 'one bezier (the word: geometry-labels shapeWord)');
eq(selectionReadoutText(state('L', 'A', 'C')), '3 curves · Total length 128.54 mm', 'three curves: the total (a circle counts its circumference)');
eq(selectionReadoutText(state('L', 'B')), '2 curves · Total length 110 mm', 'two curves');
// the precision and trailing zeros settings (THE length text's)
units('mm', { precision: 2, zeros: true });
eq(selectionReadoutText(state('L')), 'Line · Length 50.00 mm', 'precision 2 + trailing zeros');
eq(selectionReadoutText(state('A')), 'Arc · Length 15.71 mm · R 10.00 mm', 'arc at precision 2 + trailing zeros');
// inch, decimal
units('in');
eq(selectionReadoutText(state('L')), 'Line · Length 1.969 in', 'one line in inch (50 mm)');
eq(selectionReadoutText(state('C')), 'Circle · Circumference 2.474 in · Ø 0.787 in', 'one circle in inch');
// inch, fractional (the dimensions' fractions)
units('in', { display: 'fractional', den: 16 });
eq(selectionReadoutText({ joints: new Map([['a', { x: 0, y: 0 }], ['b', { x: 38.1, y: 0 }]]), shapes: [{ id: 'L', type: 'line', joints: ['a', 'b'] }], selectedShapes: new Set(['L']) }),
  'Line · Length 1 1/2"', 'a 1.5 in line at Fractional 1/16');
units('mm');

// the kept measures follow the geometry (a drag moves a joint, an edit moves a control point / the radius / the direction), never a stale value
{
  const J = new Map([['a', { x: 0, y: 0 }], ['b', { x: 30, y: 40 }], ['o', { x: 0, y: 0 }], ['p', { x: 0, y: 0 }], ['q', { x: 60, y: 0 }], ['c', { x: 0, y: 0 }], ['s', { x: 10, y: 0 }], ['e', { x: 0, y: 10 }]]);
  const L = { id: 'L', type: 'line', joints: ['a', 'b'] }, C = { id: 'C', type: 'circle', joints: ['o'], radius: 10 };
  const B = { id: 'B', type: 'bezier', joints: ['p', 'q'], c1: [20, 0], c2: [40, 0] }, A = { id: 'A', type: 'arc', joints: ['c', 's', 'e'], sweep: true };
  const st1 = (id) => ({ joints: J, shapes: [L, C, B, A], selectedShapes: new Set([id]) });
  eq(selectionReadoutText(st1('L')), 'Line · Length 50 mm', 'kept: line');
  J.get('b').x = 0; J.get('b').y = 20;
  eq(selectionReadoutText(st1('L')), 'Line · Length 20 mm', 'a moved joint: the new length');
  eq(selectionReadoutText(st1('C')), 'Circle · Circumference 62.832 mm · Ø 20 mm', 'kept: circle');
  C.radius = 5;
  eq(selectionReadoutText(st1('C')), 'Circle · Circumference 31.416 mm · Ø 10 mm', 'a new radius: the new circumference');
  eq(selectionReadoutText(st1('B')), 'Bezier · Length 60 mm', 'kept: bezier');
  B.c1 = [20, 30]; B.c2 = [40, 30];
  ok(selectionReadoutText(st1('B')) !== 'Bezier · Length 60 mm', 'moved control points: a new length (' + selectionReadoutText(st1('B')) + ')');
  eq(selectionReadoutText(st1('A')), 'Arc · Length 15.708 mm · R 10 mm', 'kept: arc');
  A.sweep = false;
  eq(selectionReadoutText(st1('A')), 'Arc · Length 47.124 mm · R 10 mm', 'the other direction: the other length');
}

// 2. no readout
eq(selectionReadout(state()), null, 'nothing selected');
eq(selectionReadout({ ...state(), selectedJoints: new Set(['a']), selectedConstraints: new Set(['d1']) }), null, 'only points and dimensions');
eq(selectionReadout(state('T')), null, 'only a text');
eq(selectionReadout(state('axis-x')), null, 'a selected id that is no sketch shape (an axis)');
eq(selectionReadout(null), null, 'no state');
eq(selectionReadoutText(state()), '', 'the text of no readout is empty');
eq(selectionReadoutText(state('L', 'T')), 'Line · Length 50 mm', 'a line and a text: the line only');

// 3. the parts: words marked, numbers not
const r = selectionReadout(state('A'));
eq(r.parts.filter((p) => !p.word).map((p) => p.t).join(''), '15.708 mm · R 10 mm', 'arc without its words (a phone)');
eq(selectionReadout(state('L')).parts.filter((p) => !p.word).map((p) => p.t).join(''), '50 mm', 'line without its words');
eq(selectionReadout(state('C')).parts.filter((p) => !p.word).map((p) => p.t).join(''), '62.832 mm · Ø 20 mm', 'circle without its words');
eq(selectionReadout(state('L', 'B')).parts.filter((p) => !p.word).map((p) => p.t).join(''), '2 · 110 mm', 'several without their words');
eq(r.text, r.parts.map((p) => p.t).join(''), 'text = the parts joined');

console.log(`selection-readout-1174-node: ${checks} checks ok`);
