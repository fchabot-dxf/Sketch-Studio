// tests/esp-panel-1180-node.test.js: TASK 1180, the ESP Panel's Design profile and adapter (packages/ui/esp-panel-design.js), no browser.
//  1. the Tools page follows the user's own bar (ribbon-layout.js): his order, the tools in his bar first, then the ones he keeps in the dropdown;
//  2. every skin source exists in the hosts' own CSS (a variable defined in sketcher.css, which every host links; a selector the shared chrome paints);
//  3. the "Connect ESP panel" row exists only in SketchStudio's and Shaper's Settings (its tab too), and only those two hosts wire the board;
//  4. the board's values write the SAME state the on-screen controls write (one setter each), in the document unit, with no undo step;
//  5. nothing of the vendored client is imported statically: only the setting's first "on" imports it.
import './helpers/no-network.js';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const win = new Window();
globalThis.window = win; globalThis.document = win.document; globalThis.localStorage = win.localStorage; globalThis.getComputedStyle = win.getComputedStyle.bind(win);

const SettingsManager = (await import('#core/settings-manager.js')).default;
const { createEngine } = await import('#core/constraint-solver.js');
const { createSketchState } = await import('#core/sketch-state.js');
const { RIBBON_SECTIONS, sectionTools, ribbonToolId } = await import('#ui/tool-ribbon.js');
const { saveSection } = await import('#ui/ribbon-layout.js');
const { designProfile, designAdapter, sectionInUserOrder, DESIGN_SKIN, ESP_PANEL_SETTING } = await import('#ui/esp-panel-design.js');
const { createStylePanel } = await import('#ui/style-panel.js');
const { filletRadius } = await import('#ui/input-handlers/fillet-tool.js');
const { offsetDistance } = await import('#ui/input-handlers/offset-tool.js');

// ── 1. the user's bar ──
const create = RIBBON_SECTIONS.find((s) => s.key === 'create');
const ids = sectionTools(create).map(ribbonToolId);
assert.deepStrictEqual(sectionInUserOrder('sketchstudio', create).map(ribbonToolId), ids, 'no saved layout: the declared order');
const order = [ids[3], ids[0], ...ids.filter((_, i) => i !== 0 && i !== 3)];
saveSection('sketchstudio', 'create', { order, off: new Set([ids[0]]) }); // the user moved Circle first and took Line out of his bar
const userOrder = sectionInUserOrder('sketchstudio', create).map(ribbonToolId);
assert.deepStrictEqual(userOrder, [...order.filter((id) => id !== ids[0]), ids[0]], 'his order, his bar first, the dropdown-only Line last');
const toolsPanel = designProfile({ hostId: 'sketchstudio' }).panels.find((p) => p.id === 'tools');
const toolItems = toolsPanel.items();
// TASK 1189c: Tools page uses Palette 1.03 sliding rows (no section titles), edge-to-edge dividers between rows, Select + vertical divider leading Create
assert.deepStrictEqual(toolItems.map((it) => it.type), ['row', 'divider', 'row', 'divider', 'row', 'divider', 'row'], '4 sliding rows separated by edge-to-edge dividers (no section headers)');
const rows = toolItems.filter((it) => it.type === 'row');
assert.deepStrictEqual(rows.map((r) => r.id), ['create', 'modify', 'inspect', 'constrain'], 'each sliding row has id = its section.key');
for (const r of rows) {
  assert.deepStrictEqual([r.scroll, r.show, r.icon, r.labels], ['x', 3.5, 54, false], `row ${r.id}: scroll x, show 3.5, icon 54, labels false`);
  for (const it of r.items) assert(['button', 'toggle', 'divider'].includes(it.type), `row ${r.id}: only buttons, toggles and dividers allowed (got ${it.type})`);
}
const createRow = rows.find((r) => r.id === 'create');
assert.strictEqual(createRow.items[0].id, 'tool.select', 'Select leads the Create sliding row');
assert(createRow.items[0].thumb && !createRow.items[0].icon, 'Select uses colour thumb only');
assert.deepStrictEqual(createRow.items[1], { type: 'divider' }, 'vertical divider immediately follows Select inside the sliding row');
for (const r of rows) for (const it of r.items) {
  if (it.type === 'button' && it.id !== 'tool.select') assert(it.icon && !it.thumb, `${it.id}: non-Select tool stays tinted icon (no thumb)`);
}
assert.deepStrictEqual(createRow.items.slice(2).map((t) => t.id), userOrder.map((id) => sectionTools(create).find((t) => ribbonToolId(t) === id).shortcut), 'the board\'s Create tiles = his order (ids = shortcut ids)');
assert.deepStrictEqual(sectionInUserOrder('shaper', create).map(ribbonToolId), ids, 'per app: Shaper keeps its own (declared) layout');
const shaperModify = designProfile({ hostId: 'shaper', profiles: true }).panels.find((p) => p.id === 'tools').items().find((r) => r.id === 'modify').items.map((t) => t.id);
const studioModify = designProfile({ hostId: 'sketchstudio' }).panels.find((p) => p.id === 'tools').items().find((r) => r.id === 'modify').items.map((t) => t.id);
assert(shaperModify.includes('sketch.combine') && !studioModify.includes('sketch.combine'), 'Combine only where the host opts in to profiles');
assert.strictEqual(DESIGN_SKIN.buttons, 'flat', 'skin.buttons is flat (buttons without a face)');
saveSection('sketchstudio', 'create', null);

// ── 2. the skin's sources ──
const sketcherCss = read('packages/ui/sketcher.css');
const chromeSrc = read('packages/ui/tool-ribbon.js') + read('packages/ui/app-header.js');
for (const host of ['sketchstudio', 'shaper']) assert(/packages\/ui\/sketcher\.css/.test(read(`apps/${host}/index.html`)), `${host} links sketcher.css`);
for (const [token, src] of Object.entries(DESIGN_SKIN)) {
  if (typeof src === 'string' && src.startsWith('--')) assert(new RegExp(`${src}\\s*:`).test(sketcherCss), `skin.${token}: ${src} is defined in sketcher.css`);
  else if (src && src.from) {
    for (const sel of src.from.split(',')) {
      const classes = sel.match(/\.[a-z][\w-]*/g) || [];
      if (!classes.length) { assert.strictEqual(sel.trim(), 'body', `skin.${token}: ${sel}`); continue; }
      for (const c of classes) if (c !== '.active') assert(chromeSrc.includes(c.slice(1)), `skin.${token}: ${c} is painted by the shared chrome`);
    }
  }
}
assert(DESIGN_SKIN.sectionInk && DESIGN_SKIN.sectionRule, 'sectionInk / sectionRule are mapped (the vendored client takes them)');
assert(/'sectionInk', 'sectionRule'/.test(read('packages/ui/vendor/esp-panel/panelProfile.js')), 'the vendored client knows sectionInk / sectionRule');

// ── 3. the row, in SketchStudio and Shaper only ──
for (const host of ['sketchstudio', 'shaper', 'penplotter', 'trace']) {
  const panel = createStylePanel({ hostId: host });
  const has = host === 'sketchstudio' || host === 'shaper';
  assert.strictEqual(!!panel.rowOf(ESP_PANEL_SETTING), has, `${host}: the row ${has ? 'exists' : 'is absent'}`);
  assert.strictEqual(!!panel.el.querySelector('.sk-style-tab[data-tab="esp"]'), has, `${host}: the ESP panel tab ${has ? 'exists' : 'is absent'}`);
  if (has) assert.strictEqual(panel.rowOf(ESP_PANEL_SETTING).querySelector('input').type, 'checkbox');
  panel.destroy();
}
assert.strictEqual(SettingsManager.getDefault(ESP_PANEL_SETTING), false, 'off by default');
const { isSyncedSetting } = await import('#core/settings-manager.js');
assert.strictEqual(isSyncedSetting(ESP_PANEL_SETTING), false, 'a per-device choice: not synced');
assert(/mountEspPanelSetting\(\{ hostId: 'sketchstudio'/.test(read('apps/sketchstudio/main.js')), 'SketchStudio wires the board');
assert(/mountEspPanelSetting\(\{ hostId: 'shaper'/.test(read('apps/shaper/src/main.js')), "Shaper's website wires the board (main.js, which has the Settings row)");
assert(/mountEspPanel\(\{ state, ribbon/.test(read('apps/shaper/src/shaper-app.js')), 'shaper-app.js mounts what its page gives (the Fusion panel: nothing)');
for (const f of ['apps/shaper/src/shaper-app.js', 'apps/shaper/src/fusion-main.js']) assert(!read(f).includes("'#ui/esp-panel-design.js'"), `${f}: does not import the board (the Fusion panel's graph stays without it)`);
for (const f of ['apps/penplotter/src/main.js', 'apps/penplotter/src/sketch-stage.js', 'apps/trace/src/app.js', 'apps/trace/src/edit-view.js']) assert(!read(f).includes('esp-panel'), `${f}: no ESP panel`);

// ── 4. the board's values write the on-screen controls' state ──
const engine = createEngine(null); engine.init();
const state = createSketchState(engine, { x: 0, y: 0, w: 200, h: 200 });
const adapter = designAdapter({ state });
const histBefore = state.history.length;
adapter.set('polygon.sides', 12);
assert.strictEqual(state.polygonSides, 12, 'Sides: state.polygonSides');
assert.strictEqual(localStorage.getItem('sk-polygon-sides'), '12', 'Sides: remembered as the Polygon box remembers it');
adapter.set('polygon.sides', 500);
assert.strictEqual(adapter.get('polygon.sides'), 64, 'Sides: clamped to POLYGON_SIDES (the board shows the app\'s value)');
const polySrc = read('packages/ui/input-handlers/polygon-tool.js');
assert.strictEqual((polySrc.match(/localStorage\.setItem\(SIDES_KEY/g) || []).length, 1, 'one write of the remembered sides');
assert(/rememberPolygonSides\(state, sides\)/.test(polySrc), 'the Polygon box writes through the same rememberPolygonSides');

SettingsManager.set('DOC_UNIT', 'mm', { persist: false });
adapter.set('fillet.radius', 3);
assert.strictEqual(filletRadius(), 3, 'Radius (mm): the radius the next fillet opens with');
adapter.set('offset.distance', 4);
assert.strictEqual(offsetDistance(), 4, 'Distance (mm): the distance the next offset opens with');
SettingsManager.set('DOC_UNIT', 'in', { persist: false });
adapter.set('fillet.radius', 0.5);
assert.strictEqual(filletRadius(), 12.7, 'Radius in an inch document: 0.5 in = 12.7 mm');
assert.strictEqual(adapter.get('fillet.radius'), 0.5, 'shown in the document unit');
adapter.set('offset.distance', 0.25);
assert.strictEqual(offsetDistance(), 6.35, 'Distance in an inch document');
adapter.set('offset.distance', 0);
assert.strictEqual(offsetDistance(), 6.35, 'a distance of 0 is refused (the board then shows the app\'s value)');
SettingsManager.set('DOC_UNIT', 'mm', { persist: false });

adapter.set('rect.mode', 'rect-center');
assert.strictEqual(state.rectMode, 'rect-center', 'Rect type: state.rectMode');
adapter.set('rect.mode', 'no-such-mode');
assert.strictEqual(state.rectMode, 'rect-center', 'an unknown variant is refused');
adapter.set('slot.mode', 'slot-overall');
assert.strictEqual(adapter.get('slot.mode'), 'slot-overall', 'Slot type');
const ribbonSrc = read('packages/ui/tool-ribbon.js');
assert(/if \(state\) chooseToolVariant\(state, t, v\.mode\)/.test(ribbonSrc), 'the ribbon\'s variant menu writes through the same chooseToolVariant');
assert.strictEqual((ribbonSrc.match(/state\[t\.modeKey\] = /g) || []).length, 1, 'one write of a tool variant');

adapter.set('setting.SHOW_GRID', false);
assert.strictEqual(SettingsManager.get('SHOW_GRID'), false, 'Show Grid: the setting');
adapter.set('setting.GRID_MODE', 'points');
assert.strictEqual(SettingsManager.get('GRID_MODE'), 'points', 'Grid Style: the setting');
assert.strictEqual(adapter.get('setting.GRID_MODE'), 'points');
assert.strictEqual(state.history.length, histBefore, 'tool settings record no undo step');

// ── 5. the vendored client loads only when turned on, and boardSettings is declared once for SketchStudio & Shaper only ──
const designSrc = read('packages/ui/esp-panel-design.js');
assert(!/^import[^;]*vendor\/esp-panel/m.test(designSrc), 'no static import of the vendored client');
assert.strictEqual((designSrc.match(/import\('\.\/vendor\/esp-panel\/panelProfile\.js'\)/g) || []).length, 1, 'one dynamic import, in start()');
for (const f of ['espPanel.js', 'panelProfile.js']) assert(fs.existsSync(path.join(ROOT, 'packages/ui/vendor/esp-panel', f)), f + ' vendored');
assert(/1b2b7e10986649b824de2424aa5e2cdfda091d4d/.test(read('packages/ui/vendor/esp-panel/README.txt')), 'the README names the esp32-lab commit');
// TASK 1189: boardSettings declared once in esp-panel-design.js with kind 'toolbar' (not 'tools'), absent in Pen Plotter and Trace
assert.strictEqual((designSrc.match(/link\.boardSettings\(/g) || []).length, 1, 'one boardSettings declaration, in mountEspPanelSetting');
assert(/kind:\s*'toolbar'/.test(designSrc) && !/kind:\s*'tools'/.test(designSrc), "tools type uses PANEL_TYPES kind 'toolbar' (not 'tools')");
assert(/default:\s*'tools'/.test(designSrc), "default board mode is 'tools'");
assert(!designSrc.includes('getBoundingClientRect') && !designSrc.includes("setAttribute('data-esp-placed'"), 'boardSettings uses fixed BOARD_WINDOW_LAYOUT table, never getBoundingClientRect or mutating data-esp-placed');
for (const host of ['penplotter', 'trace']) {
  const dir = path.join(ROOT, 'apps', host);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(dir).filter((p) => /\.(js|mjs|html)$/.test(p))) {
    assert(!fs.readFileSync(f, 'utf8').includes('boardSettings'), `${path.relative(ROOT, f)}: no boardSettings in ${host}`);
  }
}

console.log(`esp-panel-1180-node: ok (Create in his order ${userOrder.join(' ')}; skin ${Object.keys(DESIGN_SKIN).length} tokens)`);
