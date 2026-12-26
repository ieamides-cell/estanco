// Lo que solo se mira: el dinero día a día, «¿Y si…?» y las diferencias de caja. Aquí no se guarda nada.
import { euros, corta, larga } from './dinero.js';
import { calcular, loQueFalta } from './saca.js';
import { camino, loQueSePrueba, probar, losDelBanco, diferencias, racha } from './camino.js';
import { ventasTienda, ventasMaquinas } from './prevision.js';
import { dosSemanas } from './semana.js';
import { barras } from './dibujo.js';
import { el, campo, boton } from './apuntar.js';

const $ = (id) => document.getElementById(id);
const dice = (n) => (n >= 0 ? 'FALTAN ' : 'SOBRAN ') + euros(Math.abs(n)), M = (t) => t[0].toUpperCase() + t.slice(1);
let ctx = null, montado = '', campos = null;
const INICIAL = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

function linea(izq, notas, der, nota, clase = '') {
  const l = el('div', 'linea'), a = el('div'), b = el('div', 'cuanto'); a.append(el('div', '', izq), ...notas.filter(Boolean).map((t) => el('small', '', t)));
  b.append(el('strong', clase, der)); if (nota) b.append(el('small', '', nota)); l.append(a, b); return l;
}
const siPoco = (x, como = euros) => (x.poco === x.normal ? '' : `${como(x.poco)} si se vende poco`);

// ---- El dinero, día a día
function pintarDias({ d, r, apuntes }) {
  const c = camino(d, r), ul = $('filasCamino'), abiertos = new Set([...ul.querySelectorAll('details[open]')].map((x) => x.dataset.dia));
  $('notaCamino').hidden = !c; ul.replaceChildren(); $('dibujoCamino').replaceChildren();
  $('resumenCamino').textContent = c ? c.justo ? `El día más justo antes de la saca: ${larga(c.justo)}, con ${euros(c.filas.find((x) => x.dia === c.justo).queda.normal)}` : 'Ningún día antes de la saca baja de lo que hay ahora' : 'Saldrá cuando la cuenta esté completa';
  if (!c) { ul.append(el('p', 'nota', `No se sabe: ${loQueFalta(r.incompleta)}`)); return; }
  const lleva = (f) => () => { const x = [...ul.children].find((y) => y.dataset.dia === f); if (!x) return; if (x.matches('details')) x.open = true; x.scrollIntoView({ block: 'center' }); }, dias = c.filas.filter((x) => !x.saca);
  if (dias.length > 1) $('dibujoCamino').append(barras(dias.map((x) => ({ texto: `${INICIAL[new Date(`${x.dia}T12:00Z`).getUTCDay()]} ${+x.dia.slice(8)}`, valor: x.queda.normal, dice: `${M(larga(x.dia))}: ${euros(x.queda.normal)}`, toca: lleva(x.dia) })), 'El dinero que queda cada día hasta la saca'));
  ul.append(linea('Ahora', ['efectivo y banco, sin lo que está en las máquinas'], euros(c.inicio.normal), siPoco(c.inicio), c.inicio.normal < 0 ? 'duda' : ''));
  for (const x of c.filas) {
    const f = el('details'), s = el('summary'), van = [x.tEntra.normal && `entra ${euros(x.tEntra.normal)}`, x.tSale.normal && `sale ${euros(x.tSale.normal)}`].filter(Boolean);
    const avisa = x.apuro ? `Ese día hay que pagar ${euros(x.tSale.normal)} y, antes de vender, puede que no llegue` : '';
    s.append(x.saca ? linea(`${M(larga(x.dia))}, la saca`, van, dice(-x.queda.normal), siPoco({ normal: -x.queda.normal, poco: -x.queda.poco }, dice), x.queda.normal < 0 ? 'duda' : '')
      : linea(M(larga(x.dia)), [...(van.length ? van : ['ni entra ni sale nada']), x.dia === c.justo && 'el día más justo'], euros(x.queda.normal), siPoco(x.queda), x.queda.normal < 0 ? 'duda' : ''));
    if (avisa) s.append(el('p', 'aviso', avisa));
    f.dataset.dia = x.dia; f.open = abiertos.has(x.dia); f.append(s, ...x.sale.map((y) => linea(y.texto, [], euros(-y.normal))), ...x.entra.map((y) => linea(y.texto, [], euros(y.normal), siPoco(y))));
    if (!x.entra.length && !x.sale.length) s.firstChild.dataset.dia = x.dia;
    ul.append(x.entra.length || x.sale.length ? f : s.firstChild);
  }
}

// ---- ¿Y si…? Se cambia una copia de los datos y se hace la misma cuenta.
const mirado = () => {
  const v = Object.fromEntries(Object.entries(campos).map(([k, c]) => [k, c.lee()])), de = (p) => Object.fromEntries(Object.entries(v).filter(([k, x]) => k.startsWith(p) && x).map(([k, x]) => [k.slice(p.length), x]));
  return { menos: v.menos ?? 0, entra: v.entra ?? 0, sale: v.sale ?? 0, recoge: de('recoge '), aplaza: de('aplaza ') };
};
function resultado() {
  const caja = $('saleEnsayo'), { d, r, apuntes, preve, q } = ctx, x = mirado(), mal = ['menos', 'entra', 'sale'].find((k) => Number.isNaN(x[k])), nada = !mal && !x.menos && !x.entra && !x.sale && !Object.keys(x.recoge).length && !Object.keys(x.aplaza).length;
  const ahora = linea('Ahora', [], dice(r.normal), siPoco(r, dice)); $('quitarEnsayo').hidden = nada;
  if (mal) return caja.replaceChildren(ahora, el('p', 'aviso', 'No entiendo el importe. Escríbelo así: 640,50'));
  if (nada) return caja.replaceChildren(ahora, el('p', 'nota', 'Cambia algo aquí abajo y verás cómo quedaría.'));
  if (x.menos > q.tope) return caja.replaceChildren(ahora, el('p', 'aviso', `No se puede quitar tanto: el pedido es de ${euros(q.tope)}`));
  const p = probar(d, x, preve), s = calcular(p.d, apuntes), c = camino(p.d, s), dif = s.normal - r.normal;
  if (!c) return caja.replaceChildren(ahora, el('p', 'aviso', `Así la cuenta queda incompleta. No se sabe: ${loQueFalta(s.incompleta)}`));
  const cambia = el('p', 'nota', dif ? `Son ${euros(Math.abs(dif))} ${dif < 0 ? 'mejor' : 'peor'} que ahora.` : 'La saca queda igual que ahora.');
  caja.replaceChildren(ahora, linea('Probando', [], dice(s.normal), siPoco(s, dice), s.normal > 0 ? 'duda' : ''), cambia);
  if (c.justo) caja.append(el('p', 'nota', `El día más justo sería el ${larga(c.justo)}, con ${euros(c.filas.find((y) => y.dia === c.justo).queda.normal)}.`));
  if (Object.values(x.aplaza).includes('despues')) caja.append(el('p', 'nota', 'Lo que se paga después de la saca se sigue debiendo.'));
  for (const m of p.faltan) caja.append(el('p', 'aviso', `No hay previsión de ${m} para todos esos días. Lo que se venda en los que faltan no está sumado`));
  return null;
}
function montar(q) {
  const euro = (texto, nota) => campo({ texto, tipo: 'euros', nota }), dias = q.dias.map((f) => [f, `El ${larga(f)}`]);
  campos = {
    ...(q.tope ? { menos: euro('¿Y si se pide menos a Logista? Cuánto menos') } : {}),
    ...Object.fromEntries(q.maquinas.map((m) => [`recoge ${m.maquina}`, campo({ texto: `¿Y si cambia la recogida de ${m.maquina}?`, tipo: 'uno', ops: [['', m.dia ? `Como está: el ${larga(m.dia)}` : 'Como está: sin día puesto'], ...dias.filter(([f]) => f !== m.dia).map(([f, t]) => [f, t]), ['no', 'No se recoge antes de la saca']], valor: '' })])),
    ...Object.fromEntries(q.pagos.map((p) => [`aplaza ${p.clave}`, campo({ texto: `¿Y si cambia el pago de ${p.texto}, ${euros(p.importe)}?`, tipo: 'uno', ops: [['', `Como está: ${p.vence < q.dias[0] ? 'venció' : 'vence'} el ${corta(p.vence)}`], ...dias.filter(([f]) => f !== p.vence), ['despues', 'Se paga después de la saca']], valor: '' })])),
    entra: euro('¿Y si entra otro dinero? Cuánto'), sale: euro('¿Y si hay otro gasto? Cuánto'),
  };
  $('camposEnsayo').replaceChildren(...Object.values(campos).map((c) => c.caja));
}
function pintarEnsayo(x) {
  const q = loQueSePrueba(x.d, x.r); ctx = { ...x, q }; $('formEnsayo').hidden = !q; $('resumenEnsayo').textContent = q ? 'Probar un cambio. No se guarda nada' : 'Se podrá usar cuando la cuenta esté completa';
  if (!q) { olvidarEnsayo(); return; }
  // Si lo que se puede probar no ha cambiado, no se toca lo que se está escribiendo.
  const como = JSON.stringify(q); if (como !== montado) { montar(q); montado = como; }
  $('notaEnsayo').hidden = ![...losDelBanco(x.d)].some((p) => p.vence);
  resultado();
}
function olvidarEnsayo() { montado = ''; campos = null; for (const i of ['camposEnsayo', 'saleEnsayo']) $(i).replaceChildren(); }

// ---- Diferencias de caja
const cual = (n) => (n ? `${n < 0 ? 'faltan' : 'sobran'} ${euros(Math.abs(n))}` : 'cuadra');
// Al guardar una caja se dice si cuadra y, si van varias seguidas, la racha.
export const diceRacha = (difs) => { const n = racha(difs); return n >= 3 ? `Van ${n} cajas seguidas cuadrando al euro` : ''; };
export const diceDiferencia = (x) => (x ? x.dif ? `En esa caja ${cual(x.dif)} respecto al cierre de Strator` : 'Coincide con el cierre de Strator' : '');
const VISTAS = 30;
function pintarDiferencias({ d, apuntes }) {
  const todas = diferencias(d, apuntes), xs = todas.slice(0, VISTAS), mal = xs.filter((x) => x.dif), suma = xs.reduce((s, x) => s + x.dif, 0);
  $('resumenDifs').textContent = !xs.length ? 'Todavía no hay ninguna caja contada con su cierre' : !mal.length ? xs.length === 1 ? 'La única caja contada cuadra' : `Las ${xs.length} cajas contadas cuadran` : `${mal.length} de ${xs.length} no ${mal.length === 1 ? 'cuadra' : 'cuadran'}. En total, ${suma ? cual(suma) : 'se compensan'}`;
  if (diceRacha(todas)) $('resumenDifs').textContent += `. ${diceRacha(todas)}`;
  $('filasDifs').replaceChildren(...xs.map((x) => linea(`${M(larga(x.dia))}, ${x.turno}`, [`contado ${euros(x.contado)} · cierre ${euros(x.cierre)} · ${x.quien}`, x.dif < 0 && x.bizum > 0 && `Ese día entraron ${euros(x.bizum)} por Bizum. Strator los apunta como efectivo y puede ser eso`], x.dif > 0 ? `+${euros(x.dif)}` : x.dif ? euros(x.dif) : 'cuadra', '', x.dif ? 'duda' : '')));
}

// ---- Cómo van las ventas
const cambia = (x) => (x.cambia === null ? '' : x.cambia === 0 ? 'igual que' : `un ${Math.abs(x.cambia)} % ${x.cambia > 0 ? 'más' : 'menos'} que`);
function pintarSemana({ lecturas, ajustes, hoy }) {
  const t = lecturas?.length ? dosSemanas(ventasTienda(lecturas, ajustes).bien, hoy) : null, hay = t?.filas.some((x) => x.ahora !== null || x.antes !== null), sitio = $('filasSemana'); $('semana').hidden = !hay; sitio.replaceChildren(); if (!hay) { $('resumenSemana').textContent = ''; return; }
  const esta = t.pasada ? 'La semana pasada' : 'Esta semana', otra = t.pasada ? 'la anterior' : 'la pasada', dias = (n) => (n === 1 ? 'un día' : `${n} días`);
  $('resumenSemana').textContent = t.dias ? `${esta}, la tienda va ${cambia(t)} ${otra}` : `${esta} todavía no se puede comparar`;
  if (t.dias) sitio.append(el('p', 'nota', `Comparando los mismos ${dias(t.dias)}: ${euros(t.ahora)} contra ${euros(t.antes)}.`));
  sitio.append(barras(t.filas.map((x) => ({ texto: INICIAL[new Date(`${x.dia}T12:00Z`).getUTCDay()], valor: x.ahora, marca: x.antes, dice: `${M(larga(x.dia))}: ${x.ahora === null ? 'sin datos' : euros(x.ahora)}. Siete días antes: ${x.antes === null ? 'sin datos' : euros(x.antes)}` })), 'Ventas de la tienda, día a día'), el('p', 'nota', `La barra es ${esta.toLowerCase()}. La raya, ${otra}.`));
  sitio.append(...t.filas.filter((x) => x.ahora !== null || x.antes !== null).map((x) => linea(M(larga(x.dia)), [], x.ahora === null ? '—' : euros(x.ahora), x.antes === null ? '' : `${otra}, ${euros(x.antes)}`)));
  for (const [m, ventas] of Object.entries(ventasMaquinas(lecturas))) { const y = dosSemanas(ventas, hoy); if (y.dias && (y.ahora || y.antes)) sitio.append(linea(m, [`en efectivo, los mismos ${dias(y.dias)}`], euros(y.ahora), `${y.cambia === null ? '' : `${cambia(y)} ${otra}, `}${euros(y.antes)}`)); }
  if (t.mejor) sitio.append(el('p', 'nota', `El mejor día de los últimos tres meses que tengo: el ${larga(t.mejor.dia)}, con ${euros(t.mejor.importe)}.`));
}

const TROZOS = ['camino', 'ensayo', 'difs', 'semana'];
// `x`: { d, r, apuntes, preve }. Sin datos no se enseña nada.
export function pintarMirar(x) { for (const i of TROZOS) $(i).hidden = !x; if (!x) { olvidarMirar(); return; } pintarDias(x); pintarEnsayo(x); pintarDiferencias(x); pintarSemana(x); }
export function olvidarMirar() { ctx = null; olvidarEnsayo(); for (const i of ['filasCamino', 'dibujoCamino', 'filasDifs', 'filasSemana', 'resumenCamino', 'resumenEnsayo', 'resumenDifs', 'resumenSemana']) $(i).replaceChildren(); }

$('formEnsayo').addEventListener('submit', (ev) => ev.preventDefault());
$('formEnsayo').addEventListener('input', () => { if (ctx && campos) resultado(); });
$('formEnsayo').append(Object.assign(boton('Quitar la prueba', () => { if (ctx?.q) { montar(ctx.q); resultado(); } }, 'suave'), { id: 'quitarEnsayo', hidden: true }));
