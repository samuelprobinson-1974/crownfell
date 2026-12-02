// Pure rules engine. Cells are row*5+col; row 0 is White's home row, row 4 is Black's. Side 0 = Black, 1 = White.
import { CARDS, N, ID } from './cards.js';

export const HAND = -1, DISC = -2, OUT = -3, DECK = -4, DRAFT = -5, CROWN = 12;
const EIGHT = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function newState(kind) {
  return { kind, side: Array(N).fill(0), pos: Array(N).fill(OUT), cov: Array(N).fill(0), disc: [], turn: 0, left: 1,
    dep: [0, 0], pend: -1, over: null, ply: 0, deck: [], deckCol: 3, total: 13 };
}
export const clone = s => ({ ...s, side: s.side.slice(), pos: s.pos.slice(), cov: s.cov.slice(), disc: s.disc.slice(), dep: s.dep.slice(), deck: s.deck.slice() });
export const homeRow = side => side ? 0 : 4;

// Cell at local offset (forward f, right r) from `cell`, for `side`; -1 if off the board.
export function off(cell, side, f, r) {
  const k = side ? 1 : -1;
  const R = (cell / 5 | 0) + f * k, C = cell % 5 - r * k;
  return R < 0 || R > 4 || C < 0 || C > 4 ? -1 : R * 5 + C;
}

// Occupancy, locks and protection for the whole board.
export function analyze(s) {
  const top = Array(25).fill(-1), bot = Array(25).fill(-1);
  for (let i = 0; i < N; i++) if (s.pos[i] >= 0) (s.cov[i] ? bot : top)[s.pos[i]] = i;
  const locked = Array(N).fill(false), still = Array(N).fill(false), by = Array(N).fill(-1);
  for (let c = 0; c < 25; c++) if (bot[c] >= 0) {
    still[bot[c]] = true;
    if (s.side[top[c]] !== s.side[bot[c]]) { locked[bot[c]] = true; by[bot[c]] = top[c]; }
  }
  const L = ID.LABYRINTH, V = ID.VAMPIRE;
  const on = i => s.pos[i] >= 0 && !s.cov[i];
  let labOn = on(L), vamOn = on(V);
  const labCells = labOn ? [off(s.pos[L], s.side[L], 1, -1), off(s.pos[L], s.side[L], 1, 1)] : [];
  const vamCell = vamOn ? off(s.pos[V], s.side[V], 1, 0) : -1;
  if (labOn && vamOn && s.side[L] !== s.side[V]) {     // a locked locker cannot use its own ability
    if (labCells.includes(s.pos[V])) vamOn = false; else if (vamCell === s.pos[L]) labOn = false;
  }
  const lock = (cell, src) => {
    if (cell < 0) return;
    for (const i of [top[cell], bot[cell]]) if (i >= 0 && s.side[i] !== s.side[src]) { locked[i] = still[i] = true; if (by[i] < 0) by[i] = src; }
  };
  if (labOn) labCells.forEach(c => lock(c, L));
  if (vamOn) lock(vamCell, V);
  const prot = [Array(25).fill(false), Array(25).fill(false)];
  const G = ID.GUARDIAN, W = ID.WARDEN;
  if (on(G) && !still[G]) for (const r of [-1, 1]) { const c = off(s.pos[G], s.side[G], 0, r); if (c >= 0) prot[s.side[G]][c] = true; }
  if (on(W) && !still[W]) { const c = off(s.pos[W], s.side[W], 1, 0); if (c >= 0) prot[s.side[W]][c] = true; }
  return { top, bot, locked, still, by, prot };
}
export const canCapture = (s, a, cell, side) => { const t = a.top[cell]; return t >= 0 && s.side[t] !== side && !a.prot[s.side[t]][cell]; };

// Landing options of a card's movement diagram (ignores whether it is locked).
export function moveOptions(s, a, id) {
  const C = CARDS[id], side = s.side[id], from = s.pos[id], out = [];
  const rev = id === ID.REVENANT;
  for (const d of C.dirs) {
    let c1 = off(from, side, d.f, d.r);
    if (c1 < 0 && C.wrap && d.f === 0) c1 = (from / 5 | 0) * 5 + (from % 5 === 0 ? 4 : 0);
    if (c1 < 0) continue;
    const t1 = d.t[0], occ = a.top[c1] >= 0, hit = occ && t1 !== 'p' && !rev && canCapture(s, a, c1, side);
    if (!occ || rev) out.push({ to: c1, cap: -1, via: -1 });
    else if (hit) out.push({ to: c1, cap: c1, via: -1 });
    if (d.t.length < 2) continue;
    const c2 = off(c1, side, d.f, d.r);
    if (c2 < 0) continue;
    const t2 = d.t[1], occ2 = a.top[c2] >= 0;
    const pass = !occ || t1 === 'j';
    if (!occ2) {
      if (pass) out.push({ to: c2, cap: -1, via: c1 });
      if (hit) out.push({ to: c2, cap: c1, via: c1 });       // capture on the first step, then the optional second
    } else if (pass && t2 !== 'p' && canCapture(s, a, c2, side)) out.push({ to: c2, cap: c2, via: c1 });
  }
  return out;
}
export function rangedTargets(s, a, id, from = s.pos[id]) {
  const R = CARDS[id].ranged, out = [];
  if (R) for (const [f, r] of R) { const c = off(from, s.side[id], f, r); if (c >= 0 && canCapture(s, a, c, s.side[id])) out.push(c); }
  return out;
}
export function genMoves(s, a, id, out = []) {
  if (a.still[id]) return out;
  for (const o of moveOptions(s, a, id)) {
    out.push({ t: 'M', id, ...o, shoot: -1 });
    if (CARDS[id].ranged && o.cap < 0) {
      const n = clone(s); relocate(n, id, o.to);
      const b = analyze(n);
      // A move that ends in an enemy lock ends the turn there: a locked card may not use its ranged capture.
      if (!b.still[id]) for (const c of rangedTargets(n, b, id)) out.push({ t: 'M', id, ...o, shoot: c });
    }
  }
  for (const c of rangedTargets(s, a, id)) out.push({ t: 'M', id, to: s.pos[id], cap: -1, via: -1, shoot: c });
  return out;
}
// One-space moves granted by another card. `fight`: may capture (Command, Inspire); otherwise empty spaces only.
export function shiftOptions(s, a, id, fight, dirs = EIGHT) {
  const out = [];
  for (const [f, r] of dirs) {
    const c = off(s.pos[id], s.side[id], f, r);
    if (c < 0) continue;
    if (a.top[c] < 0) out.push({ to: c, cap: -1 });
    else if (fight && id === ID.REVENANT) out.push({ to: c, cap: -1 });
    else if (fight && id !== ID.ASSASSIN && canCapture(s, a, c, s.side[id])) out.push({ to: c, cap: c });
  }
  return out;
}
const at = (a, c) => c < 0 ? [] : [a.top[c], a.bot[c]].filter(i => i >= 0);
export const promoteCells = side => [0, 2, 4].map(c => (side ? 1 : 3) * 5 + c);
export const handOf = (s, side) => { const o = []; for (let i = 0; i < N; i++) if (s.pos[i] === HAND && s.side[i] === side) o.push(i); return o; };
export const boardOf = (s, side) => { const o = []; for (let i = 0; i < N; i++) if (s.pos[i] >= 0 && s.side[i] === side) o.push(i); return o; };

export function genAbility(s, a, id, out = []) {
  if (a.still[id]) return out;
  const side = s.side[id], p = s.pos[id], cell = (f, r) => off(p, side, f, r);
  const A = (ab, x) => out.push({ t: 'A', id, ab, target: -1, to: -1, cap: -1, ...x });
  switch (id) {
    case ID.BEACON: for (const to of [cell(-1, -1), cell(-1, 1)]) if (to >= 0 && a.top[to] < 0)
      for (const t of boardOf(s, side)) if (t !== id) A('guide', { target: t, to }); break;
    case ID.DUKE: for (const [f, r] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (const t of at(a, cell(f, r))) if (s.side[t] === side)
      for (const o of shiftOptions(s, a, t, true)) A('command', { target: t, ...o }); break;
    case ID.MARTYR: for (const [f, r] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (const t of at(a, cell(f, r))) if (s.side[t] !== side) A('sacrifice', { target: t }); break;
    case ID.MINSTREL: for (const t of boardOf(s, side)) if (t !== id) for (const o of shiftOptions(s, a, t, true, [[1, 0]])) A('inspire', { target: t, ...o }); break;
    case ID.MONARCH: for (const to of [cell(-1, -1), cell(-1, 1)]) if (to >= 0 && a.top[to] < 0) for (const h of handOf(s, side)) A('honour', { target: h, to }); break;
    case ID.MYSTIC: for (const [f, r] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const t of at(a, cell(f, r))) if (s.side[t] !== side)
      for (const o of shiftOptions(s, a, t, false)) A('whisper', { target: t, ...o }); break;
    case ID.PYRO: { const c = cell(2, 0); if (c >= 0 && canCapture(s, a, c, side)) A('fireball', { target: a.top[c], to: c, cap: c }); break; }
    case ID.STAG: for (const to of promoteCells(side)) if (a.top[to] < 0) for (const h of handOf(s, side)) A('promote', { target: h, to }); break;
  }
  return out;
}
export function genDeploy(s, a, out = []) {
  const side = s.turn, r = homeRow(side) * 5;
  for (const id of handOf(s, side)) for (let c = r; c < r + 5; c++) if (a.top[c] < 0) out.push({ t: 'D', id, to: c });
  return out;
}
export function genRally(s, a) {
  const out = [{ t: 'R', opt: 'skip', id: -1, to: -1 }], side = s.turn;
  if (s.kind === 'vs') for (const id of s.disc) out.push({ t: 'R', opt: 'revive', id, to: -1 });
  const r = homeRow(side) * 5;
  for (const id of handOf(s, side)) for (let c = r; c < r + 5; c++) if (a.top[c] < 0) out.push({ t: 'R', opt: 'deploy', id, to: c });
  for (const id of boardOf(s, side)) if (id !== s.pend) for (const o of shiftOptions(s, a, id, false)) out.push({ t: 'R', opt: 'direct', id, to: o.to });
  return out;
}
export function gen(s, a = analyze(s)) {
  if (s.over) return [];
  if (s.pend >= 0) return genRally(s, a);
  const out = genDeploy(s, a);
  for (const id of boardOf(s, s.turn)) { genMoves(s, a, id, out); if (CARDS[id].ability) genAbility(s, a, id, out); }
  return out;
}

// ---- effects ----
export function relocate(s, id, to) {
  if (s.cov[id]) s.cov[id] = 0;
  else for (let i = 0; i < N; i++) if (i !== id && s.pos[i] === s.pos[id] && s.pos[id] >= 0) s.cov[i] = 0;
  for (let i = 0; i < N; i++) if (i !== id && s.pos[i] === to) s.cov[i] = 1;
  s.pos[id] = to;
}
export function captureCell(s, cell, ev, by, how) {
  const ids = [];
  for (let i = 0; i < N; i++) if (s.pos[i] === cell) ids.push(i);
  ids.sort((x, y) => s.cov[x] - s.cov[y]);
  for (const i of ids) { s.pos[i] = DISC; s.cov[i] = 0; s.disc.push(i); ev && ev.push({ e: 'capture', id: i, cell, by, how }); }
}
// Applies an action's effect without ending the turn. Returns the card that should rally, or -1.
export function applyCore(s, a, ev) {
  const E = x => ev && ev.push(x);
  const shift = (id, to, via, cap) => {
    const from = s.pos[id], caps = [];
    if (cap >= 0) captureCell(s, cap, caps, id, 'move');
    E({ e: 'move', id, from, to, via, cap, caps });
    relocate(s, id, to);
    return from;
  };
  if (a.t === 'D') { s.pos[a.id] = a.to; s.dep[s.side[a.id]] = 1; E({ e: 'deploy', id: a.id, to: a.to }); return -1; }
  if (a.t === 'M') {
    const from = a.to !== s.pos[a.id] ? shift(a.id, a.to, a.via, a.cap) : a.to;
    if (a.shoot >= 0) { E({ e: 'shoot', id: a.id, cell: a.shoot }); captureCell(s, a.shoot, ev, a.id, 'shoot'); }
    return a.to === CROWN && from !== CROWN ? a.id : -1;
  }
  if (a.t === 'A') {
    E({ e: 'ability', id: a.id, ab: a.ab, target: a.target, to: a.to });
    switch (a.ab) {
      case 'guide': case 'command': case 'inspire': case 'whisper':
        shift(a.target, a.to, -1, a.cap);
        return a.to === CROWN && a.ab !== 'whisper' ? a.target : -1;
      case 'sacrifice': {
        // Last Stand: the Martyr flips before it is discarded, so it scores only for the player.
        const old = s.pos[a.id];
        if (s.kind === 'solo') s.side[a.id] ^= 1;
        for (let i = 0; i < N; i++) if (i !== a.id && s.pos[i] === old) s.cov[i] = 0;
        s.pos[a.id] = DISC; s.cov[a.id] = 0; s.disc.push(a.id);
        E({ e: 'sacrifice', id: a.id });
        s.side[a.target] ^= 1; s.dep[s.side[a.target]] = 1;
        E({ e: 'flip', id: a.target });
        return -1;
      }
      case 'fireball': captureCell(s, a.to, ev, a.id, 'fireball'); return -1;
      case 'honour': case 'promote': s.pos[a.target] = a.to; s.dep[s.side[a.target]] = 1; E({ e: 'deploy', id: a.target, to: a.to }); return -1;
    }
  }
  if (a.t === 'R') {
    if (a.opt === 'revive') { s.disc.splice(s.disc.indexOf(a.id), 1); s.pos[a.id] = HAND; s.side[a.id] = s.turn; E({ e: 'revive', id: a.id }); }
    if (a.opt === 'deploy') { s.pos[a.id] = a.to; s.dep[s.side[a.id]] = 1; E({ e: 'deploy', id: a.id, to: a.to }); }
    if (a.opt === 'direct') shift(a.id, a.to, -1, -1);
  }
  return -1;
}
export function alive(s, side, a = analyze(s)) { return boardOf(s, side).filter(i => !a.locked[i]).length; }

export function finish(s) {
  s.ply++;
  const a = analyze(s), me = s.turn;
  if (s.kind === 'vs') {
    for (const o of [1 - me, me]) if (s.dep[o] && !alive(s, o, a)) { s.over = { winner: 1 - o }; break; }
    s.turn = 1 - me; s.left = 1;
  } else {
    soloCheck(s, a);
    if (--s.left <= 0) { s.turn = 1; s.left = 2; }
  }
}
export function apply(s, act, ev) {
  if (act.t === 'P') { s.left = 0; finish(s); return s; }            // end turn / pass
  const wasRally = s.pend >= 0;
  s.pend = -1;
  const r = applyCore(s, act, ev);
  if (r >= 0 && !wasRally) {
    s.pend = r;
    ev && ev.push({ e: 'rally', id: r });
    if (s.kind === 'solo') soloCheck(s);
    if (!s.over && genRally(s, analyze(s)).length > 1) return s;
    s.pend = -1;
  }
  finish(s);
  return s;
}

// ---- Last Stand scoring ----
export function soloScore(s, a = analyze(s)) {
  return s.disc.filter(i => s.side[i] === 1).length + boardOf(s, 1).filter(i => a.locked[i]).length;
}
export function soloCheck(s, a = analyze(s)) {
  if (s.over) return;
  const score = soloScore(s, a);
  if (!s.deck.length && !alive(s, 1, a)) s.over = { winner: 0, score };
  else if (s.dep[0] && !boardOf(s, 0).length) s.over = { winner: 1, score };
}
