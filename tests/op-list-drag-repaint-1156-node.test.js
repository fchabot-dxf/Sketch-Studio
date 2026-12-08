// tests/op-list-drag-repaint-1156-node.test.js — TASK 1156 (BUG-923): a repaint of the Operations list while a row is being dragged must not end the drag.
// Every path that repaints the list (a paths job's result, a plan change, the Simulation card's refresh, a spinner timer, a tap's lit row) ends in the list's ONE
// refresh() (apps/shaper/src/op-list.js); it used to call endDrag() first, so the drag was dropped and the row fell back (the flaky "the drag moved Outside above the deep
// pocket" of op-list-743-live). Now a refresh asked for while a drag is live is held and done ONCE when the drag ends (drop or cancel).
// Fails on main (202e9b1d): the drag ends at the first refresh, the drop moves nothing.
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createOpList } from '../apps/shaper/src/op-list.js';

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const ok = (c, m) => { assert.ok(c, m); checks++; };

const win = new Window({ url: 'http://localhost/', width: 800, height: 600 });
const doc = win.document;
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'Element', 'Event', 'PointerEvent']) if (!(k in globalThis) || k === 'document' || k === 'window') globalThis[k] = k === 'window' ? win : k === 'document' ? doc : win[k];
const ROW_H = 40;
// no layout in happy-dom: a row is ROW_H tall, stacked in DOM order
win.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.classList && this.classList.contains('ops-row')) { const i = [...this.parentNode.querySelectorAll('.ops-row')].indexOf(this); return { left: 0, top: i * ROW_H, width: 300, height: ROW_H, right: 300, bottom: (i + 1) * ROW_H, x: 0, y: i * ROW_H }; }
  return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
};

const mk = (id, label) => ({ id, key: id, rowText: label, label, number: null, regions: '', detail: '', tool: { key: 't', label: 'bit' }, heading: 'bit', on: true });
let plan = ['A', 'B', 'C', 'D'].map((n) => mk(n, `Op ${n}`));
const moves = [];
let repaints = 0;
const host = doc.createElement('div'); doc.body.append(host);
const list = createOpList(host, { getOps: () => { repaints++; return plan; }, onMove: (keys) => { moves.push(keys); plan = keys.map((k) => plan.find((o) => o.key === k)); }, bitHeadings: false });
const host2 = doc.createElement('div'); doc.body.append(host2);
const list2 = createOpList(host2, { getOps: () => plan, onMove: () => {}, bitHeadings: false }); // another mount (Simulation card)
const ids = (h) => [...h.querySelectorAll('.ops-row')].map((r) => r.dataset.id);
const ptr = (type, target, y, extra = {}) => target.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y, pointerType: 'mouse', pointerId: 1, button: 0, ...extra }));
const rowGrip = (h, id) => h.querySelector(`.ops-row[data-id="${id}"] .ops-grip`);

list.refresh(); list2.refresh();
eq(ids(host), ['A', 'B', 'C', 'D'], 'setup: four rows');

// start a drag of A (the grip), move it past the threshold to the gap below C (y 100: the middle of D is 140, C's is 100: below C's middle = before D)
const startDrag = () => { ptr('pointerdown', rowGrip(host, 'A'), 20); ptr('pointermove', win, 60); ptr('pointermove', win, 110); };

// 1. every repaint of the list while the drag is live: the dragged row, its marks and the drop target stay; the drop lands
const repaintsBefore = repaints;
startDrag();
ok(host.querySelector('.ops-row[data-id="A"]').classList.contains('ops-dragging'), '1: the row is dragging');
const rowA = host.querySelector('.ops-row[data-id="A"]');
list.refresh(); list2.refresh(); list.refresh(); // a paths job's result, the Simulation card, a plan change: all end in refresh()
ok(host.querySelector('.ops-row[data-id="A"]') === rowA, '1: the dragged row is still the same element (no repaint under the finger)');
ok(rowA.classList.contains('ops-dragging') && rowA.isConnected, '1: and still marked dragging');
eq(repaints, repaintsBefore, '1: the list did not read its operations while the drag was live');
ptr('pointermove', win, 115);
ptr('pointerup', win, 115);
eq(moves.length, 1, '1: the drop reached onMove once');
eq(moves[0], ['B', 'C', 'A', 'D'], '1: A landed between C and D');
eq(ids(host), ['B', 'C', 'A', 'D'], '1: the list shows the new order');
eq(repaints, repaintsBefore + 1, '1: the held repaint happened ONCE, after the drop');
eq(host.querySelectorAll('.ops-dragging, .ops-drop-before, .ops-drop-after').length, 0, '1: no drag marks left');

// 2. a plan that changed during the drag shows after the drop (the repaint reads the operations of then)
moves.length = 0;
ptr('pointerdown', rowGrip(host, 'B'), 20); ptr('pointermove', win, 60);
plan = [...plan, mk('E', 'Op E')];
list.refresh();
eq(ids(host).length, 4, '2: still the list of before during the drag');
ptr('pointerup', win, 20); // dropped where it was: no move
eq(ids(host), ['B', 'C', 'A', 'D', 'E'], '2: after the drop the list shows the plan of now');

// 3. a cancelled drag (pointercancel) also does the held repaint, and moves nothing
moves.length = 0;
ptr('pointerdown', rowGrip(host, 'B'), 20); ptr('pointermove', win, 70);
plan = plan.slice(0, 4);
list.refresh();
ptr('pointercancel', win, 70);
eq([moves.length, ids(host)], [0, ['B', 'C', 'A', 'D']], '3: cancelled: nothing moved, the held repaint done');

// 4. with no drag a refresh is immediate, and a second drag works after the first (no stuck drag)
const r0 = repaints; list.refresh();
eq(repaints, r0 + 1, '4: no drag: refresh reads at once');
startDrag();
ptr('pointerup', win, 10);
eq(moves.length, 1, '4: a new drag after a held repaint works');
console.log(`op-list-drag-repaint-1156-node: ${checks} checks passed`);
win.close();
