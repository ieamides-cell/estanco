// API local para el Arquitecto Contable. La carpeta se consulta en lectura.
// El almacén inyectado debe confirmar el reemplazo atómico o rechazarlo sin efectos.
import {leerCorte,incorporar,ponerAlDia} from './lote.js';
import {prepararDatos} from './expediente.js';
import {juntarTodo,esDeAplicacion} from './actuales.js';
import {aMano,vivos} from './mano.js';
import {conFiestas} from './calendario.js';
import {conBases,porSitios} from './arqueo.js';
import {calcular} from './saca.js';
import {cerrarCaja,abrirCaja} from './cofre.js';
import {deCarpeta,copiar,recuperar,verificarReferencia} from './originales.js';
import {exige,instante} from './validacion.js';
import {conPropuestas} from './crear.js';
export function consultar(lecturas,{ajustes,ahora,empezado,manuales=[],apuntes=[]}){
 instante(ahora);
 const ls=lecturas.filter(esDeAplicacion);
 prepararDatos(ls,[],ahora);
 const v=conBases(conFiestas(vivos(manuales),ls));
 const base=aMano({ajustes,empezado},manuales,ahora.slice(0,10),v);
 const datos=juntarTodo(base,ls,v,ahora),cuenta=calcular(datos,apuntes);
 const sitios=cuenta.incompleta.length?null:porSitios(datos,cuenta);
 return {datos,cuenta,sitios};
}
export function sesionLocal({llave,maestra,aparato,almacen,contexto}){
 let activa=null,ultimoAviso='',cola=Promise.resolve();
 function uno(hacer){const p=cola.then(hacer);cola=p.catch(()=>{});return p}
 const avisoInterrupcion=async()=>await almacen.pendiente?.()?'Hay una carga interrumpida. Solo se muestra lo confirmado. Vuelve a actualizar.':'';
 async function abrir(){
   const caja=await almacen.leer();
   ultimoAviso=await avisoInterrupcion();
   if(!caja)return;
   exige(caja.aparato===aparato,'La copia pertenece a otra caja');
   const leido=await abrirCaja(maestra,llave,caja);
   consultar(leido.lecturas,contexto);
   activa=leido;
 }
 function ver(){
   if(!activa)return {aviso:ultimoAviso||'Aún no hay un corte verificado',corte:null};
   const resultado=consultar(structuredClone(activa.lecturas),contexto);
   return {aviso:ultimoAviso,vez:activa.vez,corte:resultado};
 }
 async function confirmar(lecturas,revisar){
   const anterior=activa;
   consultar(lecturas,contexto);
   const siguiente={lecturas,vez:(anterior?.vez??0)+1,programa:60,guardado:new Date().toISOString()};
   const caja=await cerrarCaja(maestra,llave,aparato,siguiente);
   if(revisar)await revisar();
   await almacen.confirmar(caja,anterior?.vez??0);
   activa=siguiente;
 }
 async function guardarPropuesta(p){
   exige(activa&&!ultimoAviso&&p?.localR15&&p.tipo==='hipotesis','Revisa el corte antes de guardar una previsión');
   if(activa.lecturas.some(l=>l.id===p.id))return {...ver(),cambia:false};
   await conPropuestas([],[p]);
   await confirmar([...activa.lecturas,structuredClone(p)]);
   return {...ver(),cambia:true};
 }
 async function actualizar(c){
   if(!activa)await abrir();
   const resultado=await ponerAlDia(c,activa?.lecturas??[],contexto.ajustes.turnos,confirmar,contexto.ahora);
   ultimoAviso=resultado.aviso||await avisoInterrupcion();
   return {...ver(),cambia:resultado.cambia};
 }
 return {abrir:()=>uno(async()=>{await abrir();return ver()}),actualizar:c=>uno(()=>actualizar(c)),ver,
   guardarPropuesta:p=>uno(()=>guardarPropuesta(p)),
   lecturas:()=>structuredClone(activa?.lecturas??[])};
}
// El depósito de pruebas es local y no conoce credenciales ni direcciones de red.
// En una misma sesión se conserva una copia privada de la referencia.
// Para una sesión nueva se entrega también al operador al confirmar el respaldo.
const referencias=new WeakMap(),depositos=new WeakMap();
export async function protegerOriginales(c,deposito,con,contexto,anteriores=[],referencia=depositos.get(deposito)?.get(con)){
 const lote=await leerCorte(c,anteriores,contexto.ajustes.turnos,[],[],contexto.ahora);
 consultar(incorporar(anteriores,lote),contexto);
 const carpeta=await deCarpeta(c);
 exige(carpeta.entera,'Carpeta incompleta para la copia');
 const hay=await conPropuestas(await carpeta.lista(),anteriores);
 await lote.validar();
 const previa=depositos.get(deposito)?.get(con);
 if(previa)verificarReferencia(previa,referencia);
 const r=await copiar({hay,con,referencia,completa:true,llaveDe:f=>f===con.llave.familia?con:null,drive:deposito});
 exige(r?.referencia&&!r.faltan.length&&!r.sinAbrir,'No se completó el respaldo');
 await lote.validar();
 if(!depositos.has(deposito))depositos.set(deposito,new WeakMap());
 depositos.get(deposito).set(con,{...r.referencia});
 referencias.set(con,{...r.referencia});
 return r;
}
export async function recuperarOriginales(c,deposito,con,contexto,referencia=depositos.get(deposito)?.get(con)??referencias.get(con)){
 const previa=depositos.get(deposito)?.get(con)??referencias.get(con);
 if(previa)verificarReferencia(previa,referencia);
 const r=await recuperar({carpeta:c,drive:deposito,referencia,llaveDe:f=>f===con.llave.familia?con:null,
   comprobar:async origen=>{
     const lote=await leerCorte(origen,[],contexto.ajustes.turnos,[],[],contexto.ahora);
     consultar(incorporar([],lote),contexto);
     await lote.validar();
   }});
 exige(r?.sirve&&!r.incompleta,'Recuperación sin verificar');
 return r;
}
