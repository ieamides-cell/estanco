// Guardar una copia, comprobarla y sacar los datos a Excel. Solo pantalla.
import { leerCopia, abrirCopia, estadoCopia, anotaCopia, copiaApuntada, fecha, sello } from './copia.js';
import { hojas } from './hojas.js';
import { libro } from './excel.js';
import { deCarpeta, copiar, recuperar, diceMios } from './originales.js';
import { carpetaAbierta } from './carpeta.js';
import * as almacen from './almacen.js';
import * as puerta from './puerta.js';

let ctx = null;
const $ = (id) => document.getElementById(id);
const di = (t, bien = false) => { $('avisoCopia').textContent = t; $('avisoCopia').classList.toggle('bien', bien); };
const aparatos = (n) => (n === 1 ? 'datos de 1 aparato' : `datos de ${n} aparatos`);
export const resumen = (cuando, cuantos) => `del ${fecha(cuando)}, con ${aparatos(cuantos)}`;

// Dónde guardar: en el ordenador se elige el sitio, y así se puede volver a leer. En el móvil va a Descargas.
const elegir = (nombre, description, tipo, ext) => (window.showSaveFilePicker ? window.showSaveFilePicker({ suggestedName: nombre, types: [{ description, accept: { [tipo]: [ext] } }] }) : null);
async function escribir(sitio, nombre, trozo) {
  if (!sitio) {
    const a = document.createElement('a'), url = URL.createObjectURL(trozo); a.href = url; a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return null;
  }
  const w = await sitio.createWritable();
  try { await w.write(trozo); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
  return sitio.getFile();
}
// Un botón cada vez. Si se cierra con llave a mitad, no se escribe nada en la pantalla.
async function conBoton(b, hacer) {
  const mio = ctx; if (!mio) return;
  b.disabled = true; di('');
  const dice = (...x) => { if (ctx) di(...x); };
  try { await hacer(mio, dice); } catch (e) {
    if (e.name === 'AbortError') dice(''); else if (e.dicho) dice(e.message);
    else { console.error(e); dice('No se ha podido guardar. Mira si el pincho sigue puesto y tiene sitio, y prueba otra vez'); }
  } finally { b.disabled = false; }
}

async function apuntarCopia(mio, c, d) {
  const x = { cuando: c.cuando, familia: c.llave.familia, aparatos: d.contenidos.size, danadas: d.danadas };
  if (!copiaApuntada(mio.contenidos, x)) await mio.marcar((antes) => anotaCopia(antes, x));
}
$('hacerCopia').addEventListener('click', (ev) => conBoton(ev.target, async (mio, dice) => {
  const nombre = `COPIA_ESTANCO_${sello(new Date().toISOString())}.json`, sitio = await elegir(nombre, 'Copia del estanco', 'application/json', '.json');
  dice('Guardando…', true);
  const c = await mio.copiar(); if (!c) return;
  const peros = [c.danadas ? `${c.danadas} caja(s) dañada(s) no han podido entrar.` : '', c.alDia ? '' : 'No había conexión: lleva lo último que tenía este aparato.'].filter(Boolean).join(' ');
  const f = await escribir(sitio, nombre, new Blob([c.texto], { type: 'application/json' }));
  if (!f) { dice(`La copia está en Descargas. Pásala al pincho, pulsa «Comprobar una copia» y elígela allí. Hasta entonces no la doy por hecha. ${peros}`); return; }
  // Se vuelve a leer del sitio donde se ha guardado: solo cuenta si está entera.
  const leida = await leerCopia(f), d = await abrirCopia(leida, c.maestra);
  await apuntarCopia(mio, leida, d);
  dice(`${d.danadas ? 'Copia guardada, pero no está entera' : 'Copia guardada y comprobada'}: ${resumen(leida.cuando, d.contenidos.size)}. Antes de sacar el pincho, expúlsalo. ${peros}`, !peros);
}));

$('comprobarCopia').addEventListener('click', () => $('archivoComprobar').click());
$('archivoComprobar').addEventListener('change', (ev) => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (f) conBoton($('comprobarCopia'), async (mio, dice) => {
    const c = await leerCopia(f), m = mio.llaveDe(c.llave.familia);
    if (!m) { dice('Esta copia se cerró con otra contraseña que este aparato no conoce. Aquí no la puedo comprobar'); return; }
    const d = await abrirCopia(c, m.maestra); await apuntarCopia(mio, c, d);
    dice(`${d.danadas ? 'La copia se puede abrir, pero no está entera' : 'La copia está bien'}: ${resumen(c.cuando, d.contenidos.size)}.${m.vieja ? ' Se abre con la contraseña de antes, no con la de ahora.' : ''}${d.danadas ? ` Al hacerla había ${d.danadas} caja(s) dañada(s) que no entraron.` : ''}`, !m.vieja && !d.danadas);
  });
});

$('sacarExcel').addEventListener('click', (ev) => conBoton(ev.target, async (mio, dice) => {
  const cuando = new Date().toISOString(), nombre = `${mio.verdad ? 'ESTANCO' : 'EJEMPLO_INVENTADO'}_${sello(cuando)}.xlsx`, tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const sitio = await elegir(nombre, 'Excel', tipo, '.xlsx');
  if (!ctx) return;
  const f = await escribir(sitio, nombre, new Blob([libro(hojas({ ...ctx.paraExcel(), cuando }), cuando)], { type: tipo }));
  dice(f ? 'Excel guardado. No lleva contraseña: guárdalo donde solo lo veas tú' : 'El Excel está en Descargas. No lleva contraseña: guárdalo donde solo lo veas tú', true);
}));

// ---- Los archivos originales. Van solos a Drive, cerrados, desde el ordenador donde está la carpeta. No se pide nada.
const MIOS = 'copiaOriginales', CADA = 20 * 36e5, DRIVE = { paquetes: () => puerta.paquetes(), bajar: (id) => puerta.bajarPaquete(id), subir: (...x) => puerta.subirPaquete(...x) };
let copiando = null, enMarcha = false;
const mirarMios = async () => { const t = await almacen.leerAjuste(MIOS); if (ctx) pintarMios(t); };
function pintarMios(t) {
  const { texto, mal } = diceMios(t, Date.now(), enMarcha); $('diceMios').textContent = texto; $('diceMios').classList.toggle('duda', mal); $('diceMios').hidden = !texto;
  const x = $('resumenCopia'); if (mal && !x.textContent) x.textContent = 'mira esto'; else if (!mal && x.textContent === 'mira esto') x.textContent = '';
  $('sitioRecuperar').hidden = !('showDirectoryPicker' in window && puerta.subeTickets());
}
async function unaCopia() {
  const mio = ctx, c = mio?.verdad && puerta.subeTickets() ? await carpetaAbierta() : null; if (!c) return;
  const t = await almacen.leerAjuste(MIOS) ?? {}, llave = mio.con().llave;
  const sigue = () => ctx?.familia === llave.familia, apunta = async (sabe) => { t.sabe = sabe; if (sigue()) await almacen.guardarAjuste(MIOS, t); };
  try {
    const hay = await deCarpeta(c); if (t.sello === hay.sello && t.familia === llave.familia && !t.faltan?.length && Date.now() - t.cuando < CADA) return;
    if (sigue()) { enMarcha = true; pintarMios(t); }
    const lista = await hay.lista(), diarios = lista.filter((a) => a.indice).length;
    const r = await copiar({ hay: lista, con: mio.con(), llaveDe: mio.llaveDe, drive: DRIVE, sabe: t.sabe, apunta, sigue }); if (!r) return;
    if (!hay.entera || diarios < (t.diarios ?? 0)) throw new Error('la carpeta de cada día no está entera'); // lo que había se ha copiado, pero no se da por comprobado
    Object.assign(t, { diarios, sello: hay.sello, familia: llave.familia, cuando: Date.now(), total: r.total - r.faltan.length, faltan: r.faltan, desde: null }); await apunta(t.sabe ?? {});
  } catch (e) { console.error(e); t.desde ??= Date.now(); await apunta(t.sabe ?? {}); } finally { enMarcha = false; }
  await mirarMios();
}
// Una copia a la vez, sin hacer esperar a nadie.
export const copiarOriginales = () => (copiando ??= unaCopia().catch((e) => { console.error(e); }).finally(() => { copiando = null; }));

$('recuperarMios').addEventListener('click', (ev) => conBoton(ev.target, async (mio, dice) => {
  const c = await window.showDirectoryPicker({ id: 'recuperar', mode: 'readwrite' });
  const r = await recuperar({ carpeta: c, drive: DRIVE, llaveDe: mio.llaveDe, sigue: () => Boolean(ctx), dice: (n, de) => dice(`Bajando ${n} de ${de}…`, true) }); if (!r) return;
  // La carpeta recuperada puede traer menos que la perdida: la copia empieza a contar otra vez desde ella.
  const t = await almacen.leerAjuste(MIOS); if (t?.diarios) { delete t.diarios; await almacen.guardarAjuste(MIOS, t); }
  const van = (n, que) => (n ? ` ${n === 1 ? 'Un paquete no se ha podido' : `${n} paquetes no se han podido`} ${que}.` : '');
  dice(`Recuperados ${r.archivos} archivos y comprobados uno a uno.${van(r.sinAbrir, 'abrir')}${r.sinBajar ? `${van(r.sinBajar, 'bajar')} Prueba otra vez en otra carpeta vacía.` : r.sirve ? ' Esa carpeta ya sirve para la aplicación.' : ' Faltan los Excel y su lista: no estaban en la copia. Díselo a Claude.'}`, !r.sinAbrir && !r.sinBajar && r.sirve);
}));

export function pintarRespaldo(nuevo) {
  ctx = nuevo; mirarMios();
  const e = estadoCopia(ctx.contenidos, ctx.familia, new Date().toISOString(), ctx.empezado);
  $('diceCopia').textContent = e.texto; $('resumenCopia').textContent = e.falta && ctx.verdad ? e.texto : '';
}
export function olvidarRespaldo() { ctx = null; di(''); $('diceMios').textContent = ''; $('diceMios').hidden = $('sitioRecuperar').hidden = true; $('diceCopia').textContent = $('resumenCopia').textContent = ''; }
