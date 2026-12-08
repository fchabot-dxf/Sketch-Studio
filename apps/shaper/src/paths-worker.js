// apps/shaper/src/paths-worker.js — TASK 817: the BACKGROUND worker that generates the operations' paths (and the Shaper file) while the page stays usable. It is
// only the transport: every job is served by op-derive.js createPathsServer, the same code the main thread's in-process port (op-paths.js localPort) and the node
// tests run, on the #core derivation modules (no second implementation). Started by main.js as a MODULE worker (op-paths.js workerPort).
import { createPathsServer } from './op-derive.js';

const server = createPathsServer({ post: (msg, transfer) => self.postMessage(msg, transfer || []), schedule: (fn) => setTimeout(fn, 0) }); // (TASK 1146: a carve's arrays transferred)
self.onmessage = (e) => server.receive(e.data);
self.postMessage({ type: 'ready' }); // TASK 1157: the script and every import have loaded (op-paths.js workerPort: a worker that never says so is a failed one)
