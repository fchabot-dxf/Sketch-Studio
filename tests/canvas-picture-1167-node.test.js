// tests/canvas-picture-1167-node.test.js -- TASK 1167: the picture of the canvas, the parts that need no browser: the file name, the pixel size and its cap,
// the iOS-share-sheet-vs-download rule (a faked navigator / user agent for each branch), the share sheet closed by the user, the download's anchor, and the host's
// remembered tap choice + the Saved line. (The PNG's colours and size on the real canvases: tests/canvas-picture-1167-live.test.js.)
import assert from 'node:assert';
import { pictureFileName, pictureSize, savesThroughShareSheet, deliverPicture, MAX_PICTURE_PX, CROP_MARGIN_PX, PAINT_PROPS } from '#ui/canvas-picture.js';

// file names
assert.strictEqual(pictureFileName('My plate', 'Design'), 'My plate - Design.png');
assert.strictEqual(pictureFileName('My plate', 'Drawing', true), 'My plate - Drawing (cropped).png');
assert.strictEqual(pictureFileName('a/b:c*d?', 'Design'), 'a b c d - Design.png', 'characters a file name cannot hold become a space');
assert.strictEqual(pictureFileName('', 'Design', true), 'Sketch - Design (cropped).png', 'no name: "Sketch"');

// pixel size = css size x dpr; a long side past the cap scales both down, aspect kept
assert.deepStrictEqual(pictureSize(390, 700, 2), { width: 780, height: 1400 });
assert.deepStrictEqual(pictureSize(1280, 640, 1), { width: 1280, height: 640 });
const big = pictureSize(5000, 2500, 2);
assert.strictEqual(big.width, MAX_PICTURE_PX, 'the long side is capped at ' + MAX_PICTURE_PX);
assert.strictEqual(big.height, MAX_PICTURE_PX / 2, 'aspect kept');
assert.strictEqual(CROP_MARGIN_PX, 16);
assert.ok(PAINT_PROPS.includes('fill') && PAINT_PROPS.includes('stroke') && PAINT_PROPS.includes('stroke-width'));

// the rule, one branch per platform
const file = new File([new Uint8Array([1])], 'x.png', { type: 'image/png' });
const nav = (ua, extra = {}) => ({ userAgent: ua, maxTouchPoints: 0, canShare: () => true, share: async () => {}, ...extra });
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadAsMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
};
assert.strictEqual(savesThroughShareSheet(nav(UA.iphone), file), true, 'iPhone: the share sheet');
assert.strictEqual(savesThroughShareSheet(nav(UA.ipad), file), true, 'iPad: the share sheet');
assert.strictEqual(savesThroughShareSheet(nav(UA.ipadAsMac, { maxTouchPoints: 5 }), file), true, 'iPadOS presenting as a Mac (touch screen): the share sheet');
assert.strictEqual(savesThroughShareSheet(nav(UA.ipadAsMac, { maxTouchPoints: 0 }), file), false, 'a real Mac: a download');
assert.strictEqual(savesThroughShareSheet(nav(UA.android), file), false, 'Android Chrome can share files, but downloads: canShare alone is not the rule');
assert.strictEqual(savesThroughShareSheet(nav(UA.windows), file), false, 'desktop: a download');
assert.strictEqual(savesThroughShareSheet(nav(UA.iphone, { canShare: () => false }), file), false, 'iOS that cannot share this file: a download');
assert.strictEqual(savesThroughShareSheet(nav(UA.iphone, { canShare: undefined, share: undefined }), file), false, 'iOS without the Web Share API: a download');
assert.strictEqual(savesThroughShareSheet(undefined, file), false);

// delivery
const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
const fakeDoc = () => { const log = []; return { log, body: { appendChild: (a) => log.push(['append', a.download, a.href.startsWith('blob:')]) }, createElement: () => ({ click() { log.push(['click']); }, remove() { log.push(['remove']); } }) }; };
const urls = { createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} };
{ // iOS: shared, with the file
  let got = null; const d = fakeDoc();
  const how = await deliverPicture(blob, 'P - Design.png', { navigator: nav(UA.iphone, { share: async (x) => { got = x; } }), document: d, URL: urls });
  assert.strictEqual(how, 'shared'); assert.strictEqual(got.files[0].name, 'P - Design.png'); assert.strictEqual(got.files[0].type, 'image/png'); assert.deepStrictEqual(d.log, [], 'no download');
}
{ // Android / desktop: a download, the share sheet is never opened
  for (const ua of [UA.android, UA.windows]) {
    let shared = false; const d = fakeDoc();
    const how = await deliverPicture(blob, 'P - Drawing (cropped).png', { navigator: nav(ua, { share: async () => { shared = true; } }), document: d, URL: urls });
    assert.strictEqual(how, 'downloaded'); assert.strictEqual(shared, false);
    assert.deepStrictEqual(d.log, [['append', 'P - Drawing (cropped).png', true], ['click'], ['remove']]);
  }
}
{ // the user closed the share sheet: cancelled, nothing downloaded; another error is thrown
  const d = fakeDoc();
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  assert.strictEqual(await deliverPicture(blob, 'n.png', { navigator: nav(UA.iphone, { share: async () => { throw abort; } }), document: d, URL: urls }), 'cancelled');
  assert.deepStrictEqual(d.log, []);
  await assert.rejects(deliverPicture(blob, 'n.png', { navigator: nav(UA.iphone, { share: async () => { throw new Error('boom'); } }), document: d, URL: urls }), /boom/);
}

// the host's action: the two choices, the hints a tap names, the remembered choice goes to the per-device settings store
{
  const { canvasPictureAction, PICTURE_CHOICE_SETTING, PICTURE_STEPS } = await import('#app/canvas-picture-actions.js');
  const store = new Map(); const sets = [];
  const settings = { get: (k) => store.get(k), set: (k, v, o) => { store.set(k, v); sets.push([k, v, o]); } };
  const a = canvasPictureAction({ getStage: () => 'design', svgOf: () => null, getName: () => 'n', notify: () => {}, settings });
  assert.deepStrictEqual(a.choices.map((c) => c.id), ['view', 'cropped']);
  assert.deepStrictEqual(a.choices.map((c) => c.icon), ['icon-picture-view', 'icon-picture-crop']);
  assert.deepStrictEqual(a.choices.map((c) => a.tapHint(c)), ['Picture of the view', 'Picture of the design, cropped']);
  assert.strictEqual(a.getChoice(), undefined, 'first use: nothing stored (the footer then takes the first choice, the view)');
  a.setChoice('cropped');
  assert.deepStrictEqual(sets, [[PICTURE_CHOICE_SETTING, 'cropped', { persist: 'local' }]], 'kept on this device');
  assert.strictEqual(a.getChoice(), 'cropped');
  assert.deepStrictEqual(Object.keys(PICTURE_STEPS), ['design', 'drawing']);
  const notes = [];
  const none = canvasPictureAction({ getStage: () => 'export', svgOf: () => null, getName: () => 'n', notify: (m) => notes.push(m), settings });
  await none.choices[1].run(); assert.deepStrictEqual(notes, [], 'a view that is not a step: nothing happens');
}

console.log('canvas-picture-1167-node: all passed');
