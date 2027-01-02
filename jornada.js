// Resumen solo de lectura. Ningún total se usa para asentar un movimiento.
import { vigentes } from './archivos.js';
import { diasRepartidos, reparto } from './libro.js';
import { dia } from './dinero.js';
import { existenciasDe, residualDe, comprobarDia } from './inventario.js';
import { ventasTienda, ventasMaquinas, claveAparte } from './prevision.js';
import { dato, festivo } from './mano.js';
import { compararVentas, contrastarMetodos, alternativas } from './ritmo.js';
import { calendario } from './calendario.js';

// El calendario por sí solo no prueba una compra. Se conserva la primera
// previsión completa hecha con un único pedido del día y la entrega prevista.
// No se convierte el importe del pedido en deuda de ese mismo vencimiento.
export function conPedido(foto,lecturas){
 if(!foto)return null;
 const hoy=dia(foto.cuando);
 if(!foto.saca||foto.saca<=hoy)return foto;
 const docs=[...vigentes(lecturas).values()].filter(l=>l.tipo==='pedido' && l.datos.productos>0 &&
    dia(l.cuando)===hoy && l.cuando.slice(0,16)<=foto.cuando.slice(0,16));
 if(docs.length!==1)return foto;
 const dias=calendario(lecturas).dias;
 const citas=dias.filter(x=>['pedido','entrega'].includes(x.clase) && x.dia>=hoy && x.dia<=foto.saca);
 if(citas.length!==2||!citas.some(x=>x.dia===hoy&&x.clase==='pedido') ||
    !citas.some(x=>x.dia===foto.saca&&x.clase==='entrega'))return foto;
 return {...foto,origen:'diaPedido',horaDoc:docs[0].cuando};
}
import { sumarDias } from './dinero.js';
import { cotejarRecibos, cotejarEntrega } from './soportes.js';
import { cotejarJornada,fondosDeJornada } from './origen.js';

function documentacion(lecturas,todas,fecha,turnos){
 const fichas=cotejarRecibos(lecturas).filter(x=>!fecha||x.operacion>=fecha||x.limite>=fecha||x.descarga>=fecha);
 const entregas=cotejarEntrega(todas).filter(x=>!fecha||x.dia===fecha||!x.dia);
 const stock=comprobarDia(lecturas,todas,fecha,entregas,turnos);
 const ajustes=todas.some(l=>l.tipo==='ajustesStock'&&l.datos.xs.some(x=>x[0]===fecha));
 const gm=todas.filter(l=>l.tipo==='ventas' && !l.datos.completo && l.datos.desde===l.datos.hasta &&
  l.datos.desde>fecha && dia(l.cuando)===l.datos.desde).sort((a,b)=>b.cuando.localeCompare(a.cuando))[0];
 if(!fichas.length&&!entregas.length&&!ajustes&&!gm&&!stock)return null;
 const just=fichas.filter(x=>x.estado==='justificado');
 return {fichas:fichas.length,justificados:just.length,coincidencias:just.filter(x=>x.posible!=null).length,
   pendientes:fichas.filter(x=>x.estado==='pendiente').map(x=>({limite:x.limite,importe:x.importe})).sort((a,b)=>a.limite.localeCompare(b.limite)),
   conflictos:fichas.filter(x=>x.estado==='revisar').length,entregas:entregas.map(({dia,bien,importe,estado})=>({dia,bien,importe,estado})),
   stock,ajustes,parcial:gm?{operaciones:gm.datos.operaciones,fecha:gm.datos.desde}:null};
}

// Para explicar un cambio se aceptan días ya terminados. Una descarga de hoy
// no acredita por sí sola el cierre y una recogida no es una segunda venta.
export function diasDelCiclo(lecturas,d) {
 const hoy=dia(d.ahora),desde=d.pagada?dia(d.pagada):sumarDias(hoy,-65);
 const sirve=f=>f>=desde&&f<hoy;
 const tienda=Object.fromEntries([...ventasTienda(lecturas,d.ajustes).bien].filter(([f])=>sirve(f)));
 const porMaquina=Object.values(ventasMaquinas(lecturas)), dias=new Map();
 for(const xs of porMaquina)for(const [f,i] of xs)if(sirve(f))dias.set(f,(dias.get(f)??0)+i);
 return {tienda,maquinas:Object.fromEntries(dias)};
}

// Calcular una segunda previsión únicamente para los días completos que la
// cuenta ya considera cobrables. Los festivos, cierres especiales y días excluidos
// del establecimiento se quedan fuera del histórico y de la propuesta.
export function seriesDe(lecturas,d,v=new Map()){
 const hoy=dia(d.ahora),tienda=ventasTienda(lecturas,d.ajustes),gm=ventasMaquinas(lecturas);
 const excluir=(local,f)=>{
    if(v.has(claveAparte(local,f)) && v.get(claveAparte(local,f)).distintos?.some(x=>x.datos))return true;
    if(v.get('fiesta|'+f)?.distintos?.length>1)return true;
    if(local==='tienda' && (['12-24','12-31'].includes(f.slice(5)) ||
       (d.ajustes.cerrado??[]).includes(new Date(f+'T12:00Z').getUTCDay())))return true;
    if(festivo(f,v))return true;
    return !!dato(v,'prev|'+local+'|'+f)?.cerrado;
 };
 const series=new Map();
 for(const [local,xs] of [['tienda',tienda.bien],...Object.entries(gm)]){
   series.set(local,new Map([...xs].filter(([f])=>f<hoy&&!excluir(local,f))));
 }
 return {series,hoy,excluir};
}
export function analisisDe(lecturas,d,r,v=new Map()){
 if(!d?.saca||!Array.isArray(d.ajustes?.turnos)||r.incompleta?.length)return null;
 return compararVentas({...seriesDe(lecturas,d,v),r});
}

const suma=xs=>xs.length && xs.every(Number.isSafeInteger) ? xs.reduce((a,b)=>a+b,0) : null;
export { fondosDeJornada } from './origen.js';

// Análisis independiente de los saldos. Aunque aún no se sepa cuánto queda para la
// saca, se pueden estimar los días completos de tienda hasta ese vencimiento.
export function avanceTienda({series,hoy,excluir=()=>false},pago){
 const xs=series.get('tienda');
 if(!xs?.size||!/^\d{4}-\d\d-\d\d$/.test(pago)||pago<=hoy||!Number.isFinite(Date.parse(pago))||new Date(pago+'T12:00Z').toISOString().slice(0,10)!==pago)return null;
 const control=contrastarMetodos(xs,hoy);
 if(!control?.metodo)return null;
 const filas=[];
 for(let f=sumarDias(hoy,1),i=0;f<pago&&i<90;f=sumarDias(f,1),i++){
   if(excluir('tienda',f))continue;
   const a=alternativas(xs,f,hoy);if(!a||a.faltan)continue;
   filas.push({dia:f,normal:a[control.metodo],poco:a.poco});
 }
 return filas.length?{filas,control,pago}:null;
}

export function ultimaJornada(lecturas,pagada=null,turnos=[]) {
  const todas=[...vigentes(lecturas).values()];
  const fecha=diasRepartidos(lecturas)[0];
  const existencias={...existenciasDe(todas),residual:residualDe(lecturas,pagada),documentos:documentacion(lecturas,todas,fecha,turnos)};
  if(!fecha && !existencias.stock && !existencias.maquinas && !existencias.residual)return null;
  if(!fecha)return {...existencias,fecha:null,pendiente:true};
  const v=reparto(lecturas,fecha);
  const cierres=todas.filter(l=>l.tipo==='cierre'&&dia(l.datos.desde)===fecha).map(l=>l.datos).sort((a,b)=>a.desde.localeCompare(b.desde));
  const solapados=cierres.some((c,i)=>i>0&&c.desde<cierres[i-1].hasta);
  const caja=solapados?null:suma(cierres.map(c=>c.efectivo));
  const salidas=cierres.flatMap(c=>c.otros??[]).map(o=>o.importe);
  const gm=todas.find(l=>l.tipo==='ventas' && l.datos.desde===fecha && l.datos.hasta===fecha);
  const detalle=gm?Object.entries(gm.datos.por).filter(([k])=>k.split('|')[1]===fecha):[];
  const separado=Number.isSafeInteger(v?.total)&&Number.isSafeInteger(v?.por.terceros)&&!v.raras.length;
  const tienda=separado?v.total-v.por.terceros:null;
  const prods=todas.find(x=>x.tipo==='productos'&&x.datos.desde===fecha&&x.datos.hasta===fecha)?.datos.lineas;
  const controlTickets=solapados?null:cotejarJornada(cierres,todas,v?.aMedias?null:v?.total,v?.aMedias?null:prods);
  const detalleFondos=fondosDeJornada(cierres,todas);
  const estado=solapados?'Cierres solapados':controlTickets?.ok===false||detalleFondos?.revisar?'Revisar el diario':!separado?'Por clasificar':v.aMedias?'Venta parcial':caja==null?'Falta el cierre':v.dif!==0?'Revisar el cierre':'Cuadra con la Z';
  return {fecha,tienda,terceros:v?.por.terceros??null,caja,estado,...existencias,
    detalleFondos,controlTickets,
    pendientes:estado!=='Cuadra con la Z',efectivo:caja,tarjetas:solapados?null:suma(cierres.map(c=>c.tarjeta)),
    fondos:salidas.length?suma(salidas):caja!=null?0:null, total:v?.total??null,
    gm:suma(detalle.map(([,x])=>x))??(gm?.datos.completo&&dia(gm.cuando)>fecha&&gm.datos.operaciones===0?0:null),
    gmCompleto:!!gm?.datos.completo && dia(gm.cuando)>fecha,operaciones:gm?.datos.operaciones??null,ultimaZ:cierres.at(-1)?.hasta};
}
