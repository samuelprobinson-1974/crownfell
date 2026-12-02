// Last Stand: the automated White side.
import { CARDS, ID, SOLO, N } from './cards.js';
import { analyze, genMoves, genAbility, shiftOptions, applyCore, clone, boardOf, off, canCapture, promoteCells, soloCheck, soloScore, gen, CROWN } from './engine.js';

const bearing = (from, to) => {
  const dr = (to / 5 | 0) - (from / 5 | 0), dc = to % 5 - from % 5;
  return (Math.atan2(dc, -dr) * 180 / Math.PI + 360) % 360;
};
const dist = (a, b) => Math.max(Math.abs((a / 5 | 0) - (b / 5 | 0)), Math.abs(a % 5 - b % 5));
// Priority arrow: rotate from the primary direction until it meets a target; nearest first on a tie.
export function pick(list, cellOf, from, arrow) {
  let best = null, bk = Infinity;
  for (const x of list) {
    const c = cellOf(x);
    let d = 0;
    if (c !== from) { const b = bearing(from, c); d = arrow.cw ? b - arrow.bearing : arrow.bearing - b; d = (Math.round(d * 1e6) / 1e6 + 720) % 360; }
    const k = d * 100 + dist(from, c);
    if (k < bk) { bk = k; best = x; }
  }
  return best;
}
const best = (list, f) => { let m = -Infinity; for (const x of list) m = Math.max(m, f(x)); return list.filter(x => f(x) === m); };
const prefer = (list, f) => { const g = list.filter(f); return g.length ? g : list; };

const homeOpen = a => [0, 1, 2, 3, 4].some(c => a.top[c] < 0);
export function deployNext(s, ev) {
  const a = analyze(s);
  if (!s.deck.length || !homeOpen(a)) return false;
  let c = s.deckCol;
  while (a.top[c] >= 0) c = (c + 1) % 5;
  const id = s.deck.shift();
  s.pos[id] = c; s.dep[1] = 1; s.deckCol = (c + 1) % 5;
  ev.push({ e: 'deploy', id, to: c });
  return true;
}
function after(s, act) { const n = clone(s); applyCore(n, act, null); return n; }
const protCount = (s, id) => {
  const a = analyze(s); if (a.still[id] || s.pos[id] < 0) return 0;
  const cells = id === ID.GUARDIAN ? [off(s.pos[id], 1, 0, -1), off(s.pos[id], 1, 0, 1)] : [off(s.pos[id], 1, 1, 0)];
  return cells.filter(c => c >= 0 && a.top[c] >= 0 && s.side[a.top[c]] === 1).length;
};
const lockCount = (s, id) => { const a = analyze(s); let n = 0; for (let i = 0; i < N; i++) if (s.side[i] === 0 && a.locked[i] && a.by[i] === id) n++; return n; };
const isProt = (s, id) => analyze(s).prot[1][s.pos[id]];
const isProtector = id => id === ID.GUARDIAN || id === ID.WARDEN;
const isLocker = id => id === ID.LABYRINTH || id === ID.VAMPIRE || id === ID.REVENANT;

// Movement actions for a white card: it stops where it captures, and the Revenant only covers a white card if that lets it capture.
function movesOf(s, a, id) {
  return genMoves(s, a, id).filter(m => {
    if (m.cap >= 0 && m.cap !== m.to) return false;
    if (id === ID.REVENANT && m.to !== s.pos[id] && a.top[m.to] >= 0 && s.side[a.top[m.to]] === 1) return m.shoot >= 0;
    return true;
  });
}
const under = (s, a, id) => id === ID.REVENANT && a.bot[s.pos[id]] >= 0 ? a.bot[s.pos[id]] : -1;
const coverMoves = (s, a, id, ms) => ms.filter(m => m.to !== s.pos[id] && a.top[m.to] >= 0 && s.side[a.top[m.to]] === 0);
function pickCover(list, p, arrow) {
  list = prefer(list, m => m.shoot >= 0);
  const to = pick(list, m => m.to, p, arrow).to;
  return pick(list.filter(m => m.to === to), m => m.shoot < 0 ? to : m.shoot, to, arrow);
}

function tryCapture(s, a, id, arrow) {
  if (a.still[id]) return null;
  const p = s.pos[id], ms = movesOf(s, a, id);
  if (id === ID.PYRO) { const f = genAbility(s, a, id)[0]; if (f) return f; }
  const lockers = new Set(); for (let i = 0; i < N; i++) if (a.locked[i] && s.side[i] === 1 && a.by[i] >= 0) lockers.add(s.pos[a.by[i]]);
  const shots = ms.filter(m => m.shoot >= 0);
  const pickShot = list => {
    if (!list.length) return null;
    list = prefer(list, m => lockers.has(m.shoot));
    const stay = list.filter(m => m.to === p);
    if (stay.length) return pick(stay, m => m.shoot, p, arrow);
    const to = pick(list, m => m.to, p, arrow).to;
    return pick(list.filter(m => m.to === to), m => m.shoot, to, arrow);
  };
  if (id === ID.REVENANT) {
    const u = under(s, a, id);
    if (!(u >= 0 && s.side[u] === 0)) { const cov = coverMoves(s, a, id, ms); if (cov.length) return pickCover(cov, p, arrow); }
    return pickShot(shots);
  }
  if (CARDS[id].ranged) return pickShot(shots);
  const caps = prefer(ms.filter(m => m.cap >= 0), m => lockers.has(m.cap));
  return pick(caps, m => m.to, p, arrow);
}
// Cards the final-desperation passive move could target once `id` has reached the crown.
const desperate = (s, id) => {
  const a = analyze(s), others = boardOf(s, 1).filter(i => i !== id);
  const pool = others.length ? others : [id];
  return prefer(pool.filter(i => shiftOptions(s, a, i, false).length), i => a.locked[i]);
};
function tryRally(s, a, id, arrow) {
  if (a.still[id] || s.pos[id] === CROWN) return null;
  const ms = movesOf(s, a, id).filter(m => m.to === CROWN && m.shoot < 0);
  if (!ms.length) return null;
  if (s.deck.length ? !homeOpen(analyze(after(s, ms[0]))) : !desperate(after(s, ms[0]), id).length) return null;
  return pick(ms, m => m.to, s.pos[id], arrow);
}
// Choose where a card moved by another card (or by desperation) ends up.
function pickShift(s, id, opts, arrow, mk) {
  if (isProtector(id)) opts = best(opts, o => protCount(after(s, mk(o)), id));
  if (analyze(s).locked[id]) opts = prefer(opts, o => !analyze(after(s, mk(o))).locked[id]);
  return pick(opts, o => o.to, s.pos[id], arrow);
}
function tryAbility(s, a, id, arrow) {
  if (a.still[id] || !CARDS[id].ability) return null;
  const p = s.pos[id], acts = genAbility(s, a, id);
  const lockedFirst = l => prefer(l, x => a.locked[x.target]);
  switch (id) {
    case ID.BEACON: {
      if (!acts.length) return null;
      const to = pick(acts, x => x.to, p, arrow).to;
      return pick(lockedFirst(acts.filter(x => x.to === to)), x => s.pos[x.target], p, arrow);
    }
    case ID.DUKE: case ID.MYSTIC: {
      if (!acts.length) return null;
      const t = pick(id === ID.DUKE ? lockedFirst(acts) : acts, x => s.pos[x.target], p, arrow).target;
      const o = acts.filter(x => x.target === t);
      return id === ID.DUKE ? pickShift(s, t, o, arrow, x => x) : pick(o, x => x.to, s.pos[t], arrow);
    }
    case ID.MARTYR: return pick(acts, x => s.pos[x.target], p, arrow);
    case ID.MINSTREL: {
      const caps = acts.filter(x => x.cap >= 0);
      return pick(caps.length ? caps : lockedFirst(acts), x => s.pos[x.target], p, arrow);
    }
    case ID.PYRO: return acts[0] || null;
    case ID.MONARCH: case ID.STAG: {
      if (!s.deck.length) return null;
      const cells = (id === ID.STAG ? promoteCells(1) : [off(p, 1, -1, -1), off(p, 1, -1, 1)]).filter(c => c >= 0 && a.top[c] < 0);
      if (!cells.length) return null;
      return { t: 'A', id, ab: id === ID.STAG ? 'promote' : 'honour', target: s.deck[0], to: pick(cells, c => c, p, arrow), cap: -1, deck: true };
    }
  }
  return null;
}
function tryMove(s, a, id, arrow) {
  if (a.still[id]) return null;
  const p = s.pos[id];
  let ms = movesOf(s, a, id).filter(m => m.to !== p);
  if (id === ID.REVENANT) {
    const u = under(s, a, id);
    if (u >= 0 && s.side[u] === 0) return 'skip';
    const cov = coverMoves(s, a, id, ms);
    if (cov.length) return pickCover(cov, p, arrow);
  }
  if (isProt(s, id)) ms = ms.filter(m => isProt(after(s, m), id));
  const now = isLocker(id) && id !== ID.REVENANT ? lockCount(s, id) : 0;
  if (!ms.length) return now ? 'skip' : null;
  if (isProtector(id)) {
    const held = protCount(s, id); ms = best(ms, m => protCount(after(s, m), id));
    if (protCount(after(s, ms[0]), id) < held) return null;
  }
  if (isLocker(id) && id !== ID.REVENANT) {
    ms = best(ms, m => lockCount(after(s, m), id));
    if (now > 0 && lockCount(after(s, ms[0]), id) < now) return 'skip';
  }
  if (id === ID.PYRO) ms = prefer(ms, m => { const n = after(s, m), c = off(n.pos[id], 1, 2, 0); return c >= 0 && canCapture(n, analyze(n), c, 1); });
  if (CARDS[id].ranged) ms = prefer(ms, m => m.shoot >= 0);
  ms = prefer(ms, m => !analyze(after(s, m)).locked[id]);
  // "Always move as far as it can": drop a one-step landing when the two-step in that direction is available.
  ms = ms.filter(m => m.via >= 0 || m.cap >= 0 || !ms.some(o => o.via === m.to));
  const to = pick(ms, m => m.to, p, arrow).to;
  return pick(ms.filter(m => m.to === to), m => m.shoot < 0 ? to : m.shoot, to, arrow);
}

function rallyEffect(s, id, arrow, ev) {
  ev.push({ e: 'rally', id });
  if (s.deck.length) { deployNext(s, ev); return; }
  const pool = desperate(s, id);
  if (!pool.length) return;
  const t = pick(pool, i => s.pos[i], s.pos[id], arrow);
  const o = pickShift(s, t, shiftOptions(s, analyze(s), t, false), arrow, x => ({ t: 'R', opt: 'direct', id: t, to: x.to }));
  applyCore(s, { t: 'R', opt: 'direct', id: t, to: o.to }, ev);
}

// Next white card to act: row nearest the player first, left to right. `sol.next` holds a card freed by the Revenant.
export function nextEnemy(s, sol) {
  const a = analyze(s);
  if (sol.next >= 0) { const n = sol.next; sol.next = -1; if (s.pos[n] >= 0 && s.side[n] === 1 && !sol.acted.includes(n) && !a.still[n]) return n; }
  for (let r = 4; r >= 0; r--) for (let c = 0; c < 5; c++)
    for (const i of [a.top[r * 5 + c], a.bot[r * 5 + c]]) {
      if (i < 0 || s.side[i] !== 1 || sol.acted.includes(i)) continue;
      if (i === a.bot[r * 5 + c] && !a.locked[i]) continue;       // waits under a white Revenant
      return i;
    }
  return -1;
}
export function newSolo() {
  const order = SOLO.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  return { order, i: 0, acted: [], next: -1 };
}
// Flip the top solo card to the priority pile; the new top of the action pile pairs with it. No reshuffle when it runs out.
function draw(sol) {
  if (sol.i >= sol.order.length - 1) sol.i = 0;
  const arrow = SOLO[sol.order[sol.i++]];
  return { arrow, action: SOLO[sol.order[sol.i]] };
}
export function enemyAct(s, sol, id) {
  const { arrow, action } = draw(sol), ev = [], a = analyze(s);
  sol.acted.push(id);
  if (a.still[id]) return { id, arrow, action, chosen: null, ev, locked: true };
  let chosen = null, act = null;
  const u = under(s, a, id), T = { C: tryCapture, R: tryRally, A: tryAbility, M: tryMove };
  // Sitting on an ally, the Revenant captures again or moves away before anything else.
  const list = u >= 0 && s.side[u] === 1 ? ['C', 'M', 'R'] : [...action.actions];
  for (const k of list) { act = T[k](s, a, id, arrow); if (act) { chosen = k; break; } }
  if (act && act !== 'skip') {
    if (act.deck) { s.deck.shift(); s.deckCol = (s.deckCol + 1) % 5; }
    const from = s.pos[id], r = applyCore(s, act, ev);
    if (r >= 0) rallyEffect(s, r, arrow, ev);
    if (u >= 0 && s.side[u] === 1 && s.pos[id] !== from && s.pos[u] >= 0) sol.next = u;
  }
  soloCheck(s);
  return { id, arrow, action, chosen, skip: act === 'skip', ev };
}
export function endEnemyTurn(s, sol) {
  const ev = [];
  deployNext(s, ev);
  sol.acted = []; sol.next = -1;
  s.turn = 0; s.left = 2; s.pend = -1;
  soloCheck(s);
  if (!s.over) {                                                     // "no legal moves" for either side
    const a = analyze(s), score = soloScore(s, a);
    const whiteStuck = !s.deck.length && !boardOf(s, 1).some(i => genMoves(s, a, i).length || genAbility(s, a, i).length);
    if (whiteStuck || !gen(s, a).length) s.over = { winner: score >= s.total ? 0 : 1, score, stuck: whiteStuck ? 1 : 2 };
  }
  return ev;
}
