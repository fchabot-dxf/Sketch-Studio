// tests/helpers/relief-columns.js — TASK 1146: the COLUMNS the 3D Review draws over buildRelief's grid (apps/shaper/src/review-heightfield.js: each cell a flat top
// at its height, none where it is through; its bottom under any wood; a vertical wall between two cells of different heights; the grid's side where its edge is
// the board's: board.skirt), as AREAS, read from the grid: the drawing's own geometry, for the node tests that measure the part's faces.
/** columns(rel) -> { up: Map(height -> top area), bottom, wall, skirt } (mm2). */
export function columns(rel) {
  const g = rel.grid, T = g.T, A = g.dx * g.dy, up = new Map(), S = rel.board.skirt || {};
  let bottom = 0, wall = 0, skirt = 0;
  const h = (i, j) => Math.max(-T, g.hc[j * g.nx + i]);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const v = h(i, j);
    if (v > -T + 1e-9) { up.set(v, (up.get(v) || 0) + A); bottom += A; }
    if (i + 1 < g.nx) wall += Math.abs(v - h(i + 1, j)) * g.dy;
    if (j + 1 < g.ny) wall += Math.abs(v - h(i, j + 1)) * g.dx;
    if ((S.minX && i === 0) || (S.maxX && i === g.nx - 1)) skirt += (v + T) * g.dy;
    if ((S.minY && j === 0) || (S.maxY && j === g.ny - 1)) skirt += (v + T) * g.dx;
  }
  return { up, bottom, wall, skirt };
}
/** The columns' flat area at height y facing up (s = 1: the tops there) or down (s = -1: the bottom, at -T). */
export function columnsFlatAt(rel, y, s) {
  if (!rel.grid) return 0;
  const c = columns(rel);
  if (s < 0) return Math.abs(y + rel.grid.T) <= 1e-5 ? c.bottom : 0;
  let a = 0;
  for (const [z, ar] of c.up) if (Math.abs(z - y) <= 1e-5) a += ar;
  return a;
}
