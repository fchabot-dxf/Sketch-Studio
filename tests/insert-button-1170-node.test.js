// tests/insert-button-1170-node.test.js — TASK 1170: Shaper's Prepare INSERT section is ONE plain button, 'Mesh' (the image -> relief generator moved to its own
// app: Shaper only imports the STL it makes). No hold menu, no image entry, no network call to a model host.
import { readFileSync, readdirSync } from 'node:fs';
import { hintLabel } from '../apps/shaper/src/param-hints.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL ' + m); } else console.log('ok   ' + m); };

ok(hintLabel('insertStlTool') === 'Mesh', "the Insert button's label is 'Mesh'");
const main = readFileSync(new URL('../apps/shaper/src/main.js', import.meta.url), 'utf8');
const at = main.indexOf('function insertStlGroup');
const group = main.slice(at, at + main.slice(at).search(/\r?\n}\r?\n/));
ok(group.includes("id: 'prepare-insert-stl'") && !/\bmenu\s*:/.test(group), 'the Insert button has no hold menu');
ok(!/image/i.test(group), 'the Insert button has no image entry');
const dir = new URL('../apps/shaper/src/', import.meta.url);
const src = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
ok(!/jsdelivr|huggingface/i.test(src), 'no jsdelivr / huggingface call in apps/shaper/src');
process.exit(fails ? 1 : 0);
