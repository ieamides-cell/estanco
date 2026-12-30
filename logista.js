// Las facturas de Logista y lo que hay en cada máquina, leídos de sus PDF. Sin pantalla.
// De las facturas sale la próxima saca, sin preguntar nada: las de mercancía llevan de vencimiento el día en que se paga. Comprobado con las 26 de octubre a diciembre de 2026.
import { euros, aCentimos, dia, sumarDias, diasEntre, corta, larga } from './dinero.js';
import { plano } from './leer.js';
import { festivo } from './mano.js';
import { apuntesDe } from './movimientos.js';

const suma = (xs) => xs.reduce((s, x) => s + x, 0), semana = (f) => new Date(`${f}T12:00Z`).getUTCDay(), lunes = (f) => sumarDias(f, -((semana(f) + 6) % 7));
const exige = (bien, que, mal) => { if (!bien) throw Object.assign(new Error(que), { cuadre: true, ...(mal ? { mal } : {}) }); };
const puntos = (t) => { const m = String(t).match(/^(\d\d)[.-](\d\d)[.-](\d{4})$/); return m && !Number.isNaN(Date.parse(`${m[3]}-${m[2]}-${m[1]}`)) ? `${m[3]}-${m[2]}-${m[1]}` : null; };
// «1.234,50» y también «10,00-», que es como Logista escribe lo que devuelve.
const importe = (t) => { const m = String(t ?? '').replace(/[\s€]/g, '').match(/^(-?)([\d.]+,\d\d)(-?)$/), c = m && aCentimos(m[2]); return c == null ? null : m[1] || m[3] ? -c : c; };
const seguido = (filas) => filas.map((f) => f.join(' ').replace(/\s+/g, ' ').trim());

// ---- Una factura
export const esFactura = (filas) => filas.slice(0, 6).some((f) => /^logista\b/i.test(f[0])) && filas.slice(0, 16).some((f) => f.some((t) => /tipo pedido/i.test(t)));
export function factura(filas) {
  const ls = seguido(filas), cab = ls.findIndex((t) => /tipo pedido/i.test(t)), arriba = ls.slice(0, cab), numero = arriba.map((t) => t.match(/^N\S{0,2} ?(\d{8,12})$/)?.[1]).find(Boolean); exige(numero, 'La factura de Logista no trae número');
  const fechas = ls.slice(cab + 1, cab + 7).map((t) => (t.match(/\b\d\d\.\d\d\.\d{4}\b/g) ?? []).map(puntos)).find((x) => x.length >= 2)?.slice(-2) ?? [], mal = { numero, emision: fechas[0] ?? null };
  const hojas = ls.map((t) => t.match(/^HOJA (\d+) DE ?(\d+)$/)).filter(Boolean); exige(hojas.length && hojas.every((h) => h[2] === hojas[0][2]) && new Set(hojas.map((h) => h[1])).size === +hojas[0][2], `A la factura ${numero} de Logista le faltan hojas`, mal);
  exige(fechas.length === 2 && fechas.every(Boolean) && fechas[0] <= fechas[1], `La factura ${numero} de Logista no trae sus fechas`, mal);
  const k = ls.findIndex((t) => /V[IÍ]A( DE)? PAGO$/i.test(t)), via = plano(filas[k + 1]?.at(-1)), tipo = plano(ls.slice(cab + 1, cab + 6).join(' ')), quien = arriba.some((t) => /^logista retail/i.test(t)) ? 'Logista Retail' : arriba.some((t) => /^logista strator/i.test(t)) ? 'Logista Strator' : 'Logista';
  const totales = [...new Set(ls.map((t) => t.match(/(?:LIQUIDO[ _]EUROS|Total EUR) ?:? ?(-?[\d.]+,\d\d-?)$/)?.[1]).filter(Boolean))], total = importe(totales[0]); exige(totales.length === 1 && total != null, `La factura ${numero} de Logista no trae un total claro`, mal);
  // La que se paga con cheque va dentro de la saca; la domiciliada la cobra el banco por su cuenta. Con otra forma de pago no se sabe dónde va.
  const banco = k >= 0 && /sepa|domicili/.test(via), conSaca = k >= 0 && !banco && /cheque|conformado/.test(via); exige(banco || conSaca, `La factura ${numero} de Logista no dice cómo se paga`, mal);
  const abono = /\babono\b/.test(tipo) || arriba.some((t) => /\babono\b/i.test(t)), recargas = /op\.? ?documentos/.test(tipo), que = banco ? 'recibo' : recargas ? 'recargas' : /\bped/.test(tipo) && !abono ? 'mercancia' : 'otros';
  // Las de recargas dicen, línea a línea, de qué días son.
  const dias = recargas ? filas.filter((f) => /^\d+$/.test(f[0]) && puntos(f[1])).map((f) => puntos(f[1])).sort() : [], c = abono ? -Math.abs(total) : total, [emision, vence] = fechas;
  return { tipo: 'factura', clave: `factura|${numero}`, cuando: `${emision}T00:00`, datos: { numero, quien, que, emision, vence, importe: c, ...(dias.length ? { desde: dias[0], hasta: dias.at(-1) } : {}) },
    texto: `Factura de ${quien} del ${corta(emision)}${que === 'recargas' ? ', recargas' : abono ? ', abono' : ''}: ${euros(c)}. ${banco ? `La cobra el banco el ${corta(vence)}` : que === 'mercancia' ? `Se paga el ${corta(vence)}` : 'Va con la saca'}` };
}

// ---- Lo que hay en una máquina
export const esExistencias = (filas) => /^stock actual\b/i.test(filas[0]?.join(' ') ?? '');
export function existenciasMaquina(filas) {
  const ls = seguido(filas), f = puntos(ls[0].match(/(\d\d-\d\d-\d{4})$/)?.[1]), maquina = ls.slice(0, 6).map((t) => t.match(/^M[AÁ]QUINA: ?(.+)$/i)?.[1]).find(Boolean)?.split(',')[0].replace(/ \/.*$/, '').trim(), ps = []; let total = null;
  exige(f && maquina, 'Las existencias no dicen de qué máquina o de qué día son');
  for (const t of ls.slice(2)) {
    const m = t.match(/^(.*?)\s?(\d+) (\d+) (-?\d+) ([\d.]+,\d\d) ?€ (-?[\d.]+,\d\d) ?€$/), fin = t.match(/^TOTAL (-?[\d.]+,\d\d) ?€$/i);
    if (fin) total = importe(fin[1]);
    else if (m) { const [, nombre, codigo, suyo, n, p, s] = m, pvp = importe(p); exige(pvp != null && pvp * +n === importe(s), `Las existencias de ${maquina} no cuadran en «${nombre}»`); ps.push([nombre.trim(), +n, pvp, codigo, suyo]); }
    else if (t.includes('€')) exige(false, `Las existencias de ${maquina}: no entiendo «${t.slice(0, 40)}»`);
    else if (ps.length && total == null && !/^(\d+ of \d+|producto\b|stock actual|m[aá]quina:)/i.test(t)) ps.at(-1)[0] += ` ${t}`; // un nombre largo sigue en la línea de debajo
  }
  exige((ps.length || total === 0) && total === suma(ps.map(([, n, p]) => n * p)), `Las existencias de ${maquina} no suman su total`);
  return { tipo: 'existencias', foto: true, clave: `existencias|${maquina}`, datos: { maquina, dia: f, total, ps }, texto: `Lo que hay en ${maquina} el ${corta(f)}: ${suma(ps.map((x) => x[1]))} paquetes, ${euros(total)}` };
}

// ---- La próxima saca
const RECARGAS = new Set(['telefonia', 'contenidos digitales', 'emoney']), cerca = (a, b, n) => Math.abs(diasEntre(a, b)) <= n;
const facturas = (ls) => ls.filter((l) => l.tipo === 'factura').map((l) => l.datos);
// Lo cobrado para Logista cada día, según los informes de Strator. Lo que diga una factura semanal coincide con esto, menos la comisión.
const cobradas = (ls) => new Map(ls.filter((l) => l.tipo === 'productos' && l.datos.act && l.datos.desde === l.datos.hasta).map((l) => [l.datos.desde, suma(Object.entries(l.datos.act).filter(([a]) => RECARGAS.has(plano(a))).map(([, i]) => i))]));
// Las recargas que se pagan con una saca son las que Logista factura desde que llegó hasta el día de antes de pagarla. Cada semana, de lunes a sábado, se factura el
// primer día laborable de la siguiente. Comprobado al céntimo con lo pagado el 1 y el 14 de diciembre de 2026. Lo que falta por facturar sale de Strator; lo que falta por vender o no se sabe, a la media.
function recargas(ls, { llego, pago, hoy, abre, cierre }) {
  // S34. Un listado descargado con la tienda abierta no es el día
  // completo. Evitar que rebaje tanto el importe como la media diaria.
  const completos = ls.filter(l=>l.tipo!=='productos' || l.datos.desde!==hoy ||
    (l.cuando && cierre && l.cuando>=hoy+'T'+cierre));
  const fs = facturas(ls).filter((f) => f.que === 'recargas'), suyas = fs.filter((f) => f.emision >= llego && f.emision < pago), de = cobradas(completos), hay = new Set(fs.map((f) => lunes(f.desde ?? sumarDias(f.emision, -7)))), dias = [];
  for (let w = lunes(sumarDias(llego, -14)); w < pago; w = sumarDias(w, 7)) {
    let sale = sumarDias(w, 7); while (!abre(sale)) sale = sumarDias(sale, 1);
    if (sale < llego || sale >= pago || hay.has(w)) continue; for (let i = 0; i < 6; i += 1) if (abre(sumarDias(w, i))) dias.push(sumarDias(w, i));
  }
  const conocidos = [...de].filter(([f]) => f <= hoy).sort().slice(-24).map(([, i]) => i), semanas = fs.filter((f) => f.desde).slice(-4), media = conocidos.length ? suma(conocidos) / conocidos.length : semanas.length ? suma(semanas.map((f) => f.importe)) / (6 * semanas.length) : null;
  const vistos = dias.filter((f) => de.has(f) && f <= hoy), resto = dias.filter((f) => !vistos.includes(f)), facturado = suma(suyas.map((f) => f.importe)); if (resto.length && media === null) return { importe: null, facturado, estado: facturado ? `Logista ya ha facturado ${euros(facturado)} y falta saber el resto` : '' };
  // Lo vendido ya es un mínimo, aunque solo se tenga parte del día.
  const parcial = resto.includes(hoy) ? cobradas(ls).get(hoy) ?? 0 : 0;
  const supera = parcial > (media ?? 0);
  const aMedia = resto.length - Number(supera);
  const trozos = [suyas.length && (suyas.length === 1 ? 'una factura' : `${suyas.length} facturas`), vistos.length && `lo vendido ${vistos.length === 1 ? `el ${corta(vistos[0])}` : `del ${corta(vistos[0])} al ${corta(vistos.at(-1))}`}, según Strator`, supera && 'lo vendido hoy hasta ahora', aMedia && `${aMedia === 1 ? 'un día' : `${aMedia} días`} a la media`].filter(Boolean);
  return { importe: facturado + suma(vistos.map((f) => de.get(f))) + (supera ? parcial : 0) + Math.round((media ?? 0) * aMedia), facturado, estado: `estimada${trozos.length ? `: ${trozos.join(' y ')}` : ''}` };
}
// La factura siguiente orienta la previsión de la nueva saca (S26).
// La emisión no justifica la descarga ni el pago anterior (Motor H5804–5806).
export function sacaDeFacturas(ls, { pagadas = [], hoy, v, cerrados = [], cierre, revisar }) {
  const fs = facturas(ls), ya = [...new Set(pagadas.filter(Boolean).map(dia))].sort(), P = ya.at(-1), abre = (f) => !cerrados.includes(semana(f)) && semana(f) !== 0 && !festivo(f, v), sacas = [];
  // Vencimientos con tres días o menos entre ellos son la misma saca. Entre dos sacas hay más de una semana.
  for (const f of fs.filter((x) => x.que === 'mercancia').sort((a, b) => a.vence.localeCompare(b.vence))) { const s = sacas.at(-1); if (s && diasEntre(s.pago, f.vence) <= 3) s.fs.push(f); else sacas.push({ pago: f.vence, fs: [f] }); }
  for (const s of sacas) { s.hasta = s.fs.at(-1).vence; s.llego = s.fs.map((f) => f.emision).sort()[0]; s.total = suma(s.fs.map((f) => f.importe)); }
  const abiertas = sacas.filter(s => (!P || s.pago > P) &&
    !ya.some(p => cerca(p, s.pago, 3) || cerca(p, s.hasta, 3)));
  const llegoOtra = s => s.pago < hoy && sacas.some(q =>
    q.pago > s.pago && q.llego >= sumarDias(s.pago, -3));
  // La fecha que manda en la cuenta se conoce después de combinar libro y facturas.
  // Una factura emitida pronto puede hacer que se elija una saca previa a la del libro.
  const vencidas = abiertas.filter(x => x.pago < hoy).map(x => x.pago);
  if (revisar) vencidas.forEach(f => revisar(f));
  const s = abiertas.find(x => (P || x.pago >= hoy) && !llegoOtra(x));
  if (!s) return null;
  const sinPago = vencidas.filter(f => f < s.pago).slice(-1);
  const n = s.fs.length, r = recargas(ls, { llego: s.llego, pago: s.pago, hoy, abre, cierre }), otros = fs.filter((f) => f.que === 'otros' && f.importe && f.emision >= s.llego && f.emision < s.pago), total = suma(otros.map((f) => f.importe));
  // Lo que puede faltar: una factura que no se ha sabido leer, o un pedido que se queda en mucho menos que los demás.
  const buenas = new Set(fs.map((f) => f.numero)), falta = ls.filter((l) => l.tipo === 'factura_mal' && !buenas.has(l.datos.numero) && l.datos.emision >= s.llego && l.datos.emision < s.pago).map((l) => `No he sabido leer la factura ${l.datos.numero} de Logista, del ${corta(l.datos.emision)}. La saca del ${corta(s.pago)} puede ser más`);
  const sinLeer = [...falta], demas = sacas.filter((x) => x !== s).map((x) => x.total).sort((a, b) => a - b), corto = demas.length > 0 && s.total < 0.4 * demas[demas.length >> 1];
  if (corto) falta.push(`Las facturas de la saca del ${corta(s.pago)} suman ${euros(s.total)}, mucho menos que las demás. Seguramente falta alguna por bajar`);
  return { pago: s.pago, facturas: true, oficial: null, ...(sinPago.length ? { sinPago } : {}), falta, sinLeer, facturado: r.facturado, lineas: [{ texto: 'Pedido a Logista', importe: s.total, estado: `${n === 1 ? 'una factura' : `${n} facturas`} de Logista${s.hasta === s.pago ? '' : `, que vencen del ${corta(s.pago)} al ${corta(s.hasta)}`}` },
    { texto: 'Recargas cobradas para Logista', importe: r.importe, estado: r.estado },
    ...(otros.length ? [{ texto: total < 0 ? 'Abonos de Logista' : 'Otros cargos de Logista', importe: total, estado: otros.length === 1 ? 'una factura' : `${otros.length} facturas` }] : [])] };
}

// Sin pagos anotados puede no haber una factura vigente que devolver.
// El libro puede contener la siguiente saca aunque falte su factura.
export function revisarFacturas(saca, ls, opciones) {
  const vencidas = (opciones.pendientes ?? []).filter(f => f && f < opciones.hoy);
  const f=sacaDeFacturas(ls,{...opciones,revisar:fecha=>vencidas.push(fecha)});
  return conFacturas(saca,f,opciones.hoy,vencidas);
}

export function conFacturas(saca,F,hoy,vencidas) {
  const r=combinar(saca,F,hoy);
  const fechas=vencidas ?? [...(F?.sinPago??[]),...(F && F.pago<hoy?[F.pago]:[])];
  // Solo se excluye la saca que ya figura en la cuenta, con el margen habitual
  // de tres días a ambos lados. Otra vencida puede ser anterior o posterior.
  // Una única pregunta por la última, aunque conste en más de una fuente.
  const fecha = fechas.filter(f => f < hoy && (!r.saca?.pago || !cerca(f, r.saca.pago, 3))).sort().at(-1);
  if (fecha) {
    r.avisos.push(`Falta confirmar si se pagó la saca del ${corta(fecha)}. Comprueba el pago antes de usar la cuenta.`);
    r.dudas.push(`Pago de la saca del ${corta(fecha)}`);
  }
  return r;
}
// Junta la saca apuntada con la de las facturas. Los pagos se comprueban al salir.
function combinar(saca, F, hoy) {
  const avisos = [], dudas = []; if (!F) return { saca, avisos, dudas };
  // Una factura sin leer no se sabe cuánto suma: aunque el pedido ya esté puesto, la saca no se da por cerrada. Solo lo arregla el total de Logista.
  const noSe = () => { if (!dudas.length) dudas.push('Cuánto es la saca'); }, duda = (ts) => { for (const t of ts) if (!avisos.includes(t)) avisos.push(t); if (ts.length) noSe(); }, suya = () => duda(F.falta), sale = (x, mas = {}) => ({ saca: x, avisos, dudas, ...mas }), dif = saca && diasEntre(F.pago, saca.pago);
  if (saca && dif > 3 && F.pago < hoy) return sale(saca);
  if (!saca || dif > 3) {
    if (F.pago < hoy) avisos.push(`La saca era para el ${larga(F.pago)}, según las facturas de Logista. Si ya está pagada, haz el corte cero`);
    suya(); return sale(F, { deFacturas: true });
  }
  if (dif < -3) return sale(saca);
  if (F.pago !== saca.pago) avisos.push(`La saca está puesta para el ${corta(saca.pago)} y las facturas de Logista vencen el ${corta(F.pago)}. Mira qué día es`);
  if (saca.oficial) return sale(saca); // el total de Logista manda sobre las líneas (R4)
  if (!saca.lineas.length) { suya(); return sale({ ...saca, lineas: F.lineas }); }
  duda(F.sinLeer);
  const es = (l, re) => re.test(plano(l.texto)), REC = /recarga|telefon/, OTRO = /abono|cargo|cajas|devol/, [m, r, o] = F.lineas, valor = (l) => l.importe ?? 0;
  let lineas = [...saca.lineas], ped = lineas.filter((l) => es(l, /mercanc|pedido/) && !es(l, REC)), cuadra = false; const conNombre = ped.length > 0; if (!ped.length) ped = lineas.filter((l) => !es(l, REC) && !es(l, OTRO));
  if (!ped.length) { avisos.push(`En la saca del ${corta(saca.pago)} no está el pedido. Las facturas de Logista suman ${euros(m.importe)}`); noSe(); return sale(saca); }
  const flojas = ped.filter((l) => l.importe == null || /\bojo\b|sin factura|estimad|previst/.test(plano(l.estado))), puesto = suma(ped.map(valor)), resto = m.importe - (puesto - suma(flojas.map(valor)));
  if (flojas.length && flojas.every((l) => l.importe != null) && puesto === m.importe) cuadra = true;
  else if (flojas.length && resto > 0 && (flojas.some((l) => l.importe == null) || resto >= 0.6 * suma(flojas.map(valor)))) { lineas = lineas.filter((l) => l === flojas[0] || !flojas.includes(l)).map((l) => (l === flojas[0] ? { ...l, importe: resto, estado: m.estado } : l)); cuadra = true; suya(); }
  // Si las facturas suman más, son dos importes para lo mismo y no se elige (S22). Si suman menos, puede que falte alguna por bajar: vale lo puesto, y se dice.
  else if (m.importe > puesto) { avisos.push(`La saca del ${corta(saca.pago)}: está puesta en ${euros(puesto)} y las facturas de Logista suman ${euros(m.importe)}. No elijo`); noSe(); }
  else if (m.importe < puesto) avisos.push(`La saca del ${corta(saca.pago)}: está puesta en ${euros(puesto)} y las facturas de Logista que tengo suman ${euros(m.importe)}. Puede faltar alguna por bajar. Cuento lo puesto`);
  else cuadra = true;
  // Las recargas puestas a mano son siempre estimadas: valen mientras Logista no haya facturado más.
  const rec = lineas.filter((l) => es(l, REC));
  // Sin saber cuánto son, la línea entra sin importe y la cuenta queda incompleta: no saberlo no es un cero.
  if (!rec.length) { if ((cuadra || conNombre) && r.importe !== 0) lineas.push(r); }
  else if (rec.length === 1 && rec[0].importe == null) lineas = lineas.map((l) => (l === rec[0] ? { ...l, importe: r.importe, estado: r.estado } : l));
  else if (F.facturado > suma(rec.map(valor))) { avisos.push(`Las recargas de la saca estaban puestas en ${euros(suma(rec.map(valor)))} y Logista ya ha facturado ${euros(F.facturado)}. Cuento lo de las facturas`); lineas = lineas.filter((l) => l === rec[0] || !rec.includes(l)).map((l) => (l === rec[0] ? { ...l, importe: r.importe ?? F.facturado, estado: r.estado } : l)); }
  if (cuadra && o && !lineas.some((l) => es(l, OTRO))) lineas.push(o);
  return sale({ ...saca, lineas });
}

// Para mirarlas: de la más nueva a la más vieja, y qué es cada una.
const QUE = { mercancia: 'Pedido', recargas: 'Recargas', otros: 'Otros cargos', recibo: 'Factura' };
export const listaFacturas = (ls) => facturas(ls).map((f) => ({ ...f, que: f.que === 'recibo' ? f.quien : f.que === 'otros' && f.importe < 0 ? 'Abono' : QUE[f.que], dice: f.que === 'recibo' ? `la cobra el banco el ${corta(f.vence)}` : f.que === 'mercancia' ? `se paga con la saca del ${corta(f.vence)}` : 'va con la saca' })).sort((a, b) => b.emision.localeCompare(a.emision) || b.numero.localeCompare(a.numero));

// ---- Las facturas que cobra el banco: tienda de Logista (Retail) y alquiler de Strator
const VER = 15; // días que se espera a verlas en el banco
export function conRecibos(d, lecturas, ls) {
  const fs = facturas(ls).filter((f) => f.que === 'recibo' && f.importe); if (!fs.length) return d;
  const cuentas = [...apuntesDe(lecturas)], movs = cuentas.flatMap(([cuenta, xs]) => xs.map((x) => ({ ...x, cuenta }))).sort((a, b) => a.dia.localeCompare(b.dia)), hoy = dia(d.ahora), pagos = [...(d.pagos ?? [])], aparte = [...(d.aparte ?? [])], avisos = [], dudas = [], usado = new Set();
  // Manda la cuenta en la que cobra Logista; si no se sabe cuál es, la que menos llegue. `hasta`: el último día que se ha visto de ella. `saldo`: de qué día es el saldo que se usa.
  const cobra = cuentas.filter(([, xs]) => xs.some((x) => x.clase === 'logista' && x.importe < 0)), mira = cobra.length ? cobra : cuentas, orden = (xs) => xs.filter(Boolean).sort();
  const desde = orden(mira.map(([, xs]) => xs[0].dia)).at(-1), hasta = orden(mira.map(([c, xs]) => orden([xs.at(-1).dia, ...lecturas.filter((l) => l.tipo === 'banco' && l.datos.cuenta === c).map((l) => dia(l.cuando))]).at(-1)))[0];
  const saldo = orden((d.bancos ?? []).filter((b) => b.cuando && (!mira.length || mira.some(([c]) => b.texto.includes(c)))).map((b) => dia(b.cuando)))[0];
  // El banco lo cobra el día que vence o hasta cuatro después. Si lo devuelve, vuelve a estar sin pagar.
  // Solo vale un cargo a nombre de Logista. Un recibo de otro con el mismo importe no prueba nada: se dice y se sigue restando.
  const esta = (x, i, f) => !x.ya && x.importe === -i && x.dia >= sumarDias(f, -3) && x.dia <= sumarDias(f, VER);
  const cobrado = (i, f) => { for (const x of movs) { if (x.clase !== 'logista' || !esta(x, i, f)) continue; x.ya = true; const y = movs.find((q) => !q.ya && q.clase === 'devuelto' && q.importe === i && q.cuenta === x.cuenta && (q.dia > x.dia || (q.dia === x.dia && q.n > x.n)) && q.dia <= sumarDias(x.dia, 10)); if (!y) return true; y.ya = true; } return false; };
  const parecido = (i, f) => movs.find((x) => x.clase === 'recibo' && esta(x, i, f) && mira.some(([c]) => c === x.cuenta));
  const deRecibo = (p) => p.recibo?.match(/^pago\|recibo (\d{4}-\d\d-\d\d) /)?.[1], libre = (q, f) => !usado.has(q) && !q.domiciliado && cerca(q.pagado ? dia(q.pagado) : q.vence ?? deRecibo(q) ?? '1999-01-01', f, 5);
  // Lo apuntado, o el recibo pendiente del banco, es esta factura solo si dice que es de Logista. «Retail» lo llevan muchas empresas: no vale. Strator solo hay uno.
  // `seguro`: además dice cuál de las dos es. En el banco, Retail sale como «compañía de distribución integral». Si no, se unen y se avisa.
  const deLogista = (t) => /\blogista\b|distribuci ?o?n integral/.test(plano(t)), cual = (t) => (/\bstrator\b/.test(plano(t)) ? 'Strator' : /\bretail\b/.test(plano(t)) ? 'Retail' : ''), suya = (quien) => (cual(quien) === 'Strator' ? 'Strator' : 'Retail');
  const nombra = (q, quien) => { const t = `${q.texto} ${q.banco ?? ''}`; return (deLogista(t) || cual(t) === 'Strator') && ['', suya(quien)].includes(cual(t)); };
  const seguro = (q, quien) => { const t = plano(`${q.texto} ${q.banco ?? ''}`); return cual(t) === suya(quien) || (suya(quien) === 'Retail' && /distribuci ?o?n integral/.test(t)); };
  // Lo apuntado para después de la saca no puede quitar una factura de antes: ese dinero hay que tenerlo el día de la saca.
  const paga = d.saca?.pago ? dia(d.saca.pago) : null, tarde = (q, f) => Boolean(paga && !q.pagado && q.vence && f <= paga && dia(q.vence) > paga);
  // Apuntado con su fecha: se queda como está y resta igual, pero lo cobra el banco.
  const delBanco = (p, dudoso = false) => { if (p.pagado || p.recibo) return; const q = { ...p, cargo: true, ...(dudoso ? { cargoDudoso: true } : {}) }; pagos[pagos.indexOf(p)] = q; if (usado.has(p)) usado.add(q); };
  const puesto = (i, f, quien, como) => { const p = pagos.find((q) => q.importe === i && libre(q, f) && !tarde(q, f) && nombra(q, quien)); if (!p) return false;
    usado.add(p); if (!seguro(p, quien)) avisos.push(`${p.texto}, de ${euros(i)}: entiendo que es la factura de ${quien} que vence el ${corta(f)} y la cuento una sola vez. Si es otra cosa, dilo en el nombre`);
    // El recibo que el banco tiene pendiente llega sin fecha y no resta: se le pone la de la factura.
    if (p.recibo && !p.vence && !p.pagado) pagos[pagos.indexOf(p)] = { ...p, texto: `${como}, pendiente en el banco`, vence: f, con: p.con ?? 'cuenta', domiciliado: true };
    else delBanco(p);
    return true; };
  for (const [, todas] of [...Map.groupBy(fs, (f) => `${f.vence}|${f.quien}`)].sort()) {
    const [{ vence, quien }] = todas, todo = suma(todas.map((f) => f.importe)); if (todo <= 0) continue;
    // Con un abono de por medio, el banco cobra lo que queda.
    const g = todas.some((f) => f.importe < 0) ? [{ ...todas[0], importe: todo, neto: true }] : todas, nombre = (f) => (f.neto ? `${quien}, facturas menos abonos del ${corta(vence)}` : `${quien}, factura del ${corta(f.emision)}${g.filter((x) => x.emision === f.emision).length > 1 ? `, ···${f.numero.slice(-3)}` : ''}`);
    let faltan = g.filter((f) => !cobrado(f.importe, vence)); if (faltan.length === g.length && g.length > 1 && cobrado(todo, vence)) continue;
    faltan = faltan.filter((f) => !puesto(f.importe, vence, quien, nombre(f)));
    if (faltan.length === g.length && g.length > 1 && puesto(todo, vence, quien, `${quien}, ${g.length} facturas del ${corta(vence)}`)) continue;
    // Apuntado con su nombre y casi su día, pero con otro importe: es lo mismo, no se resta dos veces y no se elige (S22).
    const otro = faltan.length && pagos.find((q) => libre(q, vence) && q.importe != null && q.importe !== suma(faltan.map((f) => f.importe)) && !faltan.some((f) => f.importe === q.importe) && plano(q.texto).includes(plano(quien).split(' ').at(-1)));
    if (otro) { usado.add(otro); const i = suma(faltan.map((f) => f.importe)); avisos.push(`${otro.texto}: está puesto en ${euros(otro.importe)} y la factura dice ${euros(i)}. No elijo`); dudas.push(`Cuánto es ${otro.texto}`); delBanco(otro); continue; }
    const junto = faltan.length > 1 && pagos.find((q) => q.importe === suma(faltan.map((f) => f.importe)) && libre(q, vence)); let dicho = false;
    for (const f of faltan) {
      const pasa = (estado) => aparte.push({ texto: nombre(f), importe: f.importe, estado: `vencía el ${corta(vence)} y ${estado}: no está restada` });
      // De antes de lo que se sabe del banco no se dice nada. Si el banco ya llega más allá y no está, no se resta para siempre.
      if (vence < hoy && (!desde || desde > sumarDias(vence, -3)) && diasEntre(vence, hoy) > VER) continue;
      if (hasta && hasta >= sumarDias(vence, VER)) { if (diasEntre(vence, hoy) <= 60) pasa('no la veo cobrada en el banco'); continue; }
      // El saldo es de después del cobro y los movimientos no llegan: ese dinero ya no está en el saldo.
      if (saldo && saldo > sumarDias(vence, 4) && (!hasta || hasta < sumarDias(vence, 4))) { pasa(`el saldo del banco es del ${corta(saldo)}, así que la doy por cobrada`); continue; }
      const igual = pagos.find((q) => q.importe === f.importe && libre(q, vence)), otroCargo = parecido(f.importe, vence);
      if (igual ?? (!dicho && junto)) { const q = igual || junto; dicho = true; avisos.push(`${q.texto} y ${igual ? nombre(f) : `las ${faltan.length} facturas de ${quien} del ${corta(vence)}`} tienen el mismo importe y casi la misma fecha. No sé si son lo mismo. ${tarde(q, vence) ? 'Para esta saca solo resto la factura, porque lo apuntado es para después. Si son lo mismo, quita lo apuntado' : !q.vence && !q.pagado ? 'Solo resto la factura: al recibo le falta la fecha. Si es otra cosa, pónsela' : q.con === 'aparte' ? 'Solo resto la factura: lo otro va con otro dinero. Si son lo mismo, pon «Logista» en el nombre' : q.pagado ? 'La factura sigue restando. Si es lo que ya está pagado, pon «Logista» en el nombre' : 'Resto los dos. Solo si son lo mismo, pon «Logista» en el nombre de lo apuntado'}`); delBanco(q, true); }
      if (otroCargo) avisos.push(`${nombre(f)}: el ${corta(otroCargo.dia)} el banco cobró un recibo del mismo importe, pero no pone que sea de Logista. La sigo restando`);
      pagos.push({ texto: nombre(f), importe: f.importe, vence, con: 'cuenta', domiciliado: true });
    }
  }
  return { ...d, pagos, aparte, ...(avisos.length ? { avisos: [...(d.avisos ?? []), ...avisos], dudas: [...(d.dudas ?? []), ...dudas] } : {}) };
}

// Un pago pendiente que el banco ya ha cobrado resta dos veces: en el saldo y como pendiente. Por el importe y los días no se sabe si es ese, así que no se quita: se dice.
export function conCobrados(d, lecturas) {
  const hoy = dia(d.ahora), avisos = [], movs = [...apuntesDe(lecturas).values()].flatMap((xs) => xs.filter((x) => x.importe < 0 && x.dia <= hoy && !xs.some((y) => y.clase === 'devuelto' && y.importe === -x.importe && y.n > x.n)));
  for (const p of d.pagos ?? []) {
    if (p.pagado || p.domiciliado || !p.vence || !p.importe || p.con === 'aparte') continue;
    const i = movs.findIndex((x) => x.importe === -p.importe && x.dia >= sumarDias(dia(p.vence), -7) && x.dia <= sumarDias(dia(p.vence), VER)); if (i < 0) continue;
    const [x] = movs.splice(i, 1); avisos.push(`${p.texto} sigue pendiente, y el ${corta(x.dia)} salieron del banco ${euros(p.importe)}, lo mismo. Si es ese pago, hay que marcarlo como pagado: ahora puede restar dos veces`);
  }
  return avisos.length ? { ...d, avisos: [...(d.avisos ?? []), ...avisos] } : d;
}
