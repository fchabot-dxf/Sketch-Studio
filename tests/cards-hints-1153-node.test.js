// tests/cards-hints-1153-node.test.js — TASK 1153 PART 4: three WRONG HINTS fixed in THE table (apps/shaper/src/param-hints.js), plain words, no CNC words, no unit:
//  * the Roughing button's hint said it leaves "an allowance on the walls": it leaves nothing until its Finish allowance is set (it starts at 0, cut-plan.js startRecord);
//  * the Contour button's hint said "no clearing": a relief Contour also lays rings over the flatter ground (TASK 1124), and only a 3D part takes one (TASK 1153 h);
//  * My bits' Step depth hint ended "as the Origin's pass depth" and did not say that on a relief the Roughing starts no deeper than RELIEF_ROUGH's small step (TASK 1124).
// Before (origin/main c7d626f3), quoted: "Clears the part level by level, leaving an allowance on the walls for a Contour." / "Finishes the sloped walls: a pass along them at every
// fine step, no clearing." / "... Empty: the bit’s diameter (a tapered bit: its tip), as the Origin’s pass depth."
import assert from 'node:assert/strict';
import { hintText } from '../apps/shaper/src/param-hints.js';
import { reliefRoughStep, RELIEF_ROUGH } from '#core/stepped-cut.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const rough = hintText('cutType:roughing'), contour = hintText('cutType:contour'), step = hintText('ttStepDepth');
eq(rough, 'Clears the part level by level, down to its shape. Nothing is left on the walls unless you set a Finish allowance (for a Contour to take off).', 'the Roughing hint');
ok(!/leaving an allowance/.test(rough), 'the Roughing hint no longer says it leaves an allowance (it starts at 0)');
eq(contour, 'Finishes a 3D part after its Roughing: passes that follow its slopes, and rings over the flatter ground between them, leaving only a small ridge of wood.', 'the Contour hint');
ok(!/no clearing/.test(contour), 'the Contour hint no longer says "no clearing" (its rings over the flatter ground)');
eq(step, 'How much deeper each Roughing step goes with this bit: a Roughing that picks it starts from this (on a 3D relief, never deeper than a small step its Contour can finish), and you can still type another there. Empty: the bit’s diameter (a tapered bit: its tip).', 'My bits’ Step depth hint');
ok(!/pass depth/.test(step), 'no "Origin’s pass depth" (a CNC word) in it');
eq([reliefRoughStep(6.35), reliefRoughStep(0.3)], [RELIEF_ROUGH.stepMm, 0.3], 'what the hint says: on a relief the step never deeper than RELIEF_ROUGH’s (a bit’s own smaller step kept)');
for (const t of [rough, contour, step]) ok(!/\d+(\.\d+)?\s*(mm|in)\b|\b(mm|inch|inches)\b/.test(t), 'no length or unit in a hint: ' + t);
console.log(`cards-hints-1153-node: ${checks} checks passed`);
