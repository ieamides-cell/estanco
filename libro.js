// Lo que en 2026 se apuntaba en los Excel, sacado de los mismos archivos: las ventas de cada día repartidas y cada movimiento del banco.
// No cambia nada de la cuenta de la saca: solo se guarda, se comprueba y se mira.
import { euros, corta, larga, dia } from './dinero.js';
import { vigentes } from './archivos.js';
import { plano } from './leer.js';
import { apuntesDe, huecos, nombreBanco } from './movimientos.js';
import { listaFacturas } from './logista.js';
import { el, boton } from './apuntar.js';

const suma = (xs) => xs.reduce((s, x) => s + x, 0);
// ---- Las ventas de un día, repartidas como en el libro Fiscal, por la columna «Actividad» de Strator. Comprobado del 14 al 22/12/2026.
export const REPARTO = [
  ['tabaco', 'Tabaco', ['Cigarrillos Nacional', 'Cigarros Nacional', 'Picadura Nacional']], ['fumador', 'Artículos de fumador y otros', ['Accesorios De Fumador', 'Productos De Fumador', 'Apoyo Comercial', 'Publicaciones', 'Otro']],
  ['bebidas', 'Bebidas y alimentación', ['Bebidas', 'Alimentación']], ['nicotina', 'Nicotina y cigarrillo electrónico', ['Productos De Nicotina', 'Cigarrillo Electrónico']],
  ['terceros', 'Recargas y otros cobros para terceros', ['Telefonia', 'Contenidos Digitales', 'Emoney']], ['sellos', 'Sellos', ['Signos De Franqueo']],
];
const DE = new Map(REPARTO.flatMap(([k, , xs]) => xs.map((x) => [plano(x), k])));
const informes = (lecturas) => [...vigentes(lecturas).values()].filter((l) => l.tipo === 'productos' && l.datos.act && l.datos.desde === l.datos.hasta);
export const diasRepartidos = (lecturas) => informes(lecturas).map((l) => l.datos.desde).sort().reverse();

export function reparto(lecturas, f) {
  const l = informes(lecturas).find((x) => x.datos.desde === f); if (!l) return null;
  const v = [...vigentes(lecturas).values()], del = (t) => v.filter((x) => x.tipo === t && dia(x.datos.desde) === f).map((x) => x.datos);
  const por = Object.fromEntries(REPARTO.map(([k]) => [k, 0])), raras = []; for (const [a, i] of Object.entries(l.datos.act)) { const k = DE.get(plano(a)); if (k) por[k] += i; else if (i) raras.push([a || 'Sin actividad', i]); }
  // El tabaco que va a las máquinas sale en Strator como vendido «a cuenta de cliente» (caja 0). No es venta de la tienda.
  const maquinas = suma(del('caja0').map((c) => c.importe)); por.tabaco -= maquinas;
  const cierres = del('cierre'), cobrado = cierres.length ? suma(cierres.map((c) => c.efectivo + c.tarjeta - suma(c.otros.map((o) => o.importe)))) : null, total = l.datos.total - maquinas;
  return { por, raras, maquinas, total, cobrado, dif: cobrado == null ? null : total - cobrado, aMedias: dia(l.cuando) === f };
}

// ---- Pantalla
const $ = (id) => document.getElementById(id), M = (t) => t[0].toUpperCase() + t.slice(1), CUANTOS = 15;
let modo = 'ventas', cual = null, cuantos = CUANTOS, ctx = null;
const linea = (t, i, nota, clase = '') => { const li = el('li', clase), a = el('div', 'linea'), n = el('div'); n.append(el('div', '', t)); if (nota) n.append(el('small', '', nota)); a.append(n, el('strong', '', euros(i))); li.append(a); return li; };

export function pintarLibro(lecturas) {
  ctx = lecturas; const s = $('libro'), sitio = $('filasLibro'), dias = lecturas ? diasRepartidos(lecturas) : [], bancos = lecturas ? apuntesDe(lecturas) : new Map(), facturas = lecturas ? listaFacturas([...vigentes(lecturas).values()]) : [];
  s.hidden = !dias.length && !bancos.size && !facturas.length; sitio.replaceChildren(); $('resumenLibro').textContent = ''; if (s.hidden) return;
  if (modo === 'ventas' ? !dias.length : modo === 'facturas' ? !facturas.length : !bancos.has(modo)) { modo = dias.length ? 'ventas' : [...bancos.keys()][0] ?? 'facturas'; cual = null; } if (!dias.includes(cual)) [cual = null] = dias;
  const nota = (t, clase = 'nota') => sitio.append(el('p', clase, t)), mira = (m) => { modo = m; cuantos = CUANTOS; pintarLibro(ctx); $('filasLibro').querySelector(`[data-modo="${m}"]`)?.focus(); }, bs = el('div', 'botones');
  for (const [m, t] of [...(dias.length ? [['ventas', 'Ventas']] : []), ...[...bancos.keys()].map((c) => [c, `Banco ···${c}`]), ...(facturas.length ? [['facturas', 'Logista']] : [])]) { const b = boton(t, () => mira(m), `corto${m === modo ? ' puesto' : ''}`); b.dataset.modo = m; b.setAttribute('aria-pressed', m === modo); bs.append(b); }
  $('resumenLibro').textContent = dias.length ? `Ventas hasta el ${corta(dias[0])}` : ''; sitio.append(bs); const ol = el('ul');
  if (modo === 'ventas') {
    const elige = el('select'); elige.setAttribute('aria-label', 'Qué día'); elige.append(...dias.map((f) => Object.assign(el('option', '', M(larga(f))), { value: f }))); elige.value = cual;
    elige.addEventListener('change', () => { cual = elige.value; pintarLibro(ctx); $('filasLibro').querySelector('select')?.focus(); });
    const r = reparto(lecturas, cual); sitio.append(elige);
    ol.append(...REPARTO.filter(([k]) => r.por[k]).map(([k, t]) => linea(t, r.por[k])), ...r.raras.map(([a, i]) => linea(a, i, 'No sé en qué grupo va', 'duda')), linea('Vendido en la tienda', r.total, '', 'total')); sitio.append(ol);
    if (r.maquinas) nota(`Aparte, ${euros(r.maquinas)} de tabaco que se llevó a las máquinas.`);
    if (r.dif) nota(`Los cierres de caja suman ${euros(Math.abs(r.dif))} ${r.dif > 0 ? 'menos' : 'más'}. ${r.dif > 0 ? 'Puede faltar un cierre.' : 'Puede que el informe se sacara antes de cerrar.'}`, 'aviso');
    else nota(r.dif === 0 ? 'Coincide con los cierres de caja.' : 'No tengo los cierres de caja de ese día: no lo he podido comprobar.');
    if (r.aMedias) nota('El informe se sacó ese mismo día: puede no estar entero.', 'aviso');
    return;
  }
  if (modo === 'facturas') {
    ol.append(...facturas.slice(0, cuantos).map((f) => linea(f.que, f.importe, `Del ${corta(f.emision)} · ${f.dice}`))); sitio.append(ol);
    if (facturas.length > cuantos) sitio.append(boton('Ver más', () => { cuantos += 50; pintarLibro(ctx); }, 'suave'));
    nota('Aquí solo están las facturas que se han bajado. Si se ha pagado o no, lo dicen el corte cero y el banco.'); return;
  }
  const xs = bancos.get(modo), faltan = huecos(xs), ultimos = xs.slice(-cuantos).reverse(), u = xs.at(-1);
  nota(`${xs.length} movimientos, del ${corta(xs[0].dia)} al ${corta(u.dia)}. Saldo después del último: ${euros(u.saldo)}.`);
  for (const h of faltan.slice(-3)) nota(`Entre el ${corta(h.desde)} y el ${corta(h.hasta)} faltan movimientos: ${euros(h.falta)}. Baja del banco los de esos días.`, 'aviso');
  ol.append(...ultimos.map((x) => linea(nombreBanco(x.clase, x.importe), x.importe, `${corta(x.dia)} · saldo ${euros(x.saldo)}`))); sitio.append(ol);
  if (xs.length > cuantos) sitio.append(boton('Ver más', () => { cuantos += 50; pintarLibro(ctx); }, 'suave'));
  nota('Quién y para qué no se guarda aquí. Está en el archivo del banco.');
}
export function olvidarLibro() { modo = 'ventas'; cual = null; cuantos = CUANTOS; pintarLibro(null); }
