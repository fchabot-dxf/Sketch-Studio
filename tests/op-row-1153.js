// tests/op-row-1153.js (outside tests/helpers) — TASK 1153 PART 1 (owner: "these notes section is useless remove it"): the operation card has no notes section; a REFUSAL it
// said (nothing is made, or not what was asked) is on the operation's Operations list ROW (operations.js describe: its second line). A node test that read the card's note
// for a refusal reads the open operation's row instead: openRowSub(app) = the second line of the row of the operation open in the card (or, none open, of `opId`).
import { recordOf, levelsSummary } from '../apps/shaper/src/cut-plan.js';
import { planKeyOf, storeOps } from '../apps/shaper/src/operations-store.js';
import { toolOf } from '../apps/shaper/src/operations.js';

// TASK 1132 (merged): Prepare's row names its BIT first on its second line ("1/8 upcut · 1 region ..."); these readers give that line WITHOUT the bit's name (the
// facts a note said follow it), so they read the same with or without a bit change heading.
const rowOf = (app, opId) => {
  const pv = app.prepare.view(), op = pv && pv.activeOp(), id = opId || (op && op.id);
  app.prepare.opList.refresh(); // (the list as the store is now: a test may have written the store directly)
  const row = id ? app.prepare.opList.inspect().items.find((x) => x.id === id) : null;
  if (!row) return null;
  const stored = storeOps().find((o) => o.id === id), tool = stored ? toolOf({ cutType: stored.type, ...stored.settings }) : null;
  return { ...row, sub: tool && row.sub.startsWith(`${tool.label} · `) ? row.sub.slice(tool.label.length + 3) : row.sub };
};
export function openRowSub(app, opId = null) {
  const row = rowOf(app, opId);
  return row ? row.sub : null;
}
/** The whole row of the open operation (or `opId`): "<its first line> | <its second line>" (the words a descriptive note's facts moved to: its depths, its tabs ...). */
export function openRowWords(app, opId = null) {
  const row = rowOf(app, opId);
  return row ? `${row.text} | ${row.sub}` : null;
}
/** The stored record of the open operation's first shape (cut-plan.js recordOf: its settings + its region's slope / levels), or null: what a note function reads. A test of
 *  a description the card's note used to show (its words are still made by cut-plan.js: steppedNoteItems ...) reads them from it. */
export function openRecord(app) {
  const op = app.prepare.view() && app.prepare.view().activeOp();
  return op && op.geometry.length ? recordOf(op, op.geometry[0]) : null;
}
/** What a Roughing's / Contour's card note counted (cut-plan.js levelsSummary: its levels, passes, rings ...), read off the open operation's first shape's GENERATED paths (a peek,
 *  as the card read them: there after its Preview or its OK), or null / undefined (not a levels operation / not generated). */
export function openLevelsSummary(app) {
  const pv = app.prepare.view(), op = pv && pv.activeOp();
  if (!op || !op.geometry.length) return null;
  const ref = op.geometry[0];
  return levelsSummary(planKeyOf(op, ref), recordOf(op, ref), app.state, null, null, null, { ctx: pv.pathsContext(), request: false });
}
