// tests/export-sim-801-live.test.js — TASK 801: the Export step's SIMULATION in the real Shaper page, rows 1-6 (desktop 1280 x 800 mouse; `node <this> phone` =
// 390 x 844 touch): tests/helpers/export-sim-801-live.js exportSimPhase (the checks: that file's header). TASK 1088: row 7 (reduced motion) is
// tests/export-sim-801-reduced-motion-live.test.js. Screenshots: .evidence/801/.
import { exportSimPhase } from './helpers/export-sim-801-live.js';

await exportSimPhase('main');
