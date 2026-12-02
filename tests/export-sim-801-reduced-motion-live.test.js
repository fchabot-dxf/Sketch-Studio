// tests/export-sim-801-reduced-motion-live.test.js — TASK 801 row 7 (TASK 1088: its own file): reduced motion, desktop 1280 x 800: no auto-play, Preview all goes
// straight to its end, the scrubber and the steps still work. tests/helpers/export-sim-801-live.js exportSimPhase (the checks: that file's header).
import { exportSimPhase } from './helpers/export-sim-801-live.js';

await exportSimPhase('reduced');
