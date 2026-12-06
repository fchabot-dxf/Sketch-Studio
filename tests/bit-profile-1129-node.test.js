// tests/bit-profile-1129-node.test.js — TASK 1129 (owner 2026-12-06: "Make bit profile bigger or easier to see"): a bit's picture is DRAWN by ONE function
// (apps/shaper/src/bit-profile.js) from the bit's real profile (#core/cutter-profile.js through tool-table.js recordFieldsOf); there is no second icon set.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bitProfilePath, bitProfileSvg, typeProfileSvg, BIT_PROFILE_BOX } from '../apps/shaper/src/bit-profile.js';
import { BIT_CATALOGUE, normalizeBit } from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const pathOf = (id) => bitProfilePath(normalizeBit(BIT_CATALOGUE.find((e) => e.id === id)));
const pts = (d) => d.slice(1).split('L').map((p) => p.split(' ').map(Number));

// 1. the shapes differ: an end mill, a ball nose and a tapered ball nose are three different paths (and every type of the catalogue differs from the others)
const em = pathOf('cat-em-1-8in'), bn = pathOf('cat-bn-1-8in'), tb = pathOf('cat-tbn-1-8in-3.5-1-4in');
ok(em && bn && tb && new Set([em, bn, tb]).size === 3, 'end mill, ball nose, tapered ball nose: three different paths');
const typePaths = CUTTER_SHAPES.map((t) => bitProfilePath(normalizeBit(BIT_CATALOGUE.find((e) => e.type === t.id))));
ok(typePaths.every(Boolean) && new Set(typePaths).size === CUTTER_SHAPES.length, 'every bit type draws its own path');

// 2. drawn from the REAL profile: the end mill's floor is flat, the ball nose's is round, a V-bit its angle
const bottomY = (d) => Math.max(...pts(d).map((p) => p[1]));
const flatFloor = (d) => pts(d).filter((p) => Math.abs(p[1] - bottomY(d)) < 0.05).length;
ok(flatFloor(em) > flatFloor(bn) * 3, 'an end mill has a flat floor, a ball nose a round one');
ok(pathOf('cat-vbit-60') !== pathOf('cat-vbit-90'), 'a 60 and a 90 degree V-bit differ (the real angle is drawn)');

// 3. shape first: every bit FILLS the box (its widest or its tallest point reaches the padding), inside the box
const { width, height, pad } = BIT_PROFILE_BOX;
for (const e of BIT_CATALOGUE) {
  const p = pts(bitProfilePath(normalizeBit(e))), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  ok(Math.min(...xs) >= pad - 0.06 && Math.max(...xs) <= width - pad + 0.06 && Math.min(...ys) >= pad - 0.06 && Math.max(...ys) <= height - pad + 0.06, e.id + ': inside the box');
  ok(Math.abs(Math.max(...ys) - (height - pad)) < 0.06, e.id + ': tip on the box floor');
  ok(Math.abs((Math.max(...xs) - Math.min(...xs)) - (width - 2 * pad)) < 0.2 || Math.abs((Math.max(...ys) - Math.min(...ys)) - (height - 2 * pad)) < 0.2, e.id + ': fills the box');
}

// 4. the svg: ONE open path in a 24 x 40 box; a bit without a profile draws an empty box of the same size
const svg = bitProfileSvg(normalizeBit(BIT_CATALOGUE[0]));
ok(svg.includes('class="bit-prof"') && svg.includes(`viewBox="0 0 ${width} ${height}"`) && (svg.match(/<path /g) || []).length === 1, 'one svg, one path');
ok(!bitProfileSvg(normalizeBit({ type: 'bowl', diameter: 6 })).includes('<path'), 'a bowl bit without a corner radius: no guessed picture');
ok(typeProfileSvg('ballnose').includes(bn), 'a TYPE\'s picture is its first catalogue bit\'s');

// 5. one source: the shapes carry no icon markup; the three callers use the one function
ok(CUTTER_SHAPES.every((t) => !('icon' in t)), 'CUTTER_SHAPES declares no icon (no second set)');
const src = (f) => fs.readFileSync(new URL(`../apps/shaper/src/${f}`, import.meta.url), 'utf8');
ok(/bitProfileSvg\(bit\)/.test(src('cut-panel.js')) && /bitProfileSvg|typeProfileSvg/.test(src('tool-table-window.js')) && !/\.icon\b/.test(src('tool-table-window.js')), 'the card and My bits draw through bit-profile.js');
console.log(`bit-profile-1129-node: ${checks} checks pass`);
