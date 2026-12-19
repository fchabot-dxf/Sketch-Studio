// tests/ribbon-data-1177-node.test.js: TASK 1177, the ribbon's data for a second reader (the ESP Panel, later), no browser.
//  1. RIBBON_SECTIONS: the sketcher's sections, module-level and frozen, in ribbon order, every tool of them a RIBBON_TOOLS entry; sectionTools adds the
//     profile actions only for a host that opts in (Shaper); createToolRibbon reads this one list (no second declaration in tool-ribbon.js);
//  2. iconMarkup(id): a standalone <svg> of an ICONS entry with the same viewBox / attributes as its <symbol> (ensureIconSymbols); every icon the ribbon
//     names has one; an unknown id throws (a caller bug, not a silent blank).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { RIBBON_SECTIONS, RIBBON_TOOLS, sectionTools } from '#ui/tool-ribbon.js';
import { iconMarkup, ensureIconSymbols } from '#ui/cursor-manager.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ── 1. sections ──
assert(Object.isFrozen(RIBBON_SECTIONS) && RIBBON_SECTIONS.every(Object.isFrozen), 'the sections are frozen data');
assert.deepStrictEqual(RIBBON_SECTIONS.map((s) => s.key), ['select', 'create', 'modify', 'inspect', 'constrain'], 'ribbon order');
assert.deepStrictEqual(RIBBON_SECTIONS.map((s) => s.label), ['Select', 'Create', 'Modify', 'Inspect', 'Constrain']);
assert.deepStrictEqual(RIBBON_SECTIONS.filter((s) => s.fixed).map((s) => s.key), ['select'], 'Select is the fixed section');
assert.deepStrictEqual(RIBBON_SECTIONS.filter((s) => s.defaultInBar != null).map((s) => [s.key, s.defaultInBar]), [['modify', 1], ['inspect', 1]]);
const all = RIBBON_SECTIONS.flatMap((s) => sectionTools(s, { profiles: true }));
assert.deepStrictEqual(new Set(all), new Set(RIBBON_TOOLS), 'the sections hold exactly the ribbon tools (each once)');
assert.strictEqual(all.length, RIBBON_TOOLS.length);
const modify = RIBBON_SECTIONS.find((s) => s.key === 'modify');
assert(!sectionTools(modify).some((t) => t.action === 'combine'), 'no profiles: no Combine');
assert.deepStrictEqual(sectionTools(modify, { profiles: true }).slice(-2).map((t) => t.action), ['combine', 'uncombine'], 'profiles: Combine / Uncombine after the Modify tools');
for (const s of RIBBON_SECTIONS.filter((x) => x.key !== 'modify')) assert.strictEqual(sectionTools(s, { profiles: true }), s.tools, s.key + ': no profile tools');
const ribbonSrc = fs.readFileSync(path.join(ROOT, 'packages/ui/tool-ribbon.js'), 'utf8');
assert.strictEqual((ribbonSrc.match(/key: 'constrain'/g) || []).length, 1, 'the sections are declared once');
assert(/RIBBON_SECTIONS\.map\(/.test(ribbonSrc), 'createToolRibbon builds from RIBBON_SECTIONS');

// ── 2. icons ──
const win = new Window();
const parse = (markup) => { const d = win.document.createElement('div'); d.innerHTML = markup; return d.firstElementChild; };
const ids = [...new Set(RIBBON_TOOLS.map((t) => t.icon).filter(Boolean))];
assert(ids.length > 10, 'the ribbon names its icons');
globalThis.document = win.document;
ensureIconSymbols(ids);
for (const id of ids) {
  const markup = iconMarkup(id);
  assert.strictEqual(typeof markup, 'string', id);
  const el = parse(markup);
  assert.strictEqual(el.tagName.toLowerCase(), 'svg', id + ': an <svg>');
  assert.strictEqual(el.getAttribute('xmlns'), 'http://www.w3.org/2000/svg', id + ': standalone (xmlns)');
  const sym = win.document.getElementById(id);
  for (const a of ['viewBox', 'preserveAspectRatio', 'fill', 'stroke-linecap', 'stroke-linejoin']) assert.strictEqual(el.getAttribute(a), sym.getAttribute(a), `${id}: ${a} as its <symbol>`);
  assert.strictEqual(el.innerHTML, sym.innerHTML, id + ': the same drawing as its <symbol>');
}
delete globalThis.document;
assert.throws(() => iconMarkup('icon-no-such'), /no icon "icon-no-such"/, 'an unknown icon id throws');

console.log(`ribbon-data-1177: ok (${RIBBON_SECTIONS.length} sections, ${ids.length} icons)`);
