// tests/dimension-flags-1161-node.test.js -- TASK 1161 (node; Shaper's Design tab through tests/helpers/node-app.js): the Dimension tool's PLACEMENT
// flags (__placing, __asksSecondPick, __newlyPlaced, __birthHistoryLength, __editing, ...: #core/constraints.js EDITOR_SESSION_KEYS) are editor session
// state. The owner's report had them in the saved document (d10, d11) and in every journal patch of d7-d11: serializeDocument copied the live object.
//  1. a dimension placed with the real tool (a line's length: tap, drop, value box, typed value, Enter): no editor key in the document or in the
//     journal (each snapshot goes through serializeDocument), while its value box is open and after;
//  2. a document with none of those keys serialises BYTE-IDENTICALLY to before (the stored constraint objects of every fixture document in tests/).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, createProfile, createNamedDesign } from './helpers/node-app.js';
import { serializeDocument } from '#core/document.js';
import { buildJournal } from '#core/journal.js';
import { EDITOR_SESSION_KEYS } from '#core/constraints.js';

const failures = [];
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failures.push(msg); };
const quiet = async (fn) => { const l = console.log, w = console.warn, i = console.info; console.log = () => {}; console.warn = () => {}; console.info = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; console.info = i; } };
const editorKeysIn = (json) => EDITOR_SESSION_KEYS.filter((k) => json.includes(JSON.stringify(k)));

// ---- 1. the real tool
const S = 'sketch-1';
const DOC = {
  version: 3, hosts: {},
  geometry: {
    joints: [['j_origin', { x: 0, y: 0, fixed: true, sketchId: S }], ['e', { x: -150, y: -200, fixed: false, sketchId: S }], ['f', { x: -50, y: -150, fixed: false, sketchId: S }]],
    shapes: [{ id: 'L5', type: 'line', joints: ['e', 'f'], sketchId: S }],
    constraints: [], sketches: [{ id: S, name: 'Sketch 1', visible: true }], activeSketchId: S, groups: [], profiles: [], parameters: [],
  },
};
const profile = await createProfile();
await createNamedDesign(profile, 'shaper', 'Dim flags 1161', DOC);
const app = await open({ host: 'shaper', profile });
try {
  const st = app.state, svg = app.svg;
  Object.assign(st.view, { x: -100, y: -175, w: 400 }); const rc = svg.getBoundingClientRect(); st.view.h = st.view.w / (rc.width / rc.height);
  svg.setAttribute('viewBox', `${st.view.x - st.view.w / 2} ${st.view.y - st.view.h / 2} ${st.view.w} ${st.view.h}`);
  app.frames(2);
  const boxOpen = () => { const el = app.document.getElementById('dimInput'); return !!(el && !el.classList.contains('hidden')); };
  const docJson = () => JSON.stringify(serializeDocument(st));
  const journalJson = () => JSON.stringify(buildJournal(st.history, st));
  app.tool('dim');
  const onLine = app.toScreen(-100, -175), drop = app.toScreen(-80, -215);
  await quiet(() => { app.click(onLine.x, onLine.y); app.move(drop.x, drop.y); });
  const live = st.constraints.find((c) => c.type === 'distance');
  check(!!live && live.__placing === true && live.__asksSecondPick === true, 'the line\'s length preview is being placed (the live record carries the tool\'s flags)');
  check(editorKeysIn(docJson()).length === 0, `while it is placed: no editor key in the document (${editorKeysIn(docJson())})`);
  await quiet(() => app.click(drop.x, drop.y));
  check(boxOpen() && live.__newlyPlaced === true, 'dropped: its value box is open, the record is newly placed');
  check(editorKeysIn(docJson()).length === 0, `with the value box open: no editor key in the document (${editorKeysIn(docJson())})`);
  await quiet(() => { app.type('50'); app.enter(); });
  check(!boxOpen() && Math.abs(live.value - 50) < 1e-9, `typed 50 + Enter: the dimension is 50 (${live.value})`);
  check(editorKeysIn(docJson()).length === 0, `after Enter: no editor key in the document (${editorKeysIn(docJson())})`);
  check(editorKeysIn(journalJson()).length === 0, `no editor key in the journal (${editorKeysIn(journalJson())})`);
} finally {
  await app.close();
}

// ---- 2. byte identity: the serialisation before task 1161, on the stored constraint objects of every document in the tests' JSON files (fixtures,
// reports, goldens; a document nested in a project / report too). One with none of the editor keys: byte-identical. One that carries them (saved by
// the bug: earlier owner reports): byte-identical to the old output with exactly those keys left out.
const before = (cs) => cs.map((c) => ({ ...c, joints: c.joints ? [...c.joints] : undefined, shapes: c.shapes ? [...c.shapes] : undefined }));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const files = [];
const walk = (dir) => { for (const n of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, n.name); if (n.isDirectory()) { if (n.name !== 'node_modules') walk(p); } else if (n.name.endsWith('.json')) files.push(p); } };
walk(ROOT);
const docsIn = (o, depth, out) => { if (!o || typeof o !== 'object' || depth > 6) return out; if (o.geometry && Array.isArray(o.geometry.constraints)) { out.push(o); return out; } for (const v of Object.values(o)) docsIn(v, depth + 1, out); return out; };
let docs = 0, constraints = 0, same = 0, flagged = 0;
for (const f of files) {
  let json; try { json = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; } // a .json that is not JSON text (none today) holds no document
  for (const doc of docsIn(json, 0, [])) {
    const g = doc.geometry;
    const state = { joints: new Map((g.joints || []).map((e) => (Array.isArray(e) ? e : [e.id, e]))), shapes: g.shapes || [], constraints: g.constraints, sketches: g.sketches, activeSketchId: g.activeSketchId, groups: g.groups, profiles: g.profiles, parameters: g.parameters };
    docs++; constraints += g.constraints.length;
    const then = JSON.stringify(before(g.constraints));
    const carries = editorKeysIn(then).length > 0;
    if (carries) flagged++;
    const want = carries ? JSON.stringify(JSON.parse(then).map((c) => { for (const k of EDITOR_SESSION_KEYS) delete c[k]; return c; })) : then;
    const now = JSON.stringify(serializeDocument(state).geometry.constraints);
    if (now === want) same++; else check(false, `byte-identical constraints: ${path.relative(ROOT, f)}`);
  }
}
check(docs >= 100 && same === docs, `2: ${same} of ${docs} documents in ${files.length} JSON files (${constraints} constraints; ${flagged} carried editor keys, now left out) serialise byte-identically`);

if (failures.length) { console.log(`\n${failures.length} FAILED`); process.exit(1); }
console.log('\ndimension-flags-1161-node: all checks passed');
