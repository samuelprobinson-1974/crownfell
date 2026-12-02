const I = {
  std: '<path d="M2 14 8 3l6 11z" fill="#09a0d4"/>', jump: '<path d="M2.500 13.500 8 3.500l5.500 10z" fill="none" stroke="#09a0d4" stroke-width="2"/>',
  pas: '<path d="M8 14V4M3 8l5-5 5 5" fill="none" stroke="#777" stroke-width="3"/>', x: '<path d="M2 2l12 12M14 2 2 14" stroke="#e51d48" stroke-width="3"/>',
  lock: '<path d="M4.500 8V5a3.500 3.500 0 0 1 7 0v3" fill="none" stroke="#e51d48" stroke-width="2"/><rect x="2.500" y="7.500" width="11" height="7.500" fill="#e51d48"/>', sh: '<path d="M8 1 14 3v4c0 4-3 6.500-6 8-3-1.500-6-4-6-8V3z" fill="#777"/>',
};
const ic = k => `<span class="ico"><svg viewBox="0 0 16 16">${I[k]}</svg></span>`;
export const RULES = `<h2>How to play</h2>
<p><b>Goal:</b> capture or lock every enemy card on the board. Your opponent loses even with cards left in hand.</p>
<h3>Setup</h3>
<p>The crown is flicked to set colours. Eight cards are dealt; White picks first and you alternate until each side has four. Black takes the first turn.</p>
<h3>On your turn, do one thing</h3>
<ul><li><b>Deploy</b> a card from your hand to an empty space in your home row.</li>
<li><b>Move</b> a card by its diagram. Landing on an enemy captures it. You may not pass through cards unless the card says so, you may capture only one card per turn, and the second of two arrows is optional.</li>
<li><b>Activate</b> a named ability on one of your cards in play.</li></ul>
<h3>Icons</h3>
<p>${ic('std')}<b>Standard move:</b> one space.</p>
<p>${ic('jump')}<b>Jump move:</b> one space; if another arrow follows, you may pass through a card.</p>
<p>${ic('pas')}<b>Passive move:</b> one space, empty spaces only.</p>
<p>${ic('x')}<b>Ranged capture:</b> after or instead of moving.</p>
<p>${ic('lock')}<b>Lock:</b> enemies there cannot move or use abilities. Another card may still move them.</p>
<p>${ic('sh')}<b>Protect:</b> allies there cannot be captured.</p>
<h3>Rally</h3>
<p>When your card stops on the crown space you may take one rally action. Passing through does not count.</p>
<ul><li><b>Revive:</b> take any card from the discard pile into your hand, in your colour.</li><li><b>Deploy:</b> place a card from your hand in your home row.</li><li><b>Direct:</b> move another ally one space in any direction, without capturing.</li></ul>
<h3>Last Stand (solo)</h3>
<ul><li>You are Black with four cards, against thirteen. The enemy goes first.</li>
<li>Each white card acts once: nearest row first, left to right. A solo card lists its actions; it takes the first one it can. The priority arrow picks between options, rotating until it finds one.</li>
<li>The enemy then deploys one card beside its deck.</li>
<li>You take up to two actions per turn and may use the same card twice. You cannot revive.</li>
<li>Your score is enemy cards captured plus those locked. Capture or lock them all to win.</li></ul>
<h3>Using the app</h3>
<ul><li>Tap a card, then a highlighted space. Blue moves, red captures, purple covers (Revenant), teal deploys.</li>
<li>Use the panel button for abilities.</li><li>Tap an enemy card to see where it can move.</li><li>Press and hold any card to see it full size. Tap the discard pile to look through it.</li></ul>
<h3>Rulings used where the rules are silent</h3>
<ul><li>After capturing with the first of two arrows, you may still take the second step onto an empty space.</li>
<li>A locked or covered card's lock and protect icons stop working.</li>
<li>Whisper moves an enemy to an empty space and never triggers a rally. Guide, Command and Inspire onto the crown do.</li>
<li>Command and Inspire may capture. Fireball and ranged captures respect protection.</li>
<li>A player with no legal action passes. In Last Stand, that ends the game.</li>
<li>Last Stand does not end early if you clear the board while the enemy deck still has cards.</li></ul>`;
