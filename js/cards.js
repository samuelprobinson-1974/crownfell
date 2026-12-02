// Card data transcribed from Crownfell PnP v1.0.2 and Last Stand PnP v1.0.
// Directions are local to the owner: [forward, right].
// Step types: 's' standard (may capture), 'j' jump (may capture, or pass through), 'p' passive (no capture).
const O = (f, r, t) => ({ f, r, t });
const DIAG = t => [O(1, -1, t), O(1, 1, t), O(-1, -1, t), O(-1, 1, t)];
const ORTH = t => [O(1, 0, t), O(-1, 0, t), O(0, -1, t), O(0, 1, t)];
const KNIGHT = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]].map(([f, r]) => O(f, r, 's'));

export const CARDS = [
  { key: 'angel', name: 'Angel', val: 108, dirs: DIAG('js'), text: 'May jump over other cards.' },
  { key: 'assassin', name: 'Assassin', val: 118, dirs: ORTH('p'), ranged: [[1, -1], [1, 1], [-1, -1], [-1, 1]],
    text: 'Does not capture through movement. Can capture any diagonal space instead of moving or after moving.' },
  { key: 'beacon', name: 'Beacon', val: 122, dirs: ORTH('ss'), ability: 'Guide', text: "Move an ally to an empty space to the Beacon's rear diagonals." },
  { key: 'duke', name: 'Duke', val: 108, dirs: DIAG('ps'), ability: 'Command', text: 'Move an adjacent ally one space in any direction.' },
  { key: 'guardian', name: 'Guardian', val: 104, dirs: [O(1, 0, 'js'), O(-1, 0, 'js'), O(0, -1, 's'), O(0, 1, 's')], text: "Allies to the Guardian's left and right cannot be captured." },
  { key: 'harbinger', name: 'Harbinger', val: 116, dirs: KNIGHT, text: 'Moves in an L-shape that can be rotated or flipped. Can jump over other cards.' },
  { key: 'labyrinth', name: 'Labyrinth', val: 116, dirs: [O(1, 0, 's'), O(-1, 0, 's'), O(0, -1, 'sp'), O(0, 1, 'sp')], text: "Enemies to the Labyrinth's forward-diagonals are locked." },
  { key: 'martyr', name: 'Martyr', val: 108, dirs: [O(1, -1, 'sp'), O(1, 1, 'sp'), O(-1, -1, 's'), O(-1, 1, 's')], ability: 'Sacrifice', text: 'Discard this card. Flip an adjacent enemy.' },
  { key: 'minstrel', name: 'Minstrel', val: 104, dirs: [O(1, 0, 'ss'), O(0, -1, 'p'), O(0, 1, 'p'), O(-1, 0, 's'), O(-1, -1, 's'), O(-1, 1, 's')], ability: 'Inspire', text: 'Move any ally one space forward.' },
  { key: 'monarch', name: 'Monarch', val: 102, dirs: [O(1, 0, 's'), O(0, -1, 's'), O(0, 1, 's'), O(-1, 0, 's'), O(1, -1, 'p'), O(1, 1, 'p')], ability: 'Honour Guard', text: 'Deploy a card in an open space to either rear diagonal.' },
  { key: 'mystic', name: 'Mystic', val: 108, dirs: [O(1, 0, 'ss'), O(0, -1, 's'), O(0, 1, 's'), O(-1, 0, 's')], ability: 'Whisper', text: 'Move a diagonally-adjacent enemy one space in any direction.' },
  { key: 'pyro', name: 'Pyro', val: 116, dirs: [...DIAG('s'), O(1, 0, 'p'), O(-1, 0, 'p')], ability: 'Fireball', text: 'Capture a card two spaces to the front; ignore any card in between.' },
  { key: 'reflection', name: 'Reflection', val: 108, dirs: [O(1, 0, 'ss'), O(-1, 0, 'ss'), O(0, -1, 's'), O(0, 1, 's')], wrap: true, text: 'Moving left from the leftmost column moves the Reflection to the rightmost column of the same row, and vice versa.' },
  { key: 'revenant', name: 'Revenant', val: 124, dirs: DIAG('s'), ranged: [[1, 0], [-1, 0]], text: 'Moves on top of other cards, locking instead of capturing them. If captured with a card below it, both are captured.' },
  { key: 'stag', name: 'Stag', val: 104, dirs: [O(1, 0, 'sp'), O(0, -1, 's'), O(0, 1, 's'), O(1, -1, 's'), O(1, 1, 's'), O(-1, -1, 'p'), O(-1, 1, 'p')], ability: 'Promote', text: 'Deploy a card to the left, middle or right space of the row in front of your home row.' },
  { key: 'vampire', name: 'Vampire', val: 110, dirs: [O(1, -1, 'js'), O(1, 1, 'js'), O(-1, 0, 's'), O(-1, -1, 's'), O(-1, 1, 's')], text: 'An enemy directly in front of the Vampire is locked.' },
  { key: 'warden', name: 'Warden', val: 98, dirs: ORTH('s'), text: 'An ally in front of the Warden cannot be captured.' },
];
CARDS.forEach((c, i) => { c.id = i; });
export const N = CARDS.length;
export const ID = Object.fromEntries(CARDS.map(c => [c.key.toUpperCase(), c.id]));

// Solo deck: action order (C capture, R rally, A ability, M move) on one side, priority arrow on the other.
// Fronts and backs are paired as the sheets print (long-edge duplex). bearing: degrees clockwise from "up".
const ACT = ['CRAM', 'CRAM', 'CARM', 'CARM', 'CAMR', 'CMRA', 'CMRA', 'CMRA', 'CMAR', 'CMAR', 'CMAR', 'RCAM', 'RCAM', 'RCAM', 'RCMA', 'ACRM', 'ARCM', 'MRCA'];
const ARW = [90, 45, 0, 225, 180, 135, 180, 315, 270, 270, 315, 0, 135, 180, 225, 180, 45, 90];
export const SOLO = ACT.map((actions, i) => ({ n: i + 1, actions, bearing: ARW[i], cw: i < 9 }));
export const STARTERS = { A: ['ANGEL', 'BEACON', 'GUARDIAN', 'STAG'], B: ['HARBINGER', 'MONARCH', 'PYRO', 'VAMPIRE'] };
