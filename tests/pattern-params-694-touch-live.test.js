// tests/pattern-params-694-touch-live.test.js - TASK 694 with real touch on a 390 x 844 phone (TASK 1088: one file per kind of pointer): tests/helpers/pattern-params-694-live.js
// patternParamsPhase (the checks: that file's header).
import { patternParamsPhase } from './helpers/pattern-params-694-live.js';

await patternParamsPhase('touch');
process.exit(0);
