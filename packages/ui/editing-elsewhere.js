// packages/ui/editing-elsewhere.js — TASK 1166: ONE PAGE EDITS A DESIGN AT A TIME. When the store says another page is editing the shown Drive design (a question of kind
// 'editing', project-store-core.js), this DIMS THE WORK AREA (everything below the document tab strip: the design stays visible, nothing under it can be pressed or edited)
// with one short line, "Being edited on another device. Tap to edit here."; a tap / click ANYWHERE on it (or Enter / Space) takes control: `take()` (the store's takeControl,
// then the latest version is loaded, a fresh undo history). The tabs, the menu and the other designs stay usable (the overlay sits below them: z-index 9000 < the menu 9400+).
// The other page is never asked to do anything: its edits are in its own local copy, and the conflict question handles whatever is left when it takes control back.
//
// mountEditingElsewhere({ store, getBuffer, below, take, doc }) -> { el, refresh, destroy }   below(): the element the overlay starts under (the tab strip)
let stylesInjected = false;
function injectStyles(doc) {
  if (stylesInjected || !doc || !doc.head) return;
  if (doc.getElementById('sk-editing-elsewhere-styles')) { stylesInjected = true; return; }
  const s = doc.createElement('style'); s.id = 'sk-editing-elsewhere-styles';
  s.textContent = `
.sk-editing-elsewhere { position: fixed; left: 0; right: 0; bottom: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; cursor: pointer; touch-action: manipulation;
  background: color-mix(in srgb, var(--sk-header-bg, #ffffff) 55%, transparent); -webkit-tap-highlight-color: transparent; }
.sk-editing-elsewhere[hidden] { display: none; }
.sk-editing-elsewhere-line { max-width: calc(100vw - 32px); padding: 10px 16px; border-radius: 10px; box-sizing: border-box; text-align: center;
  background: var(--sk-header-bg, #ffffff); color: var(--sk-header-fg, #334155); border: 1px solid var(--sk-header-sep, #cbd5e1); box-shadow: 0 4px 18px rgba(0,0,0,0.18);
  font: 600 13px/1.3 system-ui, -apple-system, 'Segoe UI', sans-serif; }
.sk-editing-elsewhere:focus-visible { outline: 2px solid var(--sk-selection, #3B82F6); outline-offset: -2px; }
`;
  doc.head.appendChild(s);
  stylesInjected = true;
}

export function mountEditingElsewhere({ store, getBuffer, below, take, doc = globalThis.document }) {
  injectStyles(doc);
  const el = doc.createElement('div'); el.className = 'sk-editing-elsewhere'; el.hidden = true; el.tabIndex = 0; el.setAttribute('role', 'button');
  el.setAttribute('aria-label', 'Being edited on another device. Tap to edit here.');
  const line = doc.createElement('div'); line.className = 'sk-editing-elsewhere-line'; line.textContent = 'Being edited on another device. Tap to edit here.';
  el.appendChild(line); doc.body.appendChild(el);
  const covered = () => {
    const live = getBuffer && getBuffer(); const id = live && live.designId && live.designId();
    return !!id && store.questions().some((q) => q.kind === 'editing' && q.id === id);
  };
  function refresh() {
    const on = covered();
    if (on) { const a = below && below(); el.style.top = (a && a.isConnected ? Math.max(0, a.getBoundingClientRect().bottom) : 0) + 'px'; }
    el.hidden = !on;
  }
  let busy = false;
  const press = async () => { if (busy) return; busy = true; try { await take(); } finally { busy = false; refresh(); } };
  el.addEventListener('click', press);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(); } });
  const offs = [store.subscribeQuestion(refresh), store.subscribe(refresh)];
  refresh();
  return { el, refresh, destroy() { offs.forEach((f) => f()); el.remove(); } };
}
