// tests/drive-ask-1166-sketchstudio-live.test.js — TASK 1166, sketchstudio: the question asked when another device changed the Drive design (desktop + phone, fake Drive). See the helper.
import { driveAskLive } from './helpers/drive-ask-1166-live.js';
await driveAskLive({ app: 'sketchstudio', canvas: 'svgCanvas', tag: '1166-sketchstudio' });
