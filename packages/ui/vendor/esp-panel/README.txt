ESP Panel JS client (the owner's own esp32-lab repo, D:\APPS\ESP32-S3-Touch-LCD-2.8, folder panel/clients/js): espPanel.js and panelProfile.js,
vendored UNCHANGED from esp32-lab commit 26c5e03d4c81731f7de21dba48561e22560d17d3 (26c5e03, "Palette 0.26-0.27: every gap from B-spline's audit (hold, swatches, thumbnails, rows, text, curve)"; includes 0.25, 19370ec: a page brought to the front).
The protocol is that repo's panel/SPEC.md; the integration guide its panel/INTEGRATING.md. Never edit these two files here: an API change is made in esp32-lab
first (SPEC, firmware, clients, test), then the files are copied again and this line names the new commit.
TASK 1180: loaded only when the user turns on Settings > ESP panel > "Connect ESP panel" (packages/ui/esp-panel-design.js imports them dynamically).
