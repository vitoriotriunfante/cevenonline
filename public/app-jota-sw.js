// Service worker da Central JOTA (10/12/2026): so existe para o navegador oferecer "instalar aplicativo".
// Nao guarda nada em cache: tudo vem sempre do site (dados ao vivo).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
