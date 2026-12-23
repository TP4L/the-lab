// Offline support: network first so updates arrive, the saved copy when the gym has no signal.
const CACHE = 'lab-coach-studio-v2';
const FILES = ['./', 'studio.css', 'manifest.webmanifest', ...['app', 'ui', 'gfx', 'store', 'content', 'court', 'pages', 'common', 'marks', 'playbook', 'fixit', 'board', 'freeze', 'calls', 'cards', 'studio', 'session'].map(f => `js/${f}.js`),
  ...['anton', 'archivo-black', 'inter-400', 'inter-600', 'crimson-italic', 'mono', 'mono-Bold'].map(f => `fonts/${f}.woff2`), 'brand/ring.webp', 'brand/snake.webp', 'brand/icon-192.png'];
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('lab-coach-studio-') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const r = await fetch(e.request, { signal: AbortSignal.timeout(6000) }); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch { return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./')) || Response.error(); }
  })());
});
