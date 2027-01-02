// Existencias en céntimos. Una fotografía de mercancía nunca es un cobro ni un pago.
import { fotosDeCorte, parada } from './corte.js';
import { dia, sumarDias } from './dinero.js';

const entero=Number.isSafeInteger;
function suma(xs) {
  if (!xs.length || !xs.every(entero))return null;
  const total=xs.reduce((a,b)=>a+b,0);
  return entero(total)?total:null;
}
export function tiendaDe(foto) {
  if(!foto)return null;
  const x=foto.datos, t=x.tienda;
  return {fecha:foto.cuando,uds:x.totalUd??null,refs:x.productos,negativas:x.negativas??[],
    valor:t?.conocido??null,tabaco:t?t.tabaco:x.de==='tabaco'?x.valor:null,
    sinPrecio:t?.sinPrecio??[],pendiente:!t || !entero(t.conocido)};
}
const nombre=s=>String(s??'').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('es-ES');
function porProducto(doc,lista) {
  const precios=new Map();
  for(const [ref,p] of lista?.datos.tienda?.tarifas??[]){
    if(precios.has(ref) || !entero(p) || p<=0) precios.set(ref,null);
    else precios.set(ref,p);
  }
  const ps=doc.datos.ps;
  if(!Array.isArray(ps) || !ps.every(x=>entero(x[1])&&entero(x[2])) ||
    (ps.length?suma(ps.map(x=>x[1]*x[2])):0)!==doc.datos.total)return null;
  const pares=ps.filter(x=>x[1]!==0),completo=pares.every(x=>entero(precios.get(x[3])));
  return {uds:ps.length?suma(ps.map(x=>x[1])):0,venta:doc.datos.total,
    tienda:completo ? (pares.length?suma(pares.map(x=>x[1]*precios.get(x[3]))):0) : null};
}

// «Valor» da el stock a PVP de tienda. «Stock actual» usa el de la máquina.
// Solo se cotejan los dos cuando coinciden el día, la máquina y todas las referencias.
export function maquinasDe(foto,lista,docs=[]) {
  if(!foto)return null;
  const {dentro=[],huchas=[],stockComprobado}=foto.datos, fechas=new Set();
  const activas=[], paradas=[], dudas=[];
  if(!stockComprobado || dentro.length!==huchas.length || !dentro.length)dudas.push('Falta verificar el informe de valor.');
  if(new Set(dentro.map(x=>nombre(x.maquina))).size!==dentro.length)dudas.push('Se repite una máquina en el informe.');
  for(const m of dentro){
    const t=huchas.find(h=>h.maquina===m.maquina)?.cuando??foto.cuando;
    const dato={nombre:m.maquina,valor:m.stock,fecha:t};
    if(parada(m)){paradas.push(dato);continue;}
    if(!entero(m.tubos) || m.tubos<0 || !entero(m.stock))dudas.push('Falta verificar el estado o el valor de una máquina.');
    fechas.add(t);
    const candidatos=docs.filter(x=>x.tipo==='existencias' && x.datos.dia===dia(t) && nombre(x.datos.maquina)===nombre(m.maquina));
    const detalle=candidatos.length===1 && lista && dia(lista.cuando)===dia(t) ? porProducto(candidatos[0],lista) : null;
    if(detalle && detalle.tienda!=null && detalle.tienda===m.stock)Object.assign(dato,{uds:detalle.uds,venta:detalle.venta,cotejado:true});
    else if(detalle && detalle.tienda!=null)dato.diferencia=true;
    activas.push(dato);
  }
  if(fechas.size>1)dudas.push('Los informes de las máquinas son de horas distintas.');
  if(!activas.length)dudas.push('Sin máquinas en servicio confirmadas.');
  return {fecha:foto.cuando,activas,paradas,dudas:[...new Set(dudas)],
    valor:dudas.length?null:suma(activas.map(x=>x.valor)),
    venta:dudas.length?null:suma(activas.map(x=>x.venta)),
    uds:dudas.length?null:suma(activas.map(x=>x.uds))};
}
export function existenciasDe(todas){
  const lista=todas.find(l=>l.tipo==='listado'), foto=todas.find(l=>l.tipo==='valor');
  const stock=tiendaDe(lista),maquinas=maquinasDe(foto,lista,todas);
  const simultaneas=stock && maquinas && dia(stock.fecha)===dia(maquinas.fecha);
  const tabaco=simultaneas?suma([stock.tabaco,maquinas.valor]):null;
  return {stock,maquinas,tabaco,distintoDia:Boolean(stock && maquinas && !simultaneas)};
}

// El residual del corte cero es una referencia histórica. No sustituirlo por el actual.
// Conservar el criterio S30 de la aplicación para excluir el listado que ya trae la saca.
export function residualDe(lecturas,pagada){
  if(!pagada||!Number.isFinite(Date.parse(pagada)))return null;
  const {lt,lm}=fotosDeCorte(lecturas,pagada), local=tiendaDe(lt), gm=maquinasDe(lm);
  const tienda=local?.tabaco??null, maquinas=gm?.valor??null;
  return {pagada,tienda,maquinas,fechaTienda:lt?.cuando,fechaGM:lm?.cuando,
    total:suma([tienda,maquinas]),prestados:lt?.datos.deben??0};
}

// Existencias físicas entre dos listas. Solo lectura. Una coincidencia de totales
// nunca basta, dos referencias equivocadas pueden compensarse.
const sinPrueba=aviso=>({ok:false,aviso});
const refClave=x=>String(x??'').trim();
export function contrastarStock({inicio,fin,ventas,previas,posteriores,entregas,movimientos}={}){
 if(!inicio?.length||!fin?.length||![ventas,previas,posteriores,entregas,movimientos].every(Array.isArray))
   return sinPrueba('Falta un listado o un desglose de las variaciones de stock.');
 const productos=new Map(),alias=new Map();
 function clave(ref,nom){return refClave(ref)?'r:'+refClave(ref):nombre(nom)?'n:'+nombre(nom):null;}
 for(const [ref,n,nom] of fin){
   const k=clave(ref,nom),a=nombre(nom);
   if(!k || !entero(n) || productos.has(k))return sinPrueba('Hay referencias repetidas o sin identificar en el listado final.');
   productos.set(k,{nombre:nom||ref,actuales:n,previstas:0});
   if(a)alias.set(a,alias.has(a)?null:k);
 }
 const vistos=new Set(),control={};
 for(const [clase,xs,signo] of [['inicio',inicio,1],['previas',previas,1],['entregas',entregas,1],
     ['movimientos',movimientos,1],['ventas',ventas,-1],['posteriores',posteriores,-1]]){
   control[clase]=0;
   for(const [ref,n,nom] of xs){
     if(!entero(n))return sinPrueba('Revisar las cantidades de producto.');
     if(n===0 && clase!=='inicio')continue;
     const k=refClave(ref)?clave(ref,nom):alias.get(nombre(nom));
     if(!k||!productos.has(k))return sinPrueba('Hay un artículo sin correspondencia única entre los documentos.');
     if(clase==='inicio'){
       if(vistos.has(k))return sinPrueba('Referencia repetida en el stock de partida.');
       vistos.add(k);
     }
     control[clase]+=n;
     productos.get(k).previstas+=signo*n;
   }
 }
 if(vistos.size!==productos.size)return sinPrueba('Revisar las altas o bajas de referencias entre ambos listados.');
 const xs=[...productos.values()];
 if(!xs.every(x=>entero(x.previstas)))return sinPrueba('Revisar el total de existencias.');
 const diferencias=xs.filter(x=>x.previstas!==x.actuales);
 return {ok:diferencias.length===0,referencias:xs.length,control,actual:suma(xs.map(x=>x.actuales)),
   aviso:diferencias.length?'Diferencias en '+diferencias.length+' referencias. No se corrige el stock automáticamente.':'',
   diferencias};
}

// Entradas y ajustes se tratan como cantidades de producto, sin inventar su destino.
// El control solo compara la jornada indicada con el listado del día siguiente.
export function comprobarDia(lecturas,todas,fecha,entregas,turnos){
 const lista=todas.find(l=>l.tipo==='listado');
 if(!fecha||!lista||dia(lista.cuando)!==sumarDias(fecha,1))return null;
 const iniciales=lecturas.filter(l=>l.tipo==='listado'&&dia(l.cuando)===fecha&&l.datos.detalle);
 if(!iniciales.length)return sinPrueba('Falta el listado anterior para comparar producto a producto.');
 const primera=iniciales.sort((a,b)=>a.cuando.localeCompare(b.cuando))[0];
 if(iniciales.some(x=>x.cuando===primera.cuando&&JSON.stringify(x.datos.detalle)!==JSON.stringify(primera.datos.detalle)))return sinPrueba('Hay dos listados de partida distintos a la misma hora.');
 const cierres=todas.filter(l=>l.tipo==='cierre'&&dia(l.datos.desde)===fecha).sort((a,b)=>a.datos.desde.localeCompare(b.datos.desde));
 const prod=todas.filter(l=>l.tipo==='productos'&&l.datos.desde===fecha&&l.datos.hasta===fecha);
 if(!cierres.length||prod.length!==1||!prod[0].datos.unidades)return sinPrueba('Falta comprobar el cierre y las unidades vendidas por producto.');
 const parcial=(instante)=>{
   const unicos=new Map(lecturas.filter(l=>l.tipo==='diario'&&l.datos.parcial?.cuando===instante)
     .map(l=>[JSON.stringify(l.datos.parcial.xs),l.datos.parcial.xs]));
   return unicos.size===1?[...unicos.values()][0]:null;
 };
 const previas=primera.cuando<cierres[0].datos.desde?[]:parcial(primera.cuando);
 if(!previas || cierres.some(l=>l.datos.hasta<primera.cuando))return sinPrueba('El primer listado ya puede incluir ventas. Hace falta el diario de ese momento.');
 const aperturas=(turnos??[]).map(t=>t.abre).filter(Boolean).sort();
 const hora=lista.cuando.slice(11,16),porLaManana=aperturas.length && hora<aperturas[0];
 const posteriores=parcial(lista.cuando)??(porLaManana?[]:null);
 if(!posteriores)return sinPrueba('Faltan las ventas hasta la hora del último listado.');
 const docs=entregas.filter(e=>e.dia===fecha||!e.dia);
 if(docs.some(e=>!e.bien))return sinPrueba('Revisar el detalle y el listado de las entregas.');
 const mov=todas.filter(l=>l.tipo==='ajustesStock').map(l=>l.datos.xs.filter(x=>x[0]===fecha)).filter(xs=>xs.length);
 const unicos=[...new Map(mov.map(xs=>[JSON.stringify(xs),xs])).values()];
 if(unicos.length>1)return sinPrueba('Hay varios informes de movimientos de la misma fecha. Revisar si se solapan.');
 if(!unicos.length)return sinPrueba('Sin informe de movimientos de stock para contrastar ese día.');
 const r=contrastarStock({inicio:primera.datos.detalle,fin:lista.datos.detalle,ventas:prod[0].datos.unidades,
    previas,posteriores,entregas:docs.flatMap(e=>e.xs),movimientos:unicos[0].map(([,ref,n,nom])=>[ref,n,nom])});
 return {...r,desde:primera.cuando,hasta:lista.cuando,antesDeAbrir:!!porLaManana && !posteriores.length};
}
