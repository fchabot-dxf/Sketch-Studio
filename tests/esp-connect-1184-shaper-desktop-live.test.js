// tests/esp-connect-1184-shaper-desktop-live.test.js — TASK 1184's live checks (tests/helpers/esp-connect-1184-live.js): shaper, A-D and F on the desktop and the apps without the board (G: Pen Plotter, Trace).
import { runEspConnect1184 } from './helpers/esp-connect-1184-live.js';

await runEspConnect1184({ hosts: ['shaper'], desktop: true, others: ['penplotter', 'trace'], name: 'esp-connect-1184-shaper-desktop-live' });
