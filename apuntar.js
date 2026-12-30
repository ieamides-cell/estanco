// Formularios para poner a mano lo que no viene en ningún archivo. Solo pantalla: guardar y calcular lo hacen otros.
import { traer } from './pantallas.js';
import { apuntarMedias, dejarMedias, olvidarMedias, pintarMedias, tocaPoner, loQueToca } from './medias.js';
import { aCentimos, euros, corta, larga, dia, sumarDias, diasEntre } from './dinero.js';
import { pagoCambiado, dato, lista, previsto, festivo, abiertoAntes, claveConcepto, pagadas, DEL_EXCEL, nombreRecibo } from './mano.js';
import { CLASES, ENTRAN, ENTRO, nombreClase, aLocal, vigentes } from './archivos.js';
import { proximaEntrega } from './calendario.js';
import { previstoDe } from './actuales.js';
import { QUEDA, JUNTO, verCorte, contraAnterior, parada, conMovimientos, contadoTarde } from './corte.js';
import { SITIOS, quedaDentro, claveRecogida } from './saca.js';
import { esperado, cuadra, trasPagar, cuadraTrasPagar, recuadra, baseDe, diceCuadra, nombrePieza, arqueos, cuentaFinal, dicePedir } from './arqueo.js';
import { tabla, aceptar, claveAparte, MINIMO, SEMANAS } from './prevision.js';
import { pedirQuien, quienHecho } from './quien.js';

export const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
const cifra = (c) => (c == null ? '' : euros(c).replace(' €', ''));
const hora = (t) => `${corta(t)} a las ${t.slice(11, 16)}`;
let ctx = null, n = 0;
// La hora de ahora, no la de cuando se pintó: la pantalla puede llevar horas abierta.
const yaSon = () => ctx.reloj?.() ?? ctx.ahora;
// Lo raro pero posible se dice una vez. Si se guarda otra vez sin cambiarlo, vale.
const minutos = (h) => +h.slice(0, 2) * 60 + +h.slice(3, 5), dichas = new Set(), confirma = (texto) => { if (dichas.has(texto)) return null; dichas.add(texto); return `${texto}. Si está bien, guarda otra vez`; };
const lejos = (f, que) => (f && Math.abs(diasEntre(dia(yaSon()), dia(f))) > 90 ? confirma(`${que} es el ${larga(dia(f))} de ${f.slice(0, 4)}`) : null);
const montadas = new Map(); // id de la fila -> { caja, texto, montar }

// ---- Contar: cuántos billetes y monedas hay de cada uno, y además montones ya contados. La suma va sola a la casilla del importe.
// Quien cuenta de una vez escribe el total y no toca esto. `antes`: lo que se contó la otra vez, al corregir.
const PIEZAS = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
export function contador(casilla, antes) {
  const d = el('details', 'contador'), rejilla = el('div', 'piezas'), total = el('p', 'nota suman'), hay = [], montones = []; let puesto = null;
  const sumar = () => {
    const mal = hay.find((x) => !/^\d{0,5}$/.test(x.i.value.trim()));
    if (mal) { total.textContent = `No entiendo «${mal.i.value.trim()}» en los de ${nombre(mal.c)}. Pon solo cuántos hay`; casilla.value = ''; puesto = null; return; }
    const alguno = montones.length > 0 || hay.some((x) => x.i.value.trim()), s = hay.reduce((a, x) => a + x.c * Number(x.i.value.trim() || 0), 0) + montones.reduce((a, x) => a + x, 0);
    total.textContent = alguno ? `Suman ${euros(s)}` : ''; casilla.value = puesto = alguno ? cifra(s) : '';
  };
  const nombre = nombrePieza;
  // Los montones: «seis mil por aquí, dos mil ochocientos por allá». Se tocan para quitarlos.
  const pila = el('div', 'montones'), fila = el('div', 'otro'), hueco = el('div'), lm = el('label', '', 'Un montón ya contado'), im = el('input'), dicho = el('p', 'nota'), lista = el('ul'); lm.htmlFor = im.id = `m${n += 1}`; im.inputMode = 'decimal'; im.autocomplete = 'off'; im.dataset.monton = 1; dicho.setAttribute('role', 'status');
  const verPila = () => lista.replaceChildren(...montones.map((x, k) => { const li = el('li'), b = boton('', () => { montones.splice(k, 1); verPila(); sumar(); avisa(); }); b.append(el('span', '', `${euros(x)} ✕`)); b.setAttribute('aria-label', `Quitar el montón de ${euros(x)}`); li.append(b); return li; }));
  const avisa = () => casilla.dispatchEvent(new Event('change', { bubbles: true }));
  const otro = () => { const x = aCentimos(im.value); dicho.textContent = ''; if (!im.value.trim()) return true; if (!x || x < 0) { dicho.textContent = `No entiendo «${im.value.trim()}». Escríbelo así: 640,50`; return false; } montones.push(x); im.value = ''; verPila(); sumar(); avisa(); return true; };
  im.addEventListener('input', (ev) => ev.stopPropagation()); im.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); otro(); im.focus(); } });
  hueco.append(lm, im); fila.append(hueco, boton('Sumar', () => { otro(); im.focus(); })); pila.append(fila, dicho, lista);
  d.append(el('summary', '', 'Contar billetes, monedas o montones'), rejilla, pila, total); total.setAttribute('role', 'status');
  for (const c of PIEZAS) {
    const caja = el('div'), id = `m${n += 1}`, l = el('label', '', nombre(c)), i = el('input'); l.htmlFor = id; i.id = id; i.inputMode = 'numeric'; i.autocomplete = 'off'; i.placeholder = '0';
    i.addEventListener('input', sumar);
    // La tecla de aceptar del móvil pasa a la siguiente casilla: no guarda a medio contar.
    i.addEventListener('keydown', (ev) => { if (ev.key !== 'Enter') return; ev.preventDefault(); (hay[hay.findIndex((x) => x.i === i) + 1]?.i ?? casilla).focus(); });
    caja.append(l, i); rejilla.append(caja); hay.push({ c, i });
  }
  // Si después se escribe otro importe a mano, manda ese y lo contado se quita.
  d.vaciar = () => { for (const x of hay) x.i.value = ''; montones.length = 0; im.value = ''; dicho.textContent = ''; verPila(); total.textContent = ''; puesto = null; };
  // Lo contado, para guardarlo. Un montón escrito sin darle a «Sumar» también cuenta.
  d.lee = () => { if (!otro()) return { fallo: true }; if (puesto === null || !puesto) return null; const piezas = Object.fromEntries(hay.filter((x) => Number(x.i.value.trim())).map((x) => [x.c, Number(x.i.value.trim())])); return { ...(Object.keys(piezas).length ? { piezas } : {}), ...(montones.length ? { montones: [...montones] } : {}) }; };
  // Lo que hay escrito, tal cual, para seguir después.
  d.toma = () => { const p = Object.fromEntries(hay.filter((x) => x.i.value.trim()).map((x) => [x.c, x.i.value])); return Object.keys(p).length || montones.length || im.value.trim() ? { p, montones: [...montones], suelto: im.value } : null; };
  d.pon = (x) => { for (const y of hay) y.i.value = x.p[y.c] ?? ''; montones.splice(0, montones.length, ...x.montones); im.value = x.suelto; verPila(); if (Object.keys(x.p).length || montones.length) sumar(); d.open = true; };
  if (antes) { for (const x of hay) if (antes.piezas?.[x.c]) x.i.value = antes.piezas[x.c]; montones.push(...(antes.montones ?? [])); verPila(); sumar(); }
  casilla.addEventListener('input', () => { if (puesto !== null && casilla.value !== puesto) d.vaciar(); });
  return d;
}

// ---- Piezas de formulario
export function campo(c) {
  if (c.dices) { const caja = el('div', 'supone'); return { caja, lee: () => null, ver: (v) => caja.replaceChildren(...c.dices(v)) }; }
  const caja = el('div', c.tipo === 'si' ? 'si' : ''), id = `m${n += 1}`, l = el('label', '', c.texto); l.htmlFor = id;
  const i = el(c.tipo === 'uno' ? 'select' : 'input'); i.id = id; i.autocomplete = 'off';
  if (c.tipo === 'uno') for (const [v, t] of c.ops) { const o = el('option', '', t); o.value = v; i.append(o); }
  else if (c.tipo === 'si') { i.type = 'checkbox'; i.checked = Boolean(c.valor); } else if (c.tipo === 'dia') i.type = 'date'; else if (c.tipo === 'clave') { i.type = 'password'; i.autocomplete = c.auto; } else if (c.tipo === 'momento') i.type = 'datetime-local'; else if (c.tipo === 'euros') i.inputMode = 'decimal';
  if (c.tipo !== 'si') i.value = c.tipo === 'euros' ? cifra(c.valor) : c.valor ?? '';
  i.deInicio = c.tipo === 'si' ? String(i.checked) : i.value; // para saber si se ha cambiado algo sin guardar
  if (c.sombra) i.placeholder = c.sombra;
  if (c.titulo) caja.append(el('h3', '', c.titulo));
  if (c.tipo === 'si') caja.append(i, l); else caja.append(l, i);
  const cuenta = c.contar && contador(i, c.cuenta); if (cuenta) caja.append(cuenta);
  if (c.nota) caja.append(el('p', 'nota', c.nota));
  // Una cifra que dice un archivo no se pone sola: hay que tocarla.
  if (c.dice != null) caja.append(boton(`Poner ${euros(c.dice)}`, () => { i.value = cifra(c.dice); i.dispatchEvent(new Event('input', { bubbles: true })); }));
  return { caja, entrada: i, cuenta, lee: () => (c.tipo === 'si' ? i.checked : c.tipo === 'euros' ? (i.value.trim() ? aCentimos(i.value) ?? NaN : null) : c.tipo === 'clave' ? i.value : i.value.trim()) };
}
// `campos`: { nombre: {texto, tipo, valor, si} }. `si` dice cuándo se enseña. `hacer` devuelve el fallo, o nada si ha ido bien.
export function formulario(campos, hacer, { boton = 'Guardar', dejar, medias } = {}) {
  const f = el('form', 'dentro'), hay = Object.fromEntries(Object.entries(campos).map(([k, c]) => [k, campo(c)])), aviso = el('p', 'aviso'), b = el('button', '', boton);
  aviso.setAttribute('role', 'status'); f.noValidate = true;
  const valores = () => Object.fromEntries(Object.entries(hay).map(([k, c]) => [k, c.lee()]));
  const ver = () => { const v = valores(); for (const [k, c] of Object.entries(campos)) { if (c.si) hay[k].caja.hidden = !c.si(v); hay[k].ver?.(v); } };
  f.append(...Object.values(hay).map((c) => c.caja), b);
  if (dejar) { const x = el('button', 'suave', 'Dejarlo como estaba'); x.type = 'button'; x.addEventListener('click', () => { if (medias) { dejarMedias(); ctx?.apartar(); } dejar(); }); f.append(x); }
  f.append(aviso); f.addEventListener('input', ver); ver();
  // `medias`: lo escrito se recuerda por si la aplicación se cierra antes de acabar. Cada casilla vuelve a la suya, por su texto.
  if (medias) {
    const toma = () => Object.entries(hay).filter(([, c]) => c.entrada).map(([k, c]) => ({
      k, texto: campos[k].texto, v: c.entrada.value, c: c.cuenta?.toma() ?? null, ...(c.ref !== undefined ? { ref: c.ref } : {})
    })), apunta = () => apuntarMedias(medias, f, toma), era = loQueToca(medias);
    f.volver = () => {
      if (!era) return;
      const casillas = era.filter(x => hay[x.k]?.entrada && campos[x.k].texto === x.texto);
      // Primero la hora del borrador. Una recogida posterior al arqueo no cambia su pregunta.
      const cuando = casillas.find(x => x.k === 'cuando');
      if (cuando) { hay.cuando.entrada.value = cuando.v; hay.cuando.entrada.dispatchEvent(new Event('input')); }
      for (const x of casillas) {
        const c = hay[x.k];
        if (x === cuando || c.ref === null || c.ref !== x.ref) continue;
        if (x.c && c.cuenta) c.cuenta.pon(x.c);
        c.entrada.value = x.v;
      }
      f.dispatchEvent(new Event('input')); ver();
    };
    for (const e of ['input', 'change']) f.addEventListener(e, apunta);
  }
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); let fallo = null; const cuenta = {};
    for (const [k, c] of Object.entries(hay)) { const x = !c.caja.hidden && c.cuenta && c.cuenta.lee(); if (x?.fallo) { c.cuenta.open = true; fallo ??= `Hay un montón que no entiendo en «${campos[k].texto}»`; } else if (x && Object.keys(x).length) cuenta[k] = x; }
    const v = valores();
    for (const [k, c] of Object.entries(campos)) { if (c.si && !c.si(v)) v[k] = null; else if (Number.isNaN(v[k])) fallo ??= `No entiendo «${c.texto}». Escríbelo así: 640,50`; }
    b.disabled = true;
    try { fallo ??= await hacer(v, cuenta); if (!fallo && medias) { dejarMedias(); ctx?.apartar(); } } catch (e) { console.error(e); fallo = 'No ha podido ser. Prueba otra vez'; } finally { b.disabled = false; }
    aviso.textContent = fallo ?? '';
  });
  return { f, hay, ver };
}
export const boton = (texto, hacer, clase = 'corto') => { const b = el('button', clase, texto); b.type = 'button'; b.addEventListener('click', () => hacer(b)); return b; };
// Quitar pide un segundo toque. No se borra: deja de contar y queda guardado.
const quitar = (clave, texto = 'Quitar', mas = []) => boton(texto, (b) => { if (b.dataset.seguro) return guardar([[clave, null], ...mas]); b.dataset.seguro = 1; b.textContent = '¿Seguro? Toca otra vez'; return null; });

// Guarda y vuelve a montar la fila abierta. Devuelve el fallo, si lo hay.
async function guardar(cambios) {
  const quien = document.getElementById('quienMano').value.trim();
  if (!quien) { pedirQuien('quienMano'); decir('Di aquí quién lo apunta'); return 'Falta decir arriba quién lo apunta'; }
  const panel = montadas.get('pagos'), vista = panel?.caja.open ? panel.vista : null;
  const malo = pagoCambiado(cambios, vista, ctx.v) || await ctx.guardar(cambios, quien, vista); if (malo) { decir(malo); return malo; } quienHecho(); dichas.clear();
  for (const f of montadas.values()) if (f.caja.open) f.montar();
  decir('Guardado en este aparato', true);
  return null;
}
const decir = (t, bien = false) => { const a = document.getElementById('avisoMano'); a.textContent = t; a.classList.toggle('bien', bien); };

// Una lista de cosas apuntadas, con su formulario debajo para añadir o corregir.
function conLista(cont, { items, nuevo, formu, vacio, medias }) {
  const ul = el('ul', 'puestos'), sitio = el('div');
  const abrir = (clave, valores) => { sitio.replaceChildren(formu(clave, valores, items.length ? () => { sitio.replaceChildren(mas()); } : null)); };
  const mas = () => boton(nuevo, () => abrir(null, {}), 'suave');
  // Con mucho detalle, lo nuevo va arriba y los anteriores salen recogidos: si no, en el móvil hay que bajar varias pantallas.
  const largos = items.some((x) => x.detalle), corrige = (x) => (v = x.datos) => { abrir(x.clave, v); if (largos) traer(sitio); };
  items.forEach((x, i) => {
    const li = el('li'), bs = el('div', 'botones'), dentro = largos && i ? el('details', 'anterior') : li; li.append(el('b', '', x.texto)); if (x.nota) li.append(el('small', '', x.nota));
    if (dentro !== li) { dentro.append(el('summary', '', 'Ver y corregir')); li.append(dentro); }
    if (x.detalle) dentro.append(x.detalle); bs.append(...x.botones(corrige(x), sitio)); dentro.append(bs); ul.append(li);
  });
  cont.append(...(largos ? [sitio, ul] : [ul, sitio]));
  if ((items.length || vacio === false) && !tocaPoner(medias)) sitio.append(mas()); else abrir(null, {});
}
const nuevaClave = (tipo) => `${tipo}|${ctx.nuevoId()}`;

// ---- La saca
const ORIGEN = [['factura', 'Factura de Logista'], ['pedido', 'Pedido, sin factura todavía'], ['ojo', 'Calculado a ojo']];
const importeSaca = (s) => s.total ?? (s.pedido == null || s.recargas == null ? null : s.pedido + s.recargas);
function saca(cont) {
  const ya = pagadas(ctx.v), sacas = lista(ctx.v, 'saca'), toca = proximaEntrega(ctx.lecturas, ctx.hoy, [...ya.keys(), ...sacas.map((s) => s.datos.pago)]), items = sacas.filter((s) => !ya.has(s.datos.pago)).sort((a, b) => a.datos.pago.localeCompare(b.datos.pago));
  const F = ctx.d.saca?.facturas && ctx.d.saca;
  if (F) cont.append(el('p', 'nota', `La del ${larga(F.pago)} sale sola de las facturas de Logista. No hace falta apuntarla.`), ...F.lineas.map((x) => el('p', 'nota importe', `${x.texto}: ${x.importe == null ? 'falta' : euros(x.importe)}${x.estado ? `, ${x.estado}` : ''}`)));
  conLista(cont, { nuevo: 'Apuntar otra saca', items: items.map((s) => ({ ...s, texto: `${larga(s.datos.pago)}: ${importeSaca(s.datos) == null ? 'falta el importe' : euros(importeSaca(s.datos))}`,
    botones: (corregir, sitio) => [boton('Corregir', () => corregir()), boton('Ya está pagada', () => sitio.replaceChildren(formulario({ pagada: { texto: '¿Cuándo se pagó?', tipo: 'momento', valor: yaSon(), nota: 'Después haz el corte cero, para saber cuánto ha quedado.' } },
      (v) => (!v.pagada ? 'Pon el día y la hora' : v.pagada > yaSon() ? 'Ese momento todavía no ha llegado' : guardar([[s.clave, { ...s.datos, pagada: v.pagada }]])), { boton: 'Está pagada' }).f)), quitar(s.clave)] })),
  formu: (clave, v, dejar) => formulario({
    pago: { texto: '¿Qué día se paga?', tipo: 'dia', valor: v.pago ?? toca ?? undefined, ...(!v.pago && toca ? { nota: `El ${larga(toca)} llega una saca, según el calendario de Logista. Esa mañana se paga la anterior.` } : {}) },
    pedido: { texto: 'Importe de la saca que se paga ese día', tipo: 'euros', valor: v.pedido, nota: 'El de la que llegó la vez pasada, no el de la que llega ese día.' }, origen: { texto: '¿De dónde sale ese importe?', tipo: 'uno', ops: ORIGEN, valor: v.origen ?? 'factura' },
    recargas: { texto: 'Recargas que hay que devolver a Logista', tipo: 'euros', valor: v.recargas, nota: 'Si no hay ninguna, pon 0.' },
    total: { texto: 'Total de Logista, si ya se sabe', tipo: 'euros', valor: v.total, nota: 'Si lo pones, sustituye al pedido y a las recargas.' },
  }, (x) => {
    if (!x.pago) return 'Pon qué día se paga';
    if (x.pago < ctx.hoy && x.pago !== v.pago) return 'Ese día ya ha pasado';
    if (sacas.some((s) => s.clave !== clave && s.datos.pago === x.pago)) return 'Ya hay una saca apuntada para ese día. Corrige esa';
    const raro = lejos(x.pago, 'El día de pago'); if (raro) return raro;
    return guardar([[clave ?? nuevaClave('saca'), x]]);
  }, { dejar }).f });
}

// ---- El recuento, por sitios. Primero, qué cajas están dentro: con un turno ya cerrado basta con eso (S10).
const NOTA = { casa: 'Todo lo que hay en casa.', estanco: 'Lo que hay en la tienda, sin el cambio.', usa: 'El que se podría gastar si hiciera falta.', queda: 'El que no se toca nunca.' };
const LO_DE = [['', 'No se ha recogido'], ['si', 'Sí, está en lo contado'], ['no', 'Se ha recogido, pero está aparte']];
const antes = (cuando) => abiertoAntes(dia(cuando), ctx.d.ajustes.cerrado, ctx.v);
const ops = (cuando) => {
  const T = ctx.d.ajustes.turnos, a = `la del ${corta(antes(cuando))}`, h = dia(cuando) === ctx.hoy ? 'la de hoy' : `la del ${corta(cuando)}`, A = `L${a.slice(1)}`;
  return [['', 'Elige una'], ['n', `Ni ${a} ni ${h}`], ['0', `${A}, y nada de ${h}`], ...T.flatMap((t, i) => [[`a${i}`, `${A} y ${h} a medias, con el turno de ${t.nombre} abierto`], [`${i + 1}`, i + 1 === T.length ? `${A} y ${h} entera` : `${A} y ${h}, turno de ${t.nombre} ya cerrado`]])];
};
const estaba = (r) => (r.cerrados == null ? '' : r.abierta ? `a${r.cerrados}` : r.sinAyer ? 'n' : `${r.cerrados}`);
// Lo que se pregunta siempre que se cuenta, y cómo queda guardado. Lo usan el recuento y el corte cero.
const VENDIDO = (v) => ({ texto: 'Efectivo que marcaba Strator en ese momento', tipo: 'euros', valor: v.vendido, si: (x) => x.cajas.startsWith('a'), nota: 'Hace falta para no contar dos veces lo vendido antes del recuento.' });
// `avisa`: al guardar. Lo que se calcula mientras se escribe no pregunta nada.
function contado(x, nombres = SITIOS, avisa = false) {
  if (!x.cuando) return { fallo: 'Pon cuándo se ha contado' };
  if (x.cuando > yaSon()) return { fallo: 'Ese momento todavía no ha llegado' };
  if (!x.cajas) return { fallo: 'Di qué cajas están dentro' };
  // Los sábados hay una sola caja para todo el día: «entera» vale aunque sea por la mañana.
  const T = ctx.d.ajustes.turnos, t = T[x.cajas.startsWith('a') ? +x.cajas.slice(1) : +x.cajas - 1], pronto = avisa && t?.abre && minutos(x.cuando.slice(11, 16)) + 60 < minutos(t.abre) && new Date(`${dia(x.cuando)}T12:00Z`).getUTCDay() !== 6;
  const raro = pronto && confirma(`A las ${x.cuando.slice(11, 16)} del ${corta(x.cuando)} el turno de ${t.nombre} todavía no había abierto. Mira qué cajas están dentro`); if (raro) return { fallo: raro };
  const falta = Object.keys(SITIOS).find((k) => x[k] == null); if (falta) return { fallo: `Falta «${nombres[falta]}». Si no hay nada, pon 0` };
  const abierta = x.cajas.startsWith('a'), sitios = Object.fromEntries(Object.keys(SITIOS).map((k) => [k, x[k]]));
  return { datos: { cuando: x.cuando, importe: Object.values(sitios).reduce((s, i) => s + i, 0), sitios, cerrados: x.cajas === 'n' ? 0 : Number(x.cajas.replace('a', '')), abierta, vendido: abierta ? x.vendido : null, ...(x.cajas === 'n' ? { sinAyer: antes(x.cuando) } : {}) } };
}
// Los días que dice cada respuesta salen de la fecha del recuento.
const conDias = (f) => { queueMicrotask(() => f.f.volver?.()); f.hay.cuando.entrada.addEventListener('input', () => { const c = f.hay.cuando.lee(); if (c) ops(c).forEach(([, t], i) => { f.hay.cajas.entrada.options[i].textContent = t; }); }); return f.f; };
function recuento(cont) {
  const items = lista(ctx.v, 'recuento').sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando)).slice(0, 4);
  const lleva = (r) => { const x = ops(r.cuando).find(([k]) => k && k === estaba(r)); return x ? ` · cajas dentro: ${x[1].toLowerCase()}` : ''; };
  const llama = new Map(arqueos(ctx.v, ctx.d.saca?.pago).map((x) => [x.clave, x.nombre])), ultimo = items[0]?.datos.cuando === ctx.d.recuento?.cuando;
  conLista(cont, { medias: 'recuento', nuevo: 'Hacer un arqueo', items: items.map((r, i) => ({ ...r, detalle: detalleArqueo(r.datos, !i && ultimo), texto: `${llama.get(r.clave)}: ${euros(r.datos.importe)}`, nota: `${hora(r.datos.cuando)} · ${r.quien}${i ? ' · no se usa: hay uno más reciente' : lleva(r.datos)}`, botones: (corregir) => [boton('Corregir', () => corregir()), quitar(r.clave)] })),
    formu: (clave, v, dejar) => {
      const cuando = v.cuando ?? yaSon(), viejo = clave && !v.sitios ? `Antes estaba todo junto: ${euros(v.importe)}. Repártelo.` : 'Si en un sitio no hay nada, pon 0. Sin el banco ni lo que siga dentro de las máquinas.';
      const { H, B, campos, pon } = maquinasYBancos(v);
      const previo = clave ? items.find(i=>i.datos.cuando < cuando)?.datos : ctx.d.recuento;
      const desde = previo?.hasta ?? previo?.cuando;
      const pendientes = new Set(Object.keys(previo?.maquinas ?? {}).filter(m => previo.maquinas[m] === 'no'));
      for (const [m, r] of Object.entries(previo?.recogida ?? {})) {
        if (r.no && (!r.si || r.no > r.si)) pendientes.add(m);
      }
      const todas = ctx.d.recogidas ?? [];
      const anterior = m => todas.filter(r => r.maquina === m && r.importe > 0 && r.cuando <= desde).map(r=>r.cuando).sort().at(-1);
      const recogidas = todas.filter(r => r.importe > 0 && r.cuando <= yaSon() &&
        (r.cuando > (desde ?? '') || (pendientes.has(r.maquina) && r.cuando === anterior(r.maquina))));
      const maquinas = [...new Set([...Object.keys(v.maquinas ?? {}), ...Object.keys(v.clavesRecogida ?? {}), ...pendientes, ...recogidas.map(r => r.maquina)])].sort();
      const deMaquina = (m, hasta) => recogidas.filter((r) => r.maquina === m && r.cuando <= hasta).sort((a,b) => b.cuando.localeCompare(a.cuando));
      const ultima = (m, hasta) => deMaquina(m, hasta)[0];
      // Si cambia la hora, «aparte» no se traslada a otra recogida de esa máquina.
      // Se conserva la respuesta antigua sin archivo mientras no cambie lo que se pregunta.
      const sePregunta = (m, x) => Boolean(ultima(m, x.cuando) || pendientes.has(m) || ((v.maquinas?.[m] || v.clavesRecogida?.[m]) && !ultima(m, cuando)));
      const tocadas = new Set();
      const respuesta = (m) => {
        const k = v.clavesRecogida?.[m];
        if (!k) return v.maquinas?.[m] ?? '';
        // Si también se contó la hucha, el «sí» se omitió para no restar la hucha.
        return k === claveRecogida(recogidas, m, cuando) ? v.maquinas?.[m] ?? 'si' : '';
      };
      const respuestas = (x) => {
        const pares = maquinas.filter(m => sePregunta(m,x) && x['de '+m]).map(m => [m,x['de '+m]]);
        // Corregir otro campo de un arqueo antiguo no identifica a posteriori su recogida.
        const claves = pares.filter(([m,y]) => v.clavesRecogida?.[m] || v.maquinas?.[m] !== y || tocadas.has(m))
          .map(([m]) => [m, claveRecogida(recogidas, m, x.cuando)]);
        return { maquinas: Object.fromEntries(pares), ...(claves.length ? { clavesRecogida: Object.fromEntries(claves) } : {}) };
      };
      const repaso = (x) => {
        if (!x.cuando || !x.cajas) return [];
        const linea = (t) => el('p', 'nota', t);
        const filas = [el('h3', '', 'Antes de guardar'), linea(hora(x.cuando) + ' · ' + ops(x.cuando).find(([k]) => k === x.cajas)?.[1])];
        for (const [k, t] of Object.entries(SITIOS)) filas.push(linea(t + ' · ' + (Number.isFinite(x[k]) ? euros(x[k]) : 'falta')));
        for (const m of maquinas.filter((m) => sePregunta(m,x))) filas.push(linea(m + ' · ' + (LO_DE.find(([k]) => k && k === x['de '+m])?.[1] ?? 'falta confirmar la recogida')));
        H.forEach((h,i) => { if (Number.isFinite(x['h'+i])) filas.push(linea(nombreHucha(h) + ' · ' + euros(x['h'+i]))); });
        B.forEach((b,i) => { if (Number.isFinite(x['b'+i])) filas.push(linea(b.texto + ' · ' + euros(x['b'+i]))); });
        if (Object.keys(SITIOS).every((k) => Number.isFinite(x[k]))) {
          const { datos } = contado(x);
          if (datos) {
            Object.assign(datos, respuestas(x));
            const diff = clave ? recuadra(v, datos) : cuadra(ctx.d, ctx.r, datos);
            filas.push(...(diff.length ? diff.map((c) => linea(diceCuadra(c))) : [linea('Sin datos suficientes para comparar')]));
          }
        }
        return filas;
      };
      const f = formulario({
        cuando: { texto: '¿Cuándo se ha contado?', tipo: 'momento', valor: cuando },
        cajas: { texto: '¿Qué cajas están dentro de lo contado?', tipo: 'uno', ops: ops(cuando), valor: estaba(v), nota: viejo },
        vendido: VENDIDO(v),
        ...(clave ? {} : { supone: { dices: (x) => suponeQue(x, maquinas) } }),
        ...Object.fromEntries(Object.entries(SITIOS).map(([k, texto]) => [k, { texto, tipo: 'euros', valor: v.sitios?.[k], nota: NOTA[k], contar: true, cuenta: v.cuenta?.[k] }])),
        ...Object.fromEntries(maquinas.map((m) => [`de ${m}`, { texto: `Lo último recogido de ${m === JUNTO.hucha ? 'las máquinas' : m}, ¿está dentro?`, tipo: 'uno', ops: [['','Elige una'], ...LO_DE.slice(1)], valor: respuesta(m), si: (x) => sePregunta(m,x) }])),
        ...campos({ hucha: 'Dentro de las máquinas, si se han abierto', banco: 'Los bancos, si se han mirado ahora', nota: 'Si no, déjalo en blanco: sigue valiendo lo último que se sabe.' }),
        repaso: { dices: repaso },
      }, (x, cuenta) => {
        const { fallo, datos } = contado(x, SITIOS, true); if (fallo) return fallo;
        const falta = maquinas.find((m) => sePregunta(m,x) && !x['de '+m]);
        if (falta) return 'Di si está dentro lo recogido de ' + falta;
        const contadas = pon(H, 'maquina', 'h', x).filter((y) => y.importe != null), miradas = pon(B, 'texto', 'b', x).filter((y) => y.importe != null);
        const recogido = respuestas(x);
        for (const [m,k] of Object.entries(recogido.clavesRecogida ?? {})) {
          if (k === null) return `Hay dos recogidas de ${m} a la misma hora. Revisa las horas antes de guardar`;
          if (!k) return `Falta la recogida de ${m}. Revisa la hora y el importe antes de guardar`;
        }
        // Con la hucha contada después de recoger ya no hace falta quitarla de la cuenta.
        const dentro = Object.entries(recogido.maquinas).filter(([m,y]) => !(y === 'si' && contadas.some(h => h.maquina === m)));
        const nuevo = { ...datos, ...recogido, maquinas: Object.fromEntries(dentro), ...(contadas.length ? { huchas: contadas } : {}), ...(miradas.length ? { bancos: miradas } : {}), ...conCuenta(cuenta, H) };
        // Lo que tenía que haber se guarda ahora: después, la cuenta ya parte de este arqueo.
        const c = clave ? recuadra(v, nuevo) : cuadra(ctx.d, ctx.r, nuevo);
        return guardar([[clave ?? nuevaClave('recuento'), { ...nuevo, ...conComparacion(c, clave, v) }]]);
      }, { dejar, ...(clave ? {} : { medias: 'recuento' }) });
      for (const m of maquinas) {
        const campo = f.hay['de ' + m], nota = el('p', 'nota');
        campo.caja.append(nota);
        campo.entrada.addEventListener('input', () => tocadas.add(m));
        let anterior = ultima(m, cuando);
        const revisar = () => {
          const actual = ultima(m, f.hay.cuando.lee());
          if (actual !== anterior) campo.entrada.value = '';
          anterior = actual;
          // Solo en el borrador. Si empatan o falta la referencia antigua se vuelve a preguntar.
          if (!clave) campo.ref = claveRecogida(recogidas, m, f.hay.cuando.lee());
          nota.textContent = actual ? hora(actual.cuando) + ' · ' + euros(actual.importe) : '';
        };
        revisar();
        f.hay.cuando.entrada.addEventListener('input', revisar);
        f.f.addEventListener('submit', revisar, true);
      }
      return conDias(f);
    } });
}

// Lo que falta o sobra, y con qué arqueo se ha comparado.
const conComparacion = (c, clave, v, pagada) => (c?.length ? { cuadra: c, ...(clave ? (v.base ? { base: v.base } : {}) : baseDe(ctx.v, ctx.d.recuento, pagada)) } : {});

// Lo que se cuenta de cada máquina y de cada banco, con lo último que se sabe al lado. Lo usan el arqueo y el corte cero.
const nombreHucha = (h) => (h.junto ? h.maquina : `Lo que queda en ${h.maquina}`);
function maquinasYBancos(v, corte = false) {
  const val = vigentes(ctx.lecturas).get('valor')?.datos.dentro ?? [], huchas = (ctx.d.huchas ?? []).filter((h) => h.importe || !parada(val.find((m) => m.maquina === h.maquina))).map((h) => { const q = quedaDentro(h, ctx.d.recogidas); return q.hechas.length ? { ...h, importe: q.importe, luego: q.vacia || q.mas ? 'vacia' : 'si', ultima: q.hechas.at(-1).cuando } : h; });
  const conLo = (guardados, ahora, k, junto) => { if (guardados?.some((g) => g.junto && g.importe != null)) return [{ [k]: junto, junto: true }]; const xs = ahora.map((x) => ({ [k]: x[k], importe: x.importe, cuando: x.cuando, luego: x.luego, ultima: x.ultima, ...(x.junto ? { junto: true } : {}) })); for (const g of guardados ?? []) if (!g.junto && !xs.some((x) => x[k] === g[k])) xs.push({ [k]: g[k] }); return xs.length ? xs : [{ [k]: junto, junto: true }]; };
  const H = conLo(v.huchas, huchas, 'maquina', JUNTO.hucha), B = conLo(v.bancos, conMovimientos(ctx.d.bancos ?? [], ctx.d.entradas), 'texto', JUNTO.banco), de = (xs, k, x) => xs?.find((y) => y[k] === x[k])?.importe;
  const dice = (x, ojo) => (x.ultima ? { ...(x.luego === 'si' ? { dice: x.importe } : {}), nota: x.luego === 'si' ? `Quitando lo recogido el ${hora(x.ultima)}: ${euros(x.importe)}. ${ojo}` : `Se recogió el ${hora(x.ultima)}. Pon lo que haya quedado dentro. Si nada, 0.` } : x.luego ? { ...(x.luego === 'si' ? { dice: x.importe } : {}), nota: x.luego === 'si' ? `Con lo que se ha metido y sacado desde el ${hora(x.cuando)}: ${euros(x.importe)}. ${ojo}` : `Desde el ${hora(x.cuando)} se ha metido o sacado dinero del banco. Mira cuánto hay ahora. ${ojo}` } : x.importe == null ? { nota: x.junto && !corte ? 'La suma de todo. Si no lo sabes, déjalo en blanco.' : ojo } : { dice: x.importe, nota: `Lo último que sé, del ${hora(x.cuando)}: ${euros(x.importe)}. ${ojo}` });
  const campos = ({ hucha, banco, nota, ojoHucha = 'Sin contar los tubos del cambio.', ojoBanco = nota }) => ({
    ...Object.fromEntries(H.map((h, i) => [`h${i}`, { ...(i ? {} : { titulo: hucha }), texto: nombreHucha(h), tipo: 'euros', valor: de(v.huchas, 'maquina', h), contar: true, cuenta: v.cuenta?.[h.maquina], ...dice(h, i || corte ? ojoHucha : `${ojoHucha} ${nota}`) }])),
    ...Object.fromEntries(B.map((b, i) => [`b${i}`, { ...(i ? {} : { titulo: banco }), texto: b.texto, tipo: 'euros', valor: de(v.bancos, 'texto', b), ...dice(b, ojoBanco) }])),
  });
  return { H, B, campos, pon: (xs, k, q, x) => xs.map((y, i) => ({ [k]: y[k], importe: x[`${q}${i}`], ...(y.junto ? { junto: true } : {}) })) };
}
// Los billetes de cada sitio, con el nombre del sitio y no con el de la casilla.
const conCuenta = (cuenta, H) => { const xs = Object.entries(cuenta).map(([k, c]) => [/^h\d+$/.test(k) ? H[+k.slice(1)].maquina : k, c]); return xs.length ? { cuenta: Object.fromEntries(xs) } : {}; };
// Antes de contar: «se supone que tienes que tener tanto. ¿Cuánto tienes de verdad?»
function suponeQue(x, maquinas) {
  if (!ctx.d.recuento) return [el('p', 'nota', 'Es el primer arqueo: todavía no sé cuánto tiene que haber. Desde el siguiente te lo digo antes de contar.')];
  if (!x.cajas) return [el('p', 'nota', 'Di qué cajas están dentro y te digo cuánto se supone que tienes que tener.')];
  const { datos } = contado({ ...x, ...Object.fromEntries(Object.keys(SITIOS).map((k) => [k, 0])) }); if (!datos) return [];
  const xs = esperado(ctx.d, ctx.r, { ...datos, vendido: Number.isNaN(datos.vendido) ? null : datos.vendido, maquinas: Object.fromEntries(maquinas.map((m) => [m, x[`de ${m}`]])) }); if (!xs.length) return [];
  return [el('h3', '', 'Se supone que tienes que tener'), ...xs.map((q) => { const l = el('div', 'linea'); l.append(el('div', '', q.texto), el('span', q.debia === null ? 'duda' : 'cuanto', q.debia === null ? 'no lo sé' : euros(q.debia))); if (q.porque) l.firstChild.append(el('small', '', `Porque ${q.porque}`)); return l; }), el('p', 'pregunta', '¿Cuánto tienes de verdad?')];
}
function tieneQueQuedar(x) {
  if (!x.cajas || !x.saca || x.saca === 'otra') return [];
  const { datos } = contado({ ...x, ...Object.fromEntries(Object.keys(SITIOS).map((k) => [k, 0])) }), e = datos && trasPagar(ctx.d, ctx.r, { ...datos, saca: x.saca, vendido: Number.isNaN(datos.vendido) ? null : datos.vendido }); if (!e) return [];
  const l = el('div', 'linea'), t = el('div', '', 'Entre efectivo y bancos'); t.append(el('small', '', e.debia === null ? `Porque ${e.porque}` : 'Sin el cambio que no se toca ni lo que siga en las máquinas')); l.append(t, el('span', e.debia === null ? 'duda' : 'cuanto', e.debia === null ? 'no lo sé' : euros(e.debia)));
  return [el('h3', '', 'Se supone que te tiene que quedar'), l, el('p', 'pregunta', '¿Cuánto te queda de verdad?')];
}
// La cuenta de siempre al acabar: lo que hay, lo que se espera vender y lo que hay que pagar.
function cuentaDeSiempre(f) {
  const c = cuentaFinal(ctx.d, ctx.r); if (!c) return [];
  return [el('h3', '', `Para la saca del ${corta(c.pago)}`), f('Hay que pagar', c.total), ...(c.antes ? [f('Otros pagos antes de ese día', c.antes)] : []), f('Tenemos, con bancos y máquinas', c.hay), f('Se espera hasta entonces', c.espera), el('p', `cuadra${c.normal > 0 ? '' : ' bien'}`, dicePedir(c.normal)), ...(c.poco !== c.normal ? [el('p', 'nota', `Si se vende poco: ${dicePedir(c.poco).toLowerCase()}`)] : [])];
}
// Debajo de cada arqueo: si está todo, y cuánto hay en cada sitio.
function detalleArqueo(x, vale) {
  const d = el('div', 'corte'), f = (t, i) => { const l = el('div', 'linea'); l.append(el('div', '', t), el('span', '', euros(i))); return l; };
  if (vale && ctx.r.revisarRecogidas) d.append(el('p', 'duda', 'Confirma la última recogida de ' + ctx.r.revisarRecogidas.join(', ') + ' en «Corregir»'));
  else for (const c of x.cuadra ?? []) d.append(el('p', `cuadra${c.habia === c.debia ? ' bien' : ''}`, diceCuadra(c)));
  if (x.sitios) d.append(...Object.entries(SITIOS).map(([k, t]) => f(t, x.sitios[k])));
  d.append(...(x.huchas ?? []).map((h) => f(h.junto ? h.maquina : `Dentro de ${h.maquina}`, h.importe)), ...(x.bancos ?? []).map((b) => f(b.texto, b.importe)), ...(vale ? cuentaDeSiempre(f) : []));
  return d;
}

// ---- El corte cero: al pagar la saca, todo lo que ha quedado y dónde. Vale también como recuento, y da la saca por pagada.
const NOTA0 = { casa: 'Todo lo que haya quedado en casa. Aquí va también lo que ya hayáis recogido de las máquinas.', estanco: 'Lo que haya quedado en la tienda, sin contar el cambio.', usa: 'Las monedas y billetes que quedan del cambio, sin los cajones.', queda: 'Lo que se deja siempre en los cajones para empezar.' };
function pintarCorte(x, antes, cuadra, tarde) {
  const d = el('div', 'corte'), bloque = (titulo, total, ls) => {
    const h = el('h4', 'linea'); h.append(el('span', '', titulo), el('span', total == null ? 'duda' : '', total == null ? 'falta algo' : euros(total)));
    d.append(h, ...ls.map((l) => { const f = el('div', 'linea'), t = el('div'); t.append(el('div', '', l.texto), el('small', '', l.estado)); f.append(t, el('span', l.importe == null ? 'duda' : '', l.importe == null ? 'falta' : euros(l.importe))); return f; }));
  };
  d.append(...(cuadra ?? []).map((c) => el('p', `cuadra${c.habia === c.debia ? ' bien' : ''}`, diceCuadra(c))));
  if (tarde) d.append(el('p', 'nota', tarde));
  bloque('Dinero, sin el cambio', x.totalLibre, x.libre); bloque('Cambio', x.totalCambio, x.cambio); bloque('Tabaco que queda, a precio de venta', x.totalTabaco, x.tabaco);
  d.append(el('p', 'nota', 'El tabaco va aparte: no se suma al dinero.'));
  const cs = antes ? contraAnterior(x, verCorte(antes, ctx.lecturas)) : [];
  if (cs.length) d.append(el('h4', '', `Contra el corte del ${corta(antes.cuando)}`), ...cs.map((c) => { const f = el('div', 'linea'); f.append(el('div', '', c.texto), el('span', '', c.dif ? `${euros(Math.abs(c.dif))} ${c.dif > 0 ? 'más' : 'menos'}` : 'igual')); return f; }));
  return d;
}
const loDebido = (r) => { const ls = r.lineas.filter((l) => l.grupo === 'pagar'); return ls.length && ls.every((l) => l.normal != null) ? r.total('pagar', 'normal') : null; };
// La saca se paga siempre la mañana en que toca (S26, S31): sin la hora, vale la de abrir, y nunca después de contar.
const alAbrir = (f, contado) => { const t = `${f}T${ctx.d.ajustes.turnos[0]?.abre ?? '09:00'}`; return t > contado && dia(contado) === f ? contado : t; };
function corte(cont) {
  const ya = pagadas(ctx.v), hechos = lista(ctx.v, 'corte').sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando)), con = new Set(hechos.map((c) => c.datos.saca));
  conLista(cont, { medias: 'corte', nuevo: 'Hacer otro corte cero', items: hechos.slice(0, 4).map((c, i) => { const x = verCorte(c.datos, ctx.lecturas); return { ...c, texto: `${c.datos.saca ? `Saca del ${corta(c.datos.saca)}` : `Pagada el ${corta(c.datos.pagada)}`}: ${x.total == null ? 'falta algo' : `han quedado ${euros(x.total)}`}`, nota: `${c.quien} · pagada el ${hora(c.datos.pagada)} · contado el ${hora(c.datos.cuando)}`, detalle: pintarCorte(x, hechos.slice(i + 1).find((y) => !y.varios)?.datos, c.datos.cuadra, contadoTarde(c.datos)), botones: (corregir) => [boton('Corregir', () => corregir()), quitar(c.clave)] }; }),
    formu: (clave, v, dejar) => {
      const sinCorte = [...ya].filter(([f]) => !con.has(f) || f === v.saca).sort().at(-1), toca = ctx.d.saca?.pago, sabe = [v.saca, sinCorte?.[0], toca].filter(Boolean),
        hay = [...new Set([...sabe, ...(con.has(ctx.hoy) ? [] : [ctx.hoy])])].sort(), cuando = v.cuando ?? yaSon();
      const { H, B, campos, pon } = maquinasYBancos(v, true);
      return conDias(formulario({
        saca: { titulo: 'El pago', texto: '¿Qué saca se ha pagado?', tipo: 'uno', ops: [['', 'Elige una'], ...hay.map((f) => [f, `La que se ha pagado ${f === ctx.hoy ? 'hoy,' : 'el'} ${larga(f)}`]), ['otra', 'Una que no está apuntada']], valor: v.saca ?? (clave ? 'otra' : sinCorte?.[0] ?? (toca && toca <= ctx.hoy ? toca : sabe.length || con.has(ctx.hoy) ? '' : ctx.hoy)) },
        pagada: { texto: '¿A qué hora se pagó? Solo si lo sabes', tipo: 'momento', valor: v.pagada ?? sinCorte?.[1] ?? '', nota: 'En blanco vale: cuenta como pagada esa mañana, al abrir.' },
        cuando: { titulo: 'El dinero que ha quedado', texto: '¿Cuándo has contado ese dinero?', tipo: 'momento', valor: cuando, nota: 'Lo mejor es nada más pagar. Si se hace más tarde, también vale.' },
        cajas: { texto: '¿Qué cajas están dentro de lo contado?', tipo: 'uno', ops: ops(cuando), valor: estaba(v), nota: 'Si en un sitio no ha quedado nada, pon 0.' },
        vendido: VENDIDO(v),
        ...(clave ? {} : { supone: { dices: tieneQueQuedar } }),
        ...Object.fromEntries(Object.entries(QUEDA).map(([k, texto]) => [k, { texto, tipo: 'euros', valor: v.sitios?.[k], nota: NOTA0[k], contar: true, cuenta: v.cuenta?.[k] }])),
        ...campos({ hucha: 'Las huchas, sin recoger', banco: 'Los bancos, después de pagar', ojoHucha: 'Si se ha recogido después, pon lo que quede de verdad.', ojoBanco: 'Si es de antes de pagar, mira el de ahora en el banco.' }),
      }, (x, cuenta) => {
        if (!x.saca) return 'Di qué saca se ha pagado';
        const saca = x.saca === 'otra' ? null : x.saca, pagada = x.pagada || alAbrir(saca ?? dia(x.cuando ?? yaSon()), x.cuando ?? yaSon());
        if (pagada > yaSon()) return 'El momento del pago todavía no ha llegado';
        if (saca && hechos.some((c) => c.clave !== clave && c.datos.saca === saca)) return 'Esa saca ya tiene su corte cero. Corrige ese';
        const { fallo, datos } = contado(x, QUEDA, true); if (fallo) return fallo;
        if (x.cuando < pagada) return 'El dinero hay que contarlo después de pagar. Mira las dos horas';
        const nuevo = { saca, pagada, ...datos, huchas: pon(H, 'maquina', 'h', x), bancos: pon(B, 'texto', 'b', x), ...conCuenta(cuenta, H) }, c = clave ? recuadra(v, nuevo) : cuadraTrasPagar(ctx.d, ctx.r, nuevo),
          debia = clave ? v.pagado : saca && ctx.d.saca?.pago === saca ? loDebido(ctx.r) : null; // lo que se ha pagado se queda con el corte: luego ya no está en la cuenta
        return guardar([[clave ?? nuevaClave('corte'), { ...nuevo, ...(debia != null ? { pagado: debia } : {}), ...conComparacion(c, clave, v, true) }]]);
      }, { dejar, boton: 'Guardar el corte cero', ...(clave ? {} : { medias: 'corte' }) }));
    } });
  cont.append(el('p', 'nota', 'Una hucha o un banco en blanco cuenta como dato que falta. El tabaco sale solo de dos archivos: el listado de productos de la noche de antes de pagar y el informe de valor de las máquinas de ese día. El listado de esa mañana no vale: Strator ya le ha sumado la saca que llega.'));
}

const cambio = (cont) => cont.append(formulario({ importe: { texto: 'Cambio que no se toca', tipo: 'euros', valor: dato(ctx.v, 'cambio')?.importe, nota: 'Lo que se deja siempre en los cajones para dar cambio. Sin los tubos de las máquinas. Se quita del recuento solo si se contó.' } },
  (v) => (v.importe == null ? 'Pon el importe. Si no hay, pon 0' : guardar([['cambio', { importe: v.importe, fecha: ctx.hoy }]]))).f);

// ---- Fiestas que no son nacionales. Esos días la tienda está cerrada y no entran en la media (S14).
const fiestas = (cont) => {
  cont.append(el('p', 'nota', 'Las nacionales y el Viernes Santo ya están puestos. Las de la comunidad y las del pueblo vienen en el calendario; si falta alguna, añádela aquí. Las máquinas venden también esos días.'));
  conLista(cont, { nuevo: 'Añadir otra', items: lista(ctx.v, 'fiesta').map((x) => ({ ...x, dia: x.clave.split('|')[1] })).sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 20).map((x) => ({ ...x, texto: `${larga(x.dia)}${x.dia.slice(0, 4) === ctx.hoy.slice(0, 4) ? '' : ` de ${x.dia.slice(0, 4)}`}`, nota: x.datos.abre ? `${x.datos.nombre}. Ese día abrís` : x.datos.calendario ? `${x.datos.nombre}, del calendario` : x.datos.nombre, botones: () => [x.datos.calendario && !x.datos.abre ? boton('Ese día abrimos', () => guardar([[x.clave, { nombre: x.datos.nombre, abre: true }]])) : quitar(x.clave)] })),
    formu: (_, v, dejar) => formulario({ dia: { texto: '¿Qué día?', tipo: 'dia' }, nombre: { texto: '¿Qué fiesta es?', valor: '' } }, (x) => (!x.dia ? 'Pon el día' : festivo(x.dia) ? 'Ese día ya está puesto: es fiesta nacional' : guardar([[`fiesta|${x.dia}`, { nombre: x.nombre || 'Fiesta' }]])), { dejar }).f });
};

// ---- La previsión, de la tienda o de una máquina
const SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
function filaPrevista(titulo, puesto, porDefecto) {
  const caja = el('fieldset', 'dia'), hay = { normal: campo({ texto: 'Normal', tipo: 'euros', valor: puesto?.normal, sombra: cifra(porDefecto?.normal) }), poco: campo({ texto: 'Floja', tipo: 'euros', valor: puesto?.poco, sombra: cifra(porDefecto?.poco) }), cerrado: campo({ texto: 'Cerrado', tipo: 'si', valor: (puesto ?? porDefecto)?.cerrado }) };
  const ver = () => { for (const k of ['normal', 'poco']) hay[k].entrada.disabled = hay.cerrado.entrada.checked; };
  caja.append(el('legend', '', titulo), ...Object.values(hay).map((c) => c.caja)); caja.addEventListener('input', ver); ver();
  // undefined: no se ha puesto nada y vale lo de por defecto. Texto: el fallo.
  return { caja, lee: () => {
    const [normal, poco, cerrado] = [hay.normal.lee(), hay.poco.lee(), hay.cerrado.lee()];
    if (cerrado) return porDefecto?.cerrado ? undefined : { cerrado: true };
    if (Number.isNaN(normal) || Number.isNaN(poco)) return `${titulo}: no entiendo el importe. Escríbelo así: 640,50`;
    if (normal == null && poco == null) return undefined;
    if (puesto && normal === puesto.normal && poco === puesto.poco) return puesto; // sin tocar: conserva de dónde salió
    if (normal == null || poco == null) return `${titulo}: pon las dos ventas, la normal y la floja. Si no sabes una, repite la otra`;
    return poco > normal ? `${titulo}: la venta floja no puede ser mayor que la normal` : { normal, poco };
  } };
}
function diasDe(de, recoge) {
  const { saca: s } = ctx.d, dias = []; if (!s) return dias;
  const medida = ctx.d.huchas?.find((h) => h.maquina === de)?.cuando;
  for (let f = de === 'tienda' ? ctx.hoy : sumarDias(dia(medida ?? yaSon()), 1); f < (de === 'tienda' ? s.pago : recoge ?? '') && dias.length < 60; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}
function prevision(de) {
  return (cont) => {
    if (!ctx.d.saca) { cont.append(el('p', 'nota', 'Primero pon qué día es la saca.')); return; }
    const recoge = de === 'tienda' ? null : dato(ctx.v, `recoge|${de}`)?.dia;
    if (de !== 'tienda') cont.append(formulario({ dia: { texto: '¿Qué día se recoge por última vez antes de la saca?', tipo: 'dia', valor: recoge }, como: { texto: 'Cómo se recoge', valor: dato(ctx.v, `como|${de}`)?.texto, nota: 'Por ejemplo: andando, o en coche y solo por la mañana.' } }, (v) => (!v.dia ? 'Pon el día' : v.dia < ctx.hoy ? 'Ese día ya ha pasado' : v.dia >= ctx.d.saca.pago ? 'Tiene que ser antes del día de la saca' : guardar([[`recoge|${de}`, { dia: v.dia }], [`como|${de}`, v.como ? { texto: v.como } : null]])), { boton: 'Guardar la recogida' }).f);
    const cerrados = ctx.d.ajustes.cerrado ?? [], f = el('form', 'dentro'), aviso = el('p', 'aviso'), b = el('button', '', 'Guardar la previsión');
    const base = (x) => previsto(new Map([...ctx.v].filter(([k]) => !k.startsWith(`prev|${de}|`))), de, x, cerrados);
    const dias = diasDe(de, recoge).map((x) => ({ x, fila: filaPrevista(`${larga(x)[0].toUpperCase()}${larga(x).slice(1)}${festivo(x, ctx.v) ? ', festivo' : ''}`, dato(ctx.v, `prev|${de}|${x}`), base(x)) }));
    const sem = dato(ctx.v, `semana|${de}`) ?? {}, semana = [1, 2, 3, 4, 5, 6, 0].filter((i) => de !== 'tienda' || !cerrados.includes(i)).map((i) => ({ i, fila: filaPrevista(SEMANA[i], sem[i]) }));
    const d = el('details', 'semana'); d.append(el('summary', '', 'Una semana normal'), el('p', 'nota', `Sirve para todos los días que no tengan su propia previsión. ${de === 'tienda' ? 'En los festivos la tienda está cerrada, si no pones otra cosa arriba.' : 'Vale también para los festivos.'}`), ...semana.map((s) => s.fila.caja));
    aviso.setAttribute('role', 'status'); f.noValidate = true; f.append(...dias.map((x) => x.fila.caja), d, b, aviso); cont.append(f);
    if (!dias.length) f.prepend(el('p', 'nota', de === 'tienda' ? 'No queda ningún día antes de la saca.' : 'Con la recogida puesta saldrán aquí los días que faltan.'));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const cambios = [], nueva = {}; let fallo;
      for (const { x, fila } of dias) { const v = fila.lee(), k = `prev|${de}|${x}`; if (typeof v === 'string') { fallo ??= v; continue; } if (v || dato(ctx.v, k)) cambios.push([k, v ?? null]); }
      for (const { i, fila } of semana) { const v = fila.lee(); if (typeof v === 'string') { fallo ??= v; d.open = true; } else if (v) nueva[i] = v; }
      if (Object.keys(nueva).length || ctx.v.has(`semana|${de}`)) cambios.push([`semana|${de}`, Object.keys(nueva).length ? nueva : null]);
      if (!fallo && !cambios.length) fallo = 'No has puesto nada';
      b.disabled = true; try { fallo ??= await guardar(cambios); } finally { b.disabled = false; } aviso.textContent = fallo ?? '';
    });
  };
}

// ---- La media de las ventas propias. Es «media, no motor»: se puede usar cuando se ha comparado con el motor y una persona la acepta.
const abiertas = new Set(); // lo que está desplegado, para no cerrarlo al guardar
const plegable = (id, izq, der, dentro) => {
  const d = el('details', 'fila'), s = el('summary', 'linea'); d.open = abiertas.has(id); s.append(el('span', '', izq), el('span', '', der)); d.append(s, ...dentro);
  d.addEventListener('toggle', () => (d.open ? abiertas.add(id) : abiertas.delete(id))); return d;
};
// La previsión del motor, día a día, solo si se puso antes de que ese día acabara. La de los Excel o el libro, y encima la puesta a mano.
const delMotor = (q) => new Map([...previstoDe(ctx.lecturas, q), ...[...ctx.v.keys()].filter((k) => k.startsWith(`prev|${q}|`)).map((k) => [k.split('|')[2], dato(ctx.v, k), ctx.v.get(k).distintos[0].creado]).filter(([f, x, creado]) => x?.normal != null && x.origen !== 'media' && dia(aLocal(new Date(creado))) <= f).map(([f, x]) => [f, x.normal])]);
function media(cont) {
  const t = tabla(ctx.lecturas, ctx.d.ajustes, ctx.hoy, (q, f) => Boolean(dato(ctx.v, claveAparte(q, f)) || dato(ctx.v, `fiesta|${f}`)), delMotor), desde = sumarDias(ctx.hoy, -7 * SEMANAS);
  cont.append(el('p', 'nota', 'La venta normal es la media de los cuatro últimos días iguales. La floja, el peor de los cuatro. No cuentan los festivos.'));
  cont.append(el('p', 'nota duda', `Es una media, no el motor. Para poder usarla hay que compararla antes ${MINIMO} días con la previsión del motor.`));
  for (const [q, x] of Object.entries(t)) {
    const a = x.acierto, dias = x.orden.map((i) => {
      const m = x.semana[i], ul = el('ul', 'puestos');
      for (const d of m.dias) { const li = el('li', 'linea'); li.append(el('span', '', `${corta(d.dia)}: ${euros(d.importe)}`), boton('No usar', () => guardar([[claveAparte(q, d.dia), { fuera: true }]]))); ul.append(li); }
      return plegable(`${q}|${i}`, SEMANA[i], m.normal == null ? `${m.faltan === 1 ? 'falta 1 día' : `faltan ${m.faltan} días`}` : `${euros(m.normal)} / ${euros(m.poco)}`, [ul]);
    });
    cont.append(el('h3', '', q === 'tienda' ? 'La tienda' : q), ...dias);
    cont.append(el('p', 'nota importe', !a ? 'Todavía no hay días bastantes para saber si acierta.' : `Comprobado con ${a.cuantos === 1 ? '1 día' : `${a.cuantos} días`} de las cuatro últimas semanas: habría dicho ${euros(a.normal)} y se vendieron ${euros(a.real)}. En un día suelto falla unos ${euros(a.fallo)}. ${a.peor === 0 ? 'Ningún día se vendió menos que la floja.' : `${a.peor === 1 ? 'Un día' : `${a.peor} días`} se vendió menos que la floja.`}`));
    const fuera = [...ctx.v.keys()].filter((k) => k.startsWith(`aparta|${q}|`) && dato(ctx.v, k)).map((k) => k.split('|')[2]).filter((f) => f >= desde).sort(), mal = [...(x.mal ?? [])].filter(([f]) => f >= desde && f < ctx.hoy).sort();
    if (fuera.length) cont.append(plegable(`${q}|fuera`, 'Días que has quitado', `${fuera.length}`, fuera.map((f) => { const l = el('div', 'linea'); l.append(el('span', '', larga(f)), boton('Volver a usar', () => guardar([[claveAparte(q, f), null]]))); return l; })));
    if (mal.length) cont.append(plegable(`${q}|mal`, 'Días que no se pueden usar', `${mal.length}`, mal.map(([f, m]) => { const l = el('div', 'linea'); l.append(el('span', '', larga(f)), el('span', 'nota', m)); return l; })));
    const c = x.compara;
    cont.append(el('p', 'nota', !c.cuantos ? `Comparada con el motor: 0 días de ${MINIMO}. ${ctx.d.conLibro ? 'Se compara sola, con la previsión que trae el libro.' : `Pon la previsión del motor cada día en «Previsión de ${q === 'tienda' ? 'la tienda' : q}», antes de que pase.`}`
      : `Comparada con el motor ${c.cuantos === 1 ? '1 día' : `${c.cuantos} días`}${c.vale ? '' : ` de ${MINIMO}`}. Se vendieron ${euros(c.real)}: el motor decía ${euros(c.motor)} y la media, ${euros(c.media)}. En un día suelto falla unos ${euros(c.falloMotor)} el motor y ${euros(c.falloMedia)} la media.`));
    if (q !== 'tienda') cont.append(el('p', 'nota', 'En las máquinas sirve para varios días juntos. Un día suelto falla mucho.'));
    if (c.vale && x.orden.some((i) => x.semana[i].normal != null)) cont.append(boton(q === 'tienda' ? 'Usar esta media para la tienda' : `Usar esta media para ${q}`, () => guardar([[`semana|${q}`, aceptar(x, dato(ctx.v, `semana|${q}`) ?? {})]]), 'suave'));
  }
}

// ---- Pagos
const CON = [['', 'No lo sé todavía'], ['cuenta', 'Con el dinero de esta cuenta'], ['aparte', 'Con otro dinero que no está aquí']];
// Una sola escritura para ambos apuntes. Dos aparatos que parten del mismo saldo
// generan la misma clave para la salida. Si discrepan, vivos conserva las variantes.
function parteDePago(p, sitio) {
  const d = p.datos, clave = p.clave, origen = ctx.v.get(clave).ids.slice().sort().join('|');
  const anterior = [...sitio.childNodes];
  const dejar = () => sitio.replaceChildren(...anterior);
  const { f } = formulario({
    importe: { titulo: 'Pagar una parte de ' + d.texto, texto: '¿Cuánto has pagado?', tipo: 'euros', nota: 'Pendiente antes del pago · ' + euros(d.importe) },
    pagado: { texto: '¿Cuándo?', tipo: 'momento', valor: yaSon() },
    sitio: { texto: '¿De dónde salió?', tipo: 'uno', ops: [['','Elige el sitio'],['casa','Casa'],['estanco','Estanco'],['banco','Banco']] },
    repaso: { dices: (x) => x.importe > 0 && x.importe < d.importe ? [el('b', 'cuanto', 'Quedarán pendientes ' + euros(d.importe - x.importe))] : [] },
  }, (x) => {
    if (!x.importe || x.importe < 0 || x.importe >= d.importe) return 'Pon un importe mayor que cero y menor que lo pendiente';
    if (!x.pagado || x.pagado > yaSon()) return 'Comprueba cuándo lo pagaste';
    if (!x.sitio) return 'Di de dónde salió el dinero';
    const raro = lejos(x.pagado, 'El día en que se pagó'); if (raro) return raro;
    if (ctx.v.get(clave)?.ids.slice().sort().join('|') !== origen) return 'La deuda ha cambiado. Vuelve a mirarla';
    const idParte = 'pago|parte ' + clave + '|' + origen;
    const principalDeuda = d.principalDeuda ?? d.importe;
    const salvo = { ...d, importe: d.importe - x.importe, ultimaParte: idParte, principalDeuda };
    const salida = { texto: d.texto + ' · parte pagada', importe: x.importe, con: 'cuenta', pagado: x.pagado,
      de: x.sitio === 'banco' ? 'banco' : 'caja', sitio: x.sitio, deuda: clave, resto: salvo.importe, principalDeuda, anterior: d.ultimaParte ?? null };
    return guardar([[clave, salvo], [idParte, salida]]);
  }, { boton: 'Guardar pago parcial', dejar });
  sitio.replaceChildren(f); traer(sitio);
}
// Una corrección nunca puede dejar la salida suelta o el saldo rebajado.
// Solo se corrige la última parte mientras la deuda siga igual.
function ajustarParte(clave, parte, nueva) {
  const saldo = dato(ctx.v, parte.deuda);
  if (!saldo || saldo.ultimaParte !== clave || saldo.importe !== parte.resto || saldo.pagado || saldo.excel ||
      !dato(ctx.v, clave) || JSON.stringify(dato(ctx.v, clave)) !== JSON.stringify(parte))
    return 'Ha cambiado la deuda. Revisa primero el último pago parcial';
  const total = parte.importe + saldo.importe;
  if (nueva && (!nueva.pagado || nueva.con !== 'cuenta' || !(nueva.importe > 0 && nueva.importe < total)))
    return 'Comprueba el importe y que figure pagado. Para deshacerlo usa Quitar';
  const pendiente = { ...saldo, importe: total - (nueva?.importe ?? 0) };
  if (!nueva) {
    if (parte.anterior) pendiente.ultimaParte = parte.anterior;
    else { delete pendiente.ultimaParte; delete pendiente.principalDeuda; }
  }
  const salida = nueva ? {...parte,...nueva,resto:pendiente.importe,sitio:nueva.de === 'banco' ? 'banco' : nueva.sitio} : null;
  return guardar([[parte.deuda,pendiente],[clave,salida]]);
}
function quitarParte(p) {
  return boton('Quitar', async b => {
    if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = '¿Seguro? Toca otra vez'; return; }
    const error = await ajustarParte(p.clave,p.datos,null);
    if (error) decir(error);
  });
}
// La persona identifica el código. Nunca se propone una unión por cantidad o día.
function vincularPrestamo(p, sitio, opciones) {
  const antes = [...sitio.childNodes];
  const { f } = formulario({
    codigo: { titulo: p.datos.texto + ' · ' + euros(p.datos.importe), texto: '¿Qué préstamo es?', tipo: 'uno',
      ops: [['','Elige el código'], ...opciones.map(q => [q.deExcel, q.texto + ' · ' + euros(q.importe) + (q.vence ? ' · ' + larga(q.vence) : ' · sin fecha')])] },
  }, x => {
    const prestamo = opciones.find(q => q.deExcel === x.codigo);
    if (!prestamo) return 'Elige el préstamo que corresponde';
    if (p.datos.importe !== prestamo.importe) return 'No coincide lo pendiente. Comprueba los pagos antes de unirlos';
    return guardar([[p.clave, {...p.datos, excel: x.codigo}]]);
  }, { boton:'Vincular préstamo', dejar: () => sitio.replaceChildren(...antes) });
  sitio.replaceChildren(f); traer(sitio);
}
function compararDos(cont,g) {
  const panel=el('fieldset','grupoPago'), decision=el('div'), aviso=el('p','nota');
  panel.append(el('legend','',g.revision?'Revisar pagos de '+g.sitio:'Pagos de '+g.sitio+' del '+larga(g.fecha)));
  const decidir=usar=>{
    const vigente=ctx.d.gruposPago?.some(x=>x.clave===g.clave && x.ref===g.ref && x.estado===g.estado);
    if (!vigente) return decir('Los pagos han cambiado. Vuelve a abrir Otros pagos');
    return guardar([[g.clave,usar?{ref:g.ref,usar}:null]]);
  };
  if (g.estado==='cambio') {
    panel.append(el('p','nota','El grupo anterior ha cambiado. Contrasta los justificantes antes de retirar la decisión anterior.'),
      boton('Revisar decisión anterior',()=>decision.replaceChildren(
        boton('He comprobado el cambio. Retirar la decisión',()=>decidir(null)))),decision);
    cont.append(panel);
    return;
  }
  panel.append(el('p','nota',g.revision
    ? 'Hay importes que suman lo mismo. Comprueba los justificantes. Confirma solo si ningún pago se repite entre las dos listas.'
    : 'Los dos desgloses suman '+euros(g.importe)+' cada uno. Comprueba qué pagos acredita cada justificante.'));
  for (const [titulo,filas] of [['En el archivo',g.archivo],['A mano',g.manual]]) {
    panel.append(el('strong','',titulo));
    for (const p of filas) {
      const origen=p.donde || (g.revision && (p.sitio==='efectivo'?'Sin precisar':p.sitio));
      panel.append(el('p','nota',[p.texto,p.codigo,origen,hora(p.pagado),euros(p.importe)].filter(Boolean).join(' · ')));
    }
  }
  const opciones=g.revision ? {distintos:'Son pagos distintos'}
    : {archivo:'Contar solo el archivo',mano:'Contar solo los apuntes a mano',distintos:'Contar los cuatro pagos'};
  if (g.estado==='pendiente') {
    for (const [k,t] of Object.entries(opciones)) panel.append(boton(t,()=>{
      aviso.textContent=t+'. Solo se descuenta lo posterior al recuento. Se conservan todos los apuntes.';
      decision.replaceChildren(boton('Confirmar con los justificantes',()=>decidir(k)),
        boton('Cancelar',()=>{ aviso.textContent=''; decision.replaceChildren(); }));
    }));
    panel.append(aviso,decision);
  } else panel.append(el('p','nota','Decisión guardada · '+opciones[g.estado]),boton('Revisar desgloses',()=>decidir(null)));
  cont.append(panel);
}
function compararGrupo(cont,g) {
  if (g.doble) return compararDos(cont,g);
  const panel=el('fieldset','grupoPago');
  panel.append(el('legend','',g.id+' · '+euros(g.importe)+' · '+hora(g.cuando)));
  const decidir=claves=>{
    if (!ctx.d.gruposPago?.some(x=>x.clave===g.clave && x.ref===g.ref && x.estado===g.estado)) return decir('El pago ha cambiado. Vuelve a abrir Otros pagos');
    return guardar([[g.clave,claves ? {claves,ref:g.ref} : null]]);
  };
  if (g.estado!=='pendiente') {
    panel.append(el('p','nota',g.estado==='juntos'?(g.inverso?'Ya está contado en las salidas del archivo':'Ya está contado en las salidas a mano'):'Pago independiente'),
      boton('Revisar agrupación',()=>decidir(null)));
  } else {
    panel.append(el('p','nota',g.inverso?'¿Qué líneas del archivo forman este pago a mano?':'¿Qué salidas forman este pago? Marca solo las que consten en el justificante.'));
    const total=el('p','nota'), unir=boton('Son este pago',()=>decidir(elegidos().map(p=>p.clave)));
    const marcas=g.opciones.map(p=>{
      const campo=el('input'),label=el('label');
      campo.type='checkbox';
      campo.disabled=!p.compatible;
      label.append(campo,el('span','',[p.texto,euros(p.importe),p.sitio||p.de,hora(p.pagado),p.compatible?'':'revisar origen'].filter(Boolean).join(' · ')));
      panel.append(label);
      return campo;
    });
    const elegidos=()=>g.opciones.filter((p,i)=>marcas[i].checked && p.compatible);
    const repasar=()=>{
      const suma=elegidos().reduce((s,p)=>s+p.importe,0);
      total.textContent='Marcado '+euros(suma)+' de '+euros(g.importe);
      unir.disabled=suma!==g.importe || elegidos().length<2;
    };
    for (const campo of marcas) campo.addEventListener('change',repasar);
    repasar();
    panel.append(total,unir,boton('Es un pago independiente',()=>decidir([])));
  }
  cont.append(panel);
}
function pagos(cont) {
  for (const g of ctx.d.gruposPago??[]) compararGrupo(cont,g);
  // Lo pagado sale mientras reste: lo del banco, desde la hora de su saldo; lo demás, desde el recuento. Y lo que haya que aclarar.
  const caja = ctx.d.recuento?.cuando ?? '', saldo = (ctx.d.bancos ?? []).map((b) => b.cuando).sort()[0] ?? '', aclara = (k) => ctx.d.dudosos?.[k]?.length > 0 || Boolean(ctx.d.dudosos?.[k] && ctx.r?.porAclarar?.includes(k));
  const yaDicho = (p) => !p.variantes && p.datos.dicho === 'pagado';
  const pagos = lista(ctx.v, 'pago');
  const partesDe = Map.groupBy(pagos.filter(x=>x.datos.deuda),x=>x.datos.deuda);
  const sinDeuda = p => p.datos.deuda && ctx.v.get(p.datos.deuda)?.distintos.every(m=>!m.datos);
  const mios = pagos.filter((p) => sinDeuda(p) || ctx.d.pagosPorRevisar?.[p.clave] || p.datos.excel && p.datos.pagado || (yaDicho(p) ? ctx.d.yaEnLista?.includes(p.clave) || p.datos.vence >= ctx.hoy || aclara(p.clave) || ctx.r?.porAclarar?.includes(p.clave) : p.variantes || !p.datos.pagado || p.datos.pagado > (p.datos.de === 'banco' && saldo < caja ? saldo : caja) || aclara(p.clave) || ctx.r?.porAclarar?.includes(p.clave))).sort((a, b) => (a.datos.pagado || yaDicho(a) ? 1 : 0) - (b.datos.pagado || yaDicho(b) ? 1 : 0) || (a.datos.vence || '9').localeCompare(b.datos.vence || '9'));
  const banco = ctx.d.pagos.filter((p) => p.recibo && !mios.some((m) => m.clave === p.recibo) && !ctx.v.get(p.recibo)?.distintos.some((m) => m.datos)).map((p) => ({ clave: p.recibo, visto: p.visto, iguales: p.iguales, exacto: Boolean(p.banco), datos: { texto: p.texto, importe: p.importe, ...(p.iguales > 1 ? { iguales: p.iguales } : {}), ...(p.noEs ? { noSon: p.noEs } : {}) }, texto: `${p.texto}: ${euros(p.importe)}`, nota: `${p.banco ? `«${p.banco}». ` : ''}${p.iguales > 1 ? `Hay ${p.iguales} iguales. ` : ''}Falta la fecha`, botones: (corregir) => [boton('Completar', () => corregir())] }));
  // Los del Excel sin fecha se completan aquí, por su código. Dos sin código y con el mismo nombre no se distinguen, tenga fecha el otro o no: esos, en el Excel.
  const excel = ctx.d.pagos.filter((p) => p.deExcel && !p.vence && !p.pagado), solos = excel.filter((p) => ctx.d.pagos.filter((q) => q.deExcel === p.deExcel).length === 1 && !mios.some((m) => m.clave === DEL_EXCEL + p.deExcel || m.datos.excel === p.deExcel));
  const disponibles = ctx.d.pagos.filter(q => q.deExcel?.startsWith('#') && q.texto.startsWith('Préstamo por devolver ') &&
    !q.pagado && !q.variantes && q.importe > 0 && ctx.d.pagos.filter(r => r.deExcel === q.deExcel).length === 1 &&
    !mios.some(m => m.datos.excel === q.deExcel || m.clave === DEL_EXCEL + q.deExcel));
  const enlaces = (p, sitio) => {
    if (p.varios || p.clave.startsWith('pago|recibo ') || p.clave.startsWith(DEL_EXCEL)) return [];
    if (p.datos.excel) {
      const { excel, ...suelto } = p.datos;
      return [boton(p.datos.pagado ? 'Separar del pago' : 'Separar del préstamo', () => guardar([[p.clave,suelto]]))];
    }
    const coincidencias = ctx.d.pagosPorRevisar?.[p.clave] ?? [];
    if (coincidencias.length) return coincidencias.flatMap(q=>{
      const cual = [q.id,hora(q.cuando),q.origen].filter(Boolean).join(' · ');
      const marcar = distinto=>{
        const otrosPagos={...p.datos.otrosPagos};
        if (distinto) otrosPagos[q.ref]=true;
        else delete otrosPagos[q.ref];
        return guardar([[p.clave,{...p.datos,otrosPagos}]]);
      };
      if (q.distinto) return [boton('Pago distinto · '+cual+' · Rectificar',()=>marcar(false))];
      return [...(q.compatible ? [boton('Es el mismo pago · '+cual,()=>guardar([[p.clave,{...p.datos,excel:q.id}]]))] : []),
        boton('Es otro pago · '+cual,()=>marcar(true))];
    });
    return disponibles.length && !p.datos.pagado && !yaDicho(p) && p.datos.importe > 0 && p.datos.con === 'cuenta'
      ? [boton('Es el mismo préstamo', () => vincularPrestamo(p,sitio,disponibles))] : [];
  };
  const deE = solos.map((p) => ({ clave: DEL_EXCEL + p.deExcel, datos: { texto: p.texto, importe: p.importe, con: p.con }, texto: `${p.texto}: ${p.importe == null ? 'falta el importe' : euros(p.importe)}`, nota: `Del ${ctx.d.conLibro ? 'libro' : 'Excel'}. Falta la fecha: no está restado`, botones: (corregir) => [boton('Poner la fecha', () => corregir())] }));
  // El banco puede enseñar como pendiente uno ya pagado. Que haya un pago igual no lo prueba: se enseña y lo dice una persona.
  const igual = (p) => { const f = p.clave.match(/\d{4}-\d\d-\d\d/)[0], x = ctx.d.pagos.find((q) => q.pagado && q.importe === p.datos.importe && Math.abs(diasEntre(f, q.pagado.slice(0, 10))) <= 5); return x ? `. Hay un pago igual ya hecho el ${corta(x.pagado)}: ${x.texto}` : ''; };
  for (const p of banco) { p.nota += igual(p); p.botones = (corregir) => [boton('Completar', () => corregir()), boton('Ya está pagado', () => guardar([[p.visto, { clase: 'pagado', iguales: p.iguales, ...(p.exacto ? { exacto: true } : {}) }]]))]; }
  const vistos = (ctx.d.vistos ?? []).map((p) => ({ clave: p.recibo, datos: {}, texto: `${p.texto}: ${euros(p.importe)}`, nota: `${p.banco ? `«${p.banco}». ` : ''}Dicho aquí que ya está pagado`, botones: () => [quitar(p.visto, 'Sigue pendiente')] }));
  // Completado con la 56, sin el nombre del banco: se dice cuál es y se le apunta el nombre. La clave no cambia, y así dos aparatos hablan siempre del mismo pago.
  const dudaDe = (k) => { const { ya, con, todos } = ctx.d.losDeEseDia[k]; return `${todos.length ? 'Di cuál es en el banco. ' : ''}${con.length ? `${ya.length ? `Si es «${ya.join('» o «')}», que ya está completado, quita uno de los dos.` : 'Puede ser el mismo recibo que otro de estos. Si lo es, quita uno.'} Si no, toca «Son pagos distintos». ` : ''}`; };
  // Lo dicho en otro aparato de ese mismo recibo: al corregir o quitar el pago se retira, para que no vuelva a salir después como si valiera.
  const retira = (k) => { const q = ctx.d.dichoDe?.[k] ?? banco.find((b) => b.clave === k)?.visto; return q && ctx.v.get(q)?.distintos.some((m) => m.datos) ? [[q, null]] : []; };
  // Lo que se decida va en el propio pago (`dicho`), con su fecha: si otro aparato decide lo contrario sin verlo, quedan los dos y se pregunta.
  const di = (p, dicho) => () => guardar([[p.clave, { ...p.datos, dicho }], ...retira(p.clave)]);
  const chocan = (p) => Boolean(!p.varios && !p.datos.pagado && !yaDicho(p) && ctx.d.dichoDe?.[p.clave]), decide = (p) => (chocan(p) ? [boton('Ya está pagado', di(p, 'pagado')), boton('Hay que pagarlo', di(p, 'pagar'))] : yaDicho(p) ? [boton('Hay que pagarlo', di(p, 'pagar'))] : []);
  // Dos aparatos con datos distintos: se enseñan los dos y se elige de un toque. Qué recibo es solo se conserva si en eso están de acuerdo.
  const comoEs = (x) => !x ? 'quitado' : x.dicho === 'pagado' ? 'ya está pagado' : `${x.importe == null ? 'sin importe' : euros(x.importe)}, ${x.pagado ? `pagado el ${hora(x.pagado)}${x.de === 'banco' ? ' por el banco' : x.sitio === 'casa' ? ' de casa' : x.sitio === 'estanco' ? ' del estanco' : ''}` : x.vence ? `hasta el ${larga(x.vence)}` : 'sin fecha'}${x.con === 'aparte' ? `, con ${x.conQue}` : ''}`;
  // Elegir solo una de las líneas podría juntar la deuda de un aparato con
  // el pago de otro. Se muestran únicamente parejas que cuadren.
  const resolverRecibo = p => {
    const altas = ctx.d.recibosAntiguos?.[p.clave];
    if (altas) {
      const separar = () => {
        let n=1;
        const lineas=altas.map((x,i)=>{
          if (!i) return [p.clave,x];
          let k;
          do { k=p.clave.replace(/ \d+$/, ' '+(++n)); } while (ctx.v.has(k));
          return [k,x];
        });
        return guardar(lineas);
      };
      return [...altas.filter((d,i)=>altas.findIndex(x=>JSON.stringify(d)===JSON.stringify(x))===i)
        .map(d=>boton('Solo uno · ' + d.texto + ' · ' + comoEs(d),()=>guardar([[p.clave,d]]))),
        boton(altas.length===2 ? 'Son dos recibos' : 'Son ' + altas.length + ' recibos',separar)];
    }
    const pagado = p.variantes?.find(q=>q.datos?.dicho==='pagado');
    if (!pagado || !p.variantes.some(q=>!q.datos)) return null;
    return [boton('Mantener como pagado',()=>guardar([[p.clave,pagado.datos],...retira(p.clave)])),
      quitar(p.clave,'Mantener quitado',retira(p.clave))];
  };
  // Dos operaciones sucesivas pueden haberse cruzado. Recorrer la cadena
  // desde la última salida y volver a calcular cada saldo desde el principal.
  const recomponer = (padre, deudas) => {
    if (deudas.length < 2 || deudas.some(q=>!q.datos || q.datos.pagado)) return null;
    const partes = lista(ctx.v,'pago').filter(q=>q.datos.deuda===padre);
    if (!partes.length || partes.some(q=>q.varios)) return null;
    const totales = new Set([...partes,...deudas].map(q=>q.datos.principalDeuda).filter(Number.isSafeInteger));
    const ultimas = partes.filter(q=>!partes.some(r=>r.datos.anterior===q.clave));
    if (totales.size!==1 || ultimas.length!==1) return [];
    const [principal] = totales, camino=[];
    let cursor = ultimas[0];
    while (cursor && !camino.includes(cursor)) {
      camino.unshift(cursor);
      cursor=partes.find(q=>q.clave===cursor.datos.anterior);
    }
    if (cursor || camino.length!==partes.length) return [];
    let resto=principal, anterior=null;
    const cambios = camino.map(q=>{
      resto-=q.datos.importe;
      const nueva = {...q.datos,anterior,resto,principalDeuda:principal};
      anterior=q.clave;
      return [q.clave,nueva];
    });
    if (resto<=0) return [];
    const opciones=new Map();
    for (const {datos:d} of deudas) {
      const texto = 'Vale: ' + d.texto + ' · pagado ' + euros(principal-resto) + ' · quedan ' + euros(resto) +
        (d.vence ? ' hasta el ' + larga(d.vence) : ' sin fecha');
      const saldo = {...d,importe:resto,principalDeuda:principal,ultimaParte:anterior};
      opciones.set(texto,boton(texto,()=>guardar([[padre,saldo],...cambios])));
    }
    return [...opciones.values()];
  };
  // Solo recuperar el saldo retirado si corresponde exactamente a estas
  // partes. Un historial contradictorio sigue pendiente de revisión.
  const recuperable = clave => {
    const retiradas = ctx.v.get(clave);
    if (retiradas?.ids.length !== 1 || retiradas.distintos[0].datos) return null;
    const ids = retiradas.distintos[0].antes ?? [];
    const anteriores = (ctx.manuales ?? []).filter(m=>m.clave===clave && ids.includes(m.id));
    const saldo = anteriores[0]?.datos;
    if (!saldo?.ultimaParte || saldo.pagado || saldo.importe <= 0 ||
        !Number.isSafeInteger(saldo.principalDeuda) ||
        ids.some(id=>!anteriores.some(m=>m.id===id)) ||
        anteriores.some(m=>JSON.stringify(m.datos)!==JSON.stringify(saldo))) return null;
    const partes = new Map((partesDe.get(clave) ?? []).map(x=>[x.clave,x]));
    let total = saldo.importe, k = saldo.ultimaParte;
    while (k) {
      const parte = partes.get(k);
      if (!parte || parte.varios || !parte.datos.pagado || parte.datos.resto !== total ||
          parte.datos.principalDeuda !== saldo.principalDeuda || !(parte.datos.importe>0)) return null;
      total += parte.datos.importe;
      partes.delete(k);
      k = parte.datos.anterior;
    }
    return !partes.size && total === saldo.principalDeuda ? saldo : null;
  };
  const conflictoParte = p => {
    if (sinDeuda(p)) {
      const clave = p.datos.deuda, saldo = recuperable(clave);
      if (saldo?.ultimaParte !== p.clave) return [];
      return [boton('Recuperar deuda', () => guardar([[clave,saldo]]))];
    }
    const esParte = Boolean(p.datos.deuda);
    const raiz = esParte ? p.datos.deuda : p.clave;
    const conjunto = recomponer(raiz,ctx.v.get(raiz)?.distintos ?? []);
    if (conjunto) return esParte ? [] : conjunto;
    const hija = esParte ? p.clave : p.datos.ultimaParte;
    if (!hija) return null;
    const padre = esParte ? p.datos.deuda : p.clave;
    const salidas = ctx.v.get(hija)?.distintos ?? [], deudas = ctx.v.get(padre)?.distintos ?? [];
    if (salidas.length <= 1 && deudas.length <= 1) return null;
    if (!esParte) return [];
    const opciones = [];
    for (const {datos:s} of salidas) for (const {datos:d} of deudas) {
      if (!d || d.pagado || (s ? s.deuda !== padre || d.ultimaParte !== hija || s.resto !== d.importe : d.ultimaParte === hija)) continue;
      const texto = s ? comoEs(s) : 'parte quitada';
      opciones.push(boton('Vale: ' + texto + ' · quedan ' + euros(d.importe) + (d.vence ? ' hasta el ' + larga(d.vence) : ''), () =>
        guardar([[padre,d],[hija,s]])));
    }
    return opciones;
  };
  const elige = (p) => { const hay = (p.variantes ?? []).filter((q) => q.datos), mismo = new Set(hay.map(({ datos: x }) => JSON.stringify([x.es, x.noSon, x.distinto]))).size === 1;
    return [...new Map(hay.map((q) => [`Vale: ${comoEs(q.datos)}`, q.datos]))].map(([t, { es, noSon, distinto, ...x }]) => boton(t, () => guardar([[p.clave, { ...x, ...(mismo ? { ...(es ? { es } : {}), ...(noSon ? { noSon } : {}), ...(distinto ? { distinto } : {}) } : {}) }], ...retira(p.clave)]))); };
  const decir = (p) => { const xs = ctx.d.dudosos?.[p.clave]; if (!xs || !aclara(p.clave) || (p.varios && !p.cual)) return [];
    const { es, noSon, iguales, distinto, ...resto } = p.datos, suyos = ctx.d.losDeEseDia[p.clave], dist = !p.cual && distinto ? { distinto } : {}, solos = [...new Map(xs.map((r) => [nombreRecibo(r.recibo), r]))];
    const di = (que) => guardar([[p.clave, { ...resto, ...dist, ...que }]]), junta = (...ys) => [...new Set(ys.flat().filter(Boolean))].sort(), lleva = p.cual ? {} : { ...(es ? { es } : {}), ...(iguales ? { iguales } : {}), ...(noSon ? { noSon } : {}) };
    return [...solos.map(([nom, r]) => boton(`Es «${r.banco}»`, () => di({ es: nom, ...(r.iguales > 1 ? { iguales: r.iguales } : {}), ...(solos.length > 1 && nombreRecibo(p.clave) ? { noSon: junta(solos.map(([x]) => x).filter((x) => x !== nom)) } : {}) }))),
      ...(suyos.todos.length ? [boton(suyos.mudo ? 'Es el que sale sin nombre' : 'No es ninguno', () => di({ noSon: junta(p.cual ? [] : [noSon, es].flat(), suyos.todos) }))] : []),
      ...(suyos.con.length ? [boton('Son pagos distintos', () => di({ ...lleva, distinto: junta(dist.distinto, suyos.con) }))] : [])]; };
  conLista(cont, { nuevo: 'Apuntar otro pago', vacio: true, items: [...banco, ...deE, ...mios.map((p) => ({ ...p, texto: `${p.datos.texto}: ${p.varios && !p.cual ? 'hay dos datos distintos' : p.datos.importe == null ? 'falta el importe' : euros(p.datos.importe)}`,
    nota: (sinDeuda(p) ? 'Se quitó la deuda. ' : partesDe.has(p.clave) ? 'Para quitar la deuda revisa primero las partes pagadas. ' : '') + (p.datos.excel ? 'Vinculado a ' + p.datos.excel + '. ' : '') + ((n) => (n && !p.varios ? `«${n}». ` : ''))(p.datos.es ?? nombreRecibo(p.clave)) + (aclara(p.clave) ? dudaDe(p.clave) : '') + (chocan(p) ? 'En otro aparato se ha dicho que ya está pagado. Di cuál vale. ' : '') + (yaDicho(p) ? 'Dicho aquí que ya está pagado' : p.variantes ? `${p.variantes.map((q) => `${q.quien}: ${comoEs(q.datos)}`).join(' · ')}` : p.datos.pagado ? `Pagado el ${hora(p.datos.pagado)}` : `${p.datos.vence ? `Hasta el ${larga(p.datos.vence)}` : 'Falta la fecha'}${p.datos.con === 'aparte' ? ` · con ${p.datos.conQue}` : p.datos.con ? '' : ' · no dice con qué dinero'}`),
    botones: (corregir, sitio) => resolverRecibo(p) ?? conflictoParte(p) ?? [...enlaces(p, sitio), ...(!p.varios && !p.datos.pagado && !yaDicho(p) && p.datos.con === 'cuenta' && p.datos.importe > 1 && !p.clave.startsWith('pago|recibo ') && !p.clave.startsWith(DEL_EXCEL) && !p.datos.excel ? [boton('He pagado una parte', () => parteDePago(p, sitio))] : []), ...decide(p), ...elige(p), ...decir(p), ...(yaDicho(p) ? [] : [boton(p.datos.pagado ? 'Corregir' : 'Corregir o marcar pagado', () => corregir())]), ...(p.datos.deuda ? [quitarParte(p)] : partesDe.has(p.clave) ? [] : [quitar(p.clave, 'Quitar', retira(p.clave))])] })), ...vistos],
  formu: (clave, v, dejar) => formulario({
    texto: { titulo: clave ? 'Corrigiendo · ' + v.texto : 'Pago nuevo', texto: '¿Qué hay que pagar?', valor: v.texto }, importe: { texto: 'Importe', tipo: 'euros', valor: v.importe, nota: 'Si no lo sabes, déjalo vacío: la cuenta saldrá incompleta.' },
    vence: { texto: '¿Hasta qué día se puede pagar?', tipo: 'dia', valor: v.vence }, con: { texto: '¿Con qué dinero se paga?', tipo: 'uno', ops: CON, valor: v.con ?? '' },
    conQue: { texto: '¿Con cuál?', valor: v.conQue, si: (x) => x.con === 'aparte', nota: 'Por ejemplo: la caja de esa mañana.' },
    ya: { texto: 'Ya está pagado', tipo: 'si', valor: v.pagado }, pagado: { texto: '¿Cuándo se pagó?', tipo: 'momento', valor: v.pagado ?? yaSon(), si: (x) => x.ya }, de: { texto: '¿De dónde salió?', tipo: 'uno', ops: [['caja', 'En efectivo'], ['banco', 'Por el banco']], valor: v.de ?? 'caja', si: (x) => x.ya && x.con !== 'aparte' },
    sitio: { texto: '¿De qué sitio?', tipo: 'uno', ops: [['', 'Sin precisar'], ['casa', 'Casa'], ['estanco', 'Estanco']], valor: v.sitio ?? '', si: (x) => x.ya && x.con !== 'aparte' && x.de === 'caja' },
  }, (x) => {
    if (!x.texto) return 'Pon qué es';
    if (x.con === 'aparte' && !x.conQue) return 'Di con qué dinero se paga';
    if (x.ya && !x.pagado) return 'Pon cuándo se pagó';
    if (x.ya && x.pagado > yaSon()) return 'Ese momento todavía no ha llegado';
    const raro = lejos(x.vence, 'El último día para pagar') ?? (x.ya ? lejos(x.pagado, 'El día en que se pagó') : null); if (raro) return raro;
    // Qué recibo es se conserva al corregir. Si dos aparatos no están de acuerdo, no: se vuelve a preguntar.
    const { ya, ...resto } = x, mio = mios.find((m) => m.clave === clave), { es, noSon, iguales, distinto } = mio?.varios ? { iguales: nombreRecibo(clave) && mio.datos.iguales } : mio?.datos ?? v;
    if (v.deuda) return ajustarParte(clave, v, resto);
    if (v.ultimaParte) {
      if (x.importe !== v.importe || x.con !== v.con) return 'Corrige primero la parte pagada para no cambiar el total';
      resto.ultimaParte=v.ultimaParte;
      resto.principalDeuda=v.principalDeuda;
    }
    return guardar([[clave ?? nuevaClave('pago'), { ...resto, ...(v.excel ? { excel: v.excel } : {}), ...(es ? { es } : {}), ...(iguales ? { iguales } : {}), ...(noSon ? { noSon } : {}), ...(distinto ? { distinto } : {}), ...(clave && !x.ya && (mio?.datos.dicho || retira(clave).length) ? { dicho: 'pagar' } : {}), vence: x.vence || null, con: x.con || null }], ...(clave ? retira(clave) : [])]);
  }, { dejar }).f });
}

// ---- Dinero que entra o cambia de sitio
const QUE = [['recojo', 'Recogida de una máquina'], ['aCasa', 'Dinero que se lleva del estanco a casa'], ['aEstanco', 'Dinero que se lleva de casa al estanco'], ['alBanco', 'Efectivo que se lleva al banco'], ['delBanco', 'Efectivo que se saca del banco'], ['entra', 'Dinero que entra y no es una venta']];
function mueve(cont) {
  // Sin ningún archivo no se sabe cómo se llaman: se apunta de todas juntas.
  const vistas = (ctx.d.huchas ?? []).concat(ctx.d.recogidas ?? []).filter((x) => !x.junto && !x.junta).map((x) => x.maquina), maquinas = vistas.length ? [...new Set(vistas)].sort() : [JUNTO.hucha];
  const EFECTIVO = [['', 'No lo sé'], ['casa', 'En casa'], ['estanco', 'En el estanco']], deSitio = (x) => ['alBanco', 'delBanco', 'recojo'].includes(x.que) || (x.que === 'entra' && x.en === 'caja');
  const describe = m => !m ? 'quitado' : [QUE.find(([k])=>k===m.que)?.[1], m.texto, m.maquina, m.sitio, m.en, m.queda==='si'?'queda dinero':m.queda==='no'?'vaciada':'', euros(m.importe), hora(m.cuando)].filter(Boolean).join(' · ');
  const comparar = m => (ctx.d.porRevisar?.[m.clave] ?? []).flatMap(q=>{
    const respuesta = valor=>{
      const cotejo = {...m.datos.cotejo};
      if (valor) cotejo[q.ref]=valor;
      else delete cotejo[q.ref];
      return guardar([[m.clave,{...m.datos,cotejo}]]);
    };
    const cual = q.codigo+' · '+hora(q.cuando)+' · '+euros(q.importe)+' · '+q.sitio;
    if (q.eleccion==='mismo' || q.eleccion==='otro') {
      const texto = q.eleccion==='mismo' ? 'Mismo movimiento' : 'Movimiento distinto';
      return [boton(texto+' · '+cual+' · Rectificar',()=>respuesta(null))];
    }
    return [...(q.compatible ? [boton('Es el mismo · '+cual,()=>respuesta('mismo'))] : []),
      boton('Es otro · '+cual,()=>respuesta('otro'))];
  });
  const items = lista(ctx.v, 'mueve').filter((m) => ctx.d.porRevisar?.[m.clave] || m.varios || m.datos.cuando > (ctx.d.recuento?.cuando ?? '')).sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando));
  conLista(cont, { nuevo: 'Apuntar otro', items: items.map((m) => m.varios ? { ...m, texto:'El movimiento tiene dos versiones', nota:'Elige cuál vale para cerrar la cuenta',
      botones: () => m.variantes.map(q=>boton('Vale: ' + describe(q.datos),()=>guardar([[m.clave,q.datos]]))) }
    : ({ ...m, texto: `${m.datos.que === 'entra' ? m.datos.texto : m.datos.que === 'recojo' ? (m.datos.junta ? 'Recogido de las máquinas' : `Recogido de ${m.datos.maquina}`) : QUE.find(([k]) => k === m.datos.que)[1]}: ${euros(m.datos.importe)}`, nota: `${hora(m.datos.cuando)} · ${m.quien}`, botones: (corregir) => [...comparar(m),boton('Corregir', () => corregir()), quitar(m.clave)] })),
    formu: (clave, v, dejar) => formulario({
      que: { texto: '¿Qué ha pasado?', tipo: 'uno', ops: QUE, valor: v.que ?? 'aCasa', nota: 'De casa al estanco, o al revés, no cambia cuánto dinero hay: solo dónde está.' }, texto: { texto: '¿Qué es?', valor: v.texto, si: (x) => x.que === 'entra', nota: 'Por ejemplo, un préstamo. Las ventas no se apuntan aquí: vienen en los archivos.' },
      maquina: { texto: '¿De qué máquina?', tipo: 'uno', ops: [...(maquinas.length > 1 ? [['', 'Elige una']] : []), ...[...new Set([...maquinas, ...(v.maquina ? [v.maquina] : [])])].map((m) => [m, m])], valor: v.maquina ?? (maquinas.length > 1 ? '' : maquinas[0]), si: (x) => x.que === 'recojo' },
      importe: { texto: 'Importe', tipo: 'euros', valor: v.importe }, cuando: { texto: '¿Cuándo?', tipo: 'momento', valor: v.cuando ?? yaSon() }, en: { texto: '¿Dónde ha entrado?', tipo: 'uno', ops: [['caja', 'En efectivo'], ['banco', 'En el banco']], valor: v.en ?? 'caja', si: (x) => x.que === 'entra' },
      sitio: { texto: '¿En casa o en el estanco?', tipo: 'uno', ops: EFECTIVO, valor: v.sitio ?? '', si: deSitio },
      queda: { texto: '¿Queda dinero dentro de la máquina?', tipo: 'uno', ops: [['', 'Elige una'], ['no', 'No, la he vaciado'], ['si', 'Sí, solo he cogido una parte']], valor: v.queda ?? '', nota: 'Sin contar los tubos del cambio. Cuando llegue el archivo de recaudaciones, vale el archivo.', si: (x) => x.que === 'recojo' },
      ya: { texto: 'Ya ha llegado: no es una promesa', tipo: 'si', valor: !!clave && v.que === 'entra', si: (x) => x.que === 'entra' },
    }, ({ ya, ...x }) => (x.importe == null ? 'Pon el importe' : !x.cuando ? 'Pon cuándo' : x.cuando > yaSon() ? 'Ese momento todavía no ha llegado' : x.que === 'recojo' && !x.maquina ? 'Di de qué máquina' : x.que === 'recojo' && !x.queda ? 'Di si queda dinero dentro' : x.que === 'entra' && !x.texto ? 'Pon qué es' : x.que === 'entra' && !ya ? 'Marca que ya ha llegado. Si todavía no lo tenéis, no lo apuntes' : guardar([[clave ?? nuevaClave('mueve'), x.que === 'recojo' ? { ...x, ...(x.maquina === JUNTO.hucha ? { junta: true } : {}) } : (({ maquina, queda, ...y }) => y)(x)]])), { dejar }).f });
}

// ---- Entradas y salidas de la caja que el concepto no explica (S7, S13), y lo que se recuerda de cada concepto (S15)
const CUENTAN = ['guardado', 'prestamo']; // suman dinero: valen solo para esa vez. Lo demás se recuerda para el mismo concepto
// Los mismos que mira la cuenta: de lo que ya no cuenta no se pregunta.
const porExplicar = () => (ctx.r?.movs ?? []).filter((m) => (m.importe > 0 || (!m.clase && !m.alBanco) || m.aMano));
const recordados = () => [...lista(ctx.v, 'concepto'), ...lista(ctx.v, 'entrada')].sort((a, b) => a.clave.localeCompare(b.clave));
function salidas(cont) {
  const ul = el('ul', 'puestos'), hay = porExplicar(), viejos = recordados();
  if (hay.length) cont.append(el('p', 'nota', 'De lo que sale, solo sigue contando lo guardado. De lo que entra, solo cuenta un préstamo: el cambio ya estaba contado.'), ul);
  for (const m of hay.sort((a, b) => (a.clase ? 1 : 0) - (b.clase ? 1 : 0) || b.cuando.localeCompare(a.cuando))) {
    const li = el('li'), bs = el('div', 'botones'), entra = m.importe > 0, mismo = m.concepto && claveConcepto(m.concepto, entra);
    for (const [k, t] of Object.entries(entra ? ENTRAN : CLASES)) bs.append(boton(t, () => guardar(CUENTAN.includes(k) || !mismo ? [[m.clave, { clase: k }]] : [[m.clave, null], [mismo, { clase: k }]]), m.clase === k ? 'corto puesto' : 'corto'));
    li.append(el('b', '', `${entra ? 'Entró' : 'Salió'} ${euros(Math.abs(m.importe))}: ${m.texto}`), el('small', '', `${hora(m.cuando)}${m.concepto ? ` · ${m.etiqueta}` : ' · sin concepto'}${m.clase && !m.aMano ? ` · por el concepto: ${nombreClase(m).toLowerCase()}` : ''}`), bs); ul.append(li);
  }
  if (!viejos.length) return;
  const lo = el('ul', 'puestos');
  for (const x of viejos) {
    const li = el('li'), bs = el('div', 'botones'), entra = x.clave.startsWith('entrada|');
    for (const [k, t] of Object.entries(entra ? ENTRAN : CLASES)) if (!CUENTAN.includes(k)) bs.append(boton(t, () => guardar([[x.clave, { clase: k }]]), !x.varios && x.datos.clase === k ? 'corto puesto' : 'corto'));
    bs.append(quitar(x.clave, 'Olvidar')); li.append(el('b', '', `«${x.clave.split('|').slice(1).join('|')}»`), el('small', '', `${entra ? 'cuando entra' : 'cuando sale'} · ${x.quien}`), bs); lo.append(li);
  }
  cont.append(plegable('recordados', 'Conceptos recordados', `${viejos.length}`, [el('p', 'nota', 'Lo que se dijo de un concepto vale para las próximas veces. Aquí se cambia o se olvida.'), lo]));
}

// ---- Efectivo ingresado en el banco (S12)
function ingresos(cont) {
  const ul = el('ul', 'puestos'); cont.append(el('p', 'nota', '¿Ese dinero sigue contado en el efectivo de la aplicación? Di que no si lo sacaste antes de contar el dinero, o si no era del estanco: así no se resta otra vez.'), ul);
  for (const x of [...ctx.d.ingresados].reverse()) {
    const li = el('li'), bs = el('div', 'botones');
    for (const [k, t] of [['dentro', 'Sí, descontarlo'], ['fuera', 'No, ya está fuera']]) bs.append(boton(t, () => guardar([[x.clave, { clase: k }]]), x.de === k ? 'corto puesto' : 'corto'));
    const detalle=x.cuenta ? ' · Cuenta '+x.cuenta+(x.n!=null ? ' · Apunte '+x.n : '') : '';
    const estado=x.motivo || (x.aMano ? 'dicho a mano' : x.de ? 'quitado solo: es un ingreso en cajero posterior al recuento' : 'sin decir: puede estar dos veces');
    li.append(el('b', '', larga(x.dia)+': '+euros(x.importe)), el('small', '', estado+detalle), bs); ul.append(li);
  }
}

// ---- Dinero que entra en el banco y no es de ventas ni efectivo ingresado. No cambia la cuenta: ya está en el saldo.
function entraron(cont) {
  const ul = el('ul', 'puestos'); cont.append(el('p', 'nota', '¿De dónde salió este dinero? Ya está en el saldo del banco, así que la cuenta no cambia. Si es un préstamo, apunta en «Otros pagos» cuándo hay que devolverlo.'), ul);
  for (const x of [...ctx.d.entraron].reverse()) {
    const li = el('li'), bs = el('div', 'botones'); for (const [k, t] of Object.entries(ENTRO)) bs.append(boton(t, () => guardar([[x.clave, { clase: k }]]), x.de === k ? 'corto puesto' : 'corto'));
    li.append(el('b', '', `${larga(x.dia)}: ${euros(x.importe)}${x.cuenta ? `, cuenta ···${x.cuenta}` : ''}`), el('small', '', x.de === 'prestamo' ? 'un préstamo: la devolución se apunta en «Otros pagos»' : x.de ? 'dicho a mano' : x.antes ? `sin decir. Antes se dijo de uno igual: ${x.antes.map((k) => ENTRO[k]?.toLowerCase() ?? k).join(' y ')}` : 'sin decir'), bs); ul.append(li);
  }
}

// ---- Bizum que no son de una venta (S24). Nunca se pregunta: solo se puede decir.
function bizums(cont) {
  const ul = el('ul', 'puestos'); cont.append(el('p', 'nota', 'Un Bizum de una venta está apuntado en la caja, pero el dinero está en el banco. Por eso se quita de la caja hasta que la cuentas. Si uno no es de una venta, dilo y no se quita.'), ul);
  for (const x of [...ctx.d.bizums].sort((a, b) => b.dia.localeCompare(a.dia))) {
    const li = el('li'), bs = el('div', 'botones'); bs.append(boton(x.fuera ? 'Sí era una venta' : 'No es una venta', () => guardar([[x.clave, { clase: x.fuera ? 'venta' : 'fuera' }]]), 'corto'));
    li.append(el('b', '', `${larga(x.dia)}: ${euros(x.importe)}`), el('small', '', x.fuera ? 'no es una venta: no se quita de la caja' : 'cuenta como una venta'), bs); ul.append(li);
  }
}

// ---- Las filas de la sección. `falta` sale en rojo.
function filas() {
  const { v, d, r } = ctx, F = [], falla = (re) => r.incompleta.some((t) => re.test(t)), ya = pagadas(v), s = lista(v, 'saca').filter((x) => !ya.has(x.datos.pago)).sort((a, b) => a.datos.pago.localeCompare(b.datos.pago))[0]?.datos;
  const pon = (id, titulo, montar, texto, falta = false) => F.push({ id, titulo, montar, texto, falta });
  const E = (d.saca?.excel || d.saca?.facturas) && d.saca, tE = E && (E.oficial?.importe ?? E.lineas.reduce((q, l) => (q === null || l.importe == null ? null : q + l.importe), 0)), dudaE = falla(/^Cuánto es la saca/), DEL = E?.facturas ? ', de las facturas de Logista' : d.conLibro ? ', del libro' : ', del Excel';
  if (E) pon('saca', 'La saca', saca, `${larga(E.pago)}${dudaE || tE == null ? ', sin cerrar' : `, ${euros(tE)}`}${DEL}`, dudaE || tE == null);
  else pon('saca', 'La saca', saca, !s ? 'falta' : `${larga(s.pago)}${importeSaca(s) == null ? ', falta el importe' : `, ${euros(importeSaca(s))}`}`, !s || importeSaca(s) == null);
  const c0 = lista(v, 'corte').sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando))[0]?.datos, sinC0 = falla(/^El corte cero/);
  pon('corte', 'Corte cero', corte, d.revisarCorte ? 'revisar las horas' : sinC0 ? 'falta' : c0 ? `el del ${corta(c0.cuando)}` : 'al pagar la saca', sinC0 || Boolean(d.revisarCorte));
  pon('recuento', 'Arqueo: contar el dinero', recuento, r.revisarRecogidas ? 'revisa la última recogida' : sinC0 ? 'sirve el corte cero' : !d.recuento ? 'falta' : d.recuento.importe == null ? `falta ${d.recuento.sinSaber?.toLowerCase() ?? ''}` : `${corta(d.recuento.cuando)}, ${euros(d.recuento.importe)}${d.recuento.excel ? DEL : d.recuento.pagada ? ', del corte cero' : ''}`, !!r.revisarRecogidas || d.recuento?.importe == null || falla(/^Cuánto marcaba/));
  pon('cambio', 'Cambio que no se toca', cambio, d.cambio ? `${euros(d.cambio.importe)}${d.cambio.excel ? DEL : ''}` : 'falta', !d.cambio);
  const ft = falla(/^Previsión de (la tienda|ventas)/);
  pon('tienda', 'Previsión de la tienda', prevision('tienda'), ft ? 'falta' : d.saca ? 'puesta' : 'después de la saca', ft && Boolean(d.saca));
  for (const h of d.huchas ?? []) if (d.saca && !h.junto && diasEntre(h.cuando, d.saca.pago) > 1) { const rec = dato(v, `recoge|${h.maquina}`)?.dia, f = r.incompleta.some((t) => t.startsWith(`Previsión de ${h.maquina} del`)); pon(`maquina ${h.maquina}`, `Previsión de ${h.maquina}`, prevision(h.maquina), f ? 'falta' : rec ? `se recoge el ${corta(rec)}` : 'sin día de recogida', f); }
  if (ctx.lecturas.some((l) => l.tipo === 'cierre' || l.tipo === 'ventas')) pon('media', 'Media de tus ventas', media, 'media, no motor');
  const pend = d.pagos.filter((p) => !p.pagado), sinF = pend.filter((p) => !p.vence).length, cual = Object.keys(d.dudosos ?? {}).filter((k) => d.dudosos[k].length || r.porAclarar?.includes(k)).length;
  pon('pagos', 'Otros pagos', pagos, cual ? `${cual} por decir cuál es` : !pend.length ? 'ninguno' : sinF ? `${pend.length}, ${sinF} sin fecha` : `${pend.length}`, sinF + cual > 0);
  pon('mueve', 'Dinero que entra o cambia de sitio', mueve, '');
  const mov = porExplicar(), sin = mov.filter((m) => !m.clase).length, ing = d.ingresados ?? [], duda = ing.filter((x) => !x.de || x.pendiente).length;
  if (mov.length || recordados().length) pon('salidas', 'Entradas y salidas de la caja', salidas, sin ? `${sin} sin explicar` : mov.length ? 'explicadas' : '', sin > 0);
  if (ing.length) pon('ingresos', 'Ingresos en el banco', ingresos, duda ? `${duda} sin decir` : `${ing.length}`, duda > 0);
  const en = d.entraron ?? [], sinDe = en.filter((x) => !x.de).length;
  if (en.length) pon('entraron', 'Dinero que ha entrado en el banco', entraron, sinDe ? `${sinDe} sin decir` : `${en.length}`, sinDe > 0);
  const bz = d.bizums ?? [], noVenta = bz.filter((x) => x.fuera).length;
  if (bz.length) pon('bizum', 'Bizum recibidos', bizums, noVenta ? `${noVenta} no ${noVenta === 1 ? 'es una venta' : 'son ventas'}` : `${bz.length}`);
  const prox = lista(v, 'fiesta').map((x) => x.clave.split('|')[1]).filter((f) => f >= ctx.hoy).sort()[0];
  pon('fiestas', 'Fiestas locales', fiestas, prox ? `la próxima, ${larga(prox)}` : '');
  return F;
}

// Pinta la lista. Un formulario abierto no se toca, para no borrar lo que se está escribiendo.
export function pintarMano(nuevo) {
  ctx = nuevo;
  const sitio = document.getElementById('filasMano'), hay = filas();
  for (const [id, f] of montadas) if (!hay.some((x) => x.id === id)) { f.caja.remove(); montadas.delete(id); }
  for (const x of hay) {
    let f = montadas.get(x.id);
    if (!f) {
      const caja = el('details', 'fila'), s = el('summary', 'linea'), dentro = el('div', 'cuerpo'); f = { caja, texto: el('span') };
      s.append(el('span', '', x.titulo), f.texto); caja.append(s, dentro);
      f.montar = () => { if (x.id === 'pagos') f.vista = ctx.v; dentro.replaceChildren(); x.montar(dentro); };
      caja.addEventListener('toggle', () => { if (!caja.open) { dentro.replaceChildren(); pintarMedias(); return; } decir(''); f.montar(); for (const o of montadas.values()) if (o !== f) o.caja.open = false; });
      montadas.set(x.id, f);
    }
    f.falta = x.falta; f.texto.textContent = x.texto; f.texto.className = x.falta ? 'duda' : 'nota'; sitio.append(f.caja);
  }
  const falta = hay.filter((x) => x.falta);
  document.getElementById('resumenMano').textContent = falta.length ? `Falta: ${falta.map((x) => x.titulo.toLowerCase()).join(', ')}` : '';
}
// Devuelve si había algo que poner a mano. Si no, lo que falta viene en los archivos.
export function abrirLoQueFalta() {
  const pendientes = ctx?.d?.ingresados?.some(x=>x.pendiente);
  const f = pendientes ? montadas.get('ingresos') : [...montadas.values()].find((x) => x.falta);
  if (!f) return false;
  document.getElementById('detalleMano').open = true; f.caja.open = true;
  // Sin decir quién apunta no se puede guardar: se enseña eso primero.
  traer(document.getElementById('quienMano').value ? f.caja : document.getElementById('detalleMano'));
  return true;
}
// Abre una fila por su nombre. Devuelve la fila, o nada si no está.
export function abrirFila(id) { const f = montadas.get(id); if (!f) return null; document.getElementById('detalleMano').open = true; if (f.caja.open && tocaPoner(id)) f.montar(); f.caja.open = true; return f.caja; }
export function olvidarMano() { ctx = null; olvidarMedias(); montadas.clear(); abiertas.clear(); document.getElementById('filasMano').replaceChildren(); document.getElementById('resumenMano').textContent = ''; decir(''); }
