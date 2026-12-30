self.addEventListener('push', (e) => {
  const d = e.data.json();
  e.waitUntil(self.registration.showNotification('Garagem da Família', { body: d.texto, data: d.url }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data || '/'));
});

// Abre o app mesmo sem internet (rede primeiro, cópia guardada se falhar)
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('app').then((c) => c.addAll(['/', '/rota.js']))); });
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  const chave = u.pathname === '/' ? '/' : e.request;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open('app').then((c) => c.put(chave, copia)); }
    return r;
  }).catch(() => caches.match(chave)));
});
