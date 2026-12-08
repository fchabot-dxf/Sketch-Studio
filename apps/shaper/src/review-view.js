// apps/shaper/src/review-view.js — TASK 459: the Review tab's 3D view of the FINISHED workpiece.
// All geometry comes from #core/relief-model (pure; TASK 1084: the height-map grid carved along the cuts' travel by each bit's exact profile); this module only
// wraps the typed arrays in three.js BufferGeometry (TASK 1146: the grid itself is drawn through its cells' samples, review-heightfield.js), lights it, and runs the orbit camera. three is imported DYNAMICALLY here, so it
// downloads only when the Review tab first opens (it is vendored under packages/ui/vendor/three, pinned 0.170.0).
// Render ON DEMAND (controls 'change' / rebuild / resize): no idle animation loop.
import { buildRelief, createReliefCache, liveSurface, updateLiveSurface, carvePieces, carveFills, piecesAt, planOfItem, simGrid } from '#core/relief-model.js'; // TASK 1084: the grid, its meshes, the simulation's carve; TASK 1138: the animation's own grid (simGrid)
import { createHeightField } from './review-heightfield.js'; // TASK 1146: the grid drawn through its cells' samples (the part, the simulation's wood)
import { resetCarveGrid, clearDirty, carvedGrid } from '#core/heightmap-carve.js';
import { carveJob } from './op-paths.js'; // TASK 1146 (advisor round 3): the part's grid is carved in the background (the paths worker)
import { POCKET_CLEARING } from '#core/pocket-clearing.js'; // TASK 778: pocket start mark circle ratio (declared once)
import SettingsManager, { docUnit } from '#core/settings-manager.js';
import { reviewGridSpec, designCanvasColors, gridMaterialSource, GRID_FADE } from './review-grid.js';
import { mountDisclosure, isPhone, CARET_SVG } from './disclosure.js'; // TASK 757: the info folds on a phone (the Operations sheet's fold)
import { createOrbitStage } from './orbit-stage.js'; // TASK 808: the one three.js stage (renderer, lights, camera, orbit navigation) the Review and the STL Orient view share
import { bindDoubleActivation } from '#ui/double-activation.js';
import { dbg } from '#core/debug.js'; // TASK 880: the build's numbers (triangles, levels, time) go to the debug log, never on screen

export const TILE_MM = 400;        // one repeat of the birch image covers 400 x 400 mm of board (a plausible plywood grain scale)
export const WOOD_URL = new URL('../assets/birch-plywood.jpg', import.meta.url).href;
const FACE_MESHES = new Set(['top', 'floor', 'bottom']); // show the look's FACE (birch face grain); side / wall show its EDGE (the plywood edge image)
export const PLY_PER_MM = 13 / 19.05; // 3/4 inch Baltic birch has 13 plies in 19.05 mm; the same density at any thickness
export const IMAGE_PLY_COUNT = 26;    // light/dark layers in one vertical repeat of birch-plywood-edge.jpg (luminance profile of the middle column, stable at smoothing windows 5 and 7)
export const EDGE_TILE_MM = IMAGE_PLY_COUNT / PLY_PER_MM; // 38.1 mm per image repeat
export const EDGE_URL = new URL('../assets/birch-plywood-edge.jpg', import.meta.url).href;

// TASK 729: the board LOOKS, declared ONCE as data and read by the one material builder (lookSpec -> applyLook in mountReviewView).
// A row: id, label; face (top / floor / bottom) and edge (side / wall): { image } = a photo (the plywood's two assets), { paint } = a texture
// generated in code (PAINTERS below; tileMm = the board length one repeat covers; along = the grain direction in the texture: 'v' on a face
// follows the board's long side (planarUVs), 'u' on an edge runs horizontally along the wall), { glow } = an emissive edge highlight, or none
// = the flat colour; color = the flat colour (shown while a photo loads), or none when the user picks it from `colors` (presets: label, hex,
// optional opacity) and, with custom: true, any colour; roughness / metalness; opacity < 1 = see-through. A new look is a new row here.
// The vertex colours stay the grey DEPTH multiplier whatever the look, so pockets read darker on every look.
export const BOARD_HEX = '#eddabc'; // the warm board colour (linear 0.85 / 0.70 / 0.50, the old Wood-off look) as the sRGB hex a colour input shows
export const LOOKS = [
  { id: 'plywood', label: 'Plywood', face: { image: WOOD_URL }, edge: { image: EDGE_URL }, color: BOARD_HEX, roughness: 0.85, metalness: 0 },
  { id: 'solid', label: 'Solid colour', custom: true, roughness: 0.85, metalness: 0,
    colors: [{ label: 'Natural wood', hex: BOARD_HEX }, { label: 'White', hex: '#f2f2ef' }, { label: 'Light grey', hex: '#c3c6cb' }, { label: 'Black', hex: '#2a2c30' }, { label: 'Red', hex: '#c0392b' }, { label: 'Blue', hex: '#2f6fc4' }] },
  { id: 'mdf', label: 'MDF', color: '#b48e66', roughness: 0.92, metalness: 0, // a fine speckle on a warm brown; the edge solid and uniform (no plies), a little darker and coarser
    face: { paint: 'speckle', base: '#b48e66', tileMm: 60, amount: 0.07, flecks: 0.05, seed: 11 },
    edge: { paint: 'speckle', base: '#a07a54', tileMm: 30, amount: 0.10, flecks: 0.08, seed: 12 } },
  { id: 'walnut', label: 'Walnut', color: '#553624', roughness: 0.7, metalness: 0, // a fine straight grain along the board; the edge is the same wood, its grain along the wall
    face: { paint: 'grain', dark: '#3a2418', light: '#6e4a33', tileMm: 240, along: 'v', seed: 21 },
    edge: { paint: 'grain', dark: '#342015', light: '#634130', tileMm: 120, along: 'u', seed: 22 } },
  { id: 'aluminum', label: 'Aluminum', roughness: 0.45, metalness: 0.5, // brushed metal: the Review's lights have no environment map, so a metalness near 1 renders black; 0.5 keeps enough diffuse to read as light grey metal, the rough 0.45 spreads the sun into a satin sheen (not a mirror)
    face: { paint: 'brushed', dark: '#c4c8cd', light: '#f6f8fa', tileMm: 120, along: 'v', seed: 31 }, // fine streaks along the board; the picked colour tints it (applyLook)
    edge: { paint: 'brushed', dark: '#d4d8dc', light: '#fcfdfe', tileMm: 60, along: 'u', seed: 32, glow: 0.2 }, // the cut edge: brighter, bare metal
    colors: [{ label: 'Natural', hex: '#e6e9ed' }, { label: 'Black anodized', hex: '#34363a' }, { label: 'Blue anodized', hex: '#2f5f9e' }] },
];
export const DEFAULT_LOOK_ID = 'plywood';
const HEX = /^#[0-9a-f]{6}$/;
// TASK 1109: a look id an older saved setting may hold, and the look it opens as (Acrylic was replaced by Aluminum; without this it would open as Plywood)
const RENAMED_LOOK_IDS = { acrylic: 'aluminum' };

// the one valid look state { id, colors: { <look id>: hex } } (each colour-taking look keeps its own pick) from any stored / passed value
export function normaliseLook(v) {
  const wanted = v && (RENAMED_LOOK_IDS[v.id] || v.id);
  const id = LOOKS.some((l) => l.id === wanted) ? wanted : DEFAULT_LOOK_ID;
  const colors = {};
  for (const l of LOOKS) {
    if (!l.colors) continue;
    const c = v && v.colors && typeof v.colors[l.id] === 'string' ? v.colors[l.id].toLowerCase() : null;
    colors[l.id] = c && (l.colors.some((p) => p.hex === c) || (l.custom && HEX.test(c))) ? c : l.colors[0].hex;
  }
  return { id, colors };
}

// lookSpec(state) -> what the two materials (face, edge) are for that look: pure data, read by applyLook and the node test
export function lookSpec(state) {
  const s = normaliseLook(state);
  const row = LOOKS.find((l) => l.id === s.id);
  const pick = row.colors ? (row.colors.find((p) => p.hex === s.colors[row.id]) || { hex: s.colors[row.id] }) : null;
  const opacity = pick && pick.opacity !== undefined ? pick.opacity : 1;
  const part = (name) => {
    const p = row[name] || {};
    return { image: p.image || null, paint: p.paint ? p : null, key: `${row.id}.${name}`, glow: p.glow || 0 }; // key: the painted texture's cache key
  };
  return { id: row.id, color: row.color || pick.hex, roughness: row.roughness, metalness: row.metalness, opacity, transparent: opacity < 1, face: part('face'), edge: part('edge') };
}

// Procedural textures (no image files): each painter fills a size x size RGBA buffer that TILES seamlessly (integer frequencies, per-pixel
// noise), from a seeded generator so the same look draws the same pixels every time.
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const PAINTERS = {
  // MDF: the base colour, each pixel lighter / darker by up to `amount`, plus sparse darker fibre flecks
  speckle(p, size) {
    const px = new Uint8ClampedArray(size * size * 4), base = rgbOf(p.base), rnd = seeded(p.seed);
    for (let i = 0; i < size * size; i++) {
      let k = 1 + (rnd() * 2 - 1) * p.amount;
      if (rnd() < p.flecks) k *= 0.82;
      for (let c = 0; c < 3; c++) px[i * 4 + c] = base[c] * k;
      px[i * 4 + 3] = 255;
    }
    return px;
  },
  // brushed metal (TASK 1109): hundreds of fine straight scratch lines along `along`, each its own random shade between dark and light, a little per-pixel noise
  brushed(p, size) {
    const px = new Uint8ClampedArray(size * size * 4), dark = rgbOf(p.dark), light = rgbOf(p.light), rnd = seeded(p.seed);
    const line = Array.from({ length: size }, () => rnd());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const t = Math.min(1, Math.max(0, line[p.along === 'u' ? y : x] + (rnd() - 0.5) * 0.15));
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) px[i + c] = dark[c] + (light[c] - dark[c]) * t;
      px[i + 3] = 255;
    }
    return px;
  },
  // solid wood: fine straight grain lines (a few wavy sines across the grain, mixed between dark and light), streaks along `along`
  grain(p, size) {
    const px = new Uint8ClampedArray(size * size * 4), dark = rgbOf(p.dark), light = rgbOf(p.light), rnd = seeded(p.seed), TAU = Math.PI * 2;
    const ph = [rnd(), rnd(), rnd(), rnd()].map((r) => r * TAU);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [a, b] = p.along === 'u' ? [y / size, x / size] : [x / size, y / size]; // a = across the grain, b = along it
      let t = 0.5 + 0.22 * Math.sin(TAU * 5 * a + 0.9 * Math.sin(TAU * b + ph[0]) + ph[1])
        + 0.14 * Math.sin(TAU * 23 * a + 0.5 * Math.sin(TAU * 2 * b + ph[2]))
        + 0.08 * Math.sin(TAU * 71 * a + ph[3]) + (rnd() - 0.5) * 0.12;
      t = Math.min(1, Math.max(0, t));
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) px[i + c] = dark[c] + (light[c] - dark[c]) * t;
      px[i + 3] = 255;
    }
    return px;
  },
};
export const PAINT_SIZE = 256;

// Edge UVs from WORLD position: v = y / EDGE_TILE_MM (so the layers line up across the board edge and every cut wall); u runs along
// the face: walls are vertical, so the wall's own normal picks the horizontal axis (normal mostly along x -> the face runs along z).
export function edgeUVs(positions, normals, tile = EDGE_TILE_MM) {
  const uv = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    uv[j] = (Math.abs(normals[i]) > Math.abs(normals[i + 2]) ? positions[i + 2] : positions[i]) / tile;
    uv[j + 1] = positions[i + 1] / tile;
  }
  return uv;
}

// TASK 497: planar UVs from WORLD x,z (the mesh plane is x/z, height is y). The image's grain runs along its v axis, so when the
// board's long side is X the axes swap (u = z, v = x) to keep the grain along the long side.
export function planarUVs(positions, tile = TILE_MM, grainAlongX = false) {
  const uv = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    const a = positions[i] / tile, b = positions[i + 2] / tile;
    uv[j] = grainAlongX ? b : a; uv[j + 1] = grainAlongX ? a : b;
  }
  return uv;
}

// TASK 754: the settings the 3D grid reads (review-grid.js): a change to one of them redraws it at once
const GRID_SETTING_KEYS = new Set(['GRID_MODE', 'GRID_SIZE', 'GRID_MAJOR_STEP', 'INCH_GRID_DIVISIONS', 'INCH_GRID_MAJOR', 'DOC_UNIT', 'STYLE_TEMPLATE', 'STYLE_PRESETS']);

/**
 * mountReviewView({ host, info, getInputs, look, designCanvas, emptyText }) -> Promise<{ refresh, reset, top, fit, setLook, inspect, screenOf, destroy, setSim, lastBuild, look }>
 *   (TASK 801: setSim = the Export simulation's wood and passes, see below)
 *   host       the element the canvas is appended to
 *   info       element receiving the build's notes (the board's shape, the cuts outside the stock, the "not shown" ones); TASK 880: no build numbers (dbg only)
 *   getInputs  () => { stock, items, bounds, notes? }  (see buildRelief; notes = extra info lines, TASK 714: the stepped cuts' steps / undercuts)
 *   look       the initial look state { id, colors } (TASK 729, normaliseLook; default Plywood); setLook(state) swaps the MATERIALS only (no geometry rebuild)
 *   designCanvas  the Design canvas element (TASK 754): the background and the grid colours are read from its own tokens (review-grid.js)
 *   emptyText  TASK 757: the info's text when there is nothing to build (an empty design: buildRelief's board 'none'); no mesh is shown then
 */
export async function mountReviewView({ host, info, getInputs, look: initialLook, designCanvas, emptyText }) {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

  const { renderer, scene, sun, camera, controls, size, pivot } = createOrbitStage(THREE, OrbitControls, host); // TASK 808: the stage the STL Orient view shares (orbit-stage.js)
  scene.background = new THREE.Color(); // TASK 754: the Design canvas's paper (applyGridLook)

  // vertex colours are the grey DEPTH multiplier; material.color is the tint (the flat colour, white under a texture). TASK 729: the two
  // materials are made once and only their parameters change with the look (applyLook), so a switch never touches the geometry.
  const WHITE = new THREE.Color(0xffffff);
  const edgeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true });
  const faceMaterial = new THREE.MeshStandardMaterial({ vertexColors: true });
  let look = normaliseLook(initialLook);
  // the textures, each made ONCE per view and cached: a photo loads lazily + async (the board shows the look's flat colour until it
  // arrives, then picks it up: same geometry, no layout change); a painted one is generated on first use (PAINTERS)
  const textures = new Map(); // key -> THREE.Texture, or null while a photo loads
  const prepTexture = (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  };
  function textureOf(part, partName) {
    if (part.image) {
      if (!textures.has(part.image)) {
        textures.set(part.image, null);
        new THREE.TextureLoader().load(part.image, (tex) => { textures.set(part.image, prepTexture(tex)); applyLook(); render(); });
      }
      return textures.get(part.image);
    }
    const p = part.paint;
    if (!p) return null;
    if (!textures.has(part.key)) {
      const tex = prepTexture(new THREE.DataTexture(PAINTERS[p.paint](p, PAINT_SIZE), PAINT_SIZE, PAINT_SIZE));
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
      // the geometry's UVs are in plywood repeats (TILE_MM on a face, EDGE_TILE_MM on an edge): scale to this texture's own repeat
      const uvTile = partName === 'face' ? TILE_MM : EDGE_TILE_MM;
      tex.repeat.set(uvTile / p.tileMm, uvTile / p.tileMm);
      tex.needsUpdate = true;
      textures.set(part.key, tex);
    }
    return textures.get(part.key);
  }
  // Shade by DEPTH (height is the position's Y): a cut floor reads clearly darker than the top (even a shallow groove, seen from
  // above), deeper = darker still; walls a little darker than the floor they meet. `base` = the group's own tone.
  const SHADE = { top: [1, 0], side: [1, 0.45], bottom: [0.7, 0], floor: [0.78, 0.4], wall: [0.7, 0.4] }; // [tone, extra darkening over the full thickness]
  // TASK 1084: the grid's surface ('floor') is the uncut top too: a point at the top takes the top's tone, a cut one the floor's
  const shadeOf = (name, y, T) => { const [tone, gain] = name === 'floor' && y > -1e-4 ? SHADE.top : SHADE[name]; return tone * (1 - gain * Math.min(1, Math.max(0, -y / T))); };
  // TASK 1146: the grid's surface: one height-field drawing, lit as the look's two materials (applyLook hands them over)
  const heightField = createHeightField(THREE);
  let grainAlongX = false; // the board's long side (showRelief): the face texture's grain follows it
  // the ONE material builder: the look's spec (lookSpec) onto the face and edge materials
  function applyLook() {
    const spec = lookSpec(look);
    for (const [mat, name] of [[faceMaterial, 'face'], [edgeMaterial, 'edge']]) {
      const part = spec[name];
      const map = textureOf(part, name);
      mat.map = map;
      mat.color.set(map && !LOOKS.find((l) => l.id === spec.id).colors ? 0xffffff : spec.color); // a photo / texture shows as is; a look that takes colours tints its texture with the pick (aluminum)
      mat.roughness = spec.roughness; mat.metalness = spec.metalness;
      mat.transparent = spec.transparent; mat.opacity = spec.opacity;
      mat.emissive.set(spec.color).lerp(WHITE, 0.5).multiplyScalar(part.glow); // an edge highlight (a lit cut edge, light even on a dark colour); 0 = none
      mat.needsUpdate = true;
    }
    heightField.setLook({ face: faceMaterial, edge: edgeMaterial, grainAlongX, tile: TILE_MM, edgeTile: EDGE_TILE_MM, shade: SHADE });
  }
  function setLook(next) { look = normaliseLook(next); applyLook(); render(); return look; }
  applyLook();
  let group = null, box = null, lastBuild = null, lastSig = null, lastRel = null; // lastRel: TASK 801, the finished part's build and inputs (the simulation's board)
  const reliefCache = createReliefCache();

  // TASK 754: the drafting grid = ONE plane at the board's underside (the plane the workpiece sits on), drawn by one shader
  // (review-grid.js gridMaterialSource); its spec comes from the Design canvas's own declarations (reviewGridSpec), re-read when the Export
  // step is entered and when a grid / unit / style setting changes; the level follows the zoom on every render.
  const gridUniforms = {
    uMinorColor: { value: new THREE.Color() }, uMajorColor: { value: new THREE.Color() },
    uMinor: { value: 1 }, uMajor: { value: 1 }, uMinorFade: { value: 1 }, uPoints: { value: 0 }, uPxRatio: { value: 1 },
    uMarkMinor: { value: 1 }, uMarkMajor: { value: 1 }, uFadeFrom: { value: 1 }, uFadeTo: { value: 2 }, uCentre: { value: new THREE.Vector2() },
  };
  const gridMaterial = new THREE.ShaderMaterial({ ...gridMaterialSource, uniforms: gridUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, // seen from below too
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  const gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), gridMaterial);
  gridMesh.name = 'grid'; gridMesh.renderOrder = -1; gridMesh.visible = false; // drawn before a see-through board, which blends over it
  scene.add(gridMesh);
  let gridColors = null, gridSpec = null;
  function applyGridLook() {
    gridColors = designCanvasColors(getComputedStyle(designCanvas));
    scene.background.setStyle(gridColors.background);
    gridUniforms.uMinorColor.value.setStyle(gridColors.minor);
    gridUniforms.uMajorColor.value.setStyle(gridColors.major);
  }
  // where the camera looks at the grid: CSS px per mm there (the Design grid picks its level from its zoom the same way)
  const lookPoint = new THREE.Vector3();
  function placeGrid() {
    if (!box) { gridMesh.visible = false; return; }
    lookPoint.set(controls.target.x, -box.thickness, controls.target.z);
    const d = Math.max(1e-6, camera.position.distanceTo(lookPoint));
    const pxPerMm = Math.max(1, host.clientHeight) / (2 * d * Math.tan((camera.fov * Math.PI) / 360));
    gridSpec = reviewGridSpec({ settings: SettingsManager, unit: docUnit(), colors: gridColors, pxPerMm });
    gridMesh.visible = gridSpec.visible;
    const u = gridUniforms;
    u.uMinor.value = gridSpec.minor; u.uMajor.value = gridSpec.major; u.uMinorFade.value = gridSpec.fade;
    u.uPoints.value = gridSpec.mode === 'points' ? 1 : 0; u.uPxRatio.value = renderer.getPixelRatio();
    u.uMarkMinor.value = gridSpec.markPx.minor; u.uMarkMajor.value = gridSpec.markPx.major;
  }
  const render = () => { placeGrid(); renderer.render(scene, camera); };
  controls.addEventListener('change', render);
  applyGridLook();
  const unsubscribeSettings = SettingsManager.subscribe((key) => { if (key === null || GRID_SETTING_KEYS.has(key)) { applyGridLook(); render(); } });

  function geometryOf(mesh, T, name, grainAlongX) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    if (FACE_MESHES.has(name)) g.setAttribute('uv', new THREE.BufferAttribute(planarUVs(mesh.positions, TILE_MM, grainAlongX), 2));
    else g.setAttribute('uv', new THREE.BufferAttribute(edgeUVs(mesh.positions, mesh.normals), 2));
    // shade by DEPTH (height is the position's Y): deeper = darker, like Studio's depth shading
    const col = new Float32Array(mesh.positions.length);
    for (let i = 0; i < mesh.positions.length; i += 3) col[i] = col[i + 1] = col[i + 2] = shadeOf(name, mesh.positions[i + 1], T);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    return g;
  }

  // A "depth unset" label ON the cut (an Outside/Inside shown through only because no depth was set): a screen-sized amber
  // sprite at the mark point from buildRelief, always on top.
  let labelTexture = null;
  function markSprite(mark) {
    if (!labelTexture) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#f59e0b'; g.beginPath(); g.roundRect(2, 2, 252, 60, 14); g.fill();
      g.fillStyle = '#1b1405'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('depth unset', 128, 34);
      labelTexture = new THREE.CanvasTexture(c);
      labelTexture.colorSpace = THREE.SRGBColorSpace;
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture, depthTest: false, transparent: true, sizeAttenuation: false }));
    sp.scale.set(0.07, 0.0175, 1);
    sp.position.set(mark.point[0], 1, mark.point[1]); // X = sketch x, Y = just above the top face, Z = sketch y
    sp.renderOrder = 10; sp.userData.mark = mark.kind;
    return sp;
  }

  // TASK 778: a programmed pocket's start mark target (circle + cross, same derivation as SVG / Prepare / Export 2D) drawn in blue at top surface y = 0.05
  function startMarkObject(mark) {
    const arm = (Number(mark.dia) || 6) / 2, cr = arm * POCKET_CLEARING.startMarkCircleRatio, y = 0.05;
    const [cx, cz] = mark.point;
    const segs = 32, pos = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      pos.push(cx + cr * Math.cos(a0), y, cz + cr * Math.sin(a0), cx + cr * Math.cos(a1), y, cz + cr * Math.sin(a1));
    }
    pos.push(cx - arm, y, cz, cx + arm, y, cz, cx, y, cz - arm, cx, y, cz + arm);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x0068ff, depthTest: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 10; lines.userData.mark = mark.kind; lines.userData.point = mark.point;
    return lines;
  }

  function disposeGroup() {
    if (!group) return;
    group.remove(heightField.mesh); // (kept: one drawing for every board this view shows)
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isSprite || o.isLine || o.isLineSegments) o.material.dispose(); });
    scene.remove(group); group = null;
  }

  function place(dir, up) {
    if (!box) return;
    const cx = (box.minX + box.maxX) / 2, cz = (box.minY + box.maxY) / 2, cy = -box.thickness / 2;
    const R = Math.hypot(box.maxX - box.minX, box.maxY - box.minY, box.thickness) / 2;
    const dist = (R / Math.sin((camera.fov * Math.PI) / 360)) * 1.05;
    camera.up.set(0, 1, 0);
    controls.target.set(cx, cy, cz);
    const d = new THREE.Vector3(...dir).normalize().multiplyScalar(dist);
    camera.position.set(cx + d.x, cy + d.y, cz + d.z);
    camera.far = dist * 20; camera.updateProjectionMatrix();
    sun.position.set(cx - dist * 0.5, cy + dist, cz + dist * 0.4); sun.target.position.set(cx, cy, cz);
    camera.lookAt(controls.target);
    controls.update();
    render();
  }
  const reset = () => place([0.55, 0.85, 0.9]);        // 3/4 view from the front (+Z = down the screen in Prepare)
  const top = () => place([0, 1, 0.0005]);             // straight down; screen-up = -Z, the same orientation as Prepare
  const fit = () => place(camera.position.clone().sub(controls.target).toArray());

  // the board group of one buildRelief result (the finished part, or TASK 801 the simulation's wood): its meshes and marks, the carved grid (TASK 1146: drawn as its
  // cells' samples: the finished part's, or the simulation's own `grid`), the drafting grid under it. Returns whether it is the first board this view shows (the camera
  // is placed then).
  function showRelief(rel, grid = rel.grid, marks = rel.marks) { // TASK 1084: the simulation shows its own wood and marks on the finished part's board
    disposeGroup();
    const T = rel.stockBox.thickness, meshes = rel.meshes;
    group = new THREE.Group();
    const along = rel.stockBox.maxX - rel.stockBox.minX >= rel.stockBox.maxY - rel.stockBox.minY;
    if (along !== grainAlongX) { grainAlongX = along; applyLook(); }
    for (const [name, m] of Object.entries(meshes)) {
      if (!m.indices.length) continue;
      const mesh = new THREE.Mesh(geometryOf(m, T, name, grainAlongX), FACE_MESHES.has(name) ? faceMaterial : edgeMaterial);
      mesh.name = name;
      group.add(mesh);
    }
    if (grid) { heightField.setGrid(grid, rel.board.skirt); group.add(heightField.mesh); }
    for (const mk of marks) group.add(mk.kind === 'pocket-start' ? startMarkObject(mk) : markSprite(mk));
    scene.add(group);
    const firstBuild = !box;
    box = rel.stockBox;
    { // the grid plane under the board, centred on it, as wide as its fade-out (review-grid.js GRID_FADE)
      const R = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2;
      const cx = (box.minX + box.maxX) / 2, cz = (box.minY + box.maxY) / 2;
      gridMesh.position.set(cx, -box.thickness, cz);
      gridMesh.scale.set(2 * GRID_FADE.to * R, 1, 2 * GRID_FADE.to * R);
      gridUniforms.uCentre.value.set(cx, cz); gridUniforms.uFadeFrom.value = GRID_FADE.from * R; gridUniforms.uFadeTo.value = GRID_FADE.to * R;
    }
    return firstBuild;
  }

  // TASK 1146 (advisor round 3): THE PART'S CARVE runs in the BACKGROUND (op-paths.js carveJob: #core relief-model carveRelief on the paths worker): a build shows the
  // board at once with its info's waiting line (the turning ring: "Carving the part"), and the grid when its carve arrives; a later build supersedes it.
  let carveCall = 0;
  function refresh(sig) {
    applyGridLook(); // the Design canvas's tokens may have changed since the last visit (a style template)
    if (sig !== undefined && sig === lastSig) { size(); render(); return lastBuild; }
    const t0 = performance.now();
    endSim(false); // TASK 801: a new plan: the simulation's wood and passes go (export-sim.js starts it again from the new timeline)
    const inputs = getInputs();
    const rel = buildRelief({ ...inputs, cache: reliefCache, carve: false }); // the cache reuses the work of unchanged cuts / levels; the grid: carved in the background
    const call = ++carveCall;
    simWaiting = null;
    disposeGroup();
    if (rel.stats.board === 'none') { // TASK 757: an empty design: no board, no grid, the Export step's empty-state message (the 2D view's) in the info
      box = null; lastSig = sig; lastRel = null;
      lastBuild = { ms: performance.now() - t0, stages: rel.stats.ms, triangles: 0, cells: 0, levels: 0, skipped: rel.stats.skipped, unsetThrough: [], marks: 0, outsideStock: [], partlyOutside: [], board: 'none' };
      size(); render();
      showInfo([emptyText]);
      return lastBuild;
    }
    const firstBuild = showRelief(rel);
    lastRel = { rel, inputs };
    size();
    if (firstBuild) reset(); else render();
    lastSig = sig;
    const built = () => ({ ms: performance.now() - t0, stages: rel.stats.ms, triangles: rel.stats.triangles, cells: rel.stats.cells, levels: rel.stats.levels, removed: rel.stats.removed, skipped: rel.stats.skipped, unsetThrough: rel.stats.unsetThrough, marks: rel.marks.length, outsideStock: rel.stats.outsideStock, partlyOutside: rel.stats.partlyOutside, board: rel.stats.board, carving: !rel.grid && !!rel.carve });
    lastBuild = built();
    const notShown = rel.stats.skipped.filter((s) => s.reason === 'no-depth').length;
    const lines = [];
    if (rel.stats.board === 'profile') lines.push('Board: your Stock loop (any shape), extruded to its thickness');
    const nOut = rel.stats.outsideStock.length, nPart = rel.stats.partlyOutside.length;
    if (nOut) lines.push(`${nOut} cut${nOut === 1 ? '' : 's'} lie${nOut === 1 ? 's' : ''} wholly outside the stock: nothing is cut there`);
    if (nPart) lines.push(`${nPart} cut${nPart === 1 ? '' : 's'} extend${nPart === 1 ? 's' : ''} past the stock edge: only the part on the board is cut`);
    if (rel.stats.unsetThrough.length) lines.push(`${rel.stats.unsetThrough.length} Outside/Inside cut${rel.stats.unsetThrough.length === 1 ? '' : 's'} with depth unset shown cut through (amber label)`);
    if (notShown) lines.push(`${notShown} cut${notShown === 1 ? '' : 's'} not shown (Pocket or On Line with no depth)`);
    if (Array.isArray(inputs.notes)) lines.push(...inputs.notes);
    // TASK 880 (owner turn 3485): the build's numbers are not shown; they go to the debug log, and the tests and the perf runs read them from lastBuild (inspect seam)
    const logged = () => dbg.log('shaper', `3D build: ${rel.stats.triangles} triangles, ${rel.stats.cells} cells, ${rel.stats.levels} level${rel.stats.levels === 1 ? '' : 's'}, ${lastBuild.ms.toFixed(0)} ms (carve ${(rel.stats.ms.carve || 0).toFixed(0)} ms)`);
    if (!rel.carve) { logged(); showInfo(lines); return lastBuild; }
    showInfo(lines, 'Carving the part…');
    const t1 = performance.now();
    carveJob(rel.carve).then((parts) => {
      if (!parts || call !== carveCall) return; // (superseded: a later build carves its own)
      rel.grid = carvedGrid(parts); rel.stats.cells = parts.nx * parts.ny; rel.stats.removed = parts.hc.reduce((v, z) => v - z, 0) * parts.dx * parts.dy; // (TASK 1146 round 6: the wood the grid removed, mm3: what a rebuild from other operations changes; a grid's board triangles do not) rel.stats.ms.carve = parts.carveMs; rel.stats.ms.steps = parts.stepsMs; rel.stats.ms.carveWait = performance.now() - t1 - parts.carveMs - parts.stepsMs; // (the carve's own time; its wait: the queue, the copies)
      if (simWaiting) { const spec = simWaiting; simWaiting = null; setSim(spec); } // (a run asked for while carving: on the part's own board now)
      else if (!simOn) { showRelief(rel); render(); } // (a simulation shows its own wood; its end shows this part)
      lastBuild = built(); logged();
      showInfo(lines);
    }, (e) => {
      if (call !== carveCall) return;
      dbg.error('shaper', `3D carve failed: ${e.message}`);
      showInfo([`The 3D part could not be carved: ${e.message}`, ...lines]);
    });
    return lastBuild;
  }
  // The info's lines, as text (never markup: a note carries a Fusion label). TASK 757: on a PHONE, more than one line FOLDS (disclosure.js, the Operations sheet's
  // fold): the first line is the header button (one line, with the caret), the others its body, folded by default so the notes never hide the part; a tap
  // unfolds them (the full text, unchanged) and the choice is kept across rebuilds. A wide screen shows every line as before.
  let infoOpen = false;
  function showInfo(lines, waiting = null) { // `waiting`: a line after the turning ring (index.html .sk-wait-spin) before the others (TASK 1146: the part being carved)
    if (waiting) { const d = document.createElement('div'), spin = document.createElement('span'); spin.className = 'sk-wait-spin'; spin.setAttribute('aria-hidden', 'true'); d.append(spin, waiting); lines = [d, ...lines]; }
    const line = (t) => { if (typeof t !== 'string') return t; const d = document.createElement('div'); d.textContent = t; return d; };
    if (!isPhone(window) || lines.length < 2) { delete info.dataset.open; info.replaceChildren(...lines.map(line)); return; }
    const head = document.createElement('button'); head.type = 'button'; head.className = 'review-info-head';
    const sum = document.createElement('span'); if (typeof lines[0] === 'string') sum.textContent = lines[0]; else sum.append(...lines[0].childNodes); // (the waiting line: its ring and text)
    head.append(sum); head.insertAdjacentHTML('beforeend', CARET_SVG);
    const body = document.createElement('div'); body.className = 'review-info-body';
    body.append(...lines.slice(1).map(line));
    info.replaceChildren(head, body);
    mountDisclosure({ host: info, head, body, open: infoOpen, onToggle: (open) => { infoOpen = open; } });
  }

  // ── TASK 801: the Export SIMULATION's 3D (export-sim.js drives it; cut-timeline.js is the timeline). TASK 1084: the DDCS Studio simulator's method: the wood is a
  // HEIGHT-MAP GRID of the finished part's board (TASK 1138: #core relief-model simGrid: the board's extent at the animation's own cap, CARVE_GRID.simMaxCells, coarser than
  // the still Review's), carved piece by piece along each relief item's travel as the time passes (relief-model.js carvePieces: the finished part's own plans); the run
  // OVER shows the still Review's finished part itself (its fine grid).
  //   setSim({ key, base, run, t, end, playing, passes, onBuilt }): `key` names the board before the run (`base()`: the items of the operations carved by earlier
  //   previews); `run` = the run's schedule (cut-timeline.js reliefSchedule: { item, opId, t0, time }), carved up to the time `t` (all of it at the `end`); a
  //   time before the grid's own: the grid starts again from the board. TASK 1146: the wood is the grid drawn through its cells' samples (review-heightfield.js, as the
  //   finished part): PLAYING ('live'), the grid's changed rows are uploaded again at most every SIM_REMESH_MS; a redraw over SIM_HEAVY_MS for SIM_HEAVY_FOR_MS:
  //   the run's end state is shown instead (the fallback). RESTING ('settled': paused, stepped, at the end): the grid drawn whole, at once.
  //   `passes` = { show, colors: { <op id>: colour } } (owner turn 2608, "Show passes"): each shown operation's SWEPT VOLUME, carved in its own grid by its items
  //   alone, drawn as its bottom (the bit's true profile) and its top (a cap at the board's top) in the operation's colour, translucent (no faces inside it).
  //   `onBuilt(ms, kind)`: each redraw of the wood ('live' | 'settled'). setSim(null) = the finished part again. lastSim.pending stays false (TASK 1146: nothing is
  //   built across frames any more). ──
  const SIM_REMESH_MS = 45, SIM_HEAVY_MS = 8, SIM_HEAVY_FOR_MS = 1000; // DDCS createPreviewPanel.js: the remesh throttle and the degrade net
  const SIM_FINISHED = -1; // TASK 1138: sim.shown when the finished part (the still Review's meshes) is shown: the run over
  let simOn = false, sim = null, lastSim = null, simWaiting = null;
  const passMaterials = new Map(); // colour -> material
  function passMaterial(color) {
    if (!passMaterials.has(color)) passMaterials.set(color, new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
    return passMaterials.get(color);
  }
  function dropPass(pg) { if (pg.obj) { scene.remove(pg.obj); pg.obj.geometry.dispose(); } }
  function disposePasses() { if (!sim) return; for (const pg of sim.passes.values()) dropPass(pg); sim.passes.clear(); }
  const planOf = (item) => planOfItem(lastRel.rel, item);
  // carve an item's pieces [p0, p1) (and its areas once it is done) into the wood and into its operation's pass, if shown
  function carveInto(item, opId, p0, p1, done) {
    const plan = planOf(item);
    if (!plan) return;
    const pg = sim.passes.get(opId);
    for (const g of pg ? [sim.grid, pg.grid] : [sim.grid]) { if (carvePieces(g, plan, p0, p1)) sim.version++; if (done && carveFills(g, plan)) sim.version++; }
  }
  const cursorAt = (spec) => { // how far the run is carved at the time t: { n: items done, p: pieces of the next one }
    const R = spec.run;
    if (spec.end || sim.degraded) return { n: R.length, p: 0 };
    let n = 0;
    while (n < R.length && spec.t >= R[n].time && spec.t > R[n].t0) n++;
    let p = 0;
    if (n < R.length && spec.t > R[n].t0 && R[n].time > R[n].t0) { const plan = planOf(R[n].item); if (plan) p = piecesAt(plan, ((spec.t - R[n].t0) / (R[n].time - R[n].t0)) * plan.length); }
    return { n, p };
  };
  function carveBase() { for (const it of sim.baseItems) { sim.done.add(it.key); carveInto(it, it.opId, 0, Infinity, true); } }
  function advance(spec, to) { // the grid from its cursor to `to` (back: from the board again)
    if (to.n < sim.cursor.n || (to.n === sim.cursor.n && to.p < sim.cursor.p)) {
      resetCarveGrid(sim.grid); for (const pg of sim.passes.values()) resetCarveGrid(pg.grid);
      sim.version++; sim.done = new Set(); carveBase(); sim.cursor = { n: 0, p: 0 };
    }
    const R = spec.run, c = sim.cursor;
    for (let k = c.n; k < to.n; k++) { carveInto(R[k].item, R[k].opId, k === c.n ? c.p : 0, Infinity, true); sim.done.add(R[k].item.key); }
    if (to.n < R.length && to.p > 0) carveInto(R[to.n].item, R[to.n].opId, to.n === c.n ? c.p : 0, to.p, false);
    sim.cursor = to;
  }
  function syncPasses(spec) { // the shown operations' pass grids: made (carved up to the cursor) when first shown, dropped when hidden
    const want = spec.passes && spec.passes.show ? spec.passes.colors : {};
    for (const [id, pg] of [...sim.passes]) if (!(id in want)) { dropPass(pg); sim.passes.delete(id); }
    for (const [id, color] of Object.entries(want)) {
      if (sim.passes.has(id)) continue;
      const pg = { grid: simGrid(lastRel.rel.board, false), obj: null, mesh: null };
      const todo = [...sim.baseItems.filter((it) => it.opId === id).map((it) => [it, Infinity, true]), ...spec.run.slice(0, sim.cursor.n).filter((x) => x.opId === id).map((x) => [x.item, Infinity, true])];
      const a = spec.run[sim.cursor.n];
      if (a && a.opId === id && sim.cursor.p > 0) todo.push([a.item, sim.cursor.p, false]);
      for (const [it, p1, done] of todo) { const plan = planOf(it); if (plan) { carvePieces(pg.grid, plan, 0, p1); if (done) carveFills(pg.grid, plan); } }
      pg.mesh = liveSurface(pg.grid, lastRel.rel.board, { cap: true });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pg.mesh.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(pg.mesh.normals, 3));
      g.setIndex(new THREE.BufferAttribute(pg.mesh.indices, 1));
      pg.obj = new THREE.Mesh(g, passMaterial(color));
      pg.obj.name = 'passes'; pg.obj.renderOrder = 5; pg.obj.userData.op = id; pg.obj.frustumCulled = false;
      scene.add(pg.obj);
      clearDirty(pg.grid);
      sim.passes.set(id, pg);
    }
  }
  // the live surface's changed rows into its BufferGeometry (positions, normals, colours, the quads' triangles)
  function uploadLive(obj, mesh, grid) {
    const r = updateLiveSurface(mesh, grid, grid.dirty), g = obj.geometry, T = lastRel.rel.stockBox.thickness;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color'), idx = g.getIndex();
    if (col) for (let v = r.v0; v < r.v1; v++) col.array[3 * v] = col.array[3 * v + 1] = col.array[3 * v + 2] = shadeOf('floor', mesh.positions[3 * v + 1], T);
    for (const a of [pos, nor, col]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(3 * r.v0, 3 * (r.v1 - r.v0)); if (r.border) a.addUpdateRange(3 * mesh.SV, 3 * (a.count - mesh.SV)); a.needsUpdate = true; }
    idx.clearUpdateRanges(); idx.addUpdateRange(r.q0, r.q1 - r.q0); if (r.border) idx.addUpdateRange(mesh.QS * mesh.Q, idx.count - mesh.QS * mesh.Q); idx.needsUpdate = true;
    clearDirty(grid);
  }
  const simMarks = () => lastRel.rel.marks.filter((m) => (m.keys || [m.key]).some((k) => sim.done.has(k)));
  function showMarks() {
    for (const o of group.children.filter((c) => c.userData && c.userData.mark)) { group.remove(o); if (o.isSprite || o.isLineSegments) o.material.dispose(); if (o.geometry) o.geometry.dispose(); }
    for (const mk of simMarks()) group.add(mk.kind === 'pocket-start' ? startMarkObject(mk) : markSprite(mk));
  }
  function showWood() { // TASK 1146: the simulation's grid drawn through its cells' samples (review-heightfield.js), the board beyond it and the marks of the cuts done
    showRelief(lastRel.rel, sim.grid, simMarks());
    clearDirty(sim.grid);
    sim.shown = sim.version;
  }
  function setSim(spec) {
    if (!spec) { endSim(); return lastSim; }
    if (lastRel && !lastRel.rel.grid && lastRel.rel.carve) { simWaiting = spec; return null; } // (TASK 1146: the part still carving: this run starts when it arrives)
    if (!lastRel || !lastRel.rel.grid) return null; // no board (an empty design), or nothing cut on it: the finished part stays
    simOn = true;
    const t0 = performance.now();
    if (!sim || sim.key !== spec.key) {
      disposePasses();
      sim = { key: spec.key, grid: simGrid(lastRel.rel.board), baseItems: spec.base(), cursor: { n: 0, p: 0 }, done: new Set(), passes: new Map(), version: 1, shown: 0, live: false, degraded: false, heavySince: 0, lastRemesh: 0 };
      carveBase();
    }
    advance(spec, cursorAt(spec));
    const tCarve = performance.now();
    syncPasses(spec);
    let built = false;
    const now = performance.now();
    if (spec.playing && !sim.degraded) { // LIVE: the rows of the grid that changed uploaded again, at most every SIM_REMESH_MS
      if (!sim.live) { showWood(); sim.live = true; built = true; render(); if (spec.onBuilt) spec.onBuilt(performance.now() - now, 'live'); }
      else if ((sim.grid.dirty || [...sim.passes.values()].some((pg) => pg.grid.dirty)) && now - sim.lastRemesh >= SIM_REMESH_MS) {
        sim.lastRemesh = now;
        if (sim.grid.dirty) { heightField.update(sim.grid, sim.grid.dirty); clearDirty(sim.grid); }
        for (const pg of sim.passes.values()) if (pg.grid.dirty) uploadLive(pg.obj, pg.mesh, pg.grid);
        showMarks();
        sim.shown = sim.version; built = true; render();
        const cost = performance.now() - now;
        if (spec.onBuilt) spec.onBuilt(cost, 'live');
        if (cost > SIM_HEAVY_MS) { if (!sim.heavySince) sim.heavySince = now; else if (now - sim.heavySince > SIM_HEAVY_FOR_MS) { sim.degraded = true; dbg.log('shaper', `3D simulation: a live redraw costs ${cost.toFixed(0)} ms: the run's end state instead`); advance(spec, cursorAt(spec)); } }
        else sim.heavySince = 0;
      }
    }
    if (!spec.playing || sim.degraded) { // RESTING: the wood as it stands (TASK 1146: the grid drawn at once, no mesh to build)
      for (const pg of sim.passes.values()) if (pg.grid.dirty) uploadLive(pg.obj, pg.mesh, pg.grid);
      if (spec.end) { // TASK 1138: the run OVER: the still Review's finished part (its fine grid; the animation's grid is coarser: simGrid), the end of a run IS the finished part
        if (sim.shown !== SIM_FINISHED) { showRelief(lastRel.rel); sim.live = false; sim.shown = SIM_FINISHED; built = true; }
        render();
      } else if (sim.shown !== sim.version || sim.live) {
        showWood(); sim.live = false; built = true; render();
        if (spec.onBuilt) spec.onBuilt(performance.now() - now, 'settled');
      } else render();
    }
    lastSim = { key: sim.key, built, pending: false, degraded: sim.degraded, carveMs: tCarve - t0, woodMs: performance.now() - t0, mode: sim.live ? 'live' : 'settled', cursor: { ...sim.cursor } };
    return lastSim;
  }
  function endSim(reshow = true) { // reshow false: the caller builds the board itself (refresh)
    simWaiting = null;
    if (sim) disposePasses();
    sim = null;
    if (!simOn) return;
    simOn = false;
    if (reshow && lastRel) { showRelief(lastRel.rel); render(); }
  }

  const ro = new ResizeObserver(() => { size(); render(); });
  ro.observe(host);
  bindDoubleActivation(renderer.domElement, fit); // TASK 1147: a double click or double tap fits the view (iOS sends no dblclick)

  function destroy() {
    ro.disconnect(); unsubscribeSettings(); controls.dispose(); endSim(false); disposeGroup(); for (const m of passMaterials.values()) m.dispose(); faceMaterial.dispose(); edgeMaterial.dispose(); heightField.dispose();
    gridMesh.geometry.dispose(); gridMaterial.dispose();
    if (labelTexture) labelTexture.dispose();
    for (const tex of textures.values()) if (tex) tex.dispose();
    renderer.dispose(); renderer.domElement.remove();
  }
  // inspect(): (TASK 1084: sim.key names the wood carved: the run and how far its cursor is) the look and both materials as applied, the meshes (name, geometry id, which material) and the top mesh's first vertex with
  // its uv, the camera target / position (read by the tests)
  const inspect = () => {
    const t = group && group.children.find((o) => o.name === 'top');
    const p = t && t.geometry.getAttribute('position'), u = t && t.geometry.getAttribute('uv');
    const mat = (m) => ({ uuid: m.uuid, map: m.map ? (m.map.isDataTexture ? 'painted' : 'image') : null, color: m.color.getHexString(), roughness: m.roughness, metalness: m.metalness, transparent: m.transparent, opacity: m.opacity, emissive: m.emissive.getHexString() });
    return {
      look, face: mat(faceMaterial), edge: mat(edgeMaterial),
      mapLoaded: !!textures.get(WOOD_URL), edgeLoaded: !!textures.get(EDGE_URL), textures: textures.size,
      meshes: group ? group.children.filter((o) => o.isMesh).map((o) => ({ name: o.name, geometry: o.geometry.uuid, material: o.material === faceMaterial ? 'face' : o.material === edgeMaterial ? 'edge' : 'other' })) : [],
      marks: group ? group.children.filter((o) => o.userData && o.userData.mark).map((o) => ({ kind: o.userData.mark, point: o.userData.point || null })) : [],
      top: p && u ? { x: p.getX(0), z: p.getZ(0), u: u.getX(0), v: u.getY(0) } : null,
      target: controls.target.toArray(), camera: camera.position.toArray(), pivot: pivot() && pivot().toArray(), // pivot = the point an orbit in progress turns round (TASK 823)
      background: '#' + scene.background.getHexString(),
      heightField: group && group.children.includes(heightField.mesh) ? heightField.info() : null, // TASK 1146: the grid drawn (its cells, the textures')
      box: box && { minX: box.minX, maxX: box.maxX, minZ: box.minY, maxZ: box.maxY, y: -box.thickness }, // the board in scene axes (y = its underside)
      grid: gridSpec && { ...gridSpec, shown: gridMesh.visible, y: gridMesh.position.y, minorColor: '#' + gridUniforms.uMinorColor.value.getHexString(), majorColor: '#' + gridUniforms.uMajorColor.value.getHexString() },
      sim: simOn && sim ? { key: `${sim.key}#${sim.cursor.n}:${sim.cursor.p}`, last: lastSim, triangles: group ? group.children.filter((o) => o.isMesh && o !== heightField.mesh).reduce((n, o) => n + o.geometry.index.count / 3, 0) : 0, cells: group && group.children.includes(heightField.mesh) ? heightField.info().cells[0] * heightField.info().cells[1] : 0, // TASK 1146: the meshes' triangles (the board beyond the grid) and the grid's cells drawn // TASK 801
        cursor: { ...sim.cursor }, degraded: sim.degraded, mode: sim.live ? 'live' : 'settled', grid: { nx: sim.grid.nx, ny: sim.grid.ny, cell: Math.max(sim.grid.dx, sim.grid.dy) }, // TASK 1084
        passes: [...sim.passes.entries()].map(([id, pg]) => ({ op: id, visible: pg.obj.visible, color: '#' + pg.obj.material.color.getHexString(), drawn: countDrawn(pg.mesh) })) } : null, // `drawn`: the pass's visible triangles
    };
  };
  const countDrawn = (m) => { let n = 0; for (let t = 0; t < m.indices.length; t += 3) if (m.indices[t] !== m.indices[t + 1]) n++; return n; };
  // screenOf([x, y, z]) -> { x, y } CSS px inside the canvas, where that world point is drawn (read by the tests)
  const screenOf = ([x, y, z]) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
  };
  return { refresh, reset, top, fit, setLook, inspect, screenOf, destroy, setSim, get look() { return look; }, get lastBuild() { return lastBuild; } };
}
