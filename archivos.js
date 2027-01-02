// Los archivos de cada mañana: reconocerlos por dentro, apartar repetidos, llevarlos a la cuenta y decir cuáles faltan.
// El nombre del archivo no decide nada. De cada uno se guardan solo las cifras que hacen falta.
import { euros, dia, sumarDias, diasEntre, corta } from './dinero.js';
import { claveRecibo, nombreRecibo, claveVisto, claveConcepto, conNumero, sinNumero, festivo } from './mano.js';
import { calendarioDe, calendariosVigentes } from './calendario.js';
import { empieza, excel, paginasPdf, enColumnas, csv } from './leer.js';
import { claseBanco, apuntesNuevos, apuntesDe } from './movimientos.js';
import { salidaBanco, ingresosDeCuenta, conciliarCajero } from './cajero.js';
import { esFactura, factura, esExistencias, existenciasMaquina } from './logista.js';
import { recibosAcreditados, reciboPdf, movimientosPdf, entregaCsv } from './soportes.js';
import { detalleTickets, operacionesZ, cotejarJornada, fondosDeJornada } from './origen.js';
import { esLibroAnterior,porClase } from './integridad.js';

const MAXIMO = 10_000_000;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');

// «1 234,56 €», «123,45» o «12.3» -> céntimos. null si no se entiende.
export function centimos(t) {
  const s = String(t ?? '').replace(/[\s€]/g, ''), n = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d+)?$/.test(n) ? Math.round(Number(n) * 100) : null;
}
export const aLocal = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
const barras = (t) => { const m = String(t).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d\d))?/); return m && `${m[3]}-${dos(m[2])}-${dos(m[1])}T${dos(m[4] ?? 0)}:${m[5] ?? '00'}`; };
const letras = (t) => { const m = String(t).match(/(\d{1,2}) (\p{L}+) (\d{4}) (\d\d)h(\d\d)/u), i = m ? MESES.indexOf(m[2].toLowerCase()) : -1; return i < 0 ? null : `${m[3]}-${dos(i + 1)}-${dos(m[1])}T${m[4]}:${m[5]}`; };
const deExcel = (n) => (/^\d+(\.\d+)?$/.test(n) ? new Date(Math.floor(+n - 25569) * 864e5).toISOString().slice(0, 10) : barras(n)?.slice(0, 10) ?? null);
const suma = (xs) => xs.reduce((s, x) => s + x, 0);
const exige = (bien, que) => { if (!bien) throw Object.assign(new Error(que), { cuadre: true }); };
const bar = (t) => t.split(',')[0].trim();
const tramo = (a, b) => (a === b ? `del ${corta(a)}` : `del ${corta(a)} al ${corta(b)}`);

// Qué turno es un cierre, por sus horas. Si se cerró al día siguiente, cuenta desde el día en que se abrió. Los sábados hay uno solo para todo el día.
const minutos = (h) => +h.slice(0, 2) * 60 + +h.slice(3, 5);
export function turnoDe(desde, hasta, turnos) {
  const fin = turnos.map((t) => minutos(t.cierra)), dias = Math.max(0, diasEntre(dia(desde), dia(hasta))), m = minutos(desde.slice(11)), n = minutos(hasta.slice(11)) + 1440 * dias, i = fin.findIndex((f) => m + 60 < f || n <= f + 15), ini = i < 0 ? fin.length - 1 : i;
  let b = ini;
  while (b + 1 < fin.length && n > (fin[b] + fin[b + 1]) / 2) b += 1;
  return ini === b ? turnos[ini].nombre : 'día';
}
const nombreTurno = (t) => (t === 'día' ? 'todo el día' : t);

// ---- Cada tipo de archivo. `foto`: enseña cómo está algo en un momento, y manda la más nueva.
function cierre(filas, turnos) {
  const fila = (t) => filas.find((f) => f[0] === t), importe = (t) => centimos(fila(t)?.at(-1));
  const desde = letras(fila('Desde :')?.[1]), hasta = letras(fila('Hasta :')?.[1]), caja = fila('Cajero')?.at(-1);
  exige(desde && hasta && caja, 'No dice de qué turno es');
  // Caja 0: tabaco apuntado a cuenta de cliente. No es dinero de un turno, pero sirve para comprobar.
  if (caja === '0') { const v = importe('IMPORTE VENTAS IVA INCL. TOTAL') ?? 0; return { tipo: 'caja0', nota: true, clave: `caja0|${desde}|${v}`, datos: { desde, importe: v }, texto: `Caja 0 del ${corta(desde)}: ${euros(v)} a cuenta de cliente. No suma` }; }
  const i = filas.findIndex((f) => f[0] === 'PAGO EN EUROS'), j = filas.findIndex((f) => f[0].startsWith('COBROS NO PRESENTES'));
  if ((i < 0 || i > j) && importe('IMPORTE VENTAS IVA INCL. TOTAL') === 0) return { tipo: 'cierre', aparte: `Cierre vacío del ${corta(desde)} a las ${desde.slice(11)}. No suma` };
  const cobros = filas.slice(i, j).filter((f) => f.length > 1 && f.at(-1).endsWith('€')).map((f) => [f[0], centimos(f.at(-1))]);
  const total = cobros.find(([t]) => t === 'TOTAL')?.[1], efectivo = suma(cobros.filter(([t]) => t === 'EFECTIVO').map(([, c]) => c));
  const ventas = importe('IMPORTE VENTAS IVA INCL. TOTAL'), k = filas.findIndex((f) => f[0] === 'SALIDAS' && f[1] === 'SALIDAS');
  const [entran, salen, fondo, saldo] = ['ENTRADAS', 'SALIDAS', 'FONDO DE CAJA', 'SALDO TEÓRICO'].map((t) => centimos(filas.find((f) => f[0] === t && f.at(-1).endsWith('€'))?.at(-1)));
  exige(i >= 0 && j > i && total != null && suma(cobros.filter(([t]) => t !== 'TOTAL').map(([, c]) => c)) === total, 'Las formas de cobro no suman el total');
  exige(saldo === total && ventas + entran + salen + fondo === saldo, 'El resumen no cuadra');
  const movidos = [];
  if (k >= 0) for (const f of filas.slice(k + 1)) { if (f[0] === 'TOTAL') break; if (f.at(-1).endsWith('€')) movidos.push([f[0], centimos(f.at(-1))]); }
  exige(suma(movidos.map(([, c]) => c)) === salen, 'Las salidas no suman');
  // El efectivo del cierre ya lleva descontado lo que ha salido del cajón: `otros` es solo para explicarlo.
  const otros = movidos.filter(([t]) => t.endsWith('(EFECTIVO)')).map(([t, c]) => ({ texto: t.replace(/ *\(EFECTIVO\)$/, ''), importe: c }));
  if (entran) otros.push({ texto: 'Entrada en la caja', importe: entran });
  if (fondo) otros.push({ texto: 'Fondo de caja', importe: fondo });
  const datos = { desde, hasta, caja, efectivo, tarjeta: total - efectivo, otros, operaciones:operacionesZ(filas,centimos) }, t = nombreTurno(turnoDe(desde, hasta, turnos));
  return { tipo: 'cierre', clave: `cierre|${desde}`, cuando: barras(filas.findLast((f) => barras(f[0]))?.[0]), datos,
    texto: `Caja del ${corta(desde)}, ${t}: ${euros(efectivo)} en efectivo${total > efectivo ? ` y ${euros(total - efectivo)} con tarjeta` : ''}` };
}

// Qué fue cada movimiento de fondos, por el concepto escrito (S7 y S8). Si no encaja en una sola clase, lo dice una persona.
export const CLASES = { guardado: 'Guardado', cambio: 'Cambio para las máquinas', pago: 'Pago, compra, adelanto o devolución', bizum: 'Bizum' };
const PALABRAS = { guardado: /\bguard/, cambio: /\bcambio/, pago: /\b(pag|compr|adelant|devol|factura|prestamo|repara|arregl|recibo|nomina)/, bizum: /\bbizum/ };
// Dinero que entra en la caja sin ser venta (S13). Un préstamo se cuenta. El cambio que viene de casa o de otra caja, no: ya estaba contado.
// De dónde salió lo que entra en el banco sin ser de ventas.
export const ENTRO = { prestamo: 'Un préstamo', mia: 'De otra cuenta mía', otro: 'Otra cosa' };
export const ENTRAN = { prestamo: 'Préstamo', cambio: 'Cambio que ya estaba contado' };
const PALABRAS_ENTRAN = { prestamo: /\bprest(amo|ado|ada|an|a)\b/, cambio: /\bcambio/ };
export function claseDe(concepto, entra = false) {
  const palabras = entra ? PALABRAS_ENTRAN : PALABRAS, t = concepto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), son = Object.keys(palabras).filter((k) => palabras[k].test(t));
  return son.length === 1 ? son[0] : null;
}
const palabras = (t) => new Set(String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !['pago', 'pagado', 'compra', 'factura', 'salida'].includes(w)));
export const nombreClase = (m) => (m.importe > 0 ? ENTRAN : CLASES)[m.clase] ?? null;
function fondos(todos) {
  const hay = [], textos = todos.filter((t) => !/^(Página \d+\/|Diario de ventas)/i.test(t));
  for (let i = textos.indexOf('MOVIMIENTO DE FONDOS'); i >= 0; i = textos.indexOf('MOVIMIENTO DE FONDOS', i + 1)) {
    const fin = textos.slice(i + 1).findIndex((t) => t === 'MOVIMIENTO DE FONDOS' || /^(Trans\. n|Caj\. )/.test(t)), b = textos.slice(i + 1, fin < 0 ? i + 40 : i + 1 + fin);
    const que = b.map((t) => t.match(/^(Salida|Entrada)\s{2,}(.+)$/)).find(Boolean), cuando = b.map(barras).find(Boolean), k = b.findIndex((t) => /^Concepto\s*:/.test(t));
    const importe = suma(b.map((t) => t.match(/^EFECTIVO\s{2,}(-?[\d\s.]*\d,\d\d)$/)).filter(Boolean).map((m) => centimos(m[1])));
    exige(que && cuando, 'Hay un movimiento de fondos que no se entiende');
    let concepto = '';
    for (let j = k; k >= 0 && b[j] && !/^-{5}/.test(b[j]); j += 1) concepto += ` ${b[j]}`;
    const horaExacta=b.map(t=>t.match(/\b(\d\d:\d\d:\d\d)\b/)?.[1]).find(Boolean);
    if (importe) hay.push({ cuando, horaExacta:horaExacta??null, etiqueta: que[2], importe: que[1] === 'Salida' ? -importe : importe, concepto: concepto.replace(/^\s*Concepto\s*:/, '').trim() });
  }
  return hay;
}

// Lectura mínima del diario de ventas descargado con las existencias, hacia la mitad
// de una jornada. Solo nombres de producto y unidades. Con anulaciones, dejar el control abierto.
function ventasHasta(textos,archivo,desde){
 const m=archivo.match(/_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)\.pdf$/i);
 if(!m)return null;
 const cuando=m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5];
 if(dia(cuando)!==dia(desde)||cuando<desde || !Number.isFinite(Date.parse(cuando)))return null;
 const lineas=new Map();
 let sumaUd=0,articulos=0;
 for(const [i,t] of textos.entries()){
   if(/anulaci[oó]n|abono|devoluci[oó]n|cancelad[ao]|rectificativ/i.test(t))return null;
   const control=t.match(/^Caj\..*?\b(\d+)\s+Art[ií]culos?\s*$/i);
   if(control)articulos+=Number(control[1]);
   if(!/\s+X\s+/i.test(t))continue;
   const r=t.match(/^([\d.]+,\d\d)\s+X\s+(\d+)\s+([\d.]+,\d\d)$/);
   const nombre=textos[i-1]?.trim();
   if(!r || !nombre || nombre.length>100 || !Number.isSafeInteger(centimos(r[1])) ||
      centimos(r[1])*Number(r[2])!==centimos(r[3]))return null;
   const n=Number(r[2]);if(!Number.isSafeInteger(n)||n<=0)return null;
   sumaUd+=n;lineas.set(nombre,(lineas.get(nombre)??0)+n);
 }
 return articulos===sumaUd && sumaUd>0 ? {cuando,xs:[...lineas].map(([nom,n])=>['',n,nom])}:null;
}
function diario(filas, textos,archivo) {
  const t = filas.flat().find((x) => /^Diario de ventas Caja/i.test(x)), desde = barras(t), caja = t?.match(/N°\s*(\d+)/)?.[1];
  exige(desde && caja, 'No dice de qué turno es');
  if (caja === '0') return { tipo: 'diario', aparte: `Diario de la caja 0 del ${corta(desde)}. No hace falta` };
  const movs = fondos(textos);
  return { tipo: 'diario', clave: `diario|${desde}`, datos: { desde, caja, fondos: movs, tickets:detalleTickets(textos,centimos), parcial:ventasHasta(textos,archivo,desde) }, texto: `Diario de ventas del ${corta(desde)}, desde las ${desde.slice(11)}${movs.length ? `. Movimientos de fondos: ${movs.length}` : ''}` };
}

// Las tablas de GM: una cabecera con «Establecimiento» y debajo una máquina, o varias seguidas si se descarga sin detalle.
const maquinas = (filas) => filas.flatMap((cab, i) => {
  const suyas = [];
  if (cab[0] === 'Establecimiento') for (let k = i + 1; filas[k]?.length > 4 && filas[k][0] && !['Establecimiento', 'Fecha'].includes(filas[k][0]); k += 1) suyas.push({ cab, d: filas[k], i: k - 1 });
  return suyas;
});

function valor(filas, hecho) {
  const de = (t) => filas[1]?.[filas[0].indexOf(t)], cuando = barras(de('Fecha')) ?? hecho, todas = maquinas(filas), hay = todas.map(({ cab, d }) => ({ maquina: bar(d[0]), importe: centimos(d[cab.indexOf('Hucha')]) }));
  // Para el corte cero: el tabaco que queda en cada una, a precio de venta, y el cambio de los tubos.
  const dentro = todas.map(({ cab, d }) => { const c = (t) => centimos(d[cab.indexOf(t)]); return { maquina: bar(d[0]), stock: c('Valor stock') ?? null, tubos: c('Tubos') == null ? null : c('Tubos') + (c('Reciclador') ?? 0) }; });
  const totalStock=centimos(de('Valor Stock €'));
  const comprobado=Number.isSafeInteger(totalStock) && dentro.length>0 &&
    dentro.every(x=>Number.isSafeInteger(x.stock)) && suma(dentro.map(x=>x.stock))===totalStock &&
    new Set(dentro.map(x=>x.maquina)).size===dentro.length;
  exige(hay.length && hay.every((h) => h.importe != null) && suma(hay.map((h) => h.importe)) === centimos(de('Huchas €')), 'Las huchas no suman el total');
  return { tipo: 'valor', foto: true, clave: 'valor', cuando, datos: { huchas: hay, dentro, stockComprobado:comprobado }, texto: `Huchas de las máquinas el ${corta(cuando)} a las ${cuando.slice(11)}: ${euros(suma(hay.map((h) => h.importe)))}` };
}

function recogidas(filas) {
  const [cuando, desde, hasta] = [1, 2, 3].map((n) => barras(filas[1]?.[n])), hechas = [];
  exige(cuando && desde && hasta, 'No dice de qué días es');
  for (const { cab, d, i } of maquinas(filas)) {
    const c = filas[i + 2] ?? [], [m, b] = ['A hucha de monedas', 'A hucha de billetes'].map((t) => c.indexOf(t)), suyas = [];
    for (let k = i + 3; filas[k] && barras(filas[k][0]); k += 1) suyas.push({ fila:filas[k].numero||k+1,segundo:filas[k][0],maquina: bar(d[0]), cuando: barras(filas[k][0]), importe: centimos(filas[k][m]) + centimos(filas[k][b]) });
    exige(m >= 0 && suma(suyas.map((s) => s.importe)) === centimos(d[cab.indexOf('Total')]), 'Las recogidas no suman');
    hechas.push(...suyas);
  }
  exige(suma(hechas.map((h) => h.importe)) === centimos(filas[1][filas[0].indexOf('Total')] || '0'), 'Las recogidas no suman el total');
  return { tipo: 'recogidas', clave: `recogidas|${dia(desde)}|${dia(hasta)}`, cuando, datos: { hechas }, texto: `Recogidas de las máquinas ${tramo(dia(desde), dia(hasta))}: ${hechas.length ? euros(suma(hechas.map((h) => h.importe))) : 'ninguna'}` };
}

function ventasMaquinas(filas, perdidas,consultado) {
  const [desde, hasta] = [1, 2].map((n) => dia(barras(filas[1]?.[n]) ?? '')), cab = filas[2] ?? [], [p, e, g] = ['P.V.P', 'Establecimiento', 'Tipo de pago'].map((t) => cab.indexOf(t));
  exige(desde && hasta && hasta>=desde && Number.isFinite(diasEntre(desde,hasta)),'Revisar el periodo del informe de máquinas');
  // Algunos históricos de GM traen filas de otras consultas al principio. Nunca
  // sumarlas a la consulta actual ni darlas por prueba de un intervalo completo.
  const registros=filas.slice(3).filter(f=>barras(f[0]));
  const lista=registros.filter(f=>dia(barras(f[0]))>=desde && dia(barras(f[0]))<=hasta);
  const fuera=registros.length-lista.length, cuantas = `${lista.length} ${lista.length === 1 ? 'vez' : 'veces'}`;
  exige(!fuera||lista.length>0,'Ninguna de las ventas cae en el periodo que indica GM');
  const serie=cab.indexOf('Número de serie'),producto=cab.indexOf('Código producto'),canal=cab.indexOf('Código en máquina');
  const detalle=lista.map(f=>[perdidas?'perdida':'ventaGM',f.numero||filas.indexOf(f)+1,f[0],f[serie]||'',f[producto]||'',f[canal]||'',
    f[g]||'',centimos(f[p]),...(perdidas?[f[cab.indexOf('Código producto sus.')]||'',centimos(f[cab.indexOf('P.V.P sus.')])]:[])]);
  // Sin número propio en GM, se conserva la fila física. Dos filas indistinguibles
  // exigen revisión. Se mantienen por separado las ventas repetidas de igual precio.
  const dudosa=new Set(detalle.map(x=>JSON.stringify(x.slice(2)))).size!==detalle.length;
  if (perdidas) return { tipo: 'perdidas', clave: `perdidas|${desde}|${hasta}`, datos: { desde, hasta, veces: lista.length, detalle, dudosa }, texto: `Ventas perdidas de las máquinas ${tramo(desde, hasta)}: ${cuantas}` };
  const por = {};
  exige([p,e,g].every(i=>i>=0) && lista.every(f=>f[e] && f[g] && Number.isSafeInteger(centimos(f[p]))),
    'Faltan datos de una venta de máquina');
  for (const f of lista) { const k = `${bar(f[e])}|${dia(barras(f[0]))}|${f[g] === 'EFECTIVO' ? 'efectivo' : 'tarjeta'}`; por[k] = (por[k] ?? 0) + centimos(f[p]); }
  const intervalo=/^(?:.*\s)?23:59(?::59)?$/.test(String(filas[1][2]??'').trim()) && /(?:^|\s)0?0:00(?::00)?$/.test(String(filas[1][1]??'').trim());
  // El informe solicitado por la mañana también imprime 23:59:59. No es el cierre.
  const completo = intervalo && dia(consultado)>hasta && !fuera && !dudosa;
  const nota=dudosa?' · Hay filas indistinguibles. Revisar el original':fuera?` · ${fuera} filas ajenas al periodo, fuera de la previsión`:completo?'':' · Parcial';
  return { tipo: 'ventas', clave: `ventas|${desde}|${hasta}`, datos: { desde, hasta, por, completo, fuera, operaciones:lista.length, detalle, dudosa }, texto: `Ventas de las máquinas ${tramo(desde, hasta)} · ${euros(suma(Object.values(por)))}`+nota };
}

function banco(filas, creado) {
  const cab = filas[2], [imp, sal, num, tipo] = ['Importe', 'Saldo', 'Nro. Apunte', 'Tipo movimiento'].map((t) => cab.indexOf(t)), cuenta = filas[1][1].replace(/\s/g, '').slice(-4);
  exige([imp,sal,num,tipo].every(i=>i>=0) && !filas.slice(3).some(f=>(f[imp]||f[sal])&&!f[num]),'Falta el número de un apunte bancario');
  const movs = filas.slice(3).filter((f) => f[num]).map((f) => ({ dia: deExcel(f[0]), importe: centimos(f[imp]), saldo: centimos(f[sal]), n: +f[num], clase: claseBanco(f[tipo]), bizum: /^abono bizum/i.test(f[tipo] ?? ''), cajero: /^ingreso en cajero/i.test(f[tipo] ?? ''), efectivo: /^ingreso en efectivo/i.test(f[tipo] ?? '') })).sort((a, b) => b.n - a.n);
  exige(movs.every(m=>m.dia && Number.isSafeInteger(m.n) && m.n>0) && new Set(movs.map(m=>m.n)).size===movs.length,'Hay un número de apunte bancario repetido o sin identificar');
  exige(movs.length && movs.every((m) => m.importe != null && m.saldo != null), 'No trae saldo');
  exige(movs.every((m, i) => !movs[i + 1] || m.saldo === movs[i + 1].saldo + m.importe), 'Los saldos no van seguidos: falta algún movimiento');
  // De los Bizum recibidos y del efectivo ingresado se guarda cuánto entró cada día. Ni quién ni para qué.
  const bizum = {}, ingresos = {}, cajero = {};
  for (const m of movs) for (const [k, o] of [['bizum', bizum], ['efectivo', ingresos], ['cajero', cajero]]) if (m[k] && m.importe > 0) o[m.dia] = (o[m.dia] ?? 0) + m.importe;
  // Si un día entraron varios Bizum, también cada importe suelto, para poder decir que uno no es una venta (S24).
  const bizums = {}; for (const f of Object.keys(bizum)) { const xs = movs.filter((m) => m.bizum && m.importe > 0 && m.dia === f); if (xs.length > 1) bizums[f] = xs.map((m) => m.importe); }
  return { tipo: 'banco', foto: true, apunteFinal: movs[0].n, clave: `banco|${cuenta}`, cuando: creado, datos: { cuenta, importe: movs[0].saldo, ultimo: movs[0].dia, bizum, bizums, ingresos, cajero }, apuntes: movs.map((m) => [m.n, m.dia, m.importe, m.saldo, m.clase, m.bizum ? 'bizum' : m.cajero ? 'cajero' : m.efectivo ? 'ingresos' : null]).reverse(), texto: `Banco, cuenta ···${cuenta}: ${euros(movs[0].saldo)}. Último movimiento, el ${corta(movs[0].dia)}` };
}

function pendientes(filas, creado) {
  const recibos = filas.slice(1).filter((f) => f[1]).map((f) => ({ dia: deExcel(f[0]), importe: Math.abs(centimos(f[1])), texto: f[2], estado: f[3] }));
  return { tipo: 'pendientes', foto: true, clave: 'pendientes', cuando: creado, datos: { recibos }, texto: recibos.length ? `Recibos pendientes del banco: ${recibos.length}, ${euros(suma(recibos.map((r) => r.importe)))}` : 'Recibos pendientes del banco: ninguno' };
}

// Lo que deja cada producto: [referencia, beneficio, vendidos, nombre, si Strator le da más beneficio que venta]. El nombre, solo en los primeros:
// los demás se guardan sin él para no engordar la caja. Vendido y sin beneficio no es un cero: no se sabe, y va aparte en `sin`.
const CON_NOMBRE = 30;
function loQueDeja(lista, { v, b, r, q, n }) {
  const sin = [0, 0], p = [];
  for (const f of lista) {
    const deja = centimos(f[b]), venta = centimos(f[v]) ?? 0, ref = f[r] ?? '', n1 = Number(String(f[q] ?? '').replace(/[\s.]/g, '').replace(',', '.')) || 0;
    if (deja) p.push([ref, deja, n1, f[n].slice(0, 48), ...(venta > 0 && deja > venta ? [1] : [])]); else if (venta) { sin[0] += 1; sin[1] += venta; }
  }
  return { p: p.sort((x, y) => y[1] - x[1]).map((x, i) => (i < CON_NOMBRE || !x[0] || x[4] ? x : x.slice(0, 3))), sin };
}
function productos(filas, nombre) {
  const [v, u, b, r, q, n] = ['Ventas producto', 'Última venta', 'Beneficio producto', 'Ref.', 'Cantidad', 'Producto'].map((t) => filas[0].indexOf(t)), a = filas[0].indexOf('Actividad'), lista = filas.slice(1), m = nombre.match(/_(\d{8})_(\d{8})_\d{8}_/);
  const f8 = (t) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}`, ultima = lista.map((f) => barras(f[u])).filter(Boolean).sort().at(-1);
  exige(lista.length && ultima, 'Está vacío');
  const [desde, hasta] = m ? [f8(m[1]), f8(m[2])] : [dia(ultima), dia(ultima)], total = suma(lista.map((f) => centimos(f[v]) ?? 0));
  // Cuánto se vendió de cada actividad de Strator: con eso se reparten las ventas en el libro.
  const act = {}; if (a >= 0) for (const f of lista) { const i = centimos(f[v]); if (i) act[f[a] ?? ''] = (act[f[a] ?? ''] ?? 0) + i; }
  const admite=desde===hasta && [r,q,n,a].every(i=>i>=0) &&
     lista.every(f=>barras(f[u])?.slice(0,10)===desde && /^-?\d+$/.test(f[q]?.trim()));
  const unidades=admite ? lista.filter(f=>!['Telefonia','Emoney','Contenidos Digitales'].includes(f[a]))
     .map(f=>[f[r]?.trim()||'',Number(f[q]),f[n]?.trim()||'']):null;
  const lineas=admite?lista.map((f,i)=>['producto',i+2,f[r]||'',f[n]||'',Number(f[q]),centimos(f[v]),centimos(f[b]),f[a]||'']):null;
  return { tipo: 'productos', clave: `productos|${desde}|${hasta}`, datos: { desde, hasta, total, unidades, lineas, ...(a < 0 ? {} : { act }), ...(b < 0 ? {} : { deja: loQueDeja(lista, { v, b, r, q, n }) }) }, texto: `Ventas por producto ${tramo(desde, hasta)}: ${euros(total)}` };
}

// Lo que hay en la tienda, a precio de venta. Solo el tabaco si el listado permite separarlo; si no, lo que sirve Logista; si no, todo.
const TABACO = ['Rubios', 'Negros', 'Liar', 'Pipa', 'Mascar', 'Puritos', 'Medios', 'Cigarritos-cigarros Nacional', 'Grandes-cigarros Nacional', 'Otras Labores De Tabaco'];
// El nombre dice cuándo se sacó («… 20261222-2112.csv»). La fecha del archivo no vale siempre: al copiarlo puede cambiar.
function existencias(filas, nombre) {
  const [cab, ...ps] = filas, c = (t) => cab.indexOf(t), negocio = c('Negocio'), familia = c('Familia'), prov = c('Proveedor'), precio = c('Precio de venta'), stock = c('Stock');
  const de = negocio >= 0 && ps.some((p) => p[negocio] === 'Tabaco') ? 'tabaco' : familia >= 0 && ps.some((p) => TABACO.includes(p[familia])) ? 'tabaco' : prov >= 0 && ps.some((p) => p[prov] === 'Logista') ? 'logista' : 'todo';
  const es = (p) => (de === 'todo' ? true : de === 'logista' ? p[prov] === 'Logista' : negocio >= 0 && ps.some((x) => x[negocio] === 'Tabaco') ? p[negocio] === 'Tabaco' : TABACO.includes(p[familia]));
  // En negativo está lo prestado: se vendió sin tenerlo y hay que devolverlo. Se resta, y se dice cuánto se debe (S30).
  const hay = ps.filter(es).map((p) => [centimos(p[precio]), Number((p[stock] ?? '').replace(/[\s.]/g, '').replace(',', '.'))]).filter(([, n]) => n !== 0), deben = -suma(hay.filter(([, n]) => n < 0).map(([, n]) => n)), valor = precio < 0 || hay.some(([p, n]) => p == null || Number.isNaN(n)) ? null : suma(hay.map(([p, n]) => Math.round(p * n)));
  const m = nombre.match(/ (\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)\D/), cuando = m && `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  // La valoración de tabaco y las unidades del establecimiento tienen alcances diferentes.
  const unidades = ps.map(r=>String(r[stock]??'').trim().replace(/,0+$/,''));
  const ok=unidades.length>0 && unidades.every(x=>/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(x) && Number.isSafeInteger(Number(x.replaceAll('.',''))));
  const nums=ok?unidades.map(x=>Number(x.replaceAll('.',''))):[];
  const totalUd=ok && Number.isSafeInteger(suma(nums))?suma(nums):null;
  const nombreProducto=c('Descripción'),ref=c('Ref.');
  const negativas=nums.flatMap((n,i)=>n<0?[{ref:ps[i][ref]||'',nombre:ps[i][nombreProducto]||'',unidades:n}]:[]);
  // El listado de tienda incluye también artículos que no son tabaco. Separa los precios
  // desconocidos, incluso los ceros de expositores y de tarjetas de importe variable.
  const pvp = ps.map(r=>centimos(r[precio]));
  const valido=i=>Number.isSafeInteger(pvp[i]) && pvp[i]>0;
  const sinPrecio=nums.flatMap((n,i)=>n && !valido(i)?[{nombre:ps[i][nombreProducto]||'',unidades:n}]:[]);
  const valores=nums.map((n,i)=>valido(i)?n*pvp[i]:0);
  const conocido=ok && valores.every(Number.isSafeInteger) && Number.isSafeInteger(suma(valores)) &&
    nums.some((n,i)=>n!==0 && valido(i)) ? suma(valores) : ok && nums.every(n=>n===0)?0:null;
  const tabaco=de==='tabaco' && ok && !nums.some((n,i)=>n && es(ps[i]) && !valido(i)) && Number.isSafeInteger(valor)?valor:null;
  // Solo código y céntimos de las referencias de tabaco para comprobar los PDF de GM.
  const tarifas=de==='tabaco'?ps.flatMap((r,i)=>es(r) && r[ref]?.trim() && valido(i)?[[r[ref].trim(),pvp[i]]]:[]):[];
  const tienda={conocido,sinPrecio,tabaco,tarifas};
  const detalle=ok && nombreProducto>=0 && ref>=0 ? ps.map((r,i)=>[r[ref]?.trim()||'',nums[i],r[nombreProducto]?.trim()||'']):null;
  return { tipo: 'listado', foto: true, clave: 'listado', ...(cuando && !Number.isNaN(Date.parse(cuando)) ? { cuando } : {}), datos: { productos: ps.length, valor, de, totalUd, negativas, detalle, tienda, ...(deben ? { deben } : {}) }, texto: `Existencias de la tienda: ${ps.length} productos` };
}

async function identificar(bytes, nombre, modificado, turnos) {
  if (empieza(bytes, '%PDF')) {
    const filas = [], textos = [], es = (t) => filas.slice(0, 12).some((f) => f[0].toLowerCase().startsWith(t));
    for await (const p of paginasPdf(bytes)) {
      filas.push(...p); textos.push(...enColumnas(p));
      if (!es('diario de ventas') && !es('z del período') && !esFactura(filas) && !esExistencias(filas) &&
          !es('movimiento de stock') && !es('movimientos de stock') && !es('adeudo por') && !es('orden de transferencia') &&
          !filas.some(f=>f.join('').replace(/\s/g,'')==='Recibopendiente')) return null;
    }
    if (esFactura(filas)) return factura(filas); if (esExistencias(filas)) return existenciasMaquina(filas);
    if(es('diario de ventas'))return diario(filas,textos,nombre);
    if(es('z del período'))return cierre(filas,turnos);
    return movimientosPdf(filas)??reciboPdf(filas);
  }
  if (empieza(bytes, 'PK')) {
    const x = await excel(bytes,0,true); if (!x?.filas.length) return null;
    const { filas } = x, creado = aLocal(x.creado ?? modificado), [a, b, c, d] = filas[0];
    if (a === 'Informe valor') return valor(filas, creado);
    if (a === 'Recaudación por máquina') return recogidas(filas);
    if (a === 'Ventas detallado') return ventasMaquinas(filas, false,creado);
    if (a === 'Ventas perdidas detallado') return ventasMaquinas(filas, true,creado);
    if (a === 'Nombre' && filas[1]?.[0] === 'IBAN' && filas[2]?.includes('Saldo')) return banco(filas, creado);
    if (a === 'Fecha de la operación' && b === 'Cantidad' && c === 'Concepto' && d === 'Estado') return pendientes(filas, creado);
    return null;
  }
  if (bytes.subarray(0, 2000).includes(0)) return null;
  // Las columnas de los listados se eligen en Strator: se miran las que importan, no el orden.
  const filas = csv(bytes), cab = filas[0] ?? [], trae = (...ts) => ts.every((t) => cab.includes(t));
  const documento=entregaCsv(filas,nombre);
  if(documento)return documento;
  if (trae('Ref.', 'Descripción', 'Cantidad UV')) return { tipo: 'pedido', datos: { productos: filas.length - 1 }, texto: `Pedido a Logista: ${filas.length - 1} productos. No dice cuánto cuesta` };
  if (trae('Ref.', 'Descripción', 'Stock')) return existencias(filas, nombre);
  if (trae('Producto', 'Ventas producto', 'Última venta')) return productos(filas, nombre);
  if (trae('Clase', 'Día', 'Qué es')) return calendarioDe(bytes);
  return null;
}

const completa = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
const huella = async bytes => (await completa(bytes)).slice(0,32);

// La lectura que manda para cada cosa: la más nueva.
export const masNueva = (a,b) => {
  // El mismo registro leído por dos versiones del lector: vale la posterior, diga lo que diga el reloj.
  const la=a.datos?.lector??1,lb=b.datos?.lector??1;
  if (a.id===b.id && a.clave==='libro' && b.clave==='libro' && la!==lb) return la>lb ? a : b;
  // La fecha de descarga no indica hasta dónde llega el extracto.
  if (a.tipo==='banco' && b.tipo==='banco' && a.datos.ultimo && b.datos.ultimo) {
    if (a.datos.ultimo!==b.datos.ultimo) return a.datos.ultimo>b.datos.ultimo ? a : b;
    if (a.apunteFinal && b.apunteFinal && a.apunteFinal!==b.apunteFinal)
      return a.apunteFinal>b.apunteFinal ? a : b;
  }
  // El registro solo crece: con la misma hora de anotación manda el que tiene más líneas,
  // aunque el reloj de un aparato vaya atrasado.
  const na=a.historial?.n,nb=b.historial?.n;
  if (a.clave==='libro' && b.clave==='libro' && a.cuando===b.cuando && na && nb && na!==nb) return na>nb ? a : b;
  return `${a.cuando}|${a.leido}` >= `${b.cuando}|${b.leido}` ? a : b;
};
// Cada máquina conserva la hora de su propia medida. No se renueva
// al recibir solo la de otro establecimiento.
function valorPorMaquina(lecturas) {
  const ultimas = new Map();
  for (const l of lecturas) if (l.tipo==='valor') for (const h of l.datos.huchas) {
    const anterior=ultimas.get(h.maquina);
    if (!anterior || masNueva(anterior.l,l)===l) ultimas.set(h.maquina,{l,h});
  }
  return [...ultimas.values()];
}
export function vigentes(lecturas) {
  const m = new Map();
  for (const l of lecturas) m.set(l.clave, m.has(l.clave) ? masNueva(m.get(l.clave),l) : l);
  const val=m.get('valor');
  if (val) {
    const todas=valorPorMaquina(lecturas);
    if (todas.some(({l})=>l!==val)) {
      const huchas=todas.map(({l,h})=>({...h,cuando:l.cuando}));
      const dentro=todas.flatMap(({l,h})=>(l.datos.dentro??[]).filter(x=>x.maquina===h.maquina));
      m.set('valor',{...val,datos:{...val.datos,huchas,dentro}});
    }
  }
  return m;
}

// Lee un montón de archivos juntos. No guarda nada: devuelve qué ha pasado con cada uno y las lecturas nuevas.
export const huellaDe = huella;
// Permitir que un original ya guardado complete la información de versiones anteriores.
export function lecturaCompleta(l) {
  if(l.tipo==='indiceEntregas')return l.datos.xs.every(x=>x.length>=4);
  if(l.tipo==='listado')return Boolean(l.datos.tienda)&&Object.hasOwn(l.datos,'detalle');
  if(l.tipo==='diario')return Object.hasOwn(l.datos,'parcial');
  if(l.tipo==='valor')return Object.hasOwn(l.datos,'stockComprobado');
  if(l.tipo==='ventas')return Object.hasOwn(l.datos,'fuera');
  return l.tipo!=='productos'||Boolean(l.datos.deja&&l.datos.act&&Object.hasOwn(l.datos,'unidades'));
}
export async function leerArchivos(archivos, lecturas, turnos, indice = null) {
  const nuevas = [], res = [];
  for (const f of archivos) {
    const esperado = indice?.get(f);
    const di = (estado, texto) => res.push({ archivo: f.name, estado, texto });
    let suyo = null;
    try {
      if(esLibroAnterior(f.name)){di('error','Este archivo pertenece a la gestión anterior. No se ha abierto');continue;}
      if (f.size > MAXIMO && esperado) { di('error', 'El documento del índice supera el tamaño permitido. Revisa el original'); continue; }
      if (f.size > MAXIMO) { di('desconocido', 'Es demasiado grande para ser uno de los de cada mañana'); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer()), firma = await completa(bytes);
      if (esperado && esperado.huella !== firma) {
        const que = esperado.clase === 'cierre' ? 'El cierre' : 'El documento';
        di('error', que + ' no coincide con su índice. Falta recuperar el original');
        continue;
      }
      if (esperado) esperado.comprobado = true;
      const id = firma.slice(0,32), todas = [...lecturas, ...nuevas], ya = todas.filter((l) => l.id.replace(/\++$/, '') === id), banco = ya.some((l) => l.tipo === 'banco');
      // Metido con una versión que guardaba menos cosas, se puede volver a meter. El informe por producto entra con otra marca; del banco, solo los movimientos que falten.
      if (!banco && ya.some(lecturaCompleta)) { di('repetido', nuevas.some((l) => l.id === id) ? 'Es igual que otro de los que acabas de meter' : 'Ya estaba metido'); continue; }
      suyo = id; const modificado = new Date(f.lastModified), r = await identificar(bytes, f.name, modificado, turnos);
      // Un papel de existencias de 2026 que no se entiende no toca el dinero ni para la carga. En 2027 sí la para.
      if(esperado?.clase==='movimientos_stock'&&r?.aparte&&!r.tipo&&f.lastModified<new Date(2027,0,1).getTime()){di('aparte',r.aparte);continue;}
      if(esperado){
        const clase=esperado.clase;
        const soporte=r?.tipo==='soporteBanco';
        const estado=clase==='recibo_pendiente_pdf'?'pendiente':'adeudo';
        if(!r||!Object.hasOwn(porClase,clase)||!porClase[clase].includes(r.tipo)||soporte&&r.datos.estado!==estado){
          di('error','No se puede interpretar el contenido como '+clase+'. Revisa la clase del índice');
          continue;
        }
      }
      if (!r) { di('desconocido', 'No es de los de cada mañana. No lo he usado'); continue; }
      if (r.aparte) { di('aparte', r.aparte); continue; }
      const { texto, nota, apuntes, ...l } = { clave: `${r.tipo}|${id}`, ...r, id: `${id}${'+'.repeat(ya.length)}`, cuando: r.cuando ?? aLocal(modificado), leido: new Date().toISOString() };
      l.origen=firma;
      // Los movimientos que no se tenían valen aunque el archivo sea antiguo o el saldo no haya cambiado.
      const xs = apuntes ? apuntesNuevos(todas, l.datos.cuenta, apuntes, l.cuando) : [];
      if (xs.length) {
        // Si el archivo ya se leyó sin el tipo de ingreso, conservar ambos registros
        // y dejar que el número de apunte decida cuál es la lectura más reciente.
        let marca = id+'#';
        while (todas.some(t=>t.id===marca)) marca+='+';
        nuevas.push({ id: marca, origen:firma, tipo: 'apuntes', clave: `apuntes|${id}`, cuando: l.cuando, leido: l.leido, datos: { cuenta: l.datos.cuenta, xs } });
      }
      const mas = xs.length ? `. ${xs.length === 1 ? 'Un movimiento que no tenía' : `${xs.length} movimientos que no tenía`}` : ''; if (banco) { di(xs.length ? 'nuevo' : 'repetido', xs.length ? `${texto}${mas}` : 'Ya estaba metido'); continue; }
      const antes = vigentes(todas).get(l.clave), igual = antes && JSON.stringify(antes.datos) === JSON.stringify(l.datos);
      // Un listado inicial recibido tarde sigue siendo necesario para explicar el stock.
      // Se conserva para el contraste y la foto posterior sigue siendo la vigente.
      if(antes && l.cuando<antes.cuando &&
         ((l.tipo==='listado'&&l.datos.detalle)||(l.tipo==='diario'&&l.datos.parcial))){
         if(todas.some(t=>t.clave===l.clave&&t.cuando===l.cuando&&JSON.stringify(t.datos)===JSON.stringify(l.datos))){
            di('repetido','Ya constaba este desglose anterior');continue;
         }
         nuevas.push(l);di('nuevo','Desglose anterior para comprobar el stock. Se conserva el dato actual.');continue;
      }
      if (igual && (!l.foto || l.cuando <= antes.cuando)) { di(mas ? 'nuevo' : 'repetido', `${texto}${mas || '. Ya tenía los mismos datos'}`); continue; }
      if (antes && (l.tipo==='banco' ? masNueva(antes,l)===antes : l.cuando < antes.cuando) && !(l.tipo==='valor' && valorPorMaquina([...todas,l]).some(x=>x.l===l)) && !(l.tipo==='calendario' && calendariosVigentes([...todas,l]).some(x=>x.l===l))) { di(mas ? 'nuevo' : 'viejo', `${texto}. ${mas ? `Ya tengo uno más nuevo${mas}` : 'Ya tengo uno más nuevo'}`); continue; }
      nuevas.push(l); di(nota ? 'aparte' : antes && !l.foto ? 'cambia' : 'nuevo', antes && !l.foto ? `${texto}. Sustituye a lo que había` : texto);
    } catch (e) {
      // Una factura de Logista que no se entiende se recuerda: la saca puede ser más de lo que parece. Con otra versión del programa se vuelve a intentar.
      if (e.mal && suyo && ![...lecturas, ...nuevas].some((l) => l.id === `${suyo}!`)) { const c = aLocal(new Date(f.lastModified)); nuevas.push({ id: `${suyo}!`, tipo: 'factura_mal', clave: `factura_mal|${e.mal.numero}`, cuando: c, leido: new Date().toISOString(), datos: { numero: e.mal.numero, emision: e.mal.emision ?? dia(c) } }); }
      di('error', e.cuadre ? `${e.message}. No lo he usado` : 'No se ha podido abrir. Descárgalo otra vez');
    }
  }
  return { res, nuevas };
}

// Pone lo leído en la cuenta. Lo escrito a mano (saca, recuento, cambio, previsión) viene en `base`.
// El chat admite horas aproximadas. Un cruce del recuento nunca se concilia por proximidad.
const cercanas = (a,b) => dia(a)===dia(b) && Math.abs(minutos(a.slice(11))-minutos(b.slice(11)))<=30;
const conceptoPago = t => String(t??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,' ').trim().replace(/^(?:pago|pagado|salida|compra)(?: de)?(?: |$)/,'').trim();
function contradiccionFondos(fondos){
 return fondos.some(m=>{
   const a=claseDe(m.etiqueta??'',m.importe>0),b=claseDe(m.concepto??'',m.importe>0);
   return a&&b&&a!==b;
 });
}
// La misma comprobación protege la actualización y el cálculo de las cajas ya leídas.
export function comprobarCajas(lecturas){
 const v=[...vigentes(lecturas).values()],cierres=v.filter(x=>x.tipo==='cierre').map(l=>l.datos);
 const reparos=[];
 for(const [f,zs] of Map.groupBy(cierres,z=>dia(z.desde))){
   const desgloses=v.filter(l=>l.tipo==='productos'&&l.datos.desde===f&&l.datos.hasta===f&&dia(l.cuando)>f);
   const productos=desgloses.length===1?desgloses[0].datos.lineas:null;
   const control=cotejarJornada(zs,v,null,productos);
   const cierre=zs.reduce((t,z)=>z.hasta>t?z.hasta:t,'');
   const mal=zs.some(z=>v.some(l=>l.tipo==='diario'&&l.datos.desde===z.desde&&contradiccionFondos(l.datos.fondos??[])));
   if(mal||fondosDeJornada(zs,v)?.revisar)reparos.push({cierre,texto:'Revisar las entradas y salidas del '+corta(f)+'. No coinciden con el diario de su turno'});
   if(!control?.ok){
     const turnos=control?.turnos.filter(t=>!t.ok).map(t=>t.desde.slice(11)).join(', ');
     reparos.push({cierre,texto:'Revisar la Z, los tickets y el medio de cobro del '+corta(f)+(turnos?' a las '+turnos:'')});
   }
 }
 return reparos;
}
export function componer(base, lecturas, ahora, calendario) {
  const v = [...vigentes(lecturas).values()], de = (t) => v.filter((l) => l.tipo === t), avisos = [...(base.avisosMano ?? [])], turnos = [...(base.turnos ?? [])];
  // Qué fue cada movimiento de la caja: el concepto del diario y, si no basta, lo que haya dicho una persona (S7, S8, S13).
  const clases = base.clases ?? {}, diarios = new Map(de('diario').map((l) => [l.datos.desde, l.datos.fondos])), movs = [], explicado = new Map(), desdeCuando = base.recuento?.cuando ?? de('cierre').map((l) => dia(l.datos.desde)).sort().at(-1) ?? '';
  // La saca no incluye la caja de su día de pago. Si todavía no hay
  // recuento posterior, esa salida no acredita por sí sola el descuento.
  const pago = base.saca?.pago && [dia(base.saca.pago),dia(ahora)].sort().at(-1);
  const corteT = base.recuento?.tienda ?? base.recuento?.porSitio?.estanco?.cuando ?? desdeCuando;
  const bloquear = new Set(), salidasDe = xs => suma(xs.filter(x=>x.importe<0).map(x=>x.importe));
  const cierres = de('cierre').map(l=>l.datos);
  for(const x of comprobarCajas(lecturas))if(x.cierre>desdeCuando)bloquear.add(x.texto);
  // El último turno declarado no dice cuánto se había vendido en el siguiente.
  const abierto = cierres.some(c=>c.desde < corteT && corteT < c.hasta);
  const horario = base.ajustes.turnos.find(t=>t.abre && corteT.slice(11)>t.abre && corteT.slice(11)<t.cierra);
  const sinArchivo = horario && !cierres.some(c=>dia(c.desde)===dia(corteT) && turnoDe(c.desde,c.hasta,base.ajustes.turnos)===horario.nombre);
  const yaPreguntado = base.dudas?.some(t=>t.startsWith('Si el dinero del estanco lleva la caja del '));
  const fechaCorte=dia(corteT);
  const noLaborable = fechaCorte && (base.ajustes.cerrado?.includes(new Date(fechaCorte+'T12:00Z').getUTCDay()) || festivo(fechaCorte,calendario));
  // En las vísperas sin apertura de tarde la respuesta explícita de caja cero
  // puede proceder del libro o de los apuntes. Se comprueba al juntar ambos.
  const ultima=base.recuento?.ultima;
  const tardeEspecial=base.recuento?.excel && sinArchivo && !abierto && !noLaborable && horario.nombre==='tarde'
    && ['12-24','12-31'].includes(fechaCorte.slice(5)) && ultima?.dia===fechaCorte && ultima.turno==='mañana';
  if (tardeEspecial) base={...base,tardePorConfirmar:fechaCorte};
  if (base.recuento?.excel && !yaPreguntado && (abierto || (sinArchivo && !noLaborable && !tardeEspecial)))
    bloquear.add('Recuento en horario de caja. Vuelve a contar al cerrar o antes de abrir y anota la hora y la última caja cerrada');
  for (const { datos: c } of de('cierre')) {
    const deCierre = c.otros.filter(o=>o.texto !== 'Fondo de caja'), suyos = diarios.get(c.desde), veces = {};
    const cuadra = suyos && !fondosDeJornada([c],v)?.revisar && !contradiccionFondos(suyos) && salidasDe(suyos)===salidasDe(deCierre) && suma(suyos.map(m=>m.importe))===suma(deCierre.map(m=>m.importe));
    if ((suyos||deCierre.length) && !cuadra && c.hasta > desdeCuando) {
      avisos.push('Las salidas de la caja del '+corta(c.desde)+', desde las '+c.desde.slice(11)+', no coinciden con su diario de ventas. No están contadas');
      bloquear.add('Comparar entradas y salidas del cierre del '+corta(c.desde)+' con su diario. No coinciden');
    }
    const lista = (cuadra ? suyos : deCierre.map((o) => ({ cuando: c.hasta, etiqueta: o.texto, importe: o.importe, concepto: '' }))).map((m) => {
      veces[m.importe] = (veces[m.importe] ?? 0) + 1;
      const entra = m.importe > 0, clave = `salida|${c.desde}|${m.importe}|${veces[m.importe]}`, dicho = [clases[clave], m.concepto && clases[claveConcepto(m.concepto, entra)]].find((k) => (entra ? ENTRAN : CLASES)[k]) ?? null;
      return { ...m, clave, texto: m.concepto || m.etiqueta, clase: dicho ?? claseDe(m.concepto, entra), aMano: Boolean(dicho), dia: dia(c.desde), turno: turnoDe(c.desde, c.hasta, base.ajustes.turnos) };
    });
    // Un neto igual no basta si el diario y el cierre discrepan en las salidas.
    const distinto = !cuadra || suma(lista.filter(m=>m.importe<0).map(m=>m.importe)) !== suma(deCierre.filter(o=>o.importe<0).map(o=>o.importe));
    for (const m of lista) if (distinto || (pago && m.dia>=pago && m.cuando>corteT)) m.sinCuadre=true;
    movs.push(...lista); explicado.set(c.desde, [...lista.map((m) => ({ texto: `${m.texto}${m.clase ? ` (${nombreClase(m).toLowerCase()})` : ''}`, importe: m.importe })), ...c.otros.filter((o) => o.texto === 'Fondo de caja')]);
  }
  const porDia = Map.groupBy(de('cierre').map((l) => l.datos).sort((a, b) => a.desde.localeCompare(b.desde)), (c) => dia(c.desde));
  for (const [f, lista] of porDia) {
    if (lista.some((c, i) => i && c.desde < lista[i - 1].hasta)) {
      if (lista.some(c=>c.hasta>desdeCuando)) bloquear.add('Elegir el cierre válido del '+corta(f)+'. Hay horas repetidas');
      for (const m of movs) if (m.dia===f) m.sinCuadre=true;
      avisos.push(`Los cierres del ${corta(f)} se pisan en las horas. Hay que ver cuál vale`);
      turnos.push({ dia: f, turno: 'día', efectivo: null, tarjeta: 0, estado: 'dos cierres a la vez' }); continue;
    }
    // Si un cierre abarca mañana y tarde, ese día se mira entero.
    const cada = lista.map((c) => turnoDe(c.desde, c.hasta, base.ajustes.turnos)), junto = cada.includes('día');
    for (const [turno, suyos] of Map.groupBy(lista, (c) => (junto ? 'día' : cada[lista.indexOf(c)]))) {
      const fin = base.ajustes.turnos.find(t => t.nombre === turno)?.cierra;
      const hasta = suyos.at(-1).hasta;
      const parcial = fin && dia(hasta) === f && minutos(hasta.slice(11)) + 15 < minutos(fin);
      turnos.push({ dia: f, turno, ...(parcial ? { hastaParcial: hasta } : {}), efectivo: suma(suyos.map((c) => c.efectivo)), tarjeta: suma(suyos.map((c) => c.tarjeta)), otros: suyos.flatMap((c) => explicado.get(c.desde)), estado: 'calculada, cierre de Strator' });
    }
  }
  // Un préstamo que está en el cierre y también apuntado a mano es el mismo dinero: se cuenta una vez.
  const aMano = (base.entradas ?? []).filter((e) => e.en === 'caja' && e.importe > 0 && e.cuando > desdeCuando);
  for (const m of movs) if (m.importe > 0 && m.clase === 'prestamo' && m.cuando>corteT) {
    // Un cobro de casa y un préstamo en la tienda tienen destinos distintos.
    if (aMano.some(e=>(e.sale??e.sitio)!=='casa' && e.importe===m.importe && [m.dia,dia(m.cuando)].includes(dia(e.cuando)))) {
      bloquear.add('Aclarar si el préstamo del '+corta(m.cuando)+' y el cobro son distintos. Recontar casa y estanco');
      m.repe = true;
    }
  }
  // Un mismo día y un mismo importe no acreditan el pago. No reutilizar una salida.
  const deCaja = p => p.pagado && p.de!=='banco' && p.con!=='aparte' && (p.sale??p.sitio)!=='casa'
    && p.importe>0 && p.pagado>desdeCuando;
  const posibles = (x,p) => x.cuando>corteT && !salidaBanco(x) && x.importe===-p.importe
    && [null,'pago'].includes(x.clase) && [x.dia,dia(x.cuando)].includes(dia(p.pagado));
  const pagosCaja=(base.pagos??[]).filter(deCaja);
  const pagos=(base.pagos??[]).map(p=>{
    if (!deCaja(p)) return p;
    const candidatos=movs.filter(x=>posibles(x,p));
    if (!candidatos.length) return p;
    const m=candidatos.find(x=>!x.pago);
    const nombre=conceptoPago(p.texto);
    const unico=m && candidatos.length===1 && pagosCaja.filter(q=>posibles(m,q)).length===1;
    const mismo=unico && !m.sinCuadre && p.pagado>corteT && cercanas(m.cuando,p.pagado)
      && nombre && nombre===conceptoPago(m.concepto);
    if (!mismo) bloquear.add('Confirmar si el pago «'+p.texto+'» del '+corta(p.pagado)+' también salió por Strator. Recontar al cerrar');
    else avisos.push('Pago «'+p.texto+'» del '+corta(p.pagado)+' anotado también en Strator. Se cuenta una vez. Si fueron dos, vuelve a contar al cerrar');
    if (!m) return p;
    m.pago=true; m.clase='pago';
    return {...p,con:'aparte',conQue:'la caja, y el cierre ya lo trae restado'};
  });
  // Cada fila de un informe cuenta. Informes solapados no multiplican las mismas filas.
  const val = de('valor')[0], hechas = new Map(), grupos = new Map();
  for (const l of de('recogidas')) {
    for (const [k,filas] of Map.groupBy(l.datos.hechas,r=>JSON.stringify([r.maquina,r.cuando]))) {
      const anterior=grupos.get(k);
      const firma=xs=>JSON.stringify(xs.map(x=>x.importe).sort((a,b)=>a-b));
      if (anterior && firma(anterior)!==firma(filas))
        bloquear.add('Revisar los archivos de recogida de '+filas[0].maquina+' del '+corta(filas[0].cuando)+'. Las filas difieren');
      else grupos.set(k,filas);
    }
  }
  for (const filas of grupos.values()) for (const r of filas) hechas.set(hechas.size,r);
  const bancos = de('banco').map((l) => ({ texto: `Banco, cuenta ···${l.datos.cuenta}`, importe: l.datos.importe, cuando: l.cuando }));
  // El saldo es el del último archivo de cada cuenta. Lo que entró cada día sale de todos los que se han leído: el último puede empezar más tarde. Si un día está en varios, vale el que más trae: un archivo puede empezar o acabar a mitad de un día.
  const apuntesBanco=apuntesDe(lecturas), abonos=[];
  const porCuenta=Map.groupBy(lecturas.filter(l=>l.tipo==='apuntes'),l=>l.datos.cuenta);
  const origenes=new Map(lecturas.filter(l=>l.tipo==='apuntes').map(l=>[l.id,new Map(l.datos.xs.map(x=>[x[0],x[5]]))]));
  const cuentas = [...Map.groupBy(lecturas.filter((l) => l.tipo === 'banco'), (l) => l.clave).values()].map((ls) => {
    const o = { bizum: {}, bizums: {}, ingresos: {}, cajero: {} };
    for (const l of [...ls].sort((a, b) => `${b.cuando}|${b.leido}`.localeCompare(`${a.cuando}|${a.leido}`))) for (const k of ['bizum', 'ingresos', 'cajero']) for (const [f, i] of Object.entries(l.datos[k] ?? {})) if (!(f in o[k]) || i > o[k][f]) { o[k][f] = i; if (k === 'bizum') { delete o.bizums[f]; if (l.datos.bizums?.[f]) o.bizums[f] = l.datos.bizums[f]; } }
    // El historial de cada cuenta ya elimina los solapamientos por número.
    // Los resúmenes antiguos se conservan cuando tienen más información.
    const detalles=new Map();
    for (const x of apuntesBanco.get(ls[0].datos.cuenta) ?? []) {
      const tipo=origenes.get(x.de)?.get(x.n) ?? (x.clase==='bizum' ? 'bizum' : null);
      if (tipo!=='bizum' || x.importe<=0) continue;
      const clave=tipo+'|'+x.dia;
      if (!detalles.has(clave)) detalles.set(clave,[]);
      detalles.get(clave).push(x.importe);
    }
    for (const [clave,xs] of detalles) {
      const [k,f]=clave.split('|'), total=suma(xs);
      if (total <= (o[k][f] ?? 0)) continue;
      o[k][f]=total;
      if (k==='bizum') o.bizums[f]=xs.reverse();
    }
    const cuenta=ls[0].datos.cuenta;
    const fotos=ls.slice().sort((a,b)=>b.cuando.localeCompare(a.cuando) || (b.leido??'').localeCompare(a.leido??''));
    abonos.push(...ingresosDeCuenta(fotos,o,apuntesBanco.get(cuenta)??[],origenes,porCuenta.get(cuenta)??[]));
    return o;
  });
  const porDias = (k) => { const o = {}; for (const c of cuentas) for (const [f, i] of Object.entries(c[k])) o[f] = (o[f] ?? 0) + i; return o; }, bizum = porDias('bizum'), bizums = [];
  // Un Bizum que no es de una venta no está en la caja de Strator: no se quita. Lo dice una persona, sin que se le pregunte (S24).
  for (const c of cuentas) for (const [f, total] of Object.entries(c.bizum)) for (const i of c.bizums[f] ?? [total]) {
    const clave = `bizum|${f}|${i}|${bizums.filter((x) => x.dia === f && x.importe === i).length + 1}`, fuera = clases[clave] === 'fuera';
    bizums.push({ dia: f, importe: i, clave, fuera }); if (fuera) bizum[f] -= i;
  }
  // Si la venta por Bizum ya se sacó de la caja en Strator, no se quita otra vez.
  for (const m of movs) if (m.clase === 'bizum' && bizum[m.dia]) bizum[m.dia] = Math.max(0, bizum[m.dia] + m.importe);
  const { ingresos:ingresados, entradas, dudas } = conciliarCajero(base, movs, abonos, avisos);
  // Dinero que entra en el banco y no es de ventas ni efectivo ingresado: ya está en el saldo y no cambia la cuenta. Se pregunta de dónde salió, porque un préstamo hay que devolverlo.
  // Lo que pasa de una cuenta propia a otra, y lo que ya está apuntado a mano, no se pregunta. Si puede ser más de uno, sí: no se elige.
  // Cada uno va por su cuenta y su número de movimiento: que lleguen más archivos no cambia lo que ya se ha dicho.
  const bancosA = [...apuntesDe(lecturas)], pasa = (a, b) => Math.abs(diasEntre(a, b)), salio = bancosA.flatMap(([cta, xs]) => xs.filter((x) => x.importe < 0 && x.clase === 'transferencia').map((x) => ({ ...x, cta }))), dichos = (base.entradas ?? []).filter((e) => e.en === 'banco' && e.importe > 0 && !e.deCaja).map((e) => ({ dia: dia(e.cuando), importe: e.importe }));
  const llegan = bancosA.flatMap(([cta, xs]) => xs.filter((x) => x.importe > 0 && ['transferencia', 'otro'].includes(x.clase) && base.recuento && x.dia >= dia(desdeCuando)).map((x) => ({ ...x, cta, clave: `entro|${x.dia}|${x.importe}|${cta}#${x.n}` })));
  // Hasta la 56 se guardaba solo el puesto, y el puesto cambia. Vale si no hay otro con el que confundirlo; si lo hay, se vuelve a preguntar y se recuerda lo que se dijo.
  for (const xs of Map.groupBy(llegan, (x) => `entro|${x.dia}|${x.importe}|`)) {
    const [k, son] = xs, antes = Object.entries(clases).filter(([q]) => q.startsWith(k) && /^\d+$/.test(q.slice(k.length))), claro = antes.length === son.length && new Set(antes.map(([, x]) => x)).size === 1 && antes.every(([q]) => Number(q.slice(k.length)) <= son.length);
    for (const x of son) { x.de = clases[x.clave] ?? (claro ? antes[0][1] : null); if (!x.de && antes.length) x.antes = [...new Set(antes.map(([, q]) => q))]; }
  }
  const mias = casan(llegan.filter((x) => x.clase === 'transferencia' && (!x.de || x.de === 'mia')), salio, (x, y) => y.cta !== x.cta && y.importe === -x.importe && pasa(y.dia, x.dia) <= 3, true), apuntadas = casan(llegan.filter((x) => x.de !== 'mia' && !mias.has(x)), dichos, (x, y) => y.importe === x.importe && pasa(y.dia, x.dia) <= 4), entraron = [];
  for (const x of llegan) {
    if (!x.de && !x.antes && (mias.has(x) || apuntadas.has(x))) continue;
    const otros = llegan.filter((y) => y.dia === x.dia && y.importe === x.importe).length > 1; entraron.push({ dia: x.dia, importe: x.importe, clave: x.clave, de: x.de, ...(otros ? { cuenta: x.cta.slice(-4) } : {}), ...(x.antes ? { antes: x.antes } : {}) });
    if (!x.de) avisos.push(`El ${corta(x.dia)} entraron ${euros(x.importe)} en el banco que no son de ventas. Di en «Dinero que ha entrado en el banco» de dónde salieron: si es un préstamo, hay que devolverlo${x.antes ? `. Ya se contestó${x.antes.includes('prestamo') ? ', y uno era un préstamo' : ''}, pero hay más de uno igual y no sé cuál era` : ''}`);
  }
  // Un recibo pendiente completado a mano (fecha y con qué se paga) deja de salir sin fecha.
  // Va por su nombre. Con la 56 se guardaba solo el puesto en la lista, y el puesto cambia: los de entonces se preguntan (`dudosos`).
  // Al decirlo, el pago no cambia de clave: se le apunta el nombre (`es`). Así, dos aparatos que contestan sin verse no pierden un pago ni hacen dos de uno.
  const enLista = de('pendientes').flatMap((l) => l.datos.recibos), mismo = (a, b) => a.dia === b.dia && a.importe === b.importe && (a.texto ?? '') === (b.texto ?? '');
  const recibos = enLista.map((r, i) => { const n = enLista.slice(0, i + 1).filter((q) => mismo(q, r)).length; return { texto: `Recibo pendiente en el banco desde el ${corta(r.dia)}`, importe: r.importe, vence: null, recibo: claveRecibo({ ...r, n }), visto: claveVisto({ ...r, n }), iguales: enLista.filter((q) => mismo(q, r)).length, sitio: `${r.dia} ${r.importe}`, ...(r.texto ? { banco: r.texto } : {}) }; });
  // Con cuáles de la lista se puede confundir por su clave: uno sin nombre, con los que lo tienen; y «AGUA SUR» con «AGUA|SUR», que antes se guardaban igual.
  // Al completarlo o darlo por pagado se guarda que no es ninguno de esos, y ya no hay que preguntarlo.
  const sinRaya = (t) => t.replaceAll('|', ' '), seConfunde = (n, r) => Boolean(r.banco?.includes('|')) && !n.includes('|') && sinRaya(r.banco) === n;
  for (const r of recibos) { const xs = [...new Set(recibos.filter((q) => q.banco && q.sitio === r.sitio && (r.banco ? seConfunde(r.banco, q) : true)).map((q) => q.banco))]; if (xs.length) r.noEs = xs; }
  const sitio = (p) => p.recibo.match(/^pago\|recibo (\S+ \S+) /)?.[1], nombre = (p) => p.es || nombreRecibo(p.recibo), completados = [...(base.pagos ?? []), ...(base.pagadosYa ?? [])].filter((p) => p.recibo).sort((a, b) => a.recibo.localeCompare(b.recibo)), suyo = new Map(), tomados = new Map();
  const toma = (p, r) => { if (r) { suyo.set(p.recibo, r); tomados.set(r, p); } };
  // De varios iguales, si ya no son los mismos no se sabe si el que queda es el que se dijo pagado: vuelve a salir.
  const cambio = (p, r) => p.pagado === 'ya' && r && r.iguales !== (p.iguales ?? 1), libre = (p, r) => !tomados.has(r) && r.sitio === sitio(p) && !cambio(p, r), cierto = (p) => conNumero(p.recibo), deLa56 = (p) => !cierto(p) && !nombreRecibo(p.recibo);
  // Primero, los que llevan número: no hay duda de cuál son. Después, si ya se ha dicho cuál es, manda el nombre: el puesto que tuvo puede ser ahora el de otro.
  for (const seguro of [true, false]) for (const p of completados) if (cierto(p) === seguro) toma(p, recibos.find((r) => r.recibo === sinNumero(p.recibo) && libre(p, r) && (!p.es || p.es === r.banco)));
  for (const p of completados) if (p.es && !suyo.has(p.recibo)) toma(p, recibos.find((r) => libre(p, r) && nombreRecibo(r.recibo) === p.es));
  // Uno de la 56 que no es ninguno de los que tienen nombre es el que sale sin él, aunque su puesto en la lista haya cambiado.
  for (const p of completados) if (deLa56(p) && !p.es && !suyo.has(p.recibo) && (!p.pagado || p.noSon?.length) && !recibos.some((r) => r.banco && libre(p, r) && !(p.noSon ?? []).includes(r.banco))) toma(p, recibos.find((r) => !r.banco && libre(p, r)));
  // Un recibo libre no puede llevar la clave de otro ya completado: no saldría en «Otros pagos», y al guardarlo se perdería el primero.
  const claves = new Set(completados.map((p) => p.recibo));
  for (const r of recibos) if (!tomados.has(r) && claves.has(r.recibo)) { const k = r.banco ? r.recibo : `${r.recibo}|`; let i = 2; while (claves.has(`${k}|${i}`)) i += 1; r.recibo = `${k}|${i}`; }
  // De varios iguales en todo, si ya no son los mismos no se sabe cuál queda.
  for (const p of completados) { const r = !p.pagado && p.iguales && suyo.get(p.recibo); if (r && r.iguales !== p.iguales) avisos.push(`${p.texto}: en el banco había ${p.iguales} recibos iguales y ahora hay ${r.iguales}. Mira si este es el que sigue pendiente`); }
  // El banco puede seguir enseñando uno que ya está pagado: si una persona lo dice, deja de salir como pendiente. No restaba, así que la cuenta no cambia.
  // Si había varios iguales y ya no son los mismos, no se sabe cuál queda: vuelve a salir y se pregunta otra vez.
  const visto = (r) => base.dadosPorPagados?.[r.visto] === r.iguales && !(r.banco && r.noEs && !base.dadosExactos?.includes(r.visto)), vistos = recibos.filter((r) => visto(r) && !tomados.has(r));
  // Dos apuntes del mismo día e importe pueden ser el mismo recibo, completado en dos aparatos. Son distintos solo si consta: se ha dicho (`distinto`), uno niega el nombre del otro (`noSon`),
  // tienen nombres distintos, o el banco enseñaba tantos iguales. En lo demás restan todos y la duda queda apuntada: que uno tenga nombre, o que haya otro libre, no dice nada del otro.
  // Si esos pagos restan o no lo sabe la cuenta, con la hora del banco o la de la caja: `calcular` la hace valer.
  const dudasDePagos = [], dudosos = {}, losDeEseDia = {}, enDuda = new Set(), seNiegan = (p, q) => (p.distinto ?? []).includes(q.recibo) || Boolean(nombre(q) && (p.noSon ?? []).includes(nombre(q)));
  // Los que el banco enseña sin texto: son dos si están los dos en la lista, o si al completarlos se guardó que había varios iguales.
  const comoSeLlama = (p) => nombre(p) || (p.iguales > 1 || cierto(p) ? ' ' : ''), tocayos = (p) => completados.filter((q) => sitio(q) === sitio(p) && comoSeLlama(q) === comoSeLlama(p));
  const sonDos = (p, q) => { const a = comoSeLlama(p), b = comoSeLlama(q); if (seNiegan(p, q) || seNiegan(q, p) || (!nombre(p) && !nombre(q) && suyo.has(p.recibo) && suyo.has(q.recibo))) return true; if (!a || !b) return false; const xs = tocayos(p); return a !== b || xs.length <= Math.max(...xs.map((x) => x.iguales ?? 1)); };
  const con = new Map(completados.map((p) => [p, completados.filter((q) => q !== p && sitio(q) === sitio(p) && !sonDos(p, q))])), vistosYa = new Set();
  for (const p of completados) {
    if (vistosYa.has(p) || !con.get(p).length) continue;
    const grupo = [p]; vistosYa.add(p); for (const q of grupo) for (const x of con.get(q)) if (!vistosYa.has(x)) { vistosYa.add(x); grupo.push(x); }
    const cuales = grupo.map((x) => x.texto).join(' y '), nombres = [...new Set(grupo.map(nombre).filter(Boolean))];
    dudasDePagos.push({ de: grupo.map((x) => x.recibo), aviso: `${cuales}: pueden ser el mismo recibo del banco${nombres.length ? `, «${nombres.join('» o «')}»` : ''}`, arreglo: 'Si es el mismo, quita en «Otros pagos» el que sobre. Si no, di allí que son distintos', duda: `Si ${cuales} son el mismo recibo` });
  }
  // Dado por pagado en un aparato y completado en otro: no se elige. `dichoDe`: la clave de lo dicho, para que al decidir no vuelva a salir.
  const dichoDe = {}, sitioDicho = (k) => k.match(/^visto\|recibo (\S+ \S+) /)?.[1];
  for (const p of completados) {
    const r = suyo.get(p.recibo), de57 = (nombreRecibo(p.recibo) || cierto(p)) && !p.es, k = (base.dichosPagados ?? []).find((q) => q === (r ? r.visto : de57 ? `${sinNumero(p.recibo).replace(/^pago/, 'visto')}${nombreRecibo(p.recibo) ? '' : '|'}` : null) || (!r && !de57 && sitioDicho(q) === sitio(p) && (p.es ? nombreRecibo(q) === p.es : !(p.noSon ?? []).includes(nombreRecibo(q)) && !recibos.some((x) => x.visto === q))));
    if (!k) continue; dichoDe[p.recibo] = k;
    if (!p.pagado) dudasDePagos.push({ de: [p.recibo], aviso: `${p.texto}: en un sitio se ha dicho que ya está pagado y en otro, que hay que pagarlo`, arreglo: 'Di en «Otros pagos» cuál vale', duda: `Si ${p.texto} ya está pagado` });
  }
  // Lo completado con la 56 resta una vez, como estaba. Los del banco que pueden ser ese no se ofrecen para completar: se restaría dos veces.
  for (const p of completados) {
    const otros = con.get(p), vieja = deLa56(p), mio = suyo.get(p.recibo), n = nombre(p);
    // Que el puesto coincida con el de uno sin nombre no prueba que sea ese: también puede ser uno de los que lo tienen.
    const puede = (r) => (vieja && (otros.length || !p.es) ? true : !cierto(p) && !(p.es && mio) && seConfunde(n, r)), libres = recibos.filter((r) => r.banco && r.sitio === sitio(p) && !tomados.has(r) && !(p.pagado && visto(r)) && !(p.noSon ?? []).includes(r.banco) && puede(r)), xs = libres.length && mio?.banco && !p.es ? [mio, ...libres] : libres, mudos = vieja && !p.es && !mio && xs.length ? recibos.filter((r) => !r.banco && libre(p, r)) : [];
    if (!xs.length && !otros.length) continue;
    const ya = [...new Set(otros.map(nombre).filter(Boolean))];
    losDeEseDia[p.recibo] = { todos: vieja || xs.length ? [...new Set([...xs.map((r) => nombreRecibo(r.recibo)), ...ya])] : [], ya, con: otros.map((q) => q.recibo), ...((mio && !mio.banco) || mudos.length ? { mudo: true } : {}) };
    dudosos[p.recibo] = xs; for (const r of [...xs, ...mudos]) enDuda.add(r);
    if (!p.pagado && libres.some(visto)) dudasDePagos.push({ de: [p.recibo], aviso: `${p.texto}: puede ser un recibo del banco que ya se ha dado por pagado`, arreglo: 'Di en «Otros pagos» cuál es', duda: `Si ${p.texto} ya está pagado` });
    if (otros.length) continue;
    avisos.push(`${p.texto}${p.importe == null ? '' : `, de ${euros(p.importe)}`}: ${p.sinDecir ? 'en dos aparatos se ha dicho que es un recibo distinto' : 'se completó con la versión de antes, que no guardaba el nombre del banco'}. Di cuál es en «Otros pagos»: ${xs.map((r) => `«${r.banco}»`).join(' o ')}. ${p.pagado ? 'Está como pagado' : 'Lo cuento una vez'}, y ${xs.length > 1 ? 'los otros no los resto' : 'si es otro, ese no lo resto'} hasta que lo digas`);
    if (p.sinDecir) dudasDePagos.push({ de: [p.recibo], duda: `Qué recibo del banco es ${p.texto}` });
  }
  if (de('pendientes').length) for (const p of completados) if (!p.pagado && !dudosos[p.recibo] && !suyo.has(p.recibo)) avisos.push(`${p.texto}: ya no sale entre los recibos pendientes del banco. Mira si está pagado`);
  // Los dados por pagados al decidir: si el banco los sigue enseñando, se pueden ver y cambiar.
  const yaEnLista = completados.filter((p) => p.pagado === 'ya' && suyo.has(p.recibo)).map((p) => p.recibo);
  const indices = recibosAcreditados(enLista, lecturas, v, ahora);
  const cerrados = new Set(recibos.filter((r,i) => indices.has(i) && !tomados.has(r) && !enDuda.has(r) && !visto(r)));
  const recibosDelBanco = [...new Set(recibos.filter((r) => !cerrados.has(r) && !tomados.get(r)?.pagado && (tomados.has(r) || !visto(r))).map((r) => r.importe))];
  // Una recogida prevista a mano deja de estarlo cuando llega la de verdad de ese día.
  // Una hora aproximada o una coincidencia de importe no acreditan la identidad.
  const deEseDia = p => [...hechas.values()].filter(r=>(p.junta || r.maquina===p.maquina) && dia(r.cuando)===dia(p.cuando));
  const previstas = (base.recogidas??[]).filter(p=>!deEseDia(p).length), usadas = new Set();
  for (const p of (base.recogidas??[]).filter(x=>x.aMano)) {
    const son=deEseDia(p), nota='Revisar la recogida de '+p.maquina+' del '+corta(p.cuando)+' a las '+p.cuando.slice(11);
    if (!son.length) {
      if (de('recogidas').some(l=>l.cuando>p.cuando && l.clave.split('|')[1]<=dia(p.cuando) && l.clave.split('|')[2]>=dia(p.cuando))) avisos.push(nota+'. El archivo de después no lo trae');
      continue;
    }
    const [r0]=son;
    const mismas=(base.recogidas??[]).filter(q=>q.aMano && (q.junta || q.maquina===p.maquina) && dia(q.cuando)===dia(p.cuando));
    const cortes=[desdeCuando,corteT,base.recuento?.hasta,base.recuento?.porSitio?.casa?.cuando,
      val?.datos.huchas.find(h=>h.maquina===p.maquina)?.cuando??val?.cuando,
      ...(base.fotos??[]).filter(h=>h.sitio==='maquina').map(h=>h.cuando)].filter(Boolean);
    const aproximada=!p.junta && son.length===1 && mismas.length===1 && cercanas(p.cuando,r0.cuando)
      && cortes.every(t=>(p.cuando>t)===(r0.cuando>t))
      && p.importe>0 && r0.importe>0 && Math.abs(r0.importe-p.importe)<100;
    const pares=[...hechas].filter(([k,r])=>!usadas.has(k) && son.includes(r) &&
      (aproximada || (r.cuando===p.cuando && (p.junta || r.importe===p.importe))));
    if (aproximada && (p.importe!==r0.importe || p.cuando!==r0.cuando))
      avisos.push(p.maquina+' · recogida del '+corta(r0.cuando)+'. Chat '+euros(p.importe)+' a las '+p.cuando.slice(11)+
        ', archivo '+euros(r0.importe)+' a las '+r0.cuando.slice(11)+'. Se cuenta una sola vez con los datos del archivo');
    if (!pares.length || (p.junta ? suma(pares.map(([,r])=>r.importe))!==p.importe : pares.length!==1)) {
      // Solo para el detalle provisional. La cuenta sigue bloqueada hasta comprobar la hora.
      if (!p.junta && son.length===1 && p.sitio && son[0].importe===p.importe) {
        const k=[...hechas].find(([,r])=>r===son[0])[0];
        if (!usadas.has(k)) hechas.set(k,{...son[0],sitio:p.sitio});
      }
      if (son.length===1 && son[0].importe!==p.importe) avisos.push(p.maquina+': a mano pone '+euros(p.importe)+' recogidos el '+corta(p.cuando)+' y el archivo dice '+euros(son[0].importe)+'. Cuento lo del archivo');
      bloquear.add(nota+'. Hace falta el archivo completo o aclarar la hora y el importe');
      continue;
    }
    for (const [k,r] of pares) {
      usadas.add(k);
      hechas.set(k,{...r,...(p.sitio?{sitio:p.sitio}:{}),...(p.queda?{queda:true}:{})});
    }
  }
  for (const t of bloquear) { dudas.push(t); avisos.push(t); }
  return { ...base, entradas, dudas, ahora, desde: desdeCuando, turnos, avisos, movs, ingresados, huchas: val?.datos.huchas.map((h) => ({ ...h, cuando: h.cuando ?? val.cuando })), bancos: bancos.length ? bancos : undefined, bizum, bizums: bizums.filter((x) => x.dia >= dia(desdeCuando)),
    recogidas: [...previstas, ...hechas.values()], pagos: [...pagos.map((p) => { const r = p.recibo && suyo.get(p.recibo); return r?.banco ? { ...p, banco: r.banco } : p; }), ...recibos.filter((r) => !cerrados.has(r) && !tomados.has(r) && !visto(r) && !enDuda.has(r)).map(({ sitio: _, ...r }) => r)], vistos, ...(Object.keys(dudosos).length ? { dudosos, losDeEseDia } : {}), ...(recibosDelBanco.length ? { recibosDelBanco } : {}), ...(dudasDePagos.length ? { dudasDePagos } : {}), ...(Object.keys(dichoDe).length ? { dichoDe } : {}), ...(yaEnLista.length ? { yaEnLista } : {}), entraron };
}
// Qué entradas tienen cada una su pareja sin que sobre ninguna. Si en un grupo hay más entradas que parejas, no se sabe cuáles son y no se da ninguna.
// `unica`: tampoco si se pueden emparejar de más de una forma.
function casan(xs, ys, vale, unica = false) {
  const bien = new Set(), vistas = new Set();
  for (const x0 of xs) {
    if (vistas.has(x0)) continue;
    const grupo = [x0], suyas = new Set(); vistas.add(x0);
    for (const x of grupo) for (const y of ys) if (!suyas.has(y) && vale(x, y)) { suyas.add(y); for (const z of xs) if (!vistas.has(z) && vale(z, y)) { vistas.add(z); grupo.push(z); } }
    // `sin`: una pareja que se prohíbe, para ver si hay otra forma.
    const empareja = (sin) => { const de = new Map(), busca = (x, ya) => { for (const y of suyas) if (vale(x, y) && !ya.has(y) && !(sin && sin[0] === y && sin[1] === x)) { ya.add(y); if (!de.has(y) || busca(de.get(y), ya)) { de.set(y, x); return true; } } return false; }; return grupo.every((x) => busca(x, new Set())) ? [...de] : null; };
    const una = empareja(); if (una && !(unica && una.some((par) => empareja(par)))) for (const x of grupo) bien.add(x);
  }
  return bien;
}

// Qué falta de los de cada mañana. `cuenta`: cambian la cuenta de la saca. `resto`: no la cambian.
export function faltan(lecturas, hoy, ajustes, v0) {
  let ayer = sumarDias(hoy, -1);
  while ((ajustes.cerrado ?? []).includes(new Date(`${ayer}T12:00Z`).getUTCDay()) || festivo(ayer, v0)) ayer = sumarDias(ayer, -1);
  const v = [...vigentes(lecturas).values()], de = (t) => v.filter((l) => l.tipo === t), deHoy = (t) => de(t).some((l) => dia(l.cuando) === hoy);
  const del = (t, f) => de(t).some((l) => l.datos.desde === f && l.datos.hasta === f), cuenta = [], resto = [];
  const cierres = de('cierre').filter((l) => dia(l.datos.desde) === ayer).map((l) => l.datos), hechos = cierres.map((c) => turnoDe(c.desde, c.hasta, ajustes.turnos));
  if (!hechos.length) cuenta.push(`Cierre de caja del ${corta(ayer)}, si se abrió ese día`);
  else if (!hechos.includes('día')) for (const { nombre } of ajustes.turnos) if (!hechos.includes(nombre)) cuenta.push(`Cierre de caja del ${corta(ayer)}, ${nombre}`);
  // Si se vendió más de lo que dicen los cierres, falta alguno.
  const prod = de('productos').find((l) => l.datos.desde === ayer && l.datos.hasta === ayer), caja0 = suma(de('caja0').filter((l) => dia(l.datos.desde) === ayer).map((l) => l.datos.importe));
  const sobra = prod && cierres.length ? prod.datos.total - caja0 - suma(cierres.map((c) => c.efectivo + c.tarjeta - suma(c.otros.map((o) => o.importe)))) : 0;
  if (sobra > 0 && !cuenta.length) cuenta.push(`Algún cierre del ${corta(ayer)}: las ventas por producto suman ${euros(sobra)} más que los cierres`);
  if (!deHoy('valor') || de('valor').some(l=>l.datos.huchas.some(h=>dia(h.cuando ?? l.cuando)!==hoy))) cuenta.push('Valor de las máquinas, de hoy');
  // GM muestra las recaudaciones al día siguiente. No exigir una descarga del mismo día.
  if (!de('banco').length) cuenta.push('Movimientos del banco, de hoy');
  for (const l of de('banco')) if (dia(l.cuando) !== hoy) cuenta.push(`Movimientos del banco de hoy, cuenta ···${l.datos.cuenta}`);
  // Solo se aporta un recibo si lo hay. No inventar una lectura ni cancelar uno anterior.
  for (const c of cierres) if (!de('diario').some((l) => l.datos.desde === c.desde)) (c.otros.length ? cuenta : resto).push(`Diario de ventas del ${corta(ayer)}, desde las ${c.desde.slice(11)}`);
  if (!del('productos', ayer)) resto.push(`Ventas por producto del ${corta(ayer)}`);
  if (!deHoy('listado')) resto.push('Listado de productos, de hoy');
  const ayerGM=sumarDias(hoy,-1);
  if (!de('ventas').some(l=>l.datos.desde<=ayerGM && l.datos.hasta>=ayerGM && l.datos.completo && dia(l.cuando)>ayerGM)) resto.push(`Ventas de las máquinas del ${corta(ayerGM)} al terminar el día`);
  if (!del('ventas', hoy)) resto.push('Ventas de las máquinas, de hoy');
  // GM solo genera el informe de perdidas si las hay. Ausencia no significa cero.
  for(const x of de('valor').flatMap(l=>l.datos.dentro??[]).filter(m=>m.tubos>0)){
    if(!de('existencias').some(l=>l.datos.dia===hoy && l.datos.maquina===x.maquina))resto.push('Stock de '+x.maquina+' de hoy');
  }
  return { cuenta, resto };
}
