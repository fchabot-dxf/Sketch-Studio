// tests/shortcuts-747-bc-live.test.js: TASK 747 parts B (one setting for all four apps) and C (phone 390, touch) (TASK 1088: one file per part group):
// tests/helpers/shortcuts-747-live.js shortcutsChangePhase (the checks: that file's header). Screenshots: .evidence/747.
import { shortcutsChangePhase } from './helpers/shortcuts-747-live.js';

await shortcutsChangePhase(['B', 'C']);
process.exit(0);
