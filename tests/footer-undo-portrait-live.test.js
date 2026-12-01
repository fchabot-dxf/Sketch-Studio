// tests/footer-undo-portrait-live.test.js: TASK 618, phone portrait 390 and 360, all four hosts (TASK 1088: one file per layout group): tests/helpers/footer-undo-live.js footerUndoPhase
// (the checks: that file's header). Screenshots: .evidence/618.
import { footerUndoPhase } from './helpers/footer-undo-live.js';

await footerUndoPhase({ layouts: ['portrait390', 'portrait360'] });
