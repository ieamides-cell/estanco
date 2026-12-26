// La portada: lo de hoy, el parte, la barra de abajo, tapar las cifras, la letra grande y el modo oscuro. Lo elegido se recuerda en cada aparato.
import { el, abrirFila } from './apuntar.js';
import { camino } from './camino.js';
import { tareas, manana, ritmo, diceRitmo, parte } from './hoy.js';
import { esPantalla, pantalla, traer } from './pantallas.js';
import * as almacen from './almacen.js';

const $ = (id) => document.getElementById(id);
let frases = [];

// ---- Ir a un sitio. Vale desde la barra, desde la lista de hoy y desde los accesos del icono.
const abre = (id) => { const s = $(id); if (!s || s.hidden) return null; const x = s.matches('details') ? s : s.querySelector('details'); if (x) x.open = true; traer(s); return s; };
export function ir(donde) {
  const [a, ...b] = String(donde).split(' '), turno = b.join(' ');
  if (a === 'plan') { const d = $('plan').querySelector('details'); if (d) d.open = true; } // se entra con el plan ya abierto
  if (esPantalla(a)) { pantalla(a); scrollTo({ top: 0 }); return true; }
  if (a === 'caja') { const s = abre('formApunte'); if (s && turno && [...$('turno').options].some((o) => o.value === turno)) { $('turno').value = turno; $('turno').dataset.elegido = '1'; } if (s) $('importe').focus({ preventScroll: true }); return !!s; }
  if (a === 'ticket') return !!abre('tickets');
  if (a === 'archivos') return !!abre('entrada');
  if (['mano', 'agenda', 'deja', 'ensayo', 'camino', 'cuenta', 'maquinas', 'gastos', 'libro', 'conexion', 'respaldo'].includes(a)) return !!abre(a);
  if (['corte', 'pago', 'saca', 'arqueo', 'mueve', 'bizum'].includes(a)) { if (!abre('mano')) return false; const f = abrirFila({ pago: 'pagos', arqueo: 'recuento' }[a] ?? a); if (f) traer(f); return true; }
  return false;
}
// El icono puede pedir un sitio con «?ir=». Se atiende una vez, ya con la aplicación abierta.
export function irAlPedido() {
  const q = new URLSearchParams(location.search), a = q.get('ir'); if (!a) return;
  q.delete('ir'); history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  ir(a);
}

// ---- Lo de hoy
export function pintarHoy(x) {
  $('hoy').hidden = !x; if (!x) { olvidarHoy(); return; }
  const { d, r, apuntes, falta, v, cal, motor } = x, xs = tareas({ d, r, apuntes, falta, v, cal }), hechas = xs.filter((t) => t.hecho).length, c = camino(d, r), todo = xs.length > 0 && hechas === xs.length;
  $('ritmo').textContent = diceRitmo(ritmo(d, r));
  $('resumenHoy').textContent = !xs.length ? 'Nada pendiente' : todo ? 'Todo hecho' : `${hechas} de ${xs.length}`;
  $('barraHoy').hidden = !xs.length; $('barraHoy').max = xs.length || 1; $('barraHoy').value = hechas;
  $('cafe').hidden = xs.length > 0 && !todo;
  // El número de cosas pendientes, encima del icono, donde el aparato lo permita. Ningún importe.
  const quedan = xs.length - hechas; (quedan ? navigator.setAppBadge?.(quedan) : navigator.clearAppBadge?.())?.catch?.(() => {});
  $('filasHoy').replaceChildren(...xs.map((t) => {
    const li = el('li'), que = el(t.hecho || !t.ir ? 'div' : 'button', `tarea${t.hecho ? ' hecha' : ''}`), izq = el('span', 'que', t.texto);
    if (t.nota) izq.append(el('small', '', t.nota));
    const marca = el('span', 'marca', t.hecho ? '✓' : ''); marca.setAttribute('role', 'img'); marca.setAttribute('aria-label', t.hecho ? 'Hecho' : 'Por hacer');
    que.append(marca, izq); if (que.tagName === 'BUTTON') { que.type = 'button'; que.addEventListener('click', () => ir(t.ir)); }
    li.append(que); return li;
  }));
  const luego = manana({ d, cal }).todo; $('manana').replaceChildren(...(luego.length ? [el('b', '', 'Mañana: '), luego.join(' · ')] : [])); $('manana').hidden = !luego.length;
  frases = parte({ d, r, xs, cal, motor, justo: c?.justo ? { dia: c.justo, importe: c.filas.find((f) => f.dia === c.justo).queda.normal } : null });
  $('textoParte').replaceChildren(...frases.map((t) => el('p', '', t)));
}
export function olvidarHoy() { callar(); frases = []; for (const i of ['ritmo', 'resumenHoy', 'filasHoy', 'manana', 'textoParte', 'avisoParte']) $(i).replaceChildren(); $('cafe').hidden = true; $('verParte').open = false; }

// ---- El parte: oírlo o mandarlo
const di = (t) => { $('avisoParte').textContent = t; };
// Solo una voz que esté en el aparato: las otras mandan el texto fuera para leerlo.
const voz = () => speechSynthesis.getVoices().filter((x) => x.localService && x.lang.toLowerCase().startsWith('es')).sort((a, b) => /es.es/i.test(b.lang) - /es.es/i.test(a.lang))[0];
const callar = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); $('escuchar').textContent = 'Escuchar'; };
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // la primera vez tarda en saber qué voces hay
$('escuchar').addEventListener('click', () => {
  if (!('speechSynthesis' in window)) return di('Este aparato no puede leer en voz alta');
  if (speechSynthesis.speaking) return callar();
  const suya = voz(); if (!suya) return di('Este aparato no tiene una voz en español guardada. Se puede poner en los ajustes del aparato');
  di(''); const u = new SpeechSynthesisUtterance(frases.join(' ').replace(/(\d+)\/(\d+)/g, (_, a, b) => `${a} de ${MESES[b - 1]}`)); u.voice = suya; u.lang = suya.lang; u.onend = u.onerror = callar;
  $('escuchar').textContent = 'Callar'; speechSynthesis.speak(u); return null;
});
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
$('mandar').addEventListener('click', async () => {
  const text = frases.join('\n');
  try {
    if (navigator.share) { await navigator.share({ title: 'Parte del estanco', text }); di(''); } else { await navigator.clipboard.writeText(text); di('Copiado. Pégalo donde quieras'); }
  } catch (e) { if (e.name !== 'AbortError') di('No ha podido ser. Prueba otra vez'); }
});

// ---- Tapar las cifras y letra grande
const GUSTOS = { tapar: ['tapado', 'Tapar cifras', 'Ver cifras'], letra: ['letra', 'Letra grande', 'Letra normal'] };
const poner = (k, si) => { const [clase, no, puesto] = GUSTOS[k]; document.documentElement.classList.toggle(clase, si); $(k).textContent = si ? puesto : no; $(k).setAttribute('aria-pressed', si); };
for (const k of Object.keys(GUSTOS)) {
  poner(k, false); almacen.leerAjuste(`gusto|${k}`).then((si) => poner(k, Boolean(si))).catch(() => {});
  $(k).addEventListener('click', () => { const si = !document.documentElement.classList.contains(GUSTOS[k][0]); poner(k, si); almacen.guardarAjuste(`gusto|${k}`, si).catch(() => {}); });
}
// ---- Oscuro: mientras no se elija, sigue al aparato
const noche = matchMedia('(prefers-color-scheme: dark)'); let luz = null;
const pintarLuz = () => { const si = luz ? luz === 'oscuro' : noche.matches, h = document.documentElement.classList; for (const x of ['oscuro', 'claro']) h.toggle(x, luz === x); $('oscuro').textContent = si ? 'Claro' : 'Oscuro'; $('oscuro').setAttribute('aria-label', si ? 'Ver en claro' : 'Ver en oscuro'); };
$('oscuro').hidden = !CSS.supports('color', 'light-dark(#fff, #000)'); pintarLuz(); noche.addEventListener('change', pintarLuz);
almacen.leerAjuste('gusto|luz').then((x) => { if (!luz && x) { luz = x; pintarLuz(); } }).catch(() => {});
$('oscuro').addEventListener('click', () => { luz = (luz ? luz === 'oscuro' : noche.matches) ? 'claro' : 'oscuro'; pintarLuz(); almacen.guardarAjuste('gusto|luz', luz).catch(() => {}); });
for (const b of document.querySelectorAll('#barra button, #accesos button')) b.addEventListener('click', () => ir(b.dataset.ir));
