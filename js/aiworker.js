import { bestAction } from './ai.js';
onmessage = e => { const { n, s, level, hist } = e.data; postMessage({ n, act: bestAction(s, level, hist) }); };
