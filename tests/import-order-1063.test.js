// tests/import-order-1063.test.js - TASK 1063 GUARD: every module of packages/core (and packages/core/solver) loads FIRST on its own, in a fresh Node.
// An import cycle through #core/constraint-registry.js (whose index reads each entry at load) fails here: the first cut of batch 2e read the
// registry from #core/parameters.js while #core/offset.js (an entry) imported parameters.js, and a process that loaded offset.js first died with
// "ReferenceError: Cannot access 'OFFSET_TYPE' before initialization" (tests/delete.test.js and six more). Each module is imported in a child
// process (a shared process would have loaded the cycle's other members already); offset.js and pattern.js, the entries that import the most,
// are checked by name too. TASK 1066 (the patterns' values moved into their entries): #core/pattern-values.js now READS the registry (no entry
// imports it) and #core/dimension-names.js, the naming leaf the entries import, imports nothing: both checked by name.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = ['packages/core', 'packages/core/solver'];
const files = dirs.flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')).map((f) => `${d}/${f}`));
assert.ok(files.includes('packages/core/offset.js') && files.includes('packages/core/pattern.js') && files.includes('packages/core/constraint-registry.js'), 'the entries and the index are among the modules');

const loadAlone = (rel) => new Promise((resolve) => {
  const url = pathToFileURL(path.join(ROOT, rel)).href;
  execFile(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)});`], { cwd: ROOT, timeout: 60000 }, (err, stdout, stderr) => {
    resolve({ rel, ok: !err, why: err ? String(stderr || err.message).split('\n').find((l) => /Error/.test(l)) || String(err.message) : '' });
  });
});
const results = [];
const queue = [...files];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) results.push(await loadAlone(queue.shift())); }));
const failed = results.filter((r) => !r.ok);
assert.deepStrictEqual(failed.map((r) => `${r.rel}: ${r.why}`), [], 'every core module loads first on its own (no import cycle through the registry)');
assert.ok(results.find((r) => r.rel === 'packages/core/offset.js').ok, 'offset first: ok');
for (const rel of ['packages/core/pattern.js', 'packages/core/pattern-values.js', 'packages/core/dimension-names.js', 'packages/core/parameters.js'])
  assert.ok(results.find((r) => r.rel === rel).ok, `${rel} first: ok`);
console.log(`import-order-1063: ${results.length} core modules each load first on its own (offset first: ok, pattern first: ok; TASK 1066: pattern-values first: ok, dimension-names first: ok, parameters first: ok)`);
