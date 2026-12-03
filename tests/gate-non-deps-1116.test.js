// tests/gate-non-deps-1116.test.js (TASK 1116): the merge tier's DECLARED_NON_DEPS. packages/core/origin-rules.js names test files, apps/shaper/src/shaper.js and
// samples as the EVIDENCE of its rules (data, never loaded); gate.cjs must not follow those quoted paths, or every file that imports origin-rules.js appears to pull
// in the four apps. A real import of origin-rules.js is still followed, and a quoted path in any OTHER file is still a dependency.
// Runs the REAL scripts/gate.cjs (--tier merge --plan) in a throwaway git repo, so no browser is started.
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the fixture tests import the launcher; spelled in pieces so THIS file is not itself read as a live test
const LAUNCH = ['import { launchBrowser } fr', "om './helpers/cdp-browser.js';\nawait launchBrowser();\n"].join('');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-1116-'));
const put = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const git = (...args) => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' }); assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };

try {
  put('scripts/gate.cjs', fs.readFileSync(path.join(REPO_ROOT, 'scripts/gate.cjs'), 'utf8'));
  put('tests/helpers/cdp-browser.js', 'export function launchBrowser() {}\n');
  // the shape of the real chain: a live test -> a core module -> origin-rules.js, whose evidence strings name a test, the Shaper source and a sample
  put('packages/core/origin-rules.js', "import { d } from './path-d.js';\nexport const RULES = [{ evidence: { file: 'tests/evidence-node.test.js' } }, { evidence: { file: 'apps/shaper/src/shaper.js' } }, { evidence: { file: 'apps/shaper/samples/s.svg' } }, d];\n");
  put('packages/core/path-d.js', 'export const d = 1;\n');
  put('packages/core/document.js', "import { RULES } from './origin-rules.js';\nexport const doc = RULES;\n");
  put('tests/evidence-node.test.js', 'export const e = 1;\n');
  put('tests/helpers/uses-app.js', "export const app = '../apps/shaper/src/shaper.js';\n");
  put('apps/shaper/src/shaper.js', 'export const shaper = 1;\n');
  put('apps/shaper/samples/s.svg', '<svg/>\n');
  put('tests/fx-core-live.test.js', LAUNCH + "import { doc } from '../packages/core/document.js';\n");
  put('tests/fx-names-shaper-live.test.js', LAUNCH + "const f = 'apps/shaper/src/shaper.js'; // another file naming it: still a dependency\n");
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  git('add', '-A'); git('commit', '-qm', 'base'); const base = git('rev-parse', 'HEAD');

  const picked = (changedFile) => {
    fs.appendFileSync(path.join(root, changedFile), changedFile.endsWith('.svg') ? '<!-- changed -->\n' : '// changed\n');
    git('commit', '-qam', `change ${changedFile}`);
    const r = spawnSync(process.execPath, ['scripts/gate.cjs', '--tier', 'merge', '--plan', '--base', base, '--head', 'HEAD'], { cwd: root, encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    git('reset', '-q', '--hard', base);
    return r.stdout.split(/\r?\n/).filter(l => l.includes('PICKED')).map(l => l.trim().split(/\s+/)[1]).sort();
  };

  assert.deepStrictEqual(picked('apps/shaper/src/shaper.js'), ['tests/fx-names-shaper-live.test.js'],
    'shaper.js is only EVIDENCE of origin-rules.js: a test reaching origin-rules.js is not picked by it; a test quoting it itself is');
  assert.deepStrictEqual(picked('apps/shaper/samples/s.svg'), [], 'a sample named as evidence is not a dependency');
  assert.deepStrictEqual(picked('tests/evidence-node.test.js'), [], 'an evidence test file is not a dependency');
  assert.deepStrictEqual(picked('packages/core/origin-rules.js'), ['tests/fx-core-live.test.js'], 'origin-rules.js itself still picks the test that imports it');
  assert.deepStrictEqual(picked('packages/core/path-d.js'), ['tests/fx-core-live.test.js'], 'a REAL import of origin-rules.js is still followed');
  console.log('gate-non-deps-1116: ok (evidence strings not followed, real imports and other files\' quotes still are)');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
