// Un arqueo o un corte cero a medias. Si la aplicación se cierra con llave o el móvil la quita, no se pierde lo contado.
// Se guarda cerrado con la contraseña y solo en este aparato. Aquí no hay nada guardado: solo lo que se tiene ahora.
import { corta } from './dinero.js';

const $ = (id) => document.getElementById(id), QUE = { recuento: 'un arqueo', corte: 'un corte cero' };
let ahora = null, vivo = null, tomar = null, poner = null; // lo contado, el formulario abierto, cómo se lee y lo que hay que volver a poner

// Con el formulario abierto se lee en el momento: lo que se está tecleando también cuenta.
export const loDeMedias = () => { if (ahora && vivo?.isConnected) ahora.campos = tomar(); return ahora; };
export function apuntarMedias(tipo, f, toma) { ahora = { tipo, desde: ahora?.tipo === tipo ? ahora.desde : new Date().toISOString(), campos: toma() }; vivo = f; tomar = toma; }
export function dejarMedias() { ahora = null; vivo = null; poner = null; pintarMedias(); }
// Lo de más de un día ya no sirve: el dinero se ha movido.
export const sirve = (x, cuando = Date.now()) => Boolean(x?.campos && QUE[x.tipo] && cuando - Date.parse(x.desde) < 24 * 3600000);
export function traerMedias(x) { ahora = sirve(x) ? x : null; pintarMedias(); }
export const tocaPoner = (tipo) => poner?.tipo === tipo;
export const loQueToca = (tipo) => { if (!tocaPoner(tipo)) return null; const x = poner; poner = null; return x.campos; };

const local = (iso) => { const f = new Date(iso), p = (x) => String(x).padStart(2, '0'); return { dia: `${f.getFullYear()}-${p(f.getMonth() + 1)}-${p(f.getDate())}`, hora: `${p(f.getHours())}:${p(f.getMinutes())}` }; };
export function pintarMedias() {
  const hay = ahora && !vivo?.isConnected, x = hay && local(ahora.desde);
  $('medias').hidden = !hay; $('textoMedias').textContent = hay ? `Tienes ${QUE[ahora.tipo]} a medias, ${x.dia === local(new Date().toISOString()).dia ? 'de hoy' : `del ${corta(x.dia)}`} a las ${x.hora}` : '';
}
// `abrir(tipo)` abre la fila; el formulario pide lo que le toca al montarse.
export function prepararMedias(abrir, guardar) {
  $('seguirMedias').addEventListener('click', () => { if (!ahora) return; poner = ahora; abrir(ahora.tipo); setTimeout(pintarMedias, 300); });
  $('quitarMedias').addEventListener('click', (ev) => { const b = ev.currentTarget; if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = '¿Seguro? Toca otra vez'; return; } delete b.dataset.seguro; b.textContent = 'Quitarlo'; dejarMedias(); guardar(); });
}
export function olvidarMedias() { ahora = null; vivo = null; poner = null; $('medias').hidden = true; $('textoMedias').textContent = ''; }
