// tests/ribbon-labels-1148-live.js (outside tests/helpers: a helper there makes every live test a merge-gate pick) — TASK 1148 (owner 2026-12-06, an iPad: the header
// toolbar's "ROUGHING" and "CONTOUR" ran together; round 2: and both still show at 820 px with a finger): in the real page of one host (tests/ribbon-labels-1148-<host>-live.test.js), at the widths of a laptop, an iPad and a
// phone turned, with a mouse (the declared 48 px tool slot, 8 px labels) and with a finger (62 px, 12 px labels), every ribbon of the page (Design's; Shaper's Prepare operations
// toolbar): in a section of two tools or more a label never leaves its own button, so two neighbouring labels never touch (>= 4 px between their texts), and a tool whose label fits keeps the declared tool
// slot (packages/ui/tool-ribbon.js: only a tool whose own label is wider gets its own measured width). Shaper's Prepare toolbar shows Contour at 820 px with a finger. Phones upright (<= 640 px, finger) show icons only: not measured.
// The page is the same code in all four apps: the same checks run on each host.
import assert from 'node:assert';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';

const WIDTHS = [700, 760, 820, 900, 1000, 1100, 1280, 1400];
const MEASURE = `(() => {
  const out = [];
  for (const root of document.querySelectorAll('.sk-ribbon')) {
    if (!root.offsetParent) continue;
    const name = (root.parentElement && root.parentElement.id) || root.id || 'ribbon';
    const btns = [...root.querySelectorAll('.sk-ribbon-btn:not([hidden])')].map((b) => { const l = b.querySelector('.sk-ribbon-lbl'), r = document.createRange(); r.selectNodeContents(l);
      const t = r.getBoundingClientRect(), bb = b.getBoundingClientRect(); return { text: l.textContent, tl: t.left, tr: t.right, tw: t.width, bl: bb.left, br: bb.right, top: Math.round(bb.top), section: b.closest('.sk-ribbon-group').dataset.section, bw: Math.round(bb.width) }; }).filter((x) => x.tw > 4);
    const perSection = btns.reduce((o, x) => { o[x.section] = (o[x.section] || 0) + 1; return o; }, {});
    const leaves = btns.filter((x) => perSection[x.section] > 1 && (x.tl < x.bl - 0.5 || x.tr > x.br + 0.5)).map((x) => x.text); // (a section of one tool has no neighbour)
    let min = 1e9, pair = null;
    for (const row of Object.values(btns.reduce((o, x) => { (o[x.top] = o[x.top] || []).push(x); return o; }, {}))) {
      row.sort((a, b) => a.tl - b.tl);
      for (let i = 1; i < row.length; i++) { const g = row[i].tl - row[i - 1].tr; if (g < min) { min = g; pair = row[i - 1].text + ' | ' + row[i].text; } }
    }
    out.push({ name, labels: btns.length, texts: btns.map((x) => x.text), leaves, minGap: Math.round(min * 10) / 10, pair, widths: [...new Set(btns.map((x) => x.section + ':' + x.bw))].join(' ') });
  }
  return out; })()`;

export async function ribbonLabelsPhase({ host }) {
  const cdp = await launchBrowser({ tag: `1148-ribbon-${host}`, width: 1280, height: 900 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate } = cdp;
  const bad = [], seen = [];
  try {
    await navigate(`http://127.0.0.1:${port}/apps/${host}/index.html`, 8000);
    if (host === 'trace') await waitFor(`!!document.querySelector('.sk-header-tab[data-tab="edit"]')`, 'trace: its tabs').then(() => evalJs(`document.querySelector('.sk-header-tab[data-tab="edit"]').click()`)); // Trace's ribbon is on its Edit tab
    await waitFor(`!!document.querySelector('.sk-ribbon[data-fitted="1"]')`, host + ': the ribbon is laid out');
    await sleep(500);
    for (const stage of host === 'shaper' ? ['design', 'prepare'] : ['design']) {
      if (stage === 'prepare') { await evalJs(`document.querySelector('.sk-header-tab[data-tab="prepare"]').click()`); await waitFor(`!!document.querySelector('#prepare-ribbon .sk-ribbon[data-fitted="1"]')`, 'the operations toolbar is laid out'); }
      for (const finger of [false, true]) {
        await send('Emulation.setTouchEmulationEnabled', { enabled: finger, maxTouchPoints: finger ? 5 : 0 });
        for (const w of WIDTHS) {
          await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: finger });
          await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: finger ? 'coarse' : 'fine' }, { name: 'hover', value: finger ? 'none' : 'hover' }] }); // (headless Chrome reports a coarse pointer whatever is set up; each override resets it)
          await sleep(250);
          const rows = await evalJs(MEASURE);
          assert.ok(rows.length >= 1 && rows.every((r) => r.labels > 2), `${host} ${stage} ${w}: a ribbon with labels is measured: ` + JSON.stringify(rows));
          for (const r of rows) {
            if (host === 'shaper' && stage === 'prepare' && finger && w === 820) assert.ok(r.texts.includes('Contour') && r.texts.includes('Roughing'), 'Shaper Prepare at 820 px with a finger shows Roughing and Contour: ' + r.texts.join());
            seen.push(`${host} ${stage} ${finger ? 'finger' : 'mouse'} ${w} ${r.name}: minGap ${r.minGap} (${r.pair}) widths ${r.widths}`);
            if (r.leaves.length || r.minGap < 4) bad.push(`${host} ${stage} ${finger ? 'finger' : 'mouse'} ${w} ${r.name}: leaves ${JSON.stringify(r.leaves)}, minGap ${r.minGap} (${r.pair})`);
          }
        }
      }
    }
    console.log(seen.join('\n'));
    assert.deepStrictEqual(bad, [], host + ': every label inside its button, >= 4 px between neighbouring labels:\n' + bad.join('\n'));
    console.log(`ribbon-labels-1148-live ${host}: ok (${seen.length} ribbons measured)`);
  } finally { await cdp.close(); }
}
