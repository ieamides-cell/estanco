// Operación común del ordenador y de la pantalla. Sin dependencias del gestor histórico.
import { leerLibro, LIBRO, conNuevos, esDeAplicacion, deEsteLector, yaLeido } from './actuales.js';
import { leerArchivos, comprobarCajas } from './archivos.js';
import { leerDiario, leidosDe } from './diario.js';
import { ARCHIVO, calendariosVigentes } from './calendario.js';
import { rescatePendiente } from './originales.js';
import { validarContinuidad, controlDe, huellaCompleta, errorCorte } from './integridad.js';
import { verificarTraspaso } from './ejercicio.js';
import { prepararDatos } from './expediente.js';
const ausente=e=>{if(e.name!=='NotFoundError')throw e;return null};
const archivo=async(c,n)=>c?(await c.getFileHandle(n).catch(ausente))?.getFile()??null:null;
const bytes=async f=>f?new Uint8Array(await f.arrayBuffer()):null;
async function capturar(c){
 if(await rescatePendiente(c))throw Object.assign(Error('La recuperación está pendiente de revisión. No uses esta carpeta para la cuenta'),{corte:true,rescate:true});
 if(await archivo(c,'DIA_EN_CURSO'))errorCorte('El chat aún no ha terminado de guardar el día');
 const registro=await bytes(await archivo(c,LIBRO));
 if(!registro)errorCorte('Falta el registro de la aplicación. Se conserva el último corte comprobado');
 const dir=await c.getDirectoryHandle('DIARIO').catch(ausente);
 const indice=await bytes(await archivo(dir,'INDICE.csv'));
 const cal=await archivo(c,ARCHIVO),b=await bytes(cal);
 const foto=cal?new File([b],ARCHIVO,{lastModified:cal.lastModified}):null;
 const sello=JSON.stringify([await huellaCompleta(registro),indice&&await huellaCompleta(indice),b&&await huellaCompleta(b)]);
 if(await archivo(c,'DIA_EN_CURSO')||await rescatePendiente(c))errorCorte('El día cambió mientras lo leía');
 return {registro,indice,foto,sello};
}
export function incorporar(antiguas,lote){
 const {libros=[],calendario,dia=[]}=lote,tengo=new Set(antiguas.map(l=>l.id));
 const altas=dia.filter(x=>!tengo.has(x.id));
 const fotos=new Set(altas.filter(x=>x.tipo==='existencias'||x.tipo==='controlR15').map(x=>x.clave));
 let unidas=[...antiguas.filter(x=>!fotos.has(x.clave)),...altas];
 if(calendario&&!tengo.has(calendario.id)){
   const activas=new Set(calendariosVigentes([...unidas,calendario]).map(x=>x.l));
   unidas=[...unidas.filter(x=>x.tipo!=='calendario'),...activas];
 }
 // El mismo registro, rehecho por un lector posterior, ocupa el sitio del anterior y conserva cuándo se leyó.
 for(const l of libros)if(!yaLeido(unidas,l))
   unidas=tengo.has(l.id)?unidas.map(x=>x.id===l.id?{...l,leido:x.leido}:x):conNuevos(unidas,l);
 return unidas;
}
export async function leerCorte(c,anteriores=[],turnos=[],vistos=[],pendientes=[],ahora=null){
 const lecturas=anteriores.filter(esDeAplicacion),inicio=await capturar(c);
 const leidos=lecturas.filter(l=>l.tipo==='actuales'),ids=leidos.filter(deEsteLector).map(l=>l.id);
 const ultimo=leidos.sort((a,b)=>a.cuando.localeCompare(b.cuando)||(a.historial?.n||0)-(b.historial?.n||0)).at(-1);
 const lib=await leerLibro(async n=>{if(n!==LIBRO)errorCorte('Petición fuera del registro');return inicio.registro},ids,ultimo);
 const contenido=lib?.lectura??leidos.find(l=>l.id===lib?.igual);
 if(lib?.fallo||!contenido?.datos.filas.length)errorCorte(lib?.fallo||'El registro está vacío o a medias');
 if(contenido.datos.avisos?.length)errorCorte('El registro contiene líneas incompletas o no reconocidas');
 if(ultimo&&contenido.cuando<ultimo.cuando)errorCorte('El registro es anterior al guardado');
 let calendario=null;
 if(inicio.foto){
  const cal=await leerArchivos([inicio.foto],lecturas,[]);
  calendario=cal.nuevas.find(l=>l.tipo==='calendario');
  if(!calendario&&!['viejo','repetido'].includes(cal.res[0]?.estado))errorCorte('No se puede comprobar el calendario');
 }
 const dia=await leerDiario(c,lecturas,turnos,vistos,pendientes,inicio.indice);
 if(dia?.fallo)errorCorte(dia.fallo);
 if(dia?.faltan.length)errorCorte('No encuentro un original anotado en el índice');
 const mal=dia?.res.find(x=>x.estado==='error');
 if(mal||dia?.malos.length)errorCorte(mal?.texto||'Faltan documentos por comprobar');
 const firmas=dia?.firmas??[];
 validarContinuidad(lecturas,firmas,inicio.foto);
 const control=await controlDe(firmas,inicio.foto);
 const nuevas=[...(dia?.nuevas??[])];
 if(!lecturas.some(l=>l.id===control.id))nuevas.push(control);
 const lote={libros:lib.lectura?[lib.lectura]:[],calendario,dia:nuevas,leidos:leidosDe(dia?.res??[]),vistos:dia?.vistos??[],malos:dia?.malos??[]};
 const unidas=incorporar(lecturas,lote);
 verificarTraspaso(unidas,inicio.registro);
 const incidencias=comprobarCajas(unidas).filter(x=>x.cierre>='2027');
 if(incidencias.length)errorCorte(incidencias[0].texto+'. Se conserva el último corte comprobado');
 prepararDatos(unidas,nuevas,ahora);
 const validar=async(completo=true)=>{
   if(completo)await dia?.verificar?.();
   if((await capturar(c)).sello!==inicio.sello)errorCorte('El día cambió mientras lo leía');
 };
 await validar(false);
 return {...lote,validar};
}
export async function ponerAlDia(c,previas,turnos,confirmar,ahora=null){
 try{
   const lote=await leerCorte(c,previas,turnos,[],[],ahora);
   const cambia=!!(lote.libros.length||lote.dia.length||lote.calendario);
   if(!cambia)return {lecturas:previas,cambia:false};
   const lecturas=incorporar(previas,lote);
   await confirmar(lecturas,lote.validar);
   return {lecturas,cambia:true};
 }catch(e){return {lecturas:previas,cambia:false,aviso:e.corte?e.message:'No se completó la carga. Se conserva el corte previo'}}
}
