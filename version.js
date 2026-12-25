// Qué versión del programa lleva cada aparato. Uno con la vieja no entiende lo apuntado con la nueva y puede enseñar otra cifra.
import { el, boton } from './apuntar.js';

export const PROGRAMA = 55; // el mismo número que en sw.js: publicar.py y las pruebas lo comprueban
const DIAS = 14; // de un aparato que lleva más sin usarse no se avisa en el inicio: solo sale en la lista de aparatos
const CON_BOTON = 49; // desde esta, un aparato atrasado se pone al día con el botón «Actualizar»
const $ = (id) => document.getElementById(id), espera = (ms) => new Promise((r) => setTimeout(r, ms));
export const esVieja = (c, de = PROGRAMA) => (c?.programa ?? 0) < de;

// cajas: [[aparato, contenido]]. `yo`: si alguno lleva una más nueva que esta. `otros`: los que van por detrás de esta.
export function atrasados(cajas, yo, fuera, ahora) {
  const van = cajas.filter(([id]) => id !== yo && !fuera.has(id)).map(([, c]) => c), usado = (c) => Date.parse(ahora) - Date.parse(c.guardado) < DIAS * 86400000;
  return { yo: van.some((c) => c.programa > PROGRAMA), otros: van.filter((c) => esVieja(c) && usado(c)) };
}

let hayNueva = false, ultima = null, mirado = Date.now(), poniendo = false, avisado = false, fallo = '';
const tocados = new Set(); // casillas en las que se ha escrito: al actualizar se perdería lo que no esté guardado
const aMedias = () => [...tocados].some((i) => i.isConnected && i.offsetParent && i.value && !['date', 'time', 'checkbox', 'radio'].includes(i.type));

export function pintarVersion(x) {
  ultima = x; if (!x) { avisado = false; fallo = ''; tocados.clear(); }
  const { yo, otros } = x ? atrasados(x.cajas, x.yo, x.fuera, new Date().toISOString()) : { yo: false, otros: [] }, mia = Boolean(x) && (yo || hayNueva);
  $('version').hidden = !mia && !otros.length; const sitio = $('filasVersion');
  if (mia) {
    const perder = avisado && aMedias(), aviso = el('p', 'aviso', perder ? 'Tienes algo escrito sin guardar. Guárdalo antes, o se pierde.' : fallo); aviso.setAttribute('role', 'status');
    sitio.replaceChildren(el('h2', null, 'Hay una actualización pendiente'), el('p', 'nota', `${yo ? 'Otro aparato ya la lleva. Hasta que actualices aquí, esta cifra puede no ser la buena. ' : ''}Tarda unos segundos: la aplicación se cierra y se abre sola. Después, pon tu contraseña.`),
      boton(perder ? 'Actualizar de todas formas' : 'Actualizar', actualizar, 'principal'), ...(aviso.textContent ? [aviso] : []));
  } else if (otros.length) { const n = otros.map((c) => c.nombre || 'un aparato sin nombre').join(' y '), uno = otros.length === 1; sitio.replaceChildren(el('h2', null, uno ? 'Un aparato lleva la versión vieja' : `${otros.length} aparatos llevan la versión vieja`),
    el('p', null, `${n[0].toUpperCase()}${n.slice(1)}. Ahí la cifra puede ser otra: la buena es esta.`), el('p', 'nota', `${uno ? 'Abre ahí la aplicación' : 'Abre la aplicación en cada uno'}, con internet, y pon la contraseña. ${otros.every((c) => c.programa >= CON_BOTON) ? 'Cuando salga «Hay una actualización pendiente», toca «Actualizar».' : 'Espera un momento, ciérrala del todo y vuelve a abrirla.'}`)); }
  else sitio.replaceChildren();
}

// Tapa la pantalla entera mientras se actualiza: no se puede tocar nada de debajo. Sin texto, la quita.
export function tapar(texto) {
  let t = $('actualizando'); const resto = () => [...document.body.children].filter((x) => x !== t);
  if (!texto) { if (t) { for (const x of resto()) x.inert = false; t.remove(); } return; }
  if (!t) {
    t = el('div'); t.id = 'actualizando'; t.tabIndex = -1; t.setAttribute('role', 'alertdialog'); t.setAttribute('aria-label', 'Actualizando la aplicación');
    const i = el('img'), p = el('p'); i.src = './icono-192.png'; i.alt = ''; p.setAttribute('role', 'status'); t.append(i, el('h2', null, 'Actualizando'), p, el('span', 'marcha'), el('p', null, 'No la cierres. Se abre sola.'));
    document.body.append(t); for (const x of resto()) x.inert = true; t.focus();
  }
  t.querySelector('[role=status]').textContent = texto;
}

// Pide la nueva y espera a que esté puesta. `llega`: si ya lo está. Devuelve 'lista', 'no' (todavía no hay otra) o 'sin' (no se ha podido).
export async function traer(reg, llega, { tope = 90000, paso = 300 } = {}) {
  if (llega()) return 'lista';
  try { await reg.update(); } catch { return 'sin'; }
  const viene = reg.installing ?? reg.waiting; if (!viene) { await espera(paso * 4); return llega() ? 'lista' : 'no'; }
  for (let t = 0; t < tope; t += paso) { if (llega()) return 'lista'; if (viene.state === 'redundant') return 'sin'; await espera(paso); }
  return 'sin';
}
async function actualizar() {
  if (poniendo) return; if (!avisado && aMedias()) { avisado = true; pintarVersion(ultima); return; }
  poniendo = true; fallo = ''; tapar('Descargando la nueva…');
  let r = 'sin'; try { [r] = await Promise.all([traer(await navigator.serviceWorker.getRegistration(), () => hayNueva), espera(1200)]); } catch { /* se dice abajo */ }
  if (r === 'lista') { tapar('Ya está. Ahora se abre sola.'); await espera(900); return volver(); }
  poniendo = false; tapar(null); fallo = r === 'no' ? 'Todavía no ha llegado aquí. Prueba dentro de unos minutos.' : 'No se ha podido descargar. Mira si hay internet y prueba otra vez. No se ha perdido nada.'; if (ultima) pintarVersion(ultima);
}
// Para el botón de arriba: mira si hay otra versión y la pone. Devuelve si la aplicación se está cerrando.
export async function ponerNueva() {
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (!reg || await traer(reg, () => hayNueva) !== 'lista') return false; } catch { return false; }
  await actualizar(); return poniendo;
}
const volver = () => { try { sessionStorage.setItem('actualizada', PROGRAMA); } catch { /* solo sirve para decirlo al volver */ } location.reload(); };

// La nueva llega por detrás mientras se usa la vieja. Si aún no se ha abierto con la contraseña ni hay nada escrito, se pasa sola.
export function vigilarVersion(libre) {
  const antes = sessionStorage.getItem('actualizada'); sessionStorage.removeItem('actualizada');
  if (antes && PROGRAMA > Number(antes)) { $('actualizada').textContent = 'Actualizada. Ya puedes poner tu contraseña.'; $('formAbrir').addEventListener('submit', () => { $('actualizada').textContent = ''; }, { once: true }); }
  document.addEventListener('input', (e) => { if (e.target.matches?.('input, textarea')) tocados.add(e.target); });
  const sw = navigator.serviceWorker; if (!sw) return;
  let habia = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    if (!habia) { habia = true; return; } // la primera vez que se instala no hay nada que cambiar
    hayNueva = true; if (poniendo) return;
    if (libre() && ![...document.querySelectorAll('input, textarea')].some((i) => i.offsetParent && (i.type === 'file' ? i.files.length : !['checkbox', 'radio'].includes(i.type) && i.value))) volver();
    else if (ultima) pintarVersion(ultima);
  });
  // Puede quedarse abierta días: se mira si hay otra al volver a ella y cada media hora.
  const mirar = async () => {
    if (document.hidden || hayNueva || Date.now() - mirado < 600000) return; mirado = Date.now();
    try { await (await sw.getRegistration())?.update(); } catch { /* sin internet */ }
  };
  document.addEventListener('visibilitychange', mirar); setInterval(mirar, 1800000);
}
