// App flow: menus, setup, turn loop and input.
import { CARDS, N, ID, STARTERS } from './cards.js';
import * as E from './engine.js';
import * as Solo from './solo.js';
import { bestAction, draftPick, hash } from './ai.js';
import * as U from './view.js';
import { RULES } from './rules.js';

const { $, wait } = U;
const { HAND, DISC, OUT, DECK, DRAFT, CROWN } = E;
const SIDE = ['Black', 'White'];
const SAVE = 'cf-save', SETUP = 'cf-setup';
const shuffle = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
let G = null;            // current game
let H = null;            // pending human decision
let gameNo = 0;

// ---------- small UI helpers ----------
let toastT;
function toast(t, ms = 1500) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }
const screen = id => ['menu', 'game'].forEach(x => $('#' + x).classList.toggle('on', x === id));
const show = (id, on = true) => $(id).classList.toggle('on', on);
function status(t, sub = '') { $('#status').innerHTML = t + (sub ? `<small>${sub}</small>` : ''); }
function tint(side) { $('#bar').classList.toggle('t0', side === 0); $('#bar').classList.toggle('t1', side === 1); }
function panel(html) { $('#panel').innerHTML = html; return $('#panel'); }
const note = (h, p = '') => panel(`<div class="info"><h3>${h}</h3><p>${p}</p></div>`);
function on(root, fns) { root.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => fns[b.dataset.a] && fns[b.dataset.a](b))); }
function sheet(html, fns = {}, dismiss) {
  const s = $('#sheet'), b = s.firstElementChild;
  b.innerHTML = html; show('#sheet'); on(b, fns);
  s.onclick = e => { if (e.target === s && dismiss) { show('#sheet', false); dismiss(); } };
  return b;
}
const closeSheet = () => show('#sheet', false);
function zoom(id, side = 0, extra = '') {
  const c = CARDS[id], z = $('#zoom');
  z.innerHTML = `<div class="big" style="transform:rotateY(${side * 180}deg)"><img src="assets/cards/${c.key}_b.webp" alt="${c.name}"><img src="assets/cards/${c.key}_w.webp" alt=""></div><p>${extra}<br><small>Tap the card to flip it, or outside to close</small></p>`;
  const big = z.firstElementChild; let r = side * 180;
  big.onclick = e => { e.stopPropagation(); r += 180; big.style.transform = `rotateY(${r}deg)`; };
  z.onclick = () => show('#zoom', false);
  show('#zoom');
}
function page(html, after) {
  const b = $('#page').firstElementChild;
  b.innerHTML = html + '<button class="close">Close</button>'; b.scrollTop = 0; show('#page');
  b.querySelector('.close').onclick = () => show('#page', false);
  after && after(b);
}
const showRules = () => page(RULES);
const showCards = () => page(`<h2>Cards</h2><p>Every card has a Black and a White side with the same rules.</p><div class="pickgrid">${CARDS.map(c => `<button data-id="${c.id}"><img src="assets/cards/${c.key}_b.webp" alt="${c.name}"></button>`).join('')}</div>`,
  b => b.querySelectorAll('[data-id]').forEach(x => { x.onclick = () => zoom(+x.dataset.id); }));
function cardSheet(title, ids, sideOf, pick) {
  sheet(`<h2>${title}</h2><div class="pickgrid">${ids.map(i => `<button data-id="${i}"><img src="assets/cards/${CARDS[i].key}_${sideOf(i) ? 'w' : 'b'}.webp" alt="${CARDS[i].name}"></button>`).join('')}</div><button class="btn" data-a="x">Close</button>`,
    { x: closeSheet }, () => { }).querySelectorAll('[data-id]').forEach(b => { b.onclick = () => { if (pick) { closeSheet(); pick(+b.dataset.id); } else zoom(+b.dataset.id, sideOf(+b.dataset.id)); }; });
}

// ---------- settings and setup ----------
function seg(name, opts, val) { return `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function bindSeg(b, st, onchange) {
  b.querySelectorAll('[data-seg]').forEach(s => s.querySelectorAll('button').forEach(x => x.addEventListener('click', () => {
    st[s.dataset.seg] = x.dataset.v; s.querySelectorAll('button').forEach(y => y.classList.toggle('on', y === x)); onchange && onchange();
  })));
}
function settings(inGame) {
  const st = { speed: String(U.prefs.speed), buzz: U.prefs.buzz ? '1' : '0' };
  const b = sheet(`<h2>${inGame ? 'Paused' : 'Settings'}</h2><h4>Animation speed</h4>${seg('speed', [['0.75', 'Slow'], ['1', 'Normal'], ['1.7', 'Fast'], ['3', 'Very fast']], st.speed)}<h4>Vibration</h4>${seg('buzz', [['1', 'On'], ['0', 'Off']], st.buzz)}
    ${inGame ? '<button class="btn go" data-a="x">Back to game</button><button class="btn" data-a="rules">How to play</button><button class="btn" data-a="again">Restart</button><button class="btn" data-a="quit">Main menu</button>' : '<button class="btn go" data-a="x">Done</button>'}`,
    { x: closeSheet, rules: showRules, again: () => { closeSheet(); start(G.mode, G.cfg); }, quit: () => { closeSheet(); quit(); } }, () => { });
  bindSeg(b, st, () => { U.prefs.speed = +st.speed; U.prefs.buzz = st.buzz === '1'; U.savePrefs(); });
}
const HINT = {
  pass: 'The board turns to face whoever is playing.', table: 'Lay the phone flat between you. Controls turn to face each player.',
  easy: 'Looks one move ahead and makes mistakes.', normal: 'Plans a few moves ahead.', hard: 'Searches deeply before every move.',
  A: 'Angel, Beacon, Guardian and Stag.', B: 'Harbinger, Monarch, Pyro and Vampire.', random: 'Four cards at random against thirteen.', draft: 'Draft four from eight. The priority arrow takes one after each pick.', hard3: 'Three cards at random against fourteen.',
};
function setup(mode) {
  const saved = JSON.parse(localStorage.getItem(SETUP) || '{}')[mode] || {};
  const st = { deal: 'draft', seat: 'pass', level: 'normal', colour: 'flip', team: 'A', ...saved };
  const T = { h2h: 'Head to Head', cpu: 'CPU Opponent', solo: 'Last Stand' }[mode];
  const deal = `<h4>Teams</h4>${seg('deal', [['draft', 'Draft'], ['random', 'Random deal']], st.deal)}`;
  const body = mode === 'h2h' ? `<h4>Seating</h4>${seg('seat', [['pass', 'Pass the phone'], ['table', 'Tabletop']], st.seat)}<p class="hint" data-h="seat"></p>${deal}`
    : mode === 'cpu' ? `<h4>Difficulty</h4>${seg('level', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], st.level)}<p class="hint" data-h="level"></p><h4>Your colour</h4>${seg('colour', [['flip', 'Flick the crown'], ['0', 'Black'], ['1', 'White']], st.colour)}${deal}`
      : `<h4>Your team</h4>${seg('team', [['A', 'Starter A'], ['B', 'Starter B'], ['random', 'Random'], ['draft', 'Draft'], ['hard3', 'Hard mode']], st.team)}<p class="hint" data-h="team"></p>`;
  const b = sheet(`<h2>${T}</h2>${body}<button class="btn go" data-a="go">Start</button><button class="btn" data-a="x">Cancel</button>`, {
    x: closeSheet, go: () => { closeSheet(); localStorage.setItem(SETUP, JSON.stringify({ ...JSON.parse(localStorage.getItem(SETUP) || '{}'), [mode]: st })); start(mode, { ...st }); },
  }, () => { });
  const hints = () => b.querySelectorAll('[data-h]').forEach(h => { h.textContent = HINT[st[h.dataset.h]]; });
  bindSeg(b, st, hints); hints();
}

// ---------- game start ----------
const human = side => G.mode === 'h2h' || (G.mode === 'cpu' ? side === G.me : side === 0);
const live = no => G && G.no === no;
function quit() {
  G = null; H = null; gameNo++; $('#app').classList.remove('turned'); ['#result', '#coin', '#zoom'].forEach(x => show(x, false));
  $('#fx').innerHTML = ''; U.marks({}); U.setClass('sel', []); U.setClass('can', []); U.setClass('act', []); U.setClass('pick', []);
  screen('menu'); refreshMenu();
}
function refreshMenu() {
  const s = load(); $('#mResume').hidden = !s;
  if (s) $('#resumeInfo').textContent = { h2h: 'Head to Head', cpu: 'CPU Opponent', solo: 'Last Stand' }[s.mode];
}
function load() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s && s.s && !s.s.over ? s : null; } catch (e) { return null; } }
function save() { const { mode, cfg, s, sol, me, hist } = G; localStorage.setItem(SAVE, JSON.stringify({ mode, cfg, s, sol, me, hist })); }
function boot(mode, cfg) {
  H = null; show('#result', false); $('#fx').innerHTML = ''; U.marks({}); ['sel', 'can', 'act', 'pick'].forEach(c => U.setClass(c, []));
  G = { no: ++gameNo, mode, cfg, s: E.newState(mode === 'solo' ? 'solo' : 'vs'), sol: null, me: 0, hist: [] };
  U.view.slots = null; $('#app').classList.remove('turned');
  screen('game'); status(''); note('', '');
  return G.no;
}
async function face(side, ms = 700) {                // orient the table for the player about to act
  if (G.mode !== 'h2h') return;
  if (G.cfg.seat === 'table') { $('#app').classList.toggle('turned', side === 1); U.setView(side, 0); return; }
  if (U.view.side !== side) { U.setView(side, ms); await wait(ms); }
}
async function start(mode, cfg) {
  const no = boot(mode, cfg), s = G.s;
  U.view.V = null; U.setView(0, 0); U.sync(s, 0);
  try { await (mode === 'solo' ? startSolo(no) : startVs(no)); } catch (e) { if (e !== 'gone') throw e; }
}
async function resume() {
  const d = load(); if (!d) return;
  const no = boot(d.mode, d.cfg);
  Object.assign(G, { s: d.s, sol: d.sol, me: d.me, hist: d.hist || [] });
  U.view.V = null; U.setView(G.mode === 'cpu' ? G.me : 0, 0); U.sync(G.s, 0);
  U.view.V.handOrder = [];
  for (let i = 0; i < N; i++) if (G.s.pos[i] === HAND) U.view.V.handOrder.push(i);
  U.layout(0);
  if (G.mode === 'h2h') await face(G.s.turn, 0);
  loop(no);
}
async function coin(side, text, sub) {
  const c = $('#coin');
  c.classList.remove('done');
  c.innerHTML = `<div class="c3"><img src="assets/cards/crown_b.webp" alt=""><img src="assets/cards/crown_w.webp" alt=""></div><p>${text}<small>${sub}</small></p>`;
  show('#coin');
  const turns = 1440 + side * 180;
  await c.firstElementChild.animate([
    { transform: 'translateY(38vh) rotateX(0) rotateY(0)', easing: 'cubic-bezier(.1,.6,.4,1)' },
    { transform: `translateY(-26vh) rotateX(720deg) rotateY(${turns / 2}deg) scale(1.15)`, offset: .48, easing: 'cubic-bezier(.6,0,.9,.4)' },
    { transform: `translateY(0) rotateX(1080deg) rotateY(${turns}deg)`, offset: .86, easing: 'ease-out' },
    { transform: `translateY(-14px) rotateX(1080deg) rotateY(${turns}deg)`, offset: .93 },
    { transform: `translateY(0) rotateX(1080deg) rotateY(${turns}deg)` },
  ], { duration: 1900 / U.prefs.speed, fill: 'forwards' }).finished;
  c.classList.add('done');
  await new Promise(r => { const t = setTimeout(r, 2000 / U.prefs.speed); c.onclick = () => { clearTimeout(t); r(); }; });
  show('#coin', false);
}
async function startVs(no) {
  const { cfg, s } = G;
  const black = { pass: 'Player 1 is Black', table: 'Player 1 is Black' }, flip = Math.random() * 2 | 0;
  if (G.mode === 'cpu') {
    G.me = cfg.colour === 'flip' ? flip : +cfg.colour;
    await coin(G.me, `You are ${SIDE[G.me]}`, G.me ? 'You start the draft.' : 'You get the first turn.');
  } else await coin(flip, flip ? 'Player 1 is White' : black[cfg.seat], 'White starts the draft. Black gets the first turn.');
  if (!live(no)) return;
  if (G.mode === 'cpu') U.setView(G.me, 0);
  const ids = shuffle([...Array(N).keys()]).slice(0, 8);
  if (cfg.deal === 'random') {
    ids.forEach((i, k) => { s.pos[i] = HAND; s.side[i] = k % 2; });
    U.sync(s, 0); await U.dealIn(ids);
  } else {
    ids.forEach((i, k) => { s.pos[i] = DRAFT; U.view.V.slotOf[i] = k; });
    status('Draft'); note('Draft', 'Eight cards are dealt. White picks first.');
    U.sync(s, 0); await U.dealIn(ids);
    for (let k = 0; k < 8; k++) {
      if (!live(no)) return;
      const side = 1 - k % 2, pool = ids.filter(i => s.pos[i] === DRAFT);
      tint(side); await face(side, 500); if (!live(no)) return;
      let pick;
      if (k === 7) { pick = pool[0]; await wait(350); }
      else if (human(side)) { status(G.mode === 'cpu' ? 'Your pick' : `${SIDE[side]} picks`, `${(k / 2 | 0) + 1} of 4`); pick = await draftHuman(pool, no); }
      else { status('CPU picks', `${(k / 2 | 0) + 1} of 4`); note('CPU is choosing', ''); await wait(700); pick = draftPick(pool, cfg.level); }
      if (!live(no)) return;
      s.pos[pick] = HAND; s.side[pick] = side; U.setClass('sel', []);
      U.sync(s, 560); await wait(560);
    }
  }
  if (live(no)) { s.turn = 0; await loop(no); }
}
function draftHuman(pool, no) {
  return new Promise(res => {
    const prompt = () => note('Choose a card', 'Tap a card to read it, then draft it.');
    prompt(); U.setClass('can', pool);
    H = {
      no, draft: pool, sel: -1, tap(id) {
        if (!pool.includes(id)) return;
        H.sel = id; U.setClass('sel', [id]);
        const p = panel(cardInfo(id) + '<div class="acts"><button class="btn go" data-a="ok">Draft</button><button class="btn" data-a="z">View</button></div>');
        on(p, { z: () => zoom(id, 0, info(id)), ok: () => { H = null; U.setClass('can', []); U.setClass('sel', []); note('', ''); res(id); } });
      },
    };
  });
}
async function startSolo(no) {
  const { cfg, s } = G;
  const all = shuffle([...Array(N).keys()]);
  G.sol = Solo.newSolo();
  let team;
  if (STARTERS[cfg.team]) team = STARTERS[cfg.team].map(k => ID[k]);
  else if (cfg.team === 'draft') {
    const ids = all.slice(0, 8); team = [];
    U.view.slots = 'ring';
    ids.forEach((i, k) => { s.pos[i] = DRAFT; U.view.V.slotOf[i] = k; });
    status('Draft'); tint(0); U.sync(s, 0); await U.dealIn(ids);
    const deck = shuffle([...Array(18).keys()]);
    while (team.length < 4) {
      if (!live(no)) return;
      status('Your pick', `${team.length + 1} of 4`);
      const p = await draftHuman(ids.filter(i => s.pos[i] === DRAFT), no);
      if (!live(no)) return;
      s.pos[p] = HAND; team.push(p); U.sync(s, 520); await wait(520);
      const arrow = (await import('./cards.js')).SOLO[deck.pop()];
      note('Priority arrow', 'The card it points to goes back to the enemy.');
      const shown = U.soloArrowCard(arrow.n); await wait(850); if (!live(no)) return;
      for (let t = 0; t < 8; t++) {
        const slot = (arrow.bearing / 45 + (arrow.cw ? t : 8 - t)) % 8, hit = ids.find(i => s.pos[i] === DRAFT && U.view.V.slotOf[i] === slot);
        if (hit !== undefined) { s.pos[hit] = OUT; break; }
      }
      U.sync(s, 450); await shown;
    }
    U.view.slots = null;
  } else team = all.slice(0, cfg.team === 'hard3' ? 3 : 4);
  if (!live(no)) return;
  team.forEach(i => { s.pos[i] = HAND; s.side[i] = 0; });
  s.deck = shuffle(all.filter(i => !team.includes(i))); s.total = s.deck.length;
  s.deck.forEach(i => { s.pos[i] = DECK; s.side[i] = 1; });
  status('Last Stand'); tint(1); note('The invaders gather', `Capture or lock all ${s.total} enemy cards.`);
  U.sync(s, 0); U.layout(0); await U.dealIn(team); await wait(250);
  for (let c = 0; c < 3; c++) { if (!live(no)) return; const id = s.deck.shift(); s.pos[id] = c; s.dep[1] = 1; await U.play([{ e: 'deploy', id, to: c }], s, () => live(no)); }
  s.turn = 1; s.left = 2;
  await loop(no);
}

// ---------- turn loop ----------
async function loop(no) {
  while (live(no)) {
    const s = G.s;
    if (s.over) return finishGame(no);
    if (G.mode === 'solo' && s.turn === 1) { await enemyTurn(no); continue; }
    tint(s.turn);
    if (s.pend < 0) await face(s.turn);
    if (!live(no)) return;
    const acts = E.gen(s);
    if (!acts.length) { toast(`${SIDE[s.turn]} has no legal move and passes`); await wait(1200); if (!live(no)) return; E.apply(s, { t: 'P' }); continue; }
    let act;
    if (human(s.turn)) { save(); act = await ask(acts, no); } else act = await cpu(no);
    if (!live(no)) return;
    H = null; clearUI();
    G.hist.push(hash(s)); if (G.hist.length > 16) G.hist.shift();
    const ev = []; E.apply(s, act, ev);
    note('', '');
    await U.play(ev, s, () => live(no));
  }
}
let worker, wq = 0;
try { worker = new Worker('js/aiworker.js', { type: 'module' }); worker.onerror = () => { worker = null; }; } catch (e) { worker = null; }
async function cpu(no) {
  status('CPU is thinking'); note('CPU is thinking', '');
  const t0 = performance.now(), s = G.s, lvl = G.cfg.level;
  let act;
  if (worker) {
    const n = ++wq;
    act = await new Promise(res => {
      const done = a => { clearTimeout(t); if (worker) worker.removeEventListener('message', h); res(a); };
      const h = e => { if (e.data.n === n) done(e.data.act); };
      const t = setTimeout(() => done(null), 8000);
      worker.addEventListener('message', h);
      worker.postMessage({ n, s, level: lvl, hist: G.hist });
    });
  }
  if (!act && live(no)) act = bestAction(s, lvl, G.hist, 700);
  const left = 650 / U.prefs.speed - (performance.now() - t0);
  if (left > 0) await new Promise(r => setTimeout(r, left));
  return act;
}

// ---------- Last Stand enemy turn ----------
const ANAME = { C: 'Capture', R: 'Rally', A: 'Ability', M: 'Move' };
async function enemyTurn(no) {
  const { s, sol } = G;
  status('Enemy turn', score()); tint(1);
  let id;
  while (live(no) && !s.over && (id = Solo.nextEnemy(s, sol)) >= 0) {
    const r = Solo.enemyAct(s, sol, id);
    U.setClass('act', [id]);
    let seen = false;
    const list = [...r.action.actions].map(k => {
      const c = r.locked ? 'un' : k === r.chosen ? 'yes' : seen ? 'un' : r.chosen === null || r.action.actions.indexOf(k) < r.action.actions.indexOf(r.chosen) ? 'no' : 'un';
      if (k === r.chosen) seen = true;
      return `<span class="${c}">${ANAME[k]}</span>`;
    }).join('');
    const why = r.locked ? 'Locked' : r.skip ? 'Holds its lock' : r.chosen ? ANAME[r.chosen] : 'Cannot act';
    panel(`<div class="sturn"><div class="sc"><img src="assets/solo/a${r.action.n}.webp" alt=""></div><div class="list">${list}</div><div class="who">${CARDS[id].name}<small>${why}</small></div><div class="sc"><img src="assets/solo/p${r.arrow.n}.webp" alt="" style="animation-delay:.1s"></div></div>`);
    if (!r.locked) U.arrowOn(id, r.arrow);
    await wait(r.locked ? 600 : 950);
    if (!live(no)) return;
    await U.play(r.ev, s, () => live(no));
    if (!live(no)) return;
    U.setClass('act', []); status('Enemy turn', score());
    await wait(120);
  }
  U.setClass('act', []);
  if (!live(no)) return;
  if (!s.over) {
    const ev = Solo.endEnemyTurn(s, sol);
    if (ev.length) note('Reinforcements', 'The enemy deploys a card.');
    await U.play(ev, s, () => live(no));
    if (live(no) && !s.over) toast('Your turn: two actions');
  }
}
const score = () => `${E.soloScore(G.s)}/${G.s.total}`;

// ---------- human input ----------
const info = id => `<b>${CARDS[id].name}</b><br>${CARDS[id].ability ? `<b>${CARDS[id].ability}:</b> ` : ''}${CARDS[id].text}`;
function cardInfo(id) {
  const c = CARDS[id], s = G.s, a = E.analyze(s), onB = s.pos[id] >= 0;
  const tags = onB ? (a.locked[id] ? '<span class="tag lock">Locked</span>' : '') + (!s.cov[id] && a.prot[s.side[id]][s.pos[id]] ? '<span class="tag sh">Protected</span>' : '') : '';
  return `<div class="info"><h3>${c.name}${tags}</h3><p class="${c.text.length > 88 ? 'long' : ''}">${c.ability ? `<b>${c.ability}:</b> ` : ''}${c.text}</p></div>`;
}
// The taps that make up an action, after its card and kind have been chosen.
function stepsOf(a) {
  const cell = (v, tag, label = '') => ({ k: 'cell', v, tag, label, key: `c${v}${tag}${label}` });
  const card = (v, tag) => ({ k: 'card', v, tag, label: CARDS[v].name, key: `k${v}` });
  if (a.t === 'D') return [cell(a.to, 'deploy')];
  if (a.t === 'M') {
    const out = [], s = G.s;
    if (a.to !== s.pos[a.id]) {
      const occ = s.pos.some((p, i) => p === a.to && i !== a.id), V = a.cap >= 0 && a.cap === a.via;
      const jumps = a.via >= 0 && !V && s.pos.some((p, i) => p === a.via && i !== a.id);
      out.push(cell(a.to, V || a.cap >= 0 ? 'cap' : occ ? 'cover' : 'move', V ? `Capture ${CARDS[E.analyze(s).top[a.via]].name} and move on` : jumps ? 'Jump over' : ''));
    }
    if (a.shoot >= 0) out.push(cell(a.shoot, 'shoot'));
    return out;
  }
  if (a.t === 'A') switch (a.ab) {
    case 'guide': case 'command': return [card(a.target, 'ally'), cell(a.to, a.cap >= 0 ? 'cap' : G.s.pos.some(p => p === a.to) ? 'cover' : 'ally')];
    case 'whisper': return [card(a.target, 'enemy'), cell(a.to, 'ally')];
    case 'inspire': return [card(a.target, 'ally')];
    case 'sacrifice': return [card(a.target, 'cap')];
    case 'fireball': return [cell(a.to, 'cap')];
    default: return [card(a.target, 'ally'), cell(a.to, 'deploy')];
  }
  if (a.opt === 'revive') return [card(a.id, 'ally')];
  if (a.opt === 'skip') return [];
  return [card(a.id, 'ally'), cell(a.to, a.opt === 'deploy' ? 'deploy' : 'ally')];
}
function ask(acts, no) {
  return new Promise(res => {
    H = { no, acts, res, sel: -1, mode: null, steps: [], peek: -1 };
    const s = G.s;
    if (s.pend >= 0) { H.mode = 'rally'; }
    refresh();
  });
}
function clearUI() { U.marks({}); ['sel', 'can', 'pick'].forEach(c => U.setClass(c, [])); }
const done = act => { const r = H.res; H = null; clearUI(); r(act); };
function pool() {                                    // actions still matching the choices so far
  let l = H.acts;
  if (H.mode === 'rally') return [];
  if (H.mode === 'deploy') l = l.filter(a => a.t === 'D' && a.id === H.sel);
  else if (H.mode === 'move') l = l.filter(a => a.t === 'M' && a.id === H.sel);
  else if (H.mode === 'ability') l = l.filter(a => a.t === 'A' && a.id === H.sel);
  else if (H.mode && H.mode.startsWith('r:')) l = l.filter(a => a.t === 'R' && a.opt === H.mode.slice(2));
  else return [];
  return l.filter(a => { const st = stepsOf(a); return H.steps.every((k, i) => st[i] && st[i].key === k.key); });
}
function nextSteps(l = pool()) {
  const m = new Map(), n = H.steps.length;
  for (const a of l) { const x = stepsOf(a)[n]; if (x) m.set(x.key, x); }
  return [...m.values()];
}
const title = () => {
  const s = G.s;
  if (G.mode === 'solo') return ['Your turn', score()];
  return [G.mode === 'cpu' ? 'Your turn' : `${SIDE[s.turn]} to play`, ''];
};
function refresh() {
  const s = G.s; clearUI();
  status(...title());
  const l = pool(), next = nextSteps(l), mk = {}, picks = [];
  for (const x of next) {
    if (x.k === 'cell') mk[x.v] = mk[x.v] === 'cap' ? 'cap' : x.tag;
    else { picks.push(x.v); if (s.pos[x.v] >= 0) mk[s.pos[x.v]] = x.tag; }
  }
  const complete = l.find(a => stepsOf(a).length === H.steps.length);
  if (H.sel >= 0) U.setClass('sel', [H.sel]);
  if (picks.length) U.setClass('pick', picks);
  if (!H.mode) U.setClass('can', [...new Set(H.acts.map(a => a.id))].filter(i => i >= 0));
  if (H.peek >= 0) {                                 // show where an inspected card could move
    const a = E.analyze(s);
    if (s.pos[H.peek] >= 0 && !a.still[H.peek]) {
      for (const o of E.moveOptions(s, a, H.peek)) mk[o.to] = 'threat';
      for (const c of E.rangedTargets(s, a, H.peek)) mk[c] = 'threat';
    }
  }
  U.marks(mk);
  const dots = G.mode === 'solo' ? `<span class="dots"><i class="f"></i><i class="${s.left > 1 ? 'f' : ''}"></i></span>` : '';
  const end = G.mode === 'solo' && !H.mode ? '<button class="btn" data-a="pass">End turn</button>' : '';
  const back = () => { H.steps = []; H.mode = null; H.sel = -1; H.peek = -1; refresh(); };
  const fns = {
    pass: () => done({ t: 'P' }), back, view: () => zoom(H.sel >= 0 ? H.sel : H.peek, s.side[H.sel >= 0 ? H.sel : H.peek], info(H.sel >= 0 ? H.sel : H.peek)),
    move: () => { H.mode = 'move'; H.steps = []; refresh(); }, ability: () => { H.mode = 'ability'; H.steps = []; refresh(); }, stop: () => done(complete),
    rs: () => done(H.acts.find(a => a.opt === 'skip')), rb: () => { H.mode = 'rally'; H.steps = []; refresh(); },
    rd: () => { H.mode = 'r:deploy'; H.steps = []; refresh(); }, rm: () => { H.mode = 'r:direct'; H.steps = []; refresh(); },
    rr: () => cardSheet('Revive a card', H.acts.filter(a => a.opt === 'revive').map(a => a.id), () => s.turn, id => done(H.acts.find(a => a.opt === 'revive' && a.id === id))),
  };
  let p;
  if (H.mode === 'rally') {
    const has = o => H.acts.some(a => a.opt === o) ? '' : 'disabled';
    p = panel(`<div class="col"><p><b>Rally!</b> ${CARDS[s.pend].name} holds the crown. Choose one:</p><div class="acts grid"><button class="btn" data-a="rr" ${has('revive')}>Revive</button><button class="btn" data-a="rd" ${has('deploy')}>Deploy</button><button class="btn" data-a="rm" ${has('direct')}>Direct</button><button class="btn" data-a="rs">Skip</button></div></div>`);
  } else if (H.mode && H.mode.startsWith('r:')) {
    const msg = H.mode === 'r:deploy' ? (H.steps.length ? 'Choose a space in your home row.' : 'Choose a card from your hand.') : (H.steps.length ? 'Choose an empty space.' : 'Choose another ally to move one space.');
    p = panel(`<div class="info"><h3>Rally: ${H.mode === 'r:deploy' ? 'Deploy' : 'Direct'}</h3><p>${msg}</p></div><div class="acts"><button class="btn" data-a="rb">Back</button></div>`);
  } else if (H.sel >= 0) {
    const c = CARDS[H.sel], can = t => H.acts.some(a => a.t === t && a.id === H.sel), inHand = s.pos[H.sel] === HAND;
    if (H.steps.length && complete) {
      p = panel(`<div class="info"><h3>${c.name}</h3><p>Capture a marked card, or finish the move.</p></div><div class="acts"><button class="btn go" data-a="stop">Just move</button><button class="btn" data-a="back">Cancel</button></div>`);
    } else if (H.mode === 'ability' && (H.steps.length || next.some(x => x.k === 'card'))) {
      const hand = next.some(x => x.k === 'card' && s.pos[x.v] === HAND);
      const msg = H.steps.length ? 'Choose a space.' : hand ? 'Choose a card from your hand.' : c.id === ID.MYSTIC || c.id === ID.MARTYR ? 'Choose an enemy.' : 'Choose an ally.';
      p = panel(`<div class="info"><h3>${c.ability}</h3><p>${c.text}</p><p><b>${msg}</b></p></div><div class="acts"><button class="btn" data-a="back">Cancel</button>${can('M') ? '<button class="btn" data-a="move">Move</button>' : ''}</div>`);
    } else {
      const b = [];
      if (!inHand && (can('M') || can('A'))) b.push(`<button class="btn ${H.mode === 'move' ? 'on' : ''}" data-a="move" ${can('M') ? '' : 'disabled'}>Move</button>`);
      if (!inHand && c.ability) b.push(`<button class="btn ${H.mode === 'ability' ? 'on' : 'go'}" data-a="ability" ${can('A') ? '' : 'disabled'}>${c.ability}</button>`);
      if (b.length < 2) b.push('<button class="btn" data-a="view">View</button>');
      p = panel(cardInfo(H.sel) + `<div class="acts">${b.join('')}</div>`);
    }
  } else if (H.peek >= 0) {
    p = panel(cardInfo(H.peek) + `<div class="acts"><button class="btn" data-a="view">View</button></div>`);
  } else {
    const hand = E.handOf(s, s.turn).length;
    p = panel(`<div class="info"><h3>${G.mode === 'h2h' ? SIDE[s.turn] : 'Your'} ${G.mode === 'h2h' ? 'to play' : 'turn'}${dots}</h3><p>${!s.dep[s.turn] ? 'Tap a card in your hand, then a space in your home row.' : hand ? 'Tap a card to move it or use its ability, or deploy from your hand.' : 'Tap a card to move it or use its ability.'}</p></div>${end ? `<div class="acts">${end}</div>` : ''}`);
  }
  on(p, fns);
}
function choose(step) {
  H.steps.push(step);
  const l = pool();
  if (l.length === 1 && stepsOf(l[0]).length === H.steps.length) return done(l[0]);
  if (l.length && l.every(a => stepsOf(a).length === H.steps.length)) return done(l[0]);
  refresh();
}
function select(id) {
  H.steps = []; H.peek = -1;
  const t = k => H.acts.some(a => a.t === k && a.id === id);
  if (H.sel === id && H.mode) { H.sel = -1; H.mode = null; return refresh(); }
  H.sel = id; H.mode = t('D') ? 'deploy' : t('M') ? 'move' : t('A') ? 'ability' : null;
  if (!H.mode) { H.sel = -1; H.peek = id; }
  refresh();
}
function tapAt(x, y) {
  if (!G) return;
  const cell = U.hitCell(x, y), V = U.view.V, hand = U.hitHand(x, y);
  if (H && H.draft) return hand >= 0 ? H.tap(hand) : undefined;
  if (U.hitDisc(x, y)) return cardSheet('Discard pile', V.disc, i => V.side[i]);
  if (!H) return;
  const next = nextSteps();
  const match = next.filter(st => st.k === 'cell' ? st.v === cell : G.s.pos[st.v] >= 0 ? G.s.pos[st.v] === cell : st.v === hand);
  if (match.length === 1) return choose(match[0]);
  if (match.length > 1) {
    const b = sheet(`<h2>Choose</h2>${match.map((m, i) => `<button class="btn" data-i="${i}">${m.label || (m.tag === 'cap' ? 'Capture' : 'Move')}</button>`).join('')}`, {}, () => { });
    b.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { closeSheet(); choose(match[+x.dataset.i]); }; });
    return;
  }
  if (H.mode === 'rally' || (H.mode && H.mode.startsWith('r:'))) return;
  let id = hand;
  if (id < 0 && cell >= 0) id = E.analyze(G.s).top[cell];
  if (id < 0) { H.sel = -1; H.mode = null; H.steps = []; H.peek = -1; return refresh(); }
  if (G.s.side[id] === G.s.turn && G.s.pos[id] !== DECK) select(id);
  else { H.sel = -1; H.mode = null; H.steps = []; H.peek = H.peek === id ? -1 : id; refresh(); }
}
function cardAt(x, y) {
  const h = U.hitHand(x, y); if (h >= 0) return h;
  const c = U.hitCell(x, y); if (c < 0 || !U.view.V) return -1;
  return E.analyze(U.view.V).top[c];
}
function bindInput() {
  const t = $('#tap'); let timer, at = null, long = false;
  const xy = e => { const r = t.getBoundingClientRect(), turned = $('#app').classList.contains('turned'); return turned ? [r.right - e.clientX, r.bottom - e.clientY] : [e.clientX - r.left, e.clientY - r.top]; };
  t.addEventListener('pointerdown', e => {
    at = xy(e); long = false;
    timer = setTimeout(() => { const id = at ? cardAt(...at) : -1; if (id >= 0) { long = true; zoom(id, U.view.V.side[id], info(id)); } }, 420);
  });
  t.addEventListener('pointermove', e => { if (at) { const p = xy(e); if (Math.hypot(p[0] - at[0], p[1] - at[1]) > 14) clearTimeout(timer); } });
  t.addEventListener('pointerup', e => { clearTimeout(timer); if (at && !long) tapAt(...xy(e)); at = null; });
  t.addEventListener('pointercancel', () => { clearTimeout(timer); at = null; });
  document.addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- end ----------
async function finishGame(no) {
  localStorage.removeItem(SAVE);
  const s = G.s, o = s.over;
  clearUI(); note('', ''); tint(o.winner);
  await wait(700); if (!live(no)) return;
  let h, p, sc = '';
  if (G.mode === 'solo') {
    const full = o.winner === 0;
    h = full ? 'The realm stands' : 'The crown falls';
    sc = `<div class="score">${o.score}<small>/${s.total}</small></div>`;
    p = full ? 'Every invader captured or locked.' : o.stuck === 2 ? 'You have no legal moves.' : o.stuck ? 'The enemy has no legal moves.' : 'Your last defender has fallen.';
  } else {
    const how = E.boardOf(s, 1 - o.winner).length ? 'locked' : 'captured';
    h = G.mode === 'cpu' ? (o.winner === G.me ? 'Victory' : 'Defeat') : `${SIDE[o.winner]} wins`;
    p = `All of ${SIDE[1 - o.winner]}'s cards on the board are captured${how === 'locked' ? ' or locked' : ''}.`;
  }
  const r = $('#result');
  r.innerHTML = `<img class="crown" src="assets/crown.webp" alt=""><h2>${h}</h2>${sc}<p>${p}</p><button class="btn go" data-a="again">Play again</button><button class="btn" data-a="look">View board</button><button class="btn" data-a="menu">Main menu</button>`;
  on(r, { again: () => start(G.mode, G.cfg), menu: quit, look: () => { show('#result', false); status(h); const q = panel(`<div class="info"><h3>${h}</h3><p>${p}</p></div><div class="acts"><button class="btn go" data-a="b">Continue</button></div>`); on(q, { b: () => show('#result') }); } });
  show('#result');
}

// ---------- boot ----------
U.build(); bindInput();
document.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setup(b.dataset.mode); });
$('#mResume').onclick = resume; $('#mRules').onclick = showRules; $('#mCards').onclick = showCards; $('#mSettings').onclick = () => settings(false);
$('#bMenu').onclick = () => settings(true); $('#bRules').onclick = showRules;
refreshMenu();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
window.__cf = { get G() { return G; }, get H() { return H; }, E, U, tapAt };   // handle used by the automated UI tests
