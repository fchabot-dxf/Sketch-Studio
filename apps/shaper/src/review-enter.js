// apps/shaper/src/review-enter.js — TASK 1157 (owner: the Simulation stage "Waiting for 1 operation to finish" for good, the board uncut, while Prepare shows nothing
// calculating, after the page was opened on that stage). The 3D board's entry as ONE declared sequence, the page's enterReview ends with it:
//   wait for the plan's paths -> the view (mounted at most once, shared by every call that needs it) -> build.
// The last call wins, and it wins AT EVERY STEP: a call a later one replaced never builds. The page opened on the Simulation stage makes two calls a moment apart (the empty
// design the page starts with, then the restored one); the first was still loading three.js when the second began waiting for the restored design's paths, came back, and
// built the restored design's board BEFORE its paths were there: the 3D view filed that board under the design's signature (review-view.js refresh(sig)), so the
// later call, its paths done, found the view "up to date" and drew nothing, and its wait line was never cleared.
/**
 * enterThreeD({ isCurrent, waitForPaths, ensureView, build }) -> Promise
 *   isCurrent()      whether this call is still the last one (checked after every wait)
 *   waitForPaths()   resolves when the plan's paths are generated (export-payload.js whenGenerated)
 *   ensureView()     resolves the 3D view (createViewMount().ensure)
 *   build(view)      draws the board from the generated paths
 */
export async function enterThreeD({ isCurrent, waitForPaths, ensureView, build }) {
  await waitForPaths();
  if (!isCurrent()) return;
  const view = await ensureView();
  if (!isCurrent()) return;
  build(view);
}

/** createViewMount(mount) -> { view, ensure() }: `mount()` (async) is called ONCE, whatever the number of calls waiting for the view; `view` = the mounted view or null. */
export function createViewMount(mount) {
  let view = null, pending = null;
  return {
    get view() { return view; },
    // a mount that failed is tried again by the next call
    ensure() { if (view) return Promise.resolve(view); if (!pending) pending = mount().then((v) => { view = v; return v; }, (e) => { pending = null; throw e; }); return pending; },
  };
}
