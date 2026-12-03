// tests/bits-1111.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1111 (owner 2026-12-03: "remove custom bit and let toolpath
// break, ask to change bit"): an operation's bit is a bit of My bits, picked in its card's Tool menu; an operation without one makes no toolpath. A test that used the
// card's Custom bit (a typed diameter) or a stored record without a bit now does what a user does: its sizes are bits of My bits (the five inch end mills, plus the
// metric ones below), picked in the card (pickBit), and a stored record carries the copy of one (bitFields: tool-table.js recordFieldsOf).
import { DEFAULT_BITS, saveBits, recordFieldsOf } from '../apps/shaper/src/tool-table.js';

/** The metric end mills the tests' typed diameters were (mm). */
export const MM_BITS = Object.freeze([
  { id: 'em-6mm', name: '6 mm end mill', type: 'endmill', unit: 'mm', diameter: 6 },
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
  app.press(q(`.cut-bit-opt[data-bit="${id}"]`));
}

/** A stored record's bit when the test's subject is not the bit (a geometry test writing its records): it PICKED a bit (its bitId), its sizes are the record's own
 *  (toolDia, cutterShape: its copy; the bit is not in My bits, TASK 1085's "gone": it cuts with its copy). Without it a record of a cut type makes no toolpath. */
export const PICKED = Object.freeze({ bitId: 'test-bit' });
