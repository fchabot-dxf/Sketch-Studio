// packages/ui/theme-color.js — TASK 1128: the browser's top bar / the installed app's status bar takes the colour of the app's TOP STRIP.
// The strip is whatever the shared chrome puts at the top of the page: the desktop header (app-header.js) where it shows, else (a phone: no header bar) the
// document tab strip (document-tabs.js). Its colour is read from the strip's own computed background, so it is the token the strip is painted with
// (--sk-header-bg, or the strip's derivation from it): no second copy of any colour. <meta name="theme-color"> is kept at that colour: the built page has the
// static tag (scripts/site-identity.cjs, from the same tokens), this keeps it right once the app runs, where the stage shows a different strip, or the
// window crosses the phone breakpoint (the header hides), or a view shows the header. Started once by the shared shell (app-shell.js).

import { HEADER_HIDDEN_QUERY } from './app-header.js';

const TOP_STRIPS = ['header.sk-header', '.sk-doctabs']; // the shared chrome's top-most bars, the first one that is shown and at the top wins

/** A computed CSS colour ('rgb(...)', 'rgba(...)', or 'color(srgb r g b)' as color-mix resolves) -> '#rrggbb', or null for a transparent one. */
export function cssColourToHex(c) {
  let m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(c);
  let rgb = null;
  if (m) { if (m[4] !== undefined && +m[4] === 0) return null; rgb = [m[1], m[2], m[3]].map(Number); }
  else if ((m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(c))) { if (m[4] !== undefined && +m[4] === 0) return null; rgb = [m[1], m[2], m[3]].map((n) => Number(n) * 255); }
  if (!rgb) throw new Error(`theme-color: cannot read the colour "${c}"`);
  return '#' + rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
}

/** The colour of the shared chrome's top strip now, '#rrggbb', or null when none is shown (the page keeps the tag it has). */
export function topStripColour(doc = document, win = window) {
  for (const sel of TOP_STRIPS) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    const cs = win.getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.display === 'none' || r.height === 0 || r.top > 0) continue;
    return cssColourToHex(cs.backgroundColor);
  }
  return null;
}

/** Put the top strip's colour into <meta name="theme-color"> (made when the page has none: the repo page served as is). */
export function syncThemeColor(doc = document, win = window) {
  const colour = topStripColour(doc, win);
  if (!colour) return;
  let tag = doc.querySelector('meta[name="theme-color"]');
  if (!tag) { tag = doc.createElement('meta'); tag.name = 'theme-color'; doc.head.appendChild(tag); }
  if (tag.content !== colour) tag.content = colour;
}

/** Keep the tag in step for the page's life: now; where the header shows / hides at the phone breakpoint; where the page switches stage (<html data-sk-stage>,
 *  app-shell.js) or a view puts a class on <body> that shows the header on a phone (Sketch's Drawing view, body.sk-drawing-shown). Returns the stop function. */
export function startThemeColor(doc = document, win = window) {
  syncThemeColor(doc, win);
  const mq = win.matchMedia(HEADER_HIDDEN_QUERY);
  const onChange = () => syncThemeColor(doc, win);
  mq.addEventListener('change', onChange);
  const watch = new win.MutationObserver(onChange);
  watch.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-sk-stage', 'class'] });
  watch.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  return () => { mq.removeEventListener('change', onChange); watch.disconnect(); };
}
