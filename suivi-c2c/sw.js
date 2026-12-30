// Change ce numéro à chaque mise à jour des fichiers.
const VERSION = 'c2c-v1';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'import.js', 'pdf.min.js', 'pdf.worker.min.js',
  'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-maskable.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('c2c-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
