// Pone al día este aparato con los demás. Cada aparato escribe solo SU caja.
// Si la caja de otro falta, está dañada o es más vieja que la que hay aquí, se deja una copia
// en un archivo aparte: nunca encima, porque su dueño puede estar subiendo una más nueva.
import { masNueva } from './archivos.js';

// De esto solo vale lo último, y lo viejo se quita al leer lo nuevo. La copia de fuera todavía lo tiene: no se recupera, o la caja crecería sin parar.
const SOLO_LO_ULTIMO = new Set(['actuales', 'calendario', 'super', 'existencias']);
// Un registro con una anotación posterior al comienzo de la caja se ha leído después de ese comienzo,
// diga lo que diga el reloj del aparato. Si todo lo anotado es anterior, decide la hora de lectura, como en lo demás.
const enHora = (t) => { const d = new Date(t ?? ''); return Number.isNaN(+d) ? '' : d.toISOString(); };
const deAhora = (x, desde) => (x.creado ?? x.leido ?? '') >= desde || (x.tipo === 'actuales' && x.clave === 'libro' && enHora(x.cuando) >= desde);
// El dueño junta lo suyo que encuentre fuera y aquí no esté. Dice si ha cambiado algo.
export function fundir(mia, fuera) {
  const desde = mia.datos?.empezado ?? '';
  let cambia = false;
  for (const k of ['apuntes', 'lecturas', 'manuales']) {
    const tengo = new Set((mia[k] ??= []).map((x) => x.id));
    // El registro se compara con la regla de la cuenta (anotación y número de líneas), no con el reloj del aparato.
    const cual = (x) => (['existencias', 'actuales'].includes(x.tipo) ? x.clave : x.tipo), gana = (y, x) => (x.tipo === 'actuales' ? masNueva(y, x) === y : y.leido >= x.leido), pasada = (x) => k === 'lecturas' && SOLO_LO_ULTIMO.has(x.tipo) && mia[k].some((y) => cual(y) === cual(x) && gana(y, x));
    const nuevos = (fuera[k] ?? []).filter((x) => !tengo.has(x.id) && !pasada(x) && deAhora(x, desde));
    if (nuevos.length) { mia[k].push(...nuevos); cambia = true; }
  }
  if (!mia.datos && fuera.datos) { mia.datos = fuera.datos; cambia = true; }
  // La revisión cuenta los guardados de este aparato. Tiene que seguir subiendo o los demás no aceptarían los siguientes.
  if (fuera.vez > mia.vez) { mia.vez = fuera.vez; cambia = true; }
  return cambia;
}

// `de` dice qué es para este aparato la contraseña de cada caja (mudanza.js).
export async function viajar({ yo, familia, de = async (l) => ({ es: l?.familia === familia ? 'igual' : 'ajena' }), mia, otras, abre, guardarMia, almacen, puerta }) {
  const fuera = new Map(), malas = new Set(), ajenas = new Set(), viejas = new Set(), hermanas = [];
  let recuperado = false;
  const todas = await puerta.traer(), que = await Promise.all(todas.map(({ caja }) => (!caja ? { es: 'igual' } : caja.version === 1 ? de(caja.llave) : { es: 'ajena' })));
  // Si la contraseña ha cambiado en otro aparato, con la vieja ya no se lee ni se sube nada.
  const cambios = que.filter((q) => q.es === 'nueva').sort((a, b) => a.aviso.desde.localeCompare(b.aviso.desde));
  if (cambios.length) return { cambios };
  for (const [i, { duenno, caja, suya = true }] of todas.entries()) {
    // De antes de un cambio: ese aparato todavía no tiene la contraseña nueva. Lo que suba con la vieja no se lee.
    if (que[i].es === 'vieja') { if (suya && duenno !== yo) viejas.add(duenno); continue; }
    if (que[i].es === 'hermana') { hermanas.push({ ...que[i], duenno }); ajenas.add(duenno); continue; }
    // De otra versión o de otra contraseña: no es nuestra, no se toca.
    if (que[i].es === 'ajena') { ajenas.add(duenno); continue; }
    let c;
    try { c = await abre(caja); } catch { malas.add(duenno); continue; }
    if (caja.aparato === yo) { recuperado = fundir(mia, c) || recuperado; continue; }
    fuera.set(caja.aparato, Math.max(c.vez, fuera.get(caja.aparato) ?? -1));
    // Una copia vieja no pisa a una más nueva que ya se había recibido.
    if ((otras.get(caja.aparato)?.vez ?? -1) >= c.vez) continue;
    await almacen.guardarCaja(caja); otras.set(caja.aparato, c);
  }
  if (recuperado) await guardarMia();
  const cajas = await almacen.leerCajas(), propia = cajas.find((c) => c.aparato === yo);
  if (propia) await puerta.llevar(propia);
  let copias = 0;
  for (const caja of cajas) {
    const suya = otras.get(caja.aparato);
    if (caja.aparato === yo || !suya || ajenas.has(caja.aparato) || (fuera.get(caja.aparato) ?? -1) >= suya.vez) continue;
    await puerta.dejarCopia(caja, yo); copias += 1;
  }
  return { copias, recuperado, viejas: [...viejas], hermanas, sinAbrir: ajenas.size - new Set(hermanas.map((h) => h.duenno)).size + [...malas].filter((d) => d !== yo && !otras.has(d)).length };
}
