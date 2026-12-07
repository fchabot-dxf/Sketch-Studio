// tests/bits-1111.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1111 (owner 2026-12-03: "remove custom bit and let toolpath
// break, ask to change bit"): an operation's bit is a bit of My bits, picked in its card's Tool menu; an operation without one makes no toolpath. A test that used the
// card's Custom bit (a typed diameter) or a stored record without a bit now does what a user does: its sizes are bits of My bits (the five inch end mills, plus the
// metric ones below), picked in the card (pickBit), and a stored record carries the copy of one (bitFields: tool-table.js recordFieldsOf).
import { DEFAULT_BITS, saveBits, recordFieldsOf, missingBit } from '../apps/shaper/src/tool-table.js';
import { storeOps, setOpSettings } from '../apps/shaper/src/operations-store.js';
import { showRowLive } from './card-tab-1107.js';
import { bitTabLive, bitOpt } from './bit-menu-1148.js'; // TASK 1148 // TASK 1107: every operation card is tabbed

/** The bits the tests' typed diameters and default bits were: a 6 mm end mill, the 1/8 in ball nose (the Contour's default before TASK 1111). */
export const MM_BITS = Object.freeze([
  { id: 'em-6mm', name: '6 mm end mill', type: 'endmill', unit: 'mm', diameter: 6 },
  { id: 'bn-1-8in', name: '1/8 in ball nose', type: 'ballnose', unit: 'in', diameter: 3.175 }, // the Contour's default bit before TASK 1111
].map((b) => Object.freeze(b)));
const ALL = [...DEFAULT_BITS, ...MM_BITS];

/** My bits = the five inch end mills + MM_BITS (the page's settings store: node tests share one per process). */
export const useTestBits = () => saveBits(ALL.map((b) => ({ ...b })));

/** The record fields of a stored operation that picked the bit `id` (its copy; a field the bit has not is left out). */
export const bitFields = (id) => {
  const bit = ALL.find((b) => b.id === id);
  if (!bit) throw new Error(`bits-1111: no bit ${id}`);
  return Object.fromEntries(Object.entries(recordFieldsOf(bit)).filter(([, v]) => v !== undefined));
};

/** The open operation's card (tests/helpers/node-app.js page `app`): its Tool menu opened, the bit `id` picked. */
export function pickBit(app, id) {
  const q = (s) => { const e = app.document.querySelector(s); if (!e) throw new Error(`pickBit: ${s} not found`); return e; };
  app.press(q('.cut-bit-trigger'));
  const opt = bitOpt({ q: (s) => app.document.querySelector(s), qa: (s) => [...app.document.querySelectorAll(s)], press: app.press }, id); // TASK 1148: through the bit's type tab
  if (!opt) throw new Error(`pickBit: bit ${id} not in the Tool menu`);
  app.press(opt);
}

/** A stored record's bit when the test's subject is not the bit (a geometry test writing its records): it PICKED a bit (its bitId), its sizes are the record's own
 *  (toolDia, cutterShape: its copy; the bit is not in My bits, TASK 1085's "gone": it cuts with its copy). Without it a record of a cut type makes no toolpath. */
export const PICKED = Object.freeze({ bitId: 'test-bit' });
/** The bit a test's NEW operation picks (pickOpen, typeLive): PICKED with the sizes the operation started with before TASK 1111, the default bit of its type (a
 *  Contour's was the 1/8 in ball nose: its record's toolDia is the 1/8 in already; every other type's the 1/8 in end mill of the default record). */
export const pickedFor = (type) => (type === 'contour' ? Object.freeze({ ...PICKED, cutterShape: 'ballnose' }) : PICKED);

/** A stored VERSION 2 Shaper sidecar (a corpus case, a test's v2 plan: written before My bits, its records never had a bit) whose records stand for operations of
 *  today: each record of a type that is cut gets PICKED (in place; a record that has a bit keeps it). Returns the sidecar. */
export function pickedSidecar(sidecar) {
  for (const e of (sidecar && sidecar.cutPlan) || []) if (e && e[1] && e[1].cutType && !NOT_CUT.has(e[1].cutType) && !e[1].bitId) Object.assign(e[1], PICKED);
  return sidecar;
}
const NOT_CUT = new Set(['guide', 'stock']);

/** Every stored operation without a bit (an imported Shaper SVG's: its records carry their cut type and size, no bit of My bits) PICKS one: PICKED (its sizes kept),
 *  as the user picks a tool for each operation that asks. Returns how many. */
export function pickAllOps() {
  let n = 0;
  for (const op of storeOps()) if (missingBit({ cutType: op.type, ...op.settings })) { setOpSettings(op, { ...op.settings, ...PICKED }); n++; }
  return n;
}

/** The OPEN operation (the node page `app`'s, tests/helpers/node-app.js) picks PICKED when it has no bit (a new one: the toolbar's button), in its card's session
 *  (the operation's paths are generated on its OK, as ever). `{ reopen: true }`: then OK and the operation opened again, so its card shows what the bit makes (the
 *  notes) at once, as a pick in the Tool menu does. */
export function pickOpen(app, { reopen = false } = {}) {
  const pv = app.prepare.view(), op = pv && pv.activeOp();
  if (!op) return;
  if (missingBit({ cutType: op.type, ...op.settings })) for (const [f, v] of Object.entries(pickedFor(op.type))) pv.setOpField(f, v);
  if (reopen) { app.prepare.ok(); app.prepare.edit(op.id); }
}

// ── the same in a REAL page (a live test: `t` = { evalJs, waitFor, clickEl }, tests/helpers/prepare-open-live.js) ──
/** The page's My bits = the five inch end mills + TEST_BITS (MM_BITS), saved through the page's own tool-table.js. */
export const useTestBitsLive = (t, src = '/apps/shaper/src') => t.evalJs(`import('${src}/tool-table.js').then((m) => { m.saveBits([...m.DEFAULT_BITS.map((b) => ({ ...b })), ...${JSON.stringify(MM_BITS)}]); return m.loadBits().length; })`);
/** The open operation's card: its Tool menu opened (a real click / tap), the bit `id` picked (one of MM_BITS is added to the page's My bits first when missing). */
export async function pickBitLive(t, id, src = '/apps/shaper/src') {
  const extra = MM_BITS.find((b) => b.id === id);
  if (extra) await t.evalJs(`import('${src}/tool-table.js').then((m) => { const bits = m.loadBits(); if (!bits.some((b) => b.id === ${JSON.stringify(id)})) m.saveBits([...bits, ${JSON.stringify(extra)}]); return true; })`);
  await showRowLive(t, '#prepare-panel .cut-bit-trigger', src); // TASK 1107: the card's Tool tab, when another tab is shown
  await t.clickEl('#prepare-panel .cut-bit-trigger');
  await t.waitFor(`!document.querySelector('.cut-bit-pop').hidden`, 'the Tool menu');
  await bitTabLive(t, id); // TASK 1148: the bit's type tab, when another is open
  await t.clickEl(`.cut-bit-pop .cut-bit-opt[data-bit="${id}"]`);
  await t.waitFor(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return !!op && op.settings.bitId === ${JSON.stringify(id)}; })()`, `the bit ${id} picked`);
}
/** The bits a live test's new operation picks in its card's Tool menu (pickOpenLive): the bit each type started with before TASK 1111, named as the operation named
 *  it then ("⅛″ end mill": its list heading and file names read the same), a Roughing's step depth the default 1 mm (TASK 1104 takes it from the bit). */
export const LIVE_PICK_BITS = Object.freeze([
  Object.freeze({ id: 'test-bit', name: '⅛″ end mill', type: 'endmill', unit: 'in', diameter: 3.175, stepDepth: 1 }),
  Object.freeze({ id: 'test-ball', name: '⅛″ ball nose', type: 'ballnose', unit: 'in', diameter: 3.175, stepDepth: 1 }),
]);
/** The OPEN operation of the page picks its type's LIVE_PICK_BITS bit when it has no bit (a new one: the toolbar's button), as the user does: the bit is put in My bits
 *  when missing, then picked in the card's Tool menu (its click handlers: the stage's session edit, the card drawn again). The page's ./src modules (the website's, a
 *  built site's, the Fusion panel's). */
export const pickOpenLive = (t) => t.evalJs(`(async () => { const pv = window.__prepareView, op = pv && pv.activeOp(); if (!op || ${JSON.stringify([...NOT_CUT])}.includes(op.type) || op.settings.bitId) return false;
  const T = await import('./src/tool-table.js'), mine = ${JSON.stringify(LIVE_PICK_BITS)}, bits = T.loadBits(), add = mine.filter((b) => !bits.some((x) => x.id === b.id));
  if (add.length) T.saveBits([...bits, ...add]);
  const id = op.type === 'contour' ? 'test-ball' : 'test-bit';
  document.querySelector('#prepare-panel .cut-bit-trigger').click(); const tab = document.querySelector('.cut-bit-pop .cut-bit-tab[data-type="' + mine.find((b) => b.id === id).type + '"]'); if (tab) tab.click(); /* TASK 1148: its type's tab */ document.querySelector('.cut-bit-pop .cut-bit-opt[data-bit="' + id + '"]').click();
  return pv.activeOp().settings.bitId === id; })()`);
/** BEFORE a new operation of `type` is made in the page (typeLive): its LIVE_PICK_BITS bit is put in My bits when missing and remembered as the last bit picked for
 *  its kind (cut-plan.js rememberBit), as when the user picked it before: the new operation STARTS with it (no edit of the open operation: an open operation edited
 *  waits for its OK, and the Fusion panel's machined part waits for every operation's paths). */
export const primeBitLive = (t, type) => t.evalJs(`(async () => { if (${JSON.stringify([...NOT_CUT])}.includes(${JSON.stringify(type)})) return false;
  const T = await import('./src/tool-table.js'), C = await import('./src/cut-plan.js'), mine = ${JSON.stringify(LIVE_PICK_BITS)}, bits = T.loadBits(), add = mine.filter((b) => !bits.some((x) => x.id === b.id));
  if (add.length) T.saveBits([...bits, ...add]);
  C.rememberBit(${JSON.stringify(type)}, ${JSON.stringify(type === 'contour' ? 'test-ball' : 'test-bit')}); return true; })()`);
/** pickAllOps in a page (`src` = where it serves the Shaper modules: /apps/shaper/src, a built site's /src): every stored operation without a bit picks PICKED. */
export const pickAllOpsLive = (t, src = '/apps/shaper/src') => t.evalJs(`import('${src}/operations-store.js').then((S) => { let n = 0; for (const op of S.storeOps()) if (!${JSON.stringify([...NOT_CUT])}.includes(op.type) && !op.settings.bitId) { S.setOpSettings(op, { ...op.settings, bitId: ${JSON.stringify(PICKED.bitId)} }); n++; } return n; })`);
