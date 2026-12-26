// Plan para llegar a la saca: recoger las máquinas, dejar para después los pagos que alguien diga y vender más. Con cada paso, cuánto faltaría.
// No hace otra cuenta: cada paso es la de la saca con ese cambio puesto, como «¿Y si…?». No guarda nada ni cambia ninguna fecha.
import { corta, larga, euros } from './dinero.js';
import { calcular } from './saca.js';
import { camino, loQueSePrueba, probar } from './camino.js';
import { margen, losApuros } from './margen.js';
import { ritmo } from './hoy.js';
import { el, campo } from './apuntar.js';

const juntos = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`), cifra = ({ normal, poco }) => ({ normal, poco });

// Los que podrían esperar: los mismos que en «¿Y si…?». Lo que cobra el banco no sale. Dos iguales en todo van juntos.
export function pagosDelPlan(d, r) {
  const q = loQueSePrueba(d, r); if (!q) return [];
  const m = new Map();
  for (const p of q.pagos) { const x = m.get(p.clave); if (x) x.importe += p.importe; else m.set(p.clave, { ...p }); }
  return [...m.values()].sort((a, b) => a.vence.localeCompare(b.vence) || b.importe - a.importe);
}

// null: se llega aunque se venda poco, falta algún dato o ya es el día de pagar. `esperan`: las claves de los pagos marcados. El programa no elige ninguno.
export function plan(d, r, apuntes = [], preve = () => null, esperan = []) {
  const m = margen(d, r, apuntes, preve); if (!m || (m.normal <= 0 && m.poco <= 0)) return null;
  const pagos = pagosDelPlan(d, r), van = pagos.filter((p) => esperan.includes(p.clave));
  const recoge = m.mejor ? Object.fromEntries(m.mejor.cuales.map((x) => [x, m.vispera])) : {}, aplaza = Object.fromEntries(van.map((p) => [p.clave, 'despues']));
  const p = probar(d, { recoge, aplaza }, preve), s = van.length || m.mejor ? calcular(p.d, apuntes) : r, c = camino(p.d, s); if (!c) return null;
  const q = ritmo(p.d, s);
  return { pago: r.pago, ahora: cifra(r), recoger: m.mejor && { maquinas: m.mejor.maquinas, dia: m.vispera, faltan: p.faltan, queda: cifra(m.mejor) }, pagos, esperan: van, debe: van.reduce((t, x) => t + x.importe, 0), queda: cifra(s),
    vender: s.normal > 0 && q ? { dias: q.dias, mas: q.mas, alDia: Math.ceil(q.hace / q.dias / 100) * 100, previsto: Math.round(q.previsto / q.dias / 100) * 100 } : null,
    apuros: losApuros(c) };
}

const faltan = (n) => (n > 0 ? `faltarían ${euros(n)}` : n < 0 ? `sobrarían ${euros(-n)}` : 'saldría justa');
const sinCentimos = (c) => euros(c).replace(/,00(?=\s*€)/, '');
export function diceVender(x) {
  const antes = x.apuros.filter((a) => a.normal > 0).length, pero = !antes ? '' : antes === 1 ? ' Pero antes hay un pago al que no llegas.' : ` Pero antes hay ${antes} días de pago a los que no llegas.`;
  if (x.queda.normal <= 0) return (x.queda.poco <= 0 ? 'Con esto llegas a la saca aunque se venda poco.' : `Con esto llegas a la saca si se vende lo previsto. Si se vende poco, faltarían ${euros(x.queda.poco)}.`) + pero;
  if (!x.vender) return 'No hay previsión de la tienda: no sé cuánto habría que vender.';
  const v = x.vender; return `${v.dias === 1 ? 'El día que queda' : `Los ${v.dias} días que quedan`}, vender ${v.dias === 1 ? '' : 'de media '}${sinCentimos(v.alDia)}${v.dias === 1 ? '' : ' al día'} en la tienda. Se esperan ${sinCentimos(v.previsto)}: es un ${v.mas} % más.`;
}
export const diceResto = (x) => (x.queda.normal > 0 ? `Si no se vende más de lo previsto, faltarían ${euros(x.queda.normal)}${x.queda.poco > x.queda.normal ? `; vendiendo poco, ${euros(x.queda.poco)}` : ''}. Hay que tenerlo antes del ${corta(x.pago)}.` : '');

export const diceApuro = (a) => `Ojo antes: el ${larga(a.dia)}, al pagar lo de ese día (${juntos(a.que)}), ${a.normal > 0 ? `faltarían ${euros(a.normal)}` : `vendiendo poco faltarían ${euros(a.poco)}`}.`;

const $ = (id) => document.getElementById(id);
let ctx = null, montado = '', campos = new Map();
const linea = (texto, x) => {
  const l = el('div', 'linea'), b = el('div', 'cuanto'); b.append(el('strong', x.normal > 0 ? 'duda' : '', faltan(x.normal))); if (x.poco !== x.normal) b.append(el('small', '', `${faltan(x.poco)} si se vende poco`));
  l.append(el('div', '', texto), b); return l;
};
const marcados = () => [...campos].filter(([, c]) => c.lee()).map(([k]) => k);
function repintar() {
  const x = plan(ctx.d, ctx.r, ctx.apuntes, ctx.preve, marcados()); if (!x) return;
  $('planPagos').replaceChildren(...(x.esperan.length ? [linea(x.esperan.length === 1 ? 'Dejando ese pago para después' : `Dejando esos ${x.esperan.length} pagos para después`, x.queda), el('p', 'nota', `No es dinero ganado: después de la saca seguirás debiendo ${euros(x.debe)}.`)] : []));
  $('planVender').replaceChildren(el('p', '', diceVender(x)), ...(diceResto(x) ? [el('p', 'aviso', diceResto(x))] : []),
    ...x.apuros.map((a) => el('p', 'aviso', diceApuro(a))));
}
// Solo pantalla. Lo marcado se conserva mientras la aplicación siga abierta y no se guarda en ningún sitio.
export function pintarPlan(x) {
  const p = x && plan(x.d, x.r, x.apuntes, x.preve); $('plan').hidden = !p; if (!p) { olvidarPlan(); return; }
  ctx = x; $('resumenPlan').textContent = 'Paso a paso, cuánto faltaría';
  const g = p.recoger, como = JSON.stringify(p.pagos); let n = 0;
  $('planMaquinas').replaceChildren(linea('Ahora', p.ahora), ...(g ? [el('h3', '', `${n += 1}. Recoger las máquinas`), linea(`Recogiendo ${juntos(g.maquinas)} el ${larga(g.dia)}`, g.queda), el('p', 'nota', 'Cuenta lo que hay dentro y lo que se espera que vendan hasta entonces.'), ...g.faltan.map((m) => el('p', 'aviso', `No hay previsión de ${m} para todos esos días. Lo que falta no está sumado`))] : []));
  $('planTituloPagos').textContent = p.pagos.length ? `${n += 1}. Pagos que puedan esperar` : ''; $('planNotaPagos').hidden = !p.pagos.length;
  $('planTituloVender').textContent = `${n += 1}. Lo que queda por cubrir`;
  if (como !== montado) { // si los pagos son los mismos, no se toca lo que está marcado
    const antes = new Set(marcados()); campos = new Map(p.pagos.map((y) => [y.clave, campo({ texto: `${y.texto}: ${euros(y.importe)}, el ${corta(y.vence)}`, tipo: 'si', valor: antes.has(y.clave) })]));
    $('planCampos').replaceChildren(...[...campos.values()].map((c) => c.caja)); montado = como;
  }
  repintar();
}
export function olvidarPlan() { ctx = null; montado = ''; campos = new Map(); for (const i of ['planMaquinas', 'planCampos', 'planPagos', 'planVender', 'planTituloPagos', 'planTituloVender', 'resumenPlan']) $(i).replaceChildren(); }
$('planCampos')?.addEventListener('input', () => { if (ctx) repintar(); });
