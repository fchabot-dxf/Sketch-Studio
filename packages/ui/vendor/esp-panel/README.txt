ESP Panel JS client (the owner's own esp32-lab repo, D:\APPS\ESP32-S3-Touch-LCD-2.8, folder panel/clients/js): espPanel.js and panelProfile.js,
vendored UNCHANGED from esp32-lab commit b774d6302046479d771cdc4738dc6a21ad4bfa41 (b774d63, "Client: `front` can fire on every change of a value (context-first on each tool change)"; espPanel.js unchanged since 26c5e03, Palette 0.27).
The protocol is that repo's panel/SPEC.md; the integration guide its panel/INTEGRATING.md. Never edit these two files here: an API change is made in esp32-lab
first (SPEC, firmware, clients, test), then the files are copied again and this line names the new commit.
TASK 1180: loaded only when the user turns on Settings > ESP panel > "Connect ESP panel" (packages/ui/esp-panel-design.js imports them dynamically).
