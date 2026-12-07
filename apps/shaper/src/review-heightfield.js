// apps/shaper/src/review-heightfield.js — TASK 1146: the carved board DRAWN FROM ITS GRID: each cell's surface (#core heightmap-carve cellSurfaces: a plane through
// the cell's centre with the slope of the cut lowest there, and where a cut's edge makes a real step inside the cell, a floor beyond that edge's line), read
// straight from two textures by a fragment shader that walks the ray through the cells (a 2D DDA, cell by cell: Amanatides & Woo) and stops at the first surface it
// meets: a cell's plane, its floor, the VERTICAL WALL on its edge line, the vertical wall between two cells whose surfaces differ by more than the tolerance (a real
// step: never a slanted joining face), the board's bottom under a cell, or the grid's own side. A ball's scallops join from cell to cell; an end mill's wall stands
// where its edge runs. Every surface is at or below the exact carve at the cell's centre and corners (cellSurfaces).
// The wood's LOOK is the Review's two materials (review-view.js faceMaterial / edgeMaterial: the look's colours, textures, roughness): this one material is a
// MeshStandardMaterial (three's own lights and shading) whose fragment shader finds the surface first and then lights it as a face (a top or the bottom: the
// face material's colour and texture, the Review's planar UVs) or an edge (a wall or the grid's side: the edge material's), shaded by depth as the meshes are
// (review-view.js shadeOf: the same table, handed in). It writes the surface's own depth (gl_FragDepth), so the rest of the scene meets it where it truly is.
// The geometry it rasterises is only the grid's box, drawn from its BACK faces (so a camera inside the box still sees the cells in front of it).
// three is passed in (review-view.js imports it dynamically).
import { cellSurfaces, wallTolOf } from '#core/heightmap-carve.js';

const MAX_STEPS = 8192; // cells a ray may cross (a grid is at most this wide across its diagonal: CARVE_GRID's cap)

const PARS = /* glsl */`
centroid varying vec3 vHfWorld; // (centroid: at the box's edge a pixel's centre may lie off the box; a covered sample's point is on it, so its ray meets the box)
varying vec3 vHfGrad; // the same point, plainly interpolated: its derivatives are the texture's footprint (a centroid value's are not reliable at the edge)
uniform sampler2D hfA;         // RGBA32F per cell (#core heightmap-carve cellSurfaces): the main plane's height at the centre, its slope x, y, 1 if an edge splits the cell
uniform sampler2D hfB;         // RGBA32F per cell: the edge's normal x, y (from the cut toward the centre), its offset e, the floor's height beyond it (the cut's side)
uniform vec4 hfGrid;           // the cells' corner (x, y = sketch y) and size (dx, dy)
uniform ivec2 hfCells;         // nx, ny
uniform float hfT;             // the board's thickness
uniform float hfTol;           // the wall tolerance (#core heightmap-carve wallTolOf): pieces closer than this join, farther a vertical wall stands between them
uniform vec4 hfSkirt;          // 1 where the grid's side IS the board's edge (min x, max x, min y, max y: relief-model board.skirt), 0 where the board goes on
uniform mat4 hfProj;           // the camera's projection (the depth the surface writes)
uniform sampler2D hfFaceMap; uniform float hfFaceHasMap; uniform mat3 hfFaceUvT; uniform float hfGrainAlongX; uniform float hfTile;
uniform sampler2D hfEdgeMap; uniform float hfEdgeHasMap; uniform mat3 hfEdgeUvT; uniform float hfEdgeTile; uniform vec3 hfEdgeColor; uniform vec3 hfEdgeEmissive;
uniform vec2 hfShTop; uniform vec2 hfShFloor; uniform vec2 hfShWall; uniform vec2 hfShSide; uniform vec2 hfShBottom; // [tone, darkening over the full thickness]
// one cell's surface: the main plane, and beyond its edge line (if any) a flat (lower: a cut's floor; higher: the wood the centre's cut did not take)
struct HfCell { vec2 c; float zH; vec2 g; bool edge; vec2 n; float e; float zL; };
HfCell hfCell(int i, int j) {
  vec4 a = texelFetch(hfA, ivec2(i, j), 0), b = texelFetch(hfB, ivec2(i, j), 0);
  HfCell C; C.c = vec2(hfGrid.x + (float(i) + 0.5) * hfGrid.z, hfGrid.y + (float(j) + 0.5) * hfGrid.w);
  C.zH = a.x; C.g = a.yz; C.edge = a.w > 0.5; C.n = b.xy; C.e = b.z; C.zL = b.w; return C;
}
bool hfOnFloor(HfCell C, vec2 p) { return C.edge && dot(p - C.c, C.n) < C.e; }
// the surface at p (never above the board's top; -T and below: no wood there) and its normal
float hfZ(HfCell C, vec2 p) { return min(0.0, hfOnFloor(C, p) ? C.zL : C.zH + dot(C.g, p - C.c)); }
vec3 hfNormal(HfCell C, vec2 p) { return hfOnFloor(C, p) || C.zH + dot(C.g, p - C.c) >= 0.0 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(-C.g.x, 1.0, -C.g.y)); }
bool hfSolidAt(HfCell C, vec2 p) { return hfZ(C, p) > -hfT + 1e-4; }
// the first surface along the ray o + t d (t >= 0) in the grid's box: true and the point, its world normal and its kind (0 a top, 1 a wall, 2 the grid's side, 3 the bottom)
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
    // within this cell, [t, tn]: the main plane, the floor beyond the edge, the wall on the edge line (seen from the floor's side); the first of them
    float best = 1e30; vec3 bN = vec3(0.0, 1.0, 0.0); int bK = 0;
    float den = d.y - dot(C.g, d.xz);
    if (den < 0.0) {
      float th = (C.zH + dot(C.g, o.xz - C.c) - o.y) / den;
      vec2 q = o.xz + d.xz * th;
      if (th >= t && th <= tn && !hfOnFloor(C, q) && hfSolidAt(C, q)) { best = th; bN = hfNormal(C, q); bK = 0; }
    }
    if (C.edge && d.y < 0.0) { // the flat beyond the edge
      float tl = (C.zL - o.y) / d.y;
      vec2 q = o.xz + d.xz * tl;
      if (tl >= t && tl <= tn && tl < best && hfOnFloor(C, q) && C.zL > -hfT + 1e-4) { best = tl; bN = vec3(0.0, 1.0, 0.0); bK = 0; }
    }
    if (C.edge) { // the wall on the edge line: crossing into the higher side below its surface (from the lower side, above it)
      float dn = dot(d.xz, C.n);
      if (abs(dn) > 1e-12) {
        float te = (C.e - dot(o.xz - C.c, C.n)) / dn;
        vec2 q2 = o.xz + d.xz * te;
        float y = o.y + d.y * te, zMain = min(0.0, C.zH + dot(C.g, q2 - C.c)), zOther = C.zL, zIn = dn > 0.0 ? zMain : zOther, zOut = dn > 0.0 ? zOther : zMain;
        if (te >= t && te <= tn && te < best && y < zIn && y > zOut) { best = te; bN = dn > 0.0 ? vec3(-C.n.x, 0.0, -C.n.y) : vec3(C.n.x, 0.0, C.n.y); bK = 1; }
      }
    }
    if (best < 1e29) { P = o + d * best; N = bN; kind = bK; return true; }
    if (tn >= t1) return false;
    bool alongI = tmi < tmj;
    if (alongI) { i += si; t = tmi; tmi += tdi; } else { j += sj; t = tmj; tmj += tdj; }
    if (i < 0 || j < 0 || i >= hfCells.x || j >= hfCells.y) return false;
    C = hfCell(i, j);
    p = o + d * t;
    if (hfSolidAt(C, p.xz)) { // into the next cell below its surface: a wall between the two (a real step), or within the tolerance the surface itself (they join)
      float h = hfZ(C, p.xz);
      if (p.y < h - hfTol) { P = p; N = alongI ? vec3(-float(si), 0.0, 0.0) : vec3(0.0, 0.0, -float(sj)); kind = 1; return true; }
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
  bool hfEdge = hfKind == 1 || hfKind == 2;
  vec2 hfSh = hfKind == 0 ? (hfP.y > -1e-4 ? hfShTop : hfShFloor) : hfKind == 1 ? hfShWall : hfKind == 2 ? hfShSide : hfShBottom;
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
 *   setGrid(grid, skirt): the grid's cells' surfaces (#core heightmap-carve cellSurfaces; the cells: points at x0 + i dx, each its cell's centre) into the textures, the box round them; `skirt`
 *     (#core relief-model board.skirt): the grid's sides that are the board's edge (elsewhere the board goes on beyond the grid).
 *   update(grid, rect): the rows of `rect` ({ j0, j1 }, cells) made again and uploaded (a simulation's carve).
 *   setLook: the two materials of the Review (face / edge: their colour, map, emissive, roughness, metalness, opacity), the UV tiles and the depth shade table.
 */
export function createHeightField(THREE) {
  const uniforms = {
    hfA: { value: null }, hfB: { value: null }, hfTol: { value: 0 }, hfSkirt: { value: new THREE.Vector4() }, hfGrid: { value: new THREE.Vector4() }, hfCells: { value: [1, 1] }, hfT: { value: 1 }, hfProj: { value: new THREE.Matrix4() },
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
  let texA = null, texB = null, dataA = null, dataB = null;
  const tex = (data, nx, ny) => { const t = new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  function setGrid(g, skirt) {
    uniforms.hfSkirt.value.set(skirt.minX ? 1 : 0, skirt.maxX ? 1 : 0, skirt.minY ? 1 : 0, skirt.maxY ? 1 : 0);
    const { nx, ny } = g;
    if (!texA || texA.image.width !== nx || texA.image.height !== ny) {
      if (texA) { texA.dispose(); texB.dispose(); }
      dataA = new Float32Array(4 * nx * ny); dataB = new Float32Array(4 * nx * ny);
      texA = tex(dataA, nx, ny); texB = tex(dataB, nx, ny);
      uniforms.hfA.value = texA; uniforms.hfB.value = texB;
    }
    cellSurfaces(g, dataA, dataB);
    texA.needsUpdate = true; texB.needsUpdate = true;
    uniforms.hfTol.value = wallTolOf(g);
    const X0 = g.x0 - g.dx / 2, Z0 = g.y0 - g.dy / 2, W = nx * g.dx, H = ny * g.dy;
    uniforms.hfGrid.value.set(X0, Z0, g.dx, g.dy);
    uniforms.hfCells.value = [nx, ny]; // (an ivec2 uniform takes an array)
    uniforms.hfT.value = g.T;
    mesh.position.set(X0 + W / 2, -g.T / 2, Z0 + H / 2);
    mesh.scale.set(W, g.T + 1e-3, H); // (a hair taller than the board: the box's faces never sit on the surface it draws)
    mesh.updateMatrixWorld();
  }
  function update(g, rect) { // the dirty rectangle's cells (a changed corner touches the cells round it: one cell more each side)
    cellSurfaces(g, dataA, dataB, { i0: rect.i0 - 1, i1: rect.i1 + 1, j0: rect.j0 - 1, j1: rect.j1 + 1 });
    texA.needsUpdate = true; texB.needsUpdate = true;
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
  function dispose() { geometry.dispose(); material.dispose(); if (texA) { texA.dispose(); texB.dispose(); } }
  // what is drawn (read by the tests): the cells, their size, the box, the texture's bytes
  const info = () => ({ cells: [uniforms.hfCells.value[0], uniforms.hfCells.value[1]], cell: [uniforms.hfGrid.value.z, uniforms.hfGrid.value.w], corner: [uniforms.hfGrid.value.x, uniforms.hfGrid.value.y], T: uniforms.hfT.value, bytes: dataA ? dataA.byteLength + dataB.byteLength : 0 });
  return { mesh, setGrid, update, setLook, dispose, info, get bytes() { return dataA ? dataA.byteLength + dataB.byteLength : 0; } };
}
