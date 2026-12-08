// tests/cards-mesh-ok-1153-node.test.js — TASK 1153 PART 6 (owner: "Ok should close the card"): the Mesh card's OK (TASK 1126's apply: the pending change sliced once) FOLDS the card;
// a REFUSED OK (the slice fails: the part raised clear out of the board) keeps it open, its change still pending. On the Shaper node page (tests/helpers/node-app.js), the block
// mesh opened (tests/helpers/stl-mesh.js): the card open; Z typed 100 (the part raised by more than its height), OK: refused (the notice says why), the card still open, pending;
// Z 2, OK: sliced (Z 2 stored), the card folded (data-open false, its body hidden), nothing pending. Fails on main (c7d626f3): the card stayed open after the OK.
import assert from 'node:assert/strict';
import { open } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import * as M from './helpers/stl-mesh.js';
import { getStlSource } from '../apps/shaper/src/stl-source.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
const app = await open({ host: 'shaper' });
try {
  const q = (s) => app.document.querySelector(s);
  eq(app.stl.openFile(M.binaryStl(M.blockPocketHole()), 'block.stl').ok, true, 'setup: the block opened');
  app.modes.showMode('prepare');
  const cardEl = () => q('#prepare-panel .stl-card');
  const state = () => ({ open: cardEl().dataset.open, body: !cardEl().querySelector('.stl-body').hidden, pending: Boolean(app.stl.pending()) });
  const typeZ = (v) => { const i = cardEl().querySelector('.stl-z .cut-num'); i.value = v; i.dispatchEvent(new app.window.Event('change')); };
  eq(state(), { open: 'true', body: true, pending: false }, 'the Mesh card open (a wide screen)');
  typeZ('100');
  eq(state().pending, true, 'Z 100 typed: a pending change');
  app.press(cardEl().querySelector('.stl-ok'));
  eq([state(), getStlSource().zMm], [{ open: 'true', body: true, pending: true }, 0], 'a refused OK (raised clear of the board): the card stays open, the change still pending, the part as it was');
  typeZ('2');
  app.press(cardEl().querySelector('.stl-ok'));
  eq([state(), getStlSource().zMm], [{ open: 'false', body: false, pending: false }, 2], 'OK: sliced (Z 2), the card FOLDED, nothing pending');
  app.press(cardEl().querySelector('.stl-head'));
  eq(state(), { open: 'true', body: true, pending: false }, 'its title unfolds it again');
} finally { await app.close(); }
console.log(`cards-mesh-ok-1153-node: ${checks} checks passed`);
