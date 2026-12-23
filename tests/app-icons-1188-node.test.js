// tests/app-icons-1188-node.test.js — TASK 1188: verifies the vendored fred-assets icon backup, single createIcons() instance,
// hermetic no-network fetch blocking in Node, and every declared ribbon / construction / Shaper card-tab library icon name.
import { blockedFetches } from './helpers/no-network.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_URL } from '../packages/ui/vendor/icon-loader/icon-loader.js';
import { ICON_BACKUP } from '../packages/ui/vendor/icon-loader/icon-backup.js';
import { appIcons } from '#ui/app-icons.js';
import { RIBBON_TOOLS } from '#ui/tool-ribbon.js';
import { TAB_ICON_NAMES, tabIconSvg } from '../apps/shaper/src/shaper.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_29 = [
  'sketch-select', 'sketch-construction', 'sketch-rect-2pt', 'sketch-rect-center', 'sketch-rect-3pt',
  'sketch-slot-c2c', 'sketch-slot-overall', 'sketch-slot-center', 'sketch-slot-arc3', 'sketch-slot-arccenter',
  'sketch-arc-3pt', 'sketch-arc-cse', 'sketch-bezier', 'sketch-mirror', 'sketch-dim',
  'sketch-trim', 'sketch-break', 'sketch-close-path', 'sketch-fillet',
  'sketch-circular-pattern', 'sketch-rectangular-pattern', 'sketch-offset',
  'sketch-combine', 'sketch-uncombine',
  'cnc-tool', 'cnc-geometry', 'cnc-heights', 'cnc-passes', 'cnc-supports',
].sort();

// 1. No-network wrapper caught app-icons.js's library fetch and rejected it immediately; backup markup returned
await appIcons.ready;
assert.ok(blockedFetches.includes(LIBRARY_URL), `no-network.js blocked library fetch (${LIBRARY_URL}); saw ${JSON.stringify(blockedFetches)}`);
await assert.rejects(() => globalThis.fetch('https://example.invalid/test'), TypeError, 'no-network.js rejects remote http(s) URLs with TypeError');

const trimBackupBody = ICON_BACKUP['sketch-trim'].replace(/^<svg[^>]*>|<\/svg>$/g, '');
const trimRendered = appIcons.svg('sketch-trim');
assert.ok(trimRendered.includes('data-lib-icon="sketch-trim"'), 'svg("sketch-trim") carries data-lib-icon');
assert.ok(trimRendered.includes('viewBox="0 0 24 24"'), 'svg("sketch-trim") keeps backup viewBox');
assert.ok(trimRendered.includes(trimBackupBody), 'svg("sketch-trim") returns the backup markup');

// 2. Backup holds exactly the 29 declared names
const backupNames = Object.keys(ICON_BACKUP).sort();
assert.deepEqual(backupNames, EXPECTED_29, 'ICON_BACKUP holds exactly the 29 in-scope names');
assert.equal(backupNames.length, 29, '29 backup icons');

// 3. Every lib field in tool-ribbon.js (tools + variants), design-browser.js construction, and Shaper card tabs is in backup
const ribbonLibs = new Set();
for (const t of RIBBON_TOOLS) {
  if (t.lib) ribbonLibs.add(t.lib);
  if (t.variants) for (const v of t.variants) if (v.lib) ribbonLibs.add(v.lib);
}
for (const name of ribbonLibs) assert.ok(Object.hasOwn(ICON_BACKUP, name), `ribbon lib "${name}" is in ICON_BACKUP`);
assert.equal(ribbonLibs.size, 23, `23 ribbon lib names declared in tool-ribbon.js (got ${ribbonLibs.size})`);

const browserSrc = fs.readFileSync(path.join(ROOT, 'packages/ui/design-browser.js'), 'utf8');
assert.ok(browserSrc.includes("appIcons.svg('sketch-construction')"), 'design-browser.js uses sketch-construction from appIcons');

const tabLibs = new Set(TAB_ICON_NAMES.map((n) => `cnc-${n}`));
for (const n of TAB_ICON_NAMES) {
  const lib = `cnc-${n}`;
  assert.ok(Object.hasOwn(ICON_BACKUP, lib), `card tab icon "${lib}" is in ICON_BACKUP`);
  const svg = tabIconSvg(n);
  assert.ok(svg.includes(`data-lib-icon="${lib}"`) && svg.includes('class="cut-tab-svg"'), `tabIconSvg("${n}") renders ${lib} with cut-tab-svg class`);
}

const usedAll = [...new Set([...ribbonLibs, 'sketch-construction', ...tabLibs])].sort();
assert.deepEqual(usedAll, EXPECTED_29, 'every one of the 29 backup icons is wired in ribbon / design-browser / card tabs');

// 4. packages/ui/app-icons.js is the ONLY createIcons( call outside packages/ui/vendor/
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || full.replace(/\\/g, '/').endsWith('/packages/ui/vendor')) continue;
      walk(full, out);
    } else if (/\.(js|mjs|cjs|html)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}
const callers = [];
for (const rootDir of ['apps', 'packages']) {
  for (const file of walk(path.join(ROOT, rootDir))) {
    const text = fs.readFileSync(file, 'utf8');
    if (/\bcreateIcons\s*\(/.test(text)) callers.push(path.relative(ROOT, file).replace(/\\/g, '/'));
  }
}
assert.deepEqual(callers, ['packages/ui/app-icons.js'], `app-icons.js is the only createIcons( call outside vendor: ${JSON.stringify(callers)}`);

const appIconsSrc = fs.readFileSync(path.join(ROOT, 'packages/ui/app-icons.js'), 'utf8');
assert.ok(!/\burl\s*:/.test(appIconsSrc), 'app-icons.js passes no url option');
assert.ok(!/process\.env|NODE_ENV/.test(appIconsSrc), 'app-icons.js has no env check');

console.log(`app-icons-1188-node: ok (${backupNames.length} icons, 1 createIcons() caller, library fetch blocked in Node)`);
