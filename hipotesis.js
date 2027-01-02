// Hipótesis inmutables de la aplicación. Una versión nueva conserva las anteriores.
// La semana usa domingo=0. Los ajustes de calendario se expresan en puntos básicos.
import {exige, fecha, instante, entero, ref, clave, listaDe, unico, canon, sumar} from './validacion.js';
import {sumarDias} from './dinero.js';
const llave=(local,f)=>clave(local)+'|'+fecha(f);
const diaSemana=f=>new Date(f+'T12:00Z').getUTCDay();
const ajustar=(n,factor)=>{entero(n);entero(factor);exige(factor<=50000,'Ajuste de calendario fuera del intervalo admitido');return Math.round(entero(n*factor)/10000)};
const desdeMedias=(muestras,dia,antes)=>{
 const xs=[...muestras].filter(([d])=>d<antes&&d>=sumarDias(antes,-56)&&diaSemana(d)===diaSemana(dia)).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,4);
 exige(xs.length===4,'Faltan cuatro jornadas comparables comprobadas para este día');
 return {normal:Math.round(sumar(...xs.map(x=>x[1]))/4),poco:Math.min(...xs.map(x=>x[1])),dias:xs.map(x=>x[0])};
};
// Optional, for R3 only. Old frozen plans reproduce exactly without new fields.
function comprobarEvidencia(xs,hecha){
 if(xs===undefined)return;
 exige(Array.isArray(xs)&&xs.length===7,'Falta la evidencia semanal del patrón');
 for(const [i,x] of xs.entries()){
   exige(x&&typeof x==='object'&&Object.keys(x).sort().join(',')==='dias,errorPB,metodo','Evidencia de previsión no reconocida');
   ref(x.metodo);exige(Array.isArray(x.dias)&&x.dias.length<=4&&new Set(x.dias).size===x.dias.length,'Muestra de previsión incorrecta');
   for(const d of x.dias)exige(fecha(d)<hecha.slice(0,10)&&diaSemana(d)===i,'Comparable posterior o de otro día semanal');
   if(x.errorPB!==null)entero(x.errorPB);
 }
}
const evidencia=(x,cerrado)=>x===undefined||cerrado?undefined:{...x,n:x.dias.length,pocaFiabilidad:x.dias.length<4||x.errorPB===null||x.errorPB>=3000};
export function generarHipotesis(s){
 const serie=clave(s.serie),version=entero(s.version,1),hecha=instante(s.hecha),desde=fecha(s.desde),hasta=fecha(s.hasta);
 exige(desde>=hecha.slice(0,10)&&hasta>=desde&&hasta<=sumarDias(desde,89),'La versión debe cubrir de uno a noventa días sin rehacer días pasados');
 exige(s.metodo==='patron'||s.metodo==='comparables','Método de previsión no admitido');
 const ajustes=new Map(),locales=new Map(),calendario=ref(s.calendario?.version),filas=[];
 for(const a of listaDe(s.locales)){
   const k=clave(a.local);
   exige(!locales.has(k),'Establecimiento repetido en una versión');
   exige((k==='TIENDA')===(a.canal==='tienda')&&['tienda','maquina'].includes(a.canal),'Identifica la tienda y cada máquina por separado');
   locales.set(k,a);
 }
 for(const d of s.calendario.dias??[]){
   const k=llave(d.local,d.dia);
   exige(locales.has(clave(d.local))&&d.dia>=desde&&d.dia<=hasta&&!ajustes.has(k),'Excepción de calendario repetida o fuera de su intervalo');
   exige(typeof d.cerrado==='boolean'&&(d.cerrado?d.factor===0:d.factor>0),'El calendario debe indicar si se abre y con qué factor');
   entero(d.factor);ref(d.motivo);ajustes.set(k,d);
 }
 for(const a of locales.values()){
   const m=new Map(),cerrados=new Set(a.cerrados??[]);
   for(const i of cerrados)exige(entero(i)<=6,'Día semanal incorrecto');
   if(s.metodo==='patron'){
     exige(Array.isArray(a.semana)&&a.semana.length===7,'Revisa el patrón semanal');
     for(const n of a.semana)if(n!==null)entero(n);
     if(a.semanaPoco){
       exige(Array.isArray(a.semanaPoco)&&a.semanaPoco.length===7,'Falta el escenario de venta baja');
       for(let i=0;i<7;i++)exige(entero(a.semanaPoco[i])<=a.semana[i],'El escenario de venta baja supera al normal');
     }else exige(entero(a.prudencia)<=10000,'Revisa la prudencia del patrón');
     comprobarEvidencia(a.evidenciaPatron,hecha);
     if(a.turnosPatron!==undefined){
       exige(a.canal==='tienda'&&Array.isArray(a.turnosPatron)&&a.turnosPatron.length===2,'El reparto solo corresponde a los dos turnos de tienda');
       const nombres=new Set();
       for(const t of a.turnosPatron){
         exige(['mañana','tarde'].includes(t.turno)&&!nombres.has(t.turno),'Turno de previsión repetido o desconocido');nombres.add(t.turno);
         exige(Array.isArray(t.normal)&&t.normal.length===7&&Array.isArray(t.poco)&&t.poco.length===7,'Falta el patrón semanal del turno');
         for(let i=0;i<7;i++)exige(entero(t.poco[i])<=entero(t.normal[i]),'El escenario bajo del turno supera al normal');
         comprobarEvidencia(t.evidenciaPatron,hecha);
         if(t.cajaNormal!==undefined||t.cajaPoco!==undefined){
           exige(Array.isArray(t.cajaNormal)&&t.cajaNormal.length===7&&Array.isArray(t.cajaPoco)&&t.cajaPoco.length===7,'Falta el patrón de caja del turno');
           for(let i=0;i<7;i++)exige(entero(t.cajaPoco[i])<=entero(t.cajaNormal[i])&&t.cajaNormal[i]<=t.normal[i]&&t.cajaPoco[i]<=t.poco[i],'El efectivo previsto no puede superar a la venta del turno');
         }
       }
       exige(a.semanaPoco&&a.semana.every((n,i)=>n===sumar(...a.turnosPatron.map(t=>t.normal[i]))&&a.semanaPoco[i]===sumar(...a.turnosPatron.map(t=>t.poco[i]))),'Los turnos no suman el patrón diario');
     }
   }else{
     exige(a.turnosPatron===undefined,'El reparto semanal exige método patrón');
     for(const x of listaDe(a.muestras)){
       const f=fecha(x.dia);
       exige(f<hecha.slice(0,10)&&!m.has(f),'Muestra repetida o posterior al pronóstico');
       if(x.completa===true&&x.comparable===true&&x.rotura===false)m.set(f,entero(x.importe));
     }
   }
   for(let dia=desde;dia<=hasta;dia=sumarDias(dia,1)){
     const i=diaSemana(dia),regla=ajustes.get(llave(a.local,dia));
     const cerrado=regla?.cerrado??cerrados.has(i),factor=regla?.factor??(cerrado?0:10000);
     let normal=0,poco=0,comparables=[];
     if(!cerrado){
       if(s.metodo==='patron'){
         exige(a.semana[i]!==null,'Falta la base del establecimiento para un día de apertura');
         normal=ajustar(a.semana[i],factor);
         poco=a.semanaPoco?ajustar(a.semanaPoco[i],factor):ajustar(normal,a.prudencia);
       }else{
         const m4=desdeMedias(m,dia,hecha.slice(0,10));
         normal=ajustar(m4.normal,factor);poco=ajustar(m4.poco,factor);comparables=m4.dias;
       }
     }
     const ev=evidencia(a.evidenciaPatron?.[i],cerrado);
     const turnos=a.turnosPatron?.map(t=>{const e=evidencia(t.evidenciaPatron?.[i],cerrado);return {turno:t.turno,normal:cerrado?0:ajustar(t.normal[i],factor),poco:cerrado?0:ajustar(t.poco[i],factor),...(t.cajaNormal?{cajaNormal:cerrado?0:ajustar(t.cajaNormal[i],factor),cajaPoco:cerrado?0:ajustar(t.cajaPoco[i],factor)}:{}),...(e?{evidencia:e}:{})}});
     if(ev)comparables=ev.dias;
     else if(turnos?.some(t=>t.evidencia))comparables=[...new Set(turnos.flatMap(t=>t.evidencia?.dias??[]))].sort().reverse();
     if(turnos){normal=sumar(...turnos.map(t=>t.normal));poco=sumar(...turnos.map(t=>t.poco));}
     filas.push({serie,version,hecha,metodo:s.metodo,local:a.local,canal:a.canal,dia,calendario,
       motivo:regla?.motivo??(cerrado?'Cierre semanal':ev?.metodo??(turnos?.some(t=>t.evidencia)?'Patrón por turnos':'Semana habitual')),cerrado,factor,comparables,normal,poco,origen:'propia',...(ev?{evidencia:ev}:{}),...(turnos?{turnos}: {})});
   }
 }
 return {serie,version,hecha,calendario,filas};
}
export function congelar(l){
 const hechas=listaDe(l.datos.registros).map(generarHipotesis);
 if(l.datos.generadas)exige(canon(l.datos.generadas)===canon(hechas),'La versión guardada no coincide con su regla y su calendario');
 return hechas;
}
export function planesDe(lecturas,hasta='9999-12-31T23:59'){
 const versiones=new Map(),historial=[],ultimas=new Map(),activas=new Map();
 for(const l of lecturas.filter(l=>l.tipo==='hipotesis')){
   const xs=l.datos.generadas??congelar(l);
   for(const [i,p] of xs.entries()){
     const k=p.serie+'|'+p.version;
     if(unico(versiones,k,l.datos.registros[i],'Una versión de la previsión tiene dos contenidos'))historial.push(p);
   }
 }
 historial.sort((a,b)=>a.serie.localeCompare(b.serie)||a.version-b.version);
 for(const p of historial){
   const ant=ultimas.get(p.serie);
   exige(p.version===(ant?.version??0)+1&&(!ant||p.hecha>=ant.hecha),'Falta una versión de la previsión o se ha alterado su orden');
   ultimas.set(p.serie,p);
   if(p.hecha>hasta)continue;
   for(const f of p.filas){
     const k=llave(f.local,f.dia),previa=activas.get(k);
     exige(!previa||previa.serie===f.serie,'Dos planes distintos cubren el mismo día y establecimiento');
     activas.set(k,{...f,previa:previa?{version:previa.version,normal:previa.normal,poco:previa.poco,calendario:previa.calendario}:null});
   }
 }
 return {historial,activas};
}
// Una venta completa es una sustitución. La caja y las huchas se calculan separadamente.
// Un parcial conserva solo el resto previsto y una ausencia nunca equivale a venta cero.
export function compararHipotesis(planes,observadas=[]){
 const reales=new Map();
 for(const x of observadas){
   instante(x.consultada);ref(x.fuente);entero(x.importe);
   exige(typeof x.completa==='boolean'&&x.consultada.slice(0,10)>=fecha(x.dia),'Observación de venta incorrecta');
   const k=llave(x.local,x.dia),ant=reales.get(k);
   if(ant){
     if(ant.completa&&x.completa)exige(ant.importe===x.importe,'Dos ventas de cierre incompatibles para el mismo día y establecimiento');
     if(!ant.completa&&!x.completa&&ant.consultada===x.consultada)exige(ant.importe===x.importe,'Dos parciales incompatibles de la misma hora');
     if(ant.completa&&!x.completa||ant.completa===x.completa&&ant.consultada>=x.consultada)continue;
   }
   reales.set(k,x);
 }
 return [...planes.activas].map(([k,p])=>{
  const r=reales.get(k),real=r?.importe??null;
  const queda=n=>r?.completa?0:Math.max(0,n-(real??0));
  return {...p,real,fuente:r?.fuente??null,completa:!!r?.completa,
   restoNormal:queda(p.normal),restoPoco:queda(p.poco),
   estimadaNormal:sumar(real??0,queda(p.normal)),estimadaPoco:sumar(real??0,queda(p.poco))};
 }).sort((a,b)=>a.dia.localeCompare(b.dia)||a.local.localeCompare(b.local));
}
export function elegirPropia(filas,local,dia){
 const f=filas.get(llave(local,dia));
 if(!f)return null;
 // Tienda: saca.js ya quita los turnos vendidos. Máquinas: solo los días aún cobrables,
 // excluyendo la fecha de la foto de hucha y la de la recogida.
 const gm=f.canal==='maquina'&&f.real!==null;
 const normal=gm?f.estimadaNormal:f.normal,poco=gm?f.estimadaPoco:f.poco;
 return {dia,normal,poco,origen:'propia',hecha:f.hecha,version:f.version,calendario:f.calendario,
    estado:gm&&f.completa?'venta comprobada':'propia · v'+f.version,
    cerrado:!!f.cerrado&&!f.real,real:gm&&f.completa,...(f.turnos?{turnos:f.turnos}: {})};
}
export const porLocal=filas=>new Map(filas.map(f=>[llave(f.local,f.dia),f]));
