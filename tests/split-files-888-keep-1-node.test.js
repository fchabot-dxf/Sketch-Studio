// tests/split-files-888-keep-1-node.test.js — TASK 888 row 2 (TASK 1088: split out of tests/split-files-888-node.test.js): #core exportShaperSVG options.keep
// on the operation-first corpus cases with an even index (part 1 of 2; the other part: split-files-888-keep-2-node), tests/helpers/split-files-888-keep.js.
import { keepOracle } from './helpers/split-files-888-keep.js';

const n = keepOracle(0, 2);
console.log(`split-files-888-keep-1-node: ${n} checks passed`);
process.exit(0);
