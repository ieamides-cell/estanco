// Qué versión del programa lleva cada aparato. Uno con la vieja no entiende lo apuntado con la nueva y puede enseñar otra cifra.
import { el, boton } from './apuntar.js';

export const PROGRAMA = 47; // el mismo número que en sw.js: publicar.py y las pruebas lo comprueban
const DIAS = 14; // de un aparato que lleva más sin usarse no se avisa en el inicio: solo sale en la lista de aparatos
const $ = (id) => document.getElementById(id);
export const esVieja = (c, de = PROGRAMA) => (c?.programa ?? 0) < de;

// cajas: [[aparato, contenido]]. `yo`: si alguno lleva una más nueva que esta. `otros`: los que van por detrás de esta.
export function atrasados(cajas, yo, fuera, ahora) {
  const van = cajas.filter(([id]) => id !== yo && !fuera.has(id)).map(([, c]) => c), usado = (c) => Date.parse(ahora) - Date.parse(c.guardado) < DIAS * 86400000;
  return { yo: van.some((c) => c.programa > PROGRAMA), otros: van.filter((c) => esVieja(c) && usado(c)) };
}

let hayNueva = false, ultima = null, mirado = 0;
export function pintarVersion(x) {
  ultima = x; const { yo, otros } = x ? atrasados(x.cajas, x.yo, x.fuera, new Date().toISOString()) : { yo: false, otros: [] }, mia = Boolean(x) && (yo || hayNueva);
  $('version').hidden = !mia && !otros.length; const sitio = $('filasVersion');
  if (mia) sitio.replaceChildren(el('h2', null, 'Hay una versión nueva'), el('p', 'nota', yo ? 'Otro aparato ya la lleva. Hasta que la abras aquí, esta cifra puede no ser la buena.' : 'Al abrirla te pedirá la contraseña.'), boton('Abrir la nueva', abrirNueva));
  else if (otros.length) { const n = otros.map((c) => c.nombre || 'un aparato sin nombre').join(' y '); sitio.replaceChildren(el('h2', null, otros.length === 1 ? 'Un aparato lleva la versión vieja' : `${otros.length} aparatos llevan la versión vieja`),
    el('p', null, `${n[0].toUpperCase()}${n.slice(1)}. Ahí la cifra puede ser otra: la buena es esta.`), el('p', 'nota', `${otros.length === 1 ? 'Abre ahí la aplicación' : 'Abre la aplicación en cada uno'}, con internet, y pon la contraseña. Espera un momento, ciérrala del todo y vuelve a abrirla.`)); }
  else sitio.replaceChildren();
}

// Busca la nueva y vuelve a cargar cuando ya está puesta. Sin internet, a los pocos segundos carga la que haya.
async function abrirNueva() {
  $('filasVersion').querySelector('button').disabled = true;
  if (!hayNueva) { try { await (await navigator.serviceWorker.getRegistration())?.update(); } catch { /* sin internet */ } for (let i = 0; i < 20 && !hayNueva; i += 1) await new Promise((r) => setTimeout(r, 500)); }
  location.reload();
}

// La nueva llega por detrás mientras se usa la vieja. Si aún no se ha abierto con la contraseña ni hay nada escrito, se pasa sola.
export function vigilarVersion(libre) {
  const sw = navigator.serviceWorker; if (!sw) return;
  let habia = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    if (!habia) { habia = true; return; } // la primera vez que se instala no hay nada que cambiar
    hayNueva = true;
    if (libre() && ![...document.querySelectorAll('input, textarea')].some((i) => i.offsetParent && (i.type === 'file' ? i.files.length : !['checkbox', 'radio'].includes(i.type) && i.value))) location.reload();
    else if (ultima) pintarVersion(ultima);
  });
  // En el móvil puede quedarse abierta días: al volver a ella se mira si hay otra, como mucho una vez por hora.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || Date.now() - mirado < 3600000) return; mirado = Date.now();
    try { await (await sw.getRegistration())?.update(); } catch { /* sin internet */ }
  });
}
