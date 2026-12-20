ESP Panel JS client (the owner's own esp32-lab repo, D:\APPS\ESP32-S3-Touch-LCD-2.8, folder panel/clients/js): espPanel.js and panelProfile.js,
vendored UNCHANGED from esp32-lab commit eed135c411a11d60b5ec318b6fabcf040ed85b83 (eed135c, after 5088b76 "Palette 0.29: Sketch Studio's Prepare gaps (greyed choices, row menus, locked ticks, live options, declared contexts)" and 1c54ca4 "Palette 0.30: a held button always sends up"; TASK 1183).
The protocol is that repo's panel/SPEC.md; the integration guide its panel/INTEGRATING.md. Never edit these two files here: an API change is made in esp32-lab
first (SPEC, firmware, clients, test), then the files are copied again and this line names the new commit.
TASK 1180: loaded only when the user turns on Settings > ESP panel > "Connect ESP panel" (packages/ui/esp-panel-design.js imports them dynamically).
