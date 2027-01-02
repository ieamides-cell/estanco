// Los archivos originales de cada día, cerrados y en paquetes, en Drive. Sin pantalla.
// Las cifras ya viajan cerradas en las cajas. Esto guarda además lo que se descarga: si se rompe el ordenador, con la contraseña vuelve todo.
// Un paquete: 4 bytes con lo que ocupa la cabecera; la cabecera, que lleva su llave como las cajas; y los archivos, uno detrás de otro, cerrados.
import { guarda, saca, azar, b64, deB64 } from './cofre.js';
import { url64 } from './pase.js';
import { csv } from './leer.js';
import { sinAnotar, repetido } from './diario.js';
import { LIBRO, leerLibro } from './actuales.js';
import { admisible, admitidoEnCopia } from './integridad.js';
import { ARCHIVO } from './calendario.js';
import { fecha } from './copia.js';

const TIPO = 'archivos-estanco', LOTE = 4_000_000, RECIEN = 300_000, TARDE = 3 * 864e5; // lo recién subido puede tardar en salir en la lista de Google
const DIARIO = 'DIARIO', INDICE = 'INDICE.csv', CABECERA = ['Huella', 'Guardado', 'Nombre', 'Clase', 'Bajado', 'Anotado'];
const txt = new TextEncoder(), des = new TextDecoder(), no = (e) => { if (e.name === 'NotFoundError') return null; throw e; };
const huella = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
const para = (llave, numero, que) => `archivos|1|${llave.familia}|${numero}|${que}`;
const mal = (que) => { throw Object.assign(new Error(que), { dicho: true }); };
const junta = (xs) => { const r = new Uint8Array(xs.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of xs) { r.set(x, i); i += x.length; } return r; };

// ---- El paquete
// archivos: [{ ruta, huella, indice, contenido }]. `indice`: su línea en el índice de los descargados, o null si es un archivo suelto.
export async function cerrarPaquete({ maestra, llave }, archivos, cuando = Date.now(), numero = url64(azar(9))) {
  const ficha = archivos.map(({ contenido, ...f }) => ({ ...f, bytes: contenido.length })), iv = azar(12);
  const cab = txt.encode(JSON.stringify({ tipo: TIPO, version: 1, numero, cuando, llave, ficha: await guarda(maestra, txt.encode(JSON.stringify(ficha)), para(llave, numero, 'ficha')), iv: b64(iv) }));
  const dentro = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: txt.encode(para(llave, numero, 'dentro')) }, maestra, junta(archivos.map((a) => a.contenido))));
  return { numero, bytes: junta([new Uint8Array(new Uint32Array([cab.length]).buffer), cab, dentro]) };
}
export function leerCabecera(b) {
  try {
    const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), c = JSON.parse(des.decode(b.subarray(4, 4 + n)));
    return c.tipo === TIPO && c.version === 1 && c.llave?.familia ? { ...c, desde: 4 + n } : null;
  } catch { return null; }
}
export const leerFicha = async (c, maestra) => JSON.parse(des.decode(await saca(maestra, c.ficha, para(c.llave, c.numero, 'ficha'))));
// O está entero y sin tocar, o no vale.
export async function abrirPaquete(b, maestra) {
  const c = leerCabecera(b), ficha = await leerFicha(c, maestra);
  const dentro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(c.iv), additionalData: txt.encode(para(c.llave, c.numero, 'dentro')) }, maestra, b.subarray(c.desde)));
  let i = 0; const salen = ficha.map(({ bytes, ...f }) => ({ ...f, contenido: dentro.subarray(i, i += bytes) }));
  for (const a of salen) if (await huella(a.contenido) !== a.huella) throw new Error('un archivo del paquete no es el que dice');
  return salen;
}

// ---- Lo que hay en la carpeta
// Lo que hay dentro, o null si no se deja leer. Sin permiso no es cosa de un archivo: para todo.
const contenidoDe = async (f) => { try { return f && new Uint8Array(await f.arrayBuffer()); } catch (e) { if (e.name === 'NotAllowedError') throw e; return null; } };
// El libro a medias no se sube: al recuperar vale el último, y ese no serviría.
const aMedias = (a, b) => { if (a.ruta !== LIBRO) return false; const t = csv(b), fin = t.pop() ?? []; return (fin[0] ?? '').trim().toLowerCase() !== 'fin' || +fin[1] !== t.length - 1; };
const archivo = async (d, n) => (await d?.getFileHandle(n).catch(no))?.getFile() ?? null;
// Escribir el testigo antes del primer archivo. Incluso si se apaga el
// equipo a mitad, la carpeta no se vuelve una fuente de datos por reabrirla.
const RESCATE = 'RECUPERACION.txt';
export async function rescatePendiente(c) {
  const marca = await archivo(c, RESCATE);
  return Boolean(marca && (marca.size !== 10 || await marca.text() !== 'comprobada'));
}
// Confirmar el índice completo aunque no cambie su fecha. Las líneas válidas
// se pueden proteger sin dar por comprobada la carpeta entera.
export async function deCarpeta(c) {
  if (await rescatePendiente(c)) return { pendiente:true, entera:false, sello:null, lista:async () => [] };
  const interrumpida = { enCurso:true, entera:false, sello:null, lista:async () => [] };
  if (await archivo(c,'DIA_EN_CURSO')) return interrumpida;
  const d = await c.getDirectoryHandle(DIARIO).catch(no), ind = await archivo(d, INDICE), libro = await archivo(c, LIBRO), sueltos = [[LIBRO, libro], [ARCHIVO, await archivo(c, ARCHIVO)]];
  // El archivo histórico de 2026 se conserva fuera del circuito diario.
  // El lector de recuperación de copias antiguas se mantiene compatible.
  const hay = sueltos.filter(([, f]) => f);
  const [cab = [], ...filas] = ind ? csv(new Uint8Array(await ind.arrayBuffer())) : [];
  // El lector CSV puede dejar una celda vacía extra si el nombre lleva «;» entre comillas.
  const validas = filas.filter(f => f.length >= CABECERA.length && f.slice(0,6).every(Boolean) && !f.slice(6).some(Boolean)
    && admisible(f));
  const sinFila = await sinAnotar(d, validas.map(f => f[1]));
  const registro=libro&&await leerLibro(async()=>contenidoDe(libro));
  const entera=!!registro?.lectura?.datos.filas.length && ((!ind&&!sinFila)||CABECERA.every((x,i)=>x===cab[i]))
    && validas.length===filas.length && !repetido(validas) && !sinFila;
  if (await archivo(c,'DIA_EN_CURSO')) return interrumpida;
  return {
    entera,
    indiceDanado: !entera,
    sello: [ind, ...hay.map(([, f]) => f)].map((f) => (f ? `${f.name}.${f.size}.${f.lastModified}` : '')).join('|'),
    async lista() {
      const meses = new Map(), salen = [];
      for (const f of validas) {
        const [mes, nombre] = f[1].split('/');
        salen.push({ ruta: `${DIARIO}/${f[1]}`, huella: f[0], indice: f.slice(0, 6), async lee() { if (!meses.has(mes)) meses.set(mes, await d.getDirectoryHandle(mes).catch(no)); return archivo(meses.get(mes), nombre); } });
      }
      for (const [n, f] of hay) salen.push({ ruta: n, huella: await contenidoDe(f).then((b) => (b ? huella(b) : '')), indice: null, lee: async () => f });
      return salen;
    },
  };
}

// El nombre no distingue dos carpetas de ordenadores o discos distintos.
// Se conservan los mínimos al volver a una carpeta ya usada.
export async function controlCarpeta(t, carpeta) {
  t.carpetas ??= [];
  for (const x of t.carpetas) if (await carpeta.isSameEntry(x.carpeta)) return x;
  const x = { carpeta, diarios: t.carpetas.length ? 0 : t.diarios ?? 0 };
  t.carpetas.push(x);
  return x;
}

// Una descarga posterior desde otro equipo puede contener una versión
// anterior del libro. La fecha buena es la de la última anotación.
function ultimaAnotacion(archivos) {
  const b=archivos.find(x=>x.ruta===LIBRO)?.contenido;
  if (!b) return '';
  const [cab=[],...filas]=csv(b), i=cab.findIndex(t=>t.trim().toLowerCase()==='anotado');
  if (i<0) return '';
  return filas.map(f=>{
    const m=/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)$/.exec(f[i]??'');
    return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : '';
  }).sort().at(-1) || '';
}

// ---- Copiar lo que falte
// Los de cada día no cambian: con la huella basta. Los sueltos sí, y al recuperar vale el último: cuenta también el nombre y cuál fue el último que subió.
const marca = (a) => (a.indice ? a.huella : `${a.ruta}|${a.huella}`);
// `drive`: { paquetes, bajar, subir }. `sabe`: lo que lleva cada paquete, apuntado en este aparato para no bajarlos otra vez. Si se pierde, se rehace.
// `llaveDe`: con qué se abre un paquete de una contraseña de antes. `sigue()`: si la aplicación continúa abierta.
// La referencia se conserva fuera del depósito. La lista que este devuelve
// por sí sola no distingue un respaldo antiguo de un último lote desaparecido.
export function verificarReferencia(esperada, actual){
  if (!Number.isSafeInteger(esperada?.cuando)||esperada.cuando<=0||!/^[a-f0-9]{64}$/.test(esperada?.seleccion??''))
    mal('Falta la referencia independiente del último respaldo confirmado. No se puede verificar la fecha de recuperación');
  if (actual?.cuando!==esperada.cuando||actual?.seleccion!==esperada.seleccion)
    mal('Falta o no coincide el último respaldo confirmado. Comprueba el depósito y su referencia por separado');
}
export async function copiar({ hay, con, llaveDe, drive, referencia, completa = false, sabe = {}, apunta = async () => {}, sigue = () => true, ahora = Date.now }) {
  if(hay.some(a=>!admitidoEnCopia(a)))mal('Hay un archivo fuera del registro y los originales admitidos');
  const lista = await drive.paquetes(), estan = new Set(lista.map((p) => p.id)), r = { nuevos: 0, total: hay.length, faltan: [], sinAbrir: 0 };
  for (const [id, s] of Object.entries(sabe)) if (!estan.has(id) && ahora() - s.cuando > RECIEN) delete sabe[id]; // lo han quitado de Drive: se vuelve a subir
  for (const p of lista) {
    if (!sigue()) return null;
    const x = sabe[p.id];
    // Las fichas recordadas por la versión anterior carecían de la fecha.
    const sinFecha = x?.anotacion == null && x?.lleva?.some(m=>m.startsWith(LIBRO+'|'));
    if (x && !sinFecha && x.sha === p.sha256Checksum && (!x.lleva || x.familia === con.llave.familia)) continue;
    let b = null;
    try { b = await drive.bajar(p.id); } catch (e) {
      // Uno que no baja no puede parar la copia para siempre: a la tercera se deja, y si no se sabía qué llevaba, se vuelve a subir.
      if (!sigue()) return null; const fallos = (sabe[p.id]?.fallos ?? 0) + 1; sabe[p.id] = { sha: null, familia: '', lleva: null, cuando: ahora(), ...sabe[p.id], fallos }; await apunta(sabe);
      if (fallos < 3) throw e; continue;
    }
    const c = leerCabecera(b), k = c && llaveDe(c.llave.familia), s = { sha: p.sha256Checksum, familia: c?.llave.familia ?? '', lleva: null, cuando: c?.cuando ?? 0 };
    let dentro = null; try { dentro = k && await abrirPaquete(b, k.maestra); } catch { /* estropeado: no cuenta, y lo que llevaba se vuelve a subir */ }
    if (dentro) {
      s.lleva = dentro.map(marca);
      s.anotacion = ultimaAnotacion(dentro);
      if (dentro[0]?.seleccion) s.seleccion = await huella(txt.encode(JSON.stringify(dentro[0].seleccion)));
    }
    // Cerrado con una contraseña de antes: se cierra con la de ahora, en el mismo sitio.
    if (dentro && k.vieja) { if (!sigue()) return null; b = (await cerrarPaquete(con, dentro, c.cuando, c.numero)).bytes; Object.assign(s, { sha: (await drive.subir(p.name, b, p.id)).sha256Checksum, familia: con.llave.familia }); }
    sabe[p.id] = s; await apunta(sabe);
  }
  r.sinAbrir = Object.values(sabe).filter((s) => !s.lleva).length;
  const tengo = new Set(), ultimos = new Map(); for (const s of Object.values(sabe).sort((a, b) => a.cuando - b.cuando)) for (const m of s.lleva ?? []) { const [ruta, h] = m.split('|'); if (h) ultimos.set(ruta, m); else tengo.add(m); }
  for (const m of ultimos.values()) tengo.add(m); let lote = [], ocupa = 0;
  // El último paquete de una copia completa guarda, dentro de la ficha
  // cifrada, qué versiones forman esa copia. Un cambio de carpeta puede
  // reutilizar los mismos archivos y tener una lista de diarios menor.
  const seleccion = completa ? hay.map(({ruta,huella,indice})=>({ruta,huella,indice})).sort((a,b)=>a.ruta<b.ruta?-1:a.ruta>b.ruta?1:0) : null;
  const firma = seleccion && await huella(txt.encode(JSON.stringify(seleccion)));
  const ultima = Object.values(sabe).filter(x=>x.seleccion).sort((a,b)=>b.cuando-a.cuando)[0];
  if (referencia) verificarReferencia(referencia,ultima);
  if (completa && Object.entries(sabe).some(([id,s])=>s.lleva && !estan.has(id)))
    mal('Falta un paquete conocido en el depósito. Vuelve a comprobarlo antes de confirmar la copia');
  const anterior = Object.values(sabe).map(s=>s.anotacion || '').sort().at(-1);
  const local = hay.find(a=>a.ruta===LIBRO);
  if (completa && !local && ultimos.has(LIBRO))
    mal('Falta el libro en esta carpeta. Conservo la copia que lo tiene');
  if (anterior && local) {
    const contenido = await contenidoDe(await local.lee());
    if (!contenido || await huella(contenido)!==local.huella ||
        ultimaAnotacion([{ruta:LIBRO,contenido}]) < anterior)
      mal('Este libro es anterior al de la última copia o no se puede comprobar. No lo he subido');
  }
  const sube = async (fin=false, parcial=false) => {
    if (!lote.length) return;
    if (completa) lote[0].requiereSeleccion = true;
    if (fin) {
      lote[0].seleccion = seleccion;
      // Solo un cierre que ya conocía el paquete permite saber que no
      // se trata de una copia posterior que ahora no se puede abrir.
      lote[0].anteriores = Object.keys(sabe).filter(id=>sabe[id].lleva && estan.has(id));
    }
    else if (seleccion && parcial) lote[0].parcial = seleccion;
    const cuando = Math.max(ahora(), (ultima?.cuando ?? 0)+1), { numero, bytes } = await cerrarPaquete(con, lote, cuando), dia = new Date(cuando).toISOString().slice(0, 10);
    const f = await drive.subir(`archivos_${dia}_${numero}.estanco`, bytes);
    sabe[f.id] = { sha: f.sha256Checksum, familia: con.llave.familia, lleva: lote.map(marca), anotacion:ultimaAnotacion(lote), cuando, ...(fin ? {seleccion:firma} : {}) }; await apunta(sabe); r.nuevos += lote.length; lote = []; ocupa = 0;
  };
  for (const { lee, ...a } of hay) {
    if (tengo.has(marca(a))) continue; tengo.add(marca(a));
    if (!sigue()) return null;
    const contenido = await contenidoDe(await lee());
    if (!contenido || await huella(contenido) !== a.huella || aMedias(a, contenido)) { r.faltan.push(a.ruta.split('/').pop()); continue; }
    if (ocupa && ocupa + contenido.length > LOTE) { await sube(); if (!sigue()) return null; }
    lote.push({ ...a, contenido }); ocupa += contenido.length;
  }
  // Si todo existía y solo cambió la selección, usar un archivo de la
  // carpeta para guardar la ficha sin introducir archivos ficticios.
  if (seleccion?.length && !lote.length && !r.faltan.length && firma!==ultima?.seleccion) {
    const {lee,...a} = hay.find(x=>x.ruta===LIBRO) ?? hay[0];
    const contenido = await contenidoDe(await lee());
    if (!contenido || await huella(contenido)!==a.huella || aMedias(a,contenido)) r.faltan.push(a.ruta);
    else lote.push({...a,contenido});
  }
  if (!sigue()) return null;
  await sube(Boolean(seleccion && !r.faltan.length),r.faltan.length>0);
  if (completa&&!r.faltan.length&&!r.sinAbrir) {
    const final=Object.values(sabe).filter(x=>x.seleccion&&x.lleva).sort((a,b)=>b.cuando-a.cuando)[0];
    const ref={cuando:final?.cuando,seleccion:firma};
    verificarReferencia(ref,final);
    r.referencia=ref;
  }
  return r;
}

// ---- Recuperarlo todo en una carpeta vacía
export async function recuperar({ carpeta, drive, referencia, comprobar, llaveDe, elegirIncompleta, dice = () => {}, sigue = () => true }) {
  for await (const _ of carpeta.keys()) mal('Elige una carpeta vacía: así no se pisa nada');
  const lista = await drive.paquetes().catch((e) => { if (e.dicho) throw e; console.error(e); return mal('No se ha podido mirar en Drive. Mira la conexión y prueba otra vez'); }), r = { archivos: 0, sinAbrir: 0, sinBajar: 0, sirve: false }; if (!lista.length) mal('En Drive no hay copia de los archivos');
  const pon = async (d, n, b) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(b); await w.close(); };
  const hechos = new Set(), rutas = new Set(), indice = [], sueltos = new Map(), meses = new Map(); let diario = null;
  // No escribir nada hasta saber qué paquete cerró la última copia.
  // Limitamos la memoria. Los paquetes grandes se vuelven a leer al usarlos.
  let restante = 2 * LOTE, ultima = null, parcial = null;
  const paquetes = [], presentes = new Set(), ilegibles = [];
  for (const [i, p] of lista.entries()) {
    if (!sigue()) return null; dice(i + 1, lista.length);
    let b = null; try { b = await drive.bajar(p.id); } catch (e) { console.error(e); if (!sigue()) return null; ilegibles.push(p.id); r.sinBajar += 1; continue; }
    const c = leerCabecera(b), k = c && llaveDe(c.llave.familia); let dentro = null;
    try { dentro = k && await abrirPaquete(b, k.maestra); } catch { /* estropeado */ }
    if (!dentro) { ilegibles.push(p.id); r.sinAbrir += 1; continue; }
    const marcas = dentro.map(marca);
    for (const x of marcas) presentes.add(x);
    if (dentro[0]?.seleccion && (!ultima || c.cuando>ultima.cuando))
      ultima = {cuando:c.cuando, seleccion:dentro[0].seleccion, anteriores:new Set(dentro[0].anteriores ?? [])};
    if (dentro[0]?.parcial && (!parcial || c.cuando>parcial.cuando))
      parcial = {cuando:c.cuando, seleccion:dentro[0].parcial};
    const datos = b.length<=restante ? dentro : null;
    if (datos) restante -= b.length;
    paquetes.push({id:p.id,cuando:c.cuando,datos,marcas,requiereSeleccion:dentro[0]?.requiereSeleccion});
  }
  // Solo después de comprobar el cierre independiente se permite crear el
  // primer archivo. La versión anterior íntegra también puede estar caducada.
  if (!sigue()) return null;
  verificarReferencia(referencia,ultima && {cuando:ultima.cuando,seleccion:await huella(txt.encode(JSON.stringify(ultima.seleccion)))});
  // Una copia a medias puede ser más reciente que la última completa.
  // Nunca unir las dos ni presentar la anterior como si fuera de hoy.
  if (!sigue()) return null;
  let elegida = ultima;
  if (parcial && (!ultima || parcial.cuando>ultima.cuando)) {
    r.incompleta = true;
    r.parcial = fecha(parcial.cuando);
    r.entera = ultima ? fecha(ultima.cuando) : null;
    if (!ultima || await elegirIncompleta?.(r.entera,r.parcial)) elegida=parcial;
  }
  if (elegida) {
    const posterior=paquetes.filter(p=>p.requiereSeleccion && p.cuando>elegida.cuando).sort((a,b)=>b.cuando-a.cuando)[0];
    if (posterior) {
      r.incompleta=true;
      r.parcial=fecha(posterior.cuando);
    }
    r.recuperada=fecha(elegida.cuando);
  }
  const elegidas = elegida && new Map(elegida.seleccion.map(x=>[marca(x),x]));
  if (elegidas) {
    const faltan=[...elegidas].filter(([m])=>!presentes.has(m)).map(([,x])=>x.ruta);
    if(faltan.length&&elegida===ultima)mal('Faltan archivos del último respaldo confirmado. El destino sigue vacío');
    if (faltan.length) { r.incompleta=true; r.faltan=faltan; }
    const fuera=[...presentes].filter(x=>!x.includes('|') && !elegidas.has(x)).length;
    if (fuera) { r.otrosDiarios=fuera; r.incompleta=true; }
  }
  if (!sigue()) return null;
  if(elegidas&&[...elegidas.values()].some(a=>!admitidoEnCopia(a)))mal('Esta selección contiene archivos ajenos al registro de la aplicación');
  await pon(carpeta,RESCATE,'pendiente');
  for (const p of paquetes) {
    if (!sigue()) return null;
    // Los paquetes sin cierre no deben entrar por la vía antigua, aunque
    // se puedan abrir y todos los archivos sueltos estén en buen estado.
    if (!elegidas && p.requiereSeleccion) { r.incompleta = true; continue; }
    if (elegidas && !p.marcas.some(x=>elegidas.has(x))) continue;
    let dentro=p.datos;
    if (!dentro) {
      try {
        const b=await drive.bajar(p.id), c=leerCabecera(b);
        dentro=await abrirPaquete(b,llaveDe(c.llave.familia).maestra);
        if (JSON.stringify(dentro.map(marca))!==JSON.stringify(p.marcas)) throw new Error();
      } catch {
        mal('La copia ha cambiado o no se ha podido volver a leer. Prueba otra vez en otra carpeta vacía');
      }
    }
    for (const original of dentro) {
      const elegido = elegidas?.get(marca(original));
      if (elegidas && !elegido) continue;
      const a = elegido ? {...original, ruta:elegido.ruta, indice:elegido.indice} : original;
      if(!admitidoEnCopia(a))mal('Archivo ajeno al registro o al índice del ensayo');
      if (!a.indice) { if (!(sueltos.get(a.ruta)?.cuando > p.cuando)) sueltos.set(a.ruta, { cuando: p.cuando, contenido: a.contenido.slice() }); continue; }
      if (hechos.has(a.huella)) continue; hechos.add(a.huella);
      const [, mes, suyo] = a.ruta.split('/'); let nombre = suyo; diario ??= await carpeta.getDirectoryHandle(DIARIO, { create: true });
      if (!meses.has(mes)) meses.set(mes, await diario.getDirectoryHandle(mes, { create: true }));
      for (let n = 2; rutas.has(`${mes}/${nombre}`.toLowerCase()); n += 1) nombre = suyo.replace(/(\.[^.]*)?$/, `~${n}$1`); // el mismo nombre y otra cosa dentro: quedan los dos
      rutas.add(`${mes}/${nombre}`.toLowerCase());
      await pon(meses.get(mes), nombre, a.contenido); indice.push(a.indice.with(1, `${mes}/${nombre}`)); r.archivos += 1;
    }
  }
  const casilla = (t) => (/[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  if (indice.length) await pon(diario, INDICE, `\ufeff${[CABECERA, ...indice.sort((a, b) => (a[5] < b[5] ? -1 : a[5] > b[5] ? 1 : 0))].map((f) => `${f.map(casilla).join(';')}\r\n`).join('')}`);
  for (const [n, s] of sueltos) { await pon(carpeta, n, s.contenido); r.archivos += 1; }
  const verificados = ilegibles.every(id=>elegida?.anteriores?.has(id));
  const registro=sueltos.get(LIBRO);
  const control=registro&&await leerLibro(async()=>registro.contenido);
  r.sirve = !r.incompleta && verificados && !!control?.lectura?.datos.filas.length;
  // Solo esta vista de lectura puede comprobar el destino antes de retirar la marca.
  // El resto de los lectores sigue viendo la recuperación pendiente mientras tanto.
  if(r.sirve&&comprobar){
    const vista={
      getDirectoryHandle:n=>carpeta.getDirectoryHandle(n),
      getFileHandle:async n=>{if(n===RESCATE)throw new DOMException('En comprobación','NotFoundError');return carpeta.getFileHandle(n)}
    };
    await comprobar(vista);
  }
  if (r.sirve) await pon(carpeta,RESCATE,'comprobada');
  return r;
}

// ---- Lo que se dice
// Si falla un día no se dice nada: se prueba otra vez solo. Con tres días sin copia, sí.
// `enMarcha`: se está copiando ahora mismo. Si falla, se dice desde el primer día; en rojo, solo cuando ya son varios.
export function diceMios(t, ahora, enMarcha = false) {
  if (enMarcha) return { texto: 'Copiando a Drive los archivos de cada día. Puedes seguir usando la aplicación.', mal: false };
  if (t?.motivo) return { texto:t.motivo, mal:true };
  if (!t?.cuando && !t?.desde) return { texto: '', mal: false };
  const tarde = ahora - (t.cuando ?? t.desde) > TARDE, xs = [];
  if (t.cuando) xs.push(`Los archivos de cada día van solos a Drive, cerrados. Hay ${t.total === 1 ? '1 guardado' : `${t.total} guardados`}. Comprobado el ${fecha(new Date(t.cuando).toISOString())}.`);
  if (tarde) xs.push(`Hace ${Math.floor((ahora - (t.cuando ?? t.desde)) / 864e5)} días que no se pueden copiar a Drive los archivos de cada día. Díselo a Claude.`);
  else if (t.desde) xs.push('La última vez no se han podido copiar a Drive los archivos de cada día. Se prueba otra vez sola.');
  if (t.faltan?.length) xs.push(`${t.faltan.length === 1 ? `«${t.faltan[0]}» no está, no se puede leer o ha cambiado` : `${t.faltan.length} archivos no están, no se pueden leer o han cambiado, como «${t.faltan[0]}»`} en la carpeta del ordenador. Díselo a Claude.`);
  return { texto: xs.join(' '), mal: tarde || Boolean(t.faltan?.length) };
}
