// apps/shaper/src/review-heightfield.js — TASK 1146: the carved board DRAWN FROM ITS GRID (advisor round 3): the surface through the cells' exact SAMPLES (#core
// heightmap-carve: each cell's four corners, shared with its neighbours, and its centre; four triangles from the centre to each side's corners: CONTINUOUS from
// cell to cell) and, where a true step (two floors) crosses a cell, its two flats and the vertical wall on the step's line (#core cellSteps); a SUBDIVIDED cell
// (round 6: a steep cell no floor-to-floor wall holds) is four quarter cells, each four triangles through exact samples (its sides' middles, its quarter
// centres: texture hfQ), and a cell beside one draws that side through its exact middle (the same line). A fragment shader
// walks the ray through the cells (a 2D DDA, cell by cell: Amanatides & Woo) and stops at the first surface it meets: a cell's triangle, a step's flat or wall,
// a wall where two cells' surfaces differ by more than the tolerance (only beside a step: elsewhere they are one surface), the board's bottom under a cell, or the
// grid's own side. The same model in JS: #core cellSurfaceAt (the tests).
// The wood's LOOK is the Review's two materials (review-view.js faceMaterial / edgeMaterial: the look's colours, textures, roughness): this one material is a
// MeshStandardMaterial (three's own lights and shading) whose fragment shader finds the surface first and then lights it as a face (a top or the bottom: the
// face material's colour and texture, the Review's planar UVs; round 6: a carved wall too) or an edge (the grid's side, a through-cut's wall: the edge material's), shaded by depth as the meshes are
// (review-view.js shadeOf: the same table, handed in). It writes the surface's own depth (gl_FragDepth), so the rest of the scene meets it where it truly is.
// The geometry it rasterises is only the grid's box, drawn from its BACK faces (so a camera inside the box still sees the cells in front of it).
// three is passed in (review-view.js imports it dynamically).
import { wallTolOf, NO_STEP, SUB_CELL } from '#core/heightmap-carve.js';

const MAX_STEPS = 8192; // cells a ray may cross (a grid is at most this wide across its diagonal: CARVE_GRID's cap)

const PARS = /* glsl */`
centroid varying vec3 vHfWorld; // (centroid: at the box's edge a pixel's centre may lie off the box; a covered sample's point is on it, so its ray meets the box)
varying vec3 vHfGrad; // the same point, plainly interpolated: its derivatives are the texture's footprint (a centroid value's are not reliable at the edge)
uniform sampler2D hfL;         // R32F: the cells' samples (#core heightmap-carve g.hl: a lattice at half the cell; (2i, 2j) a corner, (2i + 1, 2j + 1) a centre)
uniform sampler2D hfS;         // RGBA32F per cell (#core cellSteps): a true step's line (its normal's angle, NO_STEP: none; its offset), the flats either side of it;
                               // SUB_CELL: subdivided (TASK 1146 round 6); NO_STEP: y = the sides drawn through their exact middles (bits, -y +x +y -x)
uniform sampler2D hfQ;         // RGBA32F per cell: a subdivided cell's quarter cells' centres (00, 10, 11, 01: #core heightmap-carve g.hq)
uniform vec4 hfGrid;           // the cells' corner (x, y = sketch y) and size (dx, dy)
uniform ivec2 hfCells;         // nx, ny
uniform float hfT;             // the board's thickness
uniform float hfTol;           // the wall tolerance (#core heightmap-carve wallTolOf): beside a step, two cells closer than this join, farther a wall stands
uniform vec4 hfSkirt;          // 1 where the grid's side IS the board's edge (min x, max x, min y, max y: relief-model board.skirt), 0 where the board goes on
uniform mat4 hfProj;           // the camera's projection (the depth the surface writes)
uniform sampler2D hfFaceMap; uniform float hfFaceHasMap; uniform mat3 hfFaceUvT; uniform float hfGrainAlongX; uniform float hfTile;
uniform sampler2D hfEdgeMap; uniform float hfEdgeHasMap; uniform mat3 hfEdgeUvT; uniform float hfEdgeTile; uniform vec3 hfEdgeColor; uniform vec3 hfEdgeEmissive;
uniform vec2 hfShTop; uniform vec2 hfShFloor; uniform vec2 hfShWall; uniform vec2 hfShSide; uniform vec2 hfShBottom; // [tone, darkening over the full thickness]
// one cell: its corners' and centre's samples, and its step if it has one (the high side flat at zF where (p - c) . n >= e; the low side: the triangles through its
// samples, each high one taken at its lowest low neighbour round the cell, else at zB: #core heightmap-carve lowSide)
struct HfCell { vec2 c; float z00; float z10; float z01; float z11; float zc; bool step; vec2 n; float e; float zF; float zB; bool sub; bool mids; float m0; float m1; float m2; float m3; vec4 q; };
float hfLowOf(float v, float high) { return v >= high ? 1e30 : v; }
float hfSub(float v, float a, float b, float high, float zL) { if (v < high) return v; float m = min(hfLowOf(a, high), hfLowOf(b, high)); return m < 1e29 ? m : zL; }
HfCell hfCell(int i, int j) {
  HfCell C; C.c = vec2(hfGrid.x + (float(i) + 0.5) * hfGrid.z, hfGrid.y + (float(j) + 0.5) * hfGrid.w);
  ivec2 q = ivec2(2 * i, 2 * j);
  C.z00 = texelFetch(hfL, q, 0).r; C.z10 = texelFetch(hfL, q + ivec2(2, 0), 0).r; C.z01 = texelFetch(hfL, q + ivec2(0, 2), 0).r; C.z11 = texelFetch(hfL, q + ivec2(2, 2), 0).r;
  C.zc = texelFetch(hfL, q + ivec2(1, 1), 0).r;
  vec4 s = texelFetch(hfS, ivec2(i, j), 0);
  C.sub = abs(s.x - ${SUB_CELL}.0) < 0.5; C.step = s.x < ${SUB_CELL}.0 - 0.5; C.n = vec2(cos(s.x), sin(s.x)); C.e = s.y; C.zF = s.z; C.zB = s.w;
  if (C.step && C.zB < 0.5) { // the low side's samples (ring order 00, 10, 11, 01; a crease's cell, zB = 1: as they are)
    float h = C.zF - hfTol, a = C.z00, b = C.z10, c = C.z11, d = C.z01;
    C.z00 = hfSub(a, d, b, h, C.zB); C.z10 = hfSub(b, a, c, h, C.zB); C.z11 = hfSub(c, b, d, h, C.zB); C.z01 = hfSub(d, c, a, h, C.zB);
    C.zc = C.zc >= h ? C.zB : C.zc;
  }
  // the sides' middles: exact where the side is drawn through it (a subdivided cell's, or a side shared with one), else the corners' mean (the same plane)
  int bits = C.sub ? 15 : C.step ? 0 : int(s.y + 0.5);
  C.mids = !C.sub && bits != 0; // (a side through its exact middle: that side's two halves are two planes)
  C.m0 = (bits & 1) != 0 ? texelFetch(hfL, q + ivec2(1, 0), 0).r : 0.5 * (C.z00 + C.z10);
  C.m1 = (bits & 2) != 0 ? texelFetch(hfL, q + ivec2(2, 1), 0).r : 0.5 * (C.z10 + C.z11);
  C.m2 = (bits & 4) != 0 ? texelFetch(hfL, q + ivec2(1, 2), 0).r : 0.5 * (C.z01 + C.z11);
  C.m3 = (bits & 8) != 0 ? texelFetch(hfL, q + ivec2(0, 1), 0).r : 0.5 * (C.z00 + C.z01);
  C.q = C.sub ? texelFetch(hfQ, ivec2(i, j), 0) : vec4(0.0);
  return C;
}
// a FAN: a square (centre c, half-sides h) drawn as triangles from its centre: one a side from the centre to the side's two corners, or two through the side's
// middle (corner values 00, 10, 11, 01; the sides' middles: -y, +x, +y, -x). A cell is one fan; a subdivided cell four (its quarter cells: corners the cell's
// corner, its sides' middles and its centre; centre its quarter centre; their sides' middles the corners' mean)
struct HfFan { vec2 c; vec2 h; float z00; float z10; float z11; float z01; float zc; float m0; float m1; float m2; float m3; };
HfFan hfFanOf(HfCell C, int k) {
  HfFan F; F.h = 0.5 * hfGrid.zw;
  if (k < 0) { F.c = C.c; F.z00 = C.z00; F.z10 = C.z10; F.z11 = C.z11; F.z01 = C.z01; F.zc = C.zc; F.m0 = C.m0; F.m1 = C.m1; F.m2 = C.m2; F.m3 = C.m3; return F; }
  F.h *= 0.5;
  if (k == 0) { F.c = C.c - F.h; F.z00 = C.z00; F.z10 = C.m0; F.z11 = C.zc; F.z01 = C.m3; F.zc = C.q.x; }
  else if (k == 1) { F.c = C.c + vec2(F.h.x, -F.h.y); F.z00 = C.m0; F.z10 = C.z10; F.z11 = C.m1; F.z01 = C.zc; F.zc = C.q.y; }
  else if (k == 2) { F.c = C.c + F.h; F.z00 = C.zc; F.z10 = C.m1; F.z11 = C.z11; F.z01 = C.m2; F.zc = C.q.z; }
  else { F.c = C.c + vec2(-F.h.x, F.h.y); F.z00 = C.m3; F.z10 = C.zc; F.z11 = C.m2; F.z01 = C.z01; F.zc = C.q.w; }
  F.m0 = 0.5 * (F.z00 + F.z10); F.m1 = 0.5 * (F.z10 + F.z11); F.m2 = 0.5 * (F.z01 + F.z11); F.m3 = 0.5 * (F.z00 + F.z01);
  return F;
}
// the fan p lies in (a subdivided cell's quarter cell)
int hfFanAt(HfCell C, vec2 p) { if (!C.sub) return -1; vec2 r = p - C.c; return r.y < 0.0 ? (r.x < 0.0 ? 0 : 1) : (r.x < 0.0 ? 3 : 2); }
// half-triangle t of a fan (side t / 2: 0 +x, 1 -x, 2 +y, 3 -y; half t % 2: 0 toward the side's first corner (-y or -x), 1 its second): its plane z = zc + g . (p - c)
vec2 hfHalfG(HfFan F, int t) {
  int s = t / 2; float sg = (t & 1) == 0 ? -1.0 : 1.0;
  if (s == 0) return vec2((F.m1 - F.zc) / F.h.x, sg * ((sg < 0.0 ? F.z10 : F.z11) - F.m1) / F.h.y);
  if (s == 1) return vec2(-(F.m3 - F.zc) / F.h.x, sg * ((sg < 0.0 ? F.z00 : F.z01) - F.m3) / F.h.y);
  if (s == 2) return vec2(sg * ((sg < 0.0 ? F.z01 : F.z11) - F.m2) / F.h.x, (F.m2 - F.zc) / F.h.y);
  return vec2(sg * ((sg < 0.0 ? F.z00 : F.z10) - F.m0) / F.h.x, -(F.m0 - F.zc) / F.h.y);
}
int hfHalfOf(HfFan F, vec2 p) {
  vec2 r = (p - F.c) / F.h;
  int s = r.x >= abs(r.y) ? 0 : -r.x >= abs(r.y) ? 1 : r.y >= 0.0 ? 2 : 3;
  return 2 * s + ((s < 2 ? r.y : r.x) >= 0.0 ? 1 : 0);
}
bool hfInHalf(HfFan F, int t, vec2 p, bool whole) { // (whole: the side's whole triangle, its middle the corners' mean)
  vec2 r = (p - F.c) / F.h; int s = t / 2;
  float e = 1e-2, b = s < 2 ? r.y : r.x; // (overlapping a little: a point on a seam, read in single precision, is in one of the two)
  bool side = s == 0 ? r.x >= abs(r.y) - e : s == 1 ? -r.x >= abs(r.y) - e : s == 2 ? r.y >= abs(r.x) - e : -r.y >= abs(r.x) - e;
  return side && abs(r.x) <= 1.0 + e && abs(r.y) <= 1.0 + e && (whole || ((t & 1) == 0 ? b <= e : b >= -e));
}
bool hfFront(HfCell C, vec2 p) { return dot(p - C.c, C.n) >= C.e; }
// the surface at p (never above the board's top; -T and below: no wood there) and its normal
float hfTriZ(HfCell C, vec2 p) { HfFan F = hfFanOf(C, hfFanAt(C, p)); return min(0.0, F.zc + dot(hfHalfG(F, hfHalfOf(F, p)), p - F.c)); }
float hfZ(HfCell C, vec2 p) { return C.step && hfFront(C, p) ? C.zF : hfTriZ(C, p); }
vec3 hfNormal(HfCell C, vec2 p) { if (C.step && hfFront(C, p)) return vec3(0.0, 1.0, 0.0); HfFan F = hfFanOf(C, hfFanAt(C, p)); vec2 g = hfHalfG(F, hfHalfOf(F, p)); return normalize(vec3(-g.x, 1.0, -g.y)); }
bool hfSolidAt(HfCell C, vec2 p) { return hfZ(C, p) > -hfT + 1e-4; }
// advisor round 4: the SHADING normal of a triangle of a cell with no step: its corners' and centre's own normals (the samples' slopes: central differences over
// the neighbouring corners; the centre's from its corners) mixed by where p lies in it, so a curved flank shades smoothly; a corner whose normal turns more than
// 30 degrees from the triangle's own (a wall's or a floor's edge beside it) keeps the triangle's: floors and walls stay crisp. The geometry is unchanged.
float hfLat(ivec2 q) { return texelFetch(hfL, clamp(q, ivec2(0), ivec2(2 * hfCells.x, 2 * hfCells.y)), 0).r; }
vec3 hfKeep(vec3 n, vec3 face) { return dot(n, face) < 0.866025 ? face : n; }
vec3 hfCornerRaw(ivec2 q) { // a corner's own normal: the central differences over its neighbouring corners
  ivec2 top = ivec2(2 * hfCells.x, 2 * hfCells.y);
  ivec2 xa = ivec2(max(q.x - 2, 0), q.y), xb = ivec2(min(q.x + 2, top.x), q.y), ya = ivec2(q.x, max(q.y - 2, 0)), yb = ivec2(q.x, min(q.y + 2, top.y));
  float gx = (hfLat(xb) - hfLat(xa)) / (0.5 * hfGrid.z * float(xb.x - xa.x)), gy = (hfLat(yb) - hfLat(ya)) / (0.5 * hfGrid.w * float(yb.y - ya.y));
  return normalize(vec3(-gx, 1.0, -gy));
}
vec3 hfCornerN(ivec2 q, vec3 face) { return hfKeep(hfCornerRaw(q), face); }
vec3 hfSmoothNormal(HfCell C, int i, int j, int s, vec2 p, vec2 g) {
  vec3 face = normalize(vec3(-g.x, 1.0, -g.y));
  ivec2 q = ivec2(2 * i, 2 * j);
  ivec2 qa = s == 0 ? q + ivec2(2, 0) : s == 1 ? q : s == 2 ? q + ivec2(0, 2) : q;
  ivec2 qb = s == 0 ? q + ivec2(2, 2) : s == 1 ? q + ivec2(0, 2) : s == 2 ? q + ivec2(2, 2) : q + ivec2(2, 0);
  vec2 hxy = 0.5 * hfGrid.zw, pa = C.c + (vec2(qa - q) - 1.0) * hxy, pb = C.c + (vec2(qb - q) - 1.0) * hxy;
  vec2 gc = vec2((C.z10 + C.z11 - C.z00 - C.z01) / (2.0 * hfGrid.z), (C.z01 + C.z11 - C.z00 - C.z10) / (2.0 * hfGrid.w));
  vec3 nc = hfKeep(normalize(vec3(-gc.x, 1.0, -gc.y)), face), na = hfCornerN(qa, face), nb = hfCornerN(qb, face);
  vec2 v0 = pa - C.c, v1 = pb - C.c, v2 = p - C.c; // (p's weights in the triangle c, a, b)
  float den = v0.x * v1.y - v1.x * v0.y;
  if (abs(den) < 1e-12) return face;
  float wa = clamp((v2.x * v1.y - v1.x * v2.y) / den, 0.0, 1.0), wb = clamp((v0.x * v2.y - v2.x * v0.y) / den, 0.0, 1.0), wc = max(0.0, 1.0 - wa - wb);
  return normalize(nc * wc + na * wa + nb * wb);
}
// a subdivided cell's SHADING normal: its four corners' own normals (hfCornerRaw) mixed by where p lies in the cell: a steep wall shades as one surface, not
// quarter-cell facet by facet (their slopes alternate along a wall: dark stripes); no 30-degree guard (it would hand a facet's own normal back)
vec3 hfCellNormal(HfCell C, int i, int j, vec2 p) {
  ivec2 q = ivec2(2 * i, 2 * j);
  vec2 w = clamp((p - C.c) / hfGrid.zw + 0.5, 0.0, 1.0);
  vec3 n = mix(mix(hfCornerRaw(q), hfCornerRaw(q + ivec2(2, 0)), w.x), mix(hfCornerRaw(q + ivec2(0, 2)), hfCornerRaw(q + ivec2(2, 2)), w.x), w.y);
  return normalize(n);
}
// the first surface along the ray o + t d (t >= 0) in the grid's box: true and the point, its world normal and its kind (0 a top, 1 a carved wall, 2 the grid's side,
// 3 the bottom, 4 a wall down to the board's bottom: a through-cut's side). TASK 1146 round 6: a wall INSIDE the carving is carved wood (the carved surface's own
// look); only the board's own edges (its side, a through-cut's side) take the edge's look
bool hfMarch(vec3 o, vec3 d, out vec3 P, out vec3 N, out int kind) {
  float X0 = hfGrid.x, Z0 = hfGrid.y, DX = hfGrid.z, DZ = hfGrid.w;
  vec3 lo = vec3(X0, -hfT, Z0), hi = vec3(X0 + float(hfCells.x) * DX, 0.0, Z0 + float(hfCells.y) * DZ);
  vec3 inv = 1.0 / d, ta = (lo - o) * inv, tb = (hi - o) * inv, tmin = min(ta, tb), tmax = max(ta, tb);
  float t0 = max(max(tmin.x, tmin.y), tmin.z), t1 = min(min(tmax.x, tmax.y), tmax.z);
  if (t1 < max(t0, 0.0)) return false;
  int face = t0 == tmin.x ? 0 : t0 == tmin.y ? 1 : 2; // the box face the ray enters by
  float t = max(t0, 0.0);
  vec3 p = o + d * t;
  int i = clamp(int(floor((p.x - X0) / DX)), 0, hfCells.x - 1), j = clamp(int(floor((p.z - Z0) / DZ)), 0, hfCells.y - 1);
  HfCell C = hfCell(i, j);
  if (t0 >= 0.0 && hfSolidAt(C, p.xz)) { // entering the box: its top (where the surface is the board's top), its bottom (under any wood), its side
    float h = hfZ(C, p.xz);
    if (face == 1 && d.y < 0.0 && h >= -1e-6) { P = p; N = vec3(0.0, 1.0, 0.0); kind = 0; return true; }
    if (face == 1 && d.y > 0.0) { P = p; N = vec3(0.0, -1.0, 0.0); kind = 3; return true; }
    if (face != 1) { // in by a side: the board's own edge there (the grid's side is its side), or the board goes on past it (the meshes beyond the grid)
      bool boardEdge = (face == 0 ? (d.x > 0.0 ? hfSkirt.x : hfSkirt.y) : (d.z > 0.0 ? hfSkirt.z : hfSkirt.w)) > 0.5;
      if (!boardEdge && h >= -1e-6) { // through the uncut board beyond: it met that board's top (bottom) first, where the meshes beyond draw it: the same face here
        float tb2 = d.y < 0.0 ? -o.y / d.y : (-hfT - o.y) / d.y;
        P = o + d * tb2; N = vec3(0.0, d.y < 0.0 ? 1.0 : -1.0, 0.0); kind = d.y < 0.0 ? 0 : 3; return true;
      }
      if (boardEdge && p.y < h) { P = p; N = face == 0 ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(d.z)); kind = 2; return true; }
    }
  }
  int si = d.x > 0.0 ? 1 : -1, sj = d.z > 0.0 ? 1 : -1;
  float tdi = abs(DX * inv.x), tdj = abs(DZ * inv.z);
  float tmi = d.x != 0.0 ? (X0 + float(i + (si > 0 ? 1 : 0)) * DX - o.x) * inv.x : 1e30;
  float tmj = d.z != 0.0 ? (Z0 + float(j + (sj > 0 ? 1 : 0)) * DZ - o.z) * inv.z : 1e30;
  for (int n = 0; n < ${MAX_STEPS}; n++) {
    float tn = min(min(tmi, tmj), t1);
    // within this cell, [t, tn]: its triangles (a step's cell: its low side's), its step's high flat and the wall on the step's line; the first of them
    float best = 1e30; vec3 bN = vec3(0.0, 1.0, 0.0); int bK = 0;
    float tSeam = 1e-2 * min(DX, DZ); // (a hit just past the cell's seam, read in single precision, is still this cell's)
    vec3 pe = o + d * t; // (the ray where it enters the cell: a steep triangle's plane is solved from there, not from the far camera (single precision))
    vec2 sa = min(pe.xz, o.xz + d.xz * tn), sb = max(pe.xz, o.xz + d.xz * tn); // (the ray's stretch in the cell: a quarter cell it misses is not tested)
    for (int k = C.sub ? 0 : -1; k < (C.sub ? 4 : 0); k++) { // the triangles (a step's cell: its low side's; a subdivided cell: its quarter cells')
      HfFan F = hfFanOf(C, k);
      if (k >= 0 && (any(lessThan(sb, F.c - F.h * 1.01)) || any(greaterThan(sa, F.c + F.h * 1.01)))) continue;
      int hs = k < 0 && C.mids ? 1 : 2; // (a fan whose sides' middles are the corners' means: its four whole triangles, not eight halves: the per-pixel cost)
      for (int h = 0; h < 8; h += hs) {
        vec2 g = hfHalfG(F, h);
        float den = d.y - dot(g, d.xz);
        if (den >= 0.0) continue;
        float th = t + (F.zc + dot(g, pe.xz - F.c) - pe.y) / den;
        vec2 q = pe.xz + d.xz * (th - t);
        if (th >= t - tSeam && th <= tn + tSeam && th < best && hfInHalf(F, h, q, hs == 2) && !(C.step && hfFront(C, q)) && o.y + d.y * th > -hfT + 1e-4) { best = th; bN = C.step ? normalize(vec3(-g.x, 1.0, -g.y)) : C.sub ? hfCellNormal(C, i, j, q) : hfSmoothNormal(C, i, j, h / 2, q, g); bK = 0; }
      }
    }
    if (C.step) {
      if (d.y < 0.0) { // the high side's flat
        float tl = (C.zF - o.y) / d.y;
        vec2 q = o.xz + d.xz * tl;
        if (tl >= t && tl <= tn && tl < best && hfFront(C, q) && C.zF > -hfT + 1e-4) { best = tl; bN = vec3(0.0, 1.0, 0.0); bK = 0; }
      }
      float dn = dot(d.xz, C.n);
      if (abs(dn) > 1e-12) { // the wall on the line: crossing into the high side below its flat (from the low side, above the low side's surface)
        float te = (C.e - dot(o.xz - C.c, C.n)) / dn;
        vec2 q2 = o.xz + d.xz * te;
        float y = o.y + d.y * te, zLow = hfTriZ(C, q2), zIn = dn > 0.0 ? C.zF : zLow, zOut = dn > 0.0 ? zLow : C.zF;
        if (te >= t && te <= tn && te < best && y < zIn && y > zOut) { best = te; bN = dn > 0.0 ? vec3(-C.n.x, 0.0, -C.n.y) : vec3(C.n.x, 0.0, C.n.y); bK = zLow <= -hfT + 1e-4 ? 4 : 1; }
      }
    }
    if (best < 1e29) { P = o + d * best; N = bN; kind = bK; return true; }
    if (tn >= t1) return false;
    bool alongI = tmi < tmj;
    if (alongI) { i += si; t = tmi; tmi += tdi; } else { j += sj; t = tmj; tmj += tdj; }
    if (i < 0 || j < 0 || i >= hfCells.x || j >= hfCells.y) return false;
    HfCell Cp = C; // (the cell the ray leaves: the wall's low side)
    C = hfCell(i, j);
    p = o + d * t;
    if (hfSolidAt(C, p.xz)) { // into the next cell below its surface: a wall between the two (a real step), or within the tolerance the surface itself (they join)
      float h = hfZ(C, p.xz);
      if (p.y < h - hfTol) { P = p; N = alongI ? vec3(-float(si), 0.0, 0.0) : vec3(0.0, 0.0, -float(sj)); kind = hfZ(Cp, p.xz) <= -hfT + 1e-4 ? 4 : 1; return true; }
      if (p.y <= h) { P = p; N = hfNormal(C, p.xz); kind = 0; return true; }
    }
  }
  return false;
}
`;

const MAIN = /* glsl */`
void main() {
  vec3 hfP, hfN; int hfKind;
  if (!hfMarch(cameraPosition, normalize(vHfWorld - cameraPosition), hfP, hfN, hfKind)) discard;
  vec4 hfView = viewMatrix * vec4(hfP, 1.0);
  vec4 hfClip = hfProj * hfView;
  gl_FragDepth = 0.5 * (hfClip.z / hfClip.w) + 0.5;
  vec3 vViewPosition = -hfView.xyz; // (the lights read the surface's own place: this hides the box's varying)
  bool hfEdge = hfKind == 2 || hfKind == 4; // (the board's own edges; a carved wall (1) is carved wood: the carved floor's look)
  vec2 hfSh = hfKind == 0 ? (hfP.y > -1e-4 ? hfShTop : hfShFloor) : hfKind == 1 ? hfShFloor : hfKind == 4 ? hfShWall : hfKind == 2 ? hfShSide : hfShBottom;
  float hfTone = hfSh.x * (1.0 - hfSh.y * clamp(-hfP.y / hfT, 0.0, 1.0));
`;

const MAP = /* glsl */`
  if (hfEdge) diffuseColor.rgb = hfEdgeColor;
  { // the Review's UVs (review-view.js planarUVs on a face, edgeUVs on an edge), their gradients from the box (smooth: a step does not blur the texture)
    vec2 uv, gx, gy;
    if (hfEdge) {
      bool alongZ = abs(hfN.x) > abs(hfN.z);
      uv = vec2(alongZ ? hfP.z : hfP.x, hfP.y) / hfEdgeTile;
      vec2 ub = vec2(alongZ ? vHfGrad.z : vHfGrad.x, vHfGrad.y) / hfEdgeTile;
      gx = (hfEdgeUvT * vec3(dFdx(ub), 0.0)).xy; gy = (hfEdgeUvT * vec3(dFdy(ub), 0.0)).xy;
      if (hfEdgeHasMap > 0.5) diffuseColor *= textureGrad(hfEdgeMap, (hfEdgeUvT * vec3(uv, 1.0)).xy, gx, gy);
    } else {
      uv = (hfGrainAlongX > 0.5 ? hfP.zx : hfP.xz) / hfTile;
      vec2 ub = (hfGrainAlongX > 0.5 ? vHfGrad.zx : vHfGrad.xz) / hfTile;
      gx = (hfFaceUvT * vec3(dFdx(ub), 0.0)).xy; gy = (hfFaceUvT * vec3(dFdy(ub), 0.0)).xy;
      if (hfFaceHasMap > 0.5) diffuseColor *= textureGrad(hfFaceMap, (hfFaceUvT * vec3(uv, 1.0)).xy, gx, gy);
    }
  }
`;

/**
 * createHeightField(THREE) -> { mesh, setGrid(grid, skirt), update(grid, rect), setLook({ face, edge, grainAlongX, tile, edgeTile, shade }), dispose() }
 *   setGrid(grid, skirt): the grid's samples and its cells' steps (#core heightmap-carve g.hl, cellSteps; the cells: points at x0 + i dx, each its cell's centre) into the textures, the box round them; `skirt`
 *     (#core relief-model board.skirt): the grid's sides that are the board's edge (elsewhere the board goes on beyond the grid).
 *   update(grid, rect): the rows of `rect` ({ j0, j1 }, cells) made again and uploaded (a simulation's carve).
 *   setLook: the two materials of the Review (face / edge: their colour, map, emissive, roughness, metalness, opacity), the UV tiles and the depth shade table.
 */
export function createHeightField(THREE) {
  const uniforms = {
    hfL: { value: null }, hfS: { value: null }, hfQ: { value: null }, hfTol: { value: 0 }, hfSkirt: { value: new THREE.Vector4() }, hfGrid: { value: new THREE.Vector4() }, hfCells: { value: [1, 1] }, hfT: { value: 1 }, hfProj: { value: new THREE.Matrix4() },
    hfFaceMap: { value: null }, hfFaceHasMap: { value: 0 }, hfFaceUvT: { value: new THREE.Matrix3() }, hfGrainAlongX: { value: 0 }, hfTile: { value: 1 },
    hfEdgeMap: { value: null }, hfEdgeHasMap: { value: 0 }, hfEdgeUvT: { value: new THREE.Matrix3() }, hfEdgeTile: { value: 1 }, hfEdgeColor: { value: new THREE.Color() }, hfEdgeEmissive: { value: new THREE.Color() },
    hfShTop: { value: new THREE.Vector2(1, 0) }, hfShFloor: { value: new THREE.Vector2(1, 0) }, hfShWall: { value: new THREE.Vector2(1, 0) }, hfShSide: { value: new THREE.Vector2(1, 0) }, hfShBottom: { value: new THREE.Vector2(1, 0) },
  };
  const material = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\ncentroid varying vec3 vHfWorld;\nvarying vec3 vHfGrad;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHfGrad = vHfWorld;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', PARS + MAIN)
      .replace('#include <map_fragment>', MAP)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= hfTone;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize((viewMatrix * vec4(hfN, 0.0)).xyz);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'if (hfEdge) totalEmissiveRadiance = hfEdgeEmissive;');
  };
  material.customProgramCacheKey = () => 'review-heightfield-1146';
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'heightfield';
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (renderer, scene, camera) => { uniforms.hfProj.value.copy(camera.projectionMatrix); };
  let texL = null, texS = null, texQ = null, dataL = null, dataS = null, dataQ = null;
  const tex = (data, w, h, format) => { const t = new THREE.DataTexture(data, w, h, format, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const LX = (g) => 2 * g.nx + 1;
  // the samples of lattice rows b0..b1 into the texture's data (single precision)
  const copyRows = (g, b0, b1) => { const w = LX(g); for (let b = Math.max(0, b0); b <= Math.min(2 * g.ny, b1); b++) for (let a = 0; a < w; a++) dataL[b * w + a] = g.hl[b * w + a]; };
  function setGrid(g, skirt) {
    uniforms.hfSkirt.value.set(skirt.minX ? 1 : 0, skirt.maxX ? 1 : 0, skirt.minY ? 1 : 0, skirt.maxY ? 1 : 0);
    const { nx, ny } = g;
    if (!texS || texS.image.width !== nx || texS.image.height !== ny) {
      if (texS) { texL.dispose(); texS.dispose(); texQ.dispose(); }
      dataL = new Float32Array(LX(g) * (2 * ny + 1)); dataS = new Float32Array(4 * nx * ny); dataQ = new Float32Array(4 * nx * ny);
      texL = tex(dataL, LX(g), 2 * ny + 1, THREE.RedFormat); texS = tex(dataS, nx, ny, THREE.RGBAFormat); texQ = tex(dataQ, nx, ny, THREE.RGBAFormat);
      uniforms.hfL.value = texL; uniforms.hfS.value = texS; uniforms.hfQ.value = texQ;
    }
    copyRows(g, 0, 2 * ny);
    if (g.steps) { dataS.set(g.steps); dataQ.set(g.hq); } else noSteps(g, { i0: 0, i1: nx - 1, j0: 0, j1: ny - 1 }); // (round 6: its subdivided cells' quarter centres, g.hq) // (advisor round 4: the part's grid carries its PROVEN steps, made where it is carved (the worker); a
    // simulation's grid, carved here as it plays, is drawn as the triangles through its samples: proving a step asks the cuts between the samples, too slow per frame)
    texL.needsUpdate = true; texS.needsUpdate = true; texQ.needsUpdate = true;
    uniforms.hfTol.value = wallTolOf(g);
    const X0 = g.x0 - g.dx / 2, Z0 = g.y0 - g.dy / 2, W = nx * g.dx, H = ny * g.dy;
    uniforms.hfGrid.value.set(X0, Z0, g.dx, g.dy);
    uniforms.hfCells.value = [nx, ny]; // (an ivec2 uniform takes an array)
    uniforms.hfT.value = g.T;
    mesh.position.set(X0 + W / 2, -g.T / 2, Z0 + H / 2);
    mesh.scale.set(W, g.T + 1e-3, H); // (a hair taller than the board: the box's faces never sit on the surface it draws)
    mesh.updateMatrixWorld();
  }
  const noSteps = (g, r) => { for (let j = Math.max(0, r.j0); j <= Math.min(g.ny - 1, r.j1); j++) for (let i = Math.max(0, r.i0); i <= Math.min(g.nx - 1, r.i1); i++) dataS.set([NO_STEP, 0, 0, 0], 4 * (j * g.nx + i)); }; // (no step, no side through its middle)
  function update(g, rect) { // the dirty rectangle's cells (a simulation's: no steps): their samples' rows
    copyRows(g, 2 * rect.j0, 2 * rect.j1 + 2);
    noSteps(g, rect);
    texL.needsUpdate = true; texS.needsUpdate = true;
  }
  function setLook({ face, edge, grainAlongX, tile, edgeTile, shade }) {
    for (const k of ['color', 'roughness', 'metalness', 'opacity', 'transparent']) if (k === 'color') material.color.copy(face.color); else material[k] = face[k];
    material.emissive.copy(face.emissive);
    const mapOf = (m, hasKey, mapKey, uvKey) => {
      uniforms[hasKey].value = m.map ? 1 : 0; uniforms[mapKey].value = m.map || null;
      if (m.map) { m.map.updateMatrix(); uniforms[uvKey].value.copy(m.map.matrix); }
    };
    mapOf(face, 'hfFaceHasMap', 'hfFaceMap', 'hfFaceUvT');
    mapOf(edge, 'hfEdgeHasMap', 'hfEdgeMap', 'hfEdgeUvT');
    uniforms.hfEdgeColor.value.copy(edge.color); uniforms.hfEdgeEmissive.value.copy(edge.emissive);
    uniforms.hfGrainAlongX.value = grainAlongX ? 1 : 0; uniforms.hfTile.value = tile; uniforms.hfEdgeTile.value = edgeTile;
    for (const [k, v] of Object.entries({ hfShTop: shade.top, hfShFloor: shade.floor, hfShWall: shade.wall, hfShSide: shade.side, hfShBottom: shade.bottom })) uniforms[k].value.set(v[0], v[1]);
    material.needsUpdate = true;
  }
  function dispose() { geometry.dispose(); material.dispose(); if (texS) { texL.dispose(); texS.dispose(); texQ.dispose(); } }
  // what is drawn (read by the tests): the cells, their size, the box, the texture's bytes
  const info = () => ({ cells: [uniforms.hfCells.value[0], uniforms.hfCells.value[1]], cell: [uniforms.hfGrid.value.z, uniforms.hfGrid.value.w], corner: [uniforms.hfGrid.value.x, uniforms.hfGrid.value.y], T: uniforms.hfT.value, bytes: dataS ? dataL.byteLength + dataS.byteLength + dataQ.byteLength : 0 });
  return { mesh, setGrid, update, setLook, dispose, info, get bytes() { return dataS ? dataL.byteLength + dataS.byteLength : 0; } };
}
