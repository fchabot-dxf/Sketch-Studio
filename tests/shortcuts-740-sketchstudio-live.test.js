// tests/shortcuts-740-sketchstudio-live.test.js: TASK 740 in SketchStudio's page (TASK 1088: one file per host): A-F of tests/helpers/shortcuts-740-live.js (the checks: that file's header).
import { shortcutsPhase } from './helpers/shortcuts-740-live.js';

await shortcutsPhase('sketchstudio');
process.exit(0);
