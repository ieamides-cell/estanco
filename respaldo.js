// Guardar una copia, comprobarla y sacar los datos a Excel. Solo pantalla.
import { leerCopia, abrirCopia, estadoCopia, fecha, sello } from './copia.js';
import { hojas } from './hojas.js';
import { libro } from './excel.js';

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

async function apuntarCopia(mio, c, cuantos) {
  if (!mio.apuntada(c.cuando)) await mio.marcar({ cuando: c.cuando, familia: c.llave.familia, aparatos: cuantos });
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
  await apuntarCopia(mio, leida, d.contenidos.size);
  dice(`Copia guardada y comprobada: ${resumen(leida.cuando, d.contenidos.size)}. Antes de sacar el pincho, expúlsalo. ${peros}`, !peros);
}));

$('comprobarCopia').addEventListener('click', () => $('archivoComprobar').click());
$('archivoComprobar').addEventListener('change', (ev) => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (f) conBoton($('comprobarCopia'), async (mio, dice) => {
    const c = await leerCopia(f), m = mio.llaveDe(c.llave.familia);
    if (!m) { dice('Esta copia se cerró con otra contraseña que este aparato no conoce. Aquí no la puedo comprobar'); return; }
    const d = await abrirCopia(c, m.maestra); await apuntarCopia(mio, c, d.contenidos.size);
    dice(`La copia está bien: ${resumen(c.cuando, d.contenidos.size)}.${m.vieja ? ' Se abre con la contraseña de antes, no con la de ahora.' : ''}${d.danadas ? ` Al hacerla había ${d.danadas} caja(s) dañada(s) que no entraron.` : ''}`, !m.vieja && !d.danadas);
  });
});

$('sacarExcel').addEventListener('click', (ev) => conBoton(ev.target, async (mio, dice) => {
  const cuando = new Date().toISOString(), nombre = `${mio.verdad ? 'ESTANCO' : 'EJEMPLO_INVENTADO'}_${sello(cuando)}.xlsx`, tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const sitio = await elegir(nombre, 'Excel', tipo, '.xlsx');
  if (!ctx) return;
  const f = await escribir(sitio, nombre, new Blob([libro(hojas({ ...ctx.paraExcel(), cuando }), cuando)], { type: tipo }));
  dice(f ? 'Excel guardado. No lleva contraseña: guárdalo donde solo lo veas tú' : 'El Excel está en Descargas. No lleva contraseña: guárdalo donde solo lo veas tú', true);
}));

export function pintarRespaldo(nuevo) {
  ctx = nuevo;
  const e = estadoCopia(ctx.contenidos, ctx.familia, new Date().toISOString(), ctx.empezado);
  $('diceCopia').textContent = e.texto; $('resumenCopia').textContent = e.falta && ctx.verdad ? e.texto : '';
}
export function olvidarRespaldo() { ctx = null; di(''); $('diceCopia').textContent = $('resumenCopia').textContent = ''; }
