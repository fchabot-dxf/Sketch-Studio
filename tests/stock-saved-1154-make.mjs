// tests/stock-saved-1154-make.mjs — TASK 1154: writes tests/fixtures/stock-1154-saved.json: the saved design's files (tests/stock-saved-1154.js) as the app of the tree it runs
// in exports them. Run on origin/main 202e9b1d (the old rows still there) to make the fixture: node tests/stock-saved-1154-make.mjs (remade in round 2 on an archive of 202e9b1d with the two drawn-shape Contours added)
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { buildSavedDesign, exportsOf } from './stock-saved-1154.js';
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
try {
  buildSavedDesign(app);
  const out = exportsOf(app);
  fs.writeFileSync(new URL('./fixtures/stock-1154-saved.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log(`main ${out.main.length} bytes, ${out.files.length} split files`);
} finally { await app.close(); }
