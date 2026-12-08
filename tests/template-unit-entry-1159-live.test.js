// tests/template-unit-entry-1159-live.test.js -- TASK 1159 in REAL Shaper (desktop 1400x900 mouse + phone 390x844 touch): the "New document from template" window opened
// from the "+" beside the document tab (and, once, from the sidebar's Templates: the same picker): Rounded rectangle, an inch design: typing "60 mm" in Width
// shows 2.362 on leaving the field and the opened shape is 60 mm wide; a mm design: "2 in" shows 50.8 and opens 50.8 mm wide. The field asks for the text keyboard.
// Screenshots to .evidence/1159/.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sendRealKey, sleep } from './helpers/cdp-browser.js';
import { touchGestures } from './helpers/touch-gestures.js';
import { resetBufferLive } from './helpers/reset-buffer.js';

const EVID = path.join(process.cwd(), '.evidence', '1159');

await (async () => {
  const cdp = await launchBrowser({ tag: '1159', width: 1400, height: 900 });
  if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); return; }
  const { port, send, evalJs, waitFor, navigate, waitForApp } = cdp;
  const pageErrors = [];
  cdp.ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(JSON.stringify(m.params.exceptionDetails));
  });
  try {
    fs.mkdirSync(EVID, { recursive: true });
    for (const kind of ['desktop', 'phone']) {
      const phone = kind === 'phone', tag = `shaper-${kind}`;
      await resetBufferLive(cdp);
      await send('Emulation.setDeviceMetricsOverride', phone
        ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, hasTouch: true }
        : { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false, hasTouch: false });
      await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 0 });
      const mouseEv = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
      const finger = touchGestures(send); // TASK 1064: a finger gesture is sent whole (tests/helpers/touch-gestures.js)
      const pointer = async (p) => {
        if (phone) { await finger.tap(p, 45); await sleep(300); }
        else { await mouseEv('mouseMoved', p.x, p.y); await sleep(30); await mouseEv('mousePressed', p.x, p.y, 1); await sleep(30); await mouseEv('mouseReleased', p.x, p.y); await sleep(260); }
      };
      const press = async (sel) => {
        const pt = await evalJs(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => !x.hidden && x.getClientRects().length > 0); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
        assert(pt, `[${tag}] missing clickable ${sel}`);
        await pointer(pt);
      };
      const shot = async (name, sel, pad = 4) => {
        await evalJs(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'nearest' })`); await sleep(150);
        const r = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.max(0, b.left - ${pad}), y: Math.max(0, b.top - ${pad}), width: Math.min(innerWidth - Math.max(0, b.left - ${pad}), b.width + ${2 * pad}), height: Math.min(innerHeight - Math.max(0, b.top - ${pad}), b.height + ${2 * pad}) }; })()`);
        const s = await send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 } });
        fs.writeFileSync(path.join(EVID, `${tag}-${name}`), Buffer.from(s.data, 'base64'));
      };
      const setField = async (param, val) => {
        await evalJs(`(() => { const i = document.querySelector('.sk-tp-field[data-param="${param}"] input'); i.scrollIntoView({ block: 'nearest' }); i.focus(); i.select(); })()`);
        await sendRealKey(send, 'Backspace', 'Backspace', 8);
        await send('Input.insertText', { text: String(val) });
        await sleep(450);
      };
      const field = (param) => evalJs(`(() => { const r = document.querySelector('.sk-tp-field[data-param="${param}"]'); return [r.querySelector('input').value, r.querySelector('.sk-tp-unit').textContent]; })()`);
      const err = () => evalJs(`document.querySelector('.sk-tp-err').textContent`);

      await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 10000);
      await waitFor(`!!document.querySelector('.sk-doctab-new')`, `[${tag}] loaded`);
      await waitForApp('design-canvas');
      for (const [unit, typed, shown, mm, via, how] of [['in', '60 mm', '2.362', 60, 'plus'], ['mm', '2 in', '50.8', 50.8, 'plus'], ['in', '60mm', '2.362', 60, 'sidebar'], ['in', '60', '2.362', 60, 'plus', 'button'], ['mm', '2', '50.8', 50.8, 'plus', 'button']]) {
        await evalJs(`(async () => { (await import('/packages/core/settings-manager.js')).default.set('DOC_UNIT', ${JSON.stringify(unit)}, { persist: false }); })()`);
        if (via === 'plus') await press('.sk-doctab-new');
        else { await press('.sk-sidebar-btn, .sk-sidebar-chevron'); await waitFor(`document.querySelector('.sk-sidebar').classList.contains('open')`, `[${tag}] sidebar`); await press('[data-action="templates"]'); }
        await waitFor(`!!document.querySelector('.sk-tp-card[data-template="rounded-rectangle"]')`, `[${tag}] cards`);
        await press('.sk-tp-card[data-template="rounded-rectangle"]');
        await waitFor(`!!document.querySelector('.sk-tp-start[data-template="rounded-rectangle"]')`, `[${tag}] start view`);
        await sleep(300);
        assert.strictEqual(await evalJs(`document.querySelector('.sk-tp-field[data-param="width"] input').inputMode`), 'decimal', `[${tag}] the phone keeps the number pad`);
        const ub = await evalJs(`(() => { const b = document.querySelector('.sk-tp-field[data-param="width"] .sk-tp-unit'); const r = b.getBoundingClientRect(); return { tag: b.tagName, w: r.width, h: r.height, text: b.textContent, title: b.title }; })()`);
        assert.strictEqual(ub.tag, 'BUTTON', `[${tag}] the unit is a button`);
        assert.ok(ub.title.length > 5, `[${tag}] it has a hint`);
        if (phone) assert.ok(ub.w >= 44 && ub.h >= 44, `[${tag}] unit button is a 44 px target: ${ub.w}x${ub.h}`);
        if (how === 'button') {
          await evalJs(`document.querySelector('.sk-tp-field[data-param="width"] input').focus()`);
          await press('.sk-tp-field[data-param="width"] .sk-tp-unit');
          const other = unit === 'in' ? 'mm' : 'in';
          assert.strictEqual(await evalJs(`document.querySelector('.sk-tp-field[data-param="width"] .sk-tp-unit').textContent`), other, `[${tag}] pressed: the field takes ${other}`);
        }
        await setField('width', typed);
        await evalJs(`document.querySelector('.sk-tp-field[data-param="height"] input').focus()`); // leave the field
        await sleep(300);
        assert.deepStrictEqual(await field('width'), [shown, unit], `[${tag}/${via}] ${typed} shows ${shown} ${unit}`);
        await shot(`${unit}-${via}.png`, '.sk-tp-panel');
        await press('.sk-tp-open');
        await waitFor(`!document.querySelector('.sk-tp-panel')`, `[${tag}] Open closes the modal`);
        await sleep(300);
        const has = await evalJs(`[...document.querySelectorAll('.sk-tp-backdrop [role="dialog"] button')].some((b) => /Don.t save/.test(b.textContent))`);
        if (has) await press('.sk-tp-backdrop [role="dialog"] button:nth-of-type(2)');
        await sleep(500);
        const w = await evalJs(`(() => { const xs = [...window.__designController.state.joints.values()].map((j) => j.x); return Math.max(...xs) - Math.min(...xs); })()`);
        assert.ok(Math.abs(w - mm) < 0.01, `[${tag}/${via}] the opened shape is ${mm} mm wide: ${w}`);
      }
    }
    assert.strictEqual(pageErrors.length, 0, 'no uncaught page errors: ' + pageErrors.join('; '));
    console.log('template-unit-entry-1159-live: ok');
  } catch (e) {
    console.log('FAIL', e.stack);
    process.exitCode = 1;
  } finally {
    await cdp.close();
  }
})();
