// apps/shaper/src/tab-keys.js — TASK 1118: the ONE arrow-key handler of Shaper's tab bars (the tablist pattern): Left / Right move to the previous / next tab, wrapping
// round at the ends, and focus it. Used by the operation card's bar (cut-panel.js: it cycles only the OFFERED tabs) and the My bits catalogue's type tabs (tool-table-window.js).
//   bar     the tab bar element (the keydown listener goes on it)
//   ids()   the tab ids to cycle, in order (the card returns only the tabs it offers)
//   current() the id of the tab shown
//   select(id)  shows that tab
//   button(id)  the tab's button element (it takes the focus)
export function bindTabKeys({ bar, ids, current, select, button }) {
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const list = ids();
    const i = list.indexOf(current()); if (i < 0) return;
    e.preventDefault();
    select(list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]);
    button(current()).focus();
  });
}
