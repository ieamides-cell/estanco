// Los gastos del estanco y lo de casa, mes a mes, desde el 1 de enero de 2027. Salen del libro, que lo lleva el ARQUITECTO CONTABLE con el recibo delante.
// Aquí no se decide qué admite Hacienda, y nada de esto cambia la cuenta de la saca: solo se junta, se suma y se dice qué falta por apuntar.
import { euros, corta, dia, sumarDias, diasEntre } from './dinero.js';
import { vigentes, claseDe } from './archivos.js';
import { plano } from './leer.js';
import { actualDe, filasEfectivas } from './actuales.js';
import { apuntesDe, nombreBanco } from './movimientos.js';
import { el, boton } from './apuntar.js';

export const DESDE = '2027-01-01';
const suma = (xs) => xs.reduce((s, x) => s + x, 0), cerca = (a, b, antes, luego = antes) => a >= sumarDias(b, -antes) && a <= sumarDias(b, luego);
// Un pago ya hecho puede ser además un gasto o cosa de casa: es una sola línea y cuenta en los dos sitios.
const deQuien = (f) => { const k = f.clave === 'pago' ? (f.estado === 'pagado' ? f.caso : '') : f.clave; return k === 'gasto' ? 'estanco' : k === 'casa' ? 'casa' : null; };

// Dos o tres líneas que juntas suman un cargo: lo que el banco cobra de una vez y es parte del estanco y parte de casa.
const juntan = (xs, total, n = 3) => { for (const [i, x] of xs.entries()) { if (n < 3 && x.importe === total) return [x]; const r = n > 1 && x.importe < total && juntan(xs.slice(i + 1), total - x.importe, n - 1); if (r) return [x, ...r]; } return null; };

// `movs`: los movimientos de la caja con lo que se haya dicho de ellos en la aplicación.
export function gastos(lecturas, { desde = DESDE, movs = [], ahora = null } = {}) {
  const bruto=actualDe(lecturas)?.datos;
  const datos=bruto?.libro&&ahora?filasEfectivas(bruto,ahora):bruto;
  const filas = (datos?.libro ? datos.filas : []).filter((f) => f.dia && f.importe != null && (!ahora || f.dia+'T'+(f.hora??'00:00')<=ahora)), ls = [...vigentes(lecturas).values()], bancos = [...apuntesDe(lecturas)], hechos = [], dudosos = [];
  for (const f of filas) {
    const de = deQuien(f); if (!de || f.dia < desde || f.caso === 'no es gasto') continue;
    const x = { dia: f.dia, de, texto: f.texto, importe: f.caso === 'devuelto' ? -f.importe : f.importe, genero: f.caso === 'genero', nota: 'libro' }; if (f.estado === 'por confirmar') dudosos.push(x); else hechos.push(x);
  }
  // Esto lo dicen los propios archivos y no hace falta apuntarlo: lo que cobra el banco por las tarjetas y el alquiler del programa de la tienda.
  for (const [c, xs] of bancos) for (const x of xs) if (x.clase === 'comision' && x.dia >= desde) hechos.push({ dia: x.dia, de: 'estanco', texto: 'Comisiones de la tarjeta', importe: -x.importe, nota: `banco ···${c}` });
  // Si alguien ha apuntado el alquiler a mano, cada línea quita una factura, no dos.
  const facturas = ls.filter((l) => l.tipo === 'factura' && l.datos.quien === 'Logista Strator').map((l) => l.datos).sort((a, b) => a.emision.localeCompare(b.emision)), aMano = new Set();
  for (const f of facturas) {
    const y = filas.find((q) => !aMano.has(q) && deQuien(q) === 'estanco' && ['', 'gasto'].includes(q.caso) && q.importe === f.importe && cerca(q.dia, f.emision, 5, 50)); if (y) aMano.add(y);
    else if (f.emision >= desde) hechos.push({ dia: f.emision, de: 'estanco', texto: 'Alquiler del programa Strator', importe: f.importe, nota: 'factura' });
  }

  // Lo que ha salido del banco o de la caja y nadie ha dicho qué es. Cada línea del libro explica un movimiento, no dos, y solo del sitio que dice.
  const usado = new Set(), explica = (q) => (['gasto', 'casa'].includes(q.clave) ? !['devuelto', 'genero'].includes(q.caso) : ['pago', 'prestamo'].includes(q.clave) && q.estado === 'pagado');
  const deAhi = (q, c) => { const p = plano(q.donde ?? ''); return !p || (c ? /^banco\b/.test(p) && (!/\d{4}/.test(p) || p.includes(c)) : ['estanco', 'tienda'].includes(p)); }, lejos = (q, f) => Math.abs(diasEntre(q.dia, f));
  const libres = (x) => filas.filter((q) => !usado.has(q) && explica(q) && (x.clase !== 'recibo' || q.dia >= desde) && deAhi(q, x.cuenta) && lejos(q, x.dia) <= 5).sort((a, b) => lejos(a, x.dia) - lejos(b, x.dia)), usa = (x, ys) => { if (ys?.length) { x.ys = ys; for (const y of ys) usado.add(y); } };
  // Solo se cotejan transferencias entre cuentas. Un Bizum puede ser una venta independiente.
  const entra = bancos.flatMap(([c, xs]) => xs.filter((x) => x.importe > 0 && x.clase === 'transferencia').map((x) => ({ ...x, c })));
  const propio = (x) => {
    const y = x.clase === 'transferencia' && entra.find((q) => !q.ya && q.c !== x.cuenta && q.importe === x.importe && cerca(q.dia, x.dia, 0, 3));
    if (y) y.ya = true;
    return Boolean(y);
  };
  const salen = [], sin = [];
  for (const [c, xs] of bancos) for (const x of xs) {
    // Lo que cobra Logista es género, menos el alquiler de Strator. Si llega un cargo de ese importe sin su factura, se dice.
    const alquiler = x.clase === 'logista' && facturas.some((f) => f.importe === -x.importe);
    if (x.dia < desde || x.importe >= 0 || (x.clase === 'logista' && !alquiler) || ['comision', 'sacado'].includes(x.clase) || facturas.some((f) => f.importe === -x.importe && cerca(x.dia, f.vence, 3, 15))) continue;
    salen.push({ dia: x.dia, importe: -x.importe, texto: alquiler ? 'Parece el alquiler de Strator: falta su factura' : nombreBanco(x.clase, x.importe), nota: `banco ···${c}`, cuenta: c, n: x.n, clase: x.clase });
  }
  // El cierre ya descuenta estas salidas. Solo se pide identificarlas, una vez por turno.
  const diarios = new Map(ls.filter(l => l.tipo === 'diario').map(l => [l.datos.desde, l.datos.fondos]));
  const manuales = new Map(movs.filter(m => m.aMano && m.clave).map(m => [m.clave, m.clase]));
  const deCaja = (turno, fondos, sinDiario) => {
    const veces = new Map();
    for (const m of fondos) {
      if (m.importe >= 0 || dia(m.cuando) < desde) continue;
      const n = (veces.get(m.importe) ?? 0) + 1;
      veces.set(m.importe, n);
      const clase = manuales.get(`salida|${turno}|${m.importe}|${n}`) ??
        movs.find(q => q.aMano && !q.clave && q.cuando === m.cuando && q.importe === m.importe)?.clase ?? claseDe(m.concepto);
      if (['guardado', 'cambio', 'bizum'].includes(clase)) continue;
      salen.push({ dia: dia(m.cuando), importe: -m.importe, texto: m.concepto || m.etiqueta || 'Salida de la caja', nota: 'caja',
        ...(sinDiario ? { aviso: 'figura en el cierre y falta el detalle del diario' } : {}) });
    }
  };
  for (const [turno, fondos] of diarios) deCaja(turno, fondos, false);
  for (const { datos: c } of ls.filter(l => l.tipo === 'cierre')) {
    if (diarios.get(c.desde)?.some(m => m.importe < 0)) continue;
    const fondos = c.otros.filter(o => o.texto !== 'Fondo de caja' && o.importe < 0)
      .map(o => ({ cuando: c.hasta, concepto: o.texto || '', importe: o.importe }));
    deCaja(c.desde, fondos, true);
  }
  // El banco puede devolver un recibo semanas después. Si hay varios candidatos,
  // queda por identificar la devolución y se mantienen visibles los cargos.
  const recibos = Map.groupBy(salen.filter(x => x.clase === 'recibo'), x => x.cuenta + '|' + x.importe);
  // Solo para contrastar devoluciones. Los movimientos anteriores al libro
  // no pasan a ser gastos de este ejercicio por tener el mismo importe.
  const previos = bancos.flatMap(([cuenta,xs]) => xs.filter(x => x.dia < desde && x.clase === 'recibo' && x.importe < 0)
    .map(x => ({ ...x, cuenta, importe:-x.importe })));
  const pendientesDeCargo = [], quitados = new Set();
  const fechaCargo = f => corta(f) + '/' + f.slice(0,4);
  // Reservar primero las coincidencias exactas para que una duda posterior no
  // se lleve el apunte de otro recibo. Una fecha aproximada no basta.
  const abonos = bancos.flatMap(([c,xs]) => xs.filter(v => v.clase === 'devuelto' && v.importe > 0 && v.dia >= desde)
    .map(v => ({c,v})));
  const anotaciones = filas.filter(q => q.dia >= desde && ['gasto','casa'].includes(q.clave) && q.caso === 'devuelto');
  const asignada = new Map();
  const compatible = (q,c,v) => deAhi(q,c) && q.importe === v.importe;
  for (const q of [...anotaciones].sort((a,b) => Number(!!b.donde)-Number(!!a.donde))) {
    if (q.estado === 'por confirmar') continue;
    const opciones = abonos.filter(({c,v}) => !asignada.has(v) && compatible(q,c,v) && q.dia === v.dia);
    if (!opciones.length || new Set(opciones.map(x => x.c)).size !== 1) continue;
    asignada.set(opciones[0].v,q);
    quitados.add(q);
  }
  for (const {c,v} of abonos) {
    const posibles = (recibos.get(c + '|' + v.importe) ?? []).filter(x => !x.vuelto && x.n < v.n && x.dia <= v.dia);
    const antes = previos.filter(x => x.cuenta === c && x.importe === v.importe && x.n < v.n && x.dia <= v.dia);
    if (posibles.length === 1 && !antes.length) posibles[0].vuelto = v;
    else if (!asignada.has(v)) {
      // La proximidad es una pista para el responsable, nunca una orden de anotación.
      // Mismo criterio a ambos lados de enero. Seis semanas solo limitan la
      // pista de fecha. No convierten una coincidencia en un gasto confirmado.
      const todos = [...posibles, ...antes];
      const cercanos = todos.filter(x => cerca(x.dia,v.dia,10,0));
      const pistas = cercanos.length ? cercanos : todos.filter(x=>cerca(x.dia,v.dia,42,0));
      const aviso = pistas.length > 1
        ? 'hay varios recibos iguales y falta saber cuál ha devuelto el banco' +
          (pistas.some(x=>x.dia<desde) ? ' · fechas posibles ' + [...new Set(pistas.map(x=>fechaCargo(x.dia)))].join(', ') : '')
        : 'no aparece un cargo inequívoco para este abono. Falta comprobar el recibo';
      const duda = { dia:v.dia, n:v.n, cuenta:c, importe:-v.importe, texto:'Recibo devuelto', nota:`banco ···${c}`, aviso };
      if (pistas.length === 1) pendientesDeCargo.push([duda,pistas[0],todos.length]);
      sin.push(duda);
    }
  }
  // Primero los que coinciden uno a uno, y los recibos devueltos al final: la línea es del que se ha pagado de verdad. Después, los cargos repartidos en varias líneas del mismo día.
  for (const x of [...salen.filter((q) => !q.vuelto), ...salen.filter((q) => q.vuelto)]) usa(x, libres(x).filter((q) => q.importe === x.importe).slice(0, 1));
  for (const x of salen) if (!x.ys && !x.vuelto) for (const xs of Map.groupBy(libres(x), (q) => q.dia).values()) if (!x.ys) usa(x, juntan(xs, x.importe));
  for (const [duda, cargo, cuantos] of pendientesDeCargo) {
    const nombre = cargo.ys?.length === 1 ? ' «' + cargo.ys[0].texto + '»' : '';
    const antes = cargo.dia < desde ? ' anterior al libro' : '';
    duda.aviso = (cuantos>1 ? 'hay varios recibos iguales. ' : '') + 'Podría ser el cargo' + antes + nombre +
      ' del ' + fechaCargo(cargo.dia) + '. Hay que confirmar cuál ha vuelto';
  }
  // Lo sacado del cajero no es un gasto. Si fue para casa, hay que decirlo: aquí solo se recuerda.
  const sacado = bancos.flatMap(([c, xs]) => xs.filter((x) => x.clase === 'sacado' && x.importe < 0 && x.dia >= desde).map((x) => ({ dia: x.dia, importe: -x.importe, cuenta: c }))).filter((x) => { usa(x, libres(x).filter((q) => q.importe === x.importe).slice(0, 1)); return !x.ys; });
  for (const { ys, vuelto, clase, ...x } of salen) {
    if (vuelto) {
      // Apuntado y devuelto por el banco: hace falta otra línea que lo quite. Si nunca se apuntó, no hay nada que decir.
      const f = ys?.[0], de = f && deQuien(f);
      if (!f || f.caso === 'no es gasto') continue;
      if (!de) {
        sin.push({ ...x, dia:vuelto.dia, n:vuelto.n, importe:-x.importe, texto:'Recibo devuelto',
          aviso:'el banco ha devuelto el cargo del ' + fechaCargo(x.dia) + ' de «' + f.texto +
            '», que consta como pagado. Comprobar si sigue pendiente' });
        continue;
      }
      const exacta = asignada.get(vuelto);
      if (exacta && deQuien(exacta) === de) continue;
      const duda = exacta || anotaciones.some(q => !quitados.has(q) && compatible(q,x.cuenta,vuelto) && cerca(q.dia,vuelto.dia,5,15));
      sin.push({ ...x, dia: vuelto.dia, n: vuelto.n, importe: -x.importe, texto: 'Recibo devuelto',
        ...(duda ? { aviso:'ya hay un abono parecido. Comprobar de qué cuenta es y a quién corresponde. ' +
          'La fecha del abono en el banco es el ' + fechaCargo(vuelto.dia) }
          : { devuelto: { texto: f.texto, de, cargo: x.dia } }) });
    } else if (!ys && !propio({ ...x, clase })) sin.push(x);
  }
  // Pistas para quien lo apunta. Nada se apunta solo: un pago pendiente que parece ese, una línea sin usar que puede ser la misma, o lo que se dijo otra vez que salió igual.
  const pista = (q) => ({ texto: q.texto, de: deQuien(q), dia: q.dia, ...(q.codigo ? { codigo: q.codigo } : {}) });
  for (const x of sin) if (!x.devuelto) {
    const iguales = filas.filter((q) => q.importe === x.importe), pend = iguales.find((q) => ['pago', 'prestamo'].includes(q.clave) && !['pagado', 'cobrado'].includes(q.estado) && cerca(x.dia, q.dia, 10, 20)), quiza = iguales.find((q) => !usado.has(q) && explica(q) && deAhi(q, x.cuenta) && cerca(q.dia, x.dia, 20, 10));
    const y = filas.filter((q) => deQuien(q) && ['', 'gasto', 'casa'].includes(q.caso) && q.dia < x.dia && q.dia >= sumarDias(x.dia, -100) && (q.importe === x.importe || (x.nota === 'caja' && plano(q.texto) === plano(x.texto)))).sort((a, b) => b.dia.localeCompare(a.dia))[0];
    if (pend) x.pendiente = pista(pend); else if (quiza) x.quiza = pista(quiza); else if (y) x.como = pista(y);
  }
  const por = (a, b) => b.dia.localeCompare(a.dia); return { hechos: hechos.sort(por), dudosos: dudosos.sort(por), sin: sin.sort(por), sacado, meses: [...new Set([...hechos, ...dudosos, ...sin].map((x) => x.dia.slice(0, 7)))].sort().reverse() };
}
// La pista, en una frase. Vale para la pantalla y para el Excel.
export const dicePista = (x) => [x.aviso, x.devuelto ? `«${x.devuelto.texto}» está apuntado y el banco lo ha devuelto${x.devuelto.cargo ? ' · cargo del ' + corta(x.devuelto.cargo) + '/' + x.devuelto.cargo.slice(0,4) : ''}` : x.pendiente ? `parece «${x.pendiente.texto}», que está puesto como pendiente` : x.quiza ? `puede ser «${x.quiza.texto}», ya apuntado con fecha del ${corta(x.quiza.dia)}` : x.como ? `puede ser «${x.como.texto}», como el ${corta(x.como.dia)}` : ''].filter(Boolean).join(' · ');

// Un mes, junto por conceptos, de más a menos. El género que se lleva a casa no es dinero: va aparte.
export function mes(g, m) {
  const xs = g.hechos.filter((x) => x.dia.startsWith(m)), junta = (ys) => [...Map.groupBy(ys, (x) => plano(x.texto)).values()].map((q) => ({ texto: q.at(-1).texto, importe: suma(q.map((x) => x.importe)), dias: q.map((x) => x.dia).sort() })).sort((a, b) => b.importe - a.importe || a.texto.localeCompare(b.texto));
  const parte = (de, genero) => { const ys = xs.filter((x) => x.de === de && Boolean(x.genero) === genero); return { filas: junta(ys), total: suma(ys.map((x) => x.importe)) }; };
  return { estanco: parte('estanco', false), casa: parte('casa', false), genero: parte('casa', true), sin: g.sin.filter((x) => x.dia.startsWith(m)), sacado: suma(g.sacado.filter((x) => x.dia.startsWith(m)).map((x) => x.importe)), dudosos: g.dudosos.filter((x) => x.dia.startsWith(m)) };
}

// ---- Pantalla
const $ = (id) => document.getElementById(id), MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], nombre = (m) => `${MESES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
let cual = null, modo = 'estanco', ctx = null, deCaja = [], instanteGastos = null;
const linea = (t, i, nota, clase = '') => { const li = el('li', clase), a = el('div', 'linea'), n = el('div'); n.append(el('div', '', t)); if (nota) n.append(el('small', '', nota)); a.append(n, el('strong', '', euros(i))); li.append(a); return li; };
export function pintarGastos(lecturas, movs = deCaja, ahora = instanteGastos) {
  instanteGastos=lecturas?ahora:null;
  ctx = lecturas; deCaja = lecturas ? movs : []; const s = $('gastos'), sitio = $('filasGastos'), g = lecturas ? gastos(lecturas, { movs, ahora }) : { meses: [] }; s.hidden = !g.meses.length; sitio.replaceChildren(); $('resumenGastos').textContent = ''; if (s.hidden) return;
  if (!g.meses.includes(cual)) [cual] = g.meses; const r = mes(g, cual), nota = (t, clase = 'nota') => sitio.append(el('p', clase, t));
  $('resumenGastos').textContent = `${nombre(cual)}: ${euros(r.estanco.total)} del estanco y ${euros(r.casa.total)} de casa`;
  const elige = el('select'); elige.setAttribute('aria-label', 'Qué mes'); elige.append(...g.meses.map((m) => Object.assign(el('option', '', nombre(m)), { value: m }))); elige.value = cual;
  elige.addEventListener('change', () => { cual = elige.value; pintarGastos(ctx); $('filasGastos').querySelector('select')?.focus(); });
  const bs = el('div', 'botones'); for (const [m, t] of [['estanco', 'Estanco'], ['casa', 'Casa'], ['sin', `Sin apuntar${r.sin.length ? `, ${r.sin.length}` : ''}`]]) { const b = boton(t, () => { modo = m; pintarGastos(ctx); $('filasGastos').querySelector(`[data-modo=${m}]`)?.focus(); }, `corto${m === modo ? ' puesto' : ''}`); b.dataset.modo = m; b.setAttribute('aria-pressed', m === modo); bs.append(b); }
  sitio.append(elige, bs); const ul = el('ul'), dias = (x) => (x.dias.length === 1 ? `el ${corta(x.dias[0])}` : `${x.dias.length} veces`);
  if (modo === 'sin') {
    if (!r.sin.length) { nota('Todo lo que ha salido del banco y de la caja está apuntado.'); return; }
    ul.append(...r.sin.map((x) => linea(x.texto, x.importe, `${corta(x.dia)} · ${x.nota}${dicePista(x) ? ` · ${dicePista(x)}` : ''}`))); sitio.append(ul); nota('Ha salido del banco o de la caja y todavía no se ha dicho qué es. No tienes que hacer nada: lo apunta quien lleva el libro.'); return;
  }
  const p = r[modo]; if (p.filas.length) { ul.append(...p.filas.map((x) => linea(x.texto, x.importe, dias(x))), linea('Total', p.total, '', 'total')); sitio.append(ul); } else nota(modo === 'casa' ? 'Este mes no hay nada de casa apuntado.' : 'Este mes no hay gastos del estanco apuntados.');
  if (modo === 'casa' && r.genero.filas.length) { const u = el('ul'); u.append(...r.genero.filas.map((x) => linea(x.texto, x.importe, dias(x)))); sitio.append(el('h3', '', 'Género de la tienda que se ha llevado a casa'), u); nota('Va a precio de venta y no es dinero: no está en el total.'); }
  if (r.dudosos.some((x) => x.de === modo)) nota(`Hay ${euros(suma(r.dudosos.filter((x) => x.de === modo).map((x) => x.importe)))} por confirmar: no están sumados.`, 'aviso');
  if (r.sin.length) nota(`Falta decir qué son ${r.sin.length === 1 ? 'un movimiento' : `${r.sin.length} movimientos`}, ${euros(suma(r.sin.map((x) => Math.abs(x.importe))))}: el total puede cambiar.`, 'aviso');
  if (modo === 'casa' && r.sacado) nota(`Del cajero se han sacado ${euros(r.sacado)}. No están en el total: si fueron para casa, hay que apuntarlo.`);
  if (modo === 'estanco') nota('El tabaco y lo demás que se compra para vender no está aquí. Tampoco dice qué admite Hacienda.');
}
export function olvidarGastos() { cual = null; modo = 'estanco'; pintarGastos(null); }
