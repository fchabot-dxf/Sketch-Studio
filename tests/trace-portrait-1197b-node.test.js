// tests/trace-portrait-1197b-node.test.js — TASK 1197b: Trace's phone-upright layout (previews full width on top,
// scrollable settings sidebar below) keys off ONE declared media query, #ui/app-header.js HEADER_NARROW_QUERY.
// Static CSS cannot interpolate the JS constant, so this test fails if main.css drifts from HEADER_NARROW_QUERY
// (precedent: tests/short-viewport-node.test.js). It also pins that index.html keeps .tr-sidebar before .tr-preview.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADER_NARROW_QUERY } from '../packages/ui/app-header.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

assert.strictEqual(HEADER_NARROW_QUERY, '(max-width: 640px)');

const css = read('apps/trace/styles/main.css');
const narrowQueries = [...css.matchAll(/@media\s+([^{]*max-width[^{]*)\{/g)].map((m) => m[1].trim());
assert.deepStrictEqual(
  narrowQueries,
  [HEADER_NARROW_QUERY],
  'apps/trace/styles/main.css spells the declared HEADER_NARROW_QUERY once: ' + JSON.stringify(narrowQueries)
);
assert.ok(
  css.includes('HEADER_NARROW_QUERY'),
  'apps/trace/styles/main.css comments HEADER_NARROW_QUERY as the source of its phone-upright @media block'
);

const html = read('apps/trace/index.html');
const sidebarIdx = html.indexOf('class="tr-sidebar"');
const previewIdx = html.indexOf('class="tr-preview"');
assert.ok(sidebarIdx > 0 && previewIdx > sidebarIdx, 'apps/trace/index.html keeps .tr-sidebar before .tr-preview (CSS order places previews first)');

console.log('trace-portrait-1197b-node: ok (query: ' + HEADER_NARROW_QUERY + ')');
