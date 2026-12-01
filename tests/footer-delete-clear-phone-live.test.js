// tests/footer-delete-clear-phone-live.test.js: TASK 619, phone portrait 390 x 844 (touch), all four hosts (TASK 1088: one file per part): tests/helpers/footer-delete-clear-live.js
// footerDeleteClearPhase (the checks: that file's header).
import { footerDeleteClearPhase } from './helpers/footer-delete-clear-live.js';

await footerDeleteClearPhase('phone', ['studio', 'shaper', 'penplotter', 'trace']);
