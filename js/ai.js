// CPU opponent for two-player Crownfell: alpha-beta with a short capture extension.
import { CARDS, N } from './cards.js';
import { analyze, gen, apply, clone, HAND } from './engine.js';

const WIN = 100000;
function evaluate(s, a) {
  let v = 0; const live = [0, 0];
  for (let i = 0; i < N; i++) {
    const p = s.pos[i]; if (p < -1) continue;
    const g = s.side[i] === s.turn ? 1 : -1;
    if (p === HAND) { v += g * CARDS[i].val * .72; continue; }
    const r = p / 5 | 0, c = p % 5;
    let x = CARDS[i].val + 8 - 2 * (Math.abs(r - 2) + Math.abs(c - 2));
    if (a.locked[i]) x -= 48; else { live[s.side[i]]++; if (a.still[i]) x -= 30; }
    if (a.prot[s.side[i]][p]) x += 6;
    v += g * x;
  }
  const fr = n => n === 1 ? -70 : n === 2 ? -18 : 0;
  return v + fr(live[s.turn]) - fr(live[1 - s.turn]);
}
const gain = (s, a, act) => {
  const c = act.t === 'M' ? (act.cap >= 0 ? act.cap : act.shoot) : act.t === 'A' ? act.cap : -1;
  if (c >= 0 && a.top[c] >= 0) return 300 + CARDS[a.top[c]].val;
  if (act.ab === 'sacrifice') return 250;
  if (act.t === 'R') return act.opt === 'revive' ? 80 : act.opt === 'deploy' ? 70 : 0;
  if (act.t === 'M' && act.to === 12) return 60;
  return act.t === 'D' ? 40 : 0;
};
const ordered = (s, a, acts) => acts.map(x => [gain(s, a, x), x]).sort((p, q) => q[0] - p[0]);

let stopAt = 0, nodes = 0;
function quiet(s, al, be, d) {
  if (s.over) return s.over.winner === s.turn ? WIN : -WIN;
  const a = analyze(s), stand = evaluate(s, a);
  if (d <= 0 || stand >= be) return stand;
  if ((++nodes & 63) === 0 && performance.now() > stopAt) throw 'time';
  al = Math.max(al, stand);
  for (const [g, act] of ordered(s, a, gen(s, a))) {
    if (g < 200) break;
    const n = apply(clone(s), act);
    const v = n.turn === s.turn ? quiet(n, al, be, d - 1) : -quiet(n, -be, -al, d - 1);
    if (v >= be) return v;
    if (v > al) al = v;
  }
  return al;
}
function search(s, d, al, be) {
  if (s.over) return s.over.winner === s.turn ? WIN + d : -WIN - d;
  if (d <= 0 && s.pend < 0) return quiet(s, al, be, 3);
  if ((++nodes & 63) === 0 && performance.now() > stopAt) throw 'time';
  const a = analyze(s), acts = gen(s, a);
  if (!acts.length) acts.push({ t: 'P' });
  let b = -Infinity;
  for (const [, act] of ordered(s, a, acts)) {
    const n = apply(clone(s), act);
    const v = n.turn === s.turn ? search(n, d, al, be) : -search(n, d - 1, -be, -al);
    if (v > b) { b = v; if (v > al) al = v; if (al >= be) break; }
  }
  return b;
}
export const hash = s => s.turn + '|' + s.pos.map((p, i) => p >= 0 || p === HAND ? p + (s.side[i] ? 'w' : 'b') + s.cov[i] : '').join(',');

const LEVEL = { easy: { d: 1, ms: 300, noise: 60 }, normal: { d: 3, ms: 900, noise: 8 }, hard: { d: 7, ms: 2200, noise: 1 } };
export function bestAction(s, level = 'normal', hist = [], ms = 0) {
  const L = LEVEL[level], a = analyze(s), acts = gen(s, a);
  if (!acts.length) return { t: 'P' };
  if (acts.length === 1) return acts[0];
  const root = ordered(s, a, acts).map(([, act]) => {
    const n = apply(clone(s), act);
    return { act, n, v: 0, pen: Math.random() * L.noise + (hist.includes(hash(n)) ? 40 : 0) };
  });
  stopAt = performance.now() + (ms || L.ms); nodes = 0;
  for (let d = 1; d <= L.d; d++) {
    try {
      const vs = []; let al = -Infinity;
      for (const r of root) {
        const lo = al - 120;                                        // window wide enough for noise to stay meaningful
        const v = r.n.turn === s.turn ? search(r.n, d, lo, Infinity) : -search(r.n, d - 1, -Infinity, -lo);
        vs.push(v); if (v > al) al = v;
      }
      root.forEach((r, i) => { r.v = vs[i]; });
      root.sort((x, y) => y.v - x.v);
      if (root[0].v > WIN / 2) break;
    } catch (e) { if (e !== 'time') throw e; break; }
  }
  root.sort((x, y) => (y.v - y.pen) - (x.v - x.pen));
  bestAction.info = { nodes, v: root[0].v };
  return root[0].act;
}
export function draftPick(pool, level = 'normal') {
  const w = i => CARDS[i].val + Math.random() * (level === 'easy' ? 40 : 12);
  return pool.map(i => [w(i), i]).sort((a, b) => b[0] - a[0])[0][1];
}
