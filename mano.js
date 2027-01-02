// Lo que se escribe a mano porque no viene en ningún archivo. Sin pantalla: entran apuntes y sale la base de la cuenta.
// Nada se borra: cada apunte dice a cuáles sustituye (`antes`), y queda quién lo puso y cuándo.
import { euros, dia, sumarDias, corta, larga } from './dinero.js';

const FIJOS = ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
// Viernes Santo cambia cada año: dos días antes del Domingo de Pascua.
export function viernesSanto(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor((8 * b + 13) / 25), h = (19 * a + b - Math.floor(b / 4) - d + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return sumarDias(`${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`, -2);
}
// Las fiestas nacionales, más las del calendario y las puestas a mano (`v`). `abre`: una fiesta de aquí en la que se ha dicho que se abre.
export const festivo = (f, v) => { if (FIJOS.includes(f.slice(5)) || f === viernesSanto(+f.slice(0, 4))) return true; const x = v && dato(v, `fiesta|${f}`); return Boolean(x && !x.abre); };
// El último día que se abrió antes de ese.
export function abiertoAntes(f, cerrados = [], v) { let x = sumarDias(f, -1); while (cerrados.includes(semana(x)) || festivo(x, v)) x = sumarDias(x, -1); return x; }
const semana = (f) => new Date(`${f}T12:00Z`).getUTCDay();
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const nombreDe = (clave) => ({ cambio: 'el cambio que no se toca', saca: 'la saca', pago: 'un pago', recuento: 'un recuento', corte: 'un corte cero', mueve: 'un movimiento de dinero', semana: 'la previsión de la semana', aparta: 'un día apartado de la media', fiesta: 'una fiesta local', ingreso: 'un ingreso en el banco', bizum: 'un Bizum', entro: 'dinero que entró en el banco', visto: 'un recibo del banco', distintos: 'si dos apuntes son el mismo', salida: 'un movimiento de la caja', concepto: 'un concepto recordado', entrada: 'un concepto recordado', prev: `la previsión del ${corta(clave.split('|').at(-1) ?? '')}`, recoge: `la recogida de ${clave.split('|')[1]}` }[clave.split('|')[0]] ?? 'un dato');

// clave -> lo que nadie ha sustituido. Si dos aparatos han puesto cosas distintas sin verse, salen las dos: aquí no se elige.
export function vivos(manuales) {
  const unicos = new Map(manuales.map((m) => [m.id, m])), viejos = new Set([...unicos.values()].flatMap((m) => m.antes ?? [])), por = new Map();
  for (const m of [...unicos.values()].sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id))) {
    if (viejos.has(m.id)) continue;
    if (!por.has(m.clave)) por.set(m.clave, { clave: m.clave, ids: [], distintos: [] });
    const v = por.get(m.clave); v.ids.push(m.id);
    if (!v.distintos.some((x) => igual(x.datos, m.datos))) v.distintos.push(m);
  }
  return por;
}
// Solo se pueden sustituir las versiones que se mostraron al abrir el pago.
export function pagoCambiado(cambios, vista, actual) {
  // Si el saldo se restaura o se retira, importan también las versiones
  // de sus partes, aunque la clave de la deuda no haya cambiado.
  for (const [clave,datos] of cambios) {
    if (!clave.startsWith('pago|') || (datos && !datos.ultimaParte)) continue;
    const partes = v => lista(v,'pago').filter(p=>p.datos.deuda===clave);
    if (!datos && partes(actual).some(p=>!cambios.some(([k,x])=>k===p.clave && !x)))
      return 'Revisa primero las partes pagadas de esta deuda';
    if (vista) {
      const ids = v => partes(v).flatMap(p=>v.get(p.clave).ids).sort();
      if (!igual(ids(vista),ids(actual))) return 'El pago parcial ha cambiado. Vuelve a abrir Otros pagos';
    }
  }
  if (vista && cambios.some(([k]) => !igual(vista.get(k)?.ids ?? [], actual.get(k)?.ids ?? [])))
    return 'Este pago ha cambiado. Cierra y vuelve a abrir Otros pagos';
  return null;
}
// El dato de una clave, o null si no está, se quitó o hay dos distintos.
export const dato = (v, clave) => { const x = v.get(clave); return x?.distintos.length === 1 ? x.distintos[0].datos : null; };
// Dos aparatos que solo no están de acuerdo en qué recibo del banco es un pago: el pago es el mismo, falta decir cuál.
const sinCual = ({ es, noSon, iguales, distinto, ...x }) => x, soloCual = (x) => x.distintos.length > 1 && x.distintos.every((m) => m.datos && igual(sinCual(m.datos), sinCual(x.distintos[0].datos)));
// Dos aparatos que han dado por pagado el mismo recibo, uno con la 56 y otro con la 57: dicen lo mismo.
const mismoVisto = (x) => x.clave.startsWith('visto|') && x.distintos.every((m) => m.datos && m.datos.iguales === x.distintos[0].datos?.iguales);
export const lista = (v, tipo) => [...v.values()].filter((x) => x.clave.startsWith(`${tipo}|`) && x.distintos.some((m) => m.datos)).map((x) => ({ clave: x.clave, varios: x.distintos.length > 1, ...(soloCual(x) ? { cual: true } : {}), quien: x.distintos.at(-1).quien, creado: x.distintos.at(-1).creado, datos: x.distintos.findLast((m) => m.datos).datos, ...(x.distintos.length > 1 && !soloCual(x) ? { variantes: x.distintos.map((m) => ({ quien: m.quien, datos: m.datos })) } : {}) }));

// Un pago del Excel sin fecha, completado aquí: la clave lleva su nombre, para no tomarlo por otro.
export const DEL_EXCEL = 'pago|excel ';
// La de uno dado por pagado lleva además el nombre que le da el banco: el día, el importe y el puesto en la lista no bastan para saber cuál es.
// La raya separa las partes de la clave. Si el banco la pone en el nombre, se guarda con otra señal: «AGUA|SUR» y «AGUA SUR» son dos recibos.
const conSenal = (t) => t.replaceAll('¦', '¦0').replaceAll('|', '¦1'), sinSenal = (t) => t.replaceAll('¦1', '|').replaceAll('¦0', '¦');
export const claveVisto = (r) => `visto|recibo ${r.dia} ${r.importe} ${r.n}|${conSenal(r.texto ?? '')}`;
// La de uno completado, igual: con el nombre. Sin él, por el puesto en la lista, como hasta la 56.
export const claveRecibo = (r) => `pago|recibo ${r.dia} ${r.importe} ${r.n}${r.texto ? `|${conSenal(r.texto)}` : ''}`;
export const nombreRecibo = (clave) => (/^(pago|visto)\|recibo /.test(clave) ? sinSenal(clave.split('|')[2] ?? '') : '');
// Si esa clave la tiene ya otro recibo, lleva detrás un número. La que lo lleva dice cuál es sin duda, también si el banco no le da nombre.
export const conNumero = (clave) => clave.split('|').length > 3, sinNumero = (clave) => (conNumero(clave) ? clave.split('|').slice(0, nombreRecibo(clave) ? 3 : 2).join('|') : clave);
export const claveConcepto = (t, entra = false) => `${entra ? 'entrada' : 'concepto'}|${t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()}`;

// Un día de previsión: manda lo puesto para ese día; si no, la semana normal. La tienda cierra los festivos; las máquinas venden (S14).
export function previsto(v, de, f, cerrados = []) {
  const suyo = dato(v, `prev|${de}|${f}`);
  if (suyo) return { dia: f, ...suyo, estado: 'puesta para ese día' };
  if (de === 'tienda' && (cerrados.includes(semana(f)) || festivo(f, v))) return { dia: f, cerrado: true };
  const s = dato(v, `semana|${de}`)?.[semana(f)];
  return s ? { dia: f, ...s, estado: 'semana normal' } : null;
}

// Sacas ya pagadas, por su día: las dichas en «La saca» y las que tienen su corte cero.
export const pagadas = (v) => new Map([...lista(v, 'corte').filter((c) => c.datos.saca).map((c) => [c.datos.saca, c.datos.pagada]), ...lista(v, 'saca').filter((s) => s.datos.pagada).map((s) => [s.datos.pago, s.datos.pagada])]);

// Los días de las sacas pagadas que se saben: el que tocaba y el que se pagó.
export const diasPagados = (v) => [...pagadas(v)].flat().filter(Boolean).map(dia);

export const comoSaca = (s) => ({ pago: s.pago, oficial: s.total == null ? null : { importe: s.total, estado: 'total de Logista' },
  lineas: [{ texto: 'Pedido a Logista', importe: s.pedido, estado: s.pedido == null ? '' : { factura: 'factura de Logista', pedido: 'pedido, sin factura todavía', ojo: 'a ojo' }[s.origen] }, { texto: 'Recargas cobradas para Logista', importe: s.recargas, estado: s.recargas == null ? '' : 'estimada' }] });

// Al consultar una fecha, la hipótesis propia antecede al Motor heredado y a las reglas antiguas.
export function prever(v, { saca, desde, hoy, recogidas, cerrados, motor = () => null, motorDe, maquinas: todas = [] }) {
  if (!saca) return undefined;
  const hasta = saca.pago < hoy ? hoy : saca.pago, dias = [];
  for (let f = desde; f < hasta && dias.length < 90; f = sumarDias(f, 1)) dias.push(f);
  const de = (q) => dias.map((f) => motor(q, f) ?? previsto(v, q, f, cerrados)).filter(Boolean);
  const puestas = [...v.values()].filter((x) => /^(prev|semana)\|/.test(x.clave)).flatMap((x) => x.distintos.map((m) => m.creado)).sort();
  const tienda = de('tienda').flatMap(p=>p.turnos&&!p.cerrado?p.turnos.map(({turno,normal,poco,cajaNormal,cajaPoco})=>({...p,turnos:undefined,turno,normal:cajaNormal??normal,poco:cajaPoco??poco})): [p]), maquinas = recogidas.flatMap((r) => de(r.maquina).filter((p) => !p.cerrado||p.origen==='propia').map((p) => ({ ...p, maquina: r.maquina })));
  // Las máquinas sin día de recogida no cuentan (S3). Su previsión sirve para probar qué pasaría si se recogieran.
  const otras = todas.filter((m) => !recogidas.some((r) => r.maquina === m)).flatMap((m) => de(m).filter((p) => !p.cerrado||p.origen==='propia').map((p) => ({ ...p, maquina: m })));
  // De dónde sale: del motor, puesta por una persona, la media de los datos propios o parte y parte.
  const usadas = [...tienda.filter((p) => !p.cerrado), ...maquinas], son = (o) => usadas.filter((p) => p.origen === o).length, medias = son('media'), motores = son('motor');
  const propias=[...tienda,...maquinas,...otras].filter(f=>f.origen==='propia');
  const origen=propias.length ? usadas.every(p=>p.origen==='propia')?'propia':'propia y otras fuentes' :
     motores ? (motores===usadas.length?'Motor heredado':'Motor heredado y otras fuentes') :
     !medias?'puesta a mano':medias===usadas.length?'media':'parte a mano y parte media';
  const hecha=propias.length?propias.map(f=>f.hecha.slice(0,10)).sort().at(-1):motores?motorDe:puestas.at(-1)?.slice(0,10);
  if(puestas.length||motores||propias.length)return {origen,hecha,semanaDe:[...v.values()].filter(x=>x.clave.startsWith('semana|')).map(x=>x.distintos.at(-1).creado.slice(0,10)).sort()[0],tienda,maquinas,...(otras.length?{otras}:{})};
  return tienda.some((p) => p.cerrado) ? { origen: 'puesta a mano', hecha: hoy, tienda, maquinas: [] } : undefined;
}

// La previsión de siempre, para una saca que no está puesta a mano.
export const preverMano = (base, v, hoy, saca) => prever(v, { saca, desde: base.recuento?.sinAyer ?? dia(base.recuento?.cuando ?? hoy), hoy, recogidas: (base.recogidas ?? []).filter((r) => r.importe == null), cerrados: base.ajustes.cerrado });

export function aMano(base, manuales, hoy, v = vivos(manuales)) {
  const avisosMano = [];
  for (const x of v.values()) if (x.distintos.length > 1 && !mismoVisto(x)) avisosMano.push(`Hay dos datos distintos en ${nombreDe(x.clave)}: uno de ${x.distintos.map((m) => m.quien).join(' y otro de ')}. Vuelve a ponerlo para dejar uno`);

  // La saca que toca: la primera sin pagar.
  const ya = pagadas(v), sacas = lista(v, 'saca'), sin = sacas.filter((s) => !s.varios && !ya.has(s.datos.pago)).map((s) => s.datos).sort((a, b) => a.pago.localeCompare(b.pago))[0];
  const saca = sin && comoSaca(sin);
  if (saca && saca.pago < hoy) avisosMano.push(`La saca era para el ${larga(saca.pago)}. Si ya está pagada, dilo en «La saca»`);
  const cortes = lista(v, 'corte').filter((c) => !c.varios).map((c) => ({ ...c.datos, titulo: `Corte cero del ${corta(c.datos.cuando)}` })), pagada = [...sacas.map((s) => s.datos.pagada), ...cortes.map((c) => c.pagada)].filter(Boolean).sort().at(-1);

  // Dos recuentos a horas distintas valen los dos: se usa el más reciente. A la misma hora con importes distintos, ninguno.
  const recuentos = [...lista(v, 'recuento').filter((r) => !r.varios).map((r) => r.datos), ...cortes].sort((a, b) => b.cuando.localeCompare(a.cuando)), mismos = recuentos.filter((r) => r.cuando === recuentos[0].cuando), duda = mismos.some((r) => r.importe !== mismos[0].importe);
  if (duda) avisosMano.push(`Hay dos recuentos del ${corta(mismos[0].cuando)} a las ${mismos[0].cuando.slice(11)} con importes distintos: ${[...new Set(mismos.map((r) => euros(r.importe)))].join(' y ')}. Quita el que no valga`);

  // El cambio que no se toca solo se quita si está dentro del recuento.
  const contado = duda ? undefined : recuentos[0], fijo = dato(v, 'cambio'), queda = contado?.sitios?.queda; let cambio = fijo ?? undefined;
  if (queda === 0) cambio = { fecha: dia(contado.cuando), ...fijo, importe: 0, fuera: true };
  else if (queda > 0 && !fijo) cambio = { importe: queda, fecha: dia(contado.cuando), delRecuento: true };
  else if (queda > 0 && queda !== fijo.importe) avisosMano.push(`En el recuento hay ${euros(queda)} de cambio que se queda y el fijado es de ${euros(fijo.importe)}. Se quita el fijado`);

  // `variantes`: lo que ha puesto cada aparato, sin elegir. La cuenta mira qué haría cada una con esta saca.
  const cotejando = [...v.keys()].some(k=>k.startsWith('grupoPago|') || k.startsWith('grupoManual|'));
  const deDonde = (p) => ({ ...(cotejando && p.datos.pagado ? {claveAgrupada:p.clave} : {}), recibo: p.clave.startsWith('pago|recibo ') ? p.clave : undefined, ...(p.clave.startsWith(DEL_EXCEL) ? { excel: p.clave.slice(DEL_EXCEL.length) } : {}) });
  // `dicho`: lo que se decide cuando un aparato lo da por pagado y otro lo completa. Va en el mismo pago: si los dos aparatos deciden distinto, se ve, y no se pierde la fecha.
  const todos = lista(v, 'pago'), yaPagado = (p) => !p.variantes && p.datos.dicho === 'pagado', pagadosYa = todos.filter(yaPagado).map((p) => ({ ...p.datos, ...deDonde(p), pagado: 'ya', ...(p.varios ? { es: undefined, noSon: undefined, distinto: undefined, sinDecir: true } : {}) }));
  const conflictos = [];
  // La saca y su corte pueden llegar de aparatos distintos. La hora de
  // registro no importa. Solo se identifica el pago por la misma saca.
  const marcas = sacas.filter(s => s.datos.pagada === pagada);
  const mismoCorte = contado?.saca && contado.pagada && pagada >= contado.cuando && pagada !== contado.pagada &&
    marcas.length === 1 && !marcas[0].varios && marcas[0].datos.pago === contado.saca;
  const revisarCorte = mismoCorte && pagada > contado.cuando
    ? `Revisar las horas de la saca del ${corta(contado.saca)}. El pago del ${corta(pagada)} a las ${pagada.slice(11)} figura después del corte del ${corta(contado.cuando)} a las ${contado.cuando.slice(11)}` : '';
  if (revisarCorte) conflictos.push(revisarCorte);
  const recibosAntiguos = {};
  for (const p of lista(v,'pago')) {
    if (p.variantes?.some(q=>!q.datos) && p.variantes.some(q=>q.datos?.dicho==='pagado'))
      conflictos.push('Se ha quitado en un aparato y dado por pagado en otro · ' + p.datos.texto);
    if (!/^pago\|recibo \d{4}-\d{2}-\d{2} \d+ \d+$/.test(p.clave) || v.get(p.clave).ids.length < 2) continue;
    const altas = [...new Map(manuales.filter(m => m.clave===p.clave && m.datos && !m.antes?.length &&
      !m.datos.es && !m.datos.dicho && v.get(p.clave).ids.includes(m.id)).map(m=>[m.id,m])).values()].sort((a,b)=>a.id.localeCompare(b.id));
    if (altas.length < 2) continue;
    conflictos.push('Comprobar si son varios recibos · ' + p.datos.texto);
    recibosAntiguos[p.clave] = altas.map(m=>m.datos);
  }
  for (const m of lista(v,'mueve')) if (m.varios) conflictos.push('Revisar el movimiento de dinero del ' + corta(m.datos.cuando));
  const parciales = Map.groupBy(todos.filter(p=>p.datos.deuda),p=>p.datos.deuda);
  for (const [clave, partes] of parciales) {
    const deuda=dato(v,clave);
    const totales=new Set(partes.map(p=>p.datos.principalDeuda).filter(Number.isSafeInteger));
    if (Number.isSafeInteger(deuda?.principalDeuda)) totales.add(deuda.principalDeuda);
    const pagado=partes.reduce((s,p)=>s+p.datos.importe,0);
    if (!deuda || partes.some(p=>p.varios) || totales.size>1 || (totales.size && !totales.has(deuda.importe+pagado)))
      conflictos.push('Revisar el pago parcial de ' + (deuda?.texto || partes[0].datos.texto));
  }
  for (const p of todos) {
    const id = p.datos.ultimaParte;
    if (!id) continue;
    const parte = dato(v,id);
    if (p.varios || !parte || parte.deuda !== p.clave || parte.resto !== p.datos.importe) {
      conflictos.push('Revisar el pago parcial de ' + p.datos.texto);
    }
  }
  const pagos = todos.filter((p) => !yaPagado(p)).map((p) => ({ ...p.datos, ...deDonde(p), ...(p.variantes ? { variantes: p.variantes.map((q) => (q.datos && q.datos.dicho !== 'pagado' ? { ...sinCual(q.datos), ...deDonde(p) } : null)) } : {}), ...(p.varios ? { es: undefined, noSon: undefined, distinto: undefined } : {}), ...(p.cual ? { sinDecir: true } : p.varios ? { importe: null } : {}) }));
  const vistos = new Map();
  for (const p of pagos.filter((x) => x.importe != null && !x.pagado)) { const k = `${p.importe}|${p.vence}`; if (vistos.has(k)) avisosMano.push(`${vistos.get(k)} y ${p.texto} tienen el mismo importe y la misma fecha. Si son el mismo pago, quita uno`); vistos.set(k, p.texto); }

  const { entradas, movidos, recogidasMano } = movimientosDe(lista(v, 'mueve').filter(p=>!p.varios).map(p=>p.datos));

  // Lo previsto para un día deja de estarlo cuando se apunta que ya se ha recogido.
  const recogidas = lista(v, 'recoge').filter((r) => !r.varios).map((r) => ({ maquina: r.clave.split('|')[1], cuando: `${r.datos.dia}T23:59`, importe: null })).filter((p) => !recogidasMano.some((r) => (r.junta || r.maquina === p.maquina) && dia(r.cuando) === dia(p.cuando)));
  const prevision = prever(v, { saca, desde: recuentos[0]?.sinAyer ?? dia(recuentos[0]?.cuando ?? hoy), hoy, recogidas, cerrados: base.ajustes.cerrado });
  const clases = {};
  for (const x of v.values()) if (/^(salida|concepto|entrada|ingreso|bizum|entro)\|/.test(x.clave) && dato(v, x.clave)) clases[x.clave] = dato(v, x.clave).clase;
  const vistosV = lista(v, 'visto'), claros = vistosV.filter((x) => !x.varios || mismoVisto(v.get(x.clave))), dadosPorPagados = Object.fromEntries(claros.map((x) => [x.clave, x.datos.iguales]));
  // `dichosPagados`: todos, aunque la lista haya cambiado. `dadosExactos`: los dichos desde la 57, que guarda el nombre tal cual. Los de antes pueden ser de otro de nombre casi igual.
  const dichosPagados = vistosV.map((x) => x.clave), dadosExactos = claros.filter((x) => v.get(x.clave).distintos.some((m) => m.datos.exacto)).map((x) => x.clave);
  return { ...base, ...(mismoCorte ? { pagoConCorte: pagada, revisarCorte } : {}),
    ...(conflictos.length ? { dudas:[...(base.dudas??[]), ...new Set(conflictos)], recibosAntiguos } : {}), avisosMano, dadosPorPagados, ...(pagadosYa.length ? { pagadosYa } : {}), ...(dichosPagados.length ? { dichosPagados, dadosExactos } : {}), saca, pagada, recuento: contado, recuentoDudoso: duda ? mismos[0].cuando : undefined, cambio, pagos, entradas, movidos, recogidas: [...recogidas, ...recogidasMano], prevision, clases };
}

export function movimientosDe(movimientos, origen='apuntado a mano') {
  const entradas = [], movidos = [], recogidasMano = [];
  for (const m of movimientos) {
    const pon = (en, texto, importe, mas = {}) => entradas.push({ ...mas, ...(origen==='en el libro' ? { trasladoLibro:true } : {}), cuando: m.cuando, texto, importe, en, estado: `${origen}, ${corta(m.cuando)}`, sitio: m.sitio || undefined });
    if (m.que === 'aCasa' || m.que === 'aEstanco') movidos.push({ que: m.que, cuando: m.cuando, importe: m.importe }); // cambia de sitio: no hay ni más ni menos
    if (m.que === 'recojo') recogidasMano.push({ maquina: m.maquina, cuando: m.cuando, importe: m.importe, aMano: true, junta: m.junta || undefined, queda: m.queda === 'si', sitio: m.sitio || undefined });
    if (m.que === 'entra') pon(m.en, m.texto, m.importe);
    if (m.que === 'alBanco') { const mas = m.justificante ? { justificante:m.justificante } : {}; pon('caja', 'Efectivo llevado al banco', -m.importe, { alBanco:true, ...mas }); pon('banco', 'Efectivo ingresado en el banco', m.importe, { deCaja: true, ...mas }); }
    if (m.que === 'delBanco') { pon('banco', 'Sacado del banco', -m.importe); pon('caja', 'Efectivo sacado del banco', m.importe); }
  }
  return { entradas, movidos, recogidasMano };
}
