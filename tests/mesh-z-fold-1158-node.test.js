// tests/mesh-z-fold-1158-node.test.js — TASK 1158 (owner, phone: "If I change the Z offset in the Mesh card it won't let me change something else: it will 'press OK' after one press of Z").
// CAUSE: the card's Cancel / OK bar (.stl-apply) was `hidden` until a change was pending, and sticky at the card body's bottom: the first press of the Z + made it appear
// where the finger was, and a phone's tap is hit-tested AFTER the pointerdown's layout change, so the click landed on OK (tests/mesh-z-fold-1158-live.test.js: pointerdown and
// pointerup on BUTTON.cut-step, click on BUTTON.stl-ok at the same point). FIX: the bar is always laid out (stl-card.js refresh: data-pending, OK lit only while pending; index.html:
// the line's room kept), so a change moves nothing under the finger; ONLY the OK button folds the card (TASK 1153).
// Here (the Shaper node page, the block mesh): the bar has no `hidden` idle or pending (fails on main: it was hidden idle), OK lit only while pending; the Z + pressed twice, the Width +
// pressed: the card stays open, all pending, nothing sliced; OK: ONE slice, ONE undo step, the card folds; Cancel after a Z change: Z back, nothing sliced; a refused OK keeps it open;
// an OK pressed with nothing pending does nothing (no fold, no undo step).
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  const st = app.state;
  const cardEl = () => q('#prepare-panel .stl-card');
  const bar = () => cardEl().querySelector('.stl-apply');
  const view = () => ({ open: cardEl().dataset.open, barHidden: bar().hidden, pending: bar().dataset.pending, lit: cardEl().querySelector('.stl-ok').classList.contains('is-lit'), z: cardEl().querySelector('.stl-z .cut-num').value, srcZ: getStlSource().zMm });
  const zPlus = () => app.press(cardEl().querySelector('.stl-z .cut-step[data-d="1"]'));
  const wPlus = () => app.press(cardEl().querySelector('.stl-dim[data-axis="x"] .cut-step[data-d="1"]'));
  eq(view(), { open: 'true', barHidden: false, pending: 'false', lit: false, z: '0', srcZ: 0 }, 'idle: the Cancel / OK bar is laid out (not hidden), OK not lit');
  const w0 = cardEl().querySelector('.stl-dim[data-axis="x"] .cut-num').value, steps0 = st.history.length, scale0 = JSON.stringify(getStlSource().scale);

  zPlus();
  eq(view(), { open: 'true', barHidden: false, pending: 'true', lit: true, z: '1', srcZ: 0 }, 'Z + once: the card stays open, 1 pending, OK lit, the bar never moved in or out, nothing sliced');
  zPlus();
  eq(view(), { open: 'true', barHidden: false, pending: 'true', lit: true, z: '2', srcZ: 0 }, 'Z + twice: still open, 2 pending');
  wPlus();
  const w1 = cardEl().querySelector('.stl-dim[data-axis="x"] .cut-num').value;
  eq([view().open, view().z, view().srcZ, w1 !== w0, JSON.stringify(getStlSource().scale), st.history.length], ['true', '2', 0, true, scale0, steps0], 'the Width + after the Z: open, both pending, nothing sliced, no undo step');

  app.press(cardEl().querySelector('.stl-ok'));
  eq([view().open, view().pending, view().lit, getStlSource().zMm, JSON.stringify(getStlSource().scale) !== scale0, st.history.length], ['false', 'false', false, 2, true, steps0 + 1], 'OK: ONE slice (Z 2 and the new size together), ONE undo step, the card folds');
  st.undo();
  eq([getStlSource().zMm, JSON.stringify(getStlSource().scale)], [0, scale0], 'ONE undo step takes the Z and the size back');

  app.press(cardEl().querySelector('.stl-head'));
  eq(view().open, 'true', 'the title unfolds the card');
  app.press(cardEl().querySelector('.stl-ok'));
  eq([view().open, st.history.length], ['true', steps0], 'OK with nothing pending: nothing happens (the card is not folded, no undo step)');
  zPlus();
  app.press(cardEl().querySelector('.stl-cancel'));
  eq(view(), { open: 'true', barHidden: false, pending: 'false', lit: false, z: '0', srcZ: 0 }, 'Cancel after a Z change: Z back to 0, nothing pending, the card open');

  const zi = cardEl().querySelector('.stl-z .cut-num');
  zi.value = '100'; zi.dispatchEvent(new app.window.Event('change'));
  app.press(cardEl().querySelector('.stl-ok'));
  eq([view().open, view().pending, view().srcZ], ['true', 'true', 0], 'a refused OK (Z 100, clear of the board): the card stays open, the change pending');

  // the line keeps its room: the CSS hides it with visibility (never display / hidden), so a pending change moves nothing
  const html = fs.readFileSync(new URL('../apps/shaper/index.html', import.meta.url), 'utf8');
  assert.ok(/\.stl-apply\[data-pending="false"\] \.stl-pending \{ visibility: hidden; \}/.test(html), 'the idle line is visibility: hidden, its room kept'); checks++;
  assert.ok(!/\.stl-apply\[hidden\]/.test(html), 'no rule hides the bar'); checks++;
} finally { await app.close(); }
console.log(`mesh-z-fold-1158-node: ${checks} checks passed`);
