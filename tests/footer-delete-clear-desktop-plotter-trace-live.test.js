// tests/footer-delete-clear-desktop-plotter-trace-live.test.js: TASK 619, desktop 1440 x 900, penplotter, trace (TASK 1088: one file per part and pair of hosts):
// tests/helpers/footer-delete-clear-live.js footerDeleteClearPhase (the checks: that file's header).
import { footerDeleteClearPhase } from './helpers/footer-delete-clear-live.js';

await footerDeleteClearPhase('desktop', ['penplotter', 'trace']);
