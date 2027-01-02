// Guarda el programa en el aparato para que se abra sin internet. Las cajas nunca pasan por aquí.
// Solo borra lo suyo: en la misma dirección puede haber otra aplicación, como la prueba del móvil.
const VERSION = 'estanco-64';
const PIEZAS = ['./ejercicio.js', './', './index.html', './estilo.css', './app.js', './verclave.js', './cofre.js', './dinero.js', './saca.js', './conciliar.js', './jornada.js', './inventario.js', './ciclo.js', './soportes.js', './plaza.js', './plaza.css', './plaza.svg', './camino.js', './margen.js', './plan.js', './mirar.js', './leer.js', './integridad.js', './confirmar.js', './crear.js', './consulta.js', './operador.js', './lote.js', './validacion.js', './expediente.js', './fiscal.js', './hipotesis.js', './archivos.js', './origen.js', './cajero.js', './actuales.js', './carpeta.js', './viaje.js', './mudanza.js', './aparatos.js', './copia.js', './originales.js', './hojas.js', './excel.js', './respaldo.js', './mano.js', './corte.js', './hoy.js', './portada.js', './pantallas.js', './semana.js', './deja.js', './libro.js', './logista.js', './maquinas.js', './gastos.js', './movimientos.js', './diario.js', './dibujo.js', './calendario.js', './arqueo.js', './donde.js', './medias.js', './motor.js', './agenda.js', './pregunta.js', './super.html', './super.js', './prevision.js', './ritmo.js', './apuntar.js', './almacen.js', './puerta.js', './permiso.js', './pase.js', './qr.js', './drive.js', './conexion.js', './tickets.js', './foto.js', './compartir.js', './billetes.js', './guia.js', './apuntado.js', './ultimo.js', './personas.js', './quien.js', './relato.js', './desde.js', './pasadas.js', './gemelos.js', './version.js', './conexion.json', './datos_inventados.json', './manifest.webmanifest', './icono-192.png', './icono-512.png', './icono-recortable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PIEZAS.map((p) => new Request(p, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^estanco-\d+$/.test(k) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// Lo que manda otra aplicación del móvil con «Compartir». Se deja aparte hasta que se ponga la contraseña.
async function recibe(q) {
  const fs = (await q.formData()).getAll('archivos').filter((f) => typeof f === 'object' && f.size).slice(0, 30); await caches.delete('estanco-compartido');
  const c = await caches.open('estanco-compartido');
  for (const [i, f] of fs.entries()) await c.put(`./compartido/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-nombre': encodeURIComponent(f.name), 'x-cuando': String(Date.now()) } }));
  return Response.redirect('./?ir=compartido', 303);
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.href === new URL('compartir', self.registration.scope).href) return e.respondWith(recibe(e.request));
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/caja/')) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
