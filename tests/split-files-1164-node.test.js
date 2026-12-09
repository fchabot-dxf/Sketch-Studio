// tests/split-files-1164-node.test.js — TASK 1164: simple Split into files row ("One file every ___ mm/in") + collapsible depth-group sub-rows with per-group ticks and tap-to-filter.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { binaryStl } from './helpers/stl-mesh.js';
import { reliefTerrain } from './fixtures/relief-terrain-889.js';
import { getSelections } from '../apps/shaper/src/selection-list.js';
import { storeOps, opById } from '../apps/shaper/src/operations-store.js';
import { describeOperations } from '../apps/shaper/src/operations.js';
import { captureShaperDoc, applyShaperDoc } from '../apps/shaper/src/shaper-doc.js';
import { exportFileOf, namedFiles, exportFileName } from '../apps/shaper/src/export-payload.js';
import { planReliefItems } from '../apps/shaper/src/cut-plan.js';
import { addOnRelief } from './relief-op-1078.js';
import { pickOpen } from './bits-1111.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

const app = await open({ host: 'shaper' });
try {
  const doc = app.document, st = app.state;
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(binaryStl(reliefTerrain()), 'relief.stl');
  ok(res.ok, 'relief inserted');
  const part = getSelections().find((x) => x.kind === 'stl'), key = part.cutKeys[0];
  addOnRelief(app, 'roughing', key);
  app.prepare.ok();
  app.prepare.view().setSelection([{ kind: key.slice(0, key.indexOf(':')), id: key.slice(key.indexOf(':') + 1) }]);
  app.prepare.addOperation('contour'); pickOpen(app);
  app.prepare.ok();

  const contour = storeOps()[1];
  app.prepare.edit(contour.id);
  const splitInput = doc.querySelector('#prepare-panel .cut-split-depth');
  ok(splitInput && splitInput.placeholder === 'one file', 'One file every row present on relief Contour (empty = one file)');
  splitInput.value = '10';
  splitInput.dispatchEvent(new app.window.Event('change'));
  app.prepare.ok();

  eq([opById(contour.id).settings.splitFiles, opById(contour.id).settings.splitDepth], ['depth', 10], 'typing 10 sets splitFiles=depth, splitDepth=10');

  const ops = describeOperations(st);
  const cOp = ops.find((o) => o.id === contour.id);
  ok(Array.isArray(cOp.chunks) && cOp.chunks.length === 3, `Contour has 3 depth chunks (got ${cOp.chunks && cOp.chunks.length})`);
  eq(cOp.chunks.map((c) => c.label), ['0-10 mm', '10-20 mm', '20-30 mm'], 'chunk labels');
  ok(cOp.chunks.every((c) => c.passCount > 0 && c.on === true), 'every chunk has passes and starts ticked');

  // Collapsed by default in opList
  eq(doc.querySelectorAll('#prepare-ops .ops-sublist').length, 0, 'sub-list collapsed by default');
  const expandBtn = doc.querySelector(`#prepare-ops .ops-row[data-id="${contour.id}"] .ops-expand`);
  ok(expandBtn && expandBtn.getAttribute('aria-expanded') === 'false', 'expand button present and collapsed');
  app.press(expandBtn);
  const subRows = [...doc.querySelectorAll(`#prepare-ops .ops-sublist[data-op-id="${contour.id}"] .ops-chunk-row`)];
  eq(subRows.length, 3, 'expanding shows 3 depth-group sub-rows');

  // Tapping a group filters Prepare canvas & planReliefItems
  const fullReliefCount = planReliefItems(st, { ticked: true }).filter((i) => i.opId === contour.id).length;
  app.press(subRows[2].querySelector('.ops-chunk-pick')); // 20-30 mm (only 1 pass)
  ok(subRows[2].classList.contains('is-selected') || doc.querySelector(`#prepare-ops .ops-chunk-row[data-chunk="${cOp.chunks[2].key}"]`).classList.contains('is-selected'), 'tapped sub-row is selected');
  const singleReliefCount = planReliefItems(st, { ticked: true, viewChunk: app.prepare.rowChunk() }).filter((i) => i.opId === contour.id).length;
  eq(singleReliefCount, cOp.chunks[2].passCount, 'tapped sub-row filters Simulation relief items to that group');
  ok(singleReliefCount < fullReliefCount, 'filtered count is strictly smaller than full count');

  // Unticking a group's checkbox is one undo step, excludes it from export files & SVG & views, and persists across save/restore
  const h0 = st.history.length;
  const tickInput = doc.querySelector(`#prepare-ops .ops-chunk-row[data-chunk="${cOp.chunks[1].key}"] .ops-tick input`);
  tickInput.checked = false;
  tickInput.dispatchEvent(new app.window.Event('change'));
  eq(st.history.length, h0 + 1, 'unticking a depth group is ONE undo step');
  eq(opById(contour.id).offChunks, [cOp.chunks[1].key], 'offChunks stores unticked key');

  const ex = exportFileOf(st);
  const names = namedFiles(ex.files, exportFileName('banc')).map((f) => f.name);
  eq(names, ['banc - Contour 2 (0-10 mm).svg', 'banc - Contour 2 (20-30 mm).svg'], 'unticked 10-20 mm file is excluded from export');
  const filteredRelief = planReliefItems(st, { ticked: true }).filter((i) => i.opId === contour.id).length;
  eq(filteredRelief, cOp.chunks[0].passCount + cOp.chunks[2].passCount, 'unticked chunk excluded from planReliefItems');

  // Persist & restore
  const saved = captureShaperDoc();
  applyShaperDoc(JSON.parse(JSON.stringify(saved)), st);
  app.prepare.afterRestore();
  eq(opById(contour.id).offChunks, [cOp.chunks[1].key], 'offChunks persists across save/restore');

  // Undo brings the tick back
  app.undo();
  eq(opById(contour.id).offChunks, undefined, 'undo restores depth-group tick');
  eq(namedFiles(exportFileOf(st).files, exportFileName('banc')).length, 3, 'undo restores all 3 exported files');

  // Emptying One file every turns Split into files off
  app.prepare.edit(contour.id);
  const splitInput2 = doc.querySelector('#prepare-panel .cut-split-depth');
  splitInput2.value = '';
  splitInput2.dispatchEvent(new app.window.Event('change'));
  app.prepare.ok();
  eq(opById(contour.id).settings.splitFiles, 'off', 'emptying field turns split off');
  eq(describeOperations(st).find((o) => o.id === contour.id).chunks, undefined, 'chunks disappear when split turned off');
} finally {
  app.close();
}
console.log(`split-files-1164-node: ${checks} checks passed`);
process.exit(0);
