// gate: exclusive
// tests/rough-contour-hunt-1076-b-node.test.js — TASK 1076: the Roughing / Contour BUG HUNT, part B (the run, the checks and the KNOWN findings: tests/helpers/rough-contour-hunt-node.js;
// the header: tests/rough-contour-hunt-1076-node.test.js): the close blocks, the through hole, the drafted pocket, the wave relief, the relief terrain.
import { runHunt } from './helpers/rough-contour-hunt-node.js';

const failures = await runHunt({ title: 'rough-contour-hunt-1076-b-node', parts: ['cone', 'closeBlocks', 'holeThrough', 'draftedPocket', 'wave', 'terrain'] });
if (failures) process.exit(1);
