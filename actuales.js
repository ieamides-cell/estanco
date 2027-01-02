// Registro acumulativo del ensayo. Los XLSX de origen se reconocen exclusivamente en archivos.js.
import { euros, dia, sumarDias, diasEntre, corta, aCentimos } from './dinero.js';
import { csv, plano } from './leer.js';
import { componer, vigentes, masNueva } from './archivos.js';
import { DEL_EXCEL, lista, movimientosDe, dato, prever, comoSaca, pagadas, festivo, abiertoAntes, diasPagados, preverMano } from './mano.js';
import { revisarFacturas, conRecibos, conCobrados } from './logista.js';
import { conCorte } from './corte.js';
import { justificanteDe } from './cajero.js';
import { gastos } from './gastos.js';
import { conciliar } from './conciliar.js';
import { elegirPropia } from './hipotesis.js';
import { ejercicioDe, verificarOperaciones, esDelTraslado, independienteDe } from './ejercicio.js';
import { reconstruirFiscal, vistaPlanes } from './expediente.js';

export const HOJA = 'APLICACION', LIBRO = 'LIBRO_2027.csv';
const COLUMNAS = { clave: 'clave', concepto: 'concepto', fecha: 'fecha', hora: 'hora', importe: 'importe', sabe: 'como se sabe', con: 'con que se paga', codigo: 'codigo', donde: 'donde', caso: 'caso', estado: 'estado', incluye: 'que incluye' };
const CLAVES = ['movimiento', 'corte', 'recuento', 'cambio', 'saca', 'pago', 'prestamo', 'prevision', 'ingreso', 'caja', 'gasto', 'casa'], ESTADOS = ['', 'pendiente', 'pagado', 'cobrado', 'por confirmar'];
const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
const dos = (n) => String(n).padStart(2, '0');

// ---- De la hoja a filas. Las fechas de Excel son días contados desde 1900; la hora, un trozo de día.
const unDia = (t) => { const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${dos(m[2])}-${dos(m[1])}` : /^\d{5}(\.\d+)?$/.test(t) ? new Date(Math.floor(+t - 25569) * 864e5).toISOString().slice(0, 10) : null; };
const unaHora = (t) => { const m = t.match(/^(\d{1,2}):(\d\d)/); if (m) return `${dos(m[1])}:${m[2]}`; if (!t || !Number.isFinite(+t)) return null; const n = Math.min(1439, Math.round((+t % 1) * 1440)); return `${dos(Math.floor(n / 60))}:${dos(n % 60)}`; };
const centimos = (t) => (t !== '' && Number.isFinite(+t) && +t >= 0 ? Math.round(+t * 100) : null);
// «caja 22/12/2026 mañana; recogida Uno; sin recogida Dos; sin cambio»
function dentroDe(t) {
  const r = { cajas: [], si: [], no: [], cambio: true, raro: [] };
  for (const x of t.split(/[;\n]/).map(plano).filter(Boolean)) {
    const caja = x.match(/^caja (?:del )?(\d{1,2}\/\d{1,2}\/\d{4})(?:,? (.+))?$/), rec = x.match(/^(sin )?recogida (?:de )?(.+)$/);
    if (x === 'sin cambio') r.cambio = false; else if (caja) r.cajas.push({ dia: unDia(caja[1]), turno: caja[2] ?? null }); else if (rec) r[rec[1] ? 'no' : 'si'].push(rec[2]); else r.raro.push(x);
  }
  return r;
}

export function filasDe(tabla, libro, sitio = `fila # de la hoja ${HOJA}`) {
  const i = tabla.findIndex((f) => plano(f[0]) === 'clave'), cab = (tabla[i] ?? []).map(plano), falta = Object.values(COLUMNAS).filter((c) => !cab.includes(c)), avisos = [];
  if (i < 0 || falta.length) return { filas: [], avisos, fallo: i < 0 ? `La hoja ${HOJA} de ${libro} no tiene cabecera` : `En la hoja ${HOJA} de ${libro} falta la columna «${falta[0]}»` };
  const filas = [], iA = cab.indexOf('anotado');
  tabla.slice(i + 1).forEach((f, n) => {
    const v = Object.fromEntries(Object.entries(COLUMNAS).map(([k, c]) => [k, f[cab.indexOf(c)] ?? ''])), clave = plano(v.clave), estado = plano(v.estado), di = (t) => avisos.push(`${libro}, ${sitio.replace('#', i + n + 2)}: ${t}`);
    if (!Object.values(v).some(Boolean)) return;
    if (!CLAVES.includes(clave)) { di(`no conozco la clave «${v.clave}». No la uso`); return; }
    const d = unDia(v.fecha), h = unaHora(v.hora) ?? (+v.fecha % 1 ? unaHora(v.fecha) : null), importe = centimos(v.importe);
    if (!ESTADOS.includes(estado)) di(`no conozco el estado «${v.estado}». La dejo por confirmar`);
    if (v.importe && importe === null) di('el importe no es un número en positivo. Lo cuento como dato que falta');
    // De un pago, un préstamo o un ingreso sin fecha se avisa más adelante, con su nombre.
    if (!d && clave !== 'cambio' && !(['pago', 'prestamo'].includes(clave) && ['', 'pendiente', 'por confirmar'].includes(estado)) && !(clave === 'ingreso' && estado === 'por confirmar')) di('no trae la fecha');
    filas.push({ clave, texto: v.concepto || clave, dia: d, hora: h, importe, sabe: v.sabe.toLowerCase(), con: v.con, codigo: v.codigo, donde: v.donde, caso: plano(v.caso), estado: ESTADOS.includes(estado) ? estado : 'por confirmar', ...(v.incluye ? { incluye: v.incluye } : {}), ...(iA >= 0 ? { anotado: unDia(f[iA] ?? '') } : {}), libro });
  });
  return { filas, avisos };
}

// Las correcciones del registro se añaden al final y preservan el historial.
// Con el mismo código manda la última, y «anulado» la quita. La última línea dice cuántas hay: si no cuadra, está a medio escribir.
// Si no hay registro completo, la carpeta de ensayo conserva el anterior. No vuelve a los cinco libros.
const NOMBRE = 'Libro de 2027', cabezas = (cab, t) => cab.findIndex((c) => plano(c) === t);
// La aplicación conserva una huella de las líneas originales, incluidas las ya
// sustituidas. Corregir es añadir otra línea con su código. Una sustitución
// silenciosa en el historial no queda oculta aunque coincidan suma y recuento.
// Lo que se saca del registro cambia con el lector. Al cambiarlo, subir este número: lo guardado se rehace al volver a leer el registro.
export const LECTOR=2;
export const deEsteLector=l=>(l.datos?.lector??1)>=LECTOR;
// Ya está leído, y por un lector igual o posterior.
export const yaLeido=(lecturas,l)=>lecturas.some(x=>x.id===l.id&&(x.datos?.lector??1)>=(l.datos?.lector??1));
const firmaFilas=async filas=>hex(new TextEncoder().encode(JSON.stringify(filas)));
export async function leerLibro(dame, vistos = [], anterior = null) {
  const b = await dame(LIBRO); if (!b) return null;
  const id = (await hex(b)).slice(0, 32); if (vistos.includes(id) && (!anterior||anterior.id===id)) return { igual: id, libro: true };
  const tabla = csv(b), fin = tabla.pop() ?? []; if (plano(fin[0]) === 'fin' && +fin[1] === 0 && tabla.length === 1) return null; // recién hecho, sin nada dentro
  const cab = tabla[0] ?? [], [iC, iE, iI, iA] = ['codigo', 'estado', 'importe', 'anotado'].map((t) => cabezas(cab, t));
  if (plano(fin[0]) !== 'fin' || !/^\d+$/.test(fin[1]) || fin.slice(2).some(Boolean) || +fin[1] !== tabla.length - 1) return { fallo: 'El libro de 2027 está a medias. No lo uso', libro: true };
  if (iA < 0) return { fallo: 'En el libro de 2027 falta la columna «anotado»', libro: true };
  if(iC<0||iE<0||iI<0)return {fallo:'Faltan columnas del registro. Se conserva el corte anterior',libro:true};
  const firmas=new Set(),iD=cabezas(cab,'fecha'),iK=cabezas(cab,'clave'),iH=cabezas(cab,'hora');
  if(cab.some(c=>!c)||new Set(cab.map(plano)).size!==cab.length)return {fallo:'El registro tiene columnas repetidas o sin identificar',libro:true};
  const existe=f=>!!f&&Number.isFinite(Date.parse(f+'T00:00Z'))&&new Date(f+'T00:00Z').toISOString().slice(0,10)===f;
  for(const f of tabla.slice(1)){
    if(f.length<cab.length||f.slice(cab.length).some(Boolean))return {fallo:'El registro está a medias. Hay una fila cortada',libro:true};
    const sello=/^(\d\d)\/(\d\d)\/(\d{4}) ([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.exec(f[iA]);
    if(!sello||!existe(unDia(f[iA]))||(f[iD]&&!existe(unDia(f[iD]))))return {fallo:'El registro contiene una fecha incompleta o imposible',libro:true};
    if(f[iI]&&!Number.isSafeInteger(aCentimos(f[iI])))return {fallo:'Hay un importe incompleto en el registro',libro:true};
    if(iK<0||!CLAVES.includes(plano(f[iK])))return {fallo:'Se ha encontrado una clase de operación desconocida. Revisa el registro',libro:true};
    const estado=plano(f[iE]);
    if(!ESTADOS.includes(estado)&&estado!=='anulado')return {fallo:'Estado de operación desconocido. Revisa el registro',libro:true};
    if(f[iH]&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(f[iH]))return {fallo:'Hora de operación incorrecta en el registro',libro:true};
    if(!f[iC])continue;
    const k=JSON.stringify(f);
    if(firmas.has(k))return {fallo:'Hay una línea repetida con el mismo código en el registro. Se conserva el corte anterior',libro:true};
    firmas.add(k);
  }
  const previo=anterior?.historial;
  if(previo && (!Number.isSafeInteger(previo.n)||previo.n<1||previo.n>tabla.length-1||
       await firmaFilas(tabla.slice(0,previo.n+1))!==previo.huella))
    return {fallo:'El registro es anterior o ha cambiado una línea ya guardada. Se mantiene el corte anterior',libro:true};
  let separadas;
  try{separadas=verificarOperaciones(tabla)}
  catch(e){return {fallo:e?.corte?e.message:'No se pudo contrastar la procedencia de las operaciones',libro:true}}
  if(vistos.includes(id))return {igual:id,libro:true};
  const historial={n:tabla.length-1,huella:await firmaFilas(tabla)};
  const ultima = new Map(), previas=new Map();
  tabla.forEach((f,n)=>{if(!n||!f[iC])return;
    const k=plano(f[iC]),prev=tabla[ultima.get(k)];
    if(prev&&plano(prev[iE])==='pendiente'&&plano(f[iE])==='pagado'){
      const pasada=prev.map((x,i)=>i===iI&&aCentimos(x)!==null?(aCentimos(x)/100).toFixed(2):x);
      const anterior=filasDe([cab,pasada],NOMBRE).filas[0];
      if(anterior)previas.set(k,anterior);
    }
    ultima.set(k,n);
  });
  // Las que ya no valen se quedan en blanco: así el número de línea que se dice es el del archivo.
  const vale = tabla.map((f, n) => (!n ? f : (f[iC] && ultima.get(plano(f[iC])) !== n) || plano(f[iE]) === 'anulado' ? [] : f.map((x, i) => { const c = i === iI ? aCentimos(x) : null; return c === null ? x : (c / 100).toFixed(2); })));
  const { filas, avisos, fallo } = filasDe(vale, NOMBRE, 'línea #'); if (fallo) return { fallo: 'En el libro de 2027 falta alguna columna', libro: true };
  // Las confirmaciones salen del registro entero: la última línea sola no dice si la otra operación existía o ha cambiado.
  for(const f of filas){const x=separadas.get(plano(f.codigo));if(x)f.separadas=x}
  for(const f of filas)if(f.estado==='pagado'&&previas.has(plano(f.codigo)))f.pendienteAnterior=previas.get(plano(f.codigo));
  const de = tabla.slice(1).map((f) => { const m = (f[iA] ?? '').match(/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)/); return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : ''; }).sort().at(-1) || `${new Date().getFullYear()}-01-01T00:00`;
  // Mostrar las operaciones del chat sin llevar al navegador el campo libre de procedencia.
  const [autor, concepto, donde, tipo, fecha, hora] = ['quien', 'concepto', 'donde', 'clave', 'fecha', 'hora'].map((k) => cabezas(cab, k));
  const delChat = tabla.slice(1).filter((f) => ['chat', 'arquitecto', 'arquitecto contable'].includes(plano(f[autor] ?? '')));
  const registro = delChat.slice(-20).reverse()
    .map((f) => ({
      fecha: f[iA], concepto: f[concepto] || f[tipo], lugar: f[donde], importe: aCentimos(f[iI]), estado: f[iE],
      tipo: plano(f[tipo]), dia: unDia(f[fecha] ?? ''), hora: unaHora(f[hora] ?? ''),
      sustituido: Boolean(f[iC] && tabla[ultima.get(plano(f[iC]))] !== f)
    }));
  return { lectura: { clave: 'libro', tipo: 'actuales', id, historial, cuando: de, leido: new Date().toISOString(), datos: { actual: dia(de), filas, avisos, libro: true, lector: LECTOR, ...(registro.length ? { registro, totalRegistro: delChat.length } : {}) } } };
}
// Con el libro, lo que decía «Excel» dice «libro». Solo cambian las palabras: los números son los mismos.
const PALABRAS = [[/ de la hoja APLICACION/g, ''], [/\bde los Excel\b/g, 'del libro'], [/\blos Excel\b/g, 'el libro'], [/\bExcel\b/g, 'libro'], [/\b(el|al|del) motor\b/gi, '$1 libro']];
export const deLibro = (t) => PALABRAS.reduce((x, [a, b]) => x.replace(a, b), t);
const NUESTRAS = new Set(['estado', 'titulo', 'sinSaber', 'avisos', 'avisosMano', 'avisosExcel', 'dudas']);
const conLibro = (x, k) => (typeof x === 'string' ? (NUESTRAS.has(k) ? deLibro(x) : x) : Array.isArray(x) ? x.map((y) => conLibro(y, k)) : x && Object.getPrototypeOf(x) === Object.prototype ? Object.fromEntries(Object.entries(x).map(([q, y]) => [q, conLibro(y, q)])) : x);

// ---- De filas a la cuenta
const sitioDe = (t) => { const p = plano(t); return p === 'casa' ? 'casa' : p === 'estanco' || p === 'tienda' ? 'estanco' : /^banco\b/.test(p) ? 'banco' : /^maquina\b/.test(p) ? 'maquina' : null; };
const maquinaDe = (t) => t.replace(/^\s*m[aá]quina\s*:?\s*/i, '').trim();
const nombreEquipo=t=>maquinaDe(String(t??'')).normalize('NFC').replace(/\s+/g,' ').trim().toLocaleLowerCase('es').replace(/^bar (?=\S)/,'');
export const mismaMaquina=(a,b)=>!!nombreEquipo(a)&&nombreEquipo(a)===nombreEquipo(b);
const referenciaHucha=f=>f.codigo?.startsWith('AP26-')?f.codigo.slice(5):null;
const sumaMin = (h, n) => { const [a, b] = h.split(':').map(Number), t = Math.min(1439, a * 60 + b + n); return `${dos(Math.floor(t / 60))}:${dos(t % 60)}`; };
const instante = (f) => `${f.dia}T${f.hora ?? '00:00'}`, cuandoDice = (t) => `${corta(t)} a las ${t.slice(11)}`;
const cerca = (a, b, n = 3) => Boolean(a && b) && Math.abs(diasEntre(a, b)) <= n;

// La caja de un turno no es todo lo que hay en el estanco: puesta como corte borraría el resto, y como ingreso se contaría dos veces con el cierre de Strator.
// Se reconoce por la clave `caja` o por el concepto («Caja de la tarde»), y va con las cajas de los turnos.
const esCaja = (f) => f.clave === 'caja' || (['corte', 'recuento', 'ingreso'].includes(f.clave) && /^caja\b.*\b(manana|tarde)\b/.test(plano(f.texto)));

// Las fechas y la suma solo sirven para preguntar. Se preservan las horas y
// los sitios de los pagos reales, incluso si hay un recuento entre dos salidas.
function puedeSumar(opciones,total) {
  const sumas=new Set([0]);
  for (const {importe} of opciones) {
    for (const suma of [...sumas]) {
      if (suma+importe===total) return true;
      if (suma+importe<total) sumas.add(suma+importe);
      if (sumas.size>10000) return true; // Si no se puede descartar, pedir contraste.
    }
  }
  return false;
}

function gruposDePago(filas,v,dudas,asociados,cortes) {
  const mano=lista(v,'pago').filter(m=>!m.varios && m.datos.pagado && m.datos.con!=='aparte' &&
    !m.datos.excel && !m.clave.startsWith('pago|recibo ') && !m.clave.startsWith(DEL_EXCEL));
  const grupos=[], usados=new Set(), reunidos=new Set(), omitirManuales=new Set(), sitios=new Map(), origenes=new Map(), declarados=new Map();
  const repeticiones=new Map();
  const importados=filas.map(f=>{
    // Una fila sin código conserva su propia identidad, incluso si hay dos iguales.
    const huella=JSON.stringify([f.clave,f.conceptoOrigen || f.texto,f.dia,f.hora,f.donde,f.importe,f.codigo]);
    const n=(repeticiones.get(huella)??0)+1;
    repeticiones.set(huella,n);
    const id=f.codigo?'#'+f.codigo:(f.conceptoOrigen || f.texto);
    return {f,id,clave:f.codigo?id:'fila|'+huella+'|'+n,sitio:sitioDe(f.donde),pagado:instante(f),importe:f.importe};
  });
  const compatibles=(p,q)=>p.de===(q.sitio==='banco'?'banco':'caja') &&
    (!(p.sitio||p.sale) || !q.sitio || (p.sitio||p.sale)===q.sitio);
  // Evitar que las salidas de otro sitio o de otro mes formen un total por azar.
  // Los préstamos y pagos parciales pueden cruzar meses. Una parte cercana también
  // puede completar una entrega antigua por su importe exacto.
  const esDeuda=f=>f && (f.clave==='prestamo' || /^PARTE-/i.test(f.codigo));
  const partesDe=(total,filas,datos,compatible)=>{
    const menores=filas.filter(x=>datos(x).importe>0 && datos(x).importe<total.importe && compatible(datos(x)));
    const proxima=x=>cerca(dia(datos(x).pagado),dia(total.pagado));
    const cercaDelTotal=new Set(menores.filter(proxima).map(x=>datos(x).importe));
    const ultimas=menores.filter(x=>cerca(dia(datos(x).pagado),dia(total.pagado),60));
    const exacto=ultimas.reduce((s,x)=>s+datos(x).importe,0)===total.importe;
    return menores.filter(x=>{
      const p=datos(x);
      return proxima(x) || cercaDelTotal.has(total.importe-p.importe) ||
        ((exacto || esDeuda(total.f) || esDeuda(p.f)) && cerca(dia(p.pagado),dia(total.pagado),60));
    });
  };
  function comprobar(g) {
    const {clave,id,importe,opciones,inverso}=g;
    opciones.sort((a,b)=>a.clave.localeCompare(b.clave));
    const anterior=v.get(clave)?.distintos.some(x=>x.datos);
    if (!anterior && (opciones.length<2 || !puedeSumar(opciones,importe))) return;
    const ref=JSON.stringify([id,dia(g.cuando),g.cuando.slice(11),g.donde,importe,opciones]);
    const decision=dato(v,clave);
    const claves=decision?.ref===ref && Array.isArray(decision.claves) ? decision.claves : null;
    const elegidos=opciones.filter(p=>claves?.includes(p.clave));
    const miembros=[g.miembro,...elegidos.map(p=>p.clave)];
    let estado='pendiente';
    if (claves?.length===0) {
      estado='distintos';
      for (const p of opciones) {
        const manual=inverso?g.miembro:p.clave;
        const archivo=inverso?p.clave:g.miembro;
        if(!declarados.has(manual)) declarados.set(manual,new Set());
        declarados.get(manual).add(archivo);
      }
    }
    else if (claves && elegidos.length>=2 && elegidos.length===claves.length &&
      new Set(miembros).size===miembros.length && miembros.every(k=>!usados.has(k) && !asociados.has(k)) &&
      elegidos.every(p=>p.compatible) && elegidos.reduce((s,p)=>s+p.importe,0)===importe) {
      estado='juntos';
      for (const k of miembros) usados.add(k);
      if (inverso) {
        omitirManuales.add(g.miembro);
        for (const p of elegidos) origenes.set(p.clave,p.sitio || sitioDe(g.donde));
      } else {
        reunidos.add(g.miembro);
        for (const p of elegidos) sitios.set(p.clave,p.sitio || sitioDe(g.donde));
      }
    } else dudas.push('Confirmar si el pago '+id+' reúne varias salidas '+(inverso?'del archivo':'a mano'));
    grupos.push({...g,ref,estado});
  }
  for (const q of importados) {
    const opciones=partesDe(q,mano,x=>x.datos,p=>compatibles(p,q)).map(({clave,datos:p})=>({
      clave,texto:p.texto,importe:p.importe,pagado:p.pagado,sitio:p.sitio||p.sale||'',de:p.de,compatible:compatibles(p,q)
    }));
    comprobar({clave:'grupoPago|'+q.clave,id:q.id,miembro:q.clave,opciones,importe:q.importe,cuando:q.pagado,donde:q.f.donde});
  }
  for (const {clave,datos:p} of mano) {
    const opciones=partesDe(p,importados,x=>x,q=>compatibles(p,q)).map(q=>({
      clave:q.clave,texto:q.id,importe:q.importe,pagado:q.pagado,sitio:q.sitio,compatible:compatibles(p,q)
    }));
    comprobar({clave:'grupoManual|'+clave,id:p.texto,miembro:clave,opciones,importe:p.importe,cuando:p.pagado,donde:p.sitio||p.sale||p.de,inverso:true});
  }
  // Dos apuntes de cada procedencia, mismo día y sitio, con repartos diferentes.
  // El importe solo abre la revisión. La persona elige los justificantes que valen.
  const prefijo = 'grupoPago|doble|';
  const diaSitio = p => prefijo + dia(p.pagado) + '|' + p.sitio;
  const candidatos = p => ['casa','estanco'].includes(p.sitio) && p.importe>0 && p.pagado?.includes('T');
  const externos = Map.groupBy(importados.filter(candidatos),diaSitio);
  const locales = Map.groupBy(mano.map(({clave,datos:p})=>({
    clave, texto:p.texto, sitio:p.sitio||p.sale, importe:p.importe, pagado:p.pagado, de:p.de
  })).filter(p=>candidatos(p) && p.de==='caja'),diaSitio);
  const anteriores = [...v.keys()].filter(k=>k.startsWith(prefijo) && v.get(k).distintos.some(x=>x.datos));
  const importeTotal = xs => xs.reduce((a,x)=>a+x.importe,0);
  const porClave = (a,b) => a.clave.localeCompare(b.clave);
  for (const clave of new Set([...locales.keys(),...anteriores])) {
    const m=(locales.get(clave)??[]).sort(porClave), a=(externos.get(clave)??[]).sort(porClave);
    const importe=importeTotal(m);
    const valido=m.length===2 && a.length===2 && importe===importeTotal(a) &&
      !m.some(p=>a.some(q=>p.importe===q.importe)) &&
      !m.some(p=>usados.has(p.clave) || declarados.has(p.clave)) &&
      !a.some(q=>usados.has(q.clave) || asociados.has(q.id)) && a[0].clave!==a[1].clave;
    if (!valido && !anteriores.includes(clave)) continue;
    const archivo=a.map(q=>({clave:q.clave,texto:q.f.conceptoOrigen||q.f.texto,codigo:q.f.codigo,
      importe:q.importe,pagado:q.pagado,sitio:q.sitio,clase:q.f.clave}));
    const ref=JSON.stringify([m,archivo]), respuesta=dato(v,clave);
    const usar=valido && respuesta?.ref===ref && ['archivo','mano','distintos'].includes(respuesta.usar)
      ? respuesta.usar : null;
    if (usar==='archivo') for (const p of m) omitirManuales.add(p.clave);
    if (usar==='mano') for (const q of a) reunidos.add(q.clave);
    if (usar==='distintos') for (const p of m) declarados.set(p.clave,new Set(a.map(q=>q.clave)));
    const [,,fecha,sitio]=clave.split('|');
    if (!usar) dudas.push('Revisar los dos desgloses de pagos del '+corta(fecha)+' de '+sitio+' en Otros pagos');
    grupos.push({doble:true,clave,ref,fecha,sitio,importe,manual:m,archivo,
      estado:usar || (valido?'pendiente':'cambio')});
  }
  // Solo se contrasta lo no enlazado, por origen y en un intervalo de tres días.
  // El total frente a partes se resuelve arriba, también cuando cruza un recuento.
  const libresMano=mano.filter(p=>!usados.has(p.clave) && !omitirManuales.has(p.clave) &&
    p.datos.importe>0 && p.datos.pagado!=='ya').map(({clave,datos:p})=>({
      clave,texto:p.texto,importe:p.importe,pagado:p.pagado,sitio:p.de==='banco'?'banco':p.sitio||p.sale||'efectivo'
    }));
  const libresArchivo=importados.filter(q=>!usados.has(q.clave) && !reunidos.has(q.clave) && !asociados.has(q.id))
    .map(q=>({clave:q.clave,texto:q.f.conceptoOrigen||q.f.texto,codigo:q.f.codigo,
      importe:q.importe,pagado:q.pagado,sitio:q.sitio||'efectivo',donde:q.f.donde}));
  // «Sin precisar» puede coincidir con casa o estanco, nunca con el banco.
  // El cotejo no asigna un sitio al dinero ni mezcla dos orígenes expresos.
  const sitiosConocidos=new Set([...libresMano,...libresArchivo].map(p=>p.sitio));
  sitiosConocidos.delete('efectivo');
  if (!sitiosConocidos.has('casa') && !sitiosConocidos.has('estanco')) sitiosConocidos.add('efectivo');
  for (const sitio of sitiosConocidos) {
    const medio=sitio==='banco'?'banco':'caja';
    const posible=p=>p.sitio===sitio || (p.sitio==='efectivo' && ['casa','estanco'].includes(sitio));
    const m=libresMano.filter(posible);
    const a=libresArchivo.filter(posible);
    if (m.length<2 || a.length<2) continue;
    const revisar=[new Set(),new Set()];
    const fechas=new Set([...m,...a].map(p=>dia(p.pagado)));
    for (const fecha of fechas) {
      const lotes=[m,a].map(xs=>xs.filter(p=>dia(p.pagado)>=fecha && cerca(dia(p.pagado),fecha)));
      const [mm,aa]=lotes;
      if (mm.length<2 || aa.length<2 || lotes.every(xs=>xs.every(p=>p.pagado<=cortes[medio]))) continue;
      if (mm.every(p=>aa.every(q=>declarados.get(p.clave)?.has(q.clave)))) continue;
      if (mm.length===2 && aa.length===2 && grupos.some(g=>g.doble && !g.revision && g.estado!=='cambio' &&
        g.manual.every(p=>mm.some(x=>x.clave===p.clave)) && g.archivo.every(q=>aa.some(x=>x.clave===q.clave)))) continue;
      // Una pareja de importes idénticos ya tiene su propio cotejo.
      if (mm.length===aa.length && mm.map(p=>p.importe).sort().join()===aa.map(p=>p.importe).sort().join()) continue;
      const limite=Math.min(...lotes.map(importeTotal));
      // Guardar qué filas pueden formar cada suma para no pedir justificantes ajenos.
      // Al alcanzar el límite se revisa el intervalo completo, sin dar la cuenta por buena.
      let pasos=0;
      const sumas=lotes.map(xs=>{
        const importes=new Map([[0,{todos:0n,partes:0n}]]);
        if (xs.length>64) return null;
        for (const [j,p] of xs.entries()) {
          const bit=1n<<BigInt(j);
          for (const [s,{todos}] of [...importes]) {
            if (++pasos>50000) return null;
            const importe=s+p.importe;
            if (importe>limite) continue;
            // Solo desgloses. Las salidas individuales ya se cotejan con su total.
            const previo=importes.get(importe)??{todos:0n,partes:0n};
            const usadas=todos|bit;
            importes.set(importe,{todos:previo.todos|usadas,partes:previo.partes|(s?usadas:0n)});
          }
        }
        return importes;
      });
      if (sumas.includes(null)) {
        lotes.forEach((xs,i)=>xs.forEach(p=>revisar[i].add(p)));
        continue;
      }
      const implicados=[0n,0n];
      for (const [importe,{partes}] of sumas[0]) {
        const otras=sumas[1].get(importe)?.partes;
        if (partes && otras) {
          implicados[0]|=partes;
          implicados[1]|=otras;
        }
      }
      lotes.forEach((xs,i)=>xs.forEach((p,j)=>{
        if (implicados[i] & (1n<<BigInt(j))) revisar[i].add(p);
      }));
    }
    if (!revisar[0].size) continue;
    const [manual,archivo]=revisar.map(xs=>[...xs].sort(porClave));
    const ref=JSON.stringify([manual,archivo]);
    const sinSitio=[...manual,...archivo].every(p=>p.sitio==='efectivo');
    const origen=sinSitio?'efectivo':sitio;
    const clave='grupoPago|revision|'+origen;
    if (grupos.some(g=>g.clave===clave)) continue;
    const etiqueta=sinSitio?'efectivo sin precisar':
      [...manual,...archivo].some(p=>p.sitio==='efectivo') ? sitio+' o efectivo sin precisar' : sitio;
    const decision=dato(v,clave), confirmado=decision?.ref===ref && decision.usar==='distintos';
    if (!confirmado) dudas.push('Contrastar con los justificantes los pagos de '+etiqueta+' en Otros pagos');
    grupos.push({doble:true,revision:true,clave,ref,sitio:etiqueta,manual,archivo,estado:confirmado?'distintos':'pendiente'});
  }
  const clavesArchivo=new Map(importados.map(q=>[q.f,q.clave]));
  const reservado=(p,f)=>sitios.has(p.claveAgrupada) || origenes.has(clavesArchivo.get(f)) ||
    declarados.get(p.claveAgrupada)?.has(clavesArchivo.get(f));
  const origenArchivo=f=>origenes.get(clavesArchivo.get(f)) || sitioDe(f.donde);
  return {grupos,reunidos:new Set(importados.filter(q=>reunidos.has(q.clave)).map(q=>q.f)),omitirManuales,sitios,reservado,origenArchivo};
}

// Las dos vías comparten la misma regla. Si ya hay algo parecido en el
// aparato se conserva y se pide aclaración. Ni día ni importe identifican un hecho.
function movimientosLibro(base, hechos, v, ahora, dudas) {
  const locales = lista(v,'mueve'), porRevisar = {}, vinculados = new Set();
  const nuevos = [];
  for (const f of hechos) {
    const sitio = plano(f.donde), cuando = instante(f);
    const que = new Map([['traslado',sitio==='casa'?'aCasa':'aEstanco'],['al banco','alBanco'],
      ['del banco','delBanco'],['recogida completa','recojo'],['recogida parcial','recojo']]).get(f.caso);
    if (!que || !f.codigo || f.estado || !f.hora || cuando > ahora || !(f.importe > 0) || !['casa','estanco'].includes(sitio)) {
      dudas.push('Revisar el movimiento ' + (f.codigo || f.texto));
      continue;
    }
    const m = { que, cuando, importe:f.importe, sitio };
    // «Qué incluye» de un traslado al banco dice cuál de los ingresos es y si salió por Strator.
    if (que==='alBanco' && f.incluye) {
      const j = justificanteDe(f.incluye);
      if (!j) { dudas.push('Revisar «Qué incluye» del movimiento ' + f.codigo); continue; }
      m.justificante = { ...j, codigo:f.codigo };
    }
    if (que==='recojo') Object.assign(m,{maquina:f.texto,queda:f.caso==='recogida parcial'?'si':'no'});
    const posibles = locales.filter(({datos:x}) => x.que === que &&
      (x.cuando === cuando || (dia(x.cuando) === f.dia && x.importe === f.importe && (!x.sitio || x.sitio===sitio))) &&
      (que!=='recojo' || mismaMaquina(x.maquina, f.texto)));
    const ref = JSON.stringify([f.codigo,que,cuando,sitio,f.importe,f.texto,m.queda]);
    let enlaces=0, falta=false;
    for (const p of posibles) {
      const eleccion = p.datos.cotejo?.[ref];
      const compatible = p.datos.importe===m.importe && (!p.datos.sitio || p.datos.sitio===m.sitio) &&
        (que!=='recojo' || p.datos.queda===m.queda);
      // Conservar la decisión visible para poder rectificarla, incluso tras el recuento.
      (porRevisar[p.clave]??=[]).push({ref,codigo:f.codigo,cuando,importe:f.importe,sitio,compatible,eleccion});
      if (eleccion==='otro') continue;
      if (eleccion==='mismo' && compatible) {
        enlaces++;
        if (vinculados.has(p.clave)) falta=true;
        vinculados.add(p.clave);
      } else falta=true;
    }
    if (falta || enlaces>1) dudas.push('Comprobar el movimiento ' + f.codigo + ' que también figura a mano');
    if (!falta && !enlaces) nuevos.push(m);
  }
  if (Object.keys(porRevisar).length) base = {...base,porRevisar};
  if (!nuevos.length) return base;
  const {entradas,movidos,recogidasMano} = movimientosDe(nuevos,'en el libro');
  return {...base, entradas:[...(base.entradas??[]),...entradas],movidos:[...(base.movidos??[]),...movidos],
    recogidas:[...(base.recogidas??[]).filter(p=>p.importe!=null || !recogidasMano.some(r=>r.maquina===p.maquina && dia(r.cuando)===dia(p.cuando))),...recogidasMano]};
}
export function antes(base, { filas: todas, avisos, actual, libro, lector = 1 }, v, ahora, ls = []) {
  const filas = todas.filter((f) => !esCaja(f)), turnoCaja = (f) => { const t = plano(f.texto), T = base.ajustes.turnos; return (T.find((x) => t.includes(plano(x.nombre))) ?? T.find((x) => f.hora && f.hora <= sumaMin(x.cierra, 60) && f.hora > x.abre))?.nombre; };
  const cajas = todas.filter((f) => esCaja(f) && f.dia && f.estado !== 'por confirmar').map((f) => ({ dia: f.dia, turno: turnoCaja(f), importe: f.importe, contada: f.clave === 'recuento' || /^contad/.test(f.sabe), texto: f.texto }));
  // Sin fecha: un pago, un préstamo por devolver y lo que está por confirmar se enseñan aparte, sin contar.
  const hoy = dia(ahora), dudas = [...(base.dudas ?? [])], dice = [...avisos], aparte = [], SIN = { pago: ['', 'pendiente', 'por confirmar'], prestamo: ['', 'pendiente', 'por confirmar'], ingreso: ['por confirmar'] }, son = (k) => filas.filter((f) => f.clave === k && (f.dia || SIN[k]?.includes(f.estado)));
  // El mismo código dos veces es el mismo hecho: una vez si dicen lo mismo; si no, no se elige (S22).
  const hechos = (k) => { const g = new Map(); for (const f of son(k)) { const c = f.codigo || `${f.texto}|${f.dia}|${f.importe}|${g.size}`; if (!g.has(c)) g.set(c, []); if (!g.get(c).some((x) => x.importe === f.importe && x.estado === f.estado)) g.get(c).push(f); }
    return [...g.values()].map((x) => { if (x.length > 1) { dice.push(`${x[0].texto} sale en los Excel con dos datos distintos: ${x.map((y) => `${y.importe == null ? 'sin importe' : euros(y.importe)}${y.estado ? ` (${y.estado})` : ''}`).join(' y ')}. No elijo`); dudas.push(x[0].texto); } return x[0]; }); };

  if (libro) base = movimientosLibro(base, hechos('movimiento'), v, ahora, dudas);
  // Dónde está el dinero: de cada sitio, la foto más reciente. Un recuento manda sobre un cálculo de la misma hora.
  const fotos = [...son('corte'), ...son('recuento')].filter((f) => f.estado !== 'por confirmar').map((f) => ({ ...f, cuando: instante(f), sitio: sitioDe(f.donde), contado: f.clave === 'recuento' }));
  for (const f of fotos) { if (!f.sitio) { dice.push(`No conozco el sitio «${f.donde}» de la hoja ${HOJA}. No lo sumo`); dudas.push(`Qué sitio es «${f.donde || f.texto}»`); } if (!f.hora) { dice.push(`${f.donde}: el Excel no dice a qué hora es ese dinero`); dudas.push(`La hora del dinero de ${f.donde}`); } }
  const ultima = (es) => { const [a, b] = fotos.filter(es).sort((x, y) => y.cuando.localeCompare(x.cuando) || y.contado - x.contado); if (b && a.cuando === b.cuando && a.contado === b.contado && a.importe !== b.importe) { dice.push(`${a.donde}: hay dos importes para la misma hora, ${[a, b].map((x) => (x.importe == null ? 'vacío' : euros(x.importe))).join(' y ')}. No elijo`); return { ...a, importe: null }; } return a; };
  // Cada cuenta se mira por su lado: dos bancos con la misma hora son lo normal.
  for (const q of new Set(fotos.filter((f) => f.sitio === 'banco').map((f) => plano(f.donde)))) { const u = ultima((f) => f.sitio === 'banco' && plano(f.donde) === q); if (u.importe == null) dudas.push(`Cuánto hay en ${u.donde}`); }
  const R = base.recuento, casaR = R?.sitios?.casa, delApp = (s) => R && (casaR == null ? null : { cuando: R.cuando, importe: s === 'casa' ? casaR : R.importe - casaR, contado: true, app: true });
  const EN = { casa: 'En casa', estanco: 'En el estanco' }, x = { casa: ultima((f) => f.sitio === 'casa'), estanco: ultima((f) => f.sitio === 'estanco') }, hayEfectivo = x.casa || x.estanco;
  const nuevos = [x.casa, x.estanco].filter(Boolean).map((f) => f.cuando).sort(), usa = {};
  // Un recuento de la aplicación sin repartir por sitios solo vale entero.
  const todoApp = R && (!hayEfectivo || (casaR == null && R.cuando > nuevos.at(-1)));
  for (const s of ['casa', 'estanco']) {
    const a = delApp(s), e = x[s];
    if (a && e && a.cuando === e.cuando && a.importe !== e.importe) { dice.push(`${EN[s]}, el ${cuandoDice(a.cuando)}: el Excel dice ${e.importe == null ? 'nada' : euros(e.importe)} y el recuento de aquí ${euros(a.importe)}. No elijo`); dudas.push(`El dinero ${EN[s].toLowerCase()}`); }
    usa[s] = !e ? a : a && a.cuando > e.cuando ? a : e;
  }
  // El Excel calcula un solo sitio más tarde y del otro dice otra cosa que el recuento de aquí: lo que falta en uno puede estar
  // dentro del otro, y se contaría dos veces. Vale el recuento entero. Lo contado de verdad no tiene ese problema.
  const mio = !todoApp && Boolean(usa.casa?.app) !== Boolean(usa.estanco?.app) ? usa.casa?.app ? 'casa' : 'estanco' : null, suyo = mio === 'casa' ? 'estanco' : 'casa';
  if (mio && x[mio] && usa[suyo] && !usa[suyo].contado && x[mio].importe !== usa[mio].importe) {
    dice.push(`El Excel trae más nuevo solo lo que hay ${EN[suyo].toLowerCase()}, del ${cuandoDice(usa[suyo].cuando)}, y ${EN[mio].toLowerCase()} no dice lo mismo que el recuento. Para no contar dinero dos veces, sigo con el recuento del ${cuandoDice(R.cuando)}`);
    usa[suyo] = delApp(suyo);
  }
  if (base.recuentoDudoso && base.recuentoDudoso > (nuevos.at(-1) ?? '')) dudas.push('Cuál de los dos recuentos vale');
  let recuento = R, cambio = base.cambio;
  const sus = [...(base.recogidas ?? []).map((r) => r.maquina), ...(base.maquinas ?? [])], es = (n) => sus.find((m) => mismaMaquina(m, n)) ?? n;
  const est = usa.estanco, deExcel = !todoApp && hayEfectivo && !(usa.casa?.app && est?.app);
  if (deExcel) {
    const hay = ['casa', 'estanco'].filter((s) => usa[s]), sin = ['casa', 'estanco'].filter((s) => usa[s]?.importe == null), cuando = hay.map((s) => usa[s].cuando).sort();
    const partes = ['casa', 'estanco'].map((s) => ({ texto: EN[s], normal: usa[s]?.importe ?? null, estado: !usa[s] ? 'no está en el Excel' : `${usa[s].contado ? 'contado' : 'calculado'} el ${cuandoDice(usa[s].cuando)}${usa[s].app ? ', aquí' : ', en el Excel'}` }));
    recuento = { ...(est?.app ? { cerrados: R.cerrados, abierta: R.abierta, vendido: R.vendido, sinAyer: R.sinAyer } : {}), ...(R?.pagada && (est?.app || usa.casa?.app) ? { pagada: R.pagada } : {}), cuando: cuando[0], hasta: cuando.at(-1), tienda: est?.cuando ?? cuando[0], importe: sin.length ? null : usa.casa.importe + est.importe, partes, excel: true,
      titulo: 'Dinero en casa y en el estanco', estado: `${hay.every((s) => usa[s].contado) ? 'contado' : hay.some((s) => usa[s].contado) ? 'parte contado y parte calculado' : 'calculado'} · ${cuando[0] === cuando.at(-1) ? cuandoDice(cuando[0]) : `del ${corta(cuando[0])} al ${corta(cuando.at(-1))}`}`, sinSaber: `Cuánto hay ${sin.map((s) => EN[s].toLowerCase()).join(' y ')}` };
    if (!sin.length) {
      // Lo llevado de un sitio a otro entre las dos fotos estaría dos veces, o ninguna.
      recuento.porSitio = Object.fromEntries(['casa', 'estanco'].map((s) => [s, { importe: usa[s].importe, cuando: usa[s].cuando }]));
      // Cada recuento conserva el minuto, no el orden de los hechos dentro de él.
      // Si coincide con un traslado, ese efectivo puede faltar o figurar en ambos sitios.
      const movidos = base.movidos ?? [];
      const empates = ['casa', 'estanco'].filter(s =>
        movidos.some(m => m.cuando.slice(0, 16) === usa[s].cuando.slice(0, 16)));
      if (empates.length) {
        const sitios = empates.map(s => EN[s].toLowerCase()).join(' y ');
        recuento.sinSaber = `Repetir el recuento ${sitios} en un minuto posterior al traslado. Los dos figuran en el mismo minuto`;
        recuento.importe = null;
        recuento.partes = undefined;
        dudas.push(recuento.sinSaber);
      } else {
        for (const m of movidos) {
          const c = m.cuando > usa.casa.cuando, e = m.cuando > est.cuando;
          if (c === e) continue;
          const i = (m.que === 'aCasa' ? 1 : -1) * (c ? m.importe : -m.importe);
          recuento.importe += i;
          partes.push({ texto: m.que === 'aCasa' ? 'Llevado del estanco a casa' : 'Llevado de casa al estanco', normal: i, estado: `el ${cuandoDice(m.cuando)}, entre las dos cuentas` });
        }
      }
    }
    if (est && !est.app) {
      cambio = dato(v, 'cambio') ?? undefined; // lo que dijera un recuento más antiguo ya no cuenta
      const lleva = dentroDe(est.incluye ?? ''), T = base.ajustes.turnos, nombre = (t) => (t === null ? T.at(-1).nombre : T.find((y) => plano(y.nombre) === t)?.nombre);
      if (lleva.raro.length) { dice.push(`En «Qué incluye» del estanco no entiendo «${lleva.raro.join('; ')}»`); dudas.push('Qué lleva dentro el dinero del estanco'); }
      const cajas = lleva.cajas.map((c) => ({ dia: c.dia, turno: nombre(c.turno) })).filter((c) => c.turno).sort((a, b) => a.dia.localeCompare(b.dia) || T.findIndex((y) => y.nombre === a.turno) - T.findIndex((y) => y.nombre === b.turno));
      const f = dia(est.cuando), h = est.cuando.slice(11), cierres = base.ajustes.cerrado ?? [];
      const trabaja = !cierres.includes(new Date(f+'T12:00Z').getUTCDay()) && !festivo(f,v);
      const cerradas = trabaja ? T.filter(t=>t.cierra<=h) : [];
      const abierto = trabaja && T.find(t=>t.abre && t.abre<h && h<t.cierra);
      recuento.ultima = cajas.at(-1) ?? (cerradas.length ? { dia: f, turno: cerradas.at(-1).nombre } : { dia: trabaja ? sumarDias(f, -1) : abiertoAntes(f,cierres,v), turno: T.at(-1).nombre });
      if (!cajas.length && abierto) dudas.push(`Si el dinero del estanco lleva la caja del ${corta(f)}, ${abierto.nombre}`);
      if (!lleva.cambio) cambio = { importe: 0, fecha: f, fuera: true };
    }
    // Lo recogido de las máquinas puede estar en casa o en el estanco: qué dice cada recuento, y de cuándo es.
    recuento.recogida = {}; const di = (s, m, que) => { const y = (recuento.recogida[es(m)] ??= { en: [] }), { cuando, app } = usa[s]; y.en.push(s); if (!(y[que] > cuando)) { y[que] = cuando; y[`${que}Aqui`] = Boolean(app); } };
    for (const s of ['casa', 'estanco'].filter((x) => usa[x])) {
      if (usa[s].app) for (const [m, x] of Object.entries(R.maquinas ?? {})) di(s, m, x);
      else { const { si, no } = dentroDe(usa[s].incluye ?? ''); for (const m of si) di(s, m, 'si'); for (const m of no) di(s, m, 'no'); }
    }
    // La respuesta del arqueo que sigue vigente para uno de los dos sitios conserva su recogida.
    if (mio && R.clavesRecogida) recuento.clavesRecogida = Object.fromEntries(Object.entries(R.clavesRecogida).map(([m, k]) => [es(m), k]));
    // Aparte según un sitio, y el otro contado en otro momento sin decir nada de ella: puede haber acabado allí.
    for (const y of Object.values(recuento.recogida)) y.callan = ['casa', 'estanco'].filter((s) => y.no && usa[s] && !y.en.includes(s) && usa[s].cuando !== y.no).map((s) => ({ sitio: s, cuando: usa[s].cuando }));
    // «Sin recogida» de una máquina de la que trae la hucha: sigue dentro, y ahí se cuenta.
    recuento.siguen = Object.keys(recuento.recogida).filter((m) => fotos.some((q) => q.sitio === 'maquina' && q.importe != null && mismaMaquina(q.donde, m)));
  }

  // El cambio que no se toca: el último que se haya fijado. El mismo día con dos importes, no se elige.
  const fijadoE = filas.filter((f) => f.clave === 'cambio' && f.importe != null).sort((a, b) => (b.dia ?? '').localeCompare(a.dia ?? ''))[0], fijadoM = dato(v, 'cambio');
  if (fijadoE && !cambio?.fuera) {
    const e = { importe: fijadoE.importe, fecha: fijadoE.dia ?? actual, excel: true };
    if (cambio?.delRecuento && cambio.importe !== e.importe) dice.push(`En el recuento hay ${euros(cambio.importe)} de cambio que se queda y el fijado en el Excel es de ${euros(e.importe)}. Se quita el fijado`);
    if (!fijadoM || e.importe === fijadoM.importe || (fijadoE.dia && e.fecha > fijadoM.fecha)) cambio = e;
    else if (!fijadoE.dia || e.fecha === fijadoM.fecha) { dice.push(`El cambio que no se toca: ${euros(e.importe)} en el Excel y ${euros(fijadoM.importe)} aquí, de la misma fecha. No elijo`); cambio = undefined; }
  }

  // La saca que toca: la primera sin pagar, mirando en los dos sitios.
  const suma = (ls) => ls.reduce((s, l) => (s === null || l.importe == null ? null : s + l.importe), 0), deSaca = Map.groupBy(hechos('saca'), (f) => f.dia), sacasM = lista(v, 'saca').filter((s) => !s.varios).map((s) => s.datos);
  const yaM = pagadas(v), pagadaM = (f) => yaM.has(f), pagadaE = (f) => deSaca.get(f)?.some((l) => l.estado === 'pagado'), horaPago = (ls) => ls.filter((l) => l.estado === 'pagado').map((l) => l.hora ?? '').sort().at(-1);
  const abiertasE = [...deSaca].filter(([f]) => !pagadaE(f) && !pagadaM(f));
  const abiertasM = sacasM.filter(s => !pagadaM(s.pago) && !pagadaE(s.pago));
  const sacaE = abiertasE.slice().sort((a, b) => a[0].localeCompare(b[0])).map(([pago, ls]) => {
    // Dos totales distintos: no se elige. Se enseña el mayor y la cuenta queda sin cerrar, dé igual el orden en que vengan.
    const esTotal = (l) => /^total\b/.test(plano(l.texto)), totales = ls.filter((l) => esTotal(l) && l.estado !== 'por confirmar' && l.importe != null).sort((x, y) => y.importe - x.importe), oficial = totales[0], si = ls.filter((l) => !esTotal(l) && l.estado !== 'por confirmar');
    return { pago, excel: true, dosTotales: totales.length > 1 && totales.at(-1).importe !== oficial.importe ? [oficial, totales.at(-1)] : null, oficial: !oficial ? null : { importe: oficial.importe, estado: 'total de Logista, en el Excel' }, lineas: si.map((l) => ({ texto: l.texto, importe: l.importe, estado: l.sabe || 'en el Excel' })), dudosas: ls.filter((l) => l.estado === 'por confirmar') };
  })[0];
  const deAqui = abiertasM.slice().sort((a, b) => a.pago.localeCompare(b.pago))[0];
  let saca = deAqui && comoSaca(deAqui);
  if (sacaE && (!saca || sacaE.pago <= saca.pago)) {
    const [e, m] = [sacaE, saca].map((s) => (s ? s.oficial?.importe ?? (s.lineas.length ? suma(s.lineas) : null) : null));
    if (saca?.pago === sacaE.pago && e != null && m != null && e !== m) { dice.push(`La saca del ${corta(saca.pago)}: ${euros(e)} en el Excel y ${euros(m)} apuntados aquí. No elijo`); dudas.push('Cuánto es la saca'); }
    if (e != null || m == null || saca?.pago !== sacaE.pago) saca = sacaE;
    if (saca.pago < hoy) dice.push(`La saca era para el ${corta(saca.pago)} y en el Excel sigue sin pagar`);
    if (saca === sacaE && sacaE.dosTotales) { const [x, y] = sacaE.dosTotales; dice.push(`La saca del ${corta(saca.pago)} trae dos totales en el Excel: ${x.texto}, ${euros(x.importe)}, y ${y.texto}, ${euros(y.importe)}. No elijo`); dudas.push('Cuánto es la saca'); }
    for (const l of sacaE.dudosas) aparte.push({ texto: l.texto, importe: l.importe, estado: 'por confirmar: no está sumado' });
  }
  // Las facturas de Logista ya dicen cuánto se paga y qué día: si no está apuntado en ningún sitio, sale de ellas (S34).
  // Una segunda obligación ya anotada puede seguir sin factura. Un borrador no acredita una deuda.
  const pendientes = [...abiertasE.filter(([, lineas]) => lineas.some(l => l.estado !== 'por confirmar')).map(([f]) => f),
    ...abiertasM.map(s => s.pago)];
  const deF = revisarFacturas(saca, ls, { pendientes, pagadas: [...diasPagados(v), base.pagada, ...[...deSaca.keys()].filter(pagadaE)], hoy, v, cierre:base.ajustes.turnos.at(-1)?.cierra, cerrados: base.ajustes.cerrado }), avisosF = deF.avisos;
  // Lo que se dudaba de una saca deja de importar si la que toca es otra, y que falte el importe solo se dice si tampoco lo traen las facturas.
  if (deF.deFacturas && dudas.includes('Cuánto es la saca')) dudas.splice(dudas.indexOf('Cuánto es la saca'), 1);
  saca = deF.saca; dudas.push(...deF.dudas); if (saca?.excel && !saca.oficial && !saca.lineas.length) dudas.push('Cuánto es la saca');
  // Si el efectivo es de aquí y la saca la dio por pagada el Excel, también hace falta contar después de pagarla (S11).
  // En el libro cada línea va por su cuenta: puede decir que la saca está pagada y no traer todavía el dinero contado después. libro.py siempre pide la hora de un pago: sin ella solo están las líneas que vienen de los Excel, y allí el corte de ese día ya es de después de pagar.
  const pagada = [base.pagada, ...(deExcel && !libro ? [] : [...deSaca].filter(([f]) => pagadaE(f) && !pagadaM(f)).map(([f, ls]) => `${f}T${horaPago(ls) || '00:00'}`))].filter(Boolean).sort().at(-1);

  // Si solo el libro dice que se pagó, y a qué hora, los bancos y las huchas de antes de esa hora ya no valen (S25).
  const pagadaLibro = libro && [...deSaca].filter(([f]) => pagadaE(f) && !pagadaM(f)).map(([f, ls]) => [f, horaPago(ls)]).filter(([, h]) => h).map(([f, h]) => `${f}T${h}`).sort().at(-1);

  // Pagada solo en parte: lo demás no se resta, porque una saca se paga entera, pero hay que mirarlo.
  if (libro) for (const [f, ls] of deSaca) { const sin = ls.filter((l) => ['', 'pendiente'].includes(l.estado) && !/^total\b/.test(plano(l.texto))); if (pagadaE(f) && !pagadaM(f) && sin.length && cerca(f, hoy, 15)) dice.push(`La saca del ${corta(f)} está pagada en el Excel, menos ${sin.map((l) => l.texto).join(' y ')}. No lo resto. Hay que decir si también se pagó`); }

  // Pagos y préstamos. Un hecho que está en los dos sitios cuenta una vez; con dos importes, no se elige.
  const corteDe = { banco: fotos.filter((f) => f.sitio === 'banco').map((f) => f.cuando).sort().at(-1) ?? '', caja: deExcel ? recuento.cuando : '' }, hastaCaja = deExcel ? recuento.hasta : '', suSitio = (x) => { const s = x.sale ?? x.sitio; return deExcel && recuento.porSitio?.[s] ? s : null; }, enDe = (f) => (sitioDe(f.donde) === 'banco' ? 'banco' : 'caja');
  const con = (f) => { const p = plano(f.con); return p === 'cuenta' ? { con: 'cuenta' } : /^aparte\b/.test(p) ? { con: 'aparte', conQue: f.con.replace(/^\s*aparte\s*:?\s*/i, '') || 'otro dinero' } : { con: null }; };
  const deE = [...hechos('pago'), ...hechos('prestamo').filter((f) => f.estado !== 'cobrado').map((f) => ({ ...f, conceptoOrigen:f.texto, texto: `Préstamo por devolver${f.codigo ? ` ${f.codigo}` : ''}` }))], M = [...(base.pagos ?? [])], pagos = [];
  // Lo completado aquí se une por el código del pago. Sin código, por el nombre, y solo si no hay otro igual: si los hay, no se elige.
  const idDe = (f) => (f.codigo ? `#${f.codigo}` : f.texto), deId = (id) => deE.filter((f) => idDe(f) === id);
  // Solo normalizar si hay un único código y el vínculo no es ambiguo.
  const claveNormal = id=>id.toUpperCase();
  const codigos = Map.groupBy(deE.filter(f=>f.codigo),f=>claveNormal(idDe(f)));
  for (const [i,p] of M.entries()) if (p.excel?.startsWith('#')) {
    const grupo=codigos.get(claveNormal(p.excel))??[];
    if (grupo.length>1) dudas.push('Aclarar los códigos que solo cambian en mayúsculas '+p.excel);
    if (grupo.length===1 && p.excel!==idDe(grupo[0])) {
      const nuevo=idDe(grupo[0]);
      if (p.importe!==grupo[0].importe || plano(p.texto)!==plano(grupo[0].texto)) {
        dudas.push('Revisar el vínculo '+p.excel+' con '+nuevo);
      } else M[i]={...p,excel:nuevo};
    }
  }
  const asociados = Map.groupBy(M.filter(p => p.excel), p => p.excel);
  // Un pago parcial comunicado por dos vías solo se une por decisión y código.
  // El importe y la fecha sirven para advertir, no identifican el pago.
  const esParte = f => f.estado==='pagado' && f.codigo && (f.clave==='prestamo' || /^PARTE-/i.test(f.codigo));
  const cortes={caja:recuento?.cuando??'',banco:fotos.filter(f=>f.sitio==='banco').map(f=>f.cuando).sort()[0]??''};
  const {grupos,reunidos,omitirManuales,sitios:sitiosGrupo,reservado,origenArchivo}=gruposDePago(deE.filter(f=>f.estado==='pagado' && f.importe>0 && con(f).con!=='aparte'),v,dudas,asociados,cortes);
  for (let i=M.length-1;i>=0;i--) {
    const k=M[i].claveAgrupada;
    if (omitirManuales.has(k)) M.splice(i,1);
    else if (sitiosGrupo.get(k)) M[i]={...M[i],sitio:sitiosGrupo.get(k)};
  }
  if (grupos.length) base={...base,gruposPago:grupos};
  const pagosPorRevisar = {};
  for (const id of asociados.keys()) if (/^#PARTE-/i.test(id) && !deId(id).length)
    dudas.push('Revisar el vínculo con '+id+' en Otros pagos. Esa parte ya no está en el libro');
  // Un vencimiento no es una fecha de pago. Si solo sabemos que se pagó
  // en una de las dos fuentes, no basta la distancia entre esas dos fechas.
  const comparar = (p,f) => {
    if (!p.importe || p.importe!==f.importe || p.con==='aparte' || con(f).con==='aparte' || p.recibo || p.pagado==='ya') return false;
    if (p.pagado && f.estado==='pagado' && (esParte(f) || p.de===enDe(f)))
      return cerca(dia(p.pagado),f.dia,esParte(f)?60:3);
    if (!f.dia || plano(p.texto)!==plano(f.texto)) return false;
    // Una deuda puede pagarse semanas después. No fusionar por importe y nombre.
    if (f.estado==='pagado') return p.pagado ? cerca(dia(p.pagado),f.dia) : Boolean(p.vence && (p.vence<=f.dia || cerca(p.vence,f.dia,15)));
    if (!p.pagado || p.vence===f.dia) return false;
    return p.vence ? cerca(p.vence,f.dia) || cerca(dia(p.pagado),f.dia) : f.dia<=dia(p.pagado) || cerca(dia(p.pagado),f.dia,15);
  };
  const manualesPago=lista(v,'pago');
  for (const f of deE) {
    if (reunidos.has(f) || f.estado==='por confirmar' || con(f).con==='aparte') continue;
    const id=idDe(f), origen=sitioDe(f.donde), cuando=instante(f);
    for (const {clave,datos:p,varios} of manualesPago) {
      if (varios || omitirManuales.has(clave) || reservado({claveAgrupada:clave},f) || p.con==='aparte' || clave.startsWith('pago|recibo ') || clave.startsWith(DEL_EXCEL)) continue;
      const sitio=p.sitio || p.sale;
      const compatible = p.importe===f.importe && (!p.pagado || f.estado!=='pagado' || (p.de===enDe(f) && (!sitio || !origen || sitio===origen)));
      if (p.excel) {
        if (esParte(f) && p.excel===id && !compatible) dudas.push('Revisar el importe y el origen del pago '+id);
        continue;
      }
      if (!comparar(p,f)) continue;
      const par=[id,cuando,f.importe,f.donde,p.pagado,p.de,sitio];
      if (!esParte(f) || !p.pagado) par.push(f.estado,p.vence,plano(f.texto));
      const ref=JSON.stringify(par);
      const distinto=p.otrosPagos?.[ref]===true;
      (pagosPorRevisar[clave]??=[]).push({ref,id,cuando,origen,distinto,compatible:compatible && !asociados.has(id) && deId(id).length===1});
      if (!distinto) dudas.push('Confirmar si el pago '+id+' ya se apuntó a mano');
    }
  }
  if (Object.keys(pagosPorRevisar).length) base={...base,pagosPorRevisar};
  for (const [id, grupo] of asociados) if (grupo.length > 1) {
    dudas.push('Qué apunte corresponde a ' + id);
    dice.push('Hay dos apuntes vinculados a ' + id + '. Revisa cuál es el mismo antes de usar la cuenta');
  }
  for (const p of M) if (p.excel && deId(p.excel).length > 1) dice.push(`${p.texto}: en el Excel hay varios con ese nombre y no sé cuál es el que se completó aquí. Cuento también el de aquí: si es uno de ellos, quita el de aquí`);
  for (const f of deE) {
    if (reunidos.has(f)) continue;
    if (f.estado === 'por confirmar') { aparte.push({ texto: f.texto, importe: f.importe, estado: 'por confirmar: no está restado' }); continue; }
    const e = { texto: f.texto, importe: f.importe, deExcel: idDe(f), ...(f.estado === 'pagado' ? { pagado: instante(f), de: enDe(f), sale: origenArchivo(f), ...(con(f).con==='aparte' ? con(f) : {con:'cuenta'}) } : { vence: f.dia, ...con(f) }) };
    const deEseDia = (p) => (p.variantes?.filter(Boolean) ?? [p]).some((q) => cerca(q.pagado ? dia(q.pagado) : q.vence, f.dia)), i = M.findIndex((p) => (p.excel ? p.excel === idDe(f) && deId(p.excel).length === 1 && asociados.get(p.excel).length === 1 : !reservado(p,f) && !asociados.has(idDe(f)) && (p.con==='aparte')===(e.con==='aparte') && !(esParte(f) && p.pagado) && !comparar(p,f) && (deEseDia(p) || (p.pagado && f.estado!=='pagado' && f.dia && p.vence===f.dia)) && plano(p.texto) === plano(f.texto))), m = i < 0 ? null : M.splice(i, 1)[0];
    // Con otro nombre no se sabe si es el mismo: se restan los dos y se dice.
    const otro = !m && !esParte(f) && M.find((p) => !comparar(p,f) && !reservado(p,f) && p.importe != null && p.importe === f.importe && deEseDia(p)); if (otro) dice.push(`${e.texto}, del Excel, y ${otro.texto}, de aquí, tienen el mismo importe y casi la misma fecha. Si son lo mismo, quita el de aquí`);
    // Si dos aparatos han puesto cosas distintas, se une con cada una. Solo si todas dan lo mismo se sabe qué es.
    const une = (x) => {
      const y = { ...e };
      if (x && x.importe != null && y.importe != null && x.importe !== y.importe) { dice.push(`${y.texto}: ${euros(y.importe)} en el Excel y ${euros(x.importe)} aquí. No elijo`); if (!dudas.includes(`Cuánto es ${y.texto}`)) dudas.push(`Cuánto es ${y.texto}`); }
      // Pagado aquí después del corte: el Excel todavía no lo sabe. Pagado antes y pendiente en el Excel: se avisa y se sigue restando.
      if (x?.pagado && !y.pagado) { if (x.pagado > (x.de === 'banco' ? corteDe.banco : suSitio(x) ? usa[suSitio(x)].cuando : corteDe.caja)) return x; dice.push(`${y.texto}: aquí consta pagado el ${cuandoDice(x.pagado)} y en el Excel, que es de después, sigue pendiente. ${y.vence ? 'Lo sigo restando' : 'No está restado, porque no tiene fecha'}`); }
      // El Excel no trae la fecha y aquí se ha puesto: vale la de aquí. Cuando el Excel la traiga, manda la suya.
      else if (x && !y.pagado && !y.vence) y.vence = x.vence;
      return { ...y, ...(m?.recibo ? { recibo: m.recibo, es: m.es, noSon: m.noSon, distinto: m.distinto, iguales: m.iguales, sinDecir: m.sinDecir } : {}), ...(y.con === null && x?.con ? { con: x.con, conQue: x.conQue } : {}) };
    };
    const son = (m?.variantes ?? [m]).map(une), distintas = new Set(son.map((x) => JSON.stringify(x))).size > 1;
    pagos.push(distintas ? { ...son.at(-1), deExcel: e.deExcel, importe: null, variantes: son } : son[0]);
  }
  const llegaA = (en) => (en === 'banco' ? `El Excel llega en el banco al ${cuandoDice(corteDe.banco)}` : `El Excel llega en el efectivo al ${cuandoDice(corteDe.caja)}`);
  // Un recuento físico ya lleva dentro todo lo de antes: solo hay que mirar lo que el Excel calcula.
  const soloContado = ['casa', 'estanco'].every((s) => !usa[s] || usa[s].contado);
  // Algo de aquí que pasó antes del corte y no está en el Excel: no se cuenta, pero se dice (S22). De más de una semana antes, no hace falta.
  const bancoViejo = fotos.filter((f) => f.sitio === 'banco').map((f) => f.cuando).sort()[0] ?? '';
  const callado = (que, importe, cuando, en, sale = false, s = null) => {
    const corte = en === 'caja' && s ? (usa[s].contado ? '' : usa[s].cuando) : en === 'caja' && soloContado ? '' : en === 'banco' && sale ? bancoViejo : corteDe[en]; if (!corte || cuando > corte || !cerca(cuando, corte, 7)) return false;
    dice.push(`${que}, ${euros(importe)}, el ${cuandoDice(cuando)}: no está en los Excel. ${llegaA(en)}, así que no lo cuento. Hay que mirarlo`); return true;
  };
  const enMedio = (que, importe, cuando) => { if (cuando > corteDe.caja && cuando <= hastaCaja) dice.push(`${que}, ${euros(Math.abs(importe))}, el ${cuandoDice(cuando)}: pasó entre el corte de casa y el del estanco y puede estar ya contado. ${importe < 0 ? 'Lo resto por prudencia' : 'No lo sumo'}`); };
  for (const p of M) { pagos.push(p); if (p.pagado && p.importe != null && p.con !== 'aparte') { const en = p.de === 'banco' ? 'banco' : 'caja'; if (!callado(p.texto, p.importe, p.pagado, en, true, suSitio(p)) && en === 'caja' && !suSitio(p)) enMedio(p.texto, -p.importe, p.pagado); } }

  // Dinero que entra sin ser venta: cobrado se suma si es posterior al corte de su sitio; esperado, se enseña aparte.
  const entran = [...hechos('ingreso'), ...hechos('prestamo').filter((f) => f.estado === 'cobrado').map((f) => ({ ...f, texto: `Préstamo recibido${f.codigo ? ` ${f.codigo}` : ''}` }))], entradas = [], E = [...(base.entradas ?? [])];
  for (const f of entran) {
    if (f.estado !== 'cobrado') { aparte.push({ texto: f.texto, importe: f.importe, estado: f.estado === 'por confirmar' ? 'por confirmar: no está sumado' : `se espera el ${corta(f.dia)}: no está sumado` }); continue; }
    if (!independienteDe(f.sabe)?.de('traslado') && E.some(e => e.trasladoLibro && e.importe===f.importe && e.en===enDe(f) && cerca(dia(e.cuando),f.dia))) {
      dudas.push('Confirmar si ' + (f.codigo || f.texto) + ' es un ingreso independiente del traslado');
    }
    const en = enDe(f), i = E.findIndex((e) => !e.trasladoLibro && e.importe === f.importe && e.en === en && cerca(dia(e.cuando), f.dia)), [suya] = i >= 0 ? E.splice(i, 1) : [];
    entradas.push({ cuando: instante(f), texto: f.texto, importe: f.importe, en, sale: sitioDe(f.donde), estado: `cobrado el ${corta(f.dia)}, en el Excel`, ...(suya?.deCaja ? { deCaja: true } : {}) });
  }
  // Llevar dinero al banco o sacarlo son dos apuntes con el mismo nombre de fondo: cada uno mira el corte de su sitio.
  const sabidos = [...entran, ...deE].filter((f) => f.estado === 'cobrado' || f.estado === 'pagado');
  for (const e of E) { entradas.push(e); if (!sabidos.some((f) => f.importe === Math.abs(e.importe) && cerca(dia(e.cuando), f.dia)) && !callado(e.texto, Math.abs(e.importe), e.cuando, e.en, e.importe < 0, suSitio(e)) && e.en === 'caja' && !suSitio(e)) enMedio(e.texto, e.importe, e.cuando); }

  // Solo las hipótesis de la aplicación y las anotaciones propias pueden
  // aportar ventas futuras. Las filas heredadas quedan en el histórico.
  const propias=vistaPlanes(ls,ahora);
  const prevista=(q,f)=>{
    const p=elegirPropia(propias.porDia,q,f);
    if(!p||q!=='tienda')return p;
    const diaConfigurado=v.get('fiesta|'+f),especial=dato(v,'fiesta|'+f),excepcion=dato(v,'prev|tienda|'+f);
    const plan=propias.filas.find(x=>x.local===q&&x.dia===f);
    const ambiguo=diaConfigurado&&diaConfigurado.distintos.length>1;
    const cerrado=excepcion?.cerrado===true||(!especial?.abre&&festivo(f,v));
    const abre=especial?.abre===true||excepcion?.cerrado===false||
       plan?.motivo==='Festivo del calendario'&&!cerrado&&!(base.ajustes.cerrado??[]).includes(new Date(f+'T12:00Z').getUTCDay());
    if(!ambiguo&&!(cerrado&&!p.cerrado)&&!(abre&&p.cerrado))return p;
    const aviso='Revisar el calendario y actualizar la previsión del '+corta(f)+'. Se conserva la hipótesis inicial';
    if(f>=hoy){dudas.push(aviso);dice.push(aviso)}
    // No contar ventas no acreditadas mientras se confirma la nueva versión.
    return {...p,normal:0,poco:0,cerrado:true,revisar:true,estado:aviso};
  };
  const desde = recuento?.ultima?.dia ?? recuento?.sinAyer ?? dia(recuento?.tienda ?? recuento?.cuando ?? hoy);
  const prevision = prever(v, { saca, desde, hoy, recogidas: (base.recogidas ?? []).filter((r) => r.importe == null), cerrados: base.ajustes.cerrado, motor:prevista, maquinas: base.maquinas });

  const usados = deExcel ? ['casa', 'estanco'].filter((s) => usa[s] && !usa[s].app).map((s) => [EN[s].toLowerCase(), usa[s].cuando]) : [];
  const deAntes = (base.avisosMano ?? []).filter((a) => !(deExcel && !est?.app && a.startsWith('En el recuento hay')) && !(saca?.pago !== base.saca?.pago && a.startsWith('La saca era para')));
  const sinDia = deE.filter((f) => !f.dia && !['pagado', 'por confirmar'].includes(f.estado)).map((f) => `${f.texto}: falta la fecha de pago`);
  const pares = libro ? posiblesRepetidos(todas) : [];
  const paresLibro = pares.filter(([a]) => grupoDe(a) !== 'cobrado').map(p => decisionPar(p, v));
  const repetidos = pares.filter(p => grupoDe(p[0]) === 'cobrado' || !decisionPar(p,v).aceptada);
  // Un cobro repetido aumenta el dinero disponible: la cuenta queda por comprobar hasta aclararlo.
  for (const [a] of repetidos) if (a.estado === 'cobrado') dudas.push(`Si «${a.texto}» se ha cobrado una o dos veces`);
  return { ...base, conLibro: Boolean(libro), paresLibro, avisosMano: [...deAntes, ...new Set(dice), ...repetidos.map((p) => diceRepetido(p) + (lector < LECTOR ? '. Si ya está aclarado, falta volver a leer el registro. Pulsa «Actualizar»' : '')), ...avisosF], avisosExcel: [...new Set([...dice, ...sinDia])], recuento, cambio, saca, pagada, ...(pagadaLibro ? { pagadaLibro } : {}), pagos, entradas, aparte, dudas: [...new Set(dudas)], prevision, fotos, usados, actual, cajas };
}

// Bancos y huchas: de cada uno, lo más reciente entre el Excel y los archivos de la mañana.
export function despues(d) {
  const { fotos = [], usados = [], actual, cajas = [], ...r } = d, dudas = [...(d.dudas ?? [])], avisos = [...d.avisos], cifras = (t) => t.match(/(\d{4})\s*$/)?.[1] ?? null;
  const porSitio = (es) => { const g = new Map(); for (const f of fotos.filter(es).sort((a, b) => a.cuando.localeCompare(b.cuando) || a.contado - b.contado)) g.set(plano(f.donde), f); return [...g.values()]; };
  // Las cajas de turnos que trae el Excel: solo si no está el cierre de Strator, o si allí se contaron.
  const turnos = [...(d.turnos ?? [])];
  for (const c of cajas) {
    if (!c.turno) { avisos.push(`${c.texto}, del Excel: no sé de qué turno es. No la cuento`); continue; }
    const i = turnos.findIndex((t) => t.dia === c.dia && (t.turno === c.turno || t.turno === 'día')), t = turnos[i], suya = { dia: c.dia, turno: c.turno, efectivo: c.importe, tarjeta: t?.tarjeta ?? 0, otros: t?.otros ?? [], estado: `${c.contada ? 'contada' : 'calculada'}, en el Excel` };
    if (!t) turnos.push(suya);
    else if (t.turno !== 'día' && c.importe != null && t.efectivo !== c.importe) { avisos.push(`Caja del ${corta(c.dia)}, ${c.turno}: ${euros(c.importe)} en el Excel y ${t.efectivo == null ? 'sin importe' : euros(t.efectivo)} en el cierre. Uso ${c.contada ? 'la del Excel, que está contada' : 'el cierre'}`); if (c.contada) turnos[i] = suya; }
  }
  const bancos = [...(d.bancos ?? [])], suyos = bancos.length;
  for (const f of porSitio((x) => x.sitio === 'banco')) {
    const b = { texto: f.donde[0].toUpperCase() + f.donde.slice(1), importe: f.importe, cuando: f.cuando }, n = cifras(f.donde), i = bancos.findIndex((x) => n && cifras(x.texto) === n);
    if (i >= 0) { if (b.cuando > bancos[i].cuando) { bancos[i] = b; usados.push([b.texto, b.cuando]); } continue; }
    if (suyos && !n) { avisos.push(`No sé si «${b.texto}», del Excel, es una de las cuentas que ya has metido. No la sumo`); dudas.push(`Si «${b.texto}» ya está`); continue; }
    bancos.push(b); usados.push([b.texto, b.cuando]);
  }
  const huchas = [...(d.huchas ?? [])].map(h=>({...h}));
  const medidas=fotos.filter(x=>x.sitio==='maquina').sort((a,b)=>Number(!referenciaHucha(a))-Number(!referenciaHucha(b))||a.cuando.localeCompare(b.cuando)||a.contado-b.contado);
  const sitios=new Map();
  for(const f of medidas){
    const nombre=nombreEquipo(f.donde),ref=referenciaHucha(f);
    if(ref){if(!sitios.has(nombre))sitios.set(nombre,new Set());sitios.get(nombre).add(ref)}
  }
  for(const f of medidas){
    const nombre=maquinaDe(f.donde),ids=sitios.get(nombreEquipo(nombre));
    const idMaquina=referenciaHucha(f)??(ids?.size===1?[...ids][0]:null);
    const candidatas=huchas.filter(h=>h.idMaquina&&idMaquina?h.idMaquina===idMaquina:mismaMaquina(h.maquina,nombre));
    if(candidatas.length>1||ids?.size>1&&(!idMaquina||candidatas.some(h=>!h.idMaquina)||(d.recogidas??[]).some(x=>mismaMaquina(x.maquina,nombre)))){
       throw Object.assign(Error('Identificar cada hucha por su código. Hay una máquina ambigua'),{corte:true});
    }
    const i=huchas.indexOf(candidatas[0]),maquina=huchas[i]?.maquina??(d.recogidas??[]).find(q=>mismaMaquina(q.maquina,nombre))?.maquina??nombre;
    const h={maquina,importe:f.importe,cuando:f.cuando,...(idMaquina?{idMaquina}:{})};
    if(i>=0&&h.cuando===huchas[i].cuando&&h.importe!==huchas[i].importe)throw Object.assign(Error('Dos saldos para la misma hucha y hora'),{corte:true});
    if(i>=0&&h.cuando<=huchas[i].cuando){if(idMaquina)huchas[i].idMaquina=idMaquina;continue}
    huchas[i < 0 ? huchas.length : i] = h; usados.push([`hucha de ${maquina}`, h.cuando]);
  }
  // Un recibo pendiente del banco puede ser un pago que ya está en el Excel. Ni el importe, ni el día, ni una palabra igual lo prueban: se enseñan los dos y se dice. No resta dos veces, porque sin fecha no se resta.
  // Si puede ser más de uno, no se elige: se nombran todos. Mientras no se sepa, ninguno se ofrece para dejarlo para después (`losDelBanco`).
  const pagos = [...(d.pagos ?? [])], ya = pagos.filter((p) => p.vence && !p.pagado && !p.recibo), delRecibo = (p) => p.recibo.match(/(\d{4}-\d\d-\d\d)/)?.[1];
  for (const p of pagos) {
    const f = p.recibo && !p.vence && !p.pagado && delRecibo(p), qs = f ? ya.filter((x) => x.importe === p.importe && cerca(x.vence, f, 5)) : [], [q] = qs; if (!q) continue;
    if (qs.length > 1) { const tarde = qs.filter((x) => d.saca?.pago && dia(x.vence) > dia(d.saca.pago)); avisos.push(`${p.texto}${p.banco ? ` («${p.banco}»)` : ''}: es de ${euros(p.importe)}, igual que ${qs.map((x) => `${x.texto}, del ${corta(x.vence)}`).join(', y que ')}. No sé cuál es. Cuento lo apuntado, cada uno en su fecha, y el recibo no${tarde.length ? `. Si es ${tarde.map((x) => x.texto).join(' o ')}, el banco lo puede cobrar antes de la saca: cambia su fecha` : ''}. Si es otra cosa, falta ponerle la fecha`); continue; }
    ya.splice(ya.indexOf(q), 1); avisos.push(`${p.texto}${p.banco ? ` («${p.banco}»)` : ''} y ${q.texto} son de ${euros(p.importe)} y casi del mismo día. ${d.saca?.pago && dia(q.vence) > dia(d.saca.pago) ? `Lo apuntado es para el ${corta(q.vence)}, después de la saca: ahora no resto ninguno de los dos. Si el recibo se cobra antes` : 'Solo cuento lo apuntado. Si el recibo es otra cosa'}, falta ponerle la fecha`);
  }
  // De qué fecha es cada número que sale del Excel, y aviso si tiene más de un día.
  const viejos = usados.filter(([, c]) => c < `${sumarDias(dia(d.ahora), -1)}T${d.ahora.slice(11)}`), son = usados.map(([, c]) => c).sort();
  // En el libro el dinero parte de un día y lo de después lo ponen los archivos: que sea de hace más de un día es lo normal.
  if (viejos.length && !d.conLibro) avisos.unshift(`Números del Excel de hace más de un día: ${viejos.map(([s, c]) => `${s}, del ${cuandoDice(c)}`).join('; ')}`);
  return { ...r, turnos, excel: { actual, desde: son[0], hasta: son.at(-1) }, avisos, dudas, pagos, bancos: bancos.length ? bancos : undefined, huchas: huchas.length ? huchas : undefined };
}

// Al entrar unos números nuevos se guarda uno de antes, y siempre los últimos Excel: si el libro se anula, tienen que estar para volver a ellos.
export function conNuevos(lecturas, l) {
  const mios = lecturas.filter((x) => x.tipo === 'actuales').sort((a, b) => a.leido.localeCompare(b.leido)), libros = mios.filter((x) => x.datos.libro);
  // Del registro se guarda el que mandaba, aunque se leyera con el reloj atrasado.
  const quedan = new Set(l.datos.libro ? [libros.length ? libros.reduce((a, b) => masNueva(a, b)) : null, mios.findLast((x) => !x.datos.libro)] : [mios.at(-1)]);
  return [...lecturas.filter((x) => x.tipo !== 'actuales' || quedan.has(x)), l];
}

// Todo junto: lo puesto a mano, los Excel buenos y los archivos de la mañana.
// Los avisos que solo pueden arreglar los chats de los Excel no van arriba: quien usa la aplicación no puede hacer nada con ellos.
// Si por uno de ellos no sale la cuenta, eso sí se dice arriba, en lo que falta por saber.
export function repartirAvisos(avisos, deExcel = []) {
  const s = new Set(deExcel), suyo = (t) => !t.includes('quita el de aquí') && (s.has(t) || /\bExcel\b|\b(el|del|al) libro\b/i.test(t));
  // Que sean de hace más de un día sí hay que saberlo: arriba, en corto; con ellos, cuáles.
  const viejos = avisos.some((t) => t.startsWith('Números del Excel de hace más de un día')) ? ['Los números de los Excel son de hace más de un día. Si al tocar «Actualizar» no cambian, es que aún no hay otros'] : [];
  return { tuyos: [...viejos, ...avisos.filter((t) => !suyo(t))], excel: avisos.filter(suyo) };
}
// La auditoría aislada de 2026 aún permite comparar una entrega de los libros.
// El cliente operativo filtra el historial en memoria antes de calcular o mostrar.
export const esDeAplicacion = l => l.tipo!=='actuales' || (l.clave==='libro' && l.datos?.libro===true);
export const actualDe = lecturas => { const l=vigentes(lecturas.filter(esDeAplicacion)).get('libro'); return l?.datos.filas.length ? l : undefined; };
// Lo que decía el Motor de cada día, en los Excel o en el libro, para ponerlo al lado de lo vendido. Solo vale lo escrito antes de que ese día acabara.
export function previstoDe(lecturas, q) {
  const dias = new Map();
  for (const l of lecturas.filter((x) => x.tipo === 'actuales').sort((a, b) => a.cuando.localeCompare(b.cuando) || (a.historial?.n??0)-(b.historial?.n??0) || a.leido.localeCompare(b.leido))) {
    const suyas = l.datos.filas.filter((f) => f.clave === 'prevision' && f.dia && f.importe != null && f.estado !== 'por confirmar' && ['normal', 'central', ''].includes(f.caso) && (f.anotado ? dia(f.anotado) : l.datos.actual) <= f.dia && (q === 'tienda' ? sitioDe(f.donde) === 'estanco' : sitioDe(f.donde) !== 'estanco' && mismaMaquina(f.donde, q)));
    for (const [f, xs] of Map.groupBy(suyas, (x) => x.dia)) if (new Set(xs.map((x) => x.importe)).size === 1) dias.set(f, xs[0].importe);
  }
  return dias;
}
// Una máquina que estaba a cero no se ha podido vaciar para pagar: sigue a cero. Los archivos traen siempre alguna así.
const trasPagar = ({ pagadaLibro: p, ...d }) => { const viejo = (x) => (x.cuando < p ? { ...x, importe: null, cuando: p } : x); return p ? { ...d, bancos: d.bancos?.map(viejo), huchas: d.huchas?.map((h) => (h.importe === 0 ? h : viejo(h))) } : d; };
const afectaAlSaldo=f=>['pagado','cobrado'].includes(f.estado)||['movimiento','corte','recuento','caja','cambio','ingreso'].includes(f.clave)&&f.estado!=='por confirmar';
export function proximoCambio(datos,ahora){
 return (datos?.filas??[]).reduce((min,f)=>{
   if(!f.dia||!afectaAlSaldo(f))return min;
   const a=instante(f);
   return a>ahora&&(!min||a<min)?a:min;
 },'');
}
export function filasEfectivas(datos,ahora){
 const avisos=[...(datos.avisos??[])],filas=[];
 for(const f of datos.filas){
   if(f.dia&&instante(f)>ahora&&afectaAlSaldo(f)){
     if(f.pendienteAnterior)filas.push(f.pendienteAnterior);
     avisos.push(f.texto+': aún no ha llegado la hora de la operación. Se conserva la situación anterior');
   }else filas.push(f);
 }
 return {...datos,filas,avisos};
}
// El mismo pago apuntado con dos códigos y dos justificantes. Pueden ser dos pagos de verdad:
// se avisa y no se quita ninguno. «Independiente de CÓDIGO» confirma solo esa pareja, tal como está en ese momento.
// Dos obligaciones del traslado ya se cotejaron una por una con la relación previa del cierre.
const SALIDAS=['pago','gasto','saca','prestamo'],ENTRADAS=['ingreso','prestamo'];
const grupoDe=f=>f.estado==='pagado'&&SALIDAS.includes(f.clave)?'pagado':
  f.estado==='cobrado'&&ENTRADAS.includes(f.clave)?'cobrado':
  f.estado==='pendiente'&&SALIDAS.includes(f.clave)?'pendiente':null;
const palabras=t=>new Set(plano(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean));
// Palabras que llevan muchos apuntes distintos: que coincidan solo esas no dice nada.
const COMUNES=new Set('pago pagos cobro cobros factura facturas recibo recibos cuota cuotas gasto gastos compra compras cargo cargos abono ingreso prestamo devolucion reserva anticipo nomina nominas seguro seguros impuesto impuestos mes semana dia del las los una uno con por para enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '));
const mismoConcepto=(a,b)=>{
 const [x,y]=[palabras(a),palabras(b)].sort((p,q)=>p.size-q.size);
 if(x.size>0&&[...x].every(p=>y.has(p)))return true;
 // Dos documentos con números distintos («G-333» y «G-334») no se parecen por el resto del nombre.
 const [n,m]=[x,y].map(s=>[...s].filter(p=>/\d/.test(p)));
 return !(n.length&&m.length&&!n.some(p=>m.includes(p)))&&[...x].some(p=>p.length>2&&!/^\d+$/.test(p)&&!COMUNES.has(p)&&y.has(p));
};
// `separadas` lo pone la lectura del registro. Sin ese dato no se da nada por confirmado.
const confirma=(f,otro)=>Boolean(f.separadas?.includes(plano(otro.codigo)));
export function posiblesRepetidos(filas){
 const xs=filas.filter(f=>grupoDe(f)&&f.codigo&&f.dia&&f.importe>0),pares=[];
 xs.forEach((a,i)=>{for(const b of xs.slice(i+1)){
   if(a.importe===b.importe&&grupoDe(a)===grupoDe(b)&&plano(a.codigo)!==plano(b.codigo)&&cerca(a.dia,b.dia)&&
      !(esDelTraslado(a.codigo)&&esDelTraslado(b.codigo))&&
      !confirma(a,b)&&!confirma(b,a)&&mismoConcepto(a.texto,b.texto))pares.push([a,b]);
 }});
 return pares;
}
const diceRepetido=([a,b],breve=false)=>{
 const g=grupoDe(a),de=g==='cobrado'?'cobro':'pago',cuando=a.dia===b.dia?'el '+corta(a.dia):'el '+corta(a.dia)+' y el '+corta(b.dia);
 const texto=plano(a.texto)===plano(b.texto)?a.texto:`${a.texto} y ${b.texto}`;
 // Si el sitio o el medio son distintos se dicen: ayuda a ver si son dos.
 const otros=plano(a.donde)!==plano(b.donde)||plano(a.con)!==plano(b.con),con=f=>[f.codigo,...(otros?[f.donde,f.con]:[])].filter(Boolean).join(', ');
 if (breve) return texto+', '+euros(a.importe)+', '+cuando+' ('+con(a)+' y '+con(b)+')';
 return `Posible ${de} repetido: ${texto}, ${euros(a.importe)}, ${cuando}, apuntado dos veces (${con(a)} y ${con(b)}). ${g==='cobrado'?'Puede estar sumado':'Puede estar restado'} dos veces. ${g==='cobrado'?'Di en el chat si es el mismo o si son dos':'Si son dos distintos, confírmalo en Inicio'}`;
};
// No genera pagos. La confirmación solo corresponde a las dos filas como estaban
// al responder. Si se corrige una o hay respuestas incompatibles, se pregunta de nuevo.
export function decisionPar(par, v) {
  const filas = par.map(f => JSON.stringify(Object.entries(f)
    .filter(([k]) => k !== 'separadas').sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))).sort();
  const clave = 'distintos|registro|' + JSON.stringify(par.map(f=>f.codigo).sort());
  const ref = JSON.stringify(filas), respuesta = dato(v,clave);
  return { clave, ref, aceptada: respuesta?.si === true && respuesta.ref === ref,
    texto: diceRepetido(par,true) };
}
export function juntarTodo(base, lecturas, v, ahora) {
  lecturas=lecturas.filter(esDeAplicacion);
  const lectura = actualDe(lecturas), ls = [...vigentes(lecturas).values()], hoy = dia(ahora);
  // Que se haya importado una previsión de pago no significa que ya se pagó.
  // Al cambiar de hora se recalcula desde la lectura guardada, sin otra carga.
  const l=lectura&&{...lectura,datos:filasEfectivas(lectura.datos,ahora)};
  if (!l) {
    const ya = pagadas(v);
    const pendientes = lista(v, 'saca').filter(s => !s.varios && !ya.has(s.datos.pago)).map(s => s.datos.pago);
    const { saca, avisos, dudas, deFacturas } = revisarFacturas(base.saca, ls, { pendientes, pagadas: [...diasPagados(v), base.pagada], hoy, v, cierre:base.ajustes.turnos.at(-1)?.cierra, cerrados: base.ajustes.cerrado });
    const b = { ...base, saca, avisosMano: [...(base.avisosMano ?? []), ...avisos], dudas: [...(base.dudas ?? []), ...dudas], ...(deFacturas ? { prevision: preverMano(base, v, hoy, saca) } : {}) };
    return conCorte(conCobrados(conRecibos(componer(b, lecturas, ahora, v), lecturas, ls), lecturas), v);
  }
  const maquinas = ls.flatMap((x) => (x.tipo === 'valor' ? x.datos.huchas : x.tipo === 'recogidas' ? x.datos.hechas : [])).map((x) => x.maquina);
  const d = conCorte(trasPagar(conCobrados(conRecibos(despues(componer(antes({ ...base, maquinas: [...new Set(maquinas)] }, l.datos, v, ahora, ls), lecturas, ahora, v)), lecturas, ls), lecturas)), v);
  if (l.datos.libro && lecturas.some(x=>x.tipo==='apuntes' && x.datos.xs.some(f=>f[4]==='devuelto'))) {
    for (const x of gastos(lecturas,{ahora}).sin) {
      if (x.importe<0 && !x.devuelto && x.aviso)
        d.dudas.push('Comprobar la devolución del '+corta(x.dia)+' en '+x.nota+' · '+x.aviso);
    }
  }
  const comprobado=conciliar(d,l.datos,lecturas,ls);
  const vista=vistaPlanes(lecturas,ahora,comprobado.turnos,comprobado.ajustes?.turnos);
  const fiscal=reconstruirFiscal(lecturas,l.datos.filas,ahora);
  const motorHeredado=l.datos.filas.filter(f=>f.clave==='prevision'&&f.estado!=='por confirmar')
    .map(f=>({local:f.donde,dia:f.dia,escenario:f.caso,importe:f.importe,anotado:f.anotado,origen:'motor'}));
  return {...conLibro(comprobado),fiscal,ejercicio:ejercicioDe(lecturas),hipotesis:{historial:vista.historial,filas:vista.filas,motorHeredado}};
}
