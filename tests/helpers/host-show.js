// tests/helpers/host-show.js — TASK 1053: ONE way a live test runs a host's `show` script (the press that brings its Design stage up, e.g.
// `document.querySelector('.sk-header-tab[data-tab="design"]').click()`): as soon as the page has the element it presses, never after a fixed sleep.
// The helpers slept 400 / 500 ms after navigate and then ran it: on a loaded PC the page had not mounted its header yet and the script threw
// "Cannot read properties of null (reading 'click')" (27 merge-gate failures, 2026-11-21..27). waitFor (tests/helpers/cdp-browser.js) evaluates the
// script until it runs without throwing (the press happens once, on the first evaluation that finds the element) and reports the last error if it never does.

/** waitFor: a cdp-browser.js instance's waitFor; show: the host's show script; what: the label of the wait. */
export const runHostShow = (waitFor, show, what = 'the host\'s Design stage shown') => waitFor(`(() => { ${show}; return true; })()`, what);
