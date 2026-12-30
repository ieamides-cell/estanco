// Dónde está el dinero, sitio por sitio, y si al contar está todo. Sin pantalla.
// Sale de las mismas líneas de la cuenta: la suma de los sitios es siempre el «Hay» de la saca.
import { dia, corta, euros, sumarDias } from './dinero.js';
import { lista, pagadas } from './mano.js';

export const EN = { casa: 'En casa', estanco: 'En el estanco' };
const el = (t) => `${corta(t)} a las ${t.slice(11, 16)}`;

// Dinero llevado de un sitio a otro. No cambia cuánto hay.
export const LLEVA = { aCasa: ['Traído del estanco', 'Llevado a casa'], aEstanco: ['Llevado al estanco', 'Traído de casa'] };

// `hasta`: solo lo ocurrido hasta ese momento. `lleva`: qué cajas cuentan.
export function porSitios(d, r, { hasta = '9', lleva = () => true } = {}) {
  const rec = d.recuento; if (!rec || rec.importe == null) return null;
  const motivo = r.dudaMinuto || r.incompleta?.find(t=>t.startsWith('Confirmar la tarde del')) || d.dudas?.find(t=>t.startsWith('Recuento en horario de caja')) || (rec.abierta && 'Repetir el recuento al cerrar');
  if (motivo) return {total:null, sitios:[{id:'junto',texto:'Saldo por comprobar',importe:null,de:[{texto:motivo,importe:null}]}]};
  const S = rec.porSitio ?? (rec.sitios ? { casa: { importe: rec.sitios.casa, cuando: rec.cuando }, estanco: { importe: rec.importe - rec.sitios.casa, cuando: rec.cuando } } : null);
  const sitios = new Map(), pon = (id, texto, que, importe) => { if (!sitios.has(id)) sitios.set(id, { id, texto, de: [] }); sitios.get(id).de.push({ texto: que, importe }); };
  if (S) for (const k of ['casa', 'estanco']) pon(k, EN[k], `${rec.excel ? `Según el ${d.conLibro ? 'libro' : 'Excel'}` : 'Contado'} el ${el(S[k].cuando)}`, S[k].importe);
  else pon('junto', 'En efectivo, sin repartir por sitios', `Contado el ${el(rec.cuando)}`, rec.importe);
  const tienda = S ? ['estanco', EN.estanco] : ['junto', ''], casa = S ? ['casa', EN.casa] : ['junto', ''], suelto = S ? ['sin', 'Sin decir en qué sitio'] : ['junto', ''];
  if (S) for (const m of d.movidos ?? []) {
    if (m.cuando > hasta) continue;
    const i = m.que === 'aCasa' ? m.importe : -m.importe, [c, e] = LLEVA[m.que];
    if (m.cuando > S.casa.cuando) pon('casa', EN.casa, `${c} el ${corta(m.cuando)}`, i);
    if (m.cuando > S.estanco.cuando) pon('estanco', EN.estanco, `${e} el ${corta(m.cuando)}`, -i);
  }
  const bancos = r.lineas.filter((l) => l.grupo === 'hay' && l.banco), deBanco = (l) => (l.banco ? [`banco ${l.texto}`, l.texto] : bancos.length === 1 ? [`banco ${bancos[0].texto}`, bancos[0].texto] : ['bancos', 'En los bancos, sin decir en cuál']);
  for (const l of r.lineas.filter((x) => x.grupo === 'hay')) {
    if (l.cuando > hasta || l.sitio === 'recuento' || (l.caja && !lleva(l.caja))) continue;
    if (l.sitio === 'queda') { if (l.normal !== 0) pon(...tienda, 'Menos el cambio que no se toca', l.normal); } else if (l.sitio === 'maquina') for (const p of l.partes) pon(`maquina ${p.maquina}`, p.junto ? p.maquina : `Dentro de ${p.maquina}`, p.estado, p.normal);
    else if (l.sitio === 'banco') pon(...deBanco(l), l.banco ? l.estado : l.texto, l.normal);
    else pon(...(l.sitio === 'estanco' || l.sitio === 'casa' ? (l.sitio === 'casa' ? casa : tienda) : suelto), l.texto, l.normal);
  }
  const xs = [...sitios.values()].map((s) => ({ ...s, importe: s.de.some((x) => x.importe == null) ? null : s.de.reduce((q, x) => q + x.importe, 0) }));
  const sinCorte = d.revisarCorte || r.incompleta?.some(t=>t.startsWith('El corte cero'));
  return { sitios: xs, total: sinCorte || xs.some((s) => s.importe === null) ? null : xs.reduce((q, s) => q + s.importe, 0) };
}

// «Se supone que tienes que tener tanto»: lo que tiene que haber en cada sitio al contar, y si no se puede saber, por qué.
// `x`: cuándo se cuenta y qué cajas, qué ventas del turno abierto y qué recogidas están dentro.
export function esperado(d, r, x) {
  if (d.dudas?.length) return [{id:'junto',texto:'Saldo por comprobar',debia:null,porque:d.dudas[0]}];
  const R = d.recuento, corte = R?.hasta ?? R?.cuando; if (!R || R.importe == null || !x.cuando || x.cuando <= corte) return [];
  const T = d.ajustes.turnos, f = dia(x.cuando), orden = (t) => T.findIndex((y) => y.nombre === t), T0 = d.saca?.pago; let porque = '';
  const no = (t) => { porque ||= t; };
  // Las mismas cajas que se ha dicho que están dentro.
  const lleva = ({ dia: g, turno }) => {
    if (x.sinAyer) return g < x.sinAyer;
    if (g !== f) return g < f; if (turno) return orden(turno) < x.cerrados;
    if (x.cerrados > 0 && x.cerrados < T.length) no(`el cierre del ${corta(g)} es de todo el día`); return x.cerrados >= T.length;
  };
  for (const c of r.sinCaja) if (lleva(c) && !d.ajustes.cerrado.includes(new Date(`${c.dia}T12:00`).getDay())) no(`falta la caja del ${corta(c.dia)}, ${c.turno}`);
  const cojo = r.incompleta.find((t) => /^(Caja|Efectivo) del |^Cuánto marcaba/.test(t)); if (cojo) no(`falta: ${cojo.charAt(0).toLowerCase()}${cojo.slice(1)}`);
  if (!d.cambio) no('falta decir cuánto es el cambio que no se toca');
  // Las cajas del día del pago en adelante no entran en esta cuenta (S5).
  if (T0 && f >= T0 && !x.sinAyer && (x.cerrados > 0 || x.abierta)) no('las ventas del día del pago son para la saca siguiente');
  let abierto = 0;
  if (x.abierta) { if (x.vendido == null) no('falta poner lo que marca Strator'); abierto = (x.vendido ?? 0) - (R.abierta && dia(R.tienda ?? R.cuando) === f && R.cerrados === x.cerrados ? R.vendido ?? 0 : 0); }
  const p = porSitios(d, r, { hasta: x.cuando, lleva }), de = (k) => p.sitios.find((s) => s.id === k), sin = de('sin');
  const aparte = (d.recogidas ?? []).some((y) => x.maquinas?.[y.maquina] === 'no' && y.importe != null && y.cuando <= x.cuando && y.cuando > corte) ? 'hay una recogida que no está en lo contado' : '';
  const fila = (id, texto, debia, motivo) => ({ id, texto, debia: motivo || debia == null ? null : debia, ...(motivo || debia == null ? { porque: motivo || 'falta un dato' } : {}) });
  if (!de('casa') || sin) { const xs = p.sitios.filter((s) => ['casa', 'estanco', 'junto', 'sin'].includes(s.id)); return [fila('junto', 'En efectivo, en total', xs.some((s) => s.importe === null) ? null : xs.reduce((q, s) => q + s.importe, 0) + abierto, porque || aparte)]; }
  return [fila('casa', EN.casa, de('casa').importe, aparte), fila('estanco', 'En el estanco, sin el cambio que no se toca', de('estanco').importe === null ? null : de('estanco').importe + abierto, porque)];
}
// Si el recuento de antes venía de un Excel sin el cambio, lo que se compara va sin el cambio contado. Se guarda: al corregir, la cuenta ya no parte de aquel.
const sinCambio = (d) => (d.cambio?.fuera ? { fuera: true } : {});
// Y contra lo contado. Lo que no se sabe no se compara. `x` es lo que se va a guardar.
export function cuadra(d, r, x) {
  if (!x.sitios) return [];
  const cambio = d.cambio?.fuera ? x.sitios.queda : d.cambio?.importe ?? 0, tienda = x.importe - x.sitios.casa - cambio, hay = { casa: x.sitios.casa, estanco: tienda, junto: x.sitios.casa + tienda };
  return esperado(d, r, x).filter((q) => q.debia !== null).map((q) => ({ texto: q.id === 'junto' ? 'En total' : EN[q.id], debia: q.debia, habia: hay[q.id], ...sinCambio(d) }));
}
// Después de pagar: lo que tiene que quedar entre efectivo y bancos. Lo de dentro de las máquinas no entra: siguen vendiendo.
export function trasPagar(d, r, x) {
  const R = d.recuento, no = (porque) => ({ debia: null, porque }); if (!R || !d.saca || x.saca !== d.saca.pago || !x.cuando || x.cuando <= (R.hasta ?? R.cuando)) return null;
  const pagar = r.lineas.filter((l) => l.grupo === 'pagar'); if (!pagar.length || pagar.some((l) => l.normal == null)) return no('falta el importe de la saca');
  if (!d.cambio) return no('falta decir cuánto es el cambio que no se toca');
  if (r.sinCaja.length) return no(`falta la caja del ${corta(r.sinCaja[0].dia)}, ${r.sinCaja[0].turno}`);
  if (dia(x.cuando) > x.saca || x.cerrados > 0) return no('ya hay cajas de después de pagar');
  if (x.abierta && x.vendido == null) return no('falta poner lo que marca Strator');
  const xs = porSitios(d, r, { hasta: x.cuando })?.sitios.filter((s) => !s.id.startsWith('maquina ')) ?? []; if (!xs.length || xs.some((s) => s.importe === null)) return no('falta algún dato de antes de pagar');
  return { debia: xs.reduce((q, s) => q + s.importe, 0) - r.total('pagar', 'normal') + (x.abierta ? x.vendido : 0) };
}
export function cuadraTrasPagar(d, r, x) {
  const e = trasPagar(d, r, x); if (!e || e.debia === null || (x.bancos ?? []).some((b) => b.importe == null) || (d.bancos?.length && !x.bancos?.length)) return [];
  return [{ texto: 'Entre efectivo y bancos', debia: e.debia, habia: x.importe - (d.cambio.fuera ? x.sitios.queda : d.cambio.importe) + (x.bancos ?? []).reduce((q, b) => q + b.importe, 0), ...sinCambio(d) }];
}
// Al corregir uno ya guardado: lo que tenía que haber no cambia, lo que había sí. Si se cambia la hora, las cajas o las
// recogidas que lleva dentro, lo de antes ya no sirve para comparar y no se dice nada: un dato que falta no se inventa.
export function recuadra(antes, x) {
  if (!antes.cuadra?.length || !antes.sitios || !x.sitios) return [];
  const llave = (y) => JSON.stringify([y.cuando, y.cerrados, Boolean(y.abierta), y.sinAyer ?? null, y.saca ?? null, y.pagada ?? null, respuestasDe(y), y.abierta ? y.vendido == null : null]);
  if (llave(antes) !== llave(x) || (x.pagada && (x.bancos ?? []).some((b) => b.importe == null))) return [];
  const fuera = antes.cuadra.some((c) => c.fuera), casa = (y) => y.sitios.casa, tienda = (y) => y.importe - casa(y) - (fuera ? y.sitios.queda : 0), todo = (y) => casa(y) + tienda(y) + (y.pagada ? (y.bancos ?? []).reduce((q, b) => q + (b.importe ?? 0), 0) : 0), mas = x.abierta && x.vendido != null ? x.vendido - antes.vendido : 0;
  return antes.cuadra.map((c) => { const de = c.texto === EN.casa ? casa : c.texto === EN.estanco ? tienda : todo; return { ...c, debia: c.debia + (de === casa ? 0 : mas), habia: c.habia + de(x) - de(antes) }; });
}
// Con qué arqueo o corte se comparó, y qué decía entonces: si luego se corrige o se quita aquel, esta comparación también cambia.
// La comparación solo vale para las mismas recogidas. Se conserva el formato de las fotos antiguas.
const respuestasDe = (y) => y.clavesRecogida ? [Object.entries(y.maquinas ?? {}).sort(), Object.entries(y.clavesRecogida).sort()] : Object.entries(y.maquinas ?? {}).sort();
const foto = (clave, y, pagada) => ({ clave, casa: y.sitios.casa, resto: y.importe - y.sitios.casa, como: JSON.stringify([y.cuando, y.cerrados, Boolean(y.abierta), y.sinAyer ?? null, y.vendido ?? null, respuestasDe(y), y.pagada ?? null, pagada ? (y.bancos ?? []).map((b) => [b.texto, b.importe]) : null]) });
export function baseDe(v, R, pagada) {
  const x = R && [...lista(v, 'recuento'), ...lista(v, 'corte')].find((y) => !y.varios && y.datos.sitios && y.datos.cuando === R.cuando && y.datos.importe === R.importe);
  return x ? { base: foto(x.clave, x.datos, pagada) } : {};
}
// Lo que tenía que haber se mueve lo mismo que se haya corregido el de antes. Si se quitó, o se cambió su hora o sus cajas, ya no se sabe.
function rehecha(x, v) {
  const b = v.get(x.base.clave), y = b?.distintos.length === 1 ? b.distintos[0].datos : null, { cuadra: c, base, ...resto } = x; if (!y?.sitios) return resto;
  const n = foto(base.clave, y, x.pagada); if (n.como !== base.como) return resto;
  const casa = n.casa - base.casa, otro = n.resto - base.resto; if (!casa && !otro) return x;
  return { ...resto, base: n, cuadra: c.map((q) => ({ ...q, debia: q.debia + (q.texto === EN.casa ? casa : q.texto === EN.estanco ? otro : casa + otro) })) };
}
export const conBases = (v) => new Map([...v].map(([k, x]) => [k, /^(recuento|corte)\|/.test(k) && x.distintos.some((m) => m.datos?.base && m.datos.cuadra) ? { ...x, distintos: x.distintos.map((m) => (m.datos?.base && m.datos.cuadra ? { ...m, datos: rehecha(m.datos, v) } : m)) } : x]));
export const diceCuadra = (c) => { const n = c.habia - c.debia; return !n ? `${c.texto} está justo: ${euros(c.habia)}` : `${c.texto} ${n < 0 ? 'faltan' : 'sobran'} ${euros(Math.abs(n))}: tenía que haber ${euros(c.debia)} y hay ${euros(c.habia)}`; };

// Los billetes y monedas de todos los sitios juntos, y los montones contados sin decir de qué son.
export function juntarPiezas(cuenta) {
  const n = new Map(); let montones = 0, cuantos = 0;
  for (const c of Object.values(cuenta ?? {})) { for (const [p, q] of Object.entries(c.piezas ?? {})) n.set(+p, (n.get(+p) ?? 0) + q); for (const m of c.montones ?? []) { montones += m; cuantos += 1; } }
  return { piezas: [...n].sort((a, b) => b[0] - a[0]).map(([pieza, cuantas]) => ({ pieza, cuantas, suma: pieza * cuantas })), montones, cuantos };
}
export const nombrePieza = (c) => (c < 100 ? `${c} cént.` : `${c / 100} €`);

// Los arqueos de cada ciclo, en orden. El ciclo empieza al pagar una saca: el primero es el de después de pagar y el último, el de antes de pagar la siguiente.
export function arqueos(v, pago) {
  const xs = [...lista(v, 'recuento').map((x) => ({ ...x, tipo: 'recuento' })), ...lista(v, 'corte').map((x) => ({ ...x, tipo: 'corte' }))].sort((a, b) => a.datos.cuando.localeCompare(b.datos.cuando)); let num = 0, ciclo = 0;
  for (const x of xs) { if (x.tipo === 'corte') { num = 0; ciclo += 1; } num += 1; x.num = num; x.ciclo = ciclo; x.nombre = `Arqueo ${num}`; if (x.tipo === 'corte') x.nombre += x.datos.saca ? `, después de pagar la saca del ${corta(x.datos.saca)}` : ', después de pagar la saca'; }
  for (const [saca, cuando] of [...pagadas(v), ...(pago ? [[pago, `${pago}T99`]] : [])]) {
    const x = xs.filter((y) => y.tipo === 'recuento' && y.datos.cuando <= cuando).at(-1);
    if (x && !xs.some((y) => y.tipo === 'corte' && y.datos.cuando > x.datos.cuando && y.datos.pagada < cuando) && dia(x.datos.cuando) >= sumarDias(saca, -1)) x.nombre += `, antes de pagar la saca del ${corta(saca)}`;
  }
  return xs;
}

// La cuenta de siempre: lo que hay de verdad, más lo que se espera vender, contra lo que hay que pagar.
export function cuentaFinal(d, r) {
  if (!d.saca || r.incompleta.length) return null;
  const s = r.total; return { pago: r.pago, total: s('pagar', 'normal'), antes: s('antes', 'normal'), hay: s('hay', 'normal'), espera: s('espera', 'normal'), espera2: s('espera', 'poco'), normal: r.normal, poco: r.poco };
}
export const dicePedir = (n) => (n > 0 ? `Hay que pedir ${euros(n)}` : n < 0 ? `Sobran ${euros(-n)}` : 'Está justo');
