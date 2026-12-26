// Qué va en cada hoja del Excel. Sale todo lo guardado, también lo corregido o sustituido: una columna dice si vale.
import { juntar, SITIOS } from './saca.js';
import { vivos } from './mano.js';
import { verCorte, QUEDA } from './corte.js';
import { actualDe } from './actuales.js';
import { vigentes, turnoDe, claseDe, nombreClase, CLASES, ENTRAN, ENTRO, aLocal } from './archivos.js';
import { dia, sumarDias } from './dinero.js';
import { apuntesDe, nombreBanco } from './movimientos.js';
import { REPARTO, reparto, diasRepartidos } from './libro.js';
import { gastos, dicePista } from './gastos.js';

const local = (t) => (t?.endsWith('Z') ? aLocal(new Date(t)) : t);
const puesta = (t) => { const l = local(t); return `${+l.slice(8, 10)}/${+l.slice(5, 7)}/${l.slice(0, 4)}`; };
const uno = (tabla, k) => tabla[k] ?? k ?? null;
const SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const GRUPOS = { pagar: ['Hay que pagar', 'Sí'], antes: ['Otros pagos antes de la saca', 'Sí'], hay: ['Hay', 'Sí'], espera: ['Se espera', 'Sí'], aparte: ['No está contado', 'No'] };
const MOTIVO = { despues: 'Contada después de otra', antes: 'Contada antes que otra', mismo: 'Corrige el mismo recuento' };
const de = (x) => (x === 'tienda' ? 'La tienda' : x), quien = { cuenta: 'Con el dinero de esta cuenta', caja: 'En efectivo', banco: 'Por el banco' };

function cuenta({ d, r }) {
  const filas = [], falta = r.incompleta.length > 0;
  for (const l of Object.keys(GRUPOS).flatMap((g) => r.lineas.filter((x) => x.grupo === g))) {
    const [grupo, suma] = GRUPOS[l.grupo], pon = (x, texto, si) => filas.push([grupo, texto, x.normal, x.normal == null ? null : x.poco ?? x.normal, x.estado || (x.normal == null ? 'falta' : ''), si]);
    pon(l, l.texto, l.normal == null ? 'No' : suma);
    for (const p of l.partes ?? []) pon(p, `    ${p.texto}`, 'No. Es parte de la línea de arriba');
  }
  const nota = falta ? `Cuenta incompleta. No se sabe: ${r.incompleta.join(', ')}` : 'Lo que hay que pagar menos lo que hay y lo que se espera';
  filas.push(['Resultado', 'Falta para la saca. Si es negativo, sobra', falta ? null : r.normal, falta ? null : r.poco, nota, ''], ['Resultado', 'Lo mismo, sin contar huchas ni banco', falta ? null : r.normalSin, falta ? null : r.pocoSin, nota, ''],
    ...(r.segun ?? []).map((s) => ['Según las máquinas', s.texto, falta ? null : s.normal, falta ? null : s.poco, nota, '']));
  return { nombre: 'Cuenta de hoy', columnas: 'Apartado|Concepto|Importe:euros|Si se vende poco:euros|Cómo se sabe|¿Suma en la cuenta?', filas, siempre: d };
}
function notas({ d, r, verdad, cuando }) {
  return { nombre: 'Avisos y notas', columnas: 'Tema|Texto|Fecha:momento', siempre: true, filas: [
    ['Nota', verdad ? 'Datos sacados de la aplicación en esta fecha. Hasta la revisión, mandan los Excel de siempre' : 'DATOS INVENTADOS. Es el ejemplo de la aplicación', local(cuando)], ...(d.saca ? [['Nota', 'Día de la saca', d.saca.pago]] : []),
    ['Nota', 'Este archivo no lleva contraseña. Lo que se cambie aquí no vuelve a la aplicación', null], ['Nota', 'Una casilla vacía es un dato que falta, no un cero', null], ...r.avisos.map((t) => ['Aviso', t, null])] };
}
function cajas({ contenidos, apuntes }) {
  const son = new Set(apuntes.map((a) => a.id)), valen = juntar(apuntes), filas = new Map();
  for (const c of contenidos) for (const a of c.apuntes ?? []) {
    const j = valen.get(`${a.dia}|${a.turno}`), si = j?.apuntes.some((x) => x.id === a.id);
    if (son.has(a.id) && !filas.has(a.id)) filas.set(a.id, [a.dia, a.turno, a.importe, a.quien, local(a.creado), !si ? 'No' : j.importe === null ? 'Dudoso: hay otra cifra distinta' : 'Sí', uno(MOTIVO, a.motivo), c.nombre]);
  }
  return { nombre: 'Cajas contadas', columnas: 'Día:dia|Turno|Importe:euros|Quién|Apuntado el:momento|¿Vale?|Motivo|Aparato', filas: [...filas.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[4].localeCompare(b[4])) };
}

// Lo puesto a mano. Cada tipo da una o varias filas: (datos, resto de la clave, ajustes)
const previsto = (x) => [x.normal, x.poco, x.cerrado ? 'Sí' : null, x.origen === 'media' ? 'Media de las ventas' : 'Puesta a mano'];
const MANO = {
  saca: ['Sacas', 'Día del pago:dia|Pedido:euros|De dónde sale|Recargas:euros|Total de Logista:euros|Pagada el:momento', (x) => [[x.pago, x.pedido, uno({ factura: 'Factura de Logista', pedido: 'Pedido, sin factura todavía', ojo: 'Calculado a ojo' }, x.origen), x.recargas, x.total, x.pagada]]],
  recuento: ['Recuentos', `Contado el:momento|Importe:euros|${Object.values(SITIOS).map((t) => `${t}:euros`).join('|')}|Cómo estaba la tienda|Caja que no estaba dentro:dia|Efectivo que marcaba Strator:euros|Lo recogido de las máquinas`, (x, _, aj) => [[x.cuando, x.importe, ...Object.keys(SITIOS).map((k) => x.sitios?.[k] ?? null), x.cerrados == null ? null : x.abierta ? `Abierta, turno de ${aj.turnos[x.cerrados]?.nombre ?? '?'}` : `Turnos ya cerrados ese día: ${x.cerrados}`, x.sinAyer, x.vendido, Object.entries(x.maquinas ?? {}).map(([m, y]) => `${m}: ${y === 'si' ? 'dentro del recuento' : 'aparte'}`).join('; ') || null]]],
  corte: ['Cortes cero', `Saca del:dia|Pagada el:momento|Contado el:momento|${Object.values(QUEDA).map((t) => `${t}:euros`).join('|')}|Huchas sin recoger:euros|Bancos:euros|Dinero sin el cambio:euros|Cambio con los tubos:euros|Total:euros|Tabaco a precio de venta:euros|Qué falta`, (x, _, aj, ls) => { const c = verCorte(x, ls), t = (xs) => (xs?.length && xs.every((y) => y.importe != null) ? xs.reduce((s, y) => s + y.importe, 0) : null); return [[x.saca, x.pagada, x.cuando, ...Object.keys(QUEDA).map((k) => x.sitios?.[k] ?? null), t(x.huchas), t(x.bancos), c.totalLibre, c.totalCambio, c.total, c.totalTabaco, c.faltan.join('; ') || null]]; }],
  cambio: ['Cambio que no se toca', 'Fijado el:dia|Importe:euros', (x) => [[x.fecha, x.importe]]],
  pago: ['Otros pagos', 'Qué es|Importe:euros|Se puede pagar hasta:dia|Con qué dinero|Pagado el:momento|De dónde salió', (x) => [[x.texto, x.importe, x.vence, x.con === 'aparte' ? x.conQue : uno(quien, x.con), x.pagado, x.pagado ? uno(quien, x.de) : null]]],
  mueve: ['Dinero que se mueve', 'Cuándo:momento|Qué ha pasado|Qué es|Importe:euros|Dónde ha entrado', (x) => [[x.cuando, uno({ alBanco: 'Efectivo que se lleva al banco', delBanco: 'Efectivo que se saca del banco', entra: 'Dinero que entra y no es una venta', aCasa: 'Del estanco a casa', aEstanco: 'De casa al estanco', recojo: 'Recogido de una máquina' }, x.que), x.texto || x.maquina, x.importe, x.que === 'entra' ? uno({ caja: 'En efectivo', banco: 'En el banco' }, x.en) : null]]],
  prev: ['Previsión por día', 'De|Día:dia|Normal:euros|Floja:euros|Cerrado|De dónde sale', (x, k) => [[de(k[0]), k[1], ...previsto(x)]]],
  semana: ['Semana normal', 'De|Día de la semana|Normal:euros|Floja:euros|Cerrado|De dónde sale', (x, k) => Object.entries(x).map(([i, p]) => [de(k[0]), uno(SEMANA, i), ...previsto(p)])],
  recoge: ['Recogidas previstas', 'Máquina|Día:dia', (x, k) => [[k[0], x.dia]]],
  como: ['Cómo se recoge', 'Máquina|Cómo', (x, k) => [[k[0], x.texto]]],
  fiesta: ['Fiestas locales', 'Día:dia|Fiesta', (x, k) => [[k[0], x.abre ? `${x.nombre}. Ese día se abre` : x.nombre]]],
  ingreso: ['Ingresos en el banco', 'Día:dia|Importe:euros|De dónde salió', (x, k) => [[k[0], Number(k[2]), uno({ dentro: 'Del efectivo contado', fuera: 'Ya estaba fuera' }, x.clase)]]],
  entro: ['Dinero que entró en el banco', 'Día:dia|Importe:euros|Qué era', (x, k) => [[k[0], Number(k[1]), uno(ENTRO, x.clase)]]],
  visto: ['Recibos dados por pagados', 'Recibo del:dia|Importe:euros', (x, k) => { const [, f, i] = k[0].split(' '); return [[f, Number(i)]]; }],
  bizum: ['Bizum que no son ventas', 'Día:dia|Importe:euros|Qué es', (x, k) => [[k[0], Number(k[1]), uno({ venta: 'Sí es una venta', fuera: 'No es una venta' }, x.clase)]]],
  aparta: ['Días fuera de la media', 'De|Día:dia', (x, k) => [[de(k[0]), k[1]]]],
  salida: ['Qué fue cada movimiento', 'Concepto|Turno que empezó el:momento|Importe:euros|Qué fue', (x, k) => [[null, k[0], Number(k[1]), uno(Number(k[1]) > 0 ? ENTRAN : CLASES, x.clase)]]],
  concepto: ['Qué fue cada movimiento', '', (x, k) => [[k.join('|'), null, null, uno(CLASES, x.clase)]]],
  entrada: ['Qué fue cada movimiento', '', (x, k) => [[k.join('|'), null, null, uno(ENTRAN, x.clase)]]],
};
function aMano({ manuales, ajustes, lecturas }) {
  const todos = [...new Map(manuales.map((m) => [m.id, m])).values()].sort((a, b) => a.creado.localeCompare(b.creado)), v = vivos(todos), hojas = new Map();
  const luego = new Map(); for (const m of todos) for (const x of m.antes ?? []) luego.set(x, m);
  const vale = (m) => { const x = v.get(m.clave); if (x?.ids.includes(m.id)) return x.distintos.length > 1 ? 'Dudoso: hay otro dato distinto' : 'Sí'; const n = luego.get(m.id); return n ? `No. ${n.quien} lo ${n.datos ? 'cambió' : 'quitó'} el ${puesta(n.creado)}` : 'No'; };
  for (const m of todos) {
    if (!m.datos) continue; // es una retirada: se dice en la fila de lo que quitó
    const [tipo, ...resto] = m.clave.split('|'), [nombre, columnas, filas] = MANO[tipo] ?? ['Otros datos', 'Clave|Dato', (x) => [[m.clave, JSON.stringify(x)]]];
    if (!hojas.has(nombre)) hojas.set(nombre, { nombre, columnas: `${columnas || MANO.salida[1]}|Quién|Apuntado el:momento|¿Vale?`, filas: [] });
    hojas.get(nombre).filas.push(...filas(m.datos, resto, ajustes, lecturas ?? []).map((f) => [...f, m.quien, local(m.creado), vale(m)]));
  }
  return [...hojas.values()];
}

// Los billetes y monedas de cada arqueo y de cada corte cero.
function piezas({ manuales }) {
  const de = (x) => (x.clave.startsWith('corte') ? 'Corte cero' : 'Arqueo'), filas = [...vivos(manuales).values()].filter((x) => /^(recuento|corte)\|/.test(x.clave)).flatMap((x) => x.distintos).filter((m) => m.datos?.cuenta).sort((a, b) => a.datos.cuando.localeCompare(b.datos.cuando)).flatMap((m) => Object.entries(m.datos.cuenta).flatMap(([s, c]) => [...Object.entries(c.piezas ?? {}).sort((a, b) => b[0] - a[0]).map(([p, n]) => [m.datos.cuando, de(m), SITIOS[s] ?? s, +p, n, p * n]), ...(c.montones ?? []).map((i) => [m.datos.cuando, de(m), SITIOS[s] ?? s, null, null, i])]));
  return { nombre: 'Billetes y monedas', columnas: 'Contado el:momento|De qué|Sitio|Billete o moneda:euros|Cuántos|Suma:euros', filas };
}

function deArchivos({ lecturas, ajustes, d }) {
  const todas = [...new Map(lecturas.map((l) => [l.id, l])).values()].sort((a, b) => a.cuando.localeCompare(b.cuando)), v = vigentes(todas), hojas = [];
  const vale = (l) => (v.get(l.clave).id === l.id ? 'Sí' : 'No. Hay uno más nuevo'), son = (t) => todas.filter((l) => l.tipo === t), valen = (t) => son(t).filter((l) => v.get(l.clave).id === l.id);
  const pon = (nombre, columnas, filas) => hojas.push({ nombre, columnas, filas });
  pon('Cierres de caja', 'Desde:momento|Hasta:momento|Turno|Efectivo:euros|Tarjeta:euros|Entradas y salidas del cajón:euros|Cuáles|¿Vale?', son('cierre').map((l) => { const c = l.datos; return [c.desde, c.hasta, turnoDe(c.desde, c.hasta, ajustes.turnos), c.efectivo, c.tarjeta, c.otros.reduce((s, o) => s + o.importe, 0), c.otros.map((o) => o.texto).join('; '), vale(l)]; }));
  const clase = (m) => nombreClase({ importe: m.importe, clase: d.movs?.find((x) => x.cuando === m.cuando && x.importe === m.importe && x.concepto === m.concepto)?.clase ?? claseDe(m.concepto, m.importe > 0) }) ?? 'Sin explicar';
  pon('Entradas y salidas', 'Cuándo:momento|Concepto|Tipo en Strator|Importe:euros|Qué fue|¿Vale?', son('diario').flatMap((l) => l.datos.fondos.map((m) => [m.cuando, m.concepto, m.etiqueta, m.importe, clase(m), vale(l)])));
  pon('Huchas', 'Medida el:momento|Máquina|Importe:euros|¿Vale?', son('valor').flatMap((l) => l.datos.huchas.map((h) => [l.cuando, h.maquina, h.importe, vale(l)])));
  pon('Recogidas', 'Recogida el:momento|Máquina|Importe:euros', [...new Map(valen('recogidas').flatMap((l) => l.datos.hechas).map((r) => [`${r.maquina}|${r.cuando}`, [r.cuando, r.maquina, r.importe]])).values()].sort((a, b) => a[0].localeCompare(b[0])));
  // Un día puede venir en varios informes: manda el último que se sacó.
  const porDia = new Map(); for (const l of valen('ventas')) for (let f = l.datos.desde; f <= l.datos.hasta; f = sumarDias(f, 1)) porDia.set(f, l);
  pon('Ventas de las máquinas', 'Día:dia|Máquina|Efectivo:euros|Tarjeta:euros|Informe sacado el:momento', [...porDia].sort().flatMap(([f, l]) => [...new Set(Object.keys(l.datos.por).filter((k) => k.split('|')[1] === f).map((k) => k.split('|')[0]))].sort().map((m) => [f, m, l.datos.por[`${m}|${f}|efectivo`] ?? 0, l.datos.por[`${m}|${f}|tarjeta`] ?? 0, l.cuando])));
  pon('Banco', 'Sacado el:momento|Cuenta (4 últimas cifras)|Saldo:euros|Último movimiento:dia|¿Vale?', son('banco').map((l) => [l.cuando, l.datos.cuenta, l.datos.importe, l.datos.ultimo, vale(l)]));
  const entro = new Map(); for (const l of son('banco')) for (const [k, i] of [['bizum', 0], ['cajero', 1], ['ingresos', 2]]) for (const [f, x] of Object.entries(l.datos[k] ?? {})) { const c = `${f}|${l.datos.cuenta}`; if (!entro.has(c)) entro.set(c, [null, null, null]); entro.get(c)[i] = x; }
  pon('Bizum e ingresos', 'Día:dia|Cuenta (4 últimas cifras)|Bizum recibidos:euros|Ingresado en cajero:euros|Ingresado en efectivo:euros', [...entro].sort().map(([c, x]) => [...c.split('|'), ...x]));
  const sueltos = new Map(); for (const l of son('banco')) for (const [f, xs] of Object.entries(l.datos.bizums ?? {})) if (!sueltos.has(`${f}|${l.datos.cuenta}`)) sueltos.set(`${f}|${l.datos.cuenta}`, xs);
  pon('Bizum uno a uno', 'Día:dia|Cuenta (4 últimas cifras)|Importe:euros', [...sueltos].sort().flatMap(([c, xs]) => xs.map((x) => [...c.split('|'), x])));
  pon('Recibos pendientes', 'Sacado el:momento|Día:dia|Importe:euros|Concepto|Estado|¿Vale?', son('pendientes').flatMap((l) => l.datos.recibos.map((r) => [l.cuando, r.dia, r.importe, r.texto, r.estado, vale(l)])));
  pon('Ventas por producto', 'Desde:dia|Hasta:dia|Total:euros|¿Vale?', son('productos').map((l) => [l.datos.desde, l.datos.hasta, l.datos.total, vale(l)]));
  const cuentas = apuntesDe(todas), dias = diasRepartidos(todas).reverse();
  pon('Movimientos del banco', 'Cuenta (4 últimas cifras)|Apunte|Día:dia|Qué es|Importe:euros|Saldo:euros|Archivo del:momento', [...cuentas].flatMap(([c, xs]) => xs.map((x) => [c, x.n, x.dia, nombreBanco(x.clase, x.importe), x.importe, x.saldo, x.cuando])));
  pon('Ventas repartidas', `Día:dia|${REPARTO.map(([, t]) => `${t}:euros`).join('|')}|Sin grupo:euros|Vendido en la tienda:euros|Tabaco a las máquinas:euros|Diferencia con los cierres:euros`, dias.map((f) => { const r = reparto(todas, f); return [f, ...REPARTO.map(([k]) => r.por[k]), r.raras.reduce((s, [, i]) => s + i, 0), r.total, r.maquinas, r.dif]; }));
  pon('Facturas de Logista', 'Número|De quién|Qué es|Fecha:dia|Vence:dia|Importe:euros|Cómo se paga', valen('factura').map(({ datos: f }) => [f.numero, f.quien, uno({ mercancia: 'Pedido', recargas: 'Recargas', otros: f.importe < 0 ? 'Abono' : 'Otros cargos', recibo: 'Factura' }, f.que), f.emision, f.vence, f.importe, f.que === 'recibo' ? 'La cobra el banco' : 'Con la saca']));
  pon('Dentro de las máquinas', 'Máquina|Día:dia|Producto|Paquetes|Precio:euros|Suma:euros', valen('existencias').flatMap(({ datos: m }) => m.ps.map(([nombre, n, pvp]) => [m.maquina, m.dia, nombre, n, pvp, n * pvp])));
  const g = gastos(todas, { movs: d.movs }), aQuien = { estanco: 'Del estanco', casa: 'De casa' };
  pon('Gastos y casa', 'Día:dia|De quién|Qué es|Importe:euros|De dónde sale|¿Cuenta?', [...g.hechos.map((x) => [x.dia, aQuien[x.de], x.texto, x.importe, x.nota, x.genero ? 'No es dinero: género de la tienda' : 'Sí']), ...g.dudosos.map((x) => [x.dia, aQuien[x.de], x.texto, x.importe, x.nota, 'No: por confirmar']), ...g.sin.map((x) => [x.dia, null, x.texto, x.importe, x.nota, `No: ${dicePista(x) || 'falta decir qué es'}`])].sort((a, b) => a[0].localeCompare(b[0])));
  const buena = actualDe(todas)?.id;
  pon('Números dados por buenos', 'Actual desde:dia|Libro|Clave|Concepto|Día:dia|Hora|Importe:euros|Cómo se sabe|Dónde|Caso|Estado|Código|¿Vale?', son('actuales').flatMap((l) => l.datos.filas.map((f) => [l.datos.actual, f.libro, f.clave, f.texto, f.dia, f.hora, f.importe, f.sabe, f.donde, f.caso, f.estado, f.codigo, l.id === buena ? 'Sí' : 'No. Hay uno más nuevo'])));
  const veces = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  pon('Otros archivos', 'Qué es|Desde:dia|Hasta:dia|Dato|Importe:euros|Leído el:momento|¿Vale?', [
    ...son('caja0').map((l) => ['Caja 0, a cuenta de cliente', dia(l.datos.desde), null, null, l.datos.importe, local(l.leido), vale(l)]), ...son('perdidas').map((l) => ['Ventas perdidas de las máquinas', l.datos.desde, l.datos.hasta, veces(l.datos.veces, 'vez', 'veces'), null, local(l.leido), vale(l)]),
    ...son('pedido').map((l) => ['Pedido a Logista', null, null, veces(l.datos.productos, 'producto', 'productos'), null, local(l.leido), vale(l)]), ...son('listado').map((l) => ['Existencias de la tienda', null, null, veces(l.datos.productos, 'producto', 'productos'), null, local(l.leido), vale(l)])]);
  return hojas;
}

// { d, r } de la cuenta; contenidos, apuntes, lecturas y manuales que cuentan; verdad: no es el ejemplo; cuando: ISO.
export const hojas = (x) => { const y = { ...x, ajustes: x.d.ajustes }; return [cuenta(y), notas(y), cajas(y), ...aMano(y), piezas(y), ...deArchivos(y)].filter((h) => h.siempre || h.filas.length); };
