// tests/bit-copy-1085-desktop-live.test.js — TASK 1085 (BUG-730) in the real Shaper page, the DESKTOP 1280 x 800, a real mouse (TASK 1088: one file per phase):
// tests/helpers/bit-copy-1085-live.js bitCopyPhase (the checks: that file's header).
import { bitCopyPhase } from './helpers/bit-copy-1085-live.js';

await bitCopyPhase(false);
