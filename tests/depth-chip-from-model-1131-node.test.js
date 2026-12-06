// tests/depth-chip-from-model-1131-node.test.js — TASK 1131 (owner 2026-12-06, a relief inserted on his phone: the Roughing's depth chip on Prepare's canvas read "↓ unset", read
// as "something is not set"): a Roughing whose Depth is From model has its chip say what the card's empty Depth field says, in the ONE label (param-hints.js
// depthFromModel); a typed Depth: the chip says that depth. The STL is BUILT IN THE TEST (tests/helpers/stl-mesh.js: a dome), INSERTED into an inch design (no source
// depth: the case that read "unset"). Fails on main: the chip read "↓ unset".
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { addOnRelief, reliefParts } from './relief-op-1078.js';
import { hintLabel } from '../apps/shaper/src/param-hints.js';
import { opById } from '../apps/shaper/src/operations-store.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'in', { persist: false });
const app = await open({ host: 'shaper' });
try {
  app.modes.showMode('prepare');
  const res = app.stl.insertFile(M.binaryStl(M.dome(20, 16, 48)), 'dome.stl');
  eq(res.ok, true, 'setup: the dome inserted');
  const rough = addOnRelief(app);
  const key = reliefParts().at(-1), i = key.indexOf(':');
  const pv = app.prepare.view();
  const chips = () => [...app.document.querySelectorAll('#prepare-canvas .sk-chip-text')].map((t) => t.textContent);
  const select = () => { app.prepare.ok(); pv.setSelection([{ kind: key.slice(0, i), id: key.slice(i + 1) }]); pv.refreshLook(); };
  eq(hintLabel('depthFromModel'), 'From model', 'the declared words');
  select();
  eq(chips(), ['↓ 0.787 in'], 'From model with the part depth known (the dome, 20 mm): the chip says that depth (as before)');
  // a Roughing made EMPTY (nothing selected: its Depth has no model to read, stored 'unset') and the part put in it: From model all the same (the derivation cuts to the
  // part's own depth), the card shows its Depth field empty, "From model": the chip said "↓ unset"
  app.prepare.edit(rough.id);
  pv.setOpField('cutDepth', 'unset');
  app.prepare.ok();
  eq(opById(rough.id).settings.cutDepth, 'unset', 'setup: the Roughing Depth stored unset');
  select();
  eq(chips(), ['↓ From model'], 'a Roughing whose Depth reads no value: the chip says From model (it said "↓ unset")');
  // the card's Depth field, the operation open: empty, its placeholder the same words
  app.prepare.edit(rough.id);
  const depth = app.document.querySelector('#prepare-panel .cut-depth');
  eq([depth.value, depth.placeholder.startsWith(hintLabel('depthFromModel'))], ['', true], 'the card\'s Depth field: empty, "From model" (the same label): ' + depth.placeholder);
  // a typed Depth: the chip says it (as before)
  pv.setOpField('cutDepth', 12.7);
  select();
  eq(chips(), ['↓ 0.5 in'], 'a typed Depth (12.7 mm): the chip says it, in the document unit');
} finally { await app.close(); }
console.log(`depth-chip-from-model-1131-node: ${checks} checks passed`);
