// Copia de seguridad: un solo archivo con todas las cajas del aparato, cerradas como están. Sin pantalla.
// Dentro va un índice, cerrado también, con la huella de cada caja: si falta una o se ha cambiado algo, se sabe.
import { abrirCaja, guarda, saca, b64 } from './cofre.js';

const TIPO = 'copia-estanco', MAXIMO = 300_000_000, DIAS = 31; // una copia al mes
const txt = new TextEncoder(), des = new TextDecoder();
const huella = async (x) => b64(await crypto.subtle.digest('SHA-256', txt.encode(JSON.stringify(x))));
const para = (llave, cuando) => `copia|1|${llave.familia}|${cuando}`;
// `dicho`: el mensaje es para la persona, no un fallo del programa.
const mal = (que) => { throw Object.assign(new Error(que), { dicho: true }); };
const ROTA = 'Esta copia está cortada o estropeada. No la uses y prueba con otra';
const dos = (n) => String(n).padStart(2, '0');
export const fecha = (iso) => { const t = new Date(iso); return `${t.getDate()}/${t.getMonth() + 1}/${t.getFullYear()} a las ${dos(t.getHours())}:${dos(t.getMinutes())}`; };
export const sello = (iso) => { const t = new Date(iso); return `${t.getFullYear()}-${dos(t.getMonth() + 1)}-${dos(t.getDate())}_${dos(t.getHours())}${dos(t.getMinutes())}`; };

// `cajas`: las que hay guardadas en el aparato. Una dañada no entra, y se dice cuántas son.
export async function hacerCopia({ maestra, llave, cajas, cuando }) {
  const van = [], indice = [], vistos = new Set(); let danadas = 0;
  if (!Array.isArray(cajas) || Number.isNaN(Date.parse(cuando))) mal(ROTA);
  for (const caja of cajas) {
    if (typeof caja?.aparato !== 'string' || !caja.aparato.trim()) mal(ROTA);
    if (vistos.has(caja.aparato)) mal('El mismo aparato figura dos veces. Revisa las cajas antes de guardar la copia');
    vistos.add(caja.aparato);
  }
  for (const caja of cajas) {
    try { const c = await abrirCaja(maestra, llave, caja);
      if (!Number.isSafeInteger(c?.vez) || c.vez < 0) throw new Error('Revisión de aparato sin identificar');
      indice.push({ aparato: caja.aparato, vez: c.vez, huella: await huella(caja) }); van.push(caja); } catch { danadas += 1; }
  }
  if (!van.length) mal('No hay nada que copiar');
  const dentro = { llave: await huella(llave), cajas: indice, danadas };
  return { cuando, cuantas: van.length, danadas, texto: JSON.stringify({ tipo: TIPO, version: 1, cuando, llave, indice: await guarda(maestra, txt.encode(JSON.stringify(dentro)), para(llave, cuando)), cajas: van }) };
}

// Mira si el archivo tiene la forma de una copia. Todavía no la abre.
export async function leerCopia(archivo) {
  const NO = 'Ese archivo no es una copia de esta aplicación';
  if (archivo.size > MAXIMO) mal(NO);
  const t = await archivo.text(); let c;
  try { c = JSON.parse(t); } catch { mal(t.startsWith(`{"tipo":"${TIPO}"`) ? ROTA : NO); }
  if (c?.tipo !== TIPO) mal(NO);
  if (c.version !== 1) mal('Esta copia es de una versión más nueva de la aplicación');
  if (!Array.isArray(c.cajas) || !c.llave?.familia || !c.indice || Number.isNaN(Date.parse(c.cuando))) mal(ROTA);
  return c;
}
// Cada caja lleva también su llave: si la del archivo está estropeada, se distingue de una contraseña equivocada.
export const llavesDe = (c) => [c.llave, ...c.cajas.map((x) => x?.llave).filter(Boolean)];

// La abre entera y lo comprueba todo. O está completa y sin tocar, o no vale.
export async function abrirCopia(c, maestra) {
  try {
    const d = JSON.parse(des.decode(await saca(maestra, c.indice, para(c.llave, c.cuando)))), contenidos = new Map();
    if (!Array.isArray(d.cajas) || !d.cajas.length || d.llave !== await huella(c.llave) ||
        d.cajas.length !== c.cajas.length || !Number.isSafeInteger(d.danadas) || d.danadas < 0) throw new Error('no coincide');
    for (const [i, caja] of c.cajas.entries()) {
      const ficha = d.cajas[i];
      if (typeof caja.aparato !== 'string' || !caja.aparato.trim() || contenidos.has(caja.aparato) ||
          ficha.aparato !== caja.aparato || ficha.huella !== await huella(caja)) throw new Error('no coincide');
      const info = await abrirCaja(maestra, c.llave, caja);
      if (!Number.isSafeInteger(info.vez) || info.vez < 0 || info.vez !== ficha.vez) throw new Error('revisión distinta');
      contenidos.set(caja.aparato, info);
    }
    return { cuando: c.cuando, contenidos, danadas: d.danadas };
  } catch { return mal(ROTA); }
}

// Se puede examinar una copia parcial, pero no convertirla en el estado del aparato.
export function exigirCopiaCompleta(d) {
  if (!d?.contenidos?.size || d.danadas !== 0) mal('La copia está incompleta. No se ha cargado nada. Conserva el archivo y busca una copia entera');
  return d;
}
export const hayCopiaPosterior = (contenidos, cuando) =>
  contenidos.some(x => Date.parse(x?.copia?.cuando) > Date.parse(cuando));

// Cómo va lo de las copias, mirando lo que han apuntado todos los aparatos. `falta`: toca hacer otra.
// Lo que queda apuntado de una copia ya comprobada. Una en la que faltaban datos no vale por una entera: se guarda aparte y no tapa la última buena.
export function anotaCopia(antes, { cuando, familia, aparatos, danadas }) {
  if (danadas) return { ...antes, parcial: antes?.parcial?.cuando > cuando ? antes.parcial : { cuando, familia, aparatos, danadas } };
  if (antes?.cuando > cuando) return antes;
  return { cuando, familia, aparatos, ...(antes?.parcial?.cuando > cuando ? { parcial: antes.parcial } : {}) };
}
// Si ya consta, en cualquier aparato, una como esa o más nueva.
export const copiaApuntada = (contenidos, { cuando, danadas }) => contenidos.some((c) => c.copia?.cuando >= cuando || (danadas && c.copia?.parcial?.cuando >= cuando));
export function estadoCopia(contenidos, familia, ahora, empezado = '') {
  const ultima = (xs) => xs.filter((x) => x?.cuando && x.cuando >= empezado).sort((a, b) => a.cuando.localeCompare(b.cuando)).at(-1);
  const u = ultima(contenidos.map((c) => c.copia)), mala = ultima(contenidos.map((c) => c.copia?.parcial));
  if (mala && !(u?.cuando >= mala.cuando)) return { falta: true, texto: `La copia en un pincho del ${fecha(mala.cuando)} no está entera: ${mala.danadas === 1 ? 'faltan los datos de una caja dañada' : `faltan los datos de ${mala.danadas} cajas dañadas`}. Guárdala, pero ${u ? `la última entera es del ${fecha(u.cuando)}` : 'todavía no hay ninguna entera'}` };
  if (!u) return { falta: true, texto: 'Falta la copia en un pincho: todavía no hay ninguna comprobada' };
  const hace = Math.floor((Date.parse(ahora) - Date.parse(u.cuando)) / 864e5);
  if (u.familia !== familia) return { falta: true, texto: `La última copia en un pincho, del ${fecha(u.cuando)}, se abre con la contraseña de antes. Haz otra` };
  return hace >= DIAS ? { falta: true, texto: `La última copia en un pincho es del ${fecha(u.cuando)}, hace ${hace} días. Toca hacer otra` } : { falta: false, texto: `La última copia en un pincho es del ${fecha(u.cuando)}` };
}
