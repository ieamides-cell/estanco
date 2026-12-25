// Va dentro de un marco aislado: aquí no hay datos del estanco ni forma de llegar a ellos.
// Baja la lista pública de tiendas de Mercadona y devuelve las de un código postal. El código no sale del aparato.
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const cp = String(e.data?.cp ?? ''), s = document.createElement('script'), di = (x) => parent.postMessage(x, '*');
  s.referrerPolicy = 'no-referrer'; s.src = 'https://storage.googleapis.com/pro-bucket-wcorp-files/json/data.js';
  s.onerror = () => di({ fallo: true });
  s.onload = () => { const d = window.dataJson; di(Array.isArray(d?.tiendasFull) ? { creado: d.fechaCreacion, tiendas: d.tiendasFull.filter((t) => t.cp === cp).map((t) => ({ id: t.id, cp: t.cp, texto: `${t.lc}, ${t.dr}`, abre: t.in, cierra: t.fi, especiales: t.fs })) } : { fallo: true }); };
  document.head.append(s);
}, { once: true });
