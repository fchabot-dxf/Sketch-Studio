// tests/helpers/card-type.js — TASK 1105: the type an open operation's card names. The card has no "cut type" row any more (owner: a type is chosen once, by the
// operations toolbar's button; a wrong one is deleted and made again); its TITLE names the type: "<type label> <list number> · <shapes>" (prepare-stage.js cardModel:
// "Contour 2 · 1 shape", "Stock · 1 shape"). The tests that read the type row's text read the title's type words instead, through these:
//   cardTypeOf(doc)  the node page (tests/helpers/node-app.js): the type label, or null when no operation card shows a title
//   CARD_TYPE_JS     the same, as an expression for a live page (evalJs / waitFor strings)
const TYPE_OF_TITLE = (text) => text.split(' \u00b7 ')[0].replace(/ \d+$/, '');

export function cardTypeOf(doc) {
  const e = doc.querySelector('.cut-op-title');
  return e && e.textContent ? TYPE_OF_TITLE(e.textContent) : null;
}

export const CARD_TYPE_JS = `((e) => (e && e.textContent ? e.textContent.split(' \\u00b7 ')[0].replace(/ \\d+$/, '') : null))(document.querySelector('#prepare-panel .cut-op-title'))`;
