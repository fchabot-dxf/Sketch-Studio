// tests/cards-saved-1153-make.mjs — TASK 1153: writes tests/fixtures/cards-1153-saved.json: the saved design's files (tests/cards-saved-1153.js) as the app of the tree it runs
// in exports them. Run on origin/main (the cards' rows still there: made on c7d626f3, remade on b0aa521c, task 1143) to make the fixture: node tests/cards-saved-1153-make.mjs
import fs from 'node:fs';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { buildSavedDesign, exportsOf } from './cards-saved-1153.js';
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
try {
  buildSavedDesign(app);
  const out = exportsOf(app);
  fs.writeFileSync(new URL('./fixtures/cards-1153-saved.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log(`main ${out.main.length} bytes, ${out.files.length} split files`);
} finally { await app.close(); }
