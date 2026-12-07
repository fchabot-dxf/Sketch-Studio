// tests/op-row-1153-live.js (outside tests/helpers) — TASK 1153 PART 1 (owner: "these notes section is useless remove it"): the operation card has no notes section; a refusal it
// said (nothing is made, or not what was asked) is on the operation's Operations list ROW, and what a description said of the levels / tabs / turns the row's words
// already carry. A live test that read the card's note reads the row instead, in the real page: rowWordsLive(t, opId) = "<its first line> | <its second line>" of the row of
// `opId` (default: the operation open in the card), the second line WITHOUT the bit it names (task 1132: Prepare's row names its bit first). The list's rows exist while
// an operation is open (the list is hidden then: TASK 1106), refreshed with the card. `t` = { evalJs }.
export const rowWordsLive = (t, opId = null) => t.evalJs(`import('/apps/shaper/src/operations-store.js').then((S) => import('/apps/shaper/src/operations.js').then((O) => {
  const id = ${JSON.stringify(opId)} || (window.__prepareView && window.__prepareView.activeOp() ? window.__prepareView.activeOp().id : null);
  const row = id && document.querySelector('#prepare-ops .ops-row[data-id="' + id + '"]');
  if (!row) return null;
  const st = S.storeOps().find((o) => o.id === id), tool = st ? O.toolOf({ cutType: st.type, ...st.settings }) : null, sub = row.querySelector('.ops-sub').textContent;
  return row.querySelector('.ops-name').textContent + ' | ' + (tool && sub.startsWith(tool.label + ' · ') ? sub.slice(tool.label.length + 3) : sub); }))`);
/** The lines the card's notes section showed for the open operation's first shape (the old prepare-view.js factsOf assembly: its stepped, levels, hold, clearing and supports
 *  items, cut-plan.js's note functions, read off the paths generated now: a peek, as the card did), as text, for a live test of what those words count (levels, passes, tabs).
 *  TASK 1153: the card shows none of them any more; the words are the functions'. `src` = where the page serves the Shaper modules. */
const noteItemsLive = (t, src) => t.evalJs(`Promise.all([import('${src}/cut-plan.js'), import('${src}/operations-store.js')]).then(([C, S]) => {
  const pv = window.__prepareView, op = pv && pv.activeOp(), st = window.__designController.state;
  if (!op || !op.geometry.length) return [];
  const ref = op.geometry[0], pk = S.planKeyOf(op, ref), rec = C.recordOf(op, ref), { loops, loopPolys } = C.loopsWithPolygons(st), own = C.planOwnedLoops(st, loops, loopPolys), peek = { ctx: pv.pathsContext(), request: false };
  const sup = op.type === 'roughing' && rec.supports && rec.supports !== 'off' ? C.supportsOfMember(pk, rec, st, loops, loopPolys, own) : null;
  return [...C.steppedNoteItems(rec), ...C.levelsNoteItems(rec, C.levelsSummary(pk, rec, st, loops, loopPolys, own, peek)), ...C.holdNoteItems(rec, C.holdSummary(pk, rec, st, loops, loopPolys, own)),
    ...C.clearingNoteItems(rec, C.clearingSummary(pk, rec, st, loops, loopPolys, own, peek)), ...C.supportsNoteItems(sup)].map((i) => ({ text: i.text, warn: i.warn || null, title: i.title || null })); })`);
export const cardNoteLive = (t, src = '/apps/shaper/src') => noteItemsLive(t, src).then((items) => items.map((i) => i.text));
/** The warning parts of those lines (an item's `warn`, the card showed it in the warning colour, and its title). */
export const cardNoteWarnLive = (t, src = '/apps/shaper/src') => noteItemsLive(t, src).then((items) => items.filter((i) => i.warn).map((i) => ({ text: i.warn, title: i.title })));
