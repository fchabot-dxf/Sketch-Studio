// tests/insert-hold-menu-live.test.js — Toolpath Import button has hold-for-menu with 3D Mesh and Image (AI Depth).
import assert from 'node:assert';
import { launchBrowser, sleep } from './helpers/cdp-browser.js';
import { resetBufferLive } from './helpers/reset-buffer.js';
import { blockRemote } from './helpers/block-remote.js';

const cdp = await launchBrowser({ tag: 'insert-hold-menu', width: 1280, height: 800 });
if (!cdp) { console.log('skipped: no headless Edge/Chrome binary installed'); process.exit(0); }
const { port, evalJs, waitFor, waitForApp, navigate, close } = cdp;
await blockRemote(cdp);

try {
  await resetBufferLive(cdp, { port, host: 'shaper' });
  await navigate(`http://127.0.0.1:${port}/apps/shaper/index.html`, 15000);
  await waitForApp('design-canvas');
  await evalJs(`document.querySelector('.sk-header-tab[data-tab="prepare"]').click()`);
  await waitFor(`document.querySelector('#prepare-insert-stl')`, 'prepare insert button');

  const label = await evalJs(`document.querySelector('#prepare-insert-stl .sk-ribbon-lbl').textContent.trim()`);
  assert.strictEqual(label, 'Import', 'Insert button is labelled Import');

  // Hold (pointerdown >= 300 ms) opens the hold-for-menu popover
  await evalJs(`document.querySelector('#prepare-insert-stl').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
  await sleep(380);
  await evalJs(`document.querySelector('#prepare-insert-stl').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }))`);

  const menuItems = await evalJs(`[...document.querySelectorAll('.sk-ribbon-menu.show .sk-ribbon-menu-item')].map((el) => el.dataset.id)`);
  assert.deepStrictEqual(menuItems, ['prepare-insert-mesh-opt', 'prepare-insert-image-opt'], 'hold-for-menu lists 3D Mesh and Image (AI Depth)');
  console.log('insert-hold-menu-live.test.js: ok');
} finally {
  await close();
}
