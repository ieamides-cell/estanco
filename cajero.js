// Ingresos en efectivo. Solo se concilian lecturas en memoria, nunca se cambia un justificante.
import { dia, corta, diasEntre, euros } from './dinero.js';

const tipos = ['cajero', 'ingresos'];
const normal = s => (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g,' ');
const indicaBanco = /^(?:(?:ingreso|ingresado|deposito|depositado|llevar|llevado|traslado)(?: de efectivo)? (?:en (?:el )?|al )?(?:cajero(?: automatico)?|banco)|al banco)[. ]*$/;
export const salidaBanco = m => m.importe < 0 && !m.clase && indicaBanco.test(normal(m.concepto));
const indicio = m => m.importe < 0 && !m.clase &&
  (/\b(cajero|banco|deposito)\b/.test(normal(m.texto)) || /^(salida( de (caja|fondos))?|ingreso|sin concepto)?$/.test(normal(m.texto)));
const posible = (t, b) => t.dia <= b.dia && diasEntre(t.dia, b.dia) <= 4;
const porFecha = (x,y) => x.dia.localeCompare(y.dia);
const suma = xs => xs.reduce((a,b) => a+b.importe,0);

// Conservar las operaciones separadas si el banco da el número de apunte.
// Un resumen antiguo no identifica al pagador ni permite inventar un desglose.
export function ingresosDeCuenta(ls, resumen, apuntes, origenes, historial) {
  const cuenta = ls[0].datos.cuenta, registros = [], porDia = new Map(), corregidos = new Set();
  const actual = new Map(apuntes.map(x => [x.n, x])), sinTipo = new Set();
  const tipoDe = x => origenes.get(x.de)?.get(x.n);
  for (const x of apuntes) {
    if (x.importe <= 0) continue;
    let tipo = tipoDe(x);
    if (!tipo && x.clase==='cajero') {
      // Lecturas antiguas con número de apunte pero sin la sexta columna.
      // Solo separar si ese día hay una sola clase posible.
      const opciones=tipos.filter(k=>resumen[k][x.dia]>0);
      if (opciones.length===1) tipo=opciones[0];
      else { tipo='ingresos'; sinTipo.add(x.dia); }
    }
    if (!tipos.includes(tipo)) continue;
    const k = tipo + '|' + x.dia;
    if (!porDia.has(k)) porDia.set(k, []);
    porDia.get(k).push({ cuenta, n:x.n, dia:x.dia, tipo, importe:x.importe });
  }
  // Una rectificación identificada puede bajar el total, cambiar la fecha o cambiar de tipo.
  for (const l of historial) for (const [n,f,i,,,tipo] of l.datos.xs) {
    const x = actual.get(n);
    if (x && i>0 && tipos.includes(tipo) && (x.importe!==i || x.dia!==f || tipoDe(x)!==tipo))
      corregidos.add(tipo+'|'+f);
  }
  // Si faltan los subtipos antiguos, ni perder los números de apunte ni añadir
  // a sus importes los totales que podrían contenerlos.
  const completos = new Set();
  for (const f of sinTipo) {
    const filas=tipos.flatMap(tipo=>porDia.get(tipo+'|'+f) ?? []);
    const total=tipos.reduce((s,tipo)=>s+(resumen[tipo][f] ?? 0),0);
    if (suma(filas)>=total) {
      completos.add(f);
      for (const x of filas) x.parcial=true;
    } else {
      for (const tipo of tipos) {
        const k=tipo+'|'+f, importe=resumen[tipo][f];
        porDia.set(k, importe ? [{ cuenta, dia:f, tipo, importe, parcial:true }] : []);
      }
    }
  }
  for (const tipo of tipos) for (const [f, total] of Object.entries(resumen[tipo])) {
    if (completos.has(f)) continue;
    const k = tipo+'|'+f, filas = porDia.get(k) ?? [], leido = suma(filas);
    if (leido >= total) continue;
    if (corregidos.has(k)) {
      const ultimo = ls[0].datos[tipo]?.[f] ?? 0;
      if (ultimo === leido && !apuntes.some(x => x.dia===f && x.clase==='cajero' && !tipoDe(x))) continue;
    }
    // El resumen es más amplio o falta el detalle de una lectura antigua.
    porDia.set(k, [{ cuenta, dia:f, tipo, importe:total, parcial:!!leido || corregidos.has(k) }]);
  }
  for (const xs of porDia.values()) registros.push(...xs);
  return registros;
}

// Lo que una persona aclara por el chat, en «Qué incluye» del movimiento «al banco» del libro:
//   banco 1234 apunte 56; strator 12:15      es ese ingreso, y ese dinero salió por Strator a esa hora
//   banco 1234 apunte 56; sin strator        es ese ingreso, y no pasó por Strator
//   … sin strator; otra salida 22/12 12:15   y esa salida de Strator es otra cosa. Dos a la misma hora se dicen dos veces
// Si no se entiende entero, null: no se aprovecha una parte.
export function justificanteDe(texto) {
  const m = normal(texto).match(/^banco (\d{4}) apunte (\d+) ?; ?(?:strator (\d{1,2}):(\d{2})|sin strator((?: ?; ?otra salida \d{2}\/\d{2} \d{2}:\d{2})*))$/);
  if (!m || (m[3] && (+m[3]>23 || +m[4]>59))) return null;
  const otras = (m[5] ?? '').match(/\d{2}\/\d{2} \d{2}:\d{2}/g) ?? [];
  if (otras.some(x=>{ const [d,s,h,q]=x.match(/\d+/g).map(Number); return !d || d>31 || !s || s>12 || h>23 || q>59; })) return null;
  return { cuenta:m[1], n:+m[2], strator:m[3] ? m[3].padStart(2,'0')+':'+m[4] : null, otras };
}

const corteEn = r => s => (s==='estanco' ? r.tienda ?? r.porSitio?.estanco?.cuando : s==='casa' ? r.porSitio?.casa?.cuando : null) ?? r.cuando;
const momento = m => m.cuando.slice(8,10)+'/'+m.cuando.slice(5,7)+' '+m.cuando.slice(11,16);
// El mismo dinero no se puede restar por el libro, o porque alguien contestó que sí en la pantalla, y además por Strator.
// Se mira al final, cuando ya se sabe qué ha quedado sin explicar. Ni el importe, ni la hora, ni un concepto que no se entiende
// demuestran que sea lo mismo ni que sea otra cosa: no se enlaza nada, se pregunta. Una salida ya explicada (un pago, un cambio) no cuenta.
function dosVeces(r, movs, entradas, ya, { dentro, fuera }, dudas) {
  const corteDe = corteEn(r);
  const restan = [...(entradas ?? []).filter(e=>e.alBanco && e.cuando>corteDe(e.sitio)).map(e=>({ e, b:ya.deNota.get(e.justificante) })), ...dentro.map(b=>({ b }))];
  const cabe = (l,m) => l.b ? posible({dia:dia(m.cuando)},l.b) : dia(m.cuando)===dia(l.e.cuando);
  const quedan = movs.filter(m=>m.importe<0 && !m.clase && !m.alBanco && !m.pago && !ya.otras.has(m) && restan.some(l=>cabe(l,m))).sort((x,y)=>x.cuando.localeCompare(y.cuando));
  // Contestar que un ingreso ya estaba fuera explica una salida de ese importe, y solo una, si Strator dice claramente que fue al banco y su día cuadra.
  // Con «Salida» o «¿Fue al cajero?» no basta: «fuera» también puede querer decir que ese dinero no era del estanco.
  for (const b of [...fuera].sort(porFecha)) {
    const i = quedan.findIndex(m=>salidaBanco(m) && !m.sinCuadre && -m.importe===b.importe && posible({dia:dia(m.cuando)},b));
    if (i>=0) quedan.splice(i,1);
  }
  if (quedan.length) dudas.add('Hay salidas de Strator sin explicar que pueden ser dinero llevado al banco: '+quedan.slice(0,4).map(m=>euros(-m.importe)+' del '+corta(m.cuando)+' a las '+m.cuando.slice(11,16)).join(', ')+(quedan.length>4 ? ' y '+(quedan.length-4)+' más' : '')+'. Di si es el mismo dinero');
}

// Primero lo aclarado. Cada dato tiene que existir y cuadrar: si algo falla no se usa nada de ese ingreso y se dice qué revisar.
// Un ingreso puede juntar dinero de varios sitios: entonces los traslados deben sumar justo ese ingreso.
function justificados(base, movs, abonos, dudas) {
  const usados = { entradas:new Set(), salidas:new Set(), abonos:new Set(), omitir:new Set(), otras:new Set(), notas:new Map(), deNota:new Map() };
  const todos = (base.entradas ?? []).filter(e=>e.en==='banco' && e.deCaja && e.justificante), r = base.recuento;
  if (!r) return usados;
  const corteDe = corteEn(r), primerDia = dia(r.cuando), cuentaSalida = new Map();
  // Las de antes de enlazar nada: así da igual en qué orden vengan las líneas del libro.
  const salidas = movs.filter(m=>m.importe<0 && !m.alBanco);
  const salidaDe = e => movs.filter(m => m.importe===-e.importe && !m.clase && m.cuando.slice(0,16)===dia(e.cuando)+'T'+e.justificante.strator);
  for (const e of todos) if (e.justificante.strator) for (const m of salidaDe(e)) cuentaSalida.set(m,(cuentaSalida.get(m)??0)+1);
  for (const [k, es] of Map.groupBy(todos, e=>e.justificante.cuenta+'|'+e.justificante.n)) {
    const [cuenta, n] = k.split('|'), b = abonos.filter(x=>String(x.cuenta)===cuenta && x.n===+n);
    const antiguo = es.every(e=>dia(e.cuando)<primerDia) && (!b.length || b.every(x=>x.dia<primerDia));
    const mal = t => { if (!antiguo) dudas.add(t+'. Mira el movimiento '+es.map(e=>e.justificante.codigo).join(' y ')); };
    if (b.length!==1) { mal('No encuentro el apunte '+n+' de la cuenta '+cuenta+' entre los ingresos en efectivo'); continue; }
    if (suma(es)!==b[0].importe) { mal('Lo llevado al banco no suma el ingreso de '+euros(b[0].importe)+' del '+corta(b[0].dia)); continue; }
    if (!es.every(e=>posible({dia:dia(e.cuando)},b[0]))) { mal('La fecha del traslado no encaja con el ingreso del '+corta(b[0].dia)); continue; }
    const pares = es.map(e=>[e, e.justificante.strator ? salidaDe(e) : null]);
    const falla = pares.find(([e,ms]) => ms && (e.sitio!=='estanco' || ms.length!==1 || ms[0].sinCuadre || cuentaSalida.get(ms[0])!==1 ||
      (ms[0].cuando>corteDe('estanco')) !== (e.cuando>corteDe('estanco'))));
    if (falla) { mal('No cuadra la salida de Strator de las '+falla[0].justificante.strator+' del '+corta(falla[0].cuando)); continue; }
    const dichas = es.flatMap(e=>e.justificante.otras), alas = x => salidas.filter(m=>momento(m)===x && posible({dia:dia(m.cuando)},b[0]));
    const sinCasar = dichas.find(x=>alas(x).length!==dichas.filter(y=>y===x).length);
    if (sinCasar) { mal('No encuentro en Strator la otra salida del '+sinCasar); continue; }
    for (const x of dichas) for (const m of alas(x)) usados.otras.add(m);
    usados.abonos.add(b[0]);
    // Qué dice la nota de ese ingreso, para cotejarlo con lo contestado antes en la pantalla.
    const resta = es.map(e=>!e.justificante.strator && e.cuando>corteDe(e.sitio));
    usados.notas.set(b[0], resta.every(Boolean) ? 'dentro' : resta.some(Boolean) ? 'parte' : 'fuera');
    for (const [e,ms] of pares) {
      usados.entradas.add(e); usados.deNota.set(e.justificante,b[0]);
      if (!ms) continue;
      ms[0].alBanco = true; usados.salidas.add(ms[0]);
      // Strator ya lo restó de la caja del turno. La línea del libro no lo resta otra vez.
      if (e.cuando>corteDe('estanco')) for (const c of base.entradas) if (c.alBanco && c.justificante===e.justificante) usados.omitir.add(c);
    }
  }
  return usados;
}

// Una salida del diario, un traslado y un abono pueden describir el mismo dinero.
// Una coincidencia de importe no demuestra que sean la misma operación.
function traslados(base, movs, dudas, avisos, ya) {
  const delBanco = (base.entradas ?? []).filter(e => e.en==='banco' && e.deCaja && e.importe>0 && !ya.entradas.has(e));
  const salidas = movs.filter(m=>indicio(m) && !ya.salidas.has(m)), cubiertas = new Set(), omitir = new Set(ya.omitir);
  const corte = base.recuento?.tienda ?? base.recuento?.porSitio?.estanco?.cuando ?? base.recuento?.cuando;
  for (const e of delBanco) {
    if (e.sitio==='casa') continue;
    const candidatas = salidas.filter(m => -m.importe===e.importe && dia(m.cuando)===dia(e.cuando));
    if (!candidatas.length) continue;
    const mismaHora = m => m.cuando.slice(0,16) === e.cuando.slice(0,16);
    const exactas = candidatas.filter(mismaHora);
    const caja = base.entradas.filter(c => c.alBanco && c.cuando===e.cuando && c.sitio===e.sitio && c.importe===-e.importe);
    const m = exactas[0];
    if (exactas.length===1 && salidaBanco(m) && !m.sinCuadre && !cubiertas.has(m) && caja.length===1 && e.sitio==='estanco') {
      cubiertas.add(m); m.alBanco = true;
      if (e.cuando > corte) {
        omitir.add(caja[0]);
        avisos.push('El traslado de '+euros(e.importe)+' del '+corta(e.cuando)+' a las '+e.cuando.slice(11,16)+' ya salió en el cierre de Strator. Solo se descuenta una vez');
      }
    } else if (e.cuando > corte || candidatas.some(x=>x.cuando>corte)) {
      dudas.add('Cotejar el traslado de '+euros(e.importe)+' del '+corta(e.cuando)+' con la salida de Strator y el justificante');
    }
  }
  const traslados = delBanco.map(e => ({ dia:dia(e.cuando), importe:e.importe, e }));
  for (const m of salidas) if (!cubiertas.has(m))
    traslados.push({ dia:dia(m.cuando), importe:-m.importe, m });
  return { traslados, entradas:omitir.size ? base.entradas.filter(e=>!omitir.has(e)) : base.entradas };
}

// Por importe, recorrer cada grupo de candidatos conectado en la ventana de cuatro días.
// Si caben dos repartos no elegir por el orden de los archivos.
function emparejar(traslados, abonos) {
  const libres = new Set(traslados);
  for (const [importe, banco] of Map.groupBy(abonos, b=>b.importe)) {
    const candidatos = traslados.filter(t=>t.importe===importe);
    if (!candidatos.length) continue;
    const vistos = new Set();
    for (const b of banco) {
      if (vistos.has(b)) continue;
      const grupo = new Set([b]), origen = new Set();
      for (const x of grupo) {
        vistos.add(x);
        for (const t of candidatos) if (!origen.has(t) && posible(t,x)) {
          origen.add(t); libres.delete(t);
          for (const y of banco) if (posible(t,y)) grupo.add(y);
        }
      }
      if (!origen.size) continue;
      const ts=[...origen].sort(porFecha), bs=[...grupo].sort(porFecha);
      // En ventanas consecutivas de igual longitud hay una única asignación si
      // el orden cronológico sirve y no se puede intercambiar ningún par vecino.
      const unica = ts.length===bs.length && ts.every((t,i)=>posible(t,bs[i]) &&
        (!i || !posible(t,bs[i-1]) || !posible(ts[i-1],bs[i])));
      if (unica && bs.every(x=>!x.parcial)) bs.forEach((x,i)=>{ x.vinculo=ts[i]; });
      else for (const x of bs) x.revisar = 'Hay varios traslados o abonos posibles';
    }
  }
  return libres;
}

// El programa anterior admitía un traslado repartido entre varios abonos y
// un traslado que cubre solo parte de un resumen. Primero van los importes exactos.
function parciales(libres, abonos) {
  const candidatos = [...libres].filter(t=>t.e);
  for (const t of candidatos) {
    const xs=abonos.filter(b=>!b.vinculo && !b.revisar && posible(t,b));
    if (!xs.length) continue;
    if (xs.some(b=>candidatos.some(u=>u!==t && posible(u,b)))) {
      for (const b of xs) b.revisar='Hay más de un posible traslado';
    } else if (xs.length>1 && suma(xs)===t.importe) {
      for (const b of xs) b.revisar='Varios abonos suman lo mismo que el traslado. Comprueba los justificantes';
    } else if (xs.length===1 && xs[0].n==null && xs[0].importe>t.importe) {
      // No atribuir el resto del resumen a otro traslado sin justificarlo.
      xs[0].importe-=t.importe;
      xs[0].resto=true;
      xs[0].revisar='El traslado solo explica parte del total del día';
    } else {
      for (const b of xs) b.revisar='El ingreso y el traslado no cuadran';
    }
  }
  for (const t of libres) if (t.m) {
    const xs=abonos.filter(b=>!b.vinculo && posible(t,b));
    if (suma(xs)>=t.importe)
      for (const b of xs) b.revisar ??= 'Cotejar el total con la salida de Strator';
  }
}

export function conciliarCajero(base, movs, leidos, avisos) {
  const dudas = new Set(base.dudas ?? []), ingresados = [], dichos = { dentro:[], fuera:[] }, r = base.recuento;
  const ya = justificados(base,movs,leidos,dudas), abonos = leidos.filter(b=>!ya.abonos.has(b));
  const { traslados:origenes, entradas } = traslados(base,movs,dudas,avisos,ya);
  if (!r) return { ingresos:ingresados, entradas, dudas:[...dudas] };
  const horas = [r.cuando,r.porSitio?.casa?.cuando,r.porSitio?.estanco?.cuando].filter(Boolean);
  const primerDia=dia(r.cuando), ultimoDia=dia([r.hasta,...horas].filter(Boolean).sort().at(-1));
  const clases=base.clases ?? {};
  const libres=emparejar(origenes,abonos), solo='No consta ni salida de Strator ni movimiento en el libro';
  parciales(libres,abonos);
  // Igual que en la cuenta original, los avisos de cajero van antes que los demás
  // ingresos del día. El orden de lectura de los extractos no cambia la lista.
  const visibles=leidos.filter(b=>b.dia>=primerDia && !b.vinculo?.e).sort((a,b)=>
    porFecha(a,b) || tipos.indexOf(a.tipo)-tipos.indexOf(b.tipo) ||
    String(a.cuenta).localeCompare(String(b.cuenta)) || (a.n??0)-(b.n??0));
  const grupos=Map.groupBy(visibles,b=>b.dia+'|'+b.tipo);
  for (const b of visibles) {
    const {dia:f, importe:i, tipo, cuenta, n} = b, m=b.vinculo?.m;
    const grupo=grupos.get(f+'|'+tipo);
    const ref=horas.some(t=>dia(t)===f) ? '|'+[...new Set(horas)].join('|') : '';
    const anterior='ingreso|'+f+'|'+tipo+'|'+i+ref;
    const clave=n!=null || grupo.length>1 ? anterior+'|'+cuenta+'#'+(n ?? 'total') : anterior;
    const dicho=clases[clave] ?? (grupo.length===1 ? clases[anterior] : null);
    const nota=ya.notas.get(b);
    if (nota) {
      if (dicho && dicho!==nota) dudas.add('El ingreso de '+euros(i)+' del '+corta(f)+' en la cuenta '+cuenta+' (apunte '+n+') se contestó en la pantalla de una forma y el libro dice otra');
      continue;
    }
    let motivo='', revisar=b.revisar;
    if (b.parcial) revisar='Falta confirmar el detalle del banco con el extracto';
    if (m && (tipo!=='cajero' || !salidaBanco(m) || m.sinCuadre))
      revisar='No se puede identificar con certeza la salida de Strator';
    if (!m && primerDia!==ultimoDia && f<=ultimoDia && f>primerDia)
      revisar='El ingreso cae entre los recuentos de casa y del estanco o el día del último';
    if (grupo.length>1 && clases['ingreso|'+f+'|'+tipo+'|'+suma(grupo)+ref])
      revisar='La respuesta anterior era para el conjunto del día';
    if (dicho==='fuera' && m && !revisar) m.alBanco=true;
    else if (dicho) dichos[dicho]?.push(b);
    let de=dicho ?? null;
    if (!dicho && revisar) {
      const texto='Revisar el ingreso de '+euros(i)+' del '+corta(f)+' en la cuenta '+cuenta+(n!=null?' (apunte '+n+')':'');
      dudas.add(texto);
      avisos.push(texto+'. '+revisar+'. Coteja el justificante y la hora del recuento en «Ingresos en el banco»');
      // En un resumen antiguo con un traslado parcial, conservar el resto
      // provisional de la 59 hasta que se confirme, sin certificar la cuenta.
      if (b.resto && tipo==='cajero' && f>ultimoDia) de='dentro';
      motivo=revisar;
    } else if (!dicho && m) {
      de='fuera'; m.alBanco=true;
      motivo='Ya salió en Strator el '+corta(m.cuando)+' a las '+m.cuando.slice(11,16);
      avisos.push('Ingreso en cajero de '+euros(i)+' del '+corta(f)+'. '+motivo+'. No se vuelve a restar');
    } else if (!dicho && tipo==='cajero' && f>ultimoDia) {
      de='dentro';
      avisos.push('He quitado del efectivo '+euros(i)+', ingresados en el cajero el '+corta(f)+': ya están en el banco. Si lo sacaste antes de contar, o no era del estanco, toca «No, ya está fuera» en «Ingresos en el banco»');
    } else if (!dicho && r.pagada && f===dia(r.pagada))
      avisos.push('El '+corta(f)+', el día que se pagó la saca, se ingresaron '+euros(i)+' en el banco. Si los sacaste antes de contar lo que quedaba, toca «No, ya está fuera» en «Ingresos en el banco»');
    else if (!dicho) avisos.push('El '+corta(f)+' se ingresaron '+euros(i)+' en efectivo en el banco. Di en «Ingresos en el banco» si ese dinero sigue contado en el efectivo: puede estar dos veces');
    // Sin rastro no se sabe si salió antes o después de contar: la fecha del banco no lo dice. La cifra queda provisional.
    const sinRastro=!dicho && !revisar && !m;
    if (sinRastro) { motivo=solo; dudas.add('Revisar el ingreso de '+euros(i)+' del '+corta(f)+' en la cuenta '+cuenta+(n!=null?' (apunte '+n+')':'')+'. '+solo); }
    ingresados.push({dia:f, importe:i, clave, de, aMano:Boolean(dicho), cuenta, n, motivo, pendiente:(!!revisar && !dicho) || sinRastro});
  }
  dosVeces(r,movs,entradas,ya,dichos,dudas);
  return { ingresos:ingresados, entradas, dudas:[...dudas] };
}