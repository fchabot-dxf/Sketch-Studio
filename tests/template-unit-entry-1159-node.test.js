// tests/template-unit-entry-1159-node.test.js -- TASK 1159: the template start view's length fields take a typed unit ("60 mm" in an inch design, "2 in" in a mm design)
// and show it converted to the design's unit on leaving the field. The parser is the ONE existing one (#core/templates.js parseParam -> the shared expression parser).
//   1. parseParam cases   2. the field keeps the decimal keypad inputmode and is a text input (a PC types letters)   3. typed unit -> converted text, the opened shape has that size
//   4. a bare number is unchanged (byte-identical shape)   5. a text that is no length keeps the field's invalid handling (Open names it, the window stays)
import assert from 'node:assert';
import { open, createProfile } from './helpers/node-app.js';
import SettingsManager from '#core/settings-manager.js';
import { TEMPLATES, parseParam, buildTemplate } from '#core/templates.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-3, `${m}: ${a} vs ${b}`); checks++; };

// 1. parseParam
const W = TEMPLATES.find((t) => t.id === 'rounded-rectangle').params.width;
near(parseParam(W, '60 mm', 'in'), 2.362, '60 mm in an inch design');
near(parseParam(W, '60mm', 'in'), 2.362, '60mm');
near(parseParam(W, '6 cm', 'in'), 2.362, '6 cm');
near(parseParam(W, '2 in', 'mm'), 50.8, '2 in in a mm design');
near(parseParam(W, '2"', 'mm'), 50.8, '2"');
near(parseParam(W, '2', 'in'), 2, 'bare = the design unit');
near(parseParam(W, '2 3/8', 'in'), 2.375, 'mixed fraction');
near(parseParam(W, '1/4', 'in'), 0.25, 'fraction');
eq(Number.isNaN(parseParam(W, 'abc', 'in')), true, 'garbage');

const profile = await createProfile();
const app = await open({ host: 'shaper', profile, sidebar: true });
try {
  const doc = app.document, st = app.state;
  const q = (s) => doc.querySelector(s);
  const settle = (ms = 150) => app.pause(ms);
  const start = async () => { if (!q('.sk-tp-card')) { app.press(q('.sk-sidebar-btn')); await settle(); app.press(q('[data-action="templates"]')); await settle(); } app.press(q('.sk-tp-card[data-template="rounded-rectangle"]')); await settle(); };
  const field = (k) => q(`.sk-tp-field[data-param="${k}"] input`);
  const leave = async (k, text) => { const i = field(k); i.focus(); i.value = ''; app.type(text); i.blur(); await settle(450); };
  const openIt = async () => {
    app.press(q('.sk-tp-open')); await settle(400);
    const b = [...doc.querySelectorAll('.sk-tp-backdrop [role="dialog"] button')].find((x) => /Don.t save/.test(x.textContent)); if (b) { app.press(b); await settle(400); }
    assert.strictEqual(q('.sk-tp-panel'), null, 'Open closed the modal');
  };
  const widthMm = () => { const xs = st.joints.values ? [...st.joints.values()].map((j) => j.x) : []; return Math.max(...xs) - Math.min(...xs); };

  for (const [unit, typed, shown, mm] of [['in', '60 mm', '2.362', 60], ['mm', '2 in', '50.8', 50.8]]) {
    SettingsManager.set('DOC_UNIT', unit, { persist: false });
    await start();
    eq(field('width').inputMode, 'decimal', `${unit}: the phone keeps the number pad`);
    eq(field('width').type, 'text', `${unit}: a text box`);
    await leave('width', typed);
    eq(field('width').value, shown, `${unit}: "${typed}" shows as ${shown}`);
    eq(q('.sk-tp-field[data-param="width"] .sk-tp-unit').textContent, unit, `${unit}: the unit label stays`);
    eq(q('.sk-tp-open').disabled, false, `${unit}: Open enabled`);
    await openIt();
    near(widthMm(), mm, `${unit}: the opened shape is ${mm} mm wide`);
    checks++;
  }

  // 6. the unit beside a length field is a button: press it, type 60, leave: 2.362 and "in" (inch design); a bare number is unchanged
  SettingsManager.set('DOC_UNIT', 'in', { persist: false });
  await start();
  const ub = (k) => q(`.sk-tp-field[data-param="${k}"] .sk-tp-unit`);
  eq(ub('width').tagName, 'BUTTON', 'the unit is a button'); eq(ub('width').textContent, 'in', 'it shows the design unit');
  ok(/press to switch/.test(ub('width').title), 'it has a hint');
  const i = field('width'); i.focus(); i.value = ''; app.press(ub('width')); eq(ub('width').textContent, 'mm', 'pressed: the field takes mm');
  app.type('60'); await settle(450); eq(field('width').value, '60', 'the text stays while typing');
  i.blur(); await settle(450);
  eq(field('width').value, '2.362', 'left: converted to the design unit'); eq(ub('width').textContent, 'in', 'and the label returns to the design unit');
  eq(ub('width').dataset.entryOther, undefined, 'not highlighted any more');
  // a pasted "60 mm" (typed in the field: one input event with the whole text)
  { const j = field('height'); j.focus(); j.value = '60 mm'; j.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true })); j.blur(); await settle(450); eq(j.value, '2.362', 'a pasted "60 mm"'); }
  // every template: a length field has the button, an angle / count field does not; "25.4 mm" in an inch design leaves 1
  app.press(q('.sk-tp-btn:not(.sk-tp-open)')); await settle(); // Cancel: back to the cards
  let lengths = 0;
  for (const t of TEMPLATES) {
    if (!q('.sk-tp-card')) { app.press(q('.sk-sidebar-btn')); await settle(); app.press(q('[data-action="templates"]')); await settle(); }
    app.press(q(`.sk-tp-card[data-template="${t.id}"]`)); await settle();
    for (const [k, spec] of Object.entries(t.params)) {
      const row = q(`.sk-tp-field[data-param="${k}"]`);
      if (!row || row.hidden || !row.querySelector('input')) continue; // a param that does not apply (its `when`) has no row shown
      const kind = spec.kind || 'length';
      const b = row.querySelector('.sk-tp-unit');
      if (kind !== 'length') { eq(b.tagName, 'SPAN', `${t.id}.${k}: an ${kind} has no unit button`); continue; }
      lengths++;
      eq(b.tagName, 'BUTTON', `${t.id}.${k}: the unit is a button`);
      await leave(k, '25.4 mm');
      eq(field(k).value, '1', `${t.id}.${k}: "25.4 mm" shows 1 in an inch design`);
      eq(b.textContent, 'in', `${t.id}.${k}: label back`);
    }
    app.press(q('.sk-tp-btn:not(.sk-tp-open)')); await settle();
  }
  ok(lengths >= 40, 'many length fields covered: ' + lengths);
  // 5. garbage: the field keeps what was typed
  SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
  await start();
  await leave('width', 'abc');
  eq(field('width').value, 'abc', 'a text that is no length stays as typed');
  app.press(q('.sk-tp-open')); await settle(300);
  eq(q('.sk-tp-err').textContent, 'Width must be a number more than 0', 'Open names it (the field existing invalid handling)');
  eq(!!q('.sk-tp-panel'), true, 'and the window stays');
  console.log(`template-unit-entry-1159-node: ok (${checks} checks)`);
} finally { await app.close?.(); }
