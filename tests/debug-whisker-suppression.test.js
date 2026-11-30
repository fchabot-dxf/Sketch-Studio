(async () => {
  const { draw } = await import('../packages/ui/svg-renderer.js');
  const SettingsManager = (await import('#core/settings-manager.js')).default;
  const { CONSTRAINT_TYPES } = await import('#core/constants.js');
  const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'Assertion failed'); };

  SettingsManager.set('SHOW_DEBUG_OVERLAY', true);
  SettingsManager.set('SHOW_FREEDOM', true);

  const makeSVG = () => ({
    viewBox: { baseVal: { x: 0, y: 0, width: 800, height: 600 } },
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 800, height: 600 }),
    innerHTML: ''
  });

  // Case A: single grounded joint -> no whiskers
  const jointsA = new Map(); jointsA.set('a', { x: 0, y: 0, fixed: true });
  const svgA = makeSVG();
  draw(jointsA, [], svgA, null, null, [], new Set(), new Set(), null, null, new Set(), null, null, null, null, false, null);
  const outA = svgA.innerHTML;
  assert(!/class="debug-whisker"/.test(outA) && !/class="debug-whisker-arc"/.test(outA), 'No whiskers should render for a grounded single joint');

  // Case B: anchored distance -> anchor (fixed) should not render whisker; only the free joint shows its two whiskers along the circle's tangent
  // (TASK 1071: the engine's direction; the arc whisker went with the retired heuristic's radial lock)
  const jointsB = new Map();
  jointsB.set('a', { x: 0, y: 0, fixed: true });
  jointsB.set('j1', { x: 100, y: 0 });
  const constraintsB = [ { type: CONSTRAINT_TYPES.DISTANCE, joints: ['a','j1'] } ];
  const svgB = makeSVG();
  draw(jointsB, [], svgB, null, null, constraintsB, new Set(), new Set(), null, null, new Set(), null, null, null, null, false, null);
  const outB = svgB.innerHTML;

  // Expect the two whiskers of j1 and none anchored at the grounded joint 'a'
  assert(!/class="debug-whisker-arc"/.test(outB), 'No arc whisker (retired)');
  const linesB = Array.from(outB.matchAll(/<line class="debug-whisker" x1="([^"]+)" y1="([^"]+)"/g)).map((m) => [parseFloat(m[1]), parseFloat(m[2])]);
  assert(linesB.length === 2 && linesB.every(([x, y]) => Math.hypot(x - 100, y) < 3), `Expected the two whiskers of j1 only (got ${JSON.stringify(linesB)})`);

  console.log('debug-whisker suppression tests passed ✅');
})().catch(e => { console.error('debug-whisker suppression test failed ❌', e); process.exit(1); });