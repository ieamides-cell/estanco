// Qué productos dejan más dinero, por mes y por día, con el beneficio que da Strator en «Ventas por producto».
// Es antes de los gastos. Aquí no se cambia nada de la cuenta de la saca: solo se mira.
import { euros, corta, larga, dia, sumarDias, diasEntre } from './dinero.js';
import { vigentes } from './archivos.js';
import { festivo } from './mano.js';
import { el, boton } from './apuntar.js';

export const CUANTOS = 20, MINIMO = 0.01; // los 20 primeros, y ninguno que deje menos del 1 %
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const mesLargo = (m) => `${MESES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const finDe = (m) => sumarDias(`${m.slice(5) === '12' ? `${+m.slice(0, 4) + 1}-01` : `${m.slice(0, 5)}${String(+m.slice(5) + 1).padStart(2, '0')}`}-01`, -1);
const informes = (lecturas) => [...vigentes(lecturas).values()].filter((l) => l.tipo === 'productos' && l.datos.deja);

export function periodos(lecturas) {
  const ls = informes(lecturas), nuevo = (xs) => [...new Set(xs)].sort().reverse();
  return { mes: nuevo(ls.filter((l) => l.datos.desde.slice(0, 7) === l.datos.hasta.slice(0, 7)).map((l) => l.datos.desde.slice(0, 7))), dia: nuevo(ls.filter((l) => l.datos.desde === l.datos.hasta).map((l) => l.datos.desde)) };
}

// `cual`: un mes (AAAA-MM) o un día. Un mes se junta con el informe que coja más días y los sueltos que falten: ningún día entra dos veces.
export function deja(lecturas, cual, { hoy, v, cerrados = [] }) {
  const esMes = cual.length === 7, [ini, fin] = esMes ? [`${cual}-01`, finDe(cual)] : [cual, cual], tengo = new Set(), usados = [];
  const ls = informes(lecturas).filter((l) => l.datos.desde >= ini && l.datos.hasta <= fin && (esMes || l.datos.desde === l.datos.hasta));
  const largo = (l) => diasEntre(l.datos.desde, l.datos.hasta), dias = (a, b) => Array.from({ length: diasEntre(a, b) + 1 }, (_, i) => sumarDias(a, i));
  for (const l of ls.sort((a, b) => largo(b) - largo(a) || b.cuando.localeCompare(a.cuando))) {
    const suyos = dias(l.datos.desde, l.datos.hasta); if (suyos.some((f) => tengo.has(f))) continue;
    suyos.forEach((f) => tengo.add(f)); usados.push(l);
  }
  if (!usados.length) return null;
  const todo = new Map(), nombres = new Map(), sin = [0, 0];
  for (const { datos: { deja: x } } of usados.sort((a, b) => a.datos.desde.localeCompare(b.datos.desde))) {
    for (const [ref, b, u, nombre, raro] of x.p) {
      const k = ref || `=${nombre}`, y = todo.get(k) ?? { b: 0, u: 0, raro: false }; if (nombre) nombres.set(k, nombre);
      y.b += b; y.u += u; y.raro ||= Boolean(raro); todo.set(k, y);
    }
    sin[0] += x.sin[0]; sin[1] += x.sin[1];
  }
  const xs = [...todo].sort((a, b) => b[1].b - a[1].b), total = xs.reduce((s, [, y]) => s + y.b, 0), max = xs[0]?.[1].b ?? 0;
  const filas = xs.filter(([, y]) => y.b > 0 && y.b >= total * MINIMO).slice(0, CUANTOS).map(([k, y]) => ({ nombre: nombres.get(k) ?? `Producto ${k}`, importe: y.b, vendidos: y.u, parte: y.b / total, ancho: y.b / max, raro: y.raro }));
  // Días abiertos del mes que ya han pasado y no están en ningún informe.
  const hasta = fin < hoy ? fin : sumarDias(hoy, -1), faltan = esMes && hasta >= ini ? dias(ini, hasta).filter((f) => !tengo.has(f) && !cerrados.includes(new Date(`${f}T12:00Z`).getUTCDay()) && !festivo(f, v)) : [];
  // Un informe sacado el mismo día que acaba no tiene el día entero.
  const aMedias = usados.filter((l) => dia(l.cuando) === l.datos.hasta).map((l) => l.datos.hasta);
  return { filas, total, juntos: filas.reduce((s, x) => s + x.parte, 0), productos: xs.length, primero: [...tengo].sort()[0], ultimo: [...tengo].sort().at(-1), faltan, aMedias, sin };
}

// ---- Pantalla
const $ = (id) => document.getElementById(id), M = (t) => t[0].toUpperCase() + t.slice(1);
const porCien = (n) => `${(n * 100).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const lista = (fs) => (fs.length > 6 ? `${fs.length} días` : fs.length === 1 ? `el ${corta(fs[0])}` : `el ${fs.slice(0, -1).map(corta).join(', ')} y el ${corta(fs.at(-1))}`);
let modo = 'mes', cual = null, ctx = null;

function fila(x, i) {
  const li = el('li'), a = el('div', 'linea'), n = el('div'), c = el('div', 'cuanto'), via = el('div', 'via'), b = el('i');
  n.append(el('div', '', `${i + 1}. ${x.nombre}`), el('small', '', `${x.vendidos.toLocaleString('es-ES')} ${x.vendidos === 1 ? 'vendido' : 'vendidos'}`));
  c.append(el('strong', '', euros(x.importe)), el('small', '', porCien(x.parte))); a.append(n, c);
  b.style.width = `${Math.max(1, x.ancho * 100)}%`; via.append(b); li.append(a, via);
  if (x.raro) li.append(el('small', 'duda', 'Strator le pone más beneficio que venta. Revisa su precio de compra'));
  return li;
}

export function pintarDeja(x) {
  ctx = x; const s = $('deja'), sitio = $('filasDeja'); s.hidden = !x; sitio.replaceChildren(); $('resumenDeja').textContent = ''; if (!x) return;
  const hay = periodos(x.lecturas);
  if (!hay.mes.length && !hay.dia.length) {
    $('resumenDeja').textContent = 'Falta el archivo de Strator';
    sitio.append(el('p', 'nota', 'Sale del archivo «Ventas por producto, familia y proveedor» de Strator. Mételo con los de la mañana. Vale el de un día y también el de un mes entero.')); return;
  }
  if (!hay[modo].length) modo = modo === 'mes' ? 'dia' : 'mes'; if (!hay[modo].includes(cual)) [cual] = hay[modo];
  const mira = (m, f) => { modo = m; cual = f; pintarDeja(ctx); }, bs = el('div', 'botones'), nombre = (f) => (f.length === 7 ? M(mesLargo(f)) : M(larga(f)));
  for (const [m, t] of [['mes', 'Por mes'], ['dia', 'Por día']]) { const b = boton(t, () => { mira(m, null); $('filasDeja').querySelector(`[data-modo=${m}]`)?.focus(); }, `corto${m === modo ? ' puesto' : ''}`); b.dataset.modo = m; b.disabled = !hay[m].length; b.setAttribute('aria-pressed', m === modo); bs.append(b); }
  const elige = el('select'); elige.setAttribute('aria-label', modo === 'mes' ? 'Qué mes' : 'Qué día'); elige.append(...hay[modo].map((f) => Object.assign(el('option', '', nombre(f)), { value: f }))); elige.value = cual;
  elige.addEventListener('change', () => { mira(modo, elige.value); $('filasDeja').querySelector('select')?.focus(); });
  const r = deja(x.lecturas, cual, x), nota = (t, clase = 'nota') => sitio.append(el('p', clase, t)); sitio.append(bs, elige);
  const ultimo = deja(x.lecturas, hay.mes[0] ?? hay.dia[0], x).filas[0]; $('resumenDeja').textContent = ultimo ? `En ${hay.mes[0] ? MESES[+hay.mes[0].slice(5) - 1] : 'el último día'}, el primero: ${ultimo.nombre}` : '';
  if (!r.filas.length) { nota('Ese día Strator no da beneficio en ningún producto.'); return; }
  nota(`${modo === 'mes' ? `Del ${corta(r.primero)} al ${corta(r.ultimo)}` : M(larga(cual))}, todo junto ha dejado ${euros(r.total)}. ${r.filas.length === 1 ? 'Este deja' : `Estos ${r.filas.length} dejan`} el ${porCien(r.juntos)}.`);
  if (r.faltan.length) nota(`Falta meter ${lista(r.faltan)}.`, 'aviso');
  if (r.aMedias.length) nota(`El archivo del ${corta(r.aMedias.at(-1))} se sacó ese mismo día: puede no estar entero.`, 'aviso');
  const ol = el('ol'); ol.append(...r.filas.map(fila)); sitio.append(ol);
  nota('Es el beneficio que calcula Strator, antes de pagar gastos. Lo de las máquinas cuenta el día que se cargan, no el día que se vende. No está comprobado que salgan aquí todas las cargas.');
  if (r.sin[0]) nota(`Aquí falta lo que Strator vende sin decir cuánto deja, como algunas recargas: ${euros(r.sin[1])} de venta.`);
}
export function olvidarDeja() { modo = 'mes'; cual = null; pintarDeja(null); }
