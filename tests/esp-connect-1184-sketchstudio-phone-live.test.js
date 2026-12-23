// tests/esp-connect-1184-sketchstudio-phone-live.test.js — TASK 1184's live checks (tests/helpers/esp-connect-1184-live.js): sketchstudio, F on the phone, portrait and sideways.
import { runEspConnect1184 } from './helpers/esp-connect-1184-live.js';

await runEspConnect1184({ hosts: ['sketchstudio'], phone: true, others: [], name: 'esp-connect-1184-sketchstudio-phone-live' });
