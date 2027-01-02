// Segunda previsión dentro de la aplicación. Jamás modifica el registro.
// Se comparan jornadas completas del mismo día de la semana, por local.
// Los cobros de una máquina no se anticipan si no entra una recogida en la cuenta.
import { dia, sumarDias } from './dinero.js';

const semana=f=>new Date(f+'T12:00Z').getUTCDay();
const entero=Number.isSafeInteger;
const sumar=xs=>xs.reduce((a,b)=>a+b,0);
const metodos=['mediana','media','reciente'];
const nombres={mediana:'Valor central',media:'Media',reciente:'Más peso a lo reciente'};
const valida=f=>typeof f==='string' && /^\d{4}-\d\d-\d\d$/.test(f) && Number.isFinite(Date.parse(f)) &&
 new Date(f+'T12:00Z').toISOString().slice(0,10)===f;

export function alternativas(serie,fecha,limite=fecha){
 if(!valida(fecha)||!valida(limite)||limite>fecha||!(serie instanceof Map))return null;
 const dias=[];
 const f0=sumarDias(limite,-56);
 for(const [f,n] of serie){
   if(!valida(f)||f>=limite||f<f0||semana(f)!==semana(fecha)||!entero(n)||n<0)continue;
   dias.push({dia:f,importe:n});
 }
 dias.sort((a,b)=>b.dia.localeCompare(a.dia));
 const base=dias.slice(0,4);
 if(base.length!==4)return {dias:base,faltan:4-base.length};
 const a=base.map(x=>x.importe),orden=[...a].sort((a,b)=>a-b);
 const reciente=sumar(a.map((x,i)=>x*(4-i)));
 if(!entero(sumar(a))||!entero(reciente))return null;
 return {dias:base,mediana:Math.round((orden[1]+orden[2])/2),media:Math.round(sumar(a)/4),
   reciente:Math.round(reciente/10),poco:orden[0]};
}

// La reconstrucción usa solo ventas de fechas anteriores a cada día. Primero se
// escoge un método. Las últimas fechas se reservan para medir el error aparte.
export function contrastarMetodos(serie,hoy){
 if(!valida(hoy)||!(serie instanceof Map))return null;
 const ensayos=[];
 for(let f=sumarDias(hoy,-56); f<hoy; f=sumarDias(f,1)){
    const n=serie.get(f);if(!entero(n)||n<0)continue;
    const c=alternativas(serie,f);
    if(!c||c.faltan)continue;
    ensayos.push({dia:f,real:n,...c});
 }
 if(ensayos.length<6)return {dias:ensayos.length,faltan:6-ensayos.length};
 const n=Math.max(2,Math.floor(ensayos.length/3));
 const prueba=ensayos.slice(-n),entrena=ensayos.slice(0,-n);
 const error=(items,k)=>sumar(items.map(x=>Math.abs(x.real-x[k])));
 const metodo=[...metodos].sort((a,b)=>error(entrena,a)-error(entrena,b))[0];
 const fallo=error(prueba,metodo);
 if(!entero(fallo))return null;
 return {metodo,nombre:nombres[metodo],dias:ensayos.length,ajuste:entrena.length,prueba:n,
  error:Math.round(fallo/n),porDebajo:prueba.filter(x=>x.real<x.poco).length};
}

export function compararVentas({series,excluir=()=>false,hoy,r}){
 if(!valida(hoy)||!(series instanceof Map)||!r||r.incompleta?.length||!entero(r.normal)||!entero(r.poco))return null;
 const previstos=new Map(),elegido=new Map(),filas=[],faltan=[];
 for(const l of r.lineas.filter(x=>x.grupo==='espera')){
   if(!l.partes?.length || ['normal','poco'].some(k=>sumar(l.partes.map(x=>x[k]))!==l[k]))return null;
   for(const p of l.partes){
     if(p.dia<=hoy || !valida(p.dia) || p.dia>=r.pago)continue;
     const local=l.extra?p.maquina:'tienda';
     if(!local||!entero(p.normal)||!entero(p.poco)||p.normal<0||p.poco<0)return null;
     const id=JSON.stringify([local,p.dia]);
     if(!previstos.has(id))previstos.set(id,{local,dia:p.dia,normal:0,poco:0});
     const v=previstos.get(id);v.normal+=p.normal;v.poco+=p.poco;
   }
 }
 for(const v of previstos.values()){
   const {local,dia:f}=v;
   if(excluir(local,f)){faltan.push({...v,motivo:'Horario o día especial'});continue;}
   const ventas=series.get(local);
   if(!ventas){faltan.push({...v,motivo:'Sin historial cerrado'});continue;}
   if(!elegido.has(local))elegido.set(local,contrastarMetodos(ventas,hoy));
   const ctrl=elegido.get(local),alt=alternativas(ventas,f,hoy);
   if(!alt||alt.faltan||!ctrl?.metodo){
     faltan.push({...v,motivo:!alt||alt.faltan?'Faltan días comparables':'Pocos días para medir el error'});continue;
   }
   filas.push({local,dia:f,anterior:v,normal:alt[ctrl.metodo],poco:alt.poco,dias:alt.dias});
 }
 if(!previstos.size)return null;
 const margen={};
 for(const k of ['normal','poco']){
   const variacion=sumar(filas.map(x=>x[k]-x.anterior[k]));
   if(!entero(variacion)||!entero(variacion-r[k]))return null;
   margen[k]={variacion,saldo:variacion-r[k]};
 }
 return {filas,faltan,margen,metodos:[...elegido].filter(([local,m])=>m?.metodo&&filas.some(x=>x.local===local)).map(([local,m])=>({local,...m}))};
}

