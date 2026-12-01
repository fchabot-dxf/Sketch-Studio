// tests/files-1027-desktop-f03-live.test.js — TASK 1027, desktop 1280x800, BUG-306 (F-03 / F-32): an opened file survives a reload and shows in Shaper (TASK 1088: one file per
// mode and part): tests/helpers/files-1027-live.js files1027Phase (the checks: that file's header). Run: node tests/files-1027-desktop-f03-live.test.js
import { files1027Phase } from './helpers/files-1027-live.js';

await files1027Phase(false, 'f03');
