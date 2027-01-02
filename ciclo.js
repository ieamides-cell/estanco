// Análisis del mismo cálculo de saca. No crea ni cambia apuntes.
// signo: positivo mejora el margen, negativo lo reduce. Siempre en céntimos.
import { dia } from './dinero.js';

const entero=Number.isSafeInteger;
const suma=xs=>xs.reduce((a,b)=>a+b,0);
const flujos=['normal','poco'];
const identificador=p=>p.codigo||p.idPago||(typeof p.deExcel==='string' && p.deExcel.startsWith('#')?p.deExcel:null);
const sinDuplicados=xs=>new Set(xs.filter(p=>p.id).map(p=>p.id)).size===xs.filter(p=>p.id).length;

// La primera previsión completa de cada vencimiento se conserva en las mismas fotos cifradas
// del aparato. No llamarla «pedido» si no hay una previsión identificada en ese momento.
export function fotoCiclo(d,r,ventas={tienda:{},maquinas:{}}) {
  if(!d?.saca?.pago || !r || r.incompleta.length || d.revisarCorte || r.dudaMinuto || !d.ahora)return null;
  if(d.pagada && d.pagada>d.ahora)return null;
  const pendientes=r.lineas.filter(x=>x.grupo==='antes').map(l=>({id:l.idPago||null,texto:l.texto,importe:l.normal,dia:l.dia||null,reserva:!!l.reserva}));
  const pagados=(d.pagos??[]).filter(p=>p.pagado&&p.pagado<=d.ahora && p.con!=='aparte' && !p.variantes && entero(p.importe))
    .map(p=>({id:identificador(p),texto:p.texto,importe:p.importe,cuando:p.pagado}));
  const f={cuando:d.ahora,saca:d.saca.pago,corte:d.pagada||null,pendientes,pagados,ventas};
  const huchas=r.lineas.filter(x=>x.grupo==='hay'&&x.sitio==='maquina');
  if(huchas.length && huchas.every(x=>entero(x.normal)))f.huchas=suma(huchas.map(x=>x.normal));
  // La deuda puede figurar separada en una parte pagada y otra pendiente.
  // No sumar dos pagos con la misma referencia si el origen es ambiguo.
  if(!sinDuplicados(pagados) || !sinDuplicados(pendientes) || pagados.some(x=>x.importe<0))return null;
  for(const k of flujos){
    const t=(g,test)=>r.total(g,k,test);
    const v=f[k]={saldo:t('hay'),tienda:t('espera',l=>!l.extra),maquinas:t('espera',l=>!!l.extra),saca:t('pagar'),otros:t('antes'),margen:-r[k]};
    if(!valida(v,pendientes))return null;
  }
  return f;
}
function valida(v,pendientes) {
 return v && [v.saldo,v.tienda,v.maquinas,v.saca,v.otros,v.margen].every(entero) &&
  pendientes.every(p=>p&&entero(p.importe)&&p.importe>=0) && v.saldo+v.tienda+v.maquinas-v.saca-v.otros===v.margen &&
  suma(pendientes.map(p=>p.importe))===v.otros;
}
export function referenciaCiclo(inicio,hoy) {
 if(!hoy)return inicio;
 if(!inicio || inicio.saca!==hoy.saca || (inicio.corte||null)!==(hoy.corte||null) ||
   !flujos.every(k=>esFoto(inicio,k)))return hoy;
 // Ni reabrir, ni consultar ni simular deben mover el punto de comparación.
 return inicio;
}
// Cuenta del dinero disponible entre dos momentos. Solo se admiten movimientos
// identificados. Los importes de venta incluyen los cobros de terceros una vez.
// Los traslados internos, recogidas, facturas, existencias y reservas tienen efecto cero.
export function explicarDisponible({inicio,fin,filas}={}){
 if(!entero(inicio)||!entero(fin)||!Array.isArray(filas))return null;
 const tipos=new Map([
   ['tienda',1],['maquinas',1],['otrosCobros',1],
   ['pago',-1],['principal',-1],['personal',-1],['proveedor',-1],
   ['fuera',-1],['protegido',-1],['liberado',1],['devuelto',1],
   ['recogida',0],['interno',0],['reserva',0],['mercancia',0],['justificante',0],['enEspecie',0]
 ]);
 const ids=new Set(), aplicadas=[],informativas=[];
 let calculado=inicio,pagado=0;
 for(const f of filas){
   if(!f || typeof f.id!=='string' || !f.id.trim() || ids.has(f.id.trim()) || !tipos.has(f.tipo) ||
      !entero(f.importe) || f.importe<0)return null;
   ids.add(f.id.trim());
   const efecto=tipos.get(f.tipo)*f.importe;
   if(['pago','principal','personal','proveedor'].includes(f.tipo))pagado+=f.importe;
   (tipos.get(f.tipo)===0?informativas:aplicadas).push({...f,efecto});
   calculado+=efecto;
   if(!entero(calculado)||!entero(pagado))return null;
 }
 const falta=fin-calculado;
 return entero(falta)?{inicio,fin,aplicadas,informativas,pagado,calculado,sinExplicar:falta}:null;
}

function pagosDelCiclo(z){
 if(!z.corte || z.corte>z.cuando || !z.corte.includes('T') || !sinDuplicados(z.pagados))return null;
 const filas=z.pagados.filter(x=>x.cuando>z.corte && x.cuando<=z.cuando);
 if(!filas.every(x=>entero(x.importe)&&x.importe>0))return null;
 return {desde:z.corte,filas,total:suma(filas.map(x=>x.importe))};
}
function esFoto(f,k) {
 return !!f && typeof f.cuando==='string' && typeof f.saca==='string' &&
    Array.isArray(f.pendientes) && Array.isArray(f.pagados) &&
    f.pagados.every(x=>x && entero(x.importe) && x.importe>=0 && typeof x.cuando==='string' && x.cuando<=f.cuando) &&
    valida(f[k],f.pendientes);
}

function hechos(a,z) {
 // Un pago de fecha anterior incorporado tarde se informa por separado. Una misma
 // referencia con otro importe o fecha nunca se interpreta como una segunda salida.
 const anteriores=new Map(a.pagados.filter(p=>p.id).map(p=>[p.id,p]));
 const firma=p=>JSON.stringify([p.texto,p.cuando,p.importe]);
 const otros=new Map();
 for(const p of a.pagados)if(!p.id)otros.set(firma(p),(otros.get(firma(p))||0)+1);
 const pagos=[],previos=[],modificados=[];
 for(const p of z.pagados){
   if(p.id && anteriores.has(p.id)){
     const q=anteriores.get(p.id);
     if(q.importe!==p.importe||q.cuando!==p.cuando)modificados.push(p);
     anteriores.delete(p.id);continue;
   }
   if(!p.id && otros.get(firma(p))>0){otros.set(firma(p),otros.get(firma(p))-1);continue;}
   if(p.cuando>a.cuando)pagos.push(p);
   else if(!z.corte || p.cuando>z.corte)previos.push(p);
 }
 const faltan=[...anteriores.values()].filter(p=>!z.corte||p.cuando>z.corte);
 return {pagos,previos,modificados,faltan};
}
function porOrigen(a,z,k){
 const diff=[];
 const va=a.ventas?.[k]||{}, vz=z.ventas?.[k]||{};
 for(const [f,v] of Object.entries(vz)){
  if(f<dia(a.cuando)||f>=dia(z.cuando)||!entero(v))continue;
  if(Object.hasOwn(va,f)&&!entero(va[f]))continue;
  diff.push({dia:f,importe:v-(va[f]??0)});
 }
 return {importe:suma(diff.map(x=>x.importe)),dias:diff};
}

// Descomposición estricta. Explicar una obligación en conjunto con su pago evita que
// una cuota prevista parezca otro gasto al pasar de pendiente a pagada.
export function compararCiclo(a,z,k='normal'){
 if(!flujos.includes(k) || !esFoto(a,k) || !esFoto(z,k) || a.saca!==z.saca ||
   a.cuando>z.cuando || (a.corte||null)!==(z.corte||null) || !sinDuplicados(a.pagados) || !sinDuplicados(z.pagados))return null;
 const inicial=a[k],final=z[k], {pagos,previos,modificados,faltan}=hechos(a,z);
 const agrupados=[], neutros=[], cambios=[];
 const usados=new Set();
 const seguras=!modificados.length&&!faltan.length&&sinDuplicados(pagos)&&sinDuplicados(a.pendientes)&&sinDuplicados(z.pendientes);
 const fila=(tipo,texto,importe,mas={})=>{if(importe!==0)cambios.push({tipo,texto,importe,...mas})};
 const tienda=porOrigen(a,z,'tienda'), maquinas=porOrigen(a,z,'maquinas');
 for(const [cat,nombre,real] of [['tienda','Tienda',tienda],['maquinas','Máquinas',maquinas]]){
    const resto=final[cat]-inicial[cat];
    fila(cat,nombre+' y previsión restante',real.importe+resto,{real:real.importe,dias:real.dias,resto});
 }
 fila('saca','Importe de la saca',inicial.saca-final.saca);
 // Si se repite una referencia no se enlaza nada por importe ni por parecido del texto.
 const seguros=(xs,id)=>seguras && id?xs.find(x=>x.id===id):null;
 for(const p of a.pendientes){
   const q=seguros(z.pendientes,p.id), pago=seguros(pagos,p.id);
   // Vinculación de un desglose explícito. Requiere el código exacto de la
   // obligación y que todas sus partes se reconcilien con el saldo pendiente.
   const partes=(seguras&&p.id?.startsWith('#')&&!pago)?pagos.filter(x=>{
     const m=x.id?.match(/^#PARTE-(.+)-(\d+)$/);
     return m && '#'+m[1]===p.id && !a.pendientes.some(l=>l.id===x.id) && !usados.has(x);
   }):[];
   const porciones=partes.length && suma(partes.map(x=>x.importe))+(q?.importe??0)===p.importe?partes:[];
   const pagadas=pago?[pago]:porciones;
   if(!q&&!pagadas.length){agrupados.push(p.importe);continue}
   if(q)usados.add(q);for(const x of pagadas)usados.add(x);
   const salida=suma(pagadas.map(x=>x.importe)),dif=p.importe-(q?.importe??0)-salida;
   if(dif===0&&pagadas.length)neutros.push({texto:p.texto,importe:salida,resta:q?.importe??0});
   else fila('pago',p.texto,dif,{nota:pagadas.length?'Pagado y pendiente frente a lo previsto':'Cambio del pendiente'});
 }
 for(const q of z.pendientes)if(!usados.has(q)){
   if(!q.id||!seguras)agrupados.push(-q.importe);
   else fila('nuevo',q.texto,-q.importe,{nota:q.reserva?'Nueva reserva, aún sin pagar':'Nuevo pendiente'});
 }
 for(const q of pagos)if(!usados.has(q)){
   if(!q.id||!seguras)agrupados.push(-q.importe);
   else fila('pagado',q.texto,-q.importe,{nota:'Pagado sin previsión vinculada'});
 }
 fila('sinVinculo','Otros pagos y reservas',suma(agrupados),{nota:'Sin referencia común suficiente para enlazarlos'});
 const pagado=suma(pagos.map(p=>p.importe));
 // No llamar gasto al resto: puede incluir efectivo ya descontado en la Z, desfases de
 // terminales, aperturas, ingresos, variaciones del cambio o días parciales.
 const saldo=explicarDisponible({inicio:inicial.saldo,fin:final.saldo,filas:[
    {tipo:'tienda',id:'mostrador',importe:tienda.importe},
    {tipo:'maquinas',id:'gm',importe:maquinas.importe},
    ...pagos.map((p,i)=>({tipo:'pago',id:'p'+i,importe:p.importe}))
 ]});
 if(!saldo)return null;
 const sinExplicar=saldo.sinExplicar;
 fila('revisar','Variación de saldo por conciliar',sinExplicar,{nota:'Revisar cajas, bancos, cobros, cambios y días parciales'});
 const delta=final.margen-inicial.margen;
 if(!entero(delta) || cambios.some(x=>!entero(x.importe)) || suma(cambios.map(x=>x.importe))!==delta)return null;
 cambios.sort((a,b)=>Math.abs(b.importe)-Math.abs(a.importe));
 return {desde:a.cuando,hasta:z.cuando,origen:a.origen||'primera',corte:z.corte,saca:z.saca,k,
   inicial,final,delta,pagado,pagos,neutros,pendientes:z.pendientes,cambios,sinExplicar,tienda,maquinas,seguras,
   saldo,huchas:z.huchas,periodo:pagosDelCiclo(z),previos,modificados,faltan,sinVinculo:agrupados.length>0};
}
