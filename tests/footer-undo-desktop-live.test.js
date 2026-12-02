// tests/footer-undo-desktop-live.test.js: TASK 618, the desktop, all four hosts (TASK 1088: one file per layout group): tests/helpers/footer-undo-live.js footerUndoPhase
// (the checks: that file's header). Screenshots: .evidence/618.
import { footerUndoPhase } from './helpers/footer-undo-live.js';

await footerUndoPhase({ desktop: true });
