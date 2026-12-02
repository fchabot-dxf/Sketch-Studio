// tests/opbar-s3-desktop-live.test.js — TASK S3 in the real Shaper page, desktop 1280 x 800, a real mouse (TASK 1088: one file per layout): tests/helpers/opbar-s3-live.js
// opbarPhase (the checks: that file's header). Screenshots to .evidence/S3/.
import { opbarPhase } from './helpers/opbar-s3-live.js';

await opbarPhase('desktop');
