// tests/document-tabs-browser-737-phone-studio-shaper-live.test.js — TASK 737, under a finger (390 x 844), sketchstudio, shaper (TASK 1088: one file per mode and pair of apps): every
// stage of these apps through tests/helpers/document-tabs-browser-737-live.js tabsBrowserPhase (the checks: that file's header). EVIDENCE_DIR=<dir> saves the strip screenshots.
import { tabsBrowserPhase } from './helpers/document-tabs-browser-737-live.js';

await tabsBrowserPhase('phone', ['sketchstudio', 'shaper']);
