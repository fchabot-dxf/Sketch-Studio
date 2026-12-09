// packages/ui/cloud/drive-writer.js — THROTTLED, RETRYING, SAFE writes of autosaved designs to Google Drive (TASK 506).
//
// The autosave loop ticks every 1.5 s; Drive must see at most ONE write per design per `intervalMs` (5 s), or its rate limits bite.
// This module owns that policy and nothing else (the project store gives it the actual `write`):
//   queue(id, payload)   remember the LATEST payload, keep it on this device FIRST (`keepLocal`: the safety net), then write it now if the
//                        interval since the last write has passed, else on a timer. Many ticks collapse into one write of the newest payload.
//   flush(id?)           write the pending payload(s) NOW, ignoring the interval and any retry delay (the tab went hidden / is closing, or an
//                        explicit action needs Drive current). Resolves when done; never throws (a failure is a status).
//   A payload older (by `updatedAt`, same device clock, same session) than the pending one or the last confirmed one is IGNORED, so a stale
//   copy re-queued late (e.g. a recovered local copy) can never replace a newer edit. A PERMANENT error (a 404 / 410, or err.permanent) stops
//   the retry loop (status stays 'failed'); a flush() or a seed() (a fresh load) tries again.
//   HELD (task 1166): a write whose `write` throws an error with `held: true` (the store found Drive changed by another device and is ASKING the user) keeps
//   its payload and its local copy, makes no attempt, no retry and no failure; flush() / resume() skip it; release(id) lets it go on (the user chose).
//   status(id)           { state: 'saved' | 'saving' | 'failed', at, reason } — the ONE source the sidebar status line reads.
// A failed write keeps the payload (and the local copy), records the reason, and retries with BACKOFF; the local copy is dropped
// (`dropLocal`) only after a write succeeded and nothing newer is waiting. Every clock and timer is injectable (tests).
export const DRIVE_WRITE_INTERVAL_MS = 5000;
export const DRIVE_RETRY_BACKOFF_MS = [5000, 10000, 20000, 40000, 60000];

export function createDriveWriter({
  write, keepLocal, dropLocal, describeError = (e) => (e && e.message) || String(e), onStatus = () => {}, onWritten = () => {},
  now = () => Date.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
  intervalMs = DRIVE_WRITE_INTERVAL_MS, backoffMs = DRIVE_RETRY_BACKOFF_MS, canWrite = () => true,
} = {}) {
  const entries = new Map();
  const ent = (id) => {
    let e = entries.get(id);
    if (!e) { e = { pending: null, running: null, nextAt: 0, failures: 0, timer: null, permanent: false, cancelled: false, confirmedAt: null, status: { state: 'saved', at: null, reason: null } }; entries.set(id, e); }
    return e;
  };
  const setStatus = (id, e, status) => {
    const same = e.status.state === status.state && e.status.at === status.at && e.status.reason === status.reason;
    e.status = status;
    if (!same) onStatus(id, { ...status });
  };

  const isPermanent = (err) => !!(err && (err.permanent || err.status === 404 || err.status === 410));
  function arm(id, e) {
    if (e.cancelled || e.running || !e.pending || e.permanent || e.held) return;
    clearTimer(e.timer); e.timer = null;
    if (!canWrite()) { // signed out: no attempt, no retry timer (resume() or flush() go on from here); the status says why
      setStatus(id, e, { state: 'failed', at: e.status.at, reason: describeError(new Error('cloud-auth')) });
      return;
    }
    const wait = e.nextAt - now();
    if (wait <= 0) { attempt(id, e); return; }
    e.timer = setTimer(() => { e.timer = null; attempt(id, e); }, wait);
  }

  function attempt(id, e) {
    if (e.running || !e.pending) return e.running || Promise.resolve();
    clearTimer(e.timer); e.timer = null;
    const payload = e.pending; e.pending = null; e.inflight = payload;
    setStatus(id, e, { state: 'saving', at: e.status.at, reason: null });
    e.running = (async () => {
      try {
        await write(id, payload, () => e.cancelled);
        if (e.cancelled) return; // the design was deleted meanwhile: nothing more to do for it
        e.failures = 0; e.nextAt = now() + intervalMs; e.confirmedAt = payload.updatedAt;
        if (!e.pending) {
          await dropLocal(id);
          if (e.pending && !e.cancelled) await keepLocal(id, e.pending); // a newer edit arrived during the drop: its local copy must survive it
        }
        setStatus(id, e, { state: e.pending ? 'saving' : 'saved', at: now(), reason: null });
        onWritten(id);
      } catch (err) {
        if (e.cancelled) return; // deleted while the write was in flight: never retried, never brought back
        if (!e.pending) e.pending = payload; // a newer payload that arrived meanwhile supersedes it; otherwise this one is retried
        if (err && err.held) { e.held = true; setStatus(id, e, { state: 'saving', at: e.status.at, reason: null }); return; } // the user is being asked: no retry, no failure
        e.failures++; e.nextAt = now() + backoffMs[Math.min(e.failures, backoffMs.length) - 1];
        if (isPermanent(err)) e.permanent = true;
        setStatus(id, e, { state: 'failed', at: e.status.at, reason: describeError(err) });
      } finally { e.running = null; e.inflight = null; }
      arm(id, e);
    })();
    return e.running;
  }

  return {
    /** Remember the newest payload, keep it on this device, schedule the Drive write. Rejects only when the LOCAL copy could not be kept. */
    async queue(id, payload) {
      const e = ent(id);
      if ((e.pending && payload.updatedAt < e.pending.updatedAt) || (e.confirmedAt != null && payload.updatedAt < e.confirmedAt)) return; // stale
      e.pending = payload;
      if (e.status.state !== 'failed') setStatus(id, e, { state: 'saving', at: e.status.at, reason: null });
      await keepLocal(id, payload);
      if (e.cancelled) { await dropLocal(id); return; } // deleted while the local copy was being kept
      arm(id, e);
    },
    /** The newest payload not yet confirmed on Drive (queued or in flight), or null. */
    unconfirmed(id) { const e = entries.get(id); return (e && (e.pending || e.inflight)) || null; },
    /** Sign-in state changed (signed in again): go on with every held write at once. */
    resume() { for (const [id, e] of entries) { if (e.pending && !e.permanent && !e.held) { e.nextAt = 0; arm(id, e); } } },
    /** Write now (all designs, or just `id`). */
    async flush(id) {
      const ids = id ? [id] : [...entries.keys()];
      for (const k of ids) {
        const e = entries.get(k); if (!e) continue;
        if (e.running) await e.running;
        if (e.pending && !e.held) { e.nextAt = 0; e.permanent = false; await attempt(k, e); }
      }
    },
    /** The user answered the question of a held write: it goes on at once (the store has set what the write must do). */
    release(id) { const e = entries.get(id); if (!e || !e.held) return; e.held = false; e.nextAt = 0; arm(id, e); },
    isHeld(id) { const e = entries.get(id); return !!(e && e.held); },
    /** A design was loaded / created: when it was last known saved on Drive (shown in the status line). */
    seed(id, at) { const e = ent(id); e.permanent = false; if (!e.pending && !e.running) e.status = { state: 'saved', at, reason: null }; },
    /** The design is gone (deleted): never write it again. */
    cancel(id) { const e = entries.get(id); if (!e) return; e.cancelled = true; e.pending = null; clearTimer(e.timer); e.timer = null; entries.delete(id); },
    status(id) { const e = entries.get(id); return e ? { ...e.status } : { state: 'saved', at: null, reason: null }; },
    hasPending(id) { const e = entries.get(id); return !!(e && (e.pending || e.running)); },
  };
}
