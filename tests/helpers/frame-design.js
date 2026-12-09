// tests/helpers/frame-design.js — TASK 1172: frame Design on the drawing before a test switches Design -> Toolpath.
// WHY (written once, here): merge 6cb67efd + task 1172 (advisor ruling P1): entering Toolpath FROM Design shows Design's view (its centre and width are
// copied into Toolpath's own view); only the other entries (a page opened on Toolpath, Fusion mode, from Simulation, a re-mount) fit the drawing. A test
// that writes its geometry straight into Design's state never brings it into Design's view (the mount's default 120 x 90 view at the origin), so a user
// would not see it there either. The user's way to bring it in is the footer's Recenter button (packages/ui/app-footer.js: fitViewToExtents on Design's
// view, the app's declared fit); this helper presses it while Design shows, so Toolpath then follows a view that shows the drawing.
// frameDesignLive(evalJs): Design must be the showing stage (its Recenter button shown), else it throws.
export async function frameDesignLive(evalJs) {
  const r = await evalJs(`(() => {
    const view = document.getElementById('design-view'), btn = document.getElementById('btn-recenter-view');
    if (!view || view.hidden) return 'Design is not the showing stage';
    if (!btn || btn.hidden) return 'the footer has no Recenter button shown';
    btn.click();
    return 'ok';
  })()`);
  if (r !== 'ok') throw new Error('frameDesignLive: ' + r);
}
