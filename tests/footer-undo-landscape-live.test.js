// tests/footer-undo-landscape-live.test.js: TASK 618, phone landscape 844x390 and 780x360, all four hosts (TASK 1088: one file per layout group): tests/helpers/footer-undo-live.js footerUndoPhase
// (the checks: that file's header). Screenshots: .evidence/618.
import { footerUndoPhase } from './helpers/footer-undo-live.js';

await footerUndoPhase({ layouts: ['landscape844', 'landscape780'] });
