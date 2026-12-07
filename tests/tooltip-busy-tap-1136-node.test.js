// tests/tooltip-busy-tap-1136-node.test.js — TASK 1136 (written by task 1131, taken here; owner 2026-12-06, on his phone: "App won't let me press OK on here, I can scroll though which is odd"):
// the touch long press of the ONE tooltip (packages/ui/cursor-tooltip.js) is told by how long the FINGER was down (the events' own timeStamps: when the finger touched
// and lifted), not by when the page got round to handling the lift. A page busy for longer than the long press between a finger's down and its up (a big relief: the
// working buffer's poll stringifies the whole document) runs the long-press timer before it handles the lift: a SHORT tap on a button with a hint (the card's OK:
// data-hint="opOk") was read as a long press, its hint shown and its CLICK SWALLOWED: OK did nothing, while the page still scrolled (the compositor's).
//  1. a short tap whose lift is handled after the timer ran (its timeStamps 30 ms apart): the click goes through, the hint is put away;
//  2. a real long press (its timeStamps 600 ms apart) still swallows the click that ends it (a long press on a menu row must not pick it), and the hint stays;
//  3. a long press that ends in a drag (no click follows it): the NEXT press's click goes through (the swallow belongs to the press that showed the hint).
// Fails on main: 1 (the click swallowed) and 3 (the stale swallow ate the next tap's click).
import assert from 'node:assert';
import { Window } from 'happy-dom';
import { installCursorTooltip } from '#ui/cursor-tooltip.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const win = new Window({ url: 'http://localhost/', width: 400, height: 800 });
const doc = win.document;
doc.body.innerHTML = '<button id="ok" data-hint="opOk">OK</button><div id="c">canvas</div>';
win.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 100, top: 300, width: 60, height: 20, right: 160, bottom: 320 }; };
const LONG = 40;
const tip = installCursorTooltip({ doc, selector: '[data-hint]', resolve: () => 'OK: keep the changes.', longPressMs: LONG });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => doc.getElementById(id);
// a touch event whose timeStamp is `ts` (ms: the moment the finger did it, as the browser stamps it)
const ptr = (type, target, ts, x = 130, y = 310) => {
  const e = new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 1 });
  Object.defineProperty(e, 'timeStamp', { value: ts });
  target.dispatchEvent(e);
};
const click = (target) => target.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const shown = () => Boolean(tip.box() && !tip.box().hidden);
let clicks = 0;
$('ok').addEventListener('click', () => { clicks++; });

// 1. a SHORT tap handled late: down at 1000, the page busy past the long press (the timer runs first), the lift stamped 1030
ptr('pointerdown', $('ok'), 1000);
await sleep(LONG + 30); // the page busy: the long-press timer runs before the lift is handled
eq(shown(), true, '1 setup: the timer ran while the lift waited (the hint shows for now)');
ptr('pointerup', $('ok'), 1030);
click($('ok'));
eq([clicks, shown()], [1, false], '1: a 30 ms tap handled late: its click goes through (OK works), the hint put away');

// 2. a REAL long press: down at 2000, the lift stamped 2600: the hint stays, the click that ends it is swallowed
ptr('pointerdown', $('ok'), 2000);
await sleep(LONG + 30);
ptr('pointerup', $('ok'), 2600);
click($('ok'));
eq([clicks, shown()], [1, true], '2: a 600 ms press: a long press: its click swallowed, the hint stays');

// 3. a long press that ends in a drag (no click): the next tap's click goes through
ptr('pointerdown', $('ok'), 3000);
await sleep(LONG + 30);
ptr('pointermove', $('c'), 3700, 130, 400); // the finger moves away (a drag)
ptr('pointerup', $('c'), 3800, 130, 400); // lifted elsewhere: no click
ptr('pointerdown', $('ok'), 5000);
ptr('pointerup', $('ok'), 5040);
click($('ok'));
eq(clicks, 2, '3: after a long press that ended in a drag, the next tap on OK clicks');
tip.destroy();
await win.happyDOM.close();
console.log(`tooltip-busy-tap-1136-node: ${checks} checks passed`);
