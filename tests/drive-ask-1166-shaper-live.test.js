// tests/drive-ask-1166-shaper-live.test.js — TASK 1166, shaper: the question asked when another device changed the Drive design (desktop + phone, fake Drive). See the helper.
import { driveAskLive } from './helpers/drive-ask-1166-live.js';
await driveAskLive({ app: 'shaper', canvas: 'design-canvas', tag: '1166-shaper' });
