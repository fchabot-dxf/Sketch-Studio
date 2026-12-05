// tests/doc-unit-1120-desktop-shaper-live.test.js — TASK 1120 (BUG-909): a design carries its unit; the desktop, shaper (tests/helpers/doc-unit-1120-live.js).
// Run: node tests/doc-unit-1120-desktop-shaper-live.test.js
import { docUnitPhase } from './helpers/doc-unit-1120-live.js';

await docUnitPhase({ app: 'shaper', phone: false });
console.log('doc-unit-1120 desktop shaper: ok');
