import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';

(async function main() {
  const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'Assertion failed'); };

  // The project config is read from the cwd of the process that imports solver-config: the child runs in OWN temp dir, never the repo root's file, which a
  // test running in parallel (tests/settings-manager.test.js) also wrote and deleted (BUG-907).
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-settings-project-'));
  const TEST_P = path.join(TMP, 'sketch-studio.config.json');

  // Write a project config that overrides snap magnetism and grid magnetism
  const cfg = { SNAP_MAGNETISM: 42, GRID_MAGNETISM: 15, SNAP_RADIUS: 99 };
  fs.writeFileSync(TEST_P, JSON.stringify(cfg), 'utf8');

  // Spawn a node process to import solver-config fresh (ESM import) and print values
  const solverPath = path.resolve(process.cwd(), 'packages', 'core', 'solver-config.js').replace(/\\/g, '/');
  const script = `import('file://${solverPath}').then(m => console.log(JSON.stringify(m.SolverConfig))).catch(e => { console.error('IMPORT_ERR', e); process.exit(2); });`;

  const cmd = `"${process.execPath}" -e "${script.replace(/"/g, '\\"')}"`;
  const out = execSync(cmd, { encoding: 'utf8', cwd: TMP });
  const json = JSON.parse(out.trim());

  try {
    assert(json.SNAP_MAGNETISM === 42, 'SNAP_MAGNETISM should be overridden by project config');
    assert(json.GRID_MAGNETISM === 15, 'GRID_MAGNETISM should be overridden by project config');
    assert(json.SNAP_RADIUS === 99, 'SNAP_RADIUS should be overridden by project config');
    console.log('settings-project-config tests passed ✅');
  } finally {
    // Cleanup
    fs.rmSync(TMP, { recursive: true, force: true });
  }

})().catch(e => { console.error('settings-project-config tests failed ❌', e); process.exit(1); });