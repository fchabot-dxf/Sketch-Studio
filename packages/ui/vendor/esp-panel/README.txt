ESP Panel JS client (the owner's own esp32-lab repo, D:\APPS\ESP32-S3-Touch-LCD-2.8, folder panel/clients/js): espPanel.js and panelProfile.js,
vendored UNCHANGED from esp32-lab commit 5ce4d7f30f42f258663f891cfb4053b3e84118d8 (5ce4d7f, "Palette 0.22: long names (a page's header text; labels wrap on form rows)").
The protocol is that repo's panel/SPEC.md; the integration guide its panel/INTEGRATING.md. Never edit these two files here: an API change is made in esp32-lab
first (SPEC, firmware, clients, test), then the files are copied again and this line names the new commit.
TASK 1180: loaded only when the user turns on Settings > ESP panel > "Connect ESP panel" (packages/ui/esp-panel-design.js imports them dynamically).
