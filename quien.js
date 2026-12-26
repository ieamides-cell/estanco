// Quién apunta. En un aparato que es de una persona no se pregunta; en uno compartido se elige con un toque.
// Los tres formularios que lo piden (caja, ticket y datos a mano) van a la vez.
import { traer } from './pantallas.js';
import { el, boton } from './apuntar.js';
import { mismo } from './personas.js';

const $ = (id) => document.getElementById(id), IDS = ['quien', 'quienTicket', 'quienMano'];
let ctx = null, elegido = '', otra = false, escribe = false, preguntando = false, dicho = '', puesto = 0;
const OLVIDA = 30 * 60000; // en un aparato compartido, media hora después puede ser otra persona
const pon = (n, menos) => { elegido = n; puesto = Date.now(); for (const id of IDS) if (id !== menos && $(id).value !== n) $(id).value = n; };

// `persona`: de quién es este aparato; '' si lo usan varios; sin decir, undefined. `nombres`: los que ya se conocen.
export function pintarQuien(nuevo) {
  const primera = !ctx; ctx = nuevo;
  if (ctx.persona === '' && elegido && Date.now() - puesto > OLVIDA) pon('');
  if (ctx.persona && !otra) pon(ctx.persona); else if (primera && !elegido && ctx.persona === undefined) pon(ctx.ultimo ?? '');
  dibujar(); tarjeta();
}
function dibujar() {
  const solo = Boolean(ctx.persona) && !otra, { nombres } = ctx;
  for (const id of IDS) {
    const q = $(id), caja = q.closest('.quien'), rotulo = caja.querySelector('label'), sitio = caja.querySelector('.nombres');
    rotulo.hidden = solo; q.hidden = solo || (nombres.length > 0 && !escribe);
    sitio.setAttribute('role', 'group'); sitio.setAttribute('aria-label', rotulo.textContent);
    if (solo) { const p = el('span', '', id === 'quienTicket' ? 'Lo sube ' : 'Lo apunta '); p.append(el('b', '', ctx.persona)); sitio.replaceChildren(p, boton('Es otra persona', () => { otra = true; escribe = false; pon(''); dibujar(); })); continue; }
    const uno = (texto, si, hacer) => { const b = boton(texto, hacer, si ? 'corto puesto' : 'corto'); b.setAttribute('aria-pressed', si); return b; };
    sitio.replaceChildren(...(nombres.length ? [...nombres.map((n) => uno(n, !escribe && mismo(n) === mismo(elegido), () => ponQuien(n))), uno('Otro nombre', escribe, () => { escribe = true; pon(''); dibujar(); q.focus(); })] : []));
  }
}
export function ponQuien(n) { otra = Boolean(ctx?.persona) && Boolean(n) && mismo(n) !== mismo(ctx.persona); escribe = Boolean(n) && !ctx?.nombres.some((x) => mismo(x) === mismo(n)); pon(otra || !ctx?.persona ? n : ctx.persona); if (ctx) dibujar(); }
// Falta decir quién: lleva a donde se dice.
export function pedirQuien(id) { const c = $(id).closest('.quien'); traer(c, 'center'); (c.querySelector('.nombres button') ?? $(id)).focus({ preventScroll: true }); }
// Ya está guardado: el aparato vuelve a ser de su dueño.
export function quienHecho() { escribe = false; puesto = Date.now(); if (otra) { otra = false; pon(ctx?.persona ?? ''); } if (ctx) dibujar(); }
// ---- ¿De quién es este aparato? Se pregunta una vez y se cambia cuando se quiera.
const decir = async (persona) => { preguntando = false; otra = escribe = false; pon(persona); dicho = persona ? `Hecho. Este aparato es de ${persona}: ya no te pregunto quién apunta.` : 'Hecho. Como lo usáis varios, al apuntar se elige el nombre con un toque.'; await ctx.guardar(persona); };
function tarjeta() {
  const c = $('persona'), si = ctx.verdad && (preguntando || ctx.persona === undefined); c.hidden = !si && !dicho; if (c.hidden) return;
  if (!si) { $('filasPersona').replaceChildren(el('p', '', dicho), el('p', 'nota', 'Se cambia en «Más», en «Aparatos y contraseña».'), boton('Vale', () => { dicho = ''; tarjeta(); })); return; }
  if ($('otraPersona') === document.activeElement || $('otraPersona')?.value) return; // se está escribiendo
  const bs = el('div', 'botones'), f = el('form', 'dentro'), l = el('label', '', ctx.nombres.length ? 'Otro nombre' : 'Tu nombre'), i = el('input'), ok = el('button', 'suave', 'Es mío'), falta = el('p', 'aviso'); falta.setAttribute('role', 'status');
  bs.append(...ctx.nombres.map((n) => boton(`De ${n}`, () => decir(n))), boton('Lo usamos varios', () => decir('')));
  i.id = l.htmlFor = 'otraPersona'; i.autocomplete = 'off'; i.maxLength = 40; ok.type = 'submit'; f.append(l, i, ok, falta); i.addEventListener('input', () => { falta.textContent = ''; });
  f.addEventListener('submit', (e) => { e.preventDefault(); const n = i.value.trim(); if (!n) { falta.textContent = 'Escribe antes tu nombre en la casilla'; i.focus(); } else { i.value = ''; i.blur(); decir(ctx.nombres.find((x) => mismo(x) === mismo(n)) ?? n); } });
  $('filasPersona').replaceChildren(el('h2', '', '¿De quién es este aparato?'), el('p', 'nota', 'Así no hay que poner el nombre cada vez.'), bs, f, ...(preguntando && ctx.persona !== undefined ? [boton('Dejarlo como está', () => { preguntando = false; tarjeta(); })] : []));
}
// Al arrancar, una vez. Aparte, porque hay pruebas que cargan esta pieza sin la pantalla.
export function prepararQuien() {
  for (const id of IDS) $(id).addEventListener('input', () => { if (ctx?.nombres.length) escribe = true; pon($(id).value, id); });
  $('cambiarPersona').addEventListener('click', () => { if (!ctx) return; preguntando = true; dicho = ''; tarjeta(); traer($('persona'), 'center'); });
}
export function olvidarQuien() { ctx = null; otra = escribe = preguntando = false; dicho = ''; pon(''); $('filasPersona').replaceChildren(); $('persona').hidden = true; for (const id of IDS) $(id).closest('.quien').querySelector('.nombres').replaceChildren(); }
