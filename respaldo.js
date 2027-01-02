// Guardar una copia, comprobarla y sacar los datos a Excel. Solo pantalla.
import { leerCopia, abrirCopia, hayCopiaPosterior, estadoCopia, anotaCopia, copiaApuntada, fecha, sello } from './copia.js';
import { hojas } from './hojas.js';
import { libro } from './excel.js';
import { controlCarpeta, deCarpeta, copiar, recuperar, diceMios } from './originales.js';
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
    const d = await abrirCopia(c, m.maestra), anterior = hayCopiaPosterior(mio.contenidos, c.cuando);
    await apuntarCopia(mio, c, d);
    dice(`${d.danadas ? 'La copia se puede abrir, pero no está entera' : 'La copia está bien'} · ${resumen(c.cuando, d.contenidos.size)}.${anterior ? ' Consta otra copia completa más reciente.' : ' Comprueba que sea la fecha que necesitas.'}${m.vieja ? ' Se abre con la contraseña de antes, no con la de ahora.' : ''}${d.danadas ? ` Al hacerla había ${d.danadas} caja(s) dañada(s) que no entraron.` : ''}`, !m.vieja && !d.danadas && !anterior);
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
    const hay = await deCarpeta(c);
    if (hay.enCurso) return;
    if (hay.pendiente) throw Object.assign(new Error('La recuperación está pendiente de revisión. Conservo la copia anterior'),{dicho:true});
    const control = await controlCarpeta(t,c);
    const misma = t.carpetas.indexOf(control) === t.ultima;
    if (misma && hay.entera && !t.desde && t.sello === hay.sello && t.familia === llave.familia && !t.faltan?.length && Date.now() - t.cuando < CADA) return;
    if (sigue()) { enMarcha = true; pintarMios(t); }
    const lista = await hay.lista(), diarios = lista.filter((a) => a.indice).length;
    // Conservar la última copia coherente. Un libro más reciente sin sus
    // documentos daría una cifra distinta al recuperar en otro ordenador.
    if (hay.indiceDanado || diarios < control.diarios) throw new Error('la carpeta de cada día no está entera');
    const r = await copiar({ hay: lista, completa: hay.entera, con: mio.con(), llaveDe: mio.llaveDe, drive: DRIVE, referencia: t.referencia, sabe: t.sabe, apunta, sigue }); if (!r) return;
    if (!hay.entera) throw new Error('la carpeta de cada día no está entera');
    if (!r.referencia) throw Object.assign(new Error('Respaldo incompleto. Mantengo la última referencia confirmada'),{dicho:true});
    t.referencia = r.referencia;
    control.diarios = diarios;
    t.motivo = '';
    Object.assign(t, { ultima: t.carpetas.indexOf(control), diarios, sello: hay.sello, familia: llave.familia, cuando: Date.now(), total: r.total - r.faltan.length, faltan: r.faltan, desde: null }); await apunta(t.sabe ?? {});
  } catch (e) { if (e.dicho) t.motivo = e.message; else console.error(e); t.desde ??= Date.now(); await apunta(t.sabe ?? {}); } finally { enMarcha = false; }
  await mirarMios();
}
// Una copia a la vez, sin hacer esperar a nadie.
export const copiarOriginales = () => (copiando ??= unaCopia().catch((e) => { console.error(e); }).finally(() => { copiando = null; }));

$('recuperarMios').addEventListener('click', (ev) => conBoton(ev.target, async (mio, dice) => {
  const c = await window.showDirectoryPicker({ id: 'recuperar', mode: 'readwrite' });
  const elegirIncompleta = (entera,parcial) => window.confirm(`Hay una copia completa del ${entera} y otra más reciente del ${parcial}, incompleta. ¿Quieres rescatar los archivos de la más reciente? Si cancelas, se recuperará la completa.`);
  const referencia = (await almacen.leerAjuste(MIOS))?.referencia;
  const r = await recuperar({ carpeta: c, drive: DRIVE, referencia, elegirIncompleta, llaveDe: mio.llaveDe, sigue: () => Boolean(ctx), dice: (n, de) => dice(`Bajando ${n} de ${de}…`, true) }); if (!r) return;
  const otras = r.otrosDiarios ? ` Quedan fuera ${r.otrosDiarios} documentos de otras copias.` : '';
  if (r.incompleta || (!r.sirve && (r.sinBajar || r.sinAbrir))) {
    const falta = r.faltan?.length ? ' Faltan ' + r.faltan.join(', ') + '.' : '';
    const fechas = r.recuperada ? ` Copia recuperada del ${r.recuperada}.` : '';
    const aviso = r.parcial ? ` Hay una copia incompleta del ${r.parcial}.` : '';
    const paquetes = (r.sinBajar ? ' Sin descargar: '+r.sinBajar+'.' : '') + (r.sinAbrir ? ' Sin abrir: '+r.sinAbrir+'.' : '');
    dice(`Recuperados ${r.archivos} archivos. Revisión pendiente.${fechas}${aviso}${falta}${paquetes}${otras} No uses esta carpeta para la cuenta hasta revisarla.`);
    return;
  }
  const uso=r.sirve?'La carpeta contiene el registro y ha pasado el control de recuperación.':'Falta verificar el registro de la aplicación. La carpeta queda pendiente de revisión.';
  const aviso = r.sinBajar || r.sinAbrir ? ' Hay paquetes anteriores que no se han podido leer. Esta copia está completa.' : '';
  dice(`Recuperados ${r.archivos} archivos y comprobados uno a uno. ${uso}${aviso}${otras}`,r.sirve);
}));

export function pintarRespaldo(nuevo) {
  ctx = nuevo; mirarMios();
  const e = estadoCopia(ctx.contenidos, ctx.familia, new Date().toISOString(), ctx.empezado);
  $('diceCopia').textContent = e.texto; $('resumenCopia').textContent = e.falta && ctx.verdad ? e.texto : '';
}
export function olvidarRespaldo() { ctx = null; di(''); $('diceMios').textContent = ''; $('diceMios').hidden = $('sitioRecuperar').hidden = true; $('diceCopia').textContent = $('resumenCopia').textContent = ''; }
