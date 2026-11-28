const cacheName = 'cut36-mobile-shell-v1';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(['./','./demo.js','./icon-192.png','./icon-512.png','./manifest.webmanifest','../site.css','../media/story.jpg','../media/signal.jpg'])));
});
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && !event.request.headers.has('range'))
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request).then(hit => hit || Response.error())));
});
