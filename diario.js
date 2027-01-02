// Originales e índice en DIARIO. El registro de la aplicación va por separado.
// Aquí se leen los que no se tenían, igual que si se metieran a mano. Solo se lee: no se cambia ni se borra ninguno.
import { leerArchivos, vigentes, lecturaCompleta } from './archivos.js';
import { csv } from './leer.js';
import {admisible, porClase, NATIVAS, firmaJSON, huellaCompleta, errorCorte} from './integridad.js';
import {leerSoportes} from './fiscal.js';

const CARPETA = 'DIARIO', INDICE = 'INDICE.csv';
// La lista es común al índice, la lectura, el respaldo y la recuperación.
const LEE = new Set(Object.keys(porClase));
const no = (e) => { if (e.name === 'NotFoundError') return null; throw e; };

// En el navegador se puede recorrer la carpeta. La consulta de cuenta.py
// sirve archivos sueltos y comprueba la lista en el ordenador antes y después.
export function repetido(filas, ih = 0, ig = 1) {
  const huellas = new Set(), rutas = new Set();
  for (const f of filas) {
    const id = f[ih].toLowerCase(), ruta = f[ig].toLowerCase();
    if (huellas.has(id) || rutas.has(ruta)) return true;
    huellas.add(id);
    rutas.add(ruta);
  }
  return false;
}

export async function sinAnotar(c, rutas) {
  if (!c?.entries) return '';
  const anotadas = new Set(rutas.map(r => r.toLowerCase()));
  for await (const [mes, dir] of c.entries()) {
    if (dir.kind !== 'directory' || !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(mes)) continue;
    for await (const [nombre, f] of dir.entries()) {
      if (f.kind !== 'file' || nombre.startsWith('~$') || !/\.(xlsx|pdf|csv|json)$/i.test(nombre)) continue;
      const ruta = mes + '/' + nombre;
      if (!anotadas.has(ruta.toLowerCase())) return ruta;
    }
  }
  return '';
}

// `vistos`: los que ya se abrieron y no traían nada, para no abrirlos otra vez. Devuelve null si no hay carpeta DIARIO.
export async function leerDiario(carpeta, lecturas, turnos, vistos = [], pendientes = [], fijo = undefined) {
  const c = await carpeta.getDirectoryHandle(CARPETA).catch(no), h = await c?.getFileHandle(INDICE).catch(no);
  const incompleto = ruta => ({ nuevas:[], res:[], vistos, malos:pendientes, faltan:[],
    fallo:'Falta «' + ruta + '» en el índice. La cuenta queda sin comprobar.' });
  if (!h) {
    const ruta = await sinAnotar(c, []);
    if(c&&!ruta)errorCorte('Falta el índice de los originales');
    return ruta ? incompleto(ruta) : null;
  }
  if(fijo===null)errorCorte('Ha cambiado el índice durante la lectura');
  const [cab = [], ...filas] = csv(fijo??new Uint8Array(await (await h.getFile()).arrayBuffer())), [ih, ig, inombre, ic, ib] = ['Huella', 'Guardado', 'Nombre', 'Clase', 'Bajado'].map((t) => cab.indexOf(t));
  if ([ih, ig, inombre, ic, ib].includes(-1)) return { nuevas: [], res: [], vistos, malos: [], faltan: [], fallo: 'No entiendo el índice de los archivos de cada día' };
  if(cab.slice(0,6).join('|')!=='Huella|Guardado|Nombre|Clase|Bajado|Anotado'||cab.slice(6).some(Boolean))
    errorCorte('La cabecera del índice está incompleta');
  // Parar antes de marcar ninguna huella como leída si la última línea se cortó.
  const necesarios = [ih,ig,inombre,ic,ib,cab.indexOf('Anotado')].filter(i=>i>=0);
  if (filas.some(f=>necesarios.some(i=>!f[i]) || !f[ig].includes('/'))) {
    return { nuevas:[],res:[],vistos,malos:pendientes,faltan:[],fallo:'El índice de los archivos del día está incompleto' };
  }
  if (repetido(filas,ih,ig)) {
    return { nuevas:[],res:[],vistos,malos:pendientes,faltan:[],fallo:'Hay una entrada repetida en el índice del día' };
  }
  if(filas.some(f=>!admisible(f)||f.slice(6).some(Boolean)))errorCorte('Archivo o clase fuera del índice admitido. No se ha abierto');
  const firmas=[],nativas=[];
  const falta = await sinAnotar(c, filas.map(f => f[ig]));
  if (falta) return incompleto(falta);
  // Las marcas antiguas sin comprobar podían ocultar un PDF dañado.
  // Al releerlo, recordar si pasó la comprobación aun sin aportar datos.
  const clases = new Map(filas.filter(f => LEE.has(f[ic])).map(f => [f[ih].toLowerCase().slice(0,32),f[ic]]));
  const esperados = new Map();
  const revisados = vistos.filter(id => !clases.has(id));
  const tengo = new Set([...lecturas.filter(lecturaCompleta).map((l) => l.id.replace(/[+#]+$/, '')), ...revisados.map(id => id.replace(/^(cierre|leido|error):/, ''))]), meses = new Map(), abiertos = [], faltan = [], de = new Map();
  const sinResolver = new Set(pendientes), siguenMal = [];
  for (const f of filas) {
    const id=f[ih].slice(0,32),clase=f[ic];
    const [mes, nombre] = f[ig].split('/'); if (!meses.has(mes)) meses.set(mes, await c.getDirectoryHandle(mes).catch(no));
    const a = await (await meses.get(mes)?.getFileHandle(nombre).catch(no))?.getFile(); if (!a) { faltan.push(f[inombre]); continue; }
    if(!a.size || a.size>64*1024*1024)errorCorte('Original vacío o de tamaño no admitido');
    const metadatos=await firmaJSON(f.slice(1,6));
    firmas.push(f[ih]+'|'+clase+'|'+metadatos);
    // Las fichas vistas evitan volver a interpretar documentos. Su contenido se verifica igualmente.
    if(!LEE.has(clase)||tengo.has(id)||sinResolver.has('error:'+id)){
      const bytes=new Uint8Array(await a.arrayBuffer());
      if(await huellaCompleta(bytes)!==f[ih])errorCorte('No coincide la huella de un original del índice');
      if(['soporte_fiscal','soporte_pago'].includes(clase)&&!tengo.has(id)){
        const lineas=leerSoportes(csv(bytes),clase);
        nativas.push({tipo:'justificanteFiscal',clave:'justificanteFiscal|'+id,id,origen:f[ih],cuando:f[ib],leido:new Date().toISOString(),datos:{lineas}});
      }
      if(NATIVAS.has(clase)&&!tengo.has(id)){
        let datos;
        try{datos=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
        catch{errorCorte('No se puede leer el documento de '+clase)}
        if(datos?.formato!=='estanco-'+clase+'-1'||!Array.isArray(datos.registros)||!datos.registros.length)
          errorCorte('Documento de '+clase+' incompleto o de otra versión');
        nativas.push({tipo:clase,clave:clase+'|'+id,id,origen:f[ih],cuando:f[ib],leido:new Date().toISOString(),datos});
      }
      if(sinResolver.has('error:'+id))siguenMal.push('error:'+id);
      continue;
    }
    tengo.add(id);
    // La hora buena es la de cuando se bajó: al copiar la carpeta a otro disco, la del archivo puede cambiar.
    const x = new File([a], f[inombre], { lastModified: new Date(f[ib]).getTime() || a.lastModified }); de.set(x, id); abiertos.push(x);
    esperados.set(x, { huella:f[ih].toLowerCase(), clase:f[ic] });
  }
  const { res, nuevas } = abiertos.length ? await leerArchivos(abiertos, lecturas, turnos, esperados) : { res: [], nuevas: [] }, dan = new Set(nuevas.map((l) => l.id.replace(/[+#]+$/, '')));
  for (const [i, r] of res.entries()) {
    if (r.estado === 'desconocido') {
      r.estado='error';
      r.texto=clases.get(de.get(abiertos[i]))==='cierre'?'No se ha podido leer el cierre de caja. Se volverá a intentar al actualizar':'No se puede interpretar un original de la clase que indica el índice';
    }
  }
  // De lo que hay en cada máquina vale solo la última foto: las demás se dan por vistas, para que lo guardado no engorde cada día.
  const fotos = new Set(abiertos.filter((x, i) => /^Lo que hay en /.test(res[i].texto)).map((x) => de.get(x))), v = vigentes([...lecturas, ...nuevas]), quedan = nuevas.filter((l) => l.tipo !== 'existencias' || v.get(l.clave).id === l.id);
  // Las huellas con error siguen pendientes mientras estén en el índice.
  const ids = (bien) => abiertos.filter((x, i) => bien(res[i].estado) && (!dan.has(de.get(x)) || fotos.has(de.get(x)))).map((x) => de.get(x));
  const vistosAhora = ids(e => e !== 'error').map(id => 'leido:' + id);
  const conError = ids(e => e === 'error').map(id => {
    const f = abiertos.find(x => de.get(x) === id);
    return clases.get(id) === 'cierre' || !esperados.get(f).comprobado ? id : 'error:' + id;
  });
  for(const n of nativas)res.push({estado:'nuevo',texto:'Documento de '+n.tipo+' comprobado'});
  // Confirmar también las huellas de los originales justo antes de guardar el lote.
  // El índice, la hora y el tamaño pueden mantenerse iguales durante una sustitución.
  const verificar=async()=>{
    if(await sinAnotar(c,filas.map(f=>f[ig])))errorCorte('Se añadió un original durante la carga');
    for(const f of filas){
      const [mes,nombre]=f[ig].split('/');
      const dir=await c.getDirectoryHandle(mes).catch(no);
      const a=await (await dir?.getFileHandle(nombre).catch(no))?.getFile();
      if(!a||a.size>64*1024*1024||await huellaCompleta(await a.arrayBuffer())!==f[ih])
        errorCorte('El original cambió antes de confirmar la carga');
    }
  };
  return { verificar,firmas,nuevas: [...quedan,...nativas], res, faltan, vistos: [...revisados, ...vistosAhora], malos: [...siguenMal, ...conError], fallo: '' };
}
export const leidosDe = (res) => res.filter((r) => ['nuevo', 'cambia'].includes(r.estado) || r.estado === 'aparte').length;
