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
export const guardarCorte=(caja,indice)=>indice?
  con(['cajas','ajustes'],'readwrite',(c,a)=>{
    const puesta=c.put(caja,caja.aparato);
    a.put(indice,'vistosDiario');
    return puesta;
  }):guardarCaja(caja);
export const leerCajas = () => con('cajas', 'readonly', (s) => s.getAll());
export const guardarAjuste = (k, v) => con('ajustes', 'readwrite', (s) => s.put(v, k));
const ponerBorradores = (a, datos) => {
  for (const k of ['medias', 'mediaCaja']) if (Object.hasOwn(datos, k)) a.put(datos[k], k);
};
export const guardarBorradores = (datos, familia) => con('ajustes', 'readwrite', (a) => {
  // Una escritura tardía no puede reponer datos en un aparato retirado
  // ni reemplazar los borradores si otra ventana ya cambió la contraseña.
  const actual = a.get('llave');
  actual.onsuccess = () => { if (actual.result?.familia === familia) ponerBorradores(a, datos); };
});
// No descartar un borrador distinto del que vio la persona. Las lecturas y
// el cambio van en la misma transacción. Si otra ventana se adelantó, se anula.
const cotejar = (a, condiciones, hacer) => {
  if (!condiciones) return hacer();
  const claves = Object.keys(condiciones.originales);
  const siguiente = () => {
    if (!claves.length) return hacer();
    const k = claves.shift(), p = a.get(k);
    p.onsuccess = () => {
      if (JSON.stringify(p.result) !== JSON.stringify(condiciones.originales[k])) return a.transaction.abort();
      siguiente();
    };
  };
  const actual = a.get('llave');
  actual.onsuccess = () => {
    if (actual.result?.familia !== condiciones.familia) return a.transaction.abort();
    siguiente();
  };
};
export const descartarBorrador = (k, original, familia) => con('ajustes','readwrite',a => {
  if (!['medias','mediaCaja'].includes(k) || !original) throw new Error('Borrador desconocido');
  cotejar(a, { originales:{[k]:original}, familia }, () => a.put(null,k));
});
// Último recurso. Comprobar y crear en la misma transacción, incluso sin Web Locks.
// Nunca sustituir cajas, una conexión o restos de una apertura a medias.
export async function iniciarVacio(caja, llave) {
  let creado = false;
  await con(['cajas', 'ajustes'], 'readwrite', (c, a) => {
    const n = c.count();
    n.onsuccess = () => {
      if (n.result) return;
      const ajustes = a.openCursor();
      ajustes.onsuccess = () => {
        const fila = ajustes.result;
        if (fila) {
          if (String(fila.key).startsWith('gusto|') ||
              (['pase', 'ida', 'google'].includes(fila.key) && fila.value === null)) fila.continue();
          return;
        }
        c.add(caja, caja.aparato);
        a.add(llave, 'llave');
        a.add(caja.aparato, 'aparato');
        creado = true;
      };
    };
  });
  return creado;
}

// Olvidar un intento de conexión que ya no se puede terminar. Solo en un aparato sin cajas, solo ese dato
// y solo si `vale` lo confirma al leerlo: otra ventana puede haber empezado uno nuevo.
export async function quitarIda(vale) {
  let quitada = false;
  await con(['cajas', 'ajustes'], 'readwrite', (c, a) => {
    const n = c.count();
    n.onsuccess = () => {
      if (n.result) return;
      const p = a.get('ida');
      p.onsuccess = () => { if (p.result && vale(p.result)) { a.put(null, 'ida'); quitada = true; } };
    };
  });
  return quitada;
}

// Cajas, llave y borradores locales cambian en la misma transacción.
export const mudar = (cajas, llave, aparato, borradores = {}, condiciones) => con(['cajas', 'ajustes'], 'readwrite', (c, a) => {
  cotejar(a, condiciones, () => {
    c.clear(); for (const x of cajas) c.put(x, x.aparato);
    a.put(llave, 'llave'); a.put(aparato, 'aparato'); ponerBorradores(a, borradores);
  });
});
export const vaciar = () => con(['cajas', 'ajustes'], 'readwrite', (c, a) => { c.clear(); a.clear(); });
// Los tickets que faltan por subir, cerrados. Van con los ajustes: al vaciar el aparato también se borran.
export const guardarTicket = (t) => con('ajustes', 'readwrite', (s) => s.put(t, `ticket|${t.id}`));
export const quitarTicket = (id) => con('ajustes', 'readwrite', (s) => s.delete(`ticket|${id}`));
export const leerTickets = () => con('ajustes', 'readonly', (s) => s.getAll(IDBKeyRange.bound('ticket|', 'ticket|~')));
export const leerAjuste = (k) => con('ajustes', 'readonly', (s) => s.get(k));
