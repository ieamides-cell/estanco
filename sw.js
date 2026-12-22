// Guarda el programa en el aparato para que se abra sin internet. Las cajas nunca pasan por aquí.
// Solo borra lo suyo: en la misma dirección puede haber otra aplicación, como la prueba del móvil.
const VERSION = 'estanco-20';
const PIEZAS = ['./', './index.html', './estilo.css', './app.js', './cofre.js', './dinero.js', './saca.js', './camino.js', './mirar.js', './leer.js', './archivos.js', './actuales.js', './carpeta.js', './viaje.js', './mudanza.js', './aparatos.js', './copia.js', './hojas.js', './excel.js', './respaldo.js', './mano.js', './prevision.js', './apuntar.js', './almacen.js', './puerta.js', './permiso.js', './pase.js', './qr.js', './drive.js', './conexion.js', './tickets.js', './foto.js', './conexion.json', './datos_inventados.json', './manifest.webmanifest', './icono-192.png', './icono-512.png', './icono-recortable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PIEZAS.map((p) => new Request(p, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^estanco-\d+$/.test(k) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/caja/')) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
