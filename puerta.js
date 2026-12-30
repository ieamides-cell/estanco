// Puerta por la que viajan las cajas cerradas. Hay dos: Google Drive, si está puesto en conexion.json,
// y un almacén de ensayo que solo existe en este ordenador. Sin ninguna, lo apuntado se queda en el aparato.
import * as almacen from './almacen.js';
import { guarda, saca, abrirLlave } from './cofre.js';
import { ida, revisar, canjear, renovar, hayGoogle, vencida, RETIRADO, NO_VALE } from './permiso.js';
import { hacerPase, leerPase, abrirPase } from './pase.js';
import { abrirDrive } from './drive.js';

const cliente = await fetch(new URL('./conexion.json', import.meta.url)).then((r) => r.json()).then((c) => typeof c?.cliente === 'string' ? c.cliente.trim() : '', () => '');
export const conGoogle = !!cliente;
// En la página publicada no hay almacén de ensayo: allí no se pide ni se manda ninguna caja sin Google.
export const ENSAYO = !conGoogle && /^(localhost|127\.0\.0\.1|.+\.localhost)$/.test(location.hostname);
export let hayAlmacen = ENSAYO || (conGoogle && !!(await almacen.leerAjuste('google'))?.puesto);

// ---- El permiso de Google de este aparato
const aqui = new URL('./', location.href).href, PARA = 'google|1';
// tengo: { secreto, refresco, acceso, caduca, cuenta, antes }. antes: la cuenta de la que se viene, si no es la misma.
// caido: hay que volver a conectar. malo: Google no acepta el secreto; no se borra, por si fuera un fallo suyo.
let tengo = null, caido = false, malo = false, mias = null; // mias: { maestra, llave } de la contraseña puesta
let pase = conGoogle ? await almacen.leerAjuste('pase') ?? null : null; // el que se ha recibido de otro aparato
let usado = null; // el número del pase con el que se ha entrado, para que no valga otra vez
export const paseUsado = () => usado;
let pendiente = null, llegada = null, vez = 0, renovando = null; // pendiente: lo que trajo la vuelta de Google. Solo en memoria
export const estado = () => ({ conGoogle, puesto: hayAlmacen, dentro: !!tengo?.refresco, caido, malo, conSecreto: !!tengo?.secreto, pase: !!pase, pendiente: !!pendiente, cuenta: tengo?.cuenta ?? '', antes: tengo?.antes ?? '', familia: mias?.llave.familia ?? '' });

async function guardar() {
  const { secreto, refresco, cuenta, antes } = tengo;
  await almacen.guardarAjuste('google', { ...await guarda(mias.maestra, new TextEncoder().encode(JSON.stringify({ secreto, refresco, cuenta, antes })), PARA), puesto: !!refresco });
}
async function acceso(otro = false) {
  const mio = tengo;
  if (!mio?.refresco || caido) throw Object.assign(new Error(RETIRADO), { dicho: caido });
  if (!otro && mio.acceso && Date.now() < mio.caduca) return mio.acceso;
  if (malo) throw Object.assign(new Error(NO_VALE), { dicho: true });
  renovando ??= renovar(cliente, mio.secreto, mio.refresco).then(async (n) => { const cambia = n.refresco !== mio.refresco; Object.assign(mio, n); if (cambia && tengo === mio && mias) await guardar(); }, (e) => { if (tengo === mio) { if (e.retirado) caido = true; if (e.secreto) malo = true; } throw e; }).finally(() => { renovando = null; });
  await renovando; return mio.acceso;
}
const drive = conGoogle && abrirDrive({ acceso, conocidas: almacen.leerCajas });

// Se va a la página de Google y se vuelve a esta. Devuelve false si no hay conexión.
export async function conectar() {
  if (!await hayGoogle()) return false;
  const { apunte, url } = await ida(cliente, aqui);
  await almacen.guardarAjuste('ida', apunte); location.assign(url); return true;
}
// Al arrancar: si se viene de Google, lo apunta. Falta la contraseña: sin ella no se abre el secreto, y sin él Google no termina.
export function vuelta() {
  const q = new URLSearchParams(location.search);
  if (!conGoogle || !q.has('state') || !(q.has('code') || q.has('error'))) return null;
  history.replaceState(null, '', aqui);
  return llegada = (async () => {
    const apunte = await almacen.leerAjuste('ida'); await almacen.guardarAjuste('ida', null);
    pendiente = revisar({ apunte, q });
  })();
}
// Un intento que no volvió: «viva» mientras Google pueda devolverlo; «vencida» cuando ya no se podría terminar.
export async function aMedias() { const a = await almacen.leerAjuste('ida'); return !a ? '' : vencida(a) ? 'vencida' : 'viva'; }
export const abandonarIda = () => almacen.quitarIda(vencida);
export const llegando = async () => { await llegada?.catch(() => {}); };
async function terminar() {
  const p = pendiente, de = tengo.antes || tengo.cuenta; pendiente = null;
  try { Object.assign(tengo, await canjear({ cliente, secreto: tengo.secreto, aqui, ...p })); } catch (e) { if (e.secreto) malo = true; throw e; }
  caido = malo = false; hayAlmacen = true; tengo.cuenta = await drive.cuenta().catch(() => '');
  // Con otra cuenta, este aparato se quedaría solo sin que nadie lo notara: hay que decirlo.
  tengo.antes = de && tengo.cuenta && de !== tengo.cuenta ? de : '';
}
const enClaro = (e) => { if (!e.dicho) console.error(e); return e.dicho ? e.message : 'No se ha podido terminar la conexión con Google. Prueba otra vez'; };

// Con la contraseña puesta: saca el secreto y el permiso que había, y termina la conexión si se viene de Google.
// Devuelve lo que ha fallado, para decirlo. La aplicación se abre igual.
export async function abrir(maestra, llave, antes = []) {
  if (!conGoogle) return '';
  const v = vez += 1; await llegando(); if (v !== vez) return '';
  const vivas = [{ familia: llave.familia, maestra }, ...antes], c = await almacen.leerAjuste('google'); let ya = null, nuevo = null, fallo = '';
  // Si la contraseña cambió y no dio tiempo a guardarlo con la nueva, está cerrado con la de antes.
  if (c) for (const x of vivas) try { ya = JSON.parse(new TextDecoder().decode(await saca(x.maestra, c, PARA))); break; } catch { /* con esa no se abre */ }
  const suya = pase && vivas.find((x) => x.familia === pase.llave.familia), abierto = suya && await abrirPase(suya.maestra, pase);
  // Si con ese pase ya se ha entrado en este aparato, no importa que caduque mientras tanto.
  if (abierto && (!abierto.caducado || abierto.id === usado)) { nuevo = abierto.secreto; usado = abierto.id; } else if (abierto) { fallo = 'El código de conexión ha caducado. Haz otro en un aparato conectado'; pase = null; await almacen.guardarAjuste('pase', null); }
  if (v !== vez) return '';
  mias = { maestra, llave };
  if (tengo) { const de = ya?.antes || ya?.cuenta; if (de && tengo.cuenta) tengo.antes = de !== tengo.cuenta ? de : ''; } // recién conectado con un pase
  else if (ya) { tengo = ya; caido = false; } else if (nuevo) { tengo = {}; caido = !!c?.puesto; } else { caido = !!c?.puesto; return fallo || (pendiente ? 'Para terminar la conexión falta el secreto de Google' : ''); }
  if (nuevo) { tengo.secreto = nuevo; malo = false; }
  if (pendiente && tengo.secreto) { try { await terminar(); } catch (e) { fallo = enClaro(e); } if (v !== vez) return ''; }
  await guardar(); if (pase) { pase = null; await almacen.guardarAjuste('pase', null); }
  return fallo;
}
export function cerrar() { vez += 1; tengo = mias = usado = null; caido = malo = false; }
// Este aparato deja de estar conectado. En Google no se borra nada y los demás siguen. El secreto se queda, por si vuelve.
export async function desconectar() { tengo = { secreto: tengo?.secreto }; caido = malo = false; hayAlmacen = false; if (tengo.secreto) await guardar(); else await almacen.guardarAjuste('google', null); }
export async function olvidar() { cerrar(); pase = pendiente = null; if (conGoogle) { for (const k of ['google', 'pase', 'ida']) await almacen.guardarAjuste(k, null); hayAlmacen = false; } }

// ---- El secreto de Google
// Se escribe solo en el primer aparato. Devuelve el fallo, o nada si queda guardado.
export async function ponerSecreto(t) {
  const s = t.trim();
  if (/\.apps\.googleusercontent\.com$/.test(s)) return 'Eso es el identificador. Falta el secreto, que es el otro';
  if (!/^[\w-]{20,100}$/.test(s)) return 'Eso no parece el secreto. Cópialo entero, sin nada más';
  tengo = { ...tengo, secreto: s }; malo = false; await guardar(); return '';
}
// Para que otro aparato pueda conectarse: el enlace que va en el código QR. Cada vez es uno nuevo, vale un día y para un aparato.
export const enlace = async () => `${aqui}#pase=${await hacerPase(mias.maestra, mias.llave, tengo.secreto)}`;
// Al arrancar: si se viene de un código QR, lo guarda. true: recibido; false: no ha llegado entero; null: no se viene de ahí.
export async function recibir() {
  if (!conGoogle || !location.hash.startsWith('#pase=')) return null;
  const p = leerPase(location.hash.slice(6)); history.replaceState(null, '', location.pathname + location.search);
  if (!p) return false;
  pase = p; await almacen.guardarAjuste('pase', p); return true;
}
// El pase no vale: este aparato vuelve a estar como antes de recibirlo.
export async function rechazarPase() { await tirarPase(); caido = malo = false; hayAlmacen = false; }
export async function tirarPase() { pase = pendiente = tengo = usado = null; await almacen.guardarAjuste('pase', null); }
// Sin nada abierto todavía: con la contraseña abre el pase y termina la conexión. Devuelve 'bien', 'caducado' o 'no' si esa contraseña no lo abre.
export async function entrarConPase(clave) {
  await llegando(); const m = pase && await abrirLlave(clave, pase.llave), p = m && await abrirPase(m, pase);
  if (!p) return 'no';
  if (p.caducado) return 'caducado';
  tengo = { ...tengo, secreto: p.secreto }; usado = p.id;
  if (pendiente) await terminar();
  return 'bien';
}

// ---- El almacén de ensayo. Una caja ilegible no impide leer las demás: se devuelve como null.
// El dueño va en el nombre: caja_DUEÑO.json, o copia_DUEÑO.QUIEN_LA_DEJA.json
const BASE = './caja/';
const ensayo = {
  async traer() {
    const r = await fetch(BASE, { cache: 'no-store' });
    if (!r.ok) throw new Error('sin puerta');
    return Promise.all((await r.json()).map(async (n) => {
      const c = await fetch(BASE + encodeURIComponent(n), { cache: 'no-store' }), duenno = n.replace(/^(caja|copia)_/, '').split('.')[0], suya = n.startsWith('caja_');
      if (!c.ok) throw new Error('sin puerta');
      try { return { duenno, suya, caja: await c.json() }; } catch { return { duenno, suya, caja: null }; }
    }));
  },
  async subir(nombre, caja) { if (!(await fetch(BASE + nombre, { method: 'PUT', body: JSON.stringify(caja) })).ok) throw new Error('sin puerta'); },
  llevar: (caja) => ensayo.subir(`caja_${caja.aparato}.json`, caja),
  dejarCopia: (caja, yo) => ensayo.subir(`copia_${caja.aparato}.${yo}.json`, caja),
};
export const { traer, llevar, dejarCopia, numeroDeTicket, subirTicket, paquetes, bajarPaquete, subirPaquete } = conGoogle ? drive : ensayo;
// Los tickets y los archivos originales solo suben a Drive: el almacén de ensayo no los guarda.
export const subeTickets = () => conGoogle && hayAlmacen && !!tengo?.refresco && !caido && !malo;
