// Stage layout and card animation. `V` is the visual copy of the game state; events advance it one at a time.
import { CARDS, N, ID } from './cards.js';
import { analyze, relocate, clone, HAND, DISC, OUT, DECK, DRAFT, CROWN } from './engine.js';

export const $ = q => document.querySelector(q);
export const prefs = Object.assign({ speed: 1, buzz: true }, JSON.parse(localStorage.getItem('cf-prefs') || '{}'));
export const savePrefs = () => localStorage.setItem('cf-prefs', JSON.stringify(prefs));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const T = ms => ms / prefs.speed;
export const wait = ms => new Promise(r => setTimeout(r, T(ms)));
const buzz = p => { if (prefs.buzz && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* unsupported */ } };

const LOCK = '<svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" d="M7 11V7.5a5 5 0 0 1 10 0V11"/><rect x="3.6" y="10.4" width="16.8" height="11.6" rx="2" fill="#e51d48" stroke="#fff" stroke-width="1.2"/></svg>';
const SHIELD = '<svg viewBox="0 0 24 24"><path d="M12 1.5 21.5 5v6.5c0 5.5-4 9.300-9.500 11.500C6.500 20.800 2.500 17 2.500 11.500V5z" fill="#d9d9d9" stroke="#000" stroke-width="1.6"/></svg>';

export const view = { V: null, side: 0, slots: null, el: [], w: 0, h: 0 };
const L = {};                                     // layout metrics

export function build() {
  const cards = $('#cards');
  CARDS.forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = `<div class="lift"><div class="flip"><img class="face b" src="assets/cards/${c.key}_b.webp" alt="${c.name}" draggable="false"><img class="face w" src="assets/cards/${c.key}_w.webp" alt="" draggable="false"></div><div class="badge shield">${SHIELD}</div><div class="badge lock">${LOCK}</div><div class="ring"></div></div>`;
    cards.append(d);
    view.el[i] = d;
  });
  for (let i = 0; i < 25; i++) { const m = document.createElement('div'); m.className = 'mk'; $('#marks').append(m); }
  new ResizeObserver(() => { measure(); layout(0); }).observe($('#stage'));
}

// Playmat geometry, measured from Crownfell-Mat.png rotated to portrait (4275 x 7275).
const MW = 4275, MH = 7275, X0 = 135, Y0 = 856, CW = 747, CH = 1040, PX = 814.1, PY = 1131.2, GRID = 6420 - 856;
export function measure() {
  const st = $('#stage'), W = st.clientWidth, H = st.clientHeight;
  if (!W || !H) return;
  const minTop = Math.max(40, H * .07), minBot = Math.max(58, H * .105);
  const bw = Math.min(W, (H - minTop - minBot) * MW / GRID);
  const k = bw / MW, gh = GRID * k, extra = H - gh;
  L.k = k; L.W = W; L.H = H; L.bx = (W - bw) / 2;
  L.by = Math.min(extra * .4, 92);
  L.bot = Math.min(H - L.by - gh, 124); L.gy = L.by + gh;
  L.cw = CW * k; L.ch = CH * k; L.card = L.cw * 1.4;
  const mat = $('#mat');
  Object.assign(mat.style, { width: bw + 'px', height: MH * k + 'px', left: L.bx + 'px', top: L.by - Y0 * k + 'px' });
  for (const e of view.el) { e.style.width = L.cw + 'px'; e.style.height = L.card + 'px'; }
  [...$('#marks').children].forEach((m, i) => {
    const p = cellXY(i);
    Object.assign(m.style, { width: L.cw + 'px', height: L.ch + 'px', left: p.x - L.cw / 2 + 'px', top: p.y - L.ch / 2 + 'px' });
  });
}
export function cellXY(cell) {
  let r = cell / 5 | 0, c = cell % 5;
  if (view.side) { r = 4 - r; c = 4 - c; }
  return { x: L.bx + (X0 + CW / 2 + c * PX) * L.k, y: L.by + (CH / 2 + r * PY) * L.k };
}
export function hitCell(x, y) {
  for (let i = 0; i < 25; i++) { const p = cellXY(i); if (Math.abs(x - p.x) <= PX * L.k / 2 && Math.abs(y - p.y) <= PY * L.k / 2) return i; }
  return -1;
}
function strip(n, i, top) {
  const h = (top ? L.by : L.bot) * (top ? .84 : .88), w = Math.min(h / 1.4, top ? 52 : 74);
  const avail = L.W - (top ? 16 : 84), step = n > 1 ? Math.min(w + 7, (avail - w) / (n - 1)) : 0;
  const x0 = (top ? L.W / 2 : 8 + avail / 2) - step * (n - 1) / 2;
  return { x: x0 + step * i, y: top ? L.by / 2 - 1 : L.gy + L.bot / 2 + 1, s: w / L.cw };
}
const discXY = () => ({ x: L.W - 38, y: L.gy + L.bot / 2 + 1, s: Math.min(L.bot * .72 / L.card, 52 / L.cw) });
export function slotXY(i) {
  const n = view.slots;
  if (n === 'ring') {                              // Last Stand draft: eight cards around the crown
    const [dx, dy] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][i];
    const w = Math.min(L.W / 3.5, GRID * L.k / 3.25 / 1.4);
    return { x: L.W / 2 + dx * w * 1.12, y: L.by + GRID * L.k / 2 + dy * w * 1.4 * 1.06, s: w / L.cw };
  }
  const w = Math.min(L.W / 4.6, GRID * L.k / 2.5 / 1.4);
  return { x: L.W / 2 + (i % 4 - 1.5) * w * 1.09, y: L.by + GRID * L.k / 2 + ((i / 4 | 0) - .5) * w * 1.4 * 1.08, s: w / L.cw };
}
// Target placement for one card in the current visual state.
export function target(i, hands) {
  const V = view.V, p = V.pos[i], side = V.side[i], mine = side === view.side, rz = mine ? 0 : 180;
  if (p >= 0) {
    const q = cellXY(p);
    const stack = V.pos.some((x, j) => j !== i && x === p);
    const o = stack ? (V.cov[i] ? -1 : 1) * L.cw * .075 : 0;
    return { x: q.x + o, y: q.y + o, s: stack ? .88 : .97, rz, z: V.cov[i] ? 10 : 12, o: 1 };
  }
  if (p === HAND) { const l = hands[side], q = strip(l.length, l.indexOf(i), !mine); return { ...q, rz, z: 16 + l.indexOf(i), o: 1 }; }
  if (p === DISC) { const q = discXY(), k = V.disc.indexOf(i); return { ...q, rz: ((i * 37) % 17) - 8, z: 1 + k, o: k >= V.disc.length - 4 ? 1 : 0 }; }
  if (p === DECK) { const k = V.deck.indexOf(i), q = cellXY(V.deckCol); return { x: q.x + Math.min(k, 4) * 1.2, y: L.by / 2 - 1 - Math.min(k, 4) * 1.2, s: Math.min(L.by * .82 / L.card, 48 / L.cw), rz: 180, z: 30 - k, o: k < 5 ? 1 : 0 }; }
  if (p === DRAFT) { const k = V.slotOf[i], q = slotXY(k); return { ...q, rz: 0, z: 10, o: 1 }; }
  return { x: L.W / 2, y: L.by + GRID * L.k / 2, s: .5, rz: 0, z: 0, o: 0 };
}
function put(i, t, ms, ease = 'cubic-bezier(.35,.05,.2,1)') {
  const e = view.el[i];
  e.style.transition = ms ? `transform ${ms}ms ${ease}, opacity ${ms}ms` : 'none';
  e.style.transform = `translate3d(${t.x - L.cw / 2}px,${t.y - L.card / 2}px,0) rotate(${t.rz}deg) scale(${t.s})`;
  e.style.opacity = t.o; e.style.zIndex = t.z;
  e.querySelector('.flip').classList.toggle('w', view.V.side[i] === 1);
}
function handLists() {
  const V = view.V, h = [[], []];
  for (let i = 0; i < N; i++) if (V.pos[i] === HAND) h[V.side[i]].push(i);
  const ord = V.handOrder || [];
  h.forEach(l => l.sort((a, b) => ord.indexOf(a) - ord.indexOf(b)));
  return h;
}
export function layout(ms = 420, except = []) {
  if (!view.V || !L.k) return;
  const hands = handLists();
  for (let i = 0; i < N; i++) if (!except.includes(i)) put(i, target(i, hands), T(ms));
  badges();
}
export function badges() {
  const V = view.V, a = analyze(V);
  for (let i = 0; i < N; i++) {
    const on = V.pos[i] >= 0;
    view.el[i].classList.toggle('locked', on && a.locked[i]);
    view.el[i].classList.toggle('prot', on && !V.cov[i] && a.prot[V.side[i]][V.pos[i]]);
  }
  const db = $('#deckBadge'), n = V.deck.length;
  db.style.display = V.kind === 'solo' && n ? 'block' : 'none';
  if (n) { const p = cellXY(V.deckCol); db.textContent = n; db.style.left = p.x + 24 + 'px'; db.style.top = Math.max(13, L.by / 2 - 18) + 'px'; }
  const dd = $('#discBadge'), q = discXY();
  dd.style.display = V.disc.length ? 'block' : 'none'; dd.textContent = V.disc.length; dd.style.left = q.x + 20 + 'px'; dd.style.top = Math.max(q.y - L.card * q.s / 2, L.gy + 12) + 'px';
}
// Show state `s`. Hand order follows acquisition so cards don't jump around.
export function sync(s, ms = 420) {
  const old = view.V;
  view.V = clone(s);
  view.V.slotOf = old && old.slotOf || {};
  const ord = (old && old.handOrder || []).filter(i => s.pos[i] === HAND);
  for (let i = 0; i < N; i++) if (s.pos[i] === HAND && !ord.includes(i)) ord.push(i);
  view.V.handOrder = ord;
  layout(ms);
}
export function setView(side, ms = 700) {
  view.side = side; $('#game').classList.toggle('vw', side === 1);
  $('#mat').style.transition = ms ? `transform ${T(ms)}ms cubic-bezier(.5,0,.2,1)` : 'none';
  measure(); layout(0);
  if (ms && L.k) {                                  // turn the cards with the mat, as one table
    const c = $('#cards'); c.style.transformOrigin = `${L.W / 2}px ${L.by + GRID * L.k / 2}px`;
    c.animate([{ transform: `rotate(${side ? -180 : 180}deg)` }, { transform: 'none' }], { duration: T(ms), easing: 'cubic-bezier(.5,0,.2,1)' });
  }
}
export const setClass = (cls, ids) => view.el.forEach((e, i) => e.classList.toggle(cls, ids.includes(i)));
export function marks(list) {
  [...$('#marks').children].forEach((m, i) => { const t = list[i]; m.className = 'mk' + (t ? ' on ' + t : '') + (i === CROWN ? ' crown' : ''); });
}
export function hitHand(x, y) {
  let b = -1, bz = -1;
  const hands = handLists();
  for (let i = 0; i < N; i++) {
    const p = view.V.pos[i];
    if (p !== HAND && p !== DRAFT && p !== DECK) continue;
    const t = target(i, hands);
    if (t.o && Math.abs(x - t.x) < L.cw * t.s / 2 + 4 && Math.abs(y - t.y) < L.card * t.s / 2 + 6 && t.z > bz) { b = i; bz = t.z; }
  }
  return b;
}
export const hitDisc = (x, y) => { const q = discXY(); return view.V.disc.length && Math.abs(x - q.x) < 36 && Math.abs(y - q.y) < L.bot / 2; };

// ---------- effects ----------
function fx(cls, x, y, w, h, kf, opt, html = '') {
  const e = document.createElement('div');
  e.className = 'fxel ' + cls; e.innerHTML = html;
  Object.assign(e.style, { left: x - w / 2 + 'px', top: y - h / 2 + 'px' });
  if (w) { e.style.width = w + 'px'; e.style.height = h + 'px'; }
  $('#fx').append(e);
  const an = e.animate(kf, { fill: 'both', easing: 'ease-out', ...opt, duration: T(opt.duration) });
  an.onfinish = () => e.remove();
  return an.finished.catch(() => { });
}
const accent = i => view.V.side[i] ? '#e51d48' : '#1de5b9';
function shock(x, y, color = '#fff', big = 1) {
  fx('shock', x, y, L.cw, L.ch, [{ transform: 'scale(.8)', opacity: 1, borderColor: color }, { transform: `scale(${1.35 + .25 * big})`, opacity: 0, borderColor: color }], { duration: 420 });
}
function bits(x, y, color, n = 14) {
  if (calm) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, d = 30 + Math.random() * 60, c = i % 3 ? color : '#fff';
    const e = fx('bit', x, y, 5 + Math.random() * 6, 5 + Math.random() * 6, [{ transform: 'none', opacity: 1, background: c }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 26}px) rotate(${a * 200}deg)`, opacity: 0, background: c }], { duration: 480 + Math.random() * 280 });
  }
}
export function banner(text, sub = '', ms = 950) {
  const y = L.by + GRID * L.k / 2;
  const e = document.createElement('div');
  e.className = 'fxel banner'; e.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  e.style.top = y - 40 + 'px'; $('#fx').append(e);
  const an = e.animate([{ transform: 'scaleX(1.5)', opacity: 0, letterSpacing: '18px' }, { transform: 'none', opacity: 1, offset: .22 }, { transform: 'none', opacity: 1, offset: .75 }, { transform: 'scale(.96)', opacity: 0 }], { duration: T(ms), fill: 'both', easing: 'ease-out' });
  an.onfinish = () => e.remove();
  return wait(ms * .6);
}
const lift = (i, kf, ms) => view.el[i].querySelector('.lift').animate(kf, { duration: T(ms), easing: 'ease-in-out' }).finished.catch(() => { });
function shake(px = 4) {
  if (calm) return;
  $('#stage').animate([0, 1, -1, .6, -.6, 0].map(k => ({ transform: `translate(${k * px}px,${-k * px * .6}px)` })), { duration: T(240) });
}
async function glide(i, t, ms, ease) { put(i, { ...t, z: 35 }, T(ms), ease); await wait(ms); }
const here = i => target(i, handLists());

async function die(i, how) {                        // visual for one captured card
  const V = view.V, t = here(i), e = view.el[i], col = accent(i);
  if (how !== 'under') {
    if (how === 'fireball') { bits(t.x, t.y, '#ff6a00', 20); shock(t.x, t.y, '#ff6a00', 3); }
    else { const a = -38 + Math.random() * 14; fx('slash', t.x, t.y, L.cw * 1.7, 5, [{ transform: `rotate(${a}deg) scaleX(0)`, opacity: 1 }, { transform: `rotate(${a}deg) scaleX(1)`, opacity: 1, offset: .45 }, { transform: `rotate(${a}deg) scaleX(1.1)`, opacity: 0 }], { duration: 330 }); bits(t.x, t.y, col); }
    shake(how === 'fireball' ? 7 : 4); buzz(how === 'fireball' ? [30, 30, 50] : 35);
  }
  await lift(i, [{ transform: 'none', filter: 'none' }, { transform: 'translate(6px,-3px) rotate(7deg)', filter: 'brightness(2.6)', offset: .3 }, { transform: 'scale(1.08) rotate(-5deg)', filter: 'grayscale(1) brightness(.7)' }], 260);
  V.pos[i] = DISC; V.cov[i] = 0; if (!V.disc.includes(i)) V.disc.push(i);
  e.style.zIndex = 34;
  const d = target(i, handLists());
  const fly = e.querySelector('.lift').animate([{ transform: 'none' }, { transform: 'scale(1.25) rotate(180deg)', offset: .5 }, { transform: 'rotate(360deg)' }], { duration: T(520), easing: 'ease-in-out' });
  put(i, { ...d, z: 34 }, T(520), 'cubic-bezier(.4,-.1,.5,1)');
  await fly.finished.catch(() => { });
}
async function dieAll(caps, how) {
  if (!caps || !caps.length) return;
  await Promise.all(caps.map((c, k) => die(c.id, k ? 'under' : how || c.how)));
  layout(260);
}

const ABIL = { guide: 'Guide', command: 'Command', sacrifice: 'Sacrifice', inspire: 'Inspire', honour: 'Honour Guard', whisper: 'Whisper', fireball: 'Fireball', promote: 'Promote' };
const anim = {
  async deploy(v) {
    const V = view.V, i = v.id;
    if (V.pos[i] === DECK) { V.deck = V.deck.filter(x => x !== i); V.side[i] = 1; }
    V.pos[i] = v.to; V.cov[i] = 0;
    if (v.deckCol !== undefined) V.deckCol = v.deckCol;
    const t = here(i);
    lift(i, [{ transform: 'none' }, { transform: 'scale(1.45) rotateX(18deg)', offset: .55 }, { transform: 'none' }], 520);
    layout(380, [i]);
    await glide(i, t, 500, 'cubic-bezier(.3,.1,.25,1)');
    shock(t.x, t.y, accent(i)); shake(2); buzz(12);
    layout(200); await wait(120);
  },
  async move(v) {
    const V = view.V, i = v.id, from = V.pos[i], f = cellXY(from), to = cellXY(v.to);
    const wrap = i === ID.REFLECTION && v.via < 0 && (from / 5 | 0) === (v.to / 5 | 0) && Math.abs(from - v.to) === 4;
    const jump = i === ID.HARBINGER || (v.via >= 0 && v.cap !== v.via && V.pos.some((p, j) => j !== i && p === v.via));
    const base = { ...here(i), s: 1.04, rz: V.side[i] === view.side ? 0 : 180 };
    if (wrap) {
      const flip = view.el[i].querySelector('.lift');
      shock(f.x, f.y, '#fff');
      await flip.animate([{ transform: 'none', filter: 'none' }, { transform: 'scaleX(0)', filter: 'brightness(3)' }], { duration: T(220), fill: 'forwards' }).finished;
      if (v.cap >= 0) await dieAll(v.caps);
      put(i, { ...base, ...to, s: .97 }, 0);
      flip.animate([{ transform: 'scaleX(0)', filter: 'brightness(3)' }, { transform: 'none', filter: 'none' }], { duration: T(260), fill: 'forwards' });
      shock(to.x, to.y, '#fff'); await wait(260);
      flip.getAnimations().forEach(a => a.cancel());
      relocate(V, i, v.to); layout(200);
      return;
    }
    if (v.cap >= 0 && v.cap === v.via) {             // strike the first space, then carry on
      const mid = cellXY(v.via);
      await glide(i, { ...base, x: f.x + (mid.x - f.x) * .55, y: f.y + (mid.y - f.y) * .55, s: 1.12 }, 220, 'cubic-bezier(.6,-.4,.9,.6)');
      await dieAll(v.caps);
      await glide(i, { ...base, ...to }, 320);
    } else if (v.cap >= 0) {
      const bx = f.x - (to.x - f.x) * .12, by = f.y - (to.y - f.y) * .12;
      await glide(i, { ...base, x: bx, y: by, s: 1.1 }, 150, 'ease-out');
      if (jump) lift(i, [{ transform: 'none' }, { transform: 'scale(1.5)', offset: .5 }, { transform: 'none' }], 300);
      const go = glide(i, { ...base, x: f.x + (to.x - f.x) * .8, y: f.y + (to.y - f.y) * .8, s: 1.14 }, jump ? 300 : 190, 'cubic-bezier(.6,0,.9,.5)');
      await go;
      const dead = dieAll(v.caps);
      glide(i, { ...base, ...to, s: 1 }, 200);
      await dead;
    } else {
      const ms = jump ? 520 : v.via >= 0 ? 420 : 330;
      if (i === ID.REVENANT) lift(i, [{ opacity: 1, filter: 'none' }, { opacity: .35, filter: 'blur(2px) brightness(1.6)', transform: 'scale(1.16)', offset: .5 }, { opacity: 1, filter: 'none' }], ms + 80);
      else lift(i, [{ transform: 'none' }, { transform: `scale(${jump ? 1.55 : 1.14})`, offset: .5 }, { transform: 'none' }], ms);
      await glide(i, { ...base, ...to }, ms);
      if (jump) { shock(to.x, to.y, accent(i)); shake(2); }
    }
    relocate(V, i, v.to);
    buzz(8); layout(160); await wait(100);
  },
  async shoot(v) {
    const t = here(v.id), p = cellXY(v.cell), a = Math.atan2(p.y - t.y, p.x - t.x) * 180 / Math.PI;
    lift(v.id, [{ transform: 'none' }, { transform: `scale(1.15)`, offset: .4 }, { transform: 'none' }], 260);
    await fx('bolt', t.x, t.y, 34, 5, [{ transform: `rotate(${a}deg)` }, { transform: `translate(${p.x - t.x}px,${p.y - t.y}px) rotate(${a}deg)` }], { duration: 210, easing: 'ease-in' });
  },
  async capture(v) { await dieAll([v]); },
  async ability(v) {
    const t = here(v.id);
    shock(t.x, t.y, accent(v.id), 3);
    lift(v.id, [{ transform: 'none', filter: 'none' }, { transform: 'scale(1.2)', filter: 'brightness(1.7)', offset: .4 }, { transform: 'none', filter: 'none' }], 520);
    await banner(ABIL[v.ab], CARDS[v.id].name, 820);
    if (v.ab === 'fireball') {
      const p = cellXY(v.to);
      await fx('ball', t.x, t.y, 26, 26, [{ transform: 'scale(.4)' }, { transform: `translate(${p.x - t.x}px,${p.y - t.y}px) scale(1.8)` }], { duration: 340, easing: 'cubic-bezier(.5,0,.9,.6)' });
    } else if (v.ab === 'whisper' || v.ab === 'command' || v.ab === 'inspire' || v.ab === 'guide') {
      const q = here(v.target); shock(q.x, q.y, '#ffc53d', 1);
    }
  },
  async sacrifice(v) {
    const V = view.V, i = v.id, t = here(i);
    bits(t.x, t.y, accent(i), 24);
    await lift(i, [{ transform: 'none', filter: 'none' }, { transform: 'scale(1.25)', filter: 'brightness(3)', offset: .4 }, { transform: 'translateY(-30px) scale(.5) rotate(20deg)', filter: 'grayscale(1)' }], 620);
    for (let j = 0; j < N; j++) if (j !== i && V.pos[j] === V.pos[i]) V.cov[j] = 0;
    V.pos[i] = DISC; V.cov[i] = 0; V.disc.push(i);
    layout(420); await wait(240);
  },
  async flip(v) {
    const V = view.V, i = v.id, t = here(i);
    shock(t.x, t.y, '#fff', 2); V.side[i] ^= 1;
    lift(i, [{ transform: 'none' }, { transform: 'scale(1.5)', offset: .5 }, { transform: 'none' }], 640);
    buzz([15, 40, 15]); layout(600); await wait(650);
  },
  async rally(v) {
    const t = cellXY(CROWN);
    bits(t.x, t.y, '#ffc53d', 18);
    fx('', t.x, t.y, L.cw * 1.5, L.cw * 1.5, [{ transform: 'translateY(10px) scale(.4)', opacity: 0 }, { transform: 'translateY(-34px) scale(1.2)', opacity: 1, offset: .4 }, { transform: 'translateY(-60px) scale(1.35)', opacity: 0 }], { duration: 950 }, '<img src="assets/crown.webp" style="width:100%;filter:drop-shadow(0 0 8px #ffc53d)">');
    buzz([20, 30, 20]);
    await banner('Rally', CARDS[v.id].name, 900);
  },
  async revive(v) {
    const V = view.V, i = v.id;
    V.disc = V.disc.filter(x => x !== i); V.pos[i] = HAND; V.side[i] = v.side;
    V.handOrder.push(i);
    view.el[i].style.zIndex = 36;
    lift(i, [{ transform: 'none', filter: 'brightness(2)' }, { transform: 'scale(2)', filter: 'brightness(1.3)', offset: .45 }, { transform: 'none', filter: 'none' }], 760);
    layout(740); await wait(760);
  },
};
export async function play(events, s, live = () => true) {
  for (const v of events) {
    if (!live()) return;
    if (v.e === 'revive') v.side = s.side[v.id];
    await anim[v.e](v);
  }
  if (live()) sync(s, 260);
}
export async function dealIn(ids, gap = 90) {
  // Cards start stacked in the middle and fan out to wherever the state puts them.
  ids.forEach(i => { put(i, { x: L.W / 2, y: L.by + GRID * L.k / 2, s: .7, rz: 0, z: 20, o: 1 }, 0); });
  await wait(60);
  for (const i of ids) {
    const t = target(i, handLists());
    lift(i, [{ transform: 'none' }, { transform: 'scale(1.3) rotate(8deg)', offset: .5 }, { transform: 'none' }], 420);
    put(i, t, T(420)); await wait(gap);
  }
  await wait(350);
}
export function arrowOn(i, arrow) {                  // Last Stand priority arrow over the acting card
  const t = here(i), S = L.cw * 1.5, sweep = arrow.cw ? 1 : 0, d = arrow.cw ? 1 : -1;
  const pt = (deg, r) => [50 + r * Math.sin(deg * Math.PI / 180), 50 - r * Math.cos(deg * Math.PI / 180)].map(n => n.toFixed(1)).join(' ');
  const html = `<svg viewBox="0 0 100 100"><path d="M${pt(40 * d, 36)} A36 36 0 1 ${sweep} ${pt(265 * d, 36)}" fill="none" stroke="#000" stroke-width="13"/><path d="M${pt(40 * d, 36)} A36 36 0 1 ${sweep} ${pt(265 * d, 36)}" fill="none" stroke="#bbb" stroke-width="8"/><path d="M${pt(256 * d, 25)} L${pt(256 * d, 47)} L${pt(286 * d, 36)}Z" fill="#bbb" stroke="#000" stroke-width="2"/><path d="M50 50V12" stroke="#000" stroke-width="15" stroke-linecap="round"/><path d="M34 18L50 -6L66 18Z" fill="#e51d48" stroke="#000" stroke-width="5" stroke-linejoin="round"/><path d="M50 50V14" stroke="#e51d48" stroke-width="10" stroke-linecap="round"/></svg>`;
  return fx('arrow', t.x, t.y, S, S, [{ transform: `rotate(${arrow.bearing - 90 * d}deg) scale(.5)`, opacity: 0 }, { transform: `rotate(${arrow.bearing}deg) scale(1)`, opacity: .95, offset: .3 }, { transform: `rotate(${arrow.bearing}deg) scale(1)`, opacity: .95, offset: .8 }, { transform: `rotate(${arrow.bearing}deg) scale(1.1)`, opacity: 0 }], { duration: 1050 }, html);
}
export function soloArrowCard(n) {                   // Last Stand draft: priority card shown on the crown space
  const t = { x: L.W / 2, y: L.by + GRID * L.k / 2 }, w = Math.min(L.W / 3.5, GRID * L.k / 3.25 / 1.4);
  return fx('', t.x, t.y, w, w * 1.4, [{ transform: 'rotateY(100deg) scale(1.4)', opacity: 0 }, { transform: 'none', opacity: 1, offset: .3 }, { transform: 'none', opacity: 1, offset: .85 }, { transform: 'scale(.9)', opacity: 0 }], { duration: 1300 }, `<img src="assets/solo/p${n}.webp" style="width:100%;border-radius:8px;box-shadow:0 0 0 1px #888">`);
}
