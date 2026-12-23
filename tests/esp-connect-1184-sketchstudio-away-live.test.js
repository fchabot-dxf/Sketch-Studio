// tests/esp-connect-1184-sketchstudio-away-live.test.js — TASK 1184's live checks (tests/helpers/esp-connect-1184-live.js): sketchstudio, A2 / D2 / E on the desktop (the board away, busy, the setting off).
import { runEspConnect1184 } from './helpers/esp-connect-1184-live.js';

await runEspConnect1184({ hosts: ['sketchstudio'], away: true, name: 'esp-connect-1184-sketchstudio-away-live' });
