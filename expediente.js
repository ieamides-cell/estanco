// Los índices, el registro, el diario y las hipótesis pertenecen a la misma transacción.
import {diarioFiscal} from './fiscal.js';
import {congelar,planesDe,compararHipotesis,porLocal} from './hipotesis.js';
import {unico,clave,exige,sumar} from './validacion.js';
import {vigentes} from './archivos.js';
const tipo=(ls,t)=>ls.filter(l=>l.tipo===t);
export function reconstruirFiscal(ls,filas,ahora=null){
 const fuentes=new Map(),soportes=new Map();
 for(const l of tipo(ls,'controlR15'))for(const s of l.datos.firmas){
   const [hash,clase]=s.split('|');
   unico(fuentes,hash,clase,'Un justificante tiene dos clasificaciones distintas');
 }
 for(const l of tipo(ls,'justificanteFiscal'))for(const x of l.datos.lineas)
   unico(soportes,l.origen+'|'+clave(x.linea),x,'Dos contenidos para la misma línea del justificante');
 return diarioFiscal(tipo(ls,'asientos').flatMap(l=>l.datos.registros),{fuentes,filas,soportes,lecturas:ls,ahora});
}
export function prepararDatos(ls,nuevas=[],ahora=null){
 for(const l of tipo(ls,'hipotesis')){
   const xs=congelar(l);
   if(nuevas.includes(l))l.datos.generadas=xs;
   else exige(l.datos.generadas,'Falta la versión conservada de la hipótesis');
 }
 const planes=planesDe(ls);
 const ultimo=vigentes(ls).get('libro');
 exige(ultimo?.datos.libro,'Falta el registro para validar la operación');
 const fiscal=reconstruirFiscal(ls,ultimo.datos.filas,ahora);
 return {planes,fiscal};
}
function deGM(planes,ls,ahora){
 const obs=[];
 for(const l of vigentes(ls).values()){
   if(l.tipo!=='ventas'||l.datos.dudosa||l.datos.fuera||l.cuando>ahora)continue;
   const d=l.datos;
   for(const p of planes.activas.values()){
     if(p.canal!=='maquina'||p.dia<d.desde||p.dia>d.hasta||p.dia>l.cuando.slice(0,10))continue;
     // Los días sin esa máquina no equivalen a venta cero. El cobro por tarjeta va por el banco.
     const k=Object.keys(d.por).find(c=>clave(c.split('|')[0])===clave(p.local)&&c.endsWith('|'+p.dia+'|efectivo'));
     if(k==null)continue;
     obs.push({local:p.local,dia:p.dia,consultada:l.cuando.slice(0,16),fuente:l.id,importe:d.por[k],
        completa:d.completo===true&&l.cuando.slice(0,10)>d.hasta});
   }
 }
 return obs;
}
export function vistaPlanes(ls,ahora,turnos=[],horario=[]){
 const planes=planesDe(ls,ahora),obs=deGM(planes,ls,ahora);
 for(const [dia,grupo] of Map.groupBy(turnos,t=>t.dia)){
   if(dia>ahora.slice(0,10)||grupo.some(t=>!Number.isSafeInteger(t.efectivo)))continue;
   const unica=grupo.find(t=>t.turno==='día'),xs=unica?[unica]:grupo;
   const importe=sumar(...xs.map(t=>t.efectivo+(t.tarjeta??0)-sumar(...(t.otros??[]).map(o=>o.importe))));
   if(importe<0)continue;
   const completa=!!unica||!!horario.length&&horario.every(h=>xs.some(x=>x.turno===h.nombre&&!(x.hastaParcial&&ahora.slice(0,16)<dia+'T'+h.cierra)));
   obs.push({local:'tienda',dia,consultada:ahora.slice(0,16),fuente:'cierre o caja del registro',importe,completa});
 }
 const filas=compararHipotesis(planes,obs);
 return {historial:planes.historial,filas,porDia:porLocal(filas)};
}
