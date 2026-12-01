// tests/chevron-819-portrait-live.test.js: TASK 819, the desktop check (no chevron) and the phone held upright, 390x844, real touch (TASK 1088: one file per
// orientation): tests/helpers/chevron-819-live.js chevronPhase (the checks: that file's header).
import { chevronPhase } from './helpers/chevron-819-live.js';

await chevronPhase(['desktop', '390x844']);
