// packages/ui/app-icons.js — TASK 1188: the ONE shared icon-loader instance for custom icons from fred-assets.
// Draws the vendored backup at once, reads the library once per page load, and redraws any changed icon in place.
import { createIcons } from './vendor/icon-loader/icon-loader.js';
import { ICON_BACKUP } from './vendor/icon-loader/icon-backup.js';

export const appIcons = createIcons({ backup: ICON_BACKUP });
