// tests/app-switch-1127-node.test.js — TASK 1127: the app row of the shared drawer (owner 2026-12-06: "I'd also want back the app switcher above stages, sketch studio etc").
// It REVERSES task 696's "the drawer links to no other app" (tests/app-sidebar.test.js asserted that; it now asserts the row instead).
//   the registry lists the four apps, each with its own website (`host`), and appHref gives the link: a page under /apps/<id>/ (the repo served as is: local
//   dev, the test server) links the sibling folder /apps/<other>/; a page at a site's root (a built site) links https://<host>/; the build's SITE_HOST is the registry's;
//   the drawer of every host renders the row as its FIRST section (above the stages), the current app marked aria-current and not a link, the others plain links
//   (no target: the same tab); the Fusion palette's drawer (host 'fusion', and the plain drawer) renders none.
import assert from 'node:assert';
import { APPS, appHref } from '../packages/ui/app-registry.js';
import { open, createProfile } from './helpers/node-app.js';
import { createRequire } from 'node:module';

const IDS = ['sketchstudio', 'shaper', 'penplotter', 'trace'];
assert.deepStrictEqual(APPS.map((a) => a.id), IDS, 'the registry lists the four apps');
for (const a of APPS) assert.match(a.host, /^[a-z-]+\.pages\.dev$/, `${a.id}: a website host`);
assert.strictEqual(new Set(APPS.map((a) => a.host)).size, 4, 'four different sites');

// appHref: the rule, from the page's own address
for (const a of APPS) {
  assert.strictEqual(appHref(a.id, '/apps/shaper/index.html'), `/apps/${a.id}/`, `${a.id}: local dev links its folder`);
  assert.strictEqual(appHref(a.id, '/apps/trace/'), `/apps/${a.id}/`);
  assert.strictEqual(appHref(a.id, '/'), `https://${a.host}/`, `${a.id}: a site's root links the app's own website`);
  assert.strictEqual(appHref(a.id, '/about.html'), `https://${a.host}/`);
}
assert.strictEqual(appHref('shaper', '/'), 'https://shaper-svg.pages.dev/');
assert.strictEqual(appHref('penplotter', '/'), 'https://sketch-plotter.pages.dev/');
assert.throws(() => appHref('nope', '/'), /no app "nope"/);

// the build's addresses ARE the registry's (one declaration)
const { SITE_HOST } = createRequire(import.meta.url)('../scripts/build-site.cjs');
assert.deepStrictEqual(SITE_HOST, Object.fromEntries(APPS.map((a) => [a.id, a.host])), 'SITE_HOST is read from the registry');

// the drawer of each host
const profile = await createProfile();
for (const host of IDS.filter((h) => h !== 'trace')) { // (node-app.js has no Trace page: the live test covers it)
  const app = await open({ host, profile, sidebar: true });
  try {
    const q = (s) => app.document.querySelector(s), qa = (s) => [...app.document.querySelectorAll(s)];
    app.press(q('.sk-sidebar-btn'));
    await app.pause(80);
    const row = q('.sk-sidebar-apps');
    assert(row, `${host}: the drawer has the app row`);
    assert.strictEqual(q('.sk-sidebar-content').firstElementChild, row, `${host}: the row is the drawer's first section (above the stages)`);
    const cells = [...row.children];
    assert.deepStrictEqual(cells.map((c) => c.dataset.app), IDS, `${host}: the four apps, in registry order`);
    assert.deepStrictEqual(cells.map((c) => c.textContent.trim()), APPS.map((a) => a.name), `${host}: names from the registry`);
    for (const c of cells) {
      if (c.dataset.app === host) {
        assert.strictEqual(c.getAttribute('aria-current'), 'page', `${host}: the current app is marked`);
        assert.strictEqual(c.tagName, 'SPAN', `${host}: the current app is not a link`);
        assert.strictEqual(c.hasAttribute('href'), false);
      } else {
        assert.strictEqual(c.tagName, 'A', `${host}: ${c.dataset.app} is a link`);
        assert.strictEqual(c.getAttribute('href'), `/apps/${c.dataset.app}/`, `${host}: ${c.dataset.app} links its folder (the page is under /apps/)`);
        assert.strictEqual(c.hasAttribute('target'), false, `${host}: the same tab`);
        assert.strictEqual(c.hasAttribute('aria-current'), false);
      }
    }
    assert.strictEqual(qa('.sk-sidebar-app[aria-current]').length, 1, `${host}: exactly one current app`);
  } finally { await app.close(); }
}

// Fusion's palette: no row
{
  const { createAppSidebar } = await import('../packages/ui/app-sidebar.js');
  const app = await open({ host: 'shaper', profile });
  try {
    const mk = (opts) => { const s = createAppSidebar({ current: 'shaper', ...opts }); s.open(); const n = app.document.querySelectorAll('.sk-sidebar-apps').length; s.destroy(); return n; };
    assert.strictEqual(mk({}), 1, 'a drawer shows the row by default');
    assert.strictEqual(mk({ appSwitch: false }), 0, 'appSwitch: false (the Fusion palette) shows none');
  } finally { await app.close(); }
  const { mountProjectSidebar } = await import('../packages/ui/sidebar-projects.js');
  const app2 = await open({ host: 'shaper', profile });
  try {
    const s = mountProjectSidebar({ appId: 'shaper', host: 'fusion', projects: false, getBuffer: () => null, store: app2.store });
    s.open();
    assert.strictEqual(app2.document.querySelectorAll('.sk-sidebar-apps').length, 0, "mountProjectSidebar host 'fusion': no row");
    s.destroy();
  } finally { await app2.close(); }
}
console.log('app-switch-1127-node: ok');
