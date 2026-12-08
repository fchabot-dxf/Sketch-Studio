// tests/helpers/fit-studio-view.js — TASK 1167: SketchStudio's footer has no Recenter button any more (the picture button took its slot), so a live test that
// framed the drawing by pressing it frames it with the SAME call the button made: the shared fitViewToExtents (#ui/input-handlers/pan-zoom.js) on the Design
// canvas and its sketch state (the page's window.__dimensionInput seam, set when the page mounts its dimension input).
// fitStudioView(evalJs) -> resolves once the view is set (the page's render loop draws it on its next frame).
export function fitStudioView(evalJs) {
  return evalJs(`import('/packages/ui/input-handlers/pan-zoom.js').then((m) => { const { svg, appState } = window.__dimensionInput; m.fitViewToExtents(svg, appState.view, appState); return true; })`);
}
