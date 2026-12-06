// scripts/chrome-colour.cjs — TASK 1128: the colour of an app's TOP STRIP on a phone (the document tab strip, packages/ui/document-tabs.js), resolved from the
// SAME CSS tokens the strip is painted with, for the built site's static tags (theme-color, the manifest's theme_color / background_color, the splash).
// Nothing here is a copy of a colour: it reads --sk-header-bg / --sk-header-fg (and --sk-doctabs-bg where a host declares it) out of the CSS the page loads:
// packages/ui/sketcher.css (the shared defaults), then the app's own stylesheets, then the app page's inline <style> (the order the page applies them), and
// applies the strip's own rule (document-tabs.js: --sk-doctab-strip = --sk-doctabs-bg, else 13 % of --sk-header-fg mixed into --sk-header-bg, in sRGB).
// Once the app runs, #ui/theme-color.js keeps the meta tag at the strip's computed colour; tests/theme-color-1128-live.test.js proves this resolution equals it.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STRIP_FG_SHARE = 0.13; // document-tabs.js: color-mix(in srgb, var(--sk-header-fg) 13%, var(--sk-header-bg))

function cssTexts(appId) {
  const dir = path.join(ROOT, 'apps', appId);
  const files = [path.join(ROOT, 'packages', 'ui', 'sketcher.css')];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); } else if (e.name.endsWith('.css')) files.push(p); });
  walk(dir);
  files.push(path.join(dir, 'index.html'));
  return files.map((f) => fs.readFileSync(f, 'utf8'));
}
function declared(texts, name) { // the last declaration of the custom property `name` in cascade order -> its text, or null
  let v = null;
  const re = new RegExp(`${name.replace(/[-]/g, '\-')}\s*:\s*([^;}]+)`, 'g');
  for (const t of texts) for (const m of t.matchAll(re)) v = m[1].trim();
  return v;
}
function parse(c) { // #rgb, #rrggbb, rgb(r, g, b) -> [r, g, b]
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
  m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/i.exec(c);
  if (m) return [+m[1], +m[2], +m[3]];
  throw new Error(`chrome-colour: cannot read the colour "${c}"`);
}
function resolve(texts, name, depth = 0) { // a token's colour, following var(--x) chains
  if (depth > 8) throw new Error(`chrome-colour: ${name} loops`);
  const v = declared(texts, name);
  if (v == null) return null;
  const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(v);
  if (m) { const r = resolve(texts, m[1], depth + 1); if (r == null) throw new Error(`chrome-colour: ${m[1]} (named by ${name}) is not declared`); return r; }
  return parse(v);
}
const hex = (rgb) => '#' + rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();

/** The app's phone top strip colour, '#RRGGBB'. */
function stripColour(appId) {
  const t = cssTexts(appId);
  const own = resolve(t, '--sk-doctabs-bg');
  if (own) return hex(own);
  const bg = resolve(t, '--sk-header-bg'), fg = resolve(t, '--sk-header-fg');
  if (!bg || !fg) throw new Error(`chrome-colour: ${appId} has no --sk-header-bg / --sk-header-fg`);
  return hex(bg.map((b, i) => fg[i] * STRIP_FG_SHARE + b * (1 - STRIP_FG_SHARE)));
}
/** '#000000' or '#FFFFFF' text colour that reads on `colour` (relative luminance, WCAG). */
function readableOn(colour) {
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = parse(colour);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4 ? '#1F2937' : '#F3F4F6';
}
module.exports = { stripColour, readableOn };
