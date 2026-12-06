// gate: exclusive
// tests/rough-contour-hunt-1076-b-node.test.js — TASK 1076: the Roughing / Contour BUG HUNT, part B: the cone, the close blocks, the through hole, the drafted pocket (the run, the checks and the KNOWN findings: tests/helpers/rough-contour-hunt-node.js;
// the header: tests/rough-contour-hunt-1076-node.test.js). TASK 1138: the hunt split in five files (part A, its extras, B, C, D) so each stays well inside the gate's per-file
// time: the same parts and checks as the two files of before, nothing left out.
import { runHunt } from './helpers/rough-contour-hunt-node.js';

const failures = await runHunt({ title: 'rough-contour-hunt-1076-b-node', parts: ['cone', 'closeBlocks', 'holeThrough', 'draftedPocket'] });
if (failures) process.exit(1);
