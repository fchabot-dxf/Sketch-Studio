// tests/pwa-installable-1128.test.js — TASK 1128 (node, no browser): each app's BUILT site is installable, with the right icons and the top strip's colour.
//   * the manifest has what an installable app needs (name, short_name, start_url and scope inside the site, display standalone, theme / background colours,
//     icons) and its icons are the declared ones: 'any' 192 and 512, 'maskable' 192 and 512, each file present and its PNG exactly the declared size;
//   * the maskable icons keep everything inside the safe zone (a circle of 40 % of the size): every pixel that differs from the tile colour lies within it, and
//     the corners are the tile colour (the OS crops a circle / squircle out of it and loses nothing);
//   * the registry's `tile` is still the icon's own colour (the favicon, apple-touch-icon and maskable ground), apart from theme_color / background_color,
//     which are the top strip's colour read from the CSS tokens (scripts/chrome-colour.cjs); the built page's <meta theme-color> says the same;
//   (The served type of the manifest and Chrome's own installability verdict on each built site are in tests/theme-color-1128-live.test.js, through the live
//    test server: Page.getInstallabilityErrors. The repo's server.js is an ES-module-broken leftover, no longer started by anything.)
//   * packages/ui/theme-color.js turns a computed CSS colour into the tag's value.
// The live check that the tag equals the computed colour of the strip the page paints is tests/theme-color-1128-live.test.js.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cssColourToHex } from '../packages/ui/theme-color.js';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { APPS } = require('../packages/ui/app-registry.js');
const { buildSite } = require('../scripts/build-site.cjs');
const si = require('../scripts/site-identity.cjs');
const { stripColour } = require('../scripts/chrome-colour.cjs');
const { Resvg } = require('@resvg/resvg-js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.strictEqual(a, b, m); checks++; };
const pngSize = (b) => { assert.strictEqual(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

// the colour reader (the tag's value from a computed colour)
eq(cssColourToHex('rgb(255, 255, 255)'), '#ffffff', 'rgb()');
eq(cssColourToHex('rgb(43, 45, 49)'), '#2b2d31', 'rgb() dark');
eq(cssColourToHex('color(srgb 0.896 0.903137 0.913333)'), '#e4e6e9', 'color(srgb ...) as color-mix computes it');
eq(cssColourToHex('rgba(0, 0, 0, 0)'), null, 'transparent -> none');
assert.throws(() => cssColourToHex('hsl(10 20% 30%)'), /cannot read/); checks++;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-1128-'));
try {
  for (const app of APPS) {
    const out = path.join(tmp, app.id);
    buildSite(app.id, out);
    const man = JSON.parse(fs.readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8'));
    for (const k of ['name', 'short_name', 'description']) ok(typeof man[k] === 'string' && man[k], `${app.id}: manifest ${k}`);
    eq(man.display, 'standalone', `${app.id}: display standalone`);
    eq(man.start_url, '/', `${app.id}: start_url`); eq(man.scope, '/', `${app.id}: scope contains start_url`);
    ok(fs.existsSync(path.join(out, 'index.html')), `${app.id}: the start page is in the site`);
    const strip = stripColour(app.id);
    eq(man.theme_color, strip, `${app.id}: theme_color = the top strip's colour`); eq(man.background_color, strip, `${app.id}: background_color = the same`);
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    eq(html.match(/<meta name="theme-color" content="([^"]*)">/)[1], strip, `${app.id}: the page's theme-color tag = the manifest's theme_color`);
    ok(strip.toUpperCase() !== app.tile.toUpperCase() || app.id === 'x', `${app.id}: (theme colour is its own field: tile ${app.tile}, strip ${strip})`);
    eq(app.icon.match(/<rect width='64' height='64' rx='14' fill='(#[0-9A-Fa-f]{6})'/)[1].toUpperCase(), app.tile.toUpperCase(), `${app.id}: the registry's tile is still the icon's own colour`);
    // icons
    const want = ['192:any', '512:any', '192:maskable', '512:maskable'];
    const have = man.icons.filter((i) => i.type === 'image/png').map((i) => `${i.sizes.split('x')[0]}:${i.purpose}`).sort();
    assert.deepStrictEqual(have, want.slice().sort(), `${app.id}: manifest PNG icons`); checks++;
    for (const i of man.icons) {
      ok(fs.existsSync(path.join(out, i.src)), `${app.id}: ${i.src} exists`);
      if (i.type === 'image/png') eq(pngSize(fs.readFileSync(path.join(out, i.src))), i.sizes, `${app.id}: ${i.src} is ${i.sizes}`);
    }
    ok(man.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'), `${app.id}: a maskable 512`);
    // the safe zone: render the maskable drawing and measure what is not the tile colour
    const r = new Resvg(si.resolvePathLength(si.maskableSvg(app)), { fitTo: { mode: 'width', value: 512 } }).render();
    const px = r.pixels, W = r.width, tile = [parseInt(app.tile.slice(1, 3), 16), parseInt(app.tile.slice(3, 5), 16), parseInt(app.tile.slice(5, 7), 16)];
    let worst = 0, corner = true;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, d = Math.max(Math.abs(px[o] - tile[0]), Math.abs(px[o + 1] - tile[1]), Math.abs(px[o + 2] - tile[2]));
      if (d > 8) worst = Math.max(worst, Math.hypot(x + 0.5 - W / 2, y + 0.5 - W / 2));
      if (x < 40 && y < 40 && d > 8) corner = false;
    }
    ok(corner, `${app.id}: the maskable icon's corner is the plain tile colour`);
    ok(worst <= 0.4 * W + 1, `${app.id}: everything drawn lies inside the safe zone: farthest ${worst.toFixed(1)} px of ${(0.4 * W).toFixed(1)}`);
  }
  console.log(`pwa-installable-1128: ${checks} checks pass`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
