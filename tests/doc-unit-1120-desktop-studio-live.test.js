// tests/doc-unit-1120-desktop-studio-live.test.js — TASK 1120 (BUG-909): a design carries its unit; the desktop, sketchstudio (tests/helpers/doc-unit-1120-live.js).
// Run: node tests/doc-unit-1120-desktop-studio-live.test.js
import { docUnitPhase } from './helpers/doc-unit-1120-live.js';

await docUnitPhase({ app: 'sketchstudio', phone: false });
console.log('doc-unit-1120 desktop sketchstudio: ok');
