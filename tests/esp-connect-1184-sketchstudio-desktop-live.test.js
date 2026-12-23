// tests/esp-connect-1184-sketchstudio-desktop-live.test.js — TASK 1184's live checks (tests/helpers/esp-connect-1184-live.js): sketchstudio, A-D and F on the desktop.
import { runEspConnect1184 } from './helpers/esp-connect-1184-live.js';

await runEspConnect1184({ hosts: ['sketchstudio'], desktop: true, others: [], name: 'esp-connect-1184-sketchstudio-desktop-live' });
