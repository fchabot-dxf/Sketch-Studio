// tests/diagnostic-log-sections-1135.test.js — TASK 1135: the report's ONE extension point, registerReportSection(name, fn).
//  (a) a host that registers nothing: a report with NO `sections` key, in both forms (full and compact): the keys it always had, byte for byte
//  (b) a registered section: `sections: { name: its result }` in the full report and in the compact one ("Copy Report"), as given
//  (c) a section that throws is told ({ error }), never dropped silently; unregister removes it
import assert from 'node:assert';

globalThis.window = { addEventListener() {}, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, scrollX: 0, scrollY: 0 };
globalThis.document = { addEventListener() {}, querySelector: () => null, getElementById: () => null };
globalThis.location = { href: 'http://test/' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node-test' }, configurable: true });

const { createSketch } = await import('./harness/sketch.js');
const diag = await import('#ui/diagnostic-log.js');
const sk = createSketch();
const opts = { appId: 'test', getState: sk.state };

const none = diag.buildReport(opts), noneCompact = diag.buildCompactReportFor(opts);
assert.ok(!('sections' in none) && !('sections' in noneCompact), '(a) no sections key when nothing is registered');
assert.deepStrictEqual(Object.keys(none), ['app', 'url', 'ua', 't', 'viewport', 'touchTrace', 'log', 'document', 'journal', 'session', 'settings', 'trimmed'], '(a) the full report keeps its keys, in order');

const off = diag.registerReportSection('cam', () => ({ operations: [1, 2], note: 'x' }));
const withFull = diag.buildReport(opts), withCompact = diag.buildCompactReportFor(opts);
assert.deepStrictEqual(withFull.sections, { cam: { operations: [1, 2], note: 'x' } }, '(b) the full report carries the section');
assert.deepStrictEqual(withCompact.sections, { cam: { operations: [1, 2], note: 'x' } }, '(b) the compact report carries it too');
assert.deepStrictEqual(Object.keys(withFull).filter((k) => k !== 'sections'), Object.keys(none), '(b) nothing else changed');
assert.ok(diag.reportToText(withCompact).includes('"sections":{"cam":'), '(b) in the copied text');

const off2 = diag.registerReportSection('bad', () => { throw new Error('boom'); });
assert.deepStrictEqual(diag.buildReport(opts).sections.bad, { error: 'boom' }, '(c) a throwing section is told, not dropped');
off(); off2();
assert.ok(!('sections' in diag.buildReport(opts)), '(c) unregistered: the report is as before');
console.log('diagnostic-log-sections-1135: ok');
