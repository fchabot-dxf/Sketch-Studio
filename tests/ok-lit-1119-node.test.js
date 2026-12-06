// tests/ok-lit-1119-node.test.js — TASK 1119 (owner 2026-12-04: "forget the dot. Remove it. And just make the OK button light up if any change is made in the reopened op";
// "not a dimming, but a change of color"; "White ring that glows"; "Yes pulse"). The card's tabs carry no dot; its OK button LIGHTS (.is-lit) while the open operation
// holds a change OK would save: the plan differs from the state its edit session opened on (apps/shaper/src/prepare-stage.js sessionChanged, the compare that also keeps
// or drops the session's undo point).
//  1. no tab of any card has a dot (no .cut-tab-dot in the page; the hints say nothing about a dot); the unlit OK's CSS is today's (its accent fill, no opacity /
//     filter); the lit OK = today's fill + a white ring and a soft white glow inside it (box-shadow from the page's white token), the glow alone pulsing (its keyframes change
//     the glow only, the ring steady), opt-in under prefers-reduced-motion: no-preference;
//  2. a NEW operation: OK lit from the start (Cancel discards it); OK closes it;
//  3. reopened: OK not lit, and pressable as today (no disabled, no aria-disabled; the CSS of the unlit OK is today's: its fill the accent, no opacity / filter);
//     a row changed in the card -> lit; set back to the value it opened with -> not lit; a bit picked -> lit; the bit it opened with picked again -> not lit;
//     a tab handle dragged on the canvas -> lit; Cancel -> closed, reopened: not lit; changed + OK -> reopened: not lit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open } from './helpers/node-app.js';
import { worldToScreen } from '#ui/coords.js';
import SettingsManager from '#core/settings-manager.js';
import { findLoops } from '#core/loop-finder.js';
import { hintText } from '../apps/shaper/src/param-hints.js';
import { opById } from '../apps/shaper/src/operations-store.js';
import { useTestBits, pickBit } from './bits-1111.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };
const t0 = Date.now();
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

// ── 1. the hints and the page's CSS ──
for (const id of ['tabTool', 'tabGeometry', 'tabHeights', 'tabPasses']) ok(!/dot/i.test(hintText(id)), `the ${id} hint says nothing about a dot: "${hintText(id)}"`);
const html = readFileSync(new URL('../apps/shaper/index.html', import.meta.url), 'utf8');
ok(!html.includes('cut-tab-dot'), 'the page has no tab-dot CSS');
// a rule's selector list may name the Mesh card's OK too (TASK 1126: .stl-actions .stl-ok, the same look): its first selector is the operation card's
const okRules = [...html.matchAll(/([^{}\n]*\.cut-ok[^{}\n]*)\{([^}]*)\}/g)].map((m) => [m[1].split(',')[0].trim(), m[2].trim()]);
eq(okRules.find((r) => r[0] === '.cut-actions .cut-ok'), ['.cut-actions .cut-ok', 'background: var(--sk-prep-focus);'], 'the unlit OK keeps today\'s look: the accent fill');
ok(okRules.every(([, body]) => !/opacity|filter|pointer-events|cursor:\s*not-allowed/.test(body)), `no rule of OK dims it or makes it unpressable: ${JSON.stringify(okRules)}`);
const lit = okRules.find((r) => r[0] === '.cut-actions .cut-ok.is-lit');
const RING = 'inset 0 0 0 2px var(--sk-prep-chip-text)';
const GLOW = /^box-shadow: inset 0 0 0 2px var\(--sk-prep-chip-text\), inset 0 0 \d+px( \d+px)? color-mix\(in srgb, var\(--sk-prep-chip-text\) \d+%, transparent\);$/;
ok(lit && GLOW.test(lit[1]), `the lit OK: today's fill kept, a white ring + a soft white glow INSIDE it (OK sits at the clipping body's edges) from the page's white token, nothing else: ${JSON.stringify(lit)}`);
const pulse = okRules.find((r) => r[0].includes('is-lit') && r[1].startsWith('animation'));
eq(okRules.filter((r) => r[0].includes('is-lit')).length, 2, 'ONE .is-lit look + its pulse');
ok(/@media \(prefers-reduced-motion: no-preference\) \{ \.cut-actions \.cut-ok\.is-lit(, \.stl-actions \.stl-ok\.is-lit)? \{ animation:/.test(html), 'the pulse is opt-in under prefers-reduced-motion: no-preference (a reduced-motion user keeps the steady glow)');
ok(pulse && /^animation: cut-ok-glow (1\.[6-9]|2)s ease-in-out infinite;$/.test(pulse[1]), `the glow pulses gently (~1.6-2 s, ease-in-out): ${JSON.stringify(pulse)}`);
const frames = /@keyframes cut-ok-glow \{([\s\S]*?)\n {4}\}/.exec(html);
const frameBodies = frames ? [...frames[1].matchAll(/\{([^}]*)\}/g)].map((m) => m[1].trim()) : [];
ok(frameBodies.length === 2 && frameBodies.every((b) => GLOW.test(b) && b.includes(RING)), `every pulse frame changes the glow only (box-shadow, the ring steady): ${JSON.stringify(frameBodies)}`);

// ── 2-3. the app: a 40 x 30 mm rectangle, an Inside operation with 4 tabs ──
useTestBits();
const app = await open({ host: 'shaper' });
try {
  const doc = app.document, st = app.state, q = (s) => doc.querySelector(s), qa = (s) => [...doc.querySelectorAll(s)];
  const W = 20, Hh = 15;
  for (const k of [...st.joints.keys()]) st.joints.delete(k);
  st.shapes.length = 0; st.constraints.length = 0;
  for (const [k, x, y] of [['a', -W, -Hh], ['b', W, -Hh], ['c', W, Hh], ['d', -W, Hh]]) st.joints.set(k, { x, y });
  st.shapes.push({ id: 's1', type: 'line', joints: ['a', 'b'] }, { id: 's2', type: 'line', joints: ['b', 'c'] }, { id: 's3', type: 'line', joints: ['c', 'd'] }, { id: 's4', type: 'line', joints: ['d', 'a'] });
  st.saveState('draw the rectangle');
  app.modes.showMode('prepare');
  const loop = findLoops(st)[0];
  ok(loop, 'the rectangle is a loop');

  const okBtn = () => q('#prepare-panel .cut-ok');
  const isLit = () => okBtn().classList.contains('is-lit');
  const typed = (cls, v) => { const i = q('#prepare-panel ' + cls); i.value = String(v); i.dispatchEvent(new app.window.Event('change')); };
  const pc = () => doc.getElementById('prepare-canvas');
  const handles = () => qa('#prepare-canvas .sk-tab-handle').map((g) => { const m = /translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(g.getAttribute('transform')); return { g, x: Number(m[1]), y: Number(m[2]) }; });
  const drag = (h, to) => {
    const p0 = worldToScreen(pc(), { x: h.x, y: h.y }), p1 = worldToScreen(pc(), to);
    h.g.dispatchEvent(new app.window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, button: 0, isPrimary: true, clientX: p0.x, clientY: p0.y }));
    pc().dispatchEvent(new app.window.PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 7, buttons: 1, clientX: p1.x, clientY: p1.y }));
    pc().dispatchEvent(new app.window.PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: p1.x, clientY: p1.y }));
  };

  // 2. a NEW operation
  app.prepare.view().setSelection([{ kind: 'loop', id: loop.id }]);
  app.prepare.addOperation('interior');
  const opId = app.prepare.openId();
  ok(opId && app.prepare.view().activeOp().type === 'interior', 'a new Inside operation, open');
  eq(qa('.cut-tab-dot').length, 0, 'the card has no tab dot (none in the page)');
  ok(isLit(), 'a NEW operation: OK lit from the start (nothing of it is saved yet)');
  app.prepare.cancel();
  ok(!app.prepare.openId() && !opById(opId), 'Cancel: the new operation is gone');
  app.prepare.view().setSelection([{ kind: 'loop', id: loop.id }]);
  app.prepare.addOperation('interior');
  const id = app.prepare.openId();
  pickBit(app, 'em-6mm');
  typed('.cut-depth', 6);
  app.press(q('#prepare-panel .cut-row[data-row="holdPart"] .cut-preset[data-value="tabs"]'));
  typed('.cut-tab-count', 4);
  typed('.cut-offset', 0.5);
  ok(isLit(), 'the new operation, its rows set: OK lit');
  app.prepare.ok();
  ok(!app.prepare.openId(), 'OK: the card closes');

  // 3. reopened
  app.prepare.edit(id);
  eq(app.prepare.openId(), id, 'the operation, reopened');
  ok(!isLit(), 'reopened, nothing changed: OK not lit');
  ok(!okBtn().disabled && !okBtn().hasAttribute('disabled') && !okBtn().hasAttribute('aria-disabled') && !okBtn().hidden, 'the unlit OK is pressable as today (no disabled, no aria-disabled)');
  eq(qa('.cut-tab-dot').length, 0, 'reopened with values off the defaults: no tab dot');
  typed('.cut-offset', 1.25);
  ok(isLit(), 'a row changed (the offset 0.5 -> 1.25): OK lit');
  typed('.cut-offset', 0.5);
  ok(!isLit(), 'the row set back to the value it opened with: OK not lit');
  const width0 = q('#prepare-panel .cut-tab-width').value;
  typed('.cut-tab-width', 7);
  ok(isLit(), `another row (Geometry's tab width ${width0} -> 7): OK lit`);
  typed('.cut-tab-width', width0);
  ok(!isLit(), `typed back to ${width0}, as opened: OK not lit`);
  pickBit(app, 'bn-1-8in');
  ok(isLit(), 'another bit picked: OK lit');
  pickBit(app, 'em-6mm');
  ok(!isLit(), 'the bit it opened with picked again: OK not lit');
  // a tab handle dragged on the canvas (the hold's tabs: that shape's geometry ref, tabsAt)
  const hs = handles();
  eq(hs.length, 4, 'the open operation: its 4 tab handles');
  const h0 = hs[0], onBottomOrTop = Math.abs(Math.abs(h0.y) - Hh) < 1e-6;
  drag(h0, onBottomOrTop ? { x: h0.x + (h0.x > 0 ? -3 : 3), y: h0.y } : { x: h0.x, y: h0.y + (h0.y > 0 ? -3 : 3) });
  const ref = app.prepare.view().activeOp().geometry[0];
  ok(Array.isArray(ref.tabsAt) && ref.tabsAt.length === 4, 'the drag stored the tabs on the shape (tabsAt)');
  ok(isLit(), 'a tab dragged on the canvas: OK lit');
  app.prepare.cancel();
  ok(!app.prepare.openId(), 'Cancel: closed');
  app.prepare.edit(id);
  ok(!isLit(), 'Cancel, reopened: OK not lit');
  typed('.cut-offset', 2);
  ok(isLit(), 'changed again: lit');
  app.prepare.ok();
  app.prepare.edit(id);
  eq(app.prepare.view().activeOp().settings.cutOffset, 2, 'OK kept the change');
  ok(!isLit(), 'OK, reopened: OK not lit');
  ok(!okBtn().hasAttribute('aria-disabled') && !okBtn().disabled, 'still pressable');
  app.prepare.ok();
} finally {
  await app.close();
}
console.log(`ok-lit-1119-node.test.js: ${checks} checks ok (${Date.now() - t0} ms)`);
