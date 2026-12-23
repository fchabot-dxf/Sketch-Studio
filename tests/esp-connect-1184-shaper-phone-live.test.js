// tests/esp-connect-1184-shaper-phone-live.test.js — TASK 1184's live checks (tests/helpers/esp-connect-1184-live.js): shaper, F on the phone, portrait and sideways.
import { runEspConnect1184 } from './helpers/esp-connect-1184-live.js';

await runEspConnect1184({ hosts: ['shaper'], phone: true, others: [], name: 'esp-connect-1184-shaper-phone-live' });
