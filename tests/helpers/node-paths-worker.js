// tests/helpers/node-paths-worker.js — TASK 817: the page's WORKER PORT (apps/shaper/src/op-paths.js workerPort, the function main.js calls) on a node worker thread running
// the page's paths worker (paths-worker-thread.mjs: apps/shaper/src/paths-worker.js with a `self`). nodeWorkerPort() -> the port; op-paths.js setPathsPort(port) uses
// it, and setting another port terminates the thread (restart: a new thread). Worker-like: postMessage / terminate / onmessage / onerror, as the page's Worker.
import { Worker } from 'node:worker_threads';
import { workerPort } from '../../apps/shaper/src/op-paths.js';

export function nodeWorkerPort() {
  return workerPort(() => { // TASK 1140: the port makes its worker (again when it replaces one: restart)
    const w = new Worker(new URL('./paths-worker-thread.mjs', import.meta.url));
    return {
      postMessage: (msg) => w.postMessage(msg),
      terminate: () => w.terminate(),
      set onmessage(fn) { w.removeAllListeners('message'); if (fn) w.on('message', (data) => fn({ data })); }, // (a Worker's handler property: set replaces, null removes)
      set onerror(fn) { w.removeAllListeners('error'); if (fn) w.on('error', (e) => fn(e)); },
    };
  });
}
