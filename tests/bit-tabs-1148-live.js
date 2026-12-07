// tests/bit-tabs-1148-live.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1148 (owner 2026-12-06, iPad + phone screenshots: "My bits
// should also have tabs organisation"; "in the tool drop down bowl bit have too much label") in the real Shaper page: one phase per screen (the thin files
// tests/bit-tabs-1148-{desktop,phone,ipad}-live.test.js: desktop 1280 x 800 mouse, phone 390 x 844 touch, iPad 820 x 1180 touch).
// The table holds the user's bits of every one of the six types, the LONGEST label of each (the catalogue's longest name per type, so a bowl bit's
// "3/4 in bowl bit, 1/4 in radius" and a tapered bit's "1/32 in 6.2° tapered end mill, 1/8 in shank" are the rows measured):
//  1. one type of bits only (the first-use list): no strip in the Tool menu.
//  2. all six: the Tool menu's strip has the six declared tabs (the declared order); on each tab the ROWS' boxes do not intersect, each row's name and size line lie inside it
//     (a row grows with its text), nothing runs sideways; the size line is the one rule's (tool-table.js bitSummary); the menu is as wide as the screen allows (the phone's:
//     the card's own width, over the card); a touch screen: tabs and rows >= 44 px tall.
//  3. a bit chosen from another tab is the operation's bit; the menu then opens on the tab of that bit.
//  4. My bits (opened from the menu): its intro is one short line; its list has the same strip (only the types of the table), the rows of the open tab, their boxes do not
//     intersect, the size line (the other unit in brackets); the catalogue has its six tabs.
// Screenshots to .evidence/1148/ (EVIDENCE_DIR overrides): the open Tool menu (on the bowl bit tab) and My bits' list on the bowl bit tab.
import assert from 'node:assert';
import path from 'node:path';
import { sleep } from './helpers/cdp-browser.js';
import { openPocketPage } from './helpers/pocket-live.js';
import { DEFAULT_BITS, BIT_CATALOGUE, catalogueCopy, bitSummary, normalizeBit } from '../apps/shaper/src/tool-table.js';
import { CUTTER_SHAPES } from '../apps/shaper/src/shaper.js';
import { bitTabLive } from './bit-menu-1148.js';

const TYPES = CUTTER_SHAPES.map((t) => t.id);
/** The user's table for the measures: the five default end mills, then the LONGEST named catalogue entry of each other type (and of the end mills: "1/32 in end mill" is
 *  not longer than the defaults, so none is added), as the user's own copies. */
export function longestBits() {
  const bits = DEFAULT_BITS.map((b) => ({ ...b }));
  for (const type of TYPES.slice(1)) {
    const e = BIT_CATALOGUE.filter((x) => x.type === type).sort((a, b) => (b.name + bitSummary(b, { other: true })).length - (a.name + bitSummary(a, { other: true })).length)[0];
    bits.push(catalogueCopy(e, bits));
  }
  return bits;
}

export async function bitTabsPhase({ kind }) { // 'desktop' | 'phone' | 'ipad'
  const phone = kind === 'phone', touch = kind !== 'desktop';
  const t = await openPocketPage({ tag: `1148-${kind}`, phone, evidenceDir: path.resolve(process.env.EVIDENCE_DIR || '.evidence/1148') });
  if (!t) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { evalJs, waitFor, clickElRaw, clickEl, shot, openMode, draw, pickType, send } = t;
  const D = kind;
  try {
    if (kind === 'ipad') { // an iPad upright: 820 x 1180, a finger (coarse pointer), the header's stage tabs (it is wider than a phone's 640)
      await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await sleep(500);
    }
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`); // first use: the five end mills
    await draw();
    await openMode('prepare');
    await sleep(500);
    await t.clickWorldRaw(0, 35);
    await pickType('pocket', { bit: false });
    await waitFor(`!document.querySelector('.cut-actions').hidden`, D + ': the new Pocket is open');
    const toolTab = async () => { if (await evalJs(`!!document.querySelector('.cut-tab[data-tab="tool"]') && !document.querySelector('.cut-tabs').hidden`)) await clickElRaw('.cut-tab[data-tab="tool"]'); };
    const openMenu = async () => { await toolTab(); await clickElRaw('#prepare-panel .cut-bit-trigger'); await waitFor(`!document.querySelector('.cut-bit-pop').hidden`, D + ': the Tool menu'); await sleep(150); };
    // a press outside the card closes the menu (cut-panel.js onDocClick). On a phone the menu lies OVER the card, its Tool row under it: the press is the page's click outside the card
    const closeMenu = async () => { await evalJs(`document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))`); await waitFor(`document.querySelector('.cut-bit-pop').hidden`, D + ': a press outside the card closes the Tool menu'); };
    const tabsOf = (sel) => evalJs(`(() => { const bar = document.querySelector(${JSON.stringify(sel)}); return { hidden: bar.hidden, tabs: [...bar.querySelectorAll('.cut-tab')].map((b) => b.dataset.type), lit: [...bar.querySelectorAll('.cut-tab.is-active')].map((b) => b.dataset.type), h: [...bar.querySelectorAll('.cut-tab')].map((b) => Math.round(b.getBoundingClientRect().height)) }; })()`);
    // the rows of the open tab: boxes, inside-ness (JS source of a function of the pop / list element and its row selector)
    const MEASURE = (root, row, nameSel, sizeSel) => `(() => { const root = document.querySelector(${JSON.stringify(root)}), rr = root.getBoundingClientRect();
      const rows = [...root.querySelectorAll(${JSON.stringify(row)})].map((o) => { const n = o.querySelector(${JSON.stringify(nameSel)}).getBoundingClientRect(), s = o.querySelector(${JSON.stringify(sizeSel)}).getBoundingClientRect(), r = o.getBoundingClientRect();
        return { id: o.dataset.bit || o.dataset.cat, r, n, s, name: o.querySelector(${JSON.stringify(nameSel)}).textContent, size: o.querySelector(${JSON.stringify(sizeSel)}).textContent, sideways: o.scrollWidth > o.clientWidth + 1 }; });
      const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const clash = []; for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) if (cut(rows[i].r, rows[j].r)) clash.push(rows[i].id + '/' + rows[j].id);
      const outside = rows.filter((x) => x.n.bottom > x.r.bottom + 0.5 || x.s.bottom > x.r.bottom + 0.5 || x.n.right > x.r.right + 0.5 || x.s.right > x.r.right + 0.5 || x.s.top < x.n.bottom - 0.5).map((x) => x.id);
      return { w: Math.round(rr.width), left: Math.round(rr.left), right: Math.round(rr.right), vw: innerWidth, n: rows.length, clash, outside, sideways: rows.filter((x) => x.sideways).map((x) => x.id), minH: Math.min(...rows.map((x) => Math.round(x.r.height))), ids: rows.map((x) => x.id), names: rows.map((x) => x.name), sizes: rows.map((x) => x.size), popSideways: root.scrollWidth > root.clientWidth + 1 }; })()`;
    const wantSize = (ids, bits, other) => ids.map((id) => bitSummary(bits.find((b) => b.id === id), other ? { other: true } : {}));

    // ── 1. one type only: no strip ──
    await openMenu();
    let bar = await tabsOf('.cut-bit-tabs');
    assert.ok(bar.hidden && bar.tabs.length === 0, D + ': the five end mills only: no strip: ' + JSON.stringify(bar));
    assert.strictEqual(await evalJs(`document.querySelectorAll('.cut-bit-pop .cut-bit-opt').length`), 5, D + ': every end mill listed');
    await closeMenu();

    // ── 2. all six types ──
    const bits = longestBits();
    await evalJs(`import('/apps/shaper/src/tool-table.js').then((m) => m.saveBits(${JSON.stringify(bits)}))`);
    await openMenu();
    bar = await tabsOf('.cut-bit-tabs');
    assert.ok(!bar.hidden, D + ': six types: the strip shows');
    assert.deepStrictEqual(bar.tabs, TYPES, D + ': the six declared tabs, the declared order');
    assert.deepStrictEqual(bar.lit, ['endmill'], D + ': a new operation (no bit): the first tab is open');
    if (touch) assert.ok(bar.h.every((h) => h >= 44), D + ': the tabs are >= 44 px tall: ' + JSON.stringify(bar.h));
    const cardW = await evalJs(`Math.round(document.querySelector('#prepare-panel .cut-card').getBoundingClientRect().width)`);
    const seen = [];
    for (const type of TYPES) {
      await clickElRaw(`.cut-bit-pop .cut-bit-tab[data-type="${type}"]`);
      await sleep(120);
      const m = await evalJs(MEASURE('.cut-bit-pop', '.cut-bit-opt', '.cut-opt-name', '.cut-bit-size'));
      console.log(`${D}: the Tool menu, ${type} tab: ${JSON.stringify({ w: m.w, n: m.n, minH: m.minH, names: m.names, sizes: m.sizes })}`);
      assert.deepStrictEqual((await tabsOf('.cut-bit-tabs')).lit, [type], D + ': ' + type + ': its tab is lit');
      assert.ok(m.n >= 1 && m.ids.every((id) => bits.find((b) => b.id === id).type === type), D + ': ' + type + ': only the bits of the type: ' + JSON.stringify(m.ids));
      assert.deepStrictEqual(m.clash, [], D + ': ' + type + ': no two rows\' boxes intersect');
      assert.deepStrictEqual(m.outside, [], D + ': ' + type + ': each row\'s name and size line lie inside the row');
      assert.deepStrictEqual(m.sideways, [], D + ': ' + type + ': no row runs sideways');
      assert.strictEqual(m.popSideways, false, D + ': ' + type + ': the menu does not scroll sideways');
      assert.deepStrictEqual(m.sizes, wantSize(m.ids, bits, false), D + ': ' + type + ': the one short size line (the other unit left out)');
      assert.ok(m.sizes.every((s) => s && s.length <= 24 && !/\n/.test(s)), D + ': ' + type + ': the line is short: ' + JSON.stringify(m.sizes));
      if (touch) assert.ok(m.minH >= 44, D + ': ' + type + ': rows >= 44 px tall: ' + m.minH);
      assert.ok(m.left >= 0 && m.right <= m.vw, D + ': ' + type + ': the menu is on the screen: ' + JSON.stringify([m.left, m.right, m.vw]));
      seen.push(type);
      if (type === 'bowl') { // the phone's widest case (the owner's screenshot): the menu as wide as the card
        if (phone) assert.ok(m.w >= cardW - 2, D + ': the phone\'s menu is as wide as the card (its own width): ' + m.w + ' vs ' + cardW);
        else assert.ok(m.w >= 200, D + ': the menu is >= 200 px wide: ' + m.w);
        await shot(`${D}-tool-menu-bowl.png`, phone ? '#prepare-panel' : ['.cut-bit-pop', '#prepare-panel .cut-row[data-row="bit"]'], phone ? 3 : 2);
        if (phone) await shot(`${D}-tool-menu-bowl-screen.png`, null, 1);
      }
    }
    assert.deepStrictEqual(seen, TYPES, D + ': every tab measured');
    await closeMenu();

    // ── 3. a bit from another tab; the menu opens on its tab ──
    await openMenu();
    const bowl = bits.find((b) => b.type === 'bowl'), taper = bits.find((b) => b.type === 'taperflat');
    await clickElRaw('.cut-bit-pop .cut-bit-tab[data-type="taperflat"]');
    await clickEl(`.cut-bit-pop .cut-bit-opt[data-bit="${taper.id}"]`); // a press that changes the open operation: OK, opened again (tests/helpers/prepare-open-live.js)
    await waitFor(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return !!op && op.settings.bitId === ${JSON.stringify(taper.id)}; })()`, D + ': the tapered end mill is the operation\'s bit');
    assert.strictEqual(await evalJs(`document.querySelector('.cut-bit-cur').textContent`), taper.name, D + ': the card names it');
    await openMenu();
    assert.deepStrictEqual((await tabsOf('.cut-bit-tabs')).lit, ['taperflat'], D + ': the menu opens on the tab of the operation\'s bit');
    assert.ok(await evalJs(`document.querySelector('.cut-bit-opt[data-bit="${taper.id}"]').classList.contains('is-current')`), D + ': its row is the current one');
    await bitTabLive(t, bowl.id);
    await clickEl(`.cut-bit-pop .cut-bit-opt[data-bit="${bowl.id}"]`);
    await waitFor(`(() => { const op = window.__prepareView && window.__prepareView.activeOp(); return !!op && op.settings.bitId === ${JSON.stringify(bowl.id)}; })()`, D + ': the bowl bit is the operation\'s bit');
    await openMenu();
    assert.deepStrictEqual((await tabsOf('.cut-bit-tabs')).lit, ['bowl'], D + ': and now the menu opens on the Bowl bit tab');

    // ── 4. My bits ──
    await clickElRaw('.cut-bit-edit');
    await waitFor(`document.getElementById('tool-table-modal').open`, D + ': My bits opens');
    assert.strictEqual(await evalJs(`document.querySelector('#tool-table-modal .tt-desc').textContent`), 'Your bits, for all your designs.', D + ': the intro is one short line');
    const lt = await tabsOf('#tool-table-modal .tt-list-tabs');
    assert.ok(!lt.hidden && JSON.stringify(lt.tabs) === JSON.stringify(TYPES), D + ': the list: the six tabs of the types in the table: ' + JSON.stringify(lt));
    if (touch) assert.ok(lt.h.every((h) => h >= 44), D + ': the list\'s tabs >= 44 px: ' + JSON.stringify(lt.h));
    for (const type of TYPES) {
      await clickElRaw(`#tool-table-modal .tt-list-tab[data-type="${type}"]`);
      await sleep(100);
      const m = await evalJs(MEASURE('#tool-table-modal .tt-rows', '.tt-row', '.tt-row-name', '.tt-row-size'));
      assert.deepStrictEqual((await tabsOf('#tool-table-modal .tt-list-tabs')).lit, [type], D + ': My bits ' + type + ': its tab is lit');
      assert.ok(m.n >= 1 && m.ids.every((id) => bits.find((b) => b.id === id).type === type), D + ': My bits ' + type + ': only the bits of the type');
      assert.deepStrictEqual([m.clash, m.outside, m.sideways], [[], [], []], D + ': My bits ' + type + ': rows do not intersect, text inside, nothing sideways: ' + JSON.stringify(m));
      assert.deepStrictEqual(m.sizes, wantSize(m.ids, bits, true), D + ': My bits ' + type + ': the one short size line, the other unit in brackets');
      if (type === 'bowl') await shot(`${D}-my-bits-bowl.png`, '#tool-table-modal .tt-card', phone ? 2 : 1.5);
    }
    await clickElRaw('#tool-table-modal .tt-catalogue-open');
    await waitFor(`!document.querySelector('#tool-table-modal .tt-catalogue').hidden`, D + ': the catalogue');
    assert.deepStrictEqual((await tabsOf('#tool-table-modal .tt-cat-tabs')).tabs, TYPES, D + ': the catalogue: its six tabs');
    await clickElRaw('#tool-table-modal .tt-cat-tab[data-type="bowl"]');
    const cm = await evalJs(MEASURE('#tool-table-modal .tt-catalogue-list', '.tt-cat-row', '.tt-row-name', '.tt-row-size'));
    assert.deepStrictEqual([cm.clash, cm.outside, cm.sideways], [[], [], []], D + ': the catalogue\'s bowl bits: rows do not intersect, text inside: ' + JSON.stringify(cm));
    assert.deepStrictEqual(cm.sizes, BIT_CATALOGUE.filter((e) => e.type === 'bowl').map((e) => bitSummary(e, { other: true })), D + ': the catalogue: the same short line');
    await clickElRaw('#tool-table-modal .tt-catalogue-done');
    await clickElRaw('#tool-table-modal .tt-close');
    await waitFor(`!document.getElementById('tool-table-modal').open`, D + ': My bits closes');
    // (the bits of the page are the same module's: a bit of the table normalizes to the line the page showed)
    assert.ok(bits.every((b) => bitSummary(normalizeBit(b))), D + ': every bit has a line');
    console.log(`bit-tabs-1148-live ${D}: ok`);
  } finally {
    await evalJs(`import('/packages/core/settings-manager.js').then((m) => m.default.set('SHAPER_TOOL_TABLE', null, { persist: 'local' }))`).catch(() => {});
    await t.close();
  }
}
