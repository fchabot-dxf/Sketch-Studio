// tests/shortcuts-727-desktop-live.test.js: TASK 727, all four apps on the desktop 1280 (A, B, C, the drawer gear) (TASK 1088: one file per part): tests/helpers/shortcuts-727-live.js shortcutsListPhase
// (the checks: that file's header).
import { shortcutsListPhase } from './helpers/shortcuts-727-live.js';

await shortcutsListPhase('desktop');
process.exit(0);
