// packages/core/rest-stock.js — TASK 1154 (owner 2026-12-07: "Is it possible that contour 2 only machines the places that didn't get machined? ... Yes like rest machining ...
// rest machining has to 'look behind'"): THE STOCK a rest-machining operation looks behind at: what the operations ABOVE it leave of the board, carved by the Review's
// OWN carve (#core/relief-model.js carvePlanOf: each item's bit-centre travel carved with its bit's exact profile, an Origin pocket's centre region filled; #core/
// heightmap-carve.js), on a grid at the cell the rest engine asks for. PURE (no DOM).
//
// stockGrid({ items, box, cell, T }) -> { stockAt(X, Y) (the carved height at a world point, base mm: 0 = the board's top, below 0 cut; the nearest grid point; outside
//   the grid: the board's top), grid, ms }: `items` = the operations' footprint items ({ cutType, cutDepth, footprints, shape }: #core/relief-model.js buildRelief's form),
//   `box` = [minX, minY, maxX, maxY] (world mm) to cover, `cell` = its spacing (mm), `T` = the board's thickness.
import { carvePlanOf, carvePieces, carveFills } from './relief-model.js';
import { createCarveGrid } from './heightmap-carve.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export function stockGrid({ items, box, cell, T }) {
  const t0 = now();
  const W = Math.max(cell, box[2] - box[0]), H = Math.max(cell, box[3] - box[1]);
  const g = createCarveGrid({ minX: box[0], minY: box[1], maxX: box[0] + W, maxY: box[1] + H, thickness: T, resolution: { cellMm: cell, maxCells: Math.ceil(Math.max(W, H) / cell) + 2, maxCellsLarge: Math.ceil(Math.max(W, H) / cell) + 2, largeMm: Infinity } });
  for (const it of items) { const plan = carvePlanOf(it, T); if (plan) { carvePieces(g, plan); carveFills(g, plan); } }
  const stockAt = (X, Y) => {
    const i = Math.round((X - g.x0) / g.dx), j = Math.round((Y - g.y0) / g.dy);
    return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? 0 : g.hc[j * g.nx + i];
  };
  return { stockAt, grid: g, ms: now() - t0 };
}
