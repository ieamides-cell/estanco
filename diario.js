// Los archivos descargados de cada día. En el ordenador, «Recoger lo de hoy» (traer.py) los guarda en DIARIO, dentro de la carpeta de los Excel, con su índice.
// Aquí se leen los que no se tenían, igual que si se metieran a mano. Solo se lee: no se cambia ni se borra ninguno.
import { leerArchivos, vigentes } from './archivos.js';
import { csv } from './leer.js';

const CARPETA = 'DIARIO', INDICE = 'INDICE.csv';
// Las clases que la aplicación sabe leer. Las demás se quedan guardadas para cuando sepa.
const LEE = new Set(['cierre', 'diario', 'strator', 'huchas', 'recogidas', 'ventas_maquinas', 'perdidas_maquinas', 'banco', 'recibos_pendientes', 'ventas_producto', 'existencias', 'pedido', 'factura_logista', 'existencias_maquina']);
const no = (e) => { if (e.name === 'NotFoundError') return null; throw e; };

// `vistos`: los que ya se abrieron y no traían nada, para no abrirlos otra vez. Devuelve null si no hay carpeta DIARIO.
export async function leerDiario(carpeta, lecturas, turnos, vistos = []) {
  const c = await carpeta.getDirectoryHandle(CARPETA).catch(no), h = await c?.getFileHandle(INDICE).catch(no); if (!h) return null;
  const [cab = [], ...filas] = csv(new Uint8Array(await (await h.getFile()).arrayBuffer())), [ih, ig, inombre, ic, ib] = ['Huella', 'Guardado', 'Nombre', 'Clase', 'Bajado'].map((t) => cab.indexOf(t));
  if ([ih, ig, inombre, ic, ib].includes(-1)) return { nuevas: [], res: [], vistos, malos: [], faltan: [], fallo: 'No entiendo el índice de los archivos de cada día' };
  const tengo = new Set([...lecturas.map((l) => l.id.replace(/[+#]+$/, '')), ...vistos]), meses = new Map(), abiertos = [], faltan = [], de = new Map();
  for (const f of filas) {
    const id = f[ih].slice(0, 32); if (!LEE.has(f[ic]) || tengo.has(id)) continue; tengo.add(id);
    const [mes, nombre] = f[ig].split('/'); if (!meses.has(mes)) meses.set(mes, await c.getDirectoryHandle(mes).catch(no));
    const a = await (await meses.get(mes)?.getFileHandle(nombre).catch(no))?.getFile(); if (!a) { faltan.push(f[inombre]); continue; }
    // La hora buena es la de cuando se bajó: al copiar la carpeta a otro disco, la del archivo puede cambiar.
    const x = new File([a], f[inombre], { lastModified: new Date(f[ib]).getTime() || a.lastModified }); de.set(x, id); abiertos.push(x);
  }
  const { res, nuevas } = abiertos.length ? await leerArchivos(abiertos, lecturas, turnos) : { res: [], nuevas: [] }, dan = new Set(nuevas.map((l) => l.id.replace(/[+#]+$/, '')));
  // De lo que hay en cada máquina vale solo la última foto: las demás se dan por vistas, para que lo guardado no engorde cada día.
  const fotos = new Set(abiertos.filter((x, i) => /^Lo que hay en /.test(res[i].texto)).map((x) => de.get(x))), v = vigentes([...lecturas, ...nuevas]), quedan = nuevas.filter((l) => l.tipo !== 'existencias' || v.get(l.clave).id === l.id);
  // Los que dan error van aparte: se dicen una vez, al tocar «Actualizar», y después se dan por vistos.
  const ids = (bien) => abiertos.filter((x, i) => bien(res[i].estado) && (!dan.has(de.get(x)) || fotos.has(de.get(x)))).map((x) => de.get(x));
  return { nuevas: quedan, res, faltan, vistos: [...vistos, ...ids((e) => e !== 'error')], malos: ids((e) => e === 'error'), fallo: '' };
}
export const leidosDe = (res) => res.filter((r) => ['nuevo', 'cambia'].includes(r.estado) || r.estado === 'aparte').length;
