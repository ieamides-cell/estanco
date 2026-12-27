// Lo que toca hoy, cuánto hay que vender y el parte del día en frases. Sin pantalla: entran datos y salen textos.
// No hace otra cuenta: usa la de la saca tal como sale.
import { dia, corta, larga, euros, sumarDias, diasEntre } from './dinero.js';
import { juntar, loQueFalta } from './saca.js';
import { abiertoAntes, festivo } from './mano.js';
import { sacasDe, deHoy } from './calendario.js';
import { recienPagada } from './corte.js';
import { camino, cobraElBanco, losDelBanco } from './camino.js';

const semana = (f) => new Date(`${f}T12:00Z`).getUTCDay();

// `falta`: lo que dice `faltan` de los archivos, o nada si no toca. `ir`: a dónde lleva cada cosa.
export function tareas({ d, r, apuntes = [], falta = null, v, cal }) {
  const hoy = dia(d.ahora), T = d.ajustes.turnos, cerrados = d.ajustes.cerrado ?? [], xs = [];
  const pon = (texto, hecho, nota = '', ir = '') => xs.push({ texto, hecho, nota, ir });
  if (falta) {
    const n = falta.cuenta.length, m = falta.resto.length;
    pon(falta.recoge ? 'Recoger los archivos de la mañana' : 'Meter los archivos de la mañana', !n, n ? n === 1 ? 'Falta 1' : `Faltan ${n}` : m ? `Están los que cuentan. ${m === 1 ? 'Falta 1' : `Faltan ${m}`} para lo demás` : 'Están todos', 'archivos');
  }
  // Las cajas que ya se han cerrado: las del último día abierto y las de hoy. Lo que va dentro del recuento no se vuelve a pedir.
  const R = d.recuento, u = R?.ultima, diaR = dia(R?.tienda ?? R?.cuando ?? hoy), orden = (f, t) => `${f}|${T.findIndex((x) => x.nombre === t)}`, hechas = juntar(apuntes);
  // Igual que la cuenta (S10): manda lo que se contestó al contar; la hora, solo si no se sabe.
  const dentro = (f, t) => (u ? orden(f, t.nombre) <= orden(u.dia, u.turno) : R.sinAyer || R.cerrados != null ? f < (R.sinAyer ?? diaR) || (f === diaR && T.indexOf(t) < (R.cerrados ?? 0)) : `${f}T${t.cierra}` <= R.cuando);
  const abre = !cerrados.includes(semana(hoy)) && !festivo(hoy, v), dias = [abiertoAntes(hoy, cerrados, v), ...(abre ? [hoy] : [])];
  // Conservar los turnos antiguos aún sin caja en su enlace original.
  const antiguas = new Map();
  for (const x of r.sinCaja ?? []) {
    if (x.dia >= dias[0] || cerrados.includes(semana(x.dia)) || festivo(x.dia,v)) continue;
    if (!antiguas.has(x.dia)) antiguas.set(x.dia,new Set());
    antiguas.get(x.dia).add(x.turno);
  }
  for (const f of d.recuento ? [...antiguas.keys(),...dias] : []) for (const t of T) {
    if (antiguas.has(f) && !antiguas.get(f).has(t.nombre)) continue;
    if ((f === hoy && d.ahora.slice(11) < t.cierra) || dentro(f, t)) continue;
    const c = hechas.get(`${f}|${t.nombre}`), ya = (d.turnos ?? []).find((x) => x.dia === f && x.turno === t.nombre)?.estado === 'contada';
    pon(`Contar la caja ${f === hoy ? 'de hoy' : f === sumarDias(hoy, -1) ? 'de ayer' : `del ${larga(f)}`}, ${t.nombre}`, c ? c.importe !== null : ya, c && c.importe === null ? 'Hay dos importes distintos' : !c && !ya && t === T.at(-1) && ['12-24', '12-31'].includes(f.slice(5)) ? 'Si esa tarde no se abrió, pon 0' : '', `caja ${f}|${t.nombre}`);
  }
  for (const x of d.recogidas ?? []) if (dia(x.cuando) === hoy) pon(x.junta ? 'Recoger las máquinas' : `Recoger ${x.maquina}`, x.importe != null, x.importe != null && x.queda ? 'Solo una parte' : '', 'mueve');
  const banco = losDelBanco(d);
  for (const p of d.pagos ?? []) {
    if (p.variantes) { if (p.variantes.some((q) => q && (q.pagado ? dia(q.pagado) : q.vence && dia(q.vence)) <= hoy)) pon(`Aclarar el pago de ${p.texto}`, false, 'Hay dos datos distintos', 'pago'); continue; }
    if (p.pagado) { if (String(p.pagado).startsWith(hoy)) pon(`Pago de ${p.texto}`, true, 'Pagado hoy'); continue; }
    if (!p.vence || dia(p.vence) > hoy || p.domiciliado) continue; // lo domiciliado lo cobra el banco: no hay nada que hacer
    // Lo que cobra el banco no se manda pagar: se comprueba. Y si puede ser eso o no, se aclara antes de pagar.
    const cuando = dia(p.vence) < hoy ? `venció el ${corta(p.vence)}` : 'vence hoy', nota = [p.importe != null && euros(p.importe), cuando].filter(Boolean).join(', ');
    if (cobraElBanco(p) && !p.cargoDudoso) { pon(`Comprobar en el banco el cobro de ${p.texto}`, false, `${nota}. Lo cobra el banco: no lo pagues aparte`, 'pago'); continue; }
    if (banco.has(p)) { pon(`Aclarar si ${p.texto} lo cobra el banco`, false, `${nota}. Míralo antes de pagarlo: puede ser el mismo`, 'pago'); continue; }
    pon(`Pago de ${p.texto}`, false, [p.importe != null && euros(p.importe), dia(p.vence) < hoy ? `venció el ${corta(p.vence)}` : 'vence hoy'].filter(Boolean).join(', '), 'pago');
  }
  const lecturas = cal?.lecturas ?? [], sacas = sacasDe(lecturas);
  if (sacas.some((s) => s.pedido === hoy)) pon('Hacer el pedido de la saca', lecturas.some((l) => l.tipo === 'pedido' && dia(l.cuando) === hoy), 'Toca hoy, según el calendario de Logista');
  if (sacas.some((s) => s.entrega === hoy) && d.saca?.pago !== hoy && !(d.pagada && dia(d.pagada) === hoy)) pon('Apuntar la saca', false, 'Hoy llega, y no está puesto cuánto hay que pagar', 'saca');
  const sinCorte = r.incompleta.some((t) => t.startsWith('El corte cero'));
  if (d.revisarCorte) pon('Revisar las horas del pago y del corte cero', false, d.revisarCorte, 'corte');
  else if (sinCorte) pon(`Hacer el corte cero de la saca pagada el ${corta(d.pagada)}`, false, 'Contar lo que ha quedado', 'corte');
  else if (d.saca && d.saca.pago <= hoy) {
    // El arqueo de antes de pagar es el que dice cuánto hay que pedir.
    pon('Contar el dinero antes de pagar', Boolean(d.recuento && !d.recuento.pagada && dia(d.recuento.cuando) === hoy), 'Te digo cuánto falta y con qué billetes pagar', 'arqueo');
    pon('Pagar la saca y hacer el corte cero', false, d.saca.pago < hoy ? `Era para el ${larga(d.saca.pago)}` : 'Es hoy', 'corte');
  }
  else if (d.pagada && dia(d.pagada) === hoy) pon('Pagar la saca y hacer el corte cero', true, `Pagada a las ${d.pagada.slice(11)}`);
  return xs;
}

// Lo de mañana, para verlo la noche de antes. `propio` es lo que no dice el calendario: recogidas y pagos.
export function manana({ d, cal = null }) {
  const m = sumarDias(dia(d.ahora), 1), propio = [], M = (s) => s[0].toUpperCase() + s.slice(1), paga = d.saca?.pago === m;
  for (const x of d.recogidas ?? []) if (dia(x.cuando) === m && x.importe == null) propio.push(`Recoger ${x.maquina}`);
  for (const p of d.pagos ?? []) if (!p.variantes && !p.pagado && p.vence && dia(p.vence) === m) propio.push(`${p.domiciliado || (p.cargo && !p.cargoDudoso) ? 'El banco cobra' : 'Vence'} ${p.texto}${p.importe != null ? `, ${euros(p.importe)}` : ''}`);
  const suyo = cal ? deHoy(cal).filter((t) => t.startsWith('Mañana ')).map((t) => M(t.slice(7).replace(/\.$/, ''))).filter((t) => !paga || t !== 'Llega la saca') : [];
  return { propio, todo: [...(paga ? ['Se paga la saca'] : []), ...propio, ...suyo] };
}

// Cuánto hay que vender en la tienda para que la saca salga justa. Reparte lo que hace falta como reparte los días la previsión:
// así un sábado pide más que un martes y un día cerrado no pide nada. null si no se sabe o no queda nada por vender.
export function ritmo(d, r) {
  // El saldo aún contiene la estimación de la caja que falta. No se
  // puede repartir esa cantidad como si fuera una venta posible de hoy.
  if (!d.saca || r.incompleta.length || r.sinCaja?.some(x=>x.dia<dia(d.ahora))) return null;
  const van = r.lineas.filter((l) => l.grupo === 'espera').flatMap((l) => l.partes ?? []).filter((p) => !p.maquina && p.normal > 0);
  const previsto = van.reduce((s, p) => s + p.normal, 0); if (!previsto) return null;
  const hace = Math.max(0, previsto + r.normal), de = (f) => van.filter((p) => p.dia === f).reduce((s, p) => s + p.normal, 0), hoy = de(dia(d.ahora));
  const arriba = (x) => Math.ceil((hace * x) / previsto / 100) * 100; // en euros enteros, sin quedarse corto
  // Un pago de antes de la saca se cobra antes de vender ese día: lo que haga falta para él hay que venderlo en los días de antes, aunque para la saca baste con menos.
  let antes = null, falta = null;
  for (const x of camino(d, r)?.filas ?? []) {
    if (x.saca || !(x.tSale.normal > 0)) continue;
    const son = van.filter((p) => p.dia < x.dia), prev = son.reduce((s, p) => s + p.normal, 0), hay = prev - x.pronto.normal; if (hay <= 0) continue;
    if (!prev) { falta ??= { dia: x.dia, importe: hay }; continue; }
    if (hay / prev > Math.max(hace / previsto, antes ? antes.hace / antes.previsto : 0)) { const h = son.filter((p) => p.dia === dia(d.ahora)).reduce((s, p) => s + p.normal, 0); antes = { dia: x.dia, hace: hay, previsto: prev, dias: new Set(son.map((p) => p.dia)).size, hoy: h ? { meta: Math.ceil((hay * h) / prev / 100) * 100, previsto: h } : null, mas: Math.round((hay / prev - 1) * 100) }; }
  }
  return { ...(antes ? { antes } : {}), ...(falta ? { falta } : {}), hace, previsto, dias: new Set(van.map((p) => p.dia)).size, hoy: hoy ? { meta: arriba(hoy), previsto: hoy } : null, mas: Math.round((hace / previsto - 1) * 100) };
}
const redondo = (c) => euros(c).replace(/,00 €$/, '\u00a0€');
export function diceRitmo(q, d, r) {
  if (!q) {
    const antigua = d?.saca && r?.sinCaja?.find(x=>x.dia<dia(d.ahora));
    return antigua ? 'La meta de ventas queda pendiente de la caja del ' + corta(antigua.dia) : '';
  }
  const sin = q.falta ? `Para los pagos del ${corta(q.falta.dia)} faltan ${euros(q.falta.importe)} antes de vender. ` : '';
  if (q.antes) return `${sin}${frase(q.antes, `llegar a los pagos del ${corta(q.antes.dia)}, que son antes de la saca`)}${q.antes.hoy && q.antes.dias > 1 ? `. Es la parte de hoy: ${q.antes.dias === 2 ? 'queda 1 día más' : `quedan ${q.antes.dias - 1} días más`} de venta hasta entonces` : ''}`;
  return sin + (q.hace ? frase(q, 'llegar') : 'Con lo que hay, la saca está cubierta sin vender nada más');
}
function frase(q, para) {
  const vas = para === 'llegar' ? 'vas bien' : `llegas${para.slice(6)}`;
  if (q.hoy) return q.mas > 0 ? `Para ${para}, hoy hay que vender ${redondo(q.hoy.meta)} en la tienda. Se esperan ${redondo(Math.round(q.hoy.previsto / 100) * 100)}` : `Vendiendo hoy ${redondo(q.hoy.meta)} en la tienda, ${vas}. Se esperan ${redondo(Math.round(q.hoy.previsto / 100) * 100)}`;
  const en = q.dias === 1 ? 'el día que queda' : `los ${q.dias} días que quedan`;
  return q.mas > 0 ? `Para ${para}, la tienda tiene que vender un ${q.mas} % más de lo previsto en ${en}` : q.mas < 0 ? `Vendiendo un ${-q.mas} % menos de lo previsto en ${en}, ${para === 'llegar' ? 'aún se llega' : vas}` : `${para === 'llegar' ? '' : `Para ${para}: `}Hay que vender justo lo previsto en ${en}`;
}

// El parte del día, en frases cortas: para leerlo, oírlo o mandarlo. `justo`: el día más justo, de `camino`.
export function parte({ d, r, xs = [], justo = null, cal = null, motor = null }) {
  const hoy = dia(d.ahora), t = [`Hoy es ${larga(hoy)}.`], cuanto = (n) => (n >= 0 ? `faltan ${euros(n)}` : `sobran ${euros(-n)}`), M = (s) => s[0].toUpperCase() + s.slice(1);
  if (d.saca) { const n = diasEntre(hoy, d.saca.pago); t.push(n === 0 ? 'Hoy se paga la saca.' : n === 1 ? 'Mañana se paga la saca.' : n > 1 ? `La saca se paga el ${larga(d.saca.pago)}, dentro de ${n} días.` : `La saca era para el ${larga(d.saca.pago)}.`); }
  const luego = manana({ d }).propio.map((x) => x.replace(/, [^,]*,\d\d €$/, '')), paraLuego = () => { if (luego.length) t.push(`Para mañana: ${luego.map((x) => x[0].toLowerCase() + x.slice(1)).join('; ')}.`); };
  const ya = cal?.v ? recienPagada(d, cal.v) : null; if (ya) t.push('La saca está pagada y el corte cero, hecho. Lo que entre desde ahora es para la siguiente.');
  if (r.incompleta.length) { t.push(`Todavía no se puede decir cuánto falta. No se sabe: ${loQueFalta(r.incompleta)}.`); paraLuego(); }
  else {
    t.push(`${M(cuanto(r.normal))}${r.poco !== r.normal ? `, y si se vende poco, ${cuanto(r.poco)}` : ''}.`);
    const q = diceRitmo(ritmo(d, r),d,r); if (q) t.push(`${q}.`);
    paraLuego();
    if (justo) t.push(`El día más justo es el ${larga(justo.dia)}, con ${euros(justo.importe)}.`);
  }
  if (motor) t.push(motor);
  if (cal) t.push(...deHoy(cal));
  const quedan = xs.filter((x) => !x.hecho);
  if (xs.length) t.push(quedan.length ? `${quedan.length === 1 ? 'Queda una cosa' : `Quedan ${quedan.length} cosas`} por hacer: ${quedan.map((x) => x.texto[0].toLowerCase() + x.texto.slice(1)).join('; ')}.` : 'Está todo hecho por hoy.');
  if (r.avisos.length) t.push(r.avisos.length === 1 ? 'Hay un aviso en la pantalla.' : `Hay ${r.avisos.length} avisos en la pantalla.`);
  return t;
}
