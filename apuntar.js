// Formularios para poner a mano lo que no viene en ningún archivo. Solo pantalla: guardar y calcular lo hacen otros.
import { aCentimos, euros, corta, larga, dia, sumarDias, diasEntre } from './dinero.js';
import { dato, lista, previsto, festivo, claveConcepto } from './mano.js';
import { CLASES } from './archivos.js';
import { tabla, aceptar, claveAparte, APROBADA, SEMANAS } from './prevision.js';

export const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
const cifra = (c) => (c == null ? '' : euros(c).replace(' €', ''));
const hora = (t) => `${corta(t)} a las ${t.slice(11, 16)}`;
let ctx = null, n = 0;
const montadas = new Map(); // id de la fila -> { caja, texto, montar }

// ---- Piezas de formulario
function campo(c) {
  const caja = el('div', c.tipo === 'si' ? 'si' : ''), id = `m${n += 1}`, l = el('label', '', c.texto); l.htmlFor = id;
  const i = el(c.tipo === 'uno' ? 'select' : 'input'); i.id = id; i.autocomplete = 'off';
  if (c.tipo === 'uno') for (const [v, t] of c.ops) { const o = el('option', '', t); o.value = v; i.append(o); }
  else if (c.tipo === 'si') { i.type = 'checkbox'; i.checked = Boolean(c.valor); } else if (c.tipo === 'dia') i.type = 'date'; else if (c.tipo === 'clave') { i.type = 'password'; i.autocomplete = c.auto; } else if (c.tipo === 'momento') i.type = 'datetime-local'; else if (c.tipo === 'euros') i.inputMode = 'decimal';
  if (c.tipo !== 'si') i.value = c.tipo === 'euros' ? cifra(c.valor) : c.valor ?? '';
  if (c.sombra) i.placeholder = c.sombra;
  if (c.tipo === 'si') caja.append(i, l); else caja.append(l, i);
  if (c.nota) caja.append(el('p', 'nota', c.nota));
  return { caja, entrada: i, lee: () => (c.tipo === 'si' ? i.checked : c.tipo === 'euros' ? (i.value.trim() ? aCentimos(i.value) ?? NaN : null) : c.tipo === 'clave' ? i.value : i.value.trim()) };
}
// `campos`: { nombre: {texto, tipo, valor, si} }. `si` dice cuándo se enseña. `hacer` devuelve el fallo, o nada si ha ido bien.
export function formulario(campos, hacer, { boton = 'Guardar', dejar } = {}) {
  const f = el('form', 'dentro'), hay = Object.fromEntries(Object.entries(campos).map(([k, c]) => [k, campo(c)])), aviso = el('p', 'aviso'), b = el('button', '', boton);
  aviso.setAttribute('role', 'status'); f.noValidate = true;
  const valores = () => Object.fromEntries(Object.entries(hay).map(([k, c]) => [k, c.lee()]));
  const ver = () => { const v = valores(); for (const [k, c] of Object.entries(campos)) if (c.si) hay[k].caja.hidden = !c.si(v); };
  f.append(...Object.values(hay).map((c) => c.caja), b);
  if (dejar) { const x = el('button', 'suave', 'Dejarlo como estaba'); x.type = 'button'; x.addEventListener('click', dejar); f.append(x); }
  f.append(aviso); f.addEventListener('input', ver); ver();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const v = valores(); let fallo = null;
    for (const [k, c] of Object.entries(campos)) { if (c.si && !c.si(v)) v[k] = null; else if (Number.isNaN(v[k])) fallo ??= `No entiendo «${c.texto}». Escríbelo así: 640,50`; }
    b.disabled = true;
    try { fallo ??= await hacer(v); } catch (e) { console.error(e); fallo = 'No ha podido ser. Prueba otra vez'; } finally { b.disabled = false; }
    aviso.textContent = fallo ?? '';
  });
  return { f, hay, ver };
}
export const boton = (texto, hacer, clase = 'corto') => { const b = el('button', clase, texto); b.type = 'button'; b.addEventListener('click', () => hacer(b)); return b; };
// Quitar pide un segundo toque. No se borra: deja de contar y queda guardado.
const quitar = (clave) => boton('Quitar', (b) => { if (b.dataset.seguro) return guardar([[clave, null]]); b.dataset.seguro = 1; b.textContent = '¿Seguro? Toca otra vez'; return null; });

// Guarda y vuelve a montar la fila abierta. Devuelve el fallo, si lo hay.
async function guardar(cambios) {
  const quien = document.getElementById('quienMano').value.trim();
  if (!quien) { document.getElementById('quienMano').focus(); decir('Pon aquí quién lo apunta'); return 'Falta poner arriba quién lo apunta'; }
  await ctx.guardar(cambios, quien);
  for (const f of montadas.values()) if (f.caja.open) f.montar();
  decir('Guardado en este aparato', true);
  return null;
}
const decir = (t, bien = false) => { const a = document.getElementById('avisoMano'); a.textContent = t; a.classList.toggle('bien', bien); };

// Una lista de cosas apuntadas, con su formulario debajo para añadir o corregir.
function conLista(cont, { items, nuevo, formu, vacio }) {
  const ul = el('ul', 'puestos'), sitio = el('div');
  const abrir = (clave, valores) => { sitio.replaceChildren(formu(clave, valores, items.length ? () => { sitio.replaceChildren(mas()); } : null)); };
  const mas = () => boton(nuevo, () => abrir(null, {}), 'suave');
  for (const x of items) { const li = el('li'), bs = el('div', 'botones'); li.append(el('b', '', x.texto)); if (x.nota) li.append(el('small', '', x.nota)); bs.append(...x.botones((v = x.datos) => abrir(x.clave, v), sitio)); li.append(bs); ul.append(li); }
  cont.append(ul, sitio);
  if (items.length || vacio === false) sitio.append(mas()); else abrir(null, {});
}
const nuevaClave = (tipo) => `${tipo}|${ctx.nuevoId()}`;

// ---- La saca
const ORIGEN = [['factura', 'Factura de Logista'], ['pedido', 'Pedido, sin factura todavía'], ['ojo', 'Calculado a ojo']];
const importeSaca = (s) => s.total ?? (s.pedido == null || s.recargas == null ? null : s.pedido + s.recargas);
function saca(cont) {
  const sacas = lista(ctx.v, 'saca'), items = sacas.filter((s) => !s.datos.pagada).sort((a, b) => a.datos.pago.localeCompare(b.datos.pago));
  conLista(cont, { nuevo: 'Apuntar otra saca', items: items.map((s) => ({ ...s, texto: `${larga(s.datos.pago)}: ${importeSaca(s.datos) == null ? 'falta el importe' : euros(importeSaca(s.datos))}`,
    botones: (corregir, sitio) => [boton('Corregir', () => corregir()), boton('Ya está pagada', () => sitio.replaceChildren(formulario({ pagada: { texto: '¿Cuándo se pagó?', tipo: 'momento', valor: ctx.ahora, nota: 'Después hay que contar otra vez el dinero, para saber cuánto ha quedado.' } },
      (v) => (!v.pagada ? 'Pon el día y la hora' : v.pagada > ctx.ahora ? 'Ese momento todavía no ha llegado' : guardar([[s.clave, { ...s.datos, pagada: v.pagada }]])), { boton: 'Está pagada' }).f)), quitar(s.clave)] })),
  formu: (clave, v, dejar) => formulario({
    pago: { texto: '¿Qué día se paga?', tipo: 'dia', valor: v.pago },
    pedido: { texto: 'Importe del pedido', tipo: 'euros', valor: v.pedido }, origen: { texto: '¿De dónde sale ese importe?', tipo: 'uno', ops: ORIGEN, valor: v.origen ?? 'factura' },
    recargas: { texto: 'Recargas que hay que devolver a Logista', tipo: 'euros', valor: v.recargas, nota: 'Si no hay ninguna, pon 0.' },
    total: { texto: 'Total de Logista, si ya se sabe', tipo: 'euros', valor: v.total, nota: 'Si lo pones, sustituye al pedido y a las recargas.' },
  }, (x) => {
    if (!x.pago) return 'Pon qué día se paga';
    if (x.pago < ctx.hoy && x.pago !== v.pago) return 'Ese día ya ha pasado';
    if (sacas.some((s) => s.clave !== clave && s.datos.pago === x.pago)) return 'Ya hay una saca apuntada para ese día. Corrige esa';
    return guardar([[clave ?? nuevaClave('saca'), x]]);
  }, { dejar }).f });
}

// ---- El recuento
function recuento(cont) {
  const T = ctx.d.ajustes.turnos, ops = [['0', 'Todavía no se había abierto ese día'], ...T.flatMap((t, i) => [[`a${i}`, `Abierta, en el turno de ${t.nombre}`], [`${i + 1}`, i + 1 === T.length ? 'Con el día ya cerrado' : `Con el turno de ${t.nombre} ya cerrado`]])];
  const segun = (h) => { for (let i = 0; i < T.length; i += 1) { if (h < T[i].abre) return `${i}`; if (h < T[i].cierra) return `a${i}`; } return `${T.length}`; };
  const estaba = (r) => (r.cerrados == null ? '' : r.abierta ? `a${r.cerrados}` : `${r.cerrados}`), items = lista(ctx.v, 'recuento').sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando)).slice(0, 4);
  conLista(cont, { nuevo: 'Apuntar otro recuento', items: items.map((r, i) => ({ ...r, texto: `${hora(r.datos.cuando)}: ${euros(r.datos.importe)}`, nota: `${r.quien} · ${i ? 'no se usa: hay uno más reciente' : ops.find(([k]) => k === estaba(r.datos))?.[1] ?? ''}`, botones: (corregir) => [boton('Corregir', () => corregir()), quitar(r.clave)] })),
    formu: (clave, v, dejar) => {
      const cuando = v.cuando ?? ctx.ahora;
      const f = formulario({
        importe: { texto: 'Todo el efectivo contado', tipo: 'euros', valor: v.importe, nota: 'La caja, lo guardado en casa y también el cambio. Sin el banco ni las huchas de las máquinas.' },
        cuando: { texto: '¿Cuándo se contó?', tipo: 'momento', valor: cuando }, tienda: { texto: '¿Cómo estaba la tienda?', tipo: 'uno', ops, valor: estaba(v) || segun(cuando.slice(11)) },
        vendido: { texto: 'Efectivo que marcaba Strator en ese momento', tipo: 'euros', valor: v.vendido, si: (x) => x.tienda.startsWith('a'), nota: 'Hace falta para no contar dos veces lo vendido antes del recuento.' },
      }, (x) => {
        if (x.importe == null) return 'Pon cuánto dinero hay';
        if (!x.cuando) return 'Pon cuándo se contó';
        if (x.cuando > ctx.ahora) return 'Ese momento todavía no ha llegado';
        const abierta = x.tienda.startsWith('a');
        return guardar([[clave ?? nuevaClave('recuento'), { cuando: x.cuando, importe: x.importe, cerrados: Number(x.tienda.replace('a', '')), abierta, vendido: abierta ? x.vendido : null }]]);
      }, { dejar });
      // Propone cómo estaba la tienda por la hora, hasta que la persona lo elija.
      let tocado = Boolean(clave); f.hay.tienda.entrada.addEventListener('input', () => { tocado = true; });
      f.hay.cuando.entrada.addEventListener('input', () => { if (!tocado && f.hay.cuando.lee()) { f.hay.tienda.entrada.value = segun(f.hay.cuando.lee().slice(11)); f.ver(); } });
      return f.f;
    } });
}

const cambio = (cont) => cont.append(formulario({ importe: { texto: 'Cambio que no se toca', tipo: 'euros', valor: dato(ctx.v, 'cambio')?.importe, nota: 'Lo que se deja siempre en los cajones para dar cambio. Sin los tubos de las máquinas.' } },
  (v) => (v.importe == null ? 'Pon el importe. Si no hay, pon 0' : guardar([['cambio', { importe: v.importe, fecha: ctx.hoy }]]))).f);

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
  for (let f = de === 'tienda' ? ctx.hoy : sumarDias(dia(medida ?? ctx.ahora), 1); f < (de === 'tienda' ? s.pago : recoge ?? '') && dias.length < 60; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}
function prevision(de) {
  return (cont) => {
    if (!ctx.d.saca) { cont.append(el('p', 'nota', 'Primero pon qué día es la saca.')); return; }
    const recoge = de === 'tienda' ? null : dato(ctx.v, `recoge|${de}`)?.dia;
    if (de !== 'tienda') cont.append(formulario({ dia: { texto: '¿Qué día se recoge por última vez antes de la saca?', tipo: 'dia', valor: recoge } }, (v) => (!v.dia ? 'Pon el día' : v.dia < ctx.hoy ? 'Ese día ya ha pasado' : v.dia >= ctx.d.saca.pago ? 'Tiene que ser antes del día de la saca' : guardar([[`recoge|${de}`, { dia: v.dia }]])), { boton: 'Guardar el día' }).f);
    const cerrados = ctx.d.ajustes.cerrado ?? [], f = el('form', 'dentro'), aviso = el('p', 'aviso'), b = el('button', '', 'Guardar la previsión');
    const base = (x) => previsto(new Map([...ctx.v].filter(([k]) => !k.startsWith(`prev|${de}|`))), de, x, cerrados);
    const dias = diasDe(de, recoge).map((x) => ({ x, fila: filaPrevista(`${larga(x)[0].toUpperCase()}${larga(x).slice(1)}${festivo(x) ? ', festivo' : ''}`, dato(ctx.v, `prev|${de}|${x}`), base(x)) }));
    const sem = dato(ctx.v, `semana|${de}`) ?? {}, semana = [1, 2, 3, 4, 5, 6, 0].filter((i) => de !== 'tienda' || !cerrados.includes(i)).map((i) => ({ i, fila: filaPrevista(SEMANA[i], sem[i]) }));
    const d = el('details', 'semana'); d.append(el('summary', '', 'Una semana normal'), el('p', 'nota', 'Sirve para todos los días que no tengan su propia previsión. En festivo no se usa: hay que decirlo arriba.'), ...semana.map((s) => s.fila.caja));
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

// ---- La media de las ventas propias. Hasta que 5 EXCEL la apruebe, solo se enseña.
const abiertas = new Set(); // lo que está desplegado, para no cerrarlo al guardar
const plegable = (id, izq, der, dentro) => {
  const d = el('details', 'fila'), s = el('summary', 'linea'); d.open = abiertas.has(id); s.append(el('span', '', izq), el('span', '', der)); d.append(s, ...dentro);
  d.addEventListener('toggle', () => (d.open ? abiertas.add(id) : abiertas.delete(id))); return d;
};
function media(cont) {
  const t = tabla(ctx.lecturas, ctx.d.ajustes, ctx.hoy, (q, f) => Boolean(dato(ctx.v, claveAparte(q, f)))), desde = sumarDias(ctx.hoy, -7 * SEMANAS);
  cont.append(el('p', 'nota', 'La venta normal es la media de los cuatro últimos días iguales. La floja, el peor de los cuatro. No cuentan los festivos.'));
  if (!APROBADA) cont.append(el('p', 'nota duda', 'De momento es solo para comparar. No entra en la cuenta de la saca.'));
  for (const [q, x] of Object.entries(t)) {
    const a = x.acierto, dias = x.orden.map((i) => {
      const m = x.semana[i], ul = el('ul', 'puestos');
      for (const d of m.dias) { const li = el('li', 'linea'); li.append(el('span', '', `${corta(d.dia)}: ${euros(d.importe)}`), boton('No usar', () => guardar([[claveAparte(q, d.dia), { fuera: true }]]))); ul.append(li); }
      return plegable(`${q}|${i}`, SEMANA[i], m.normal == null ? `${m.faltan === 1 ? 'falta 1 día' : `faltan ${m.faltan} días`}` : `${euros(m.normal)} / ${euros(m.poco)}`, [ul]);
    });
    cont.append(el('h3', '', q === 'tienda' ? 'La tienda' : q), ...dias);
    cont.append(el('p', 'nota', !a ? 'Todavía no hay días bastantes para saber si acierta.' : `Comprobado con ${a.cuantos === 1 ? '1 día' : `${a.cuantos} días`} de las cuatro últimas semanas: habría dicho ${euros(a.normal)} y se vendieron ${euros(a.real)}. En un día suelto falla unos ${euros(a.fallo)}. ${a.peor === 0 ? 'Ningún día se vendió menos que la floja.' : `${a.peor === 1 ? 'Un día' : `${a.peor} días`} se vendió menos que la floja.`}`));
    const fuera = [...ctx.v.keys()].filter((k) => k.startsWith(`aparta|${q}|`) && dato(ctx.v, k)).map((k) => k.split('|')[2]).filter((f) => f >= desde).sort(), mal = [...(x.mal ?? [])].filter(([f]) => f >= desde && f < ctx.hoy).sort();
    if (fuera.length) cont.append(plegable(`${q}|fuera`, 'Días que has quitado', `${fuera.length}`, fuera.map((f) => { const l = el('div', 'linea'); l.append(el('span', '', larga(f)), boton('Volver a usar', () => guardar([[claveAparte(q, f), null]]))); return l; })));
    if (mal.length) cont.append(plegable(`${q}|mal`, 'Días que no se pueden usar', `${mal.length}`, mal.map(([f, m]) => { const l = el('div', 'linea'); l.append(el('span', '', larga(f)), el('span', 'nota', m)); return l; })));
    if (APROBADA && x.orden.some((i) => x.semana[i].normal != null)) cont.append(boton(q === 'tienda' ? 'Usar esta media para la tienda' : `Usar esta media para ${q}`, () => guardar([[`semana|${q}`, aceptar(x, dato(ctx.v, `semana|${q}`) ?? {})]]), 'suave'));
  }
}

// ---- Pagos
const CON = [['', 'No lo sé todavía'], ['cuenta', 'Con el dinero de esta cuenta'], ['aparte', 'Con otro dinero que no está aquí']];
function pagos(cont) {
  const desde = ctx.d.recuento?.cuando ?? '', mios = lista(ctx.v, 'pago').filter((p) => !p.datos.pagado || p.datos.pagado > desde).sort((a, b) => (a.datos.pagado ? 1 : 0) - (b.datos.pagado ? 1 : 0) || (a.datos.vence || '9').localeCompare(b.datos.vence || '9'));
  const banco = ctx.d.pagos.filter((p) => p.recibo && !mios.some((m) => m.clave === p.recibo) && !ctx.v.has(p.recibo)).map((p) => ({ clave: p.recibo, datos: { texto: p.texto, importe: p.importe }, texto: `${p.texto}: ${euros(p.importe)}`, nota: 'Falta la fecha', botones: (corregir) => [boton('Completar', () => corregir())] }));
  conLista(cont, { nuevo: 'Apuntar otro pago', vacio: true, items: [...banco, ...mios.map((p) => ({ ...p, texto: `${p.datos.texto}: ${p.varios ? 'hay dos datos distintos' : p.datos.importe == null ? 'falta el importe' : euros(p.datos.importe)}`,
    nota: p.datos.pagado ? `Pagado el ${hora(p.datos.pagado)}` : `${p.datos.vence ? `Hasta el ${larga(p.datos.vence)}` : 'Falta la fecha'}${p.datos.con === 'aparte' ? ` · con ${p.datos.conQue}` : p.datos.con ? '' : ' · no dice con qué dinero'}`,
    botones: (corregir) => [boton(p.datos.pagado ? 'Corregir' : 'Corregir o marcar pagado', () => corregir()), quitar(p.clave)] }))],
  formu: (clave, v, dejar) => formulario({
    texto: { texto: '¿Qué hay que pagar?', valor: v.texto }, importe: { texto: 'Importe', tipo: 'euros', valor: v.importe, nota: 'Si no lo sabes, déjalo vacío: la cuenta saldrá incompleta.' },
    vence: { texto: '¿Hasta qué día se puede pagar?', tipo: 'dia', valor: v.vence }, con: { texto: '¿Con qué dinero se paga?', tipo: 'uno', ops: CON, valor: v.con ?? '' },
    conQue: { texto: '¿Con cuál?', valor: v.conQue, si: (x) => x.con === 'aparte', nota: 'Por ejemplo: la caja de esa mañana.' },
    ya: { texto: 'Ya está pagado', tipo: 'si', valor: v.pagado }, pagado: { texto: '¿Cuándo se pagó?', tipo: 'momento', valor: v.pagado ?? ctx.ahora, si: (x) => x.ya }, de: { texto: '¿De dónde salió?', tipo: 'uno', ops: [['caja', 'En efectivo'], ['banco', 'Por el banco']], valor: v.de ?? 'caja', si: (x) => x.ya && x.con !== 'aparte' },
  }, (x) => {
    if (!x.texto) return 'Pon qué es';
    if (x.con === 'aparte' && !x.conQue) return 'Di con qué dinero se paga';
    if (x.ya && !x.pagado) return 'Pon cuándo se pagó';
    if (x.ya && x.pagado > ctx.ahora) return 'Ese momento todavía no ha llegado';
    const { ya, ...resto } = x;
    return guardar([[clave ?? nuevaClave('pago'), { ...resto, vence: x.vence || null, con: x.con || null }]]);
  }, { dejar }).f });
}

// ---- Dinero que entra o cambia de sitio
const QUE = [['alBanco', 'Efectivo que se lleva al banco'], ['delBanco', 'Efectivo que se saca del banco'], ['entra', 'Dinero que entra y no es una venta']];
function mueve(cont) {
  const items = lista(ctx.v, 'mueve').filter((m) => m.datos.cuando > (ctx.d.recuento?.cuando ?? '')).sort((a, b) => b.datos.cuando.localeCompare(a.datos.cuando));
  conLista(cont, { nuevo: 'Apuntar otro', items: items.map((m) => ({ ...m, texto: `${m.datos.que === 'entra' ? m.datos.texto : QUE.find(([k]) => k === m.datos.que)[1]}: ${euros(m.datos.importe)}`, nota: `${hora(m.datos.cuando)} · ${m.quien}`, botones: (corregir) => [boton('Corregir', () => corregir()), quitar(m.clave)] })),
    formu: (clave, v, dejar) => formulario({
      que: { texto: '¿Qué ha pasado?', tipo: 'uno', ops: QUE, valor: v.que ?? 'alBanco' }, texto: { texto: '¿Qué es?', valor: v.texto, si: (x) => x.que === 'entra', nota: 'Por ejemplo, un préstamo. Las ventas y las recogidas de las máquinas no se apuntan aquí: vienen en los archivos.' },
      importe: { texto: 'Importe', tipo: 'euros', valor: v.importe }, cuando: { texto: '¿Cuándo?', tipo: 'momento', valor: v.cuando ?? ctx.ahora }, en: { texto: '¿Dónde ha entrado?', tipo: 'uno', ops: [['caja', 'En efectivo'], ['banco', 'En el banco']], valor: v.en ?? 'caja', si: (x) => x.que === 'entra' },
    }, (x) => (x.importe == null ? 'Pon el importe' : !x.cuando ? 'Pon cuándo' : x.cuando > ctx.ahora ? 'Ese momento todavía no ha llegado' : x.que === 'entra' && !x.texto ? 'Pon qué es' : guardar([[clave ?? nuevaClave('mueve'), x]])), { dejar }).f });
}

// ---- Salidas de la caja que el concepto no explica
const porExplicar = () => (ctx.d.movs ?? []).filter((m) => m.cuando > ctx.d.desde && (!m.clase || m.aMano));
function salidas(cont) {
  const ul = el('ul', 'puestos'); cont.append(el('p', 'nota', 'Si está guardado, sigue contando. Lo demás ya ha salido y no se cuenta.'), ul);
  for (const m of porExplicar().sort((a, b) => (a.clase ? 1 : 0) - (b.clase ? 1 : 0) || b.cuando.localeCompare(a.cuando))) {
    const li = el('li'), bs = el('div', 'botones'), mismo = m.concepto && claveConcepto(m.concepto);
    // «Guardado» vale solo para esa vez. Lo demás se recuerda para el mismo concepto.
    for (const [k, t] of Object.entries(CLASES)) bs.append(boton(t, () => guardar(k === 'guardado' || !mismo ? [[m.clave, { clase: k }]] : [[m.clave, null], [mismo, { clase: k }]]), m.clase === k ? 'corto puesto' : 'corto'));
    li.append(el('b', '', `${m.texto}: ${euros(-m.importe)}`), el('small', '', `${hora(m.cuando)}${m.concepto ? ` · ${m.etiqueta}` : ' · sin concepto'}`), bs); ul.append(li);
  }
}

// ---- Las filas de la sección. `falta` sale en rojo.
function filas() {
  const { v, d, r } = ctx, F = [], falla = (re) => r.incompleta.some((t) => re.test(t)), s = lista(v, 'saca').filter((x) => !x.datos.pagada).sort((a, b) => a.datos.pago.localeCompare(b.datos.pago))[0]?.datos;
  const pon = (id, titulo, montar, texto, falta = false) => F.push({ id, titulo, montar, texto, falta });
  pon('saca', 'La saca', saca, !s ? 'falta' : `${larga(s.pago)}${importeSaca(s) == null ? ', falta el importe' : `, ${euros(importeSaca(s))}`}`, !s || importeSaca(s) == null);
  pon('recuento', 'Recuento de todo el efectivo', recuento, falla(/^Un recuento después/) ? 'falta uno después de pagar' : !d.recuento ? 'falta' : `${corta(d.recuento.cuando)}, ${euros(d.recuento.importe)}`, !d.recuento || falla(/^(Un recuento después|Cuánto marcaba)/));
  pon('cambio', 'Cambio que no se toca', cambio, d.cambio ? euros(d.cambio.importe) : 'falta', !d.cambio);
  const ft = falla(/^Previsión de (la tienda|ventas)/);
  pon('tienda', 'Previsión de la tienda', prevision('tienda'), ft ? 'falta' : d.saca ? 'puesta' : 'después de la saca', ft && Boolean(d.saca));
  for (const h of d.huchas ?? []) if (d.saca && diasEntre(h.cuando, d.saca.pago) > 1) { const rec = dato(v, `recoge|${h.maquina}`)?.dia, f = r.incompleta.some((t) => t.startsWith(`Previsión de ${h.maquina} del`)); pon(`maquina ${h.maquina}`, `Previsión de ${h.maquina}`, prevision(h.maquina), f ? 'falta' : rec ? `se recoge el ${corta(rec)}` : 'sin día de recogida', f); }
  if (ctx.lecturas.some((l) => l.tipo === 'cierre' || l.tipo === 'ventas')) pon('media', 'Media de tus ventas', media, APROBADA ? '' : 'para comparar');
  const pend = d.pagos.filter((p) => !p.pagado), sinF = pend.filter((p) => !p.vence).length;
  pon('pagos', 'Otros pagos', pagos, !pend.length ? 'ninguno' : sinF ? `${pend.length}, ${sinF} sin fecha` : `${pend.length}`, sinF > 0);
  pon('mueve', 'Dinero que entra o cambia de sitio', mueve, '');
  const sin = porExplicar().filter((m) => !m.clase).length;
  if (porExplicar().length) pon('salidas', 'Salidas de la caja', salidas, sin ? `${sin} sin explicar` : 'explicadas', sin > 0);
  return F;
}

// Pinta la lista. Un formulario abierto no se toca, para no borrar lo que se está escribiendo.
export function pintarMano(nuevo) {
  ctx = nuevo;
  const sitio = document.getElementById('filasMano'), hay = filas(), q = document.getElementById('quienMano');
  if (document.activeElement !== q && !q.value) q.value = ctx.quien;
  for (const [id, f] of montadas) if (!hay.some((x) => x.id === id)) { f.caja.remove(); montadas.delete(id); }
  for (const x of hay) {
    let f = montadas.get(x.id);
    if (!f) {
      const caja = el('details', 'fila'), s = el('summary', 'linea'), dentro = el('div', 'cuerpo'); f = { caja, texto: el('span') };
      s.append(el('span', '', x.titulo), f.texto); caja.append(s, dentro);
      f.montar = () => { dentro.replaceChildren(); x.montar(dentro); };
      caja.addEventListener('toggle', () => { if (!caja.open) { dentro.replaceChildren(); return; } decir(''); f.montar(); for (const o of montadas.values()) if (o !== f) o.caja.open = false; });
      montadas.set(x.id, f);
    }
    f.falta = x.falta; f.texto.textContent = x.texto; f.texto.className = x.falta ? 'duda' : 'nota'; sitio.append(f.caja);
  }
  const falta = hay.filter((x) => x.falta);
  document.getElementById('resumenMano').textContent = falta.length ? `Falta: ${falta.map((x) => x.titulo.toLowerCase()).join(', ')}` : '';
}
// Devuelve si había algo que poner a mano. Si no, lo que falta viene en los archivos.
export function abrirLoQueFalta() {
  const f = [...montadas.values()].find((x) => x.falta); if (!f) return false;
  document.getElementById('detalleMano').open = true; f.caja.open = true;
  // Sin decir quién apunta no se puede guardar: se enseña eso primero.
  (document.getElementById('quienMano').value ? f.caja : document.getElementById('detalleMano')).scrollIntoView({ block: 'start' });
  return true;
}
export function olvidarMano() { ctx = null; montadas.clear(); abiertas.clear(); document.getElementById('filasMano').replaceChildren(); document.getElementById('quienMano').value = ''; document.getElementById('resumenMano').textContent = ''; decir(''); }
