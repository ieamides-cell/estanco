// La cuenta de la saca. Reglas en REGLAS.md. Sin pantalla ni almacén: entran datos y salen líneas.
import { euros, dia, sumarDias, diasEntre, corta } from './dinero.js';
import { reflejado, reservar } from './conciliar.js';

const DIAS_TABLA = 28, FALTA_DECIR = 'falta decir cuánto hay';
// El recuento, por sitios (S10). `queda` es el cambio fijo: está en el recuento, pero no se puede usar.
export const SITIOS = { casa: 'En casa', estanco: 'En el estanco', usa: 'Cambio que se usa', queda: 'Cambio que se queda' };

// Junta lo apuntado desde los aparatos. El mismo cierre dos veces cuenta una.
// Dos importes distintos para el mismo turno: no se elige, queda como duda.
export function juntar(apuntes) {
  const unicos = new Map(apuntes.map((a) => [a.id, a]));
  const corregidos = new Set([...unicos.values()].flatMap((a) => a.corrige || []));
  const turnos = new Map();
  for (const a of unicos.values()) {
    if (corregidos.has(a.id) || a.vale === false) continue; // `vale: false`: se contó antes que otro. Se guarda, pero no cuenta
    const clave = `${a.dia}|${a.turno}`;
    if (!turnos.has(clave)) turnos.set(clave, []);
    turnos.get(clave).push(a);
  }
  return new Map([...turnos].map(([clave, lista]) => {
    const importes = [...new Set(lista.map((a) => a.importe))];
    return [clave, { importe: importes.length === 1 ? importes[0] : null, importes, apuntes: lista }];
  }));
}

// La recogida que se enseña al contar. Una prevista no vale y dos a la misma hora no se distinguen.
const claveDe = r => `${r.cuando}|${r.importe}`;
export function claveRecogida(recogidas, maquina, hasta) {
  let ultima, empate = false;
  for (const r of recogidas ?? []) {
    if (r.maquina !== maquina || !(r.importe > 0) || !(r.cuando <= hasta)) continue;
    if (!ultima || r.cuando > ultima.cuando) { ultima = r; empate = false; }
    else if (r.cuando === ultima.cuando) empate = true;
  }
  return empate ? null : ultima ? claveDe(ultima) : '';
}

// Lo que queda en una máquina según su última medida y lo que se haya recogido después: nada si se vació, o la resta si solo se cogió una parte.
export function quedaDentro(h, recogidas = []) {
  const hechas = recogidas.filter((r) => r.maquina === h.maquina && r.importe != null && r.cuando > h.cuando).sort((a, b) => a.cuando.localeCompare(b.cuando));
  if (!hechas.length) return { hechas, importe: h.importe };
  if (hechas.some((r) => !r.queda)) return { hechas, vacia: true, importe: 0 };
  const resta = h.importe == null ? null : h.importe - hechas.reduce((s, r) => s + r.importe, 0);
  return { hechas, parte: true, mas: resta < 0, importe: resta < 0 ? 0 : resta };
}
const diceSegun = (con, todas, junto) => {
  if (todas.length === 1 && junto) return con.length ? 'Si se recogen las máquinas' : 'Sin recoger las máquinas';
  if (todas.length === 1) return con.length ? `Si se recoge ${todas[0]}` : `Sin recoger ${todas[0]}`;
  return !con.length ? 'Sin recoger ninguna máquina' : con.length === todas.length ? `Si se recogen ${todas.length === 2 ? 'las dos máquinas' : 'todas las máquinas'}` : `Solo con ${con.join(' y ')}`;
};

// Cajas y bancos tienen cortes distintos. Si la hora solo distingue minutos,
// no se puede saber si un movimiento ya figura en el saldo de ese mismo minuto.
function revisarMinuto(d) {
  const efectivo = new Set(), maquinas = new Set(), rec = d.recuento;
  let banco = false;
  const coincide = (a, b) => typeof a === 'string' && typeof b === 'string' &&
    a.length >= 16 && b.length >= 16 && a.slice(0, 16) === b.slice(0, 16);
  function comprobar(cuando, en, sitio) {
    if (en === 'banco') {
      if (d.bancos?.some(b => b.importe != null && coincide(cuando, b.cuando))) banco = true;
      return;
    }
    if (rec?.importe == null) return;
    if (!rec.porSitio) {
      if (coincide(cuando, rec.cuando)) efectivo.add('el efectivo');
      return;
    }
    for (const k of ['casa', 'estanco']) {
      if (sitio && sitio !== k) continue;
      if (coincide(cuando, rec.porSitio[k]?.cuando)) efectivo.add(k === 'casa' ? 'en casa' : 'en el estanco');
    }
  }
  for (const p of d.pagos ?? []) {
    if (p.pagado && p.con !== 'aparte' && p.importe !== 0)
      comprobar(p.pagado, p.de, p.sale ?? p.sitio);
  }
  for (const e of d.entradas ?? []) {
    if (e.importe !== 0) comprobar(e.cuando, e.en, e.sale ?? e.sitio);
  }
  // Una recogida cambia dos saldos. La etiqueta del recuento no fecha la
  // lectura de la hucha. Comprobar cada lado aunque el total parezca cuadrar.
  for (const r of d.recogidas ?? []) {
    if (r.importe == null || r.importe === 0) continue;
    comprobar(r.cuando, 'caja', r.sitio);
    for (const h of d.huchas ?? []) {
      if (!r.junta && !h.junto && h.maquina !== r.maquina) continue;
      if (h.importe != null && coincide(r.cuando, h.cuando))
        maquinas.add(h.junto ? 'las máquinas juntas' : 'la máquina ' + h.maquina);
    }
  }
  if (!efectivo.size && !banco && !maquinas.size) return null;
  const pasos = [];
  if (banco) pasos.push('actualizar el saldo del banco cuando figure la operación');
  if (efectivo.size) pasos.push('volver a contar ' + [...efectivo].sort().join(' y '));
  if (maquinas.size) pasos.push('volver a leer ' + [...maquinas].sort().join(' y '));
  return 'Movimiento y saldo en el mismo minuto. En un minuto posterior, ' + pasos.join(' y ');
}

// Una liquidación puede estar en el desglose de Logista o en Otros pagos.
// Los códigos de ambas listas son distintos. Un importe igual no identifica
// la operación. Ante un cruce dudoso se conservan las dos líneas para cotejo.
function revisarRecargas(saca, pagos, resta, suma) {
  if (!saca.pago || !pagos?.length) return false;
  const nombre = texto => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tipo = t => /\b(recargas?|telefonia|e ?money|contenidos digitales)\b/.test(t);
  // Excluir solo conceptos completos de otro servicio. «Local» o «transporte»
  // en mitad de una liquidación no bastan para descartarla.
  const otroServicio = t => {
    const concepto = t.replace(/^(?:factura|pago) de /, '');
    if (/^telefonia (?:fija |movil )?del local$/.test(concepto)) return true;
    const objeto = /^recargas? (?:de |del |de la |de los )(.+)$/.exec(concepto)?.[1];
    return /^(?:(?:tarjeta de |bono de )?transporte(?: publico)?|extintor(?:es)?|vehiculo electrico|coche electrico|cartucho de tinta|toner)$/.test(objeto ?? '');
  };
  const recargas = saca.lineas.filter(l => l.importe !== 0 && tipo(nombre(l.texto)));
  // Un total sin desglose suficiente tampoco acredita que vayan aparte.
  const sinDesglose = saca.oficial && (suma == null || saca.oficial.importe !== suma || !saca.lineas.length);
  if (!recargas.length && !sinDesglose) return false;
  return pagos.some(p => {
    if (p.variantes || !(p.importe > 0) || !resta(p)) return false;
    const t = nombre(p.texto);
    if (!tipo(t)) return false;
    // Los periodos, el arrastre y las referencias pueden venir escritos de
    // formas distintas. Mantener los dos apuntes hasta comprobarlos.
    return !otroServicio(t) || recargas.some(l => nombre(l.texto) === t);
  });
}

export function calcular(d, apuntes = []) {
  const lineas = [], avisos = [...(d.avisos ?? [])], incompleta = [];
  const pon = (grupo, texto, normal, estado, mas = {}) => lineas.push({ grupo, texto, normal, poco: normal, estado, ...mas });
  const ahora = d.ahora, saca = d.saca ?? { lineas: [] }, bancos = d.bancos ?? [];
  // Sin fecha de saca o sin recuento se enseña lo que hay y se dice qué falta: nunca se inventa.
  const pago = !saca.pago ? sumarDias(dia(ahora), 1) : dia(saca.pago) < dia(ahora) ? dia(ahora) : dia(saca.pago);
  // Sin recuento solo se mira desde el último día con cierre: los días antiguos se meten para la previsión.
  const recuento = d.recuento ?? { cuando: (d.turnos ?? []).map((t) => t.dia).sort().at(-1) ?? dia(ahora), importe: null };
  const cierre = (f, t) => `${f}T${d.ajustes.turnos.find((x) => x.nombre === t).cierra}`;
  if (!saca.pago) incompleta.push('Cuánto es la saca y qué día');
  else if (saca.oficial ? !Number.isSafeInteger(saca.oficial.importe) : !saca.lineas.length) incompleta.push('Cuánto es la saca');
  incompleta.push(...(d.dudas ?? []));
  const dudaMinuto = revisarMinuto(d);
  if (dudaMinuto) incompleta.push(dudaMinuto);

  // Qué hay que pagar a Logista (R4)
  const suma = saca.lineas.reduce((s, l) => (s === null || l.importe == null ? null : s + l.importe), 0);
  if (saca.oficial) {
    pon('pagar', 'Total de Logista', saca.oficial.importe, saca.oficial.estado, { partes: saca.lineas.map((l) => ({ texto: l.texto, normal: l.importe, estado: l.estado })) });
    const dif = suma === null || !saca.lineas.length || !Number.isSafeInteger(saca.oficial.importe) ? 0 : saca.oficial.importe - suma;
    if (dif) avisos.push(`El total de Logista es ${euros(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que la suma de sus líneas`);
  } else {
    for (const l of saca.lineas) {
      pon('pagar', l.texto, l.importe, l.estado);
      if (l.importe == null) incompleta.push(l.texto);
    }
  }

  // Recuento (R1c): solo se suma lo posterior
  if (d.recuento?.cuando > ahora && Date.parse(`${d.recuento.cuando}Z`) - Date.parse(`${ahora}Z`) > 6e5) avisos.push(`El recuento pone el ${corta(d.recuento.cuando)} a las ${d.recuento.cuando.slice(11, 16)}, y todavía no es esa hora. Mira la hora del aparato donde se apuntó: lo de antes de esa hora no se está contando`);
  if (recuento.importe == null) incompleta.push(recuento.sinSaber ?? 'Recuento');
  pon('hay', recuento.titulo ?? (d.recuento ? `Recuento del ${corta(recuento.cuando)}` : 'Recuento'), recuento.importe, recuento.estado ?? (d.recuento ? 'contada' : ''), { sitio: 'recuento', ...(recuento.partes ? { partes: recuento.partes } : recuento.sitios ? { partes: Object.entries(SITIOS).map(([k, texto]) => ({ texto, normal: recuento.sitios[k], estado: k === 'queda' ? 'se quita más abajo' : '' })) } : {}) });

  // Al pagar la saca sale mucho dinero de golpe: hasta contar otra vez no se sabe cuánto queda.
  if (d.pagada && d.recuento && d.recuento.cuando <= d.pagada && d.recuento.pagada !== d.pagada && d.pagoConCorte !== d.pagada) incompleta.push(`El corte cero de la saca pagada el ${corta(d.pagada)}`);
  // Qué parte de un turno ya está en el recuento: los turnos cerrados al contar, y lo vendido hasta entonces del que estaba abierto.
  // Con los Excel puede haber un corte por sitio (S22): `cuando` es el más antiguo, `hasta` el más nuevo y `tienda` el del estanco, que es donde están las cajas.
  const corteT = recuento.tienda ?? recuento.cuando, hasta = recuento.hasta ?? recuento.cuando, diaR = dia(corteT), orden = (t) => d.ajustes.turnos.findIndex((x) => x.nombre === t);
  // `sinAyer`: el último día abierto antes del recuento, si su caja no se contó.
  // `ultima`: la última caja que el Excel dice que lleva dentro.
  const desdeR = recuento.ultima?.dia ?? recuento.sinAyer ?? diaR;
  const dentro = (f, t) => (recuento.ultima ? f < recuento.ultima.dia || (f === recuento.ultima.dia && orden(t) <= orden(recuento.ultima.turno)) : recuento.cerrados == null ? cierre(f, t) <= corteT : f < desdeR || (f === diaR && orden(t) < recuento.cerrados));
  const antes = (f, t) => (recuento.abierta && f === diaR && orden(t) === recuento.cerrados ? recuento.vendido ?? null : 0), MITAD = 'el recuento se hizo a mitad de ese turno';
  if (recuento.abierta) incompleta.push('Repetir el recuento al cerrar la caja o antes de abrir');

  // Pagos (R1, R5). Lo pagado resta solo si es posterior a la foto del sitio de donde salió.
  // Casa y el estanco pueden estar contados en días distintos: cada cosa, con el suyo si se sabe de dónde salió (S22).
  const suyo = (x) => recuento.porSitio?.[x?.sale ?? x?.sitio]?.cuando, foto = (sitio, x) => (sitio === 'banco' ? bancos.map((b) => b.cuando).sort()[0] ?? '' : suyo(x) ?? recuento.cuando);
  // Con dos bancos mirados en momentos distintos no se sabe si lo de en medio ya está en el saldo: lo que sale se quita y lo que entra no se suma (S22).
  const bancoNuevo = bancos.map((b) => b.cuando).sort().at(-1) ?? '', entreBancos = (t) => t > foto('banco') && t <= bancoNuevo;
  const enDuda = (texto, importe, t) => avisos.push(`${texto}, ${euros(Math.abs(importe))}, el ${corta(t)}: los saldos de los bancos son de momentos distintos y puede estar ya en uno. ${importe < 0 ? 'Lo resto por prudencia' : 'No lo sumo'}. Se arregla con los movimientos de los dos bancos bajados a la vez`);
  const restan = new Set(), luego = new Set(), porAclarar = new Set();
  const resta = (p) => Boolean(p) && p.con !== 'aparte' && (p.pagado ? (!p.pagado.includes('T')||p.pagado<=ahora) && !reflejado(p,bancos) && p.pagado > foto(p.de, p) : reservar(p,saca.pago) || Boolean(p.vence) && dia(p.vence) <= pago);
  if (revisarRecargas(saca, d.pagos, resta, suma)) {
    incompleta.push('si las recargas de Otros pagos ya están incluidas en Logista');
    avisos.push('Posible doble descuento de recargas. Compara la referencia y el periodo de Logista con Otros pagos. Si es la misma liquidación, corrige el duplicado en origen y actualiza. Si son distintas, conserva ambas y comprueba la cuenta a mano. La cifra seguirá pendiente mientras haya duda.');
  }
  for (const p of d.pagos || []) {
    // Dos aparatos han puesto cosas distintas: si con alguna resta de esta saca, la cuenta no se da por buena. Si no resta con ninguna, no la para.
    if (p.variantes) {
      const si = p.variantes.filter(resta); (si.length ? restan : luego).add(p.recibo);
      if (!si.length) { pon('aparte', p.texto, null, 'hay dos datos distintos: de esta saca no resta con ninguno'); continue; }
      incompleta.push(p.texto); pon('antes', p.texto, null, 'hay dos datos distintos', { dia: si.map((q) => dia(q.vence ?? q.pagado)).sort()[0] }); continue;
    }
    if(p.pagado?.includes('T')&&p.pagado>ahora){
      avisos.push(p.texto+': pago posterior a la consulta. Aún no se descuenta del disponible');
      if(p.vence&&dia(p.vence)<=pago&&p.con!=='aparte')pon('antes',p.texto,p.importe,'Pendiente hasta la hora del pago',{dia:dia(p.vence)});
      continue;
    }
    if (p.pagado) {
      if (reflejado(p,bancos) || p.con === 'aparte' || p.pagado <= foto(p.de, p)) continue;
      restan.add(p.recibo);
      if (p.importe == null) incompleta.push(p.texto); else if (p.de === 'banco' && entreBancos(p.pagado)) enDuda(p.texto, -p.importe, p.pagado);
      pon('hay', `Pagado: ${p.texto}`, p.importe == null ? null : -p.importe, `pagado el ${corta(p.pagado)}`, { cuando: p.pagado, extra: p.de === 'banco', sitio: p.de === 'banco' ? 'banco' : p.sale ?? p.sitio });
      continue;
    }
    if (reservar(p,saca.pago)) {
      // Solo en previsión. No crear un vencimiento ni alterar lo que hay hoy.
      restan.add(p.recibo);
      if (!Number.isSafeInteger(p.importe) || p.importe<0) incompleta.push(p.texto);
      pon('antes',p.texto,p.importe,'Reserva anterior a la saca, sin fecha de pago',{reserva:true,idPago:p.codigo||p.idPago||(typeof p.deExcel==='string' && p.deExcel.startsWith('#')?p.deExcel:null)});
      continue;
    }
    if (p.con !== 'aparte') (p.vence && dia(p.vence) <= pago ? restan : luego).add(p.recibo);
    if (p.reserva?.momento==='despues' && !p.vence && p.con!=='aparte') {
      pon('aparte',p.texto,p.importe,'Pendiente para después de la saca, sin fecha de pago');
      continue;
    }
    if (p.con === 'aparte') { pon('aparte', p.texto, p.importe, `se paga con ${p.conQue}`); continue; }
    if (!p.vence) { pon('aparte', p.texto, p.importe, 'sin fecha: no está restado'); avisos.push(`${p.texto}: falta la fecha de pago`); continue; }
    if (dia(p.vence) > pago) continue;
    const vencido = dia(p.vence) < dia(ahora);
    pon('antes', p.texto, p.importe, p.domiciliado ? `${vencido ? 'tocaba' : 'lo cobra el banco'} el ${corta(p.vence)}${vencido ? ': el banco todavía no lo ha cobrado' : ''}` : `${vencido ? 'venció' : 'vence'} el ${corta(p.vence)}${vencido ? ', sin confirmar' : ''}`, { dia: dia(p.vence),idPago:p.codigo||p.idPago||(typeof p.deExcel==='string' && p.deExcel.startsWith('#')?p.deExcel:null) });
    if (p.importe == null) incompleta.push(p.texto);
    if (!p.con) avisos.push(`${p.texto}: no dice con qué dinero se paga. Se resta por prudencia`);
  }
  // Recibos del banco que pueden estar puestos dos veces: si alguno resta de esta saca, la cuenta no se da por buena. Si vencen después, solo se avisa.
  for (const x of d.dudasDePagos ?? []) {
    const ahoraSi = x.de.some((k) => restan.has(k)); if (!ahoraSi && !x.de.some((k) => luego.has(k))) continue;
    if (ahoraSi) incompleta.push(x.duda);
    if (x.aviso) avisos.push(`${x.aviso}. ${ahoraSi ? `${x.de.length > 1 ? 'Cuento todos' : 'Lo cuento'}, y la cuenta no está cerrada hasta que lo digas` : `De esta saca no resta${x.de.length > 1 ? 'n' : ''}`}. ${x.arreglo}`);
    for (const k of x.de) porAclarar.add(k);
  }

  // Entradas posteriores (R1c, R1b)
  for (const e of d.entradas || []) {
    if(e.cuando>ahora)continue;
    // Entre dos cortes no se sabe si ya está: lo que sale se quita y lo que entra no se suma.
    if (e.en === 'banco' && entreBancos(e.cuando)) enDuda(e.texto, e.importe, e.cuando);
    if (e.cuando <= (e.importe > 0 ? (e.en === 'caja' ? suyo(e) ?? hasta : bancoNuevo) : foto(e.en, e))) continue;
    if (e.importe == null) incompleta.push(e.texto);
    pon('hay', e.texto, e.importe, e.estado, { cuando: e.cuando, extra: e.en === 'banco', sitio: e.en === 'banco' ? 'banco' : e.sale ?? e.sitio });
  }

  // Efectivo del recuento o de la caja que ya está en el banco (S12).
  for (const x of d.ingresados ?? []) if (x.de === 'dentro') pon('hay', `Ingresado en el banco el ${corta(x.dia)}`, -x.importe, 'salió del efectivo y ya está en el banco');

  // Salidas de la caja (S7, S8): el cierre ya las trae restadas. Solo vuelve lo guardado; lo que no se sabe se enseña y no se cuenta.
  // La caja del día del pago no se cuenta (S5): sus movimientos, tampoco.
  // Los de una caja que ya está dentro del recuento, tampoco: su hora puede ser la del cierre y caer después.
  const ultimoTurno = d.ajustes.turnos.at(-1)?.nombre, suya = (m) => (m.turno === 'día' ? ultimoTurno : m.turno); // un cierre de todo el día acaba con el último turno
  const movs = (d.movs ?? []).filter((m) => m.cuando > corteT && (m.dia ?? dia(m.cuando)) < pago && !(orden(suya(m)) >= 0 && dentro(m.dia, suya(m)))), salidas = movs.filter((m) => m.importe < 0), dudosas = salidas.filter((m) => !m.clase && !m.alBanco);
  // Guardado entre el recuento de casa y el del estanco: puede estar ya en uno de los dos. No se suma, y se dice (S22).
  const enCasa = recuento.porSitio?.casa?.cuando, entreDos = (m) => Boolean(enCasa) && m.cuando > [enCasa, corteT].sort()[0] && m.cuando <= [enCasa, corteT].sort()[1];
  for (const m of (enCasa > corteT ? movs : d.movs ?? []).filter((x) => x.importe < 0 && x.clase === 'guardado' && entreDos(x))) avisos.push(`Guardado el ${corta(m.cuando)}, ${euros(-m.importe)} («${m.texto}»): fue entre el recuento de casa y el del estanco, y puede estar ya contado. No lo sumo. Se arregla contando los dos a la vez`);
  for (const m of salidas.filter((x) => x.clase === 'guardado' && !entreDos(x))) pon('hay', `Guardado el ${corta(m.cuando)}: ${m.texto}`, -m.importe, 'salió de la caja, pero sigue estando', { cuando: m.cuando });
  for (const m of dudosas) pon('aparte', `Salida del ${corta(m.cuando)} sin explicar: ${m.texto}`, -m.importe, 'no está contada');
  if (dudosas.length) avisos.push(`${dudosas.length === 1 ? 'Hay una salida' : `Hay ${dudosas.length} salidas`} de la caja sin explicar: ${euros(-dudosas.reduce((q, m) => q + m.importe, 0))}. Di qué fue en «Entradas y salidas de la caja»`);
  // Dinero que entra en la caja sin ser venta (S13): el cierre ya lo trae sumado. Un préstamo se queda; lo demás se quita.
  for (const m of movs.filter((x) => x.importe > 0 && (x.clase !== 'prestamo' || x.repe))) {
    pon('hay', `Entró en la caja el ${corta(m.cuando)}: ${m.texto}`, -m.importe, m.repe ? 'también está apuntado a mano: se cuenta una vez' : m.clase ? 'no es dinero nuevo: ya estaba contado' : 'sin explicar: no se cuenta', { cuando: m.cuando, sitio: 'estanco' });
    if (!m.clase) avisos.push(`El ${corta(m.cuando)} entraron ${euros(m.importe)} en la caja y no se sabe qué son («${m.texto}»). No los cuento. Di qué fue en «Entradas y salidas de la caja»`);
  }

  // Cajas de la tienda: lo contado manda sobre lo calculado, y lo real sobre lo previsto (R1a, R6)
  const contados = juntar(apuntes), previstas = [], sinContar = new Map(), sinCaja = []; // día -> efectivo de los turnos sin contar; turnos ya cerrados de los que no hay nada
  if (d.tardePorConfirmar) {
    const f=d.tardePorConfirmar;
    const ap=contados.get(f+'|tarde'), declarada=(d.turnos??[]).filter(t=>t.dia===f && t.turno==='tarde');
    const cero=(ap?.importe===0 || declarada.length) && (!ap || ap.importe===0) && declarada.every(t=>t.efectivo===0 && !t.tarjeta && !t.otros?.length);
    if (!cero) incompleta.push('Confirmar la tarde del '+corta(f)+'. Si no se abrió, indica caja cero. Si se abrió, vuelve a contar al cerrar');
  }
  const prev = d.prevision;
  const deMas = (s) => (s.otros ?? []).reduce((q, o) => q + o.importe, 0), quienes = (c) => `contada · ${[...new Set(c.apuntes.map((a) => a.quien))].join(' y ')}`;
  const explica = (s) => (s.otros?.length ? { partes: [{ texto: 'Vendido en efectivo', normal: s.efectivo - deMas(s) }, ...s.otros.map((o) => ({ texto: o.texto, normal: o.importe }))] } : {});
  const dosCifras = (f, t, c) => `Caja del ${corta(f)}, ${t}: hay dos cifras distintas, ${c.apuntes.map((a) => `${euros(a.importe)} (${a.quien})`).join(' y ')}. Vuelve a apuntarla y di cuál vale`;
  const sabido = (f, t, a) => { if (a === null) incompleta.push(`Cuánto marcaba Strator al hacer el recuento del ${corta(f)}`); return a; };
  const ponContada = (f, t, c, dice = '') => { const a = sabido(f, t, antes(f, t)); pon('hay', `Caja del ${corta(f)}, ${t}`, a === null ? null : c.importe - a, a === null ? MITAD : quienes(c) + dice + yaEstaba(a), { sitio: 'estanco', caja: { dia: f, turno: t } }); };
  const yaEstaba = (a) => (a ? ` · menos ${euros(a)} que ya estaban en el recuento` : '');
  // Un día con un solo cierre para mañana y tarde: lo contado va primero y el cierre pone el resto.
  const cajaDelDia = (f, s) => {
    const nombres = d.ajustes.turnos.map((t) => t.nombre), ya = nombres.map((t) => [t, contados.get(`${f}|${t}`)]).filter(([, c]) => c);
    if (dentro(f, nombres.at(-1))) return;
    for (const [t, c] of ya) {
      if (dentro(f, t)) continue;
      if (c.importe === null) avisos.push(dosCifras(f, t, c));
      else ponContada(f, t, c);
    }
    const contado = ya.filter(([, c]) => c.importe !== null), falta = nombres.filter((t) => !contado.some(([x]) => x === t));
    if (s.tarjeta && cierre(f, nombres.at(-1)) > foto('banco')) pon('aparte', `Tarjeta del ${corta(f)}`, s.tarjeta, 'llegará por el banco');
    if (!falta.length) return;
    // Con el recuento hecho a mitad del día no se sabe qué parte es posterior, salvo que la anterior esté contada
    // o se apuntara lo que marcaba Strator al contar: es todo lo vendido ese día hasta entonces.
    const medio = falta.find((t) => antes(f, t) !== 0), marcaba = medio ? antes(f, medio) : 0;
    const partida = marcaba === null || (!marcaba && falta.some((t) => dentro(f, t))), sabe = s.efectivo != null && !partida;
    if (!sabe) incompleta.push(`Caja del ${corta(f)}`);
    const resto = sabe ? s.efectivo - contado.filter(([t]) => !marcaba || !dentro(f, t)).reduce((q, [, c]) => q + c.importe, 0) - marcaba : null;
    if (sabe) sinContar.set(f, resto);
    pon('hay', `Caja del ${corta(f)}, ${contado.length ? 'resto del día' : 'todo el día'}`, resto, partida ? 'el recuento se hizo a mitad del día' : s.estado, { sitio: 'estanco', caja: { dia: f }, ...(contado.length || !sabe ? {} : explica(s)) });
  };
  for (let f = desdeR; f < pago; f = sumarDias(f, 1)) {
    const delDia = (prev?.tienda || []).filter((p) => p.dia === f);
    const cerrado = delDia.some((p) => p.cerrado);
    // Sin previsión, respetar el cierre semanal solo si no hay cajas de ese día.
    const cierreSemanal = !delDia.length && d.ajustes.cerrado?.includes(new Date(`${f}T12:00Z`).getUTCDay());
    if ((cerrado || cierreSemanal) && !(d.turnos || []).some((x) => x.dia === f) && !d.ajustes.turnos.some((t) => contados.has(`${f}|${t.nombre}`))) continue;
    let vendido = 0, sinDato = 0, noSabe = '';
    // Una previsión puede ser solo de lo que queda de día desde una hora: lo vendido antes ya no se le quita.
    const queda = delDia.find((p) => !p.turno)?.desde, yaPaso = (t) => queda && cierre(f, t) <= `${f}T${queda}`;
    const entera = (d.turnos || []).find((x) => x.dia === f && x.turno === 'día');
    if (entera) { cajaDelDia(f, entera); continue; }
    for (const { nombre: t } of d.ajustes.turnos) {
      const c = contados.get(`${f}|${t}`), s = (d.turnos || []).find((x) => x.dia === f && x.turno === t);
      const cuando = cierre(f, t), cuenta = !dentro(f, t), a = antes(f, t);
      if (c && c.importe === null && cuenta) avisos.push(dosCifras(f, t, c));
      const efectivo = c?.importe ?? s?.efectivo;
      if (c?.importe != null || s) {
        if (!yaPaso(t)) vendido += (s?.efectivo != null ? s.efectivo - deMas(s) : efectivo ?? 0) + (s?.tarjeta ?? 0);
        // El cambio de cajero no cierra el turno. La R3 de tienda prevé caja,
        // sin tarjeta ni entradas y salidas ajenas a ventas. Una caja contada manda.
        if (cuenta && !cerrado && !c && s?.hastaParcial && s.hastaParcial.slice(0,16) <= ahora &&
            f === dia(ahora) && ahora < cuando && Number.isSafeInteger(s.efectivo)) {
          const plan = delDia.find(p => p.turno === t);
          if (plan) {
            const real = Math.max(0, s.efectivo - deMas(s));
            const normal = Math.max(0, plan.normal - real), poco = Math.max(0, plan.poco - real);
            if (normal > 0) previstas.push({dia:f, texto:corta(f)+', resto de '+t, normal, poco, estado:'cierre parcial hasta las '+s.hastaParcial.slice(11,16)});
          }
        }
        if (!cuenta) continue;
        if (c?.importe != null) ponContada(f, t, c, s?.efectivo != null && s.efectivo !== c.importe ? ` · el cierre dice ${euros(s.efectivo)}` : '');
        else {
          const valor = efectivo == null || sabido(f, t, a) === null ? null : efectivo - a;
          sinContar.set(f, (sinContar.get(f) ?? 0) + (valor ?? 0));
          if (efectivo == null) incompleta.push(`Efectivo del ${corta(f)}, ${t}`);
          pon('hay', `Caja del ${corta(f)}, ${t}`, valor, a === null ? MITAD : s.estado + yaEstaba(a), { sitio: 'estanco', caja: { dia: f, turno: t }, ...(a === 0 ? explica(s) : {}) });
        }
        if (s?.tarjeta && cuando > foto('banco')) pon('aparte', `Tarjeta del ${corta(f)}, ${t}`, s.tarjeta, 'llegará por el banco');
        continue;
      }
      if (!cuenta && yaPaso(t)) continue;
      if (!cuenta) { noSabe ||= `Caja del ${corta(f)}, ${t}, para saber lo que queda por vender`; continue; }
      if (cerrado) continue;
      const suya = delDia.find((p) => p.turno === t);
      const tarde = cuando < ahora ? 'falta contarla' : '';
      if (tarde) { avisos.push(`Falta la caja del ${corta(f)}, ${t}`); sinCaja.push({ dia: f, turno: t }); }
      const resta = sabido(f, t, a) ?? 0;
      if (suya) previstas.push({ dia: f, texto: `${corta(f)}, ${t}`, normal: Math.max(0, suya.normal - resta), poco: Math.max(0, suya.poco - resta), estado: tarde });
      else { sinDato += 1; vendido += resta; }
    }
    if (!sinDato) continue;
    const entero = delDia.find((p) => !p.turno);
    if (entero && noSabe) incompleta.push(noSabe);
    if (entero) previstas.push({ dia: f, texto: vendido ? `${corta(f)}, resto del día` : corta(f), normal: Math.max(0, entero.normal - vendido), poco: Math.max(0, entero.poco - vendido), estado: entero.estado ?? '' });
    else incompleta.push(f < dia(ahora) ? `Caja del ${corta(f)}` : prev ? `Previsión de la tienda del ${corta(f)}` : 'Previsión de ventas');
  }
  // Strator apunta los Bizum como efectivo y el dinero está en el banco (S1). Se quitan hasta contar la caja,
  // también de lo que se espera vender ese día (S9). Nunca más de lo que hay en esos turnos.
  const repes = [...new Set([...sinContar.keys(), ...previstas.map((p) => p.dia)])].sort().map((f) => {
    const hay = (k) => Math.max(0, sinContar.get(f) ?? 0) + previstas.filter((p) => p.dia === f).reduce((q, p) => q + p[k], 0), b = d.bizum?.[f] ?? 0;
    return { texto: `Bizum recibidos el ${corta(f)}`, normal: -Math.min(b, hay('normal')), poco: -Math.min(b, hay('poco')) };
  }).filter((x) => x.normal);
  if (repes.length) {
    const t = (k) => repes.reduce((q, x) => q + x[k], 0);
    pon('hay', 'Bizum que pueden estar contados dos veces', t('normal'), 'posible repetición, hasta contar la caja', { poco: t('poco'), partes: repes, sitio: 'estanco' });
    avisos.push(`Posible repetición: ${euros(-t('normal'))} de Bizum pueden estar en la caja y en el banco. Se quitan hasta contar la caja`);
  }
  for (const x of d.aparte ?? []) pon('aparte', x.texto, x.importe, x.estado);
  if (saca.pago) pon('aparte', `Ventas del ${corta(pago)}, el día del pago`, null, 'la caja de esa mañana no se cuenta', { sinCifra: true });
  const de = prev ? `prevista · ${prev.origen === 'media' ? 'media, no motor' : prev.origen}, ${corta(prev.hecha)}` : 'prevista';
  const resumen = (texto, partes, mas) => {
    if (!partes.length) return;
    const t = (k) => partes.reduce((s, p) => s + p[k], 0), a = partes[0].dia, b = partes.at(-1).dia;
    const cuando = a !== b ? `del ${corta(a)} al ${corta(b)}` : a === dia(ahora) ? 'de hoy' : `del ${corta(a)}`;
    lineas.push({ grupo: 'espera', texto: `${texto} ${cuando}`, normal: t('normal'), poco: t('poco'), estado: de, partes, ...mas });
  };
  resumen('Ventas', previstas);
  const tabla = prev?.origen === 'tabla' ? prev.hecha : previstas.some((p) => p.estado === 'semana normal') ? prev.semanaDe : null;
  if (tabla && diasEntre(tabla, ahora) > DIAS_TABLA) avisos.push(`La tabla de previsión es del ${corta(tabla)} y tiene más de cuatro semanas. Hay que renovarla`);

  // Cambio (R3), huchas y máquinas (R2), bancos
  if (d.cambio) pon('hay', 'Cambio que no se toca', -d.cambio.importe, d.cambio.fuera ? 'no está dentro del recuento' : d.cambio.delRecuento ? 'el que dice el recuento' : `fijado el ${corta(d.cambio.fecha)}`, { sitio: 'queda' });
  else { pon('hay', 'Cambio que no se toca', null, '', { sitio: 'queda' }); incompleta.push('Cambio que no se toca'); }
  const huchas = [], maquinas = [], medias = new Set();
  // Lo recogido antes de contar está en el recuento, salvo que se dijera que la última recogida se dejó aparte.
  // `si` y `no`: hasta cuándo dice un recuento que lo recogido de esa máquina está dentro, o aparte.
  const dicho = (m) => recuento.recogida?.[m] ?? (recuento.maquinas?.[m] ? { [recuento.maquinas[m]]: hasta, noAqui: true } : {});
  const ultimaDe = (m, el) => (d.recogidas || []).filter((r) => r.maquina === m && r.importe != null && r.cuando <= el).map((r) => r.cuando).sort().at(-1);
  // En un recuento mixto la parte de la aplicación es la de antes. La de después no mueve su pregunta.
  const revisar = new Set();
  for (const [m, clave] of Object.entries(recuento.clavesRecogida ?? {})) {
    if (clave && clave === claveRecogida(d.recogidas, m, recuento.cuando)) continue;
    revisar.add(m);
    incompleta.push(`Si la última recogida de ${m} está dentro del arqueo`);
    avisos.push(`Ha cambiado la última recogida de ${m}. Corrige el arqueo del ${corta(recuento.cuando)} a las ${recuento.cuando.slice(11, 16)} y confirma si está dentro`);
    pon('hay', `Recogida pendiente de confirmar de ${m}`, null, 'falta revisar el arqueo');
  }
  for (const m of Object.keys(recuento.recogida ?? recuento.maquinas ?? {})) {
    const x = dicho(m); if (revisar.has(m) || !x.no || x.si >= x.no || ultimaDe(m, x.no)) continue;
    if (x.noAqui) avisos.push(`Lo recogido de ${m} está aparte del recuento y no sé cuánto es. Apúntalo en «Dinero que entra o cambia de sitio»`);
    else if (!recuento.siguen?.includes(m)) avisos.push(`El ${d.conLibro ? 'libro' : 'Excel'} dice que lo recogido de ${m} no va en el dinero contado, y no trae cuánto es`);
  }
  for (const r of (d.recogidas || []).filter((x) => x.importe != null)) {
    if (revisar.has(r.maquina) && r.cuando <= recuento.cuando) continue;
    const x = dicho(r.maquina), yaEsta = r.cuando <= x.si, clave = x.noAqui && recuento.clavesRecogida?.[r.maquina];
    const laAparte = Boolean(x.no) && (clave ? clave === claveDe(r) : r.cuando === ultimaDe(r.maquina, x.no)), calla = Boolean(x.callan?.some((c) => c.cuando >= r.cuando && (!r.sitio || r.sitio === c.sitio))), aparte = laAparte && !yaEsta && !calla;
    // Casa y el estanco contados en días distintos: lo recogido va a casa, salvo que se haya dicho otra cosa. Si ese sitio se contó antes, no se sabe si está en lo del otro (S22).
    const enMedio = !yaEsta && !aparte && r.cuando <= hasta && r.cuando > recuento.porSitio?.[r.sitio || 'casa']?.cuando;
    // Tampoco se sabe si un arqueo de aquí la contó, sin decir en qué sitio, y después otro recuento la da por aparte.
    if ((enMedio && !r.sitio) || (laAparte && (yaEsta ? x.siAqui && x.no > x.si : calla))) avisos.push(`Recogida de ${r.maquina} del ${corta(r.cuando)}, ${euros(r.importe)}: casa y el estanco se contaron en momentos distintos, y puede estar ya contada. No la sumo. Se arregla contando los dos a la vez`);
    else if (r.cuando > hasta || aparte || enMedio) pon('hay', r.junta ? 'Recogido de las máquinas' : `Recogida de ${r.maquina}`, r.importe, `recogida el ${corta(r.cuando)}${r.aMano ? ', apuntada a mano' : ''}${aparte ? ', aparte del recuento' : ''}`, { cuando: r.cuando, sitio: r.aMano ? r.sitio : r.sitio ?? 'casa' });
  }
  for (const h0 of d.huchas || []) {
    // De todas juntas no se sabe qué parte era de la que se ha recogido después: falta decir cuánto queda.
    const h = h0.junto && (d.recogidas || []).some((r) => r.maquina !== h0.maquina && r.importe != null && r.cuando > h0.cuando && r.cuando < ahora) ? { ...h0, importe: null } : h0, suyas = (d.recogidas || []).filter((r) => r.maquina === h.maquina);
    // Si solo se cogió una parte, la hucha sigue ahí con lo que quede.
    const q = quedaDentro(h, suyas), hechas = q.parte ? [] : q.hechas;
    if (q.mas) avisos.push(`De ${h.maquina} se ha recogido más de lo que decía su último informe. Lo que quede dentro no se cuenta hasta que haya uno nuevo`);
    // Se contó lo de esa máquina, pero la medida es de antes y todavía no ha llegado su recogida: estaría dos veces.
    const incluida = dicho(h.maquina).si, recogida = ultimaDe(h.maquina,incluida);
    const contada = !hechas.length && !q.parte && h.cuando <= incluida && (!recogida || recogida>=h.cuando);
    if (contada) avisos.push(`${recuento.excel ? `En el ${d.conLibro ? 'libro' : 'Excel'}, lo` : 'Lo'} recogido de ${h.maquina} ya está en el recuento. Su hucha no se cuenta hasta que haya un informe más nuevo`);
    if (!hechas.length && !contada) huchas.push({ maquina: h.maquina, ...(h.junto ? { junto: true } : {}), texto: h.maquina, normal: q.importe, estado: q.importe == null ? FALTA_DECIR : `medida el ${corta(h.cuando)}, ${q.parte ? `menos lo recogido el ${corta(q.hechas.at(-1).cuando)}` : 'sin recoger'}` });
    for (const r of suyas.filter((x) => x.importe == null && x.cuando < ahora && x.cuando > h.cuando)) avisos.push(`${r.maquina}: había recogida el ${corta(r.cuando)} y falta el importe`);
    const desde = dia([h.cuando, ...hechas.map((r) => r.cuando), ...(contada ? [dicho(h.maquina).si] : [])].sort().at(-1));
    const ultima = suyas.filter((r) => r.importe == null && r.cuando >= ahora && r.cuando < (saca.pago ?? pago)).map((r) => dia(r.cuando)).sort().at(-1);
    // El día de la medida y el de la recogida van a medias: no se cuentan, y se dice (S3).
    if (ultima) { medias.add(desde); medias.add(ultima); }
    else if (saca.pago && diasEntre(desde, pago) > 1) pon('aparte', `Ventas de ${h.maquina} hasta la saca`, null, 'no se sabe cuándo se recoge antes del pago', { sinCifra: true });
    for (let f = sumarDias(desde, 1); ultima && f < ultima; f = sumarDias(f, 1)) {
      const p = (prev?.maquinas || []).find((x) => x.maquina === h.maquina && x.dia === f);
      if (p) maquinas.push({ maquina: h.maquina, dia: f, texto: `${h.maquina}, ${corta(f)}`, normal: p.normal, poco: p.poco, estado: '' });
      else incompleta.push(`Previsión de ${h.maquina} del ${corta(f)}`);
    }
  }
  if (!d.huchas || huchas.some((h) => h.normal == null)) incompleta.push('Huchas de las máquinas');
  if (huchas.length) pon('hay', 'Huchas de las máquinas', huchas.reduce((s, h) => s + (h.normal ?? 0), 0), 'calculada, sin recoger', { partes: huchas, extra: true, sitio: 'maquina' });
  resumen('Ventas de las máquinas', maquinas.sort((a, b) => a.dia.localeCompare(b.dia)), { extra: true });
  if (medias.size) pon('aparte', `Ventas de las máquinas del ${[...medias].sort().map(corta).join(' y del ')}`, null, 'días de medida o de recogida: van a medias', { sinCifra: true });
  if (!d.bancos) incompleta.push('Banco');
  for (const b of bancos) {
    pon('hay', b.texto, b.importe, b.importe == null ? FALTA_DECIR : `banco, ${corta(b.cuando)}`, { extra: true, sitio: 'banco', banco: true });
    if (b.importe == null) incompleta.push(b.texto);
  }

  const total = (g, k, vale = () => true) => lineas.filter((l) => l.grupo === g && vale(l)).reduce((s, l) => s + (l[k] ?? 0), 0);
  const falta = (k, vale) => total('pagar', k) + total('antes', k) - total('hay', k, vale) - total('espera', k, vale);
  const sinExtra = (l) => !l.extra;
  // La falta según qué máquinas se lleguen a recoger: con todas, con cada una y con ninguna.
  const deMaquinas = [...huchas, ...maquinas], nombres = [...new Set(deMaquinas.map((x) => x.maquina))].sort();
  // Una máquina vacía y sin ventas esperadas no cambia nada: no gasta una línea.
  const pesan = nombres.filter((m) => deMaquinas.some((x) => x.maquina === m && (x.normal !== 0 || (x.poco ?? 0) !== 0)));
  const pares = pesan.length === 3 ? pesan.map((x) => pesan.filter((y) => y !== x)) : [], solas = pesan.length > 1 ? pesan.map((x) => [x]) : [];
  const segun = !nombres.length ? [] : [nombres, ...pares, ...solas, []].map((con) => {
    const deja = (k) => deMaquinas.filter((x) => !con.includes(x.maquina)).reduce((s, x) => s + (x[k] ?? x.normal ?? 0), 0);
    return { con, texto: diceSegun(con, nombres, huchas.some((h) => h.junto)), normal: falta('normal') + deja('normal'), poco: falta('poco') + deja('poco') };
  });
  return {
    ...(dudaMinuto ? { dudaMinuto } : {}),
    porAclarar: [...porAclarar],
    ...(revisar.size ? { revisarRecogidas: [...revisar] } : {}),
    lineas, avisos, incompleta: [...new Set(incompleta)], total, segun, pesan, pago, sinCaja, movs,
    normal: falta('normal'), poco: falta('poco'), normalSin: falta('normal', sinExtra), pocoSin: falta('poco', sinExtra),
  };
}

// Ambos escenarios conservan la saca y las mismas ventas. Solo se aparta
// el grupo que ya muestra la cuenta en «Otros pagos antes de la saca».
export function compararPagos(r) {
  if (!r.pago || r.incompleta.length || !Number.isSafeInteger(r.normal)) return null;
  const pagos = r.lineas.filter((l) => l.grupo === 'antes');
  if (pagos.some((l) => !Number.isSafeInteger(l.normal))) return null;
  const total = r.total('antes', 'normal');
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(r.normal - total)) return null;
  return { sinOtros: r.normal - total, conOtros: r.normal, total };
}

// Lo que falta, en una frase. Lo mismo para muchos días seguidos se dice una vez, con cuántos son.
export function loQueFalta(incompleta) {
  const g = Map.groupBy(incompleta, (t) => t.match(/^(Previsión de .+) del \d+\/\d+$/)?.[1] ?? t);
  return [...g].map(([que, ts]) => (ts.length < 3 ? ts.join(', ') : `${que}, ${ts.length} días`)).join(' · ');
}
