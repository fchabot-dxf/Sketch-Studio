// tests/audits/undo-audit-1057-tabs.mjs — TASK 1057 (AUDIT ONLY, outside the gate): undo history and the DOCUMENT TABS (rows T-01..T-03): a new tab,
// a TEMPLATE (it opens as a new tab: #ui/document-buffer-core.js loadUntitled, "not an edit: the undo history stays empty"), and a switch back to the
// first tab (its history is kept in its tab record: document-buffer-core.js TAB_BUFFER_FIELDS 'history', 'redoStack').
// SketchStudio in Node with the shared sidebar (the tab strip, the file menu). Run: node tests/audits/undo-audit-1057-tabs.mjs
import * as K from './undo-audit-1057-kit.js';
const { openBlank, quiet, theApp, line, docOf, same, diff, hist, redoLen, row, UNDO, REDO_Y } = K;
const A = () => theApp();
const q = (sel) => A().document.querySelector(sel);
const qa = (sel) => [...A().document.querySelectorAll(sel)];
const pressQ = (sel, ms = 80) => quiet(async () => { const e = q(sel); if (!e) throw new Error('no ' + sel); A().press(e); await A().pause(ms); A().frames(2); });
const tabs = () => qa('.sk-doctab').map((t) => (t.classList.contains('active') ? '*' : '') + (t.querySelector('.sk-doctab-name') || {}).textContent).join(' | ');
const toTab = (i) => quiet(async () => { const m = qa('.sk-doctab-main')[i]; if (!m) throw new Error('no tab ' + i + ' (tabs: ' + tabs() + ')'); A().press(m); await A().pause(700); A().frames(3); });
/** + (a new tab): the ONE template modal opens (project-actions.js newDesign); its "Blank design" card */
const newBlankTab = async () => { await pressQ('.sk-doctab-new', 300); await pressQ('.sk-tp-card[data-template="blank"]', 700); };
const stacks = () => `U${hist()} R${redoLen()}`;
// the shared sidebar WITH the document tab strip, mounted as every page's app chrome mounts it (#ui/app-chrome.js: documentTabs defaults to true; node-app's
// `sidebar` option mounts it without the strip). account: null = no Google account object (the fake session is not needed in node).
async function openTabs() {
  await openBlank();
  await quiet(async () => {
    const { mountProjectSidebar } = await import('#ui/sidebar-projects.js');
    const d = A().document; const header = d.createElement('header'); d.body.insertBefore(header, d.body.firstChild); // the strip goes below the host's <header>
    const sb = mountProjectSidebar({ appId: 'sketchstudio', getBuffer: () => A().buffer, store: A().store, importFile: A().importFile, documentTabs: true, account: null });
    header.appendChild(sb.el); // the host appends the button after the mount call (tests/document-tabs-ui-node.test.js E)
    await A().pause(700); A().frames(3);
  });
}

async function T01() {
  await openTabs();
  await line([-40, 0], [20, 10]); await line([-40, 20], [20, 30]);
  const d1 = docOf(), s1 = stacks();
  await UNDO(); const d1u = docOf(), s1u = stacks(); // tab 1: one step undone (a Redo branch to keep)
  await newBlankTab(); const s2 = stacks(), t2 = tabs();
  await line([-10, -30], [30, -30]); const d2 = docOf(), s2d = stacks(); await quiet(() => A().pause(300));
  await toTab(0); const back = docOf(), sb = stacks(), tb = tabs();
  await REDO_Y(); const r = docOf();
  await UNDO(); await UNDO(); const u2 = docOf();
  await toTab(1); const other = docOf(), so = stacks();
  row('T-01', `tab 1: 2 lines (${s1}), Ctrl+Z (${s1u}) | + new tab (Blank design): ${t2}, stacks ${s2} | a line drawn there (${s2d}) | back on tab 1: ${tb}, document ${same(back, d1u) ? 'SAME as left' : 'DIFF ' + diff(d1u, back)}, stacks ${sb} | Ctrl+Y there ${same(r, d1) ? 'gives the 2 lines back (exact)' : 'DIFF ' + diff(d1, r)} | 2x Ctrl+Z on tab 1 then tab 2 shown: tab 2 ${same(other, d2) ? 'UNTOUCHED' : 'CHANGED ' + diff(d2, other)} stacks ${so}`);
}
async function T02() {
  await openTabs();
  await line([-40, 0], [20, 10]); const d1 = docOf(), s1 = stacks();
  await pressQ('.sk-sidebar-btn'); await pressQ('[data-action="templates"]');
  for (let i = 0; i < 100 && !q('.sk-tp-grid[data-previews="ready"]'); i++) await quiet(() => A().pause(50));
  const card = qa('.sk-tp-card').find((c) => c.dataset.template && c.dataset.template !== 'blank'); const tid = card && card.dataset.template;
  if (!card) { row('T-02', 'no template card'); return; }
  await quiet(async () => { A().press(card); await A().pause(150); });
  const openBtn = q('.sk-tp-start .sk-tp-open'); if (openBtn) await quiet(async () => { A().press(openBtn); await A().pause(300); A().frames(3); });
  const dT = docOf(), sT = stacks(), tT = tabs(), cT = K.census();
  const canU = !!(q('#btn-undo') && !q('#btn-undo').disabled);
  await UNDO(); const dTu = docOf();
  await toTab(0); const back = docOf(), sb = stacks();
  await UNDO(); const u = docOf();
  row('T-02', `tab 1: a line (${s1}) | Templates..., "${tid}", Open: tabs ${tT}, the template ${cT} stacks ${sT}, footer Undo ${canU ? 'ENABLED' : 'disabled'} | Ctrl+Z on the template tab ${same(dTu, dT) ? 'does nothing' : 'CHANGED ' + diff(dT, dTu)} | back on tab 1: ${same(back, d1) ? 'SAME' : 'DIFF ' + diff(d1, back)} stacks ${sb}, Ctrl+Z there ${u.shapes.length === 0 ? 'removes the line (its history kept)' : 'did not undo the line: ' + diff(d1, u)}`);
}
async function T03() {
  // a tab switch WHILE a step is mid-draw (the Line tool after its 1st click)
  await openTabs();
  await line([-40, 0], [20, 10]); const s1 = stacks();
  await newBlankTab();
  await toTab(0);
  await K.tool('line'); await K.click(-30, -30); const sMid = stacks();
  await toTab(1); const s2 = stacks();
  await toTab(0); const sBack = stacks(), dBack = docOf(), cBack = K.census(), tBack = A().state.currentTool;
  await UNDO(); const u = docOf();
  row('T-03', `tab 1: a line (${s1}), a 2nd tab opened, back on tab 1, Line tool 1st click (${sMid}) | switch to tab 2 (${s2}) and back (${sBack}): tab 1 ${cBack}, tool ${tBack} | Ctrl+Z then: ${u.shapes.length === 0 ? 'removes the line' : diff(dBack, u)} | stale refs ${K.danglingRefs().join('; ') || 'none'}`);
}
for (const [id, fn] of [['T-01', T01], ['T-02', T02], ['T-03', T03]]) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(id)) continue;
  try { await fn(); } catch (e) { row(id, 'PROBE THREW ' + e.stack.split('\n').slice(0, 3).join(' / ')); }
}
await K.closeAll();
