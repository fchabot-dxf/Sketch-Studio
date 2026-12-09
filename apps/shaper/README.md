# Shaper

The Shaper app of Sketch Studio: turn a sketch into cuts for the Shaper Origin handheld CNC. It is a thin app over the shared Design tab
(`packages/ui/`) and engine (`packages/core/`); the repo's overview is `README.md` at the repo root.

- Steps (declared in `apps/shaper/src/modes.js`): **Design** (the shared sketcher), **Toolpath** (stage id `prepare`; the cuts; its header holds the export actions: Generate Shaper SVG, Sync to ShaperHub, Open ShaperHub), **Simulation** (the 3D board, the 2D / Paths views and the Simulate player;
  its header keeps Generate Shaper SVG). In a Fusion 360 palette (`?host=fusion`) the Design step is hidden.
- The Origin export is in `packages/core/shaper-export.js`; the Origin's rules are indexed in `docs/ORIGIN-RULES.md`.
- Run it: `node server.js` at the repo root, then open http://localhost:8000/apps/shaper/.
- Its own folders: `src/` (modules), `styles/`, `assets/`, `samples/`.
