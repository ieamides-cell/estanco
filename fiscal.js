// Diario auxiliar del estanco. Asientos por devengo, cobros y pagos se enlazan al registro.
// Una factura no crea una segunda entrada física. Ningún asiento vuelve a mover dinero.
import {exige, fecha, entero, sumar, ref, clave, listaDe, unico, canon} from './validacion.js';
const tipos={factura:0,rectificacion:1,pago:2,periodo:3};
const cuenta=x=>{exige(/^[0-9][0-9.A-Z-]{1,38}$/.test(ref(x)),'Cuenta sin identificar');return x};
const norma=x=>clave(x).replace(/\s/g,'');
export const claveFactura=x=>[x.emisor,x.serie,x.numero].map(norma).join('|');
const eurosDocumento=x=>sumar(x.base,x.cuota,x.recargo);
const signo=(n,s)=>{entero(n,Number.MIN_SAFE_INTEGER);exige(n===0||Math.sign(n)===s,'La rectificación y sus importes tienen signos incompatibles');return n};
function periodoDe(x){
 if(!x?.valor||!x?.criterio||x.aprobado!==true)return null;
 exige(/^[1-9]\d{3}-(?:0[1-9]|1[0-2]|T[1-4])$/.test(x.valor),'Periodo fiscal incorrecto');
 return {valor:x.valor,criterio:ref(x.criterio),aprobado:true};
}
export function comprobarAsiento(lineas){
 let debe=0,haber=0;
 for(const f of listaDe(lineas)){
  cuenta(f.cuenta);entero(f.debe);entero(f.haber);
  exige((f.debe>0)!==(f.haber>0),'Debe y haber indebidos en una línea');
  debe=sumar(debe,f.debe);haber=sumar(haber,f.haber);
 }
 exige(debe>0&&debe===haber,'Asiento descuadrado. Revisa debe y haber');
 return {debe,haber};
}
function apuntes(x,debe,haber,n){
 exige(debe!==haber&&n!==0,'La contrapartida o el importe no es válido');
 const cargo=n<0?haber:debe,abono=n<0?debe:haber;
 const esperadas=[{cuenta:cuenta(cargo),debe:Math.abs(n),haber:0},{cuenta:cuenta(abono),debe:0,haber:Math.abs(n)}];
 const lineas=x.lineas??esperadas;
 const totales=comprobarAsiento(lineas);
 exige(canon(lineas)===canon(esperadas),'El asiento no corresponde al documento o a sus cuentas');
 return {lineas,...totales};
}
// Una referencia de línea debe distinguir también otro justificante por el mismo importe.
function soporte(x,fuentes,usos,claveEvento){
 const s=x.justificante;
 exige(s&&/^[a-f0-9]{64}$/.test(s.huella)&&fuentes.has(s.huella),'No se encuentra el justificante en el índice verificado');
 const clase=fuentes.get(s.huella);
 const valido=x.tipo==='pago'?['banco','justificante_banco','soporte_pago']:['factura_logista','soporte_fiscal'];
 exige(valido.includes(clase),'El justificante es de otra clase');
 const linea=ref(s.linea),k=s.huella+'|'+clave(linea);
 unico(usos,k,claveEvento,'Un mismo justificante se ha atribuido a dos operaciones');
 return {huella:s.huella,linea,clase};
}
function efectosStock(x,signoCargo,entradas){
 const stock=[];
 for(const a of x.stock??[]){
   exige(x.naturaleza==='mercancia','Un servicio o gasto no mueve mercancía');
   const claveOrigen=clave(a.documento)+'|'+clave(a.linea);
   exige(!entradas.has(claveOrigen),'La línea de stock ya pertenece a un documento');
   const uds=signo(a.unidades,signoCargo);
   exige(uds!==0,'Unidades de stock vacías');
   const item={documento:ref(a.documento),linea:ref(a.linea),articulo:ref(a.articulo),unidades:uds};
   entradas.set(claveOrigen,item);stock.push(item);
 }
 return stock;
}
// Para documentos externos se exige una línea real de la lectura conservada.
// El mismo apunte puede reaparecer en dos extractos de distinto intervalo.
function contrastarExterno(s,x,lecturas,usos,k){
 const fuente=lecturas.filter(l=>l.origen===s.huella);
 if(s.clase==='banco'){
  const candidatos=fuente.filter(l=>l.tipo==='apuntes').flatMap(l=>l.datos.xs
     .filter(m=>String(m[0])===s.linea).map(m=>({cuenta:l.datos.cuenta,m})));
  exige(candidatos.length===1,'No se identifica un único apunte en el extracto de origen');
  const {cuenta,m}=candidatos[0];
  exige(x.cuentaBanco===cuenta&&x.operacion===m[1]&&x.total===-m[2],'El apunte bancario no coincide con la cuenta, fecha o importe del pago');
  unico(usos,'apunte|'+cuenta+'|'+s.linea,k,'Se ha aplicado un mismo apunte bancario dos veces');
  return;
 }
 if(s.clase==='justificante_banco'){
  const candidatos=fuente.filter(l=>l.tipo==='soporteBanco'&&l.datos.estado==='adeudo'&&l.datos.ref===s.linea);
  exige(candidatos.length===1,'El justificante bancario no acredita un cargo único');
  const d=candidatos[0].datos;
  exige(x.cuentaBanco===d.cuenta&&x.operacion===d.operacion&&x.total===d.importe,'El cargo no coincide con el justificante');
   // El recibo del buzón identifica el justificante. El número del extracto
   // identifica la salida de dinero, incluso si se descargó varias veces.
   const candidatosBanco=new Set();
   for(const l of lecturas.filter(l=>l.tipo==='apuntes'&&l.datos.cuenta===d.cuenta)){
     for(const [n,dia,importe] of l.datos.xs)if(dia===d.operacion&&importe===-d.importe)candidatosBanco.add(String(n));
   }
   const numero=d.apunte!=null?String(d.apunte):candidatosBanco.size===1?[...candidatosBanco][0]:null;
   exige(numero&&candidatosBanco.has(numero),'Vincular el recibo con un único apunte de su extracto antes de liquidar la factura');
   unico(usos,'apunte|'+d.cuenta+'|'+numero,k,'El recibo y el extracto acreditan el mismo apunte bancario');
   unico(usos,'adeudo|'+d.cuenta+'|'+d.ref,k,'El justificante bancario ya se aplicó');
  return;
 }
 const fs=fuente.filter(l=>l.tipo==='factura'&&String(l.datos.numero)===x.numero);
 exige(s.clase==='factura_logista'&&fs.length===1&&fs[0].datos.importe===x.total&&fs[0].datos.emision===x.expedicion,'La referencia, importe o expedición no coincide con la factura');
 // El lector de Logista solo extrae la cabecera y el importe. Exigir el desglose cotejado.
 exige(x.cotejado===true,'Falta cotejar el desglose fiscal del original');
}
// Contexto cerrado al corte leído. No se asigna cuenta, tipo de impuesto o periodo por suposición.
const normalizarLineas=xs=>xs.map(x=>canon(x)).sort();
function validarDestino(mov,abonos,facturas,verificado,clase){
 const destinos=abonos.map(a=>{
   const f=facturas.get(clave(a.factura));
   return [claveFactura(f),a.importe];
 });
 if(clase==='soporte_pago'){
   exige(!/^banco\b/i.test(mov.donde??''),'Un pago de banco debe enlazar el movimiento del extracto');
   exige(verificado.destinos?.length&&canon(normalizarLineas(destinos))===canon(normalizarLineas(verificado.destinos)),
     'El destino del pago no coincide con el desglose de facturas de su justificante');
 }
 // Si el registro identifica la serie y número de factura, no aceptar otra
 // del mismo proveedor aunque coincidan céntimos, fecha y cuenta.
 const referencia=String(mov.texto??'').normalize('NFC').trim().toUpperCase().replace(/\s/g,'');
 const opciones=[...new Set(facturas.values())].filter(x=>x.tipo==='factura'&&claveFactura(x).replaceAll('|','-')===referencia);
 if(opciones.length)exige(opciones.length===1&&abonos.length===1&&abonos[0].factura===opciones[0].id,'El apunte identifica otra factura');
}
export function diarioFiscal(registros,{fuentes=new Map(),filas=[],soportes=new Map(),lecturas=[],ahora=null}={}){
 const asientos=[],pendientes=[],facturas=new Map(),porId=new Map(),porDocumento=new Map(),pagos=new Map(),usos=new Map(),entradas=new Map(),periodos=new Map(),saldos=new Map();
 let repeticiones=0;
 const eventos=[];
 for(const x of registros){
   exige(x&&Object.hasOwn(tipos,x.tipo),'Clase de asiento sin reconocer');
   if(!unico(porId,clave(x.id),x,'Un identificador fiscal tiene dos contenidos')){repeticiones++;continue}
   eventos.push(x);
 }
 // Preservar el primer identificador de asiento aceptado aunque llegue un alias que ordene antes.
 eventos.sort((x,y)=>tipos[x.tipo]-tipos[y.tipo]);
 const ids=new Map(),registro=new Map();
 for(const f of filas)if(f.codigo)unico(registro,clave(f.codigo),f,'Hay dos filas vigentes para una referencia de pago');
 for(const x of eventos){
   const id=clave(x.id);
   if(x.tipo==='periodo'){
     const a=facturas.get(clave(x.factura)),p=periodoDe(x.periodo);
     exige(a&&p,'No se puede fijar el periodo sin factura y criterio aprobados');
     unico(periodos,clave(a.id),p,'El periodo ya consta con otro criterio');a.periodo=p;
     continue;
   }
   const {id:omitido,...sinId}=x;
   const k=x.tipo==='pago'?'P|'+clave(x.movimiento):'F|'+claveFactura(x);
   if(!unico(porDocumento,k,sinId,'Dos versiones incompatibles del mismo documento. Usa una rectificación')){
     repeticiones++;
     if(x.tipo!=='pago')facturas.set(id,facturas.get(ids.get(k)));
     continue;
   }
   ids.set(k,id);
   const justificante=soporte(x,fuentes,usos,k);
   const verificado=soportes.get(justificante.huella+'|'+clave(justificante.linea));
   if(['soporte_fiscal','soporte_pago'].includes(justificante.clase)){
     exige(verificado&&verificado.clave===k&&verificado.tipo===x.tipo,'El documento y su línea de origen no coinciden');
     exige(verificado.operacion===x.operacion&&verificado.total===x.total,'El importe o la fecha difiere del justificante');
     if(x.tipo!=='pago')exige(['base','cuota','recargo','expedicion'].every(c=>x[c]===verificado[c]),'El desglose no coincide con el original');
   }else contrastarExterno(justificante,x,lecturas,usos,k);
   const comun={id:x.id,tipo:x.tipo,justificante,operacion:fecha(x.operacion),fechaAsiento:fecha(x.fechaAsiento),cuenta:cuenta(x.cuenta),contrapartida:cuenta(x.contrapartida)};
   const corte=ahora?fecha(ahora.slice(0,10)):null;
   exige(comun.fechaAsiento>=comun.operacion&&(!corte||comun.fechaAsiento<=corte),'Fecha de asiento anterior a la operación o posterior al corte');
   exige(corte||comun.fechaAsiento<=fecha(x.recepcion??x.operacion),'Hace falta una fecha de corte para comprobar el asiento posterior');
   if(x.tipo==='pago'){
     const mov=registro.get(clave(x.movimiento)),importe=entero(x.total,1);
     exige(mov&&['pago','gasto','saca'].includes(mov.clave)&&mov.estado==='pagado'&&mov.importe===importe&&mov.dia===x.operacion,'El pago no tiene su movimiento exacto en el registro');
     if(['banco','justificante_banco'].includes(justificante.clase)){
       exige(/^banco\s/i.test(mov.donde)&&mov.donde.endsWith(x.cuentaBanco),'El pago del registro pertenece a otra cuenta');
     }
     const abonos=[],destinos=new Set();
     for(const a of listaDe(x.aplicaciones)){
       const doc=facturas.get(clave(a.factura));entero(a.importe,1);
       exige(doc&&doc.tipo==='factura'&&doc.contrapartida===x.cuenta,'No se identifica la factura o la contrapartida del pago');
       exige(!destinos.has(doc.id),'Se repite la factura en el pago');destinos.add(doc.id);
       const saldo=saldos.get(doc.id);
       saldo.pagado=sumar(saldo.pagado,a.importe);
       exige(saldo.pagado<=Math.max(doc.total,saldo.devengado),'El pago supera la factura original y sus ampliaciones');
       abonos.push({factura:doc.id,importe:a.importe});
     }
     exige(sumar(...abonos.map(a=>a.importe))===importe,'El desglose de pago no cuadra con el registro');
     validarDestino(mov,abonos,facturas,verificado,justificante.clase);
     const pago={...comun,total:importe,movimiento:mov.codigo,aplicaciones:abonos,...apuntes(x,x.cuenta,x.contrapartida,importe)};
     pagos.set(clave(mov.codigo),pago);asientos.push(pago);continue;
   }
   const expedicion=fecha(x.expedicion),recepcion=fecha(x.recepcion);
   exige(recepcion>=expedicion&&(!corte||recepcion<=corte),'La recepción es anterior a la expedición o posterior al corte');
   exige(['mercancia','gasto'].includes(x.naturaleza)&&x.ambito==='estanco','Solo se admite actividad documentada del estanco');
   exige(['re-no-deducible','sin-cuota'].includes(x.tratamiento),'Tratamiento de cuotas sin criterio aprobado. Revisar antes de incorporar');
   if(x.tratamiento==='sin-cuota')exige(x.cuota===0&&x.recargo===0,'Falta criterio para imputar las cuotas');
   const rect=x.tipo==='rectificacion',baseDoc=rect?facturas.get(clave(x.rectifica)):null;
   const signoCargo=rect?Math.sign(x.total):1;
   exige(signoCargo&&x.total===eurosDocumento(x)&&x.total!==0,'Base, cuota y recargo no cuadran con el total');
   for(const c of ['base','cuota','recargo'])signo(x[c],signoCargo);
   if(rect){
     exige(baseDoc?.tipo==='factura'&&norma(baseDoc.emisor)===norma(x.emisor)&&baseDoc.expedicion<=expedicion,'Rectificación sin factura válida del mismo emisor');
     exige(['cuenta','contrapartida','naturaleza','tratamiento'].every(c=>x[c]===baseDoc[c]),'La rectificación no se corresponde con la factura');
   }
   const a={...comun,emisor:ref(x.emisor),serie:ref(x.serie),numero:ref(x.numero),expedicion,recepcion,periodo:periodoDe(x.periodo),
     naturaleza:x.naturaleza,tratamiento:x.tratamiento,base:x.base,cuota:x.cuota,recargo:x.recargo,total:x.total,
     rectifica:baseDoc?.id??null,stock:efectosStock(x,signoCargo,entradas),...apuntes(x,x.cuenta,x.contrapartida,x.total)};
   if(a.periodo)periodos.set(id,a.periodo);
   const principal=baseDoc?.id??a.id;
   if(!rect)saldos.set(principal,{factura:principal,devengado:0,pagado:0,base:0,cuota:0,recargo:0,unidades:new Map()});
   const saldo=saldos.get(principal);
   saldo.devengado=sumar(saldo.devengado,a.total);
   for(const c of ['base','cuota','recargo']){saldo[c]=sumar(saldo[c],a[c]);exige(saldo[c]>=0,'Rectificación superior al documento original')}
   for(const q of a.stock){
    const art=clave(q.articulo),uds=sumar(saldo.unidades.get(art)??0,q.unidades);
    exige(uds>=0,'La devolución supera las unidades documentadas');saldo.unidades.set(art,uds);
   }
   const leidas=verificado?.almacen??[];
   exige(canon(normalizarLineas(a.stock))===canon(normalizarLineas(leidas)),
      'El stock no coincide con el documento de almacén, línea, artículo o unidades');
   facturas.set(id,a);asientos.push(a);
 }
 const total={debe:0,haber:0,gasto:0,mercancia:0,pagado:0,base:0,cuota:0,recargo:0};
 asientos.sort((x,y)=>x.fechaAsiento.localeCompare(y.fechaAsiento)||x.id.localeCompare(y.id));
 for(const a of asientos){
   for(const c of ['debe','haber'])total[c]=sumar(total[c],a[c]);
   if(a.tipo==='pago'){total.pagado=sumar(total.pagado,a.total);continue}
   total[a.naturaleza]=sumar(total[a.naturaleza],a.total);
   for(const c of ['base','cuota','recargo'])total[c]=sumar(total[c],a[c]);
   if(!a.periodo)pendientes.push({id:a.id,motivo:'Periodo fiscal por revisar'});
 }
 exige(total.debe===total.haber,'El diario no cuadra');
 const abiertos=[...saldos.values()].sort((a,b)=>a.factura.localeCompare(b.factura)).map(({unidades,...a})=>{
   const pendiente=sumar(a.devengado,-a.pagado);
   if(pendiente<0)pendientes.push({id:a.factura,motivo:'Revisar el abono tras la rectificación'});
   return {...a,pendiente,unidades:[...unidades].map(([articulo,cantidad])=>({articulo,cantidad}))};
 });
 // Conservar sin contabilizar los justificantes que todavía no tienen asiento.
 const sinEnlace=[...soportes].filter(([referencia])=>!usos.has(referencia)).map(([k,x])=>({
   huella:k.split('|')[0],linea:x.linea,tipo:x.tipo,operacion:x.operacion
 })).sort((x,y)=>x.huella.localeCompare(y.huella)||x.linea.localeCompare(y.linea));
 return {asientos,total,pendientes,saldos:abiertos,repeticiones,sinEnlace};
}
// Formato de justificantes estructurados, en céntimos. También se aceptan PDF/XLSX
// ya clasificados con referencia a página o apunte y cotejo indicado en la ficha.
export const cabSoporte=['Linea','Tipo','Emisor','Serie','Numero','Movimiento','Operacion','Expedicion','Base','Cuota','Recargo','Detalle','Total'];
export function leerSoportes(tabla,clase){
 const [cab,...filas]=tabla;
 const anterior=canon(cab)===canon(cabSoporte.filter(x=>x!=='Detalle'));
 exige(anterior||canon(cab)===canon(cabSoporte),'Cabecera incorrecta en el justificante fiscal');
 const ids=new Set();
 const numero=n=>{exige(typeof n==='string'&&/^-?\d+$/.test(n)&&Number.isSafeInteger(+n),'Importe fiscal no válido');return +n};
 return listaDe(filas).map(f=>{
  const [linea,tipo,emisor,serie,n,registro,operacion,expedicion,base,cuota,recargo]=f;
   const total=f.at(-1),detalle=anterior?'':f[11];
  exige(f.length===cab.length&&!ids.has(clave(linea)),'Justificante con una línea repetida o incompleta');
  ids.add(clave(linea));
  const esPago=clase==='soporte_pago';
  exige(esPago?tipo==='pago':tipo==='factura'||tipo==='rectificacion','El tipo fiscal no coincide con el índice');
  const comun={linea:clave(linea),tipo,operacion:fecha(operacion),total:numero(total)};
  const partes=detalle?detalle.split('/').map(l=>{
     const valores=l.split('~');
     exige(valores.length===4,'Detalle del justificante incompleto');
     return valores;
   }):[];
   if(esPago)return {...comun,clave:'P|'+clave(registro),destinos:partes.map(([emisor,serie,numeroFactura,c])=>[claveFactura({emisor,serie,numero:numeroFactura}),entero(numero(c),1)])};
   const almacen=partes.map(([documento,linea,articulo,u])=>({documento:ref(documento),linea:ref(linea),articulo:ref(articulo),unidades:numero(u)}));
   return {...comun,almacen,clave:'F|'+claveFactura({emisor,serie,numero:n}),expedicion:fecha(expedicion),base:numero(base),cuota:numero(cuota),recargo:numero(recargo)};
 });
}
