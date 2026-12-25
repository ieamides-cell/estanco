// Lo que queda guardado en el aparato: solo cajas cerradas y el nombre del aparato.
const abrir = () => new Promise((ok, mal) => {
  const p = indexedDB.open('estanco', 1);
  p.onupgradeneeded = () => { p.result.createObjectStore('cajas'); p.result.createObjectStore('ajustes'); };
  p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error);
});
async function con(tienda, modo, hacer) {
  const bd = await abrir();
  try {
    return await new Promise((ok, mal) => {
      const t = bd.transaction(tienda, modo); let r;
      t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => mal(t.error);
      // Si algo falla a mitad, se deshace todo: no puede quedar borrado lo de antes sin haber puesto lo nuevo.
      try { r = hacer(...[tienda].flat().map((x) => t.objectStore(x))); } catch (e) { mal(e); t.abort(); }
    });
  } finally { bd.close(); }
}
export const guardarCaja = (caja) => con('cajas', 'readwrite', (s) => s.put(caja, caja.aparato));
export const leerCajas = () => con('cajas', 'readonly', (s) => s.getAll());
export const guardarAjuste = (k, v) => con('ajustes', 'readwrite', (s) => s.put(v, k));
// Cambia de llave de una vez: o quedan todas las cajas con la nueva, o ninguna.
export const mudar = (cajas, llave, aparato) => con(['cajas', 'ajustes'], 'readwrite', (c, a) => { c.clear(); for (const x of cajas) c.put(x, x.aparato); a.put(llave, 'llave'); a.put(aparato, 'aparato'); });
export const vaciar = () => con(['cajas', 'ajustes'], 'readwrite', (c, a) => { c.clear(); a.clear(); });
// Los tickets que faltan por subir, cerrados. Van con los ajustes: al vaciar el aparato también se borran.
export const guardarTicket = (t) => con('ajustes', 'readwrite', (s) => s.put(t, `ticket|${t.id}`));
export const quitarTicket = (id) => con('ajustes', 'readwrite', (s) => s.delete(`ticket|${id}`));
export const leerTickets = () => con('ajustes', 'readonly', (s) => s.getAll(IDBKeyRange.bound('ticket|', 'ticket|~')));
export const leerAjuste = (k) => con('ajustes', 'readonly', (s) => s.get(k));
