// tests/pattern-params-694-mouse-live.test.js - TASK 694 with a real mouse at 1400 x 860 (TASK 1088: one file per kind of pointer): tests/helpers/pattern-params-694-live.js
// patternParamsPhase (the checks: that file's header).
import { patternParamsPhase } from './helpers/pattern-params-694-live.js';

await patternParamsPhase('mouse');
process.exit(0);
