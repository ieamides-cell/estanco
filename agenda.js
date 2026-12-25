// «Próximos días»: fiestas, sacas y a qué hora abre el Mercadona. Y su búsqueda, cada pocos días y sin decir qué tienda se mira.
import { el, boton } from './apuntar.js';
import { larga, corta, diasEntre } from './dinero.js';
import { preguntar } from './pregunta.js';
import { agenda, choques, calendario, superDe, superDeAhora, diceSuper, normalSuper, sacasDe, faltaPara, paraTelefono } from './calendario.js';

const $ = (id) => document.getElementById(id), M = (t) => t[0].toUpperCase() + t.slice(1), CADA = 3;
let ctx = null, buscando = false, fallo = '';

function fila(x, normal) {
  const f = el('div', `linea dia-${x.cerrada ? 'cerrado' : 'abierto'}`), izq = el('div'), der = el('div', 'cuanto'), n = x.super && diceSuper(x.super);
  izq.append(el('div', '', M(larga(x.dia))), ...x.cosas.map((c) => el('small', c.clase, c.texto)), ...(x.cerrada && !x.fiesta ? [el('small', '', 'Tienda cerrada')] : []));
  if (n) der.append(el('span', n === normal ? '' : 'distinto', M(n)), el('small', '', 'Mercadona'));
  f.append(izq, der); return f;
}

export function pintarAgenda(x) {
  ctx = x; $('agenda').hidden = !x; if (!x) return;
  const { hoy, v, cerrados, lecturas } = x, s = superDeAhora(lecturas), normal = normalSuper(s), todo = agenda({ hoy, cuantos: 60, v, cerrados, lecturas }), saca = sacasDe(lecturas).flatMap((y) => [[y.pedido, 'el pedido'], [y.entrega, 'la saca']]).filter(([f]) => f >= hoy).sort()[0], fiesta = todo.find((y) => y.fiesta);
  $('resumenAgenda').textContent = [saca && `${M(saca[1])}, ${faltaPara(hoy, saca[0])}`, fiesta && `${fiesta.fiesta}, ${faltaPara(hoy, fiesta.dia)}`].filter(Boolean).join('. ');
  $('choques').replaceChildren(...choques(x).map((c) => el('li', '', c.texto))); $('choques').hidden = !$('choques').children.length;
  $('filasAgenda').replaceChildren(...todo.slice(0, 7).map((y) => fila(y, normal)));
  const luego = todo.slice(7).filter((y) => y.cosas.length); $('luego').hidden = !luego.length; $('filasLuego').replaceChildren(...luego.map((y) => fila(y, normal)));
  const cal = calendario(lecturas), sin = !cal.dias.length, acaba = cal.hasta && diasEntre(hoy, cal.hasta) < 45;
  $('notaAgenda').textContent = sin ? 'Faltan las fiestas de aquí y las sacas: vienen en el archivo CALENDARIO, que se mete con los de la mañana.' : acaba ? `El calendario se acaba el ${corta(cal.hasta)}. Hace falta el del año que viene.` : '';
  $('alTelefono').hidden = sin;
  $('diceSuper').textContent = buscando ? 'Buscando el horario del Mercadona…' : fallo || (s ? `Mercadona de ${s.texto}. Lo dice su web el ${corta(s.desde)}.` : cal.cp ? 'Todavía no se ha mirado el horario del Mercadona.' : '');
  $('mirarSuper').hidden = buscando || !(cal.cp);
}
export function olvidarAgenda() { ctx = null; fallo = ''; for (const i of ['resumenAgenda', 'choques', 'filasAgenda', 'filasLuego', 'notaAgenda', 'diceSuper', 'pasosTelefono']) $(i).replaceChildren(); $('agenda').hidden = true; }

// Se mira al abrir, si lo que hay tiene ya unos días. `forzar`: porque lo ha pedido alguien.
export async function mirarSuper(forzar, guardar) {
  if (!ctx || buscando) return; const cp = calendario(ctx.lecturas).cp, s = superDeAhora(ctx.lecturas); if (!cp) return;
  if (!forzar && ((s && s.cp === cp && diasEntre(s.desde, ctx.hoy) < CADA) || !navigator.onLine)) return;
  buscando = true; fallo = ''; pintarAgenda(ctx);
  try {
    const r = await preguntar(cp), datos = r.tiendas.length ? superDe({ creado: r.creado, tienda: r.tiendas[0] }) : null;
    if (!r.tiendas.length) fallo = `No sale ningún Mercadona con el código ${cp}.`; else if (!datos) fallo = 'El Mercadona ha cambiado su forma de dar el horario. No lo uso hasta mirarlo.'; else { buscando = false; if (ctx) await guardar(datos); }
  } catch (e) { console.warn('horario del súper:', e.message); fallo = `No se ha podido mirar el Mercadona.${s ? ` Lo que sale es del ${corta(s.desde)}.` : ''}`; }
  buscando = false; if (ctx) pintarAgenda(ctx);
}

const PASOS = ['Abre calendar.google.com con la misma cuenta que usas en el teléfono.', 'Arriba a la derecha, toca la rueda y «Configuración».', 'A la izquierda, toca «Importar y exportar».', 'Elige el archivo y toca «Importar». Las sacas y las fiestas saldrán también en el teléfono.'];
export function prepararAgenda(guardar) {
  $('mirarSuper').addEventListener('click', () => mirarSuper(true, guardar));
  $('alTelefono').addEventListener('click', () => {
    // En Android, Google Calendar no deja meter el archivo: solo desde un ordenador. Después sale también en el teléfono.
    if (!ctx) return; const movil = /Android/.test(navigator.userAgent), ol = el('ol'); ol.append(...PASOS.map((t) => el('li', '', t)));
    $('pasosTelefono').replaceChildren(el('p', '', movil ? 'Desde el móvil, Google no deja meterlas. Toca este botón en el ordenador: después sale solo en el teléfono.' : 'Se ha guardado «calendario_estanco.ics» en Descargas. Ahora:'), ...(movil ? [] : [ol]));
    if (movil) return; const url = URL.createObjectURL(new Blob([paraTelefono(ctx)], { type: 'text/calendar' })), a = document.createElement('a');
    a.href = url; a.download = 'calendario_estanco.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}
