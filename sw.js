// Cache-first service worker: the whole game works offline. Bump VERSION when any file changes.
const VERSION = 'crownfell-v2';
const CARDS = ['angel', 'assassin', 'beacon', 'duke', 'guardian', 'harbinger', 'labyrinth', 'martyr', 'minstrel', 'monarch', 'mystic', 'pyro', 'reflection', 'revenant', 'stag', 'vampire', 'warden', 'crown'];
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest',
  ...['main', 'view', 'engine', 'solo', 'ai', 'aiworker', 'cards', 'rules'].map(f => `js/${f}.js`),
  'assets/mat.webp', 'assets/logo.webp', 'assets/crown.webp', 'assets/fonts/squada-one.woff',
  ...['icon-192', 'icon-512', 'maskable-512', 'apple-180'].map(f => `assets/icons/${f}.png`),
  ...CARDS.flatMap(c => [`assets/cards/${c}_b.webp`, `assets/cards/${c}_w.webp`]),
  ...Array.from({ length: 18 }, (_, i) => [`assets/solo/a${i + 1}.webp`, `assets/solo/p${i + 1}.webp`]).flat()];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('crownfell-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
