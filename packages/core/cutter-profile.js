// packages/core/cutter-profile.js — TASK 464: the cross-section of a ROUND-bit cut for each declared cutter shape, as TERRACES.
// PURE. The shape is the cut record's declared `cutterShape` ('endmill' | 'ballnose' | 'vbit' | TASK 842: 'taperball' | 'taperflat') + `cutterAngle` (V-bit
// included angle, the VBIT_PRESETS value; vbitHalfAngleTan stays the ONE V-bit helper). toolDia = the bit's widest diameter (TASK 842: a TAPERED bit's toolDia
// is its TIP diameter, its cone is `taper` = { taperAngle (degrees per side), shankDia (mm) }).
//
// A groove cut to `depth` (tip at `depth`) has depth D(x) at distance x from its centre line:
//   endmill   flat: D = depth for x <= r                                  (no terraces needed: the footprint IS the floor)
//   ballnose  the ball centre is r above the lowest point: D(x) = (depth - r) + sqrt(r^2 - x^2); at the surface (shallow cut,
//             depth < r) the groove is only sqrt(r^2 - (r-depth)^2) wide
//   vbit      D(x) = depth - x / tan(halfAngle), reaching the surface at x = depth * tan(halfAngle) (capped at the flute radius r)
//   TASK 842, the TAPERED bits: D(x) = depth - cutterHeightAt(x), the cutter's own surface (its height above its tip at radius x):
//   taperflat a flat tip of radius rt, then a cone of half-angle a: h = 0 for x <= rt, h = (x - rt) / tan a beyond
//   taperball a ball tip of radius rt, the cone TANGENT to it: the tangent point is at x_t = rt cos a, h_t = rt (1 - sin a); h = rt - sqrt(rt^2 - x^2) for
//             x <= x_t, h = h_t + (x - x_t) / tan a beyond
//   TASK 852, the BOWL bit (a flat bottom with rounded corners): `bowl` = { cornerRadius c }, 0 < c <= r. h = 0 for x <= r - c (the flat floor, diameter - 2 c wide), then
//             the quarter circle of the corner: h = c - sqrt(c^2 - (x - (r - c))^2), reaching h = c at the edge x = r. c = r IS the ball nose.
//   both are CAPPED by the shank (radius rs): the cutter is no wider than rs (a cut deeper than the cone is a straight wall at rs, as a V-bit at r).
// The relief model builds stair-steps: n terraces over half-widths e_j = xMax * j / n, each cut at D(mid of its step) (the
// innermost at the true depth), so each step is within half a step of the true profile.

/** tan(half the V-bit's INCLUDED angle) (90 -> 1, 60 -> tan 30). The ONE V-bit helper (TASK 741: its home since V-carve was removed). */
export function vbitHalfAngleTan(angle) {
  const halfAngle = (Number(angle) || 90) / 2;
  return Math.tan((halfAngle * Math.PI) / 180);
}


/** TASK 842: is this shape a TAPERED bit (a cone from its tip, capped by its shank: `taper` = { taperAngle, shankDia })? */
export const isTaperedCutter = (shape) => shape === 'taperball' || shape === 'taperflat';
/** Does this shape need terraces (is it anything but a flat endmill)? */
export const isShapedCutter = (shape) => shape === 'ballnose' || shape === 'vbit' || shape === 'bowl' || isTaperedCutter(shape);

// the cone of a tapered bit: tip radius, half-angle tan, shank radius, the ball's tangent point (x_t, h_t); null when it is not a valid cone
function taperGeom(shape, toolDia, taper) {
  const rt = (Number(toolDia) || 0) / 2, a = Number(taper && taper.taperAngle), rs = (Number(taper && taper.shankDia) || 0) / 2;
  if (!(rt > 0) || !(a > 0 && a < 90) || !(rs > rt)) return null;
  const rad = (a * Math.PI) / 180, t = Math.tan(rad);
  const ball = shape === 'taperball';
  return { rt, t, rs, xt: ball ? rt * Math.cos(rad) : rt, ht: ball ? rt * (1 - Math.sin(rad)) : 0, ball };
}

// TASK 852: a bowl bit's corner radius (mm) when it is valid for the diameter (0 < c <= r, up to rounding), else null (never guessed or clamped)
function bowlCorner(toolDia, extra) {
  const r = (Number(toolDia) || 0) / 2, c = Number(extra && extra.cornerRadius);
  return r > 0 && c > 0 && c <= r * (1 + 1e-12) ? { r, c: Math.min(c, r) } : null;
}
// the bowl's height above its lowest point at radius x (0 <= x <= r)
const bowlHeight = (g, x) => (x <= g.r - g.c ? 0 : g.c - Math.sqrt(Math.max(0, g.c * g.c - (x - (g.r - g.c)) ** 2)));

/**
 * TASK 842: the HEIGHT of a tapered cutter's surface above its tip at radius x (mm), or null beyond its widest radius (the shank: a straight side) or for a
 * shape that is not tapered / an invalid cone. `toolDia` = the tip diameter; `taper` = { taperAngle (degrees per side), shankDia (mm) }. TASK 852: a BOWL bit
 * too (`toolDia` = its diameter, `taper` = { cornerRadius }).
 */
export function cutterHeightAt(shape, toolDia, x, taper) {
  if (shape === 'bowl') { // TASK 852: `taper` = the bit's extra fields ({ cornerRadius })
    const g = bowlCorner(toolDia, taper), ax = Math.abs(Number(x));
    return g && ax <= g.r ? bowlHeight(g, ax) : null;
  }
  if (!isTaperedCutter(shape)) return null;
  const g = taperGeom(shape, toolDia, taper), r = Math.abs(Number(x));
  if (!g || !(r <= g.rs)) return null;
  if (r <= g.xt) return g.ball ? g.rt - Math.sqrt(Math.max(0, g.rt * g.rt - r * r)) : 0;
  return g.ht + (r - g.xt) / g.t;
}

/**
 * TASK 1084: each bit's own SURFACE, declared ONCE per profile: the cutter's height above its tip at radius x (`heightAt`), the radius at a height h above its tip
 * (`radiusAt`, its inverse: where a cut h deep meets the board), its widest cutting radius (`reach`: a tapered bit's shank, a V-bit's flutes: no wider) and the
 * radius its flat tip spans (`flatTo`: 0 for a pointed or round tip). The height-map carve (#core/heightmap-carve.js) and cutterProfile read it; nothing else
 * restates a profile. `bit` = { cutterShape, toolDia (a tapered bit's TIP diameter), cutterAngle (a V-bit's INCLUDED angle), tipWidth (a V-bit's flat tip, mm;
 * none = a sharp point), taperAngle + shankDia (a tapered bit), cornerRadius (a bowl) }.
 */
const SURFACES = {
  endmill(b) {
    const r = (Number(b.toolDia) || 0) / 2;
    return r > 0 ? { reach: r, flatTo: r, heightAt: () => 0, radiusAt: () => r } : null;
  },
  ballnose(b) {
    const r = (Number(b.toolDia) || 0) / 2;
    if (!(r > 0)) return null;
    return { reach: r, flatTo: 0, heightAt: (x) => r - Math.sqrt(Math.max(0, r * r - x * x)), radiusAt: (h) => (h >= r ? r : Math.sqrt(Math.max(0, r * r - (r - h) * (r - h)))) };
  },
  vbit(b) { // the V's cone from its flat tip (half the tip width), at the half-angle of its included angle; no wider than its flutes
    const r = (Number(b.toolDia) || 0) / 2, w = b.tipWidth == null || b.tipWidth === '' ? 0 : Number(b.tipWidth) / 2, t = vbitHalfAngleTan(Number(b.cutterAngle) || 90);
    if (!(r > 0) || !(w >= 0 && w < r)) return null;
    return { reach: r, flatTo: w, heightAt: (x) => (x <= w ? 0 : (x - w) / t), radiusAt: (h) => Math.min(r, w + h * t) };
  },
  taperball: (b) => taperSurface('taperball', b),
  taperflat: (b) => taperSurface('taperflat', b),
  bowl(b) { // TASK 852: the flat floor, then the corner's quarter circle
    const g = bowlCorner(b.toolDia, b);
    if (!g) return null;
    return { reach: g.r, flatTo: g.r - g.c, heightAt: (x) => bowlHeight(g, Math.min(Math.abs(x), g.r)),
      radiusAt: (h) => (h >= g.c ? g.r : (g.r - g.c) + Math.sqrt(Math.max(0, g.c * g.c - (g.c - h) * (g.c - h)))) };
  },
};
function taperSurface(shape, b) { // TASK 842: the tip (a ball or a flat), the cone tangent to it, capped by the shank
  const g = taperGeom(shape, b.toolDia, b);
  if (!g) return null;
  return { reach: g.rs, flatTo: g.ball ? 0 : g.rt, heightAt: (x) => cutterHeightAt(shape, b.toolDia, Math.min(Math.abs(x), g.rs), b),
    radiusAt: (h) => Math.min(g.rs, h <= g.ht ? (g.ball ? Math.sqrt(Math.max(0, g.rt * g.rt - (g.rt - h) * (g.rt - h))) : g.rt) : g.xt + (h - g.ht) * g.t) };
}
/** TASK 1084: the surface of a bit (SURFACES above), or null for an unknown shape or an invalid bit (never guessed). */
export function cutterSurface(bit) {
  const make = bit && SURFACES[bit.cutterShape || 'endmill'];
  return make ? make(bit) : null;
}

/** The depth profile D(x) and widest half-width xMax of a groove, or null for an endmill / a degenerate cut. TASK 842: `taper` = a tapered bit's cone. TASK 1084:
 *  read off the bit's declared surface (cutterSurface): D(x) = depth - its height at x, xMax = where it meets the board (never wider than its reach). */
export function cutterProfile(shape, toolDia, angle, depth, taper = null) {
  const d = Number(depth);
  if (shape === 'endmill' || !SURFACES[shape] || !(d > 0)) return null;
  const s = cutterSurface({ ...(taper || {}), cutterShape: shape, toolDia, cutterAngle: angle });
  if (!s) return null;
  return { shape, r: (Number(toolDia) || 0) / 2, xMax: Math.min(s.reach, s.radiusAt(d)), depthAt: (x) => d - s.heightAt(Math.min(Math.abs(x), s.reach)) };
}

/**
 * TASK 852b (owner: the bowl's rounded corner "looks like stepped"): the terraces of a shaped groove are placed by a declared HEIGHT TOLERANCE, not a fixed
 * count: TERRACE_STEP_MM is the tallest a step may be (the stepped surface then stands within a step of the true profile), up to TERRACE_MAX terraces (a
 * deeper groove would need more than the 3D view can afford: there each step is H / TERRACE_MAX high, said in the WORK-LOG).
 */
export const TERRACE_STEP_MM = 0.05;
export const TERRACE_MAX = 64;
const TERRACE_MIN = 2;

/**
 * The whole model's terrace budget: the relief model unions every terrace of every item, so its build time grows with (items x terraces). TERRACE_BUDGET is the
 * most terraces all the shaped items of one model may have between them (about what the old fixed 6 per item cost on a 381-item relief); `terracesPerItem(n)` is
 * each of n items' share (never below TERRACE_BUDGET_MIN). A model of a few shaped cuts gets the full terraceCount; a big relief gets a coarser one.
 */
export const TERRACE_BUDGET = 3000;
export const TERRACE_BUDGET_MIN = 6;
export const terracesPerItem = (items) => (items > 0 ? Math.max(TERRACE_BUDGET_MIN, Math.floor(TERRACE_BUDGET / items)) : TERRACE_MAX);

/** How many terraces a groove gets: its drop from the centre to the widest edge (H) over TERRACE_STEP_MM, between TERRACE_MIN and TERRACE_MAX; 0 for none. */
export function terraceCount(shape, toolDia, angle, depth, taper = null) {
  const p = cutterProfile(shape, toolDia, angle, depth, taper);
  if (!p) return 0;
  const H = Number(depth) - p.depthAt(p.xMax);
  return Math.min(TERRACE_MAX, Math.max(TERRACE_MIN, Math.ceil(H / TERRACE_STEP_MM)));
}

/**
 * The terraces of a shaped groove: [{ halfWidth, depth }] from the narrowest (deepest) to the widest (shallowest). TASK 842: `taper` = a tapered bit's cone.
 * TASK 852b: the terraces are EQUAL STEPS IN HEIGHT: terrace j reaches out to where the profile has dropped j H / n (bisection on the one profile function, so the
 * steep rim of a ball or bowl gets as fine steps as its flat middle), cut to the depth at the middle of its band (the innermost at the true depth): the step is
 * H / n high. `count` defaults to terraceCount.
 */
export function cutterTerraces(shape, toolDia, angle, depth, taper = null, count = terraceCount(shape, toolDia, angle, depth, taper)) {
  const p = cutterProfile(shape, toolDia, angle, depth, taper), n = count;
  if (!p || !(n >= 1)) return [];
  const d = Number(depth), H = d - p.depthAt(p.xMax), out = [];
  for (let j = 1; j <= n; j++) {
    let e = p.xMax;
    if (j < n) { // the widest x where the profile has dropped at most j H / n (the drop never decreases with x)
      let lo = 0, hi = p.xMax;
      for (let it = 0; it < 48; it++) { const m = (lo + hi) / 2; if (d - p.depthAt(m) <= (H * j) / n) lo = m; else hi = m; }
      e = lo;
    }
    out.push({ halfWidth: e, depth: j === 1 ? d : Math.max(1e-6, d - (H * (j - 0.5)) / n) });
  }
  return out;
}

/**
 * TASK 852d: the flat bottom width each pass leaves and the scallop height between adjacent passes spaced by `stepover` (mm)
 * for a ball-nose or bowl bit in a pocket: { flatWidth, scallopHeight } (mm), or null for shapes without a rounded-corner floor.
 * A ball nose has cornerRadius = diameter / 2 (flatWidth = 0). A bowl bit has flatWidth = diameter - 2 * cornerRadius; when
 * stepover <= flatWidth the flat bottoms meet (scallopHeight = 0), else they meet on the corner of radius c at half-gap
 * delta = (stepover - flatWidth) / 2, giving h = c - sqrt(c^2 - delta^2) (capped at c when stepover >= diameter).
 */
export function pocketScallop(shape, toolDia, stepover, extra = null) {
  const D = Number(toolDia), s = Number(stepover);
  if (!(D > 0) || !(s > 0)) return null;
  const r = D / 2;
  let c;
  if (shape === 'ballnose') c = r;
  else if (shape === 'bowl') { const g = bowlCorner(D, extra); if (!g) return null; c = g.c; }
  else return null;
  const flatWidth = Math.max(0, D - 2 * c);
  const delta = Math.max(0, (s - flatWidth) / 2);
  const scallopHeight = delta >= c ? c : c - Math.sqrt(c * c - delta * delta);
  return { flatWidth, scallopHeight };
}
