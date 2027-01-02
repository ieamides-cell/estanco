// Cierre de ensayo. No crea archivos ni modifica la carpeta de actividad.
// Se reconstruye el saldo desde el corte y se coteja con las fotos posteriores a la última venta.
import {exige,entero,fecha,instante,ref,listaDe,canon,sumar} from './validacion.js';
import {csv,plano} from './leer.js';
import {aCentimos} from './dinero.js';
import {huellaCompleta} from './integridad.js';
const fin='2026-12-31',enero='2027-01-01',base='AP26-';
const codificar=x=>new TextEncoder().encode(x);
const dia=f=>f.slice(0,10),hora=f=>f.slice(11,16),fechaES=f=>dia(f).split('-').reverse().join('/');
const id=s=>{exige(typeof s==='string'&&/^[A-Z][A-Z0-9-]{0,40}$/.test(s),'Identificador de cierre inválido');return s};
const texto=s=>{exige(!/[;"\r\n]/.test(ref(s)),'Texto de traslado no válido');return s};
const clave=o=>id(o.documento)+'|'+entero(o.linea,1);
const cent=n=>(entero(n)/100).toFixed(2).replace('.',',');
const por=(xs,k,t)=>{const m=new Map();for(const x of listaDe(xs)){const i=k(x);exige(!m.has(i),'Se repite '+t+' '+i);m.set(i,x)}return m};
const igualdad=(a,b,t)=>exige(canon(a)===canon(b),t);
function horaCorte(t,e){
 exige(dia(instante(t))===fin&&t>e.ultimaVenta&&t<=e.cerrado,'Falta una foto posterior a la última venta del día 31');
}
// Se obtiene de la relación previa de fuentes, antes de preparar el lote.
// No se vuelve a crear al leer o trasladar. Así quitar la fila y su índice
// a la vez no borra el rastro del compromiso que figuraba en esa relación.
export function referenciasDeCierre({cuentas,pendientes,extractos,documentos}){
 const porId=xs=>xs.sort((a,b)=>a.id.localeCompare(b.id));
 return {cuentas:porId(listaDe(cuentas).map(c=>({id:c.id,fuente:c.fuente,
    lugar:c.donde.startsWith('máquina ')?'máquina':c.donde,
    ...(c.ultimo!=null?{desde:c.anterior,hasta:c.ultimo,saldo:c.final}:{})}))),
   extractos:listaDe(extractos).map(x=>[x.banco,x.numero,x.cuando,x.importe,x.saldo,x.movimiento]).sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]),
   salidas:porId(listaDe(documentos).flatMap(d=>d.filas.flatMap((m,i)=>['gasto','pago'].includes(m.tipo)?[{
    id:m.id,fuente:d.id,linea:i+1,clase:m.tipo,cuando:m.cuando,cuenta:m.de,importe:m.importe,
    referencia:m.referencia,justificante:m.justificante??'',reparto:(m.aplicaciones??[]).map(x=>[x.factura,x.importe])}]:[]))),
   obligaciones:porId(listaDe(pendientes).map(p=>({id:p.id,fuente:p.fuente,tipo:p.tipo,importe:p.importe,
    concepto:p.concepto,vence:p.vence??'',enlace:p.movimiento??p.venta??p.momento??''})))};
}
// Las Z se contrastan por turno, incluso si los errores se compensan en el día.
function turnosCierre(e){
 const zs=Array.isArray(e.z)?listaDe(e.z):[e.z];
 let ultimo=null;
 for(const z of zs){
   exige(e.conciliado===true&&z?.completa===true,'El cierre sigue pendiente de conciliación');
   const desde=z.desde??(zs.length===1?e.corteCero:null);
   exige(instante(desde)>=e.corteCero&&instante(z.cuando)>desde&&dia(z.cuando)===fin&&z.cuando<=e.cerrado&&
        (!ultimo||desde>=ultimo.cuando),'Intervalo de Z incompleto o solapado');
   exige(entero(z.numero,1)===entero(z.anterior,1)+1&&(!ultimo||z.anterior===ultimo.numero),'Falta una Z entre los dos cortes');
   ultimo=z;
 }
 horaCorte(ultimo.cuando,e);
 return zs;
}
function cotejarCaja(zs,orden){
 const enCaja=m=>m.sitio==='TIENDA'&&['venta','terceros','devolucion'].includes(m.tipo);
 const ventas=orden.filter(enCaja),fondos=orden.filter(m=>m.de==='TIENDA'&&['gasto','pago','traslado'].includes(m.tipo));
 const vistos=new Set(),conSalidas=fondos.length>0||zs.some(z=>z.salidas!=null);
 for(const z of zs){
   const dentro=m=>(!z.desde||m.cuando>=z.desde)&&m.cuando<=z.cuando;
   let propio=0,tarjeta=0,terceros=0;
   for(const m of ventas.filter(dentro)){
     exige(!vistos.has(m.id),'Operación en más de un turno');
     vistos.add(m.id);
     const n=m.tipo==='devolucion'?-m.importe:m.importe;
     if(m.cobro==='tarjeta')tarjeta=sumar(tarjeta,n);
     else if(m.tipo==='terceros')terceros=sumar(terceros,n);
     else propio=sumar(propio,n);
   }
   igualdad([sumar(propio,terceros),tarjeta,terceros,propio],[z.efectivo,z.tarjeta,z.terceros,z.propioEfectivo],'La Z no concuerda con caja y terceros');
   if(conSalidas){
     exige(Array.isArray(z.salidas),'Falta el detalle de salidas de un turno');
     const salidas=z.salidas.length?por(z.salidas,s=>id(s.movimiento),'salida de Z'):new Map();
     for(const m of fondos.filter(dentro)){
       const s=salidas.get(m.id);
       exige(s&&s.importe===m.importe&&s.cuando===m.cuando&&s.tipo===m.tipo&&!vistos.has(m.id),'Salida de caja sin un único movimiento coincidente');
       salidas.delete(m.id);vistos.add(m.id);
     }
     exige(!salidas.size,'Hay una salida de Z sin movimiento de origen');
   }
 }
 exige(vistos.size===ventas.length+(conSalidas?fondos.length:0),'Movimiento de caja fuera de su turno');
}
export function cierreEjercicio(e){
 exige(e?.ensayo===true&&e?.ejercicio===2026&&e.destino===2027,'Solo se admite el ensayo 2026 a 2027');
 exige(dia(instante(e.corteCero))<=fin&&dia(instante(e.ultimaVenta))===fin&&e.corteCero<e.ultimaVenta,'Corte inicial o última venta sin acreditar');
 horaCorte(e.cerrado,e);
 exige(instante(e.anotado)>=e.cerrado&&[fin,enero].includes(dia(e.anotado)),'La anotación debe ser posterior al cierre, el 31 o el 1');
 const zs=turnosCierre(e);
 const cuentas=por(e.cuentas,x=>id(x.id),'ubicación del dinero');
 const maquinas=por(e.maquinas,x=>id(x.id),'máquina');
 const saldos=new Map(),sitios=new Set(),bancos=new Map(),resumen=[];
 const ubicaciones=new Set(['TIENDA',...maquinas.keys()]);
 exige(ubicaciones.size===maquinas.size+1&&cuentas.has('TIENDA')&&cuentas.has('CASA'),'Falta efectivo de la tienda o de casa');
 for(const [k,c] of cuentas){
   const donde=texto(c.donde).toLowerCase();
   exige(!sitios.has(donde),'Ubicación repetida con otro código');sitios.add(donde);
   horaCorte(c.cuando,e);ref(c.fuente);
   if(k==='TIENDA'||k==='CASA')exige(donde===(k==='TIENDA'?'estanco':'casa'),'Ubicación de efectivo incorrecta');
   else if(maquinas.has(k)){
     const m=maquinas.get(k);exige(donde==='máquina '+texto(m.nombre).toLowerCase(),'Hucha asignada a otra máquina');
     entero(m.tubos);entero(m.cambio);horaCorte(m.cuando,e);ref(m.origen);
     exige(entero(m.protegido)<=sumar(m.tubos,m.cambio),'Cambio fijo de máquina sin respaldo');
   }else{
     exige(/^banco \d{4}$/.test(donde),'Cuenta bancaria no identificada');
     bancos.set(k,{n:entero(c.anterior),saldo:entero(c.inicial),fecha:e.corteCero});entero(c.ultimo);
   }
   saldos.set(k,entero(c.inicial));entero(c.final);
 }
 exige(bancos.size>0&&[...maquinas.keys()].every(k=>cuentas.has(k)),'Falta una cuenta o una hucha');
 const inventario=por(e.stock,x=>id(x.sitio)+'|'+id(x.articulo),'producto y ubicación');
 const unidades=new Map(),precios=new Map();
 for(const [k,x] of inventario){
   exige(ubicaciones.has(x.sitio),'Existencias en ubicación inexistente');
   horaCorte(x.cuando,e);ref(x.fuente);
   entero(x.final);entero(x.pvp,1);entero(x.coste,1);
   if(precios.has(x.articulo))igualdad(precios.get(x.articulo),[x.coste,x.pvp],'Precios incompatibles para una misma referencia');
   precios.set(x.articulo,[x.coste,x.pvp]);unidades.set(k,entero(x.inicial));
 }
 for(const lugar of ubicaciones)exige(e.stock.some(x=>x.sitio===lugar),'Falta inventario de '+lugar);
 // Contraste de ida y vuelta. Una línea sin pareja nunca se compensa con otra de la misma cuantía.
 const documentos=por(e.documentos,x=>id(x.id),'documento');
 // El listado de control del cierre procede de la preparación, separado del lote a trasladar.
 exige(e.control&&e.control.finalizado===true,'Falta la relación cerrada de antecedentes');
 const cotejar=(lista,archivo,nombre)=>igualdad([...lista].sort(),listaDe(archivo).slice().sort(),'Relación incompleta de '+nombre);
 cotejar(cuentas.keys(),e.control.cuentas,'cuentas y huchas');
 cotejar(maquinas.keys(),e.control.maquinas,'máquinas');
 cotejar(inventario.keys(),e.control.productos,'existencias');
 cotejar(documentos.keys(),e.control.documentos,'documentos');
 const origen=new Map(),porId=new Map();
 for(const [doc,d] of documentos){
   exige(entero(d.total,1)===listaDe(d.filas).length,'Documento incompleto '+doc);
   for(const [j,l] of d.filas.entries()){
     const k=doc+'|'+(j+1);
     exige(!porId.has(id(l.id)),'Operación repetida en los originales');porId.set(l.id,k);
     origen.set(k,{...l,documento:doc,linea:j+1});
   }
 }
 const mov=por(e.movimientos,clave,'línea de origen');
 exige(origen.size===mov.size,'No coincide la cantidad de movimientos y originales');
 for(const [k,m] of mov)igualdad(m,origen.get(k),'Movimiento distinto de su original '+k);
 const orden=[...mov.values()].sort((a,b)=>a.cuando.localeCompare(b.cuando)||a.id.localeCompare(b.id));
 const cargos=new Map(),dudasTarjeta=new Map(),liquidadas=new Set();
 const totales={tienda:0,maquinas:0,terceros:0,tarjeta:0,gastos:0,pagos:0,entradas:0,paraCasa:0};
 const agregar=(k,n)=>{totales[k]=sumar(totales[k],n)};
 const llevar=(m,k,n)=>{
   exige(saldos.has(k),'Falta la ubicación del movimiento '+m.id);
   saldos.set(k,sumar(saldos.get(k),n));
   if(bancos.has(k))cargos.set(m.id+'|'+k,{importe:n,cuando:m.cuando});
 };
 const stock=(lugar,m,n)=>{
   const k=id(lugar)+'|'+id(m.articulo);
   exige(unidades.has(k),'Movimiento sin ficha de existencias '+k);
   unidades.set(k,sumar(unidades.get(k),n));exige(unidades.get(k)>=0,'Stock negativo durante la jornada '+k);
 };
 const devueltas=new Map(),salidasIguales=new Map(),lineasPago=new Set();
 let ultima='';
 for(const m of orden){
   exige(instante(m.cuando)>e.corteCero&&m.cuando<=e.cerrado&&dia(m.cuando)===fin,'Fecha de la operación fuera del cierre');
   const negativa=m.tipo==='venta'&&m.importe<0;
   const n=entero(negativa?-m.importe:m.importe),esVenta=m.tipo==='venta'||m.tipo==='terceros';
   if(m.tipo==='devolucion'||negativa){
     const orig=mov.get(porId.get(id(m.origen))),uds=entero(negativa?-m.unidades:m.unidades,1);
     exige(orig?.tipo==='venta'&&orig.cuando<m.cuando&&orig.importe>0&&n>0&&orig.sitio===m.sitio&&
       orig.articulo===m.articulo&&orig.cobro===m.cobro,'Devolución sin venta anterior vinculada');
     const acumulado=sumar(devueltas.get(orig.id)??0,uds);
     exige(acumulado<=orig.unidades&&BigInt(n)*BigInt(orig.unidades)===BigInt(uds)*BigInt(orig.importe),'Devolución superior o distinta de la venta');
     devueltas.set(orig.id,acumulado);ultima=m.cuando;
     stock(m.sitio,m,uds);agregar(m.sitio==='TIENDA'?'tienda':'maquinas',-n);
     if(m.cobro==='efectivo')llevar(m,m.sitio,-n);
     else{
       agregar('tarjeta',-n);const queda=sumar(dudasTarjeta.get(orig.id),-n);
       if(queda)dudasTarjeta.set(orig.id,queda);else dudasTarjeta.delete(orig.id);
     }
   }else if(esVenta){
     ultima=m.cuando;exige(n>0&&ubicaciones.has(m.sitio),'Venta sin ubicación o importe');
     if(m.tipo==='venta'){
       stock(m.sitio,m,-entero(m.unidades,1));agregar(m.sitio==='TIENDA'?'tienda':'maquinas',n);
     }else{exige(m.sitio==='TIENDA','Terceros fuera de tienda');agregar('terceros',n)}
     if(m.cobro==='tarjeta'){
       exige(m.sitio==='TIENDA','Cobro de tarjeta sin origen en tienda');
       agregar('tarjeta',n);dudasTarjeta.set(m.id,n);
     }else{
       exige(m.cobro==='efectivo','Medio de cobro no reconocido');llevar(m,m.sitio,n);
     }
   }else if(m.tipo==='traslado'){
     exige(n>0&&m.de!==m.a,'Traslado sin destino distinto');llevar(m,m.de,-n);llevar(m,m.a,n);
   }else if(m.tipo==='pago'||m.tipo==='gasto'){
     exige(n>0,'Salida sin importe');llevar(m,m.de,-n);agregar(m.tipo==='pago'?'pagos':'gastos',n);
     const k=id(m.referencia);exige(!liquidadas.has(k),'Pago ya aplicado');liquidadas.add(k);
     // Un cargo en el extracto. Solo un asiento de tesorería aunque liquide varias facturas.
     if(m.aplicaciones!=null){
       const reparto=por(listaDe(m.aplicaciones),a=>id(a.factura),'factura dentro del reparto');
       exige(m.tipo==='pago'&&sumar(...[...reparto.values()].map(a=>entero(a.importe,1)))===n,'El reparto no suma el importe del cargo');
       for(const codigo of reparto.keys()){
         exige(!liquidadas.has(codigo),'Factura ya liquidada');
         liquidadas.add(codigo);
       }
     }
     const origen=m.justificante&&ref(m.justificante).trim().toUpperCase();
     if(origen){exige(!lineasPago.has(origen),'Justificante de pago reutilizado');lineasPago.add(origen)}
     if(!bancos.has(m.de)){
       const llave=canon([m.de,m.cuando,n]),otro=salidasIguales.get(llave);
       exige(!otro||origen&&otro.justificante,'Dos salidas iguales necesitan justificantes distintos');
       salidasIguales.set(llave,m);
     }
   }else if(m.tipo==='ingreso'){
     exige(n>0,'Entrada sin importe');llevar(m,m.a,n);agregar('entradas',n);
   }else if(m.tipo==='reposicion'){
     exige(n===0&&m.de!==m.a,'Una reposición no crea efectivo');const uds=entero(m.unidades,1);
     stock(m.de,m,-uds);stock(m.a,m,uds);
   }else if(m.tipo==='casa'){
     exige(n===0&&m.sitio==='TIENDA','Una retirada en especie no sale de la caja');
     stock(m.sitio,m,-entero(m.unidades,1));agregar('paraCasa',entero(m.unidades*precios.get(m.articulo)[1]));
   }else if(m.tipo==='entrega'){
     exige(n===0&&m.validada===true,'Entrega sin justificar o retirada de caja improcedente');stock(m.sitio,m,entero(m.unidades,1));
   }else exige(false,'Clase de movimiento de cierre sin resolver');
   for(const k of [m.de,m.sitio].filter(Boolean))if(saldos.has(k))exige(saldos.get(k)>=0,'Salida superior al saldo de origen');
 }
 exige(ultima===e.ultimaVenta,'Última venta sin conciliar');
 cotejarCaja(zs,orden);
 // Los extractos corroboran los movimientos. El ingreso de efectivo ya salió de su sitio.
 const extracto=por(e.extractos,x=>id(x.banco)+'|'+entero(x.numero,1),'apunte bancario');
 for(const r of [...extracto.values()].sort((a,b)=>a.numero-b.numero)){
   const b=bancos.get(r.banco),k=id(r.movimiento)+'|'+r.banco,m=cargos.get(k);
   exige(m&&b&&b.n+1===r.numero,'Salto o repetición de apunte bancario');
   exige(instante(r.cuando)>=m.cuando&&r.cuando>=b.fecha&&r.cuando<=cuentas.get(r.banco).cuando,'Hora bancaria sin conciliar');
   exige(r.importe===m.importe&&sumar(b.saldo,r.importe)===r.saldo,'El extracto no coincide con el movimiento');
   b.n=r.numero;b.saldo=r.saldo;b.fecha=r.cuando;cargos.delete(k);
 }
 exige(!cargos.size,'Hay un movimiento bancario sin su justificante');
 for(const [k,b] of bancos)exige(b.n===cuentas.get(k).ultimo&&b.saldo===cuentas.get(k).final,'Falta conciliar el último apunte de '+k);
 for(const [k,c] of cuentas){
   const ultimo=orden.findLast(m=>[m.a,m.de,m.sitio].includes(k));
   exige(!ultimo||c.cuando>=ultimo.cuando,'El saldo es anterior a su último movimiento');
   exige(saldos.get(k)===c.final,'Saldo sin conciliar en '+k);
   resumen.push({id:k,donde:c.donde,importe:c.final,cuando:c.cuando,fuente:c.fuente,...(bancos.has(k)?{ultimo:c.ultimo}:{})});
 }
 const porSitio=[];
 for(const sitio of ubicaciones){
   const filas=e.stock.filter(x=>x.sitio===sitio);
   for(const x of filas){
     const u=orden.findLast(m=>m.articulo===x.articulo&&[m.a,m.de,m.sitio].includes(sitio));
     exige(!u||x.cuando>=u.cuando,'Foto de existencias desactualizada');
     exige(unidades.get(sitio+'|'+x.articulo)===x.final,'Existencias sin conciliar en '+sitio+' · '+x.articulo);
   }
   porSitio.push({sitio,unidades:sumar(...filas.map(x=>x.final)),coste:sumar(...filas.map(x=>x.final*x.coste)),pvp:sumar(...filas.map(x=>x.final*x.pvp))});
 }
 const pendientes=por(e.pendientes,x=>id(x.id),'obligación o reserva');
 cotejar(pendientes.keys(),e.control.pendientes,'pendientes');
 const docs=new Set(),sacas=[],porConfirmar=[],soporteDe=new Set();
 for(const [k,x] of pendientes){
   const claveOrigen=plano(ref(x.fuente)).toUpperCase();
   exige(!docs.has(claveOrigen)&&!liquidadas.has(k)&&!liquidadas.has(claveOrigen),'Obligación duplicada o ya pagada');docs.add(claveOrigen);
   exige(!k.startsWith('AP26-')&&!cuentas.has(k)&&k!=='CAMBIO','Identificador de pendiente reservado');
   texto(x.concepto);entero(x.importe,1);
   if(x.tipo==='tarjeta'){
     exige(dudasTarjeta.get(x.venta)===x.importe,'Tarjeta sin conciliar');dudasTarjeta.delete(x.venta);
     porConfirmar.push(x);continue;
   }
   if(x.tipo==='soporte'){
     const m=mov.get(porId.get(x.movimiento));
     exige(m&&['gasto','pago'].includes(m.tipo)&&m.importe===x.importe&&!soporteDe.has(m.id),'Falta la referencia única del cargo ya contabilizado');
     soporteDe.add(m.id);porConfirmar.push(x);continue;
   }
   if(x.tipo==='reserva'){exige(!x.vence&&['antes','despues'].includes(x.momento),'Reserva con fecha o posición dudosa');continue}
   exige(['saca','prestamo','pago'].includes(x.tipo)&&fecha(x.vence)&&
     (x.tipo!=='saca'||x.vence>=enero),'Vencimiento de apertura no válido');
   if(x.tipo==='saca')sacas.push(x);
 }
 exige(!dudasTarjeta.size,'Falta trasladar un ingreso por tarjeta pendiente');
 exige(sacas.length===1,'La saca pendiente debe estar identificada una sola vez');
 exige(e.antecedentes?.cuentas&&e.antecedentes?.obligaciones,'Falta la relación independiente de cuentas y obligaciones');
 const controlPrevio=referenciasDeCierre(e);
 igualdad(controlPrevio.cuentas,e.antecedentes.cuentas,'Cuenta o fuente distinta de la relación previa');
 igualdad(controlPrevio.extractos,e.antecedentes.extractos,'El extracto no coincide con la relación bancaria previa');
 igualdad(controlPrevio.salidas,e.antecedentes.salidas,'La salida de dinero o el reparto no coinciden con el justificante previo');
 igualdad(controlPrevio.obligaciones,e.antecedentes.obligaciones,'Obligación, vencimiento o importe ausente o distinto de la relación previa');
 for(const m of orden.filter(m=>m.tipo==='pago'&&!m.aplicaciones)){
   const posibles=e.pendientes.filter(p=>['prestamo','pago'].includes(p.tipo)&&p.importe===m.importe);
   exige(!posibles.length||m.independiente===true&&m.justificante,'Comprobar el origen del pago y si liquida una obligación pendiente del mismo importe');
 }
 const saca=sacas[0],protegido=entero(e.cambioFijo);
 exige(protegido<=saldos.get('TIENDA'),'El cambio reservado supera la caja');
 const bruto=sumar(...saldos.values()),disponible=sumar(bruto,-protegido);
 const inicio=sumar(...e.cuentas.map(c=>c.inicial));
 exige(bruto===sumar(inicio,totales.tienda,totales.maquinas,totales.terceros,-totales.tarjeta,totales.entradas,-totales.gastos,-totales.pagos),'Descuadre en el saldo del ciclo');
 const antesSaca=sumar(...e.pendientes.filter(p=>['pago','prestamo'].includes(p.tipo)&&p.vence<=saca.vence||p.tipo==='reserva'&&p.momento==='antes').map(x=>x.importe));
 const dotacion=sumar(...e.maquinas.flatMap(m=>[m.tubos,m.cambio]));
 const fijo=sumar(...e.maquinas.map(m=>m.protegido));
 const disponibleMaquinas=sumar(...[...maquinas.keys()].map(k=>saldos.get(k)));
 return {ejercicio:2026,destino:2027,fecha:fin,anotado:e.anotado,cerrado:e.cerrado,ultimaVenta:ultima,ultimaZ:zs.at(-1).numero,
  operaciones:mov.size,originales:documentos.size,totales,cuentas:resumen,porSitio,protegido,bruto,disponible,
  cambioMaquinas:{dotacion,fijo,utilizable:dotacion-fijo},huchas:disponibleMaquinas,antesSaca,saca,porConfirmar,
  pendientes:e.pendientes,stock:e.stock,maquinas:e.maquinas,movimientos:orden};
}
const cab='Clave;Concepto;Fecha;Hora;Importe;Cómo se sabe;Con qué se paga;Código;Dónde;Caso;Estado;Qué incluye;Anotado;Quién;De dónde sale'.split(';');
const generar=r=>{
 const filas=[cab],sello=fechaES(r.anotado)+' '+hora(r.anotado);
 const alta=(clase,concepto,f,h,n,codigo,donde='',estado='',incluye='')=>{
   filas.push([clase,concepto,f,h,cent(n),'calculado','cuenta',base+codigo,donde,'',estado,incluye,sello,'Arquitecto Contable','Cierre conciliado de ensayo']);
 };
 for(const c of r.cuentas)alta('corte','Saldo de cierre',fechaES(c.cuando),hora(c.cuando),c.importe,c.id,c.donde,'',c.id==='TIENDA'?'caja 31/12/2026 tarde':'');
 alta('cambio','Cambio protegido',fechaES(r.cerrado),hora(r.cerrado),r.protegido,'CAMBIO','estanco');
 for(const p of r.pendientes){
   if(['soporte','tarjeta'].includes(p.tipo))continue;
   const nota=p.tipo!=='reserva'?'':p.momento==='antes'?'Reserva anterior a la saca del '+fechaES(r.saca.vence)+'. Sin día exacto. No pagado.':'Resto posterior a la saca. Sin día exacto. No pagado.';
   alta(p.tipo==='reserva'?'pago':p.tipo,p.tipo==='saca'?'Pedido a Logista':p.concepto,p.vence?fechaES(p.vence):'','',p.importe,p.id,'','pendiente',nota);
 }
 return filas;
};
// Los asientos del 31 se conservan dentro del documento de cierre.
// Solo los saldos y obligaciones que continúan se convierten en filas de apertura.
// Usar la misma normalización de identificadores que el lector del registro.
const esInicio=x=>plano(x[7]).startsWith(plano(base))||plano(x[14])==='cierre conciliado de ensayo';
export const esDelTraslado=c=>plano(c).startsWith(plano(base));
// La misma referencia escrita con otros signos, espacios o mayúsculas es la misma referencia.
const referencia=t=>plano(t).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Quitando también los separadores: «VALE-1:L1» y «VALE1L1» casi seguro son lo mismo.
const pegada=t=>referencia(t).replace(/ /g,'');
// «Independiente de CÓDIGO» (varios, con comas) confirma que es otra operación distinta de esas.
// «Independiente», sin más, solo la separa del traslado y de una obligación pendiente igual.
export function independienteDe(t){
 const s=plano(t),m=/^independiente del? (.+)$/.exec(s);
 if(s!=='independiente'&&!m)return null;
 const xs=new Set(m?m[1].split(',').map(x=>x.trim()).filter(Boolean):[]);
 return {codigos:[...xs],nombra:c=>xs.has(plano(c)),de:c=>!m||xs.has(plano(c))};
}
// En una obligación pendiente, «corrección, independiente de CÓDIGO» corrige y aclara a la vez.
const corregirYAclarar=/^correccion,? (independiente del? .+)$/;
const sinCodigo=x=>canon(x.map((s,i)=>i===7?'':plano(s)));
// Una referencia de origen identifica una operación (documento y línea).
// Ni la hora de anotación ni un código local nuevo crean una segunda operación.
// Devuelve, por código, las operaciones de las que se ha confirmado que es distinta y siguen como estaban.
export function verificarOperaciones(tabla,cerrado=''){
 const cabecera=tabla[0].map(plano),col=s=>cabecera.indexOf(s);
 const [tipo,concepto,diaOp,horaOp,din,cod,estado,origen,sabe]=['clave','concepto','fecha','hora','importe','codigo','estado','de donde sale','como se sabe'].map(col);
 const [quien,anotado]=['quien','anotado'].map(col),usos=new Map(),historia=new Map(),pendientes=new Map(),activos=new Map(),acreditados=new Map();
 // `documentos`: dos procedencias casi iguales ya aclaradas. Vale mientras no cambie ninguna de las dos.
 // `vuelta`: cuántas veces ha cambiado la procedencia de cada código. Volver a la de antes es otra vuelta y hay que aclararla otra vez.
 // `parejas`: dos operaciones confirmadas como distintas. Vale mientras no cambie, se corrija ni se anule ninguna.
 const documentos=new Set(),parejas=new Map(),version=new Map(),vuelta=new Map(),par=(a,b)=>JSON.stringify([a,b].sort());
 // Una procedencia ya usada no vale para otro código. Si solo cambian los separadores, hay que aclararlo.
 const libre=(m,de,k,f,aclara,texto)=>{
   for(const u of m.get(pegada(de))??[]){
     if(u.k===k)continue;
     exige(u.de!==de,texto);
     const los=par(JSON.stringify([k,de,vuelta.get(k)]),JSON.stringify([u.k,u.de,u.v]));
     if(aclara?.nombra(u.k))documentos.add(los);
     exige(documentos.has(los),'Procedencia casi igual en dos operaciones ('+f[cod]+' y '+u.k.toUpperCase()+'). Escribir documento y línea completos o confirmar que son distintas');
   }
 };
 const usa=(m,de,k)=>{const xs=m.get(pegada(de))??[];const v=vuelta.get(k);if(!xs.some(u=>u.k===k&&u.de===de&&u.v===v))m.set(pegada(de),[...xs,{k,de,v}])};
 for(const [n,f] of tabla.entries()){
   if(!n)continue;
   const k=plano(f[cod]),cl=plano(f[tipo]),est=plano(f[estado]);
   const de=referencia(f[origen]);
   const hecho=['pago','prestamo','gasto','saca'].includes(cl)&&est==='pagado'||['ingreso','prestamo'].includes(cl)&&est==='cobrado';
   const importe=aCentimos(f[din]),marca=JSON.stringify([cl,plano(f[concepto]),importe]);
   // Todo menos quién lo anota, cuándo y cómo se sabe. Confirmar una operación no la cambia.
   const ficha=JSON.stringify(f.map((x,i)=>i===din?importe:i===origen?de:[sabe,quien,anotado].includes(i)?'':plano(x)));
   const anterior=k&&historia.get(k);
   if(k)vuelta.set(k,(vuelta.get(k)??0)+(anterior&&anterior.de!==de?1:0));
   const doble=est==='pendiente'&&corregirYAclarar.exec(plano(f[sabe])),corrige=Boolean(doble)||plano(f[sabe])==='correccion',aclara=independienteDe(doble?doble[1]:f[sabe]);
   if(est==='anulado'){
     exige(anterior&&anterior.est!=='anulado'&&de&&de===anterior.de&&marca===anterior.marca,
       'La anulación debe identificar el movimiento anterior, su procedencia y el mismo importe');
   }
   if(anterior?.est==='pendiente'&&(est==='pagado'||est==='cobrado')){
     exige(anterior.marca===marca,'Pago sin correspondencia con el concepto o el importe pendientes. Revisa la operación original');
   }
   if(k&&anterior?.est==='pendiente'&&est==='pendiente'&&!corrige){
     exige(anterior.marca===marca&&de===anterior.de,'La misma obligación cambia de identidad sin una corrección enlazada');
   }
   if(est==='pendiente'&&['pago','prestamo','saca'].includes(cl)){
     exige(k&&de,'Obligación sin correspondencia. Falta su código o la referencia de origen');
     libre(usos,de,k,f,aclara,'Una operación pagada figura otra vez como pendiente con otro código');
     if(de!=='cierre conciliado de ensayo'){
       libre(acreditados,de,k,f,aclara,'La misma obligación aparece con dos códigos');
       usa(acreditados,de,k);
     }
     pendientes.set(k,marca);
   }
   if(hecho){
     exige(k&&de&&de!=='cierre conciliado de ensayo','Pago o cobro sin código y origen comprobable. Revisar la línea '+(n+1));
     exige(/^\d\d\/\d\d\/\d{4}$/.test(f[diaOp])&&/^([01]\d|2[0-3]):[0-5]\d$/.test(f[horaOp]),'Falta la fecha u hora efectiva de una operación');
     const cuando=instante(f[diaOp].split('/').reverse().join('-')+'T'+f[horaOp]);
     exige(!cerrado||cuando>cerrado,'Movimiento anterior o simultáneo al cierre. Conciliar con su original');
     exige(Number.isSafeInteger(importe)&&importe>0,'Falta el importe de una operación');
     libre(usos,de,k,f,aclara,'Procedencia repetida en dos operaciones. Revisar documento y línea');
     exige(!anterior?.hecho||anterior.de===de&&(corrige||aclara&&anterior.ficha===ficha),'Operación repetida o sin correspondencia con su corrección');
     libre(acreditados,de,k,f,aclara,'Esta referencia pertenece a otra obligación');
     usa(usos,de,k);activos.set(k,{marca,n,distinto:aclara});
   }else if(k){
     exige(!anterior?.hecho||est==='anulado'&&de===anterior.de,'Se intenta sustituir un movimiento ya realizado sin anulación enlazada');
     activos.delete(k);
   }
   if(k){
     if(!anterior||anterior.est==='anulado'||anterior.ficha!==ficha||corrige)version.set(k,n);
     // Solo se confirma frente a una operación que ya está apuntada y no está anulada.
     if(est!=='anulado')for(const c of aclara?.codigos??[])
       if(c!==k&&historia.has(c)&&historia.get(c).est!=='anulado')parejas.set(par(k,c),[[k,version.get(k)],[c,version.get(c)]]);
     historia.set(k,{hecho,de,marca,ficha,est});
   }
 }
 const sinPagar=[...pendientes].filter(([p,m])=>!activos.has(p)&&historia.get(p)?.est==='pendiente'&&historia.get(p).marca===m);
 for(const [k,a] of activos){
   exige(pendientes.has(k)||sinPagar.every(([p,m])=>m!==a.marca||a.distinto?.de(p)),'Pago sin correspondencia con su pendiente. Revisar la referencia de la línea '+(a.n+1));
 }
 const separadas=new Map();
 for(const p of parejas.values())if(p.every(([k,v])=>version.get(k)===v))
   for(const [a,b] of [[p[0][0],p[1][0]],[p[1][0],p[0][0]]])separadas.set(a,[...separadas.get(a)??[],b]);
 return separadas;
}
function contrastarRegistro(r,bytes){
 const filas=csv(bytes),fin=filas.pop(),esperadas=generar(r);
 exige(fin?.length===2&&fin[0]==='fin'&&fin[1]===String(filas.length-1),'El registro de apertura está incompleto');
 igualdad(filas.slice(0,esperadas.length),esperadas,'El traspaso ha cambiado de contenido o de destino');
 const porCodigo=new Map(esperadas.slice(1).map(l=>[l[7],l]));
 const cerradas=new Set(), firmas=new Set(esperadas.slice(1).map(sinCodigo));
 for(const x of filas.slice(esperadas.length)){
   exige(x.length===cab.length,'Fila posterior al traspaso incompleta');
   exige(!firmas.has(sinCodigo(x)),'Fila de apertura repetida con otro código');
   if(!esInicio(x)){
     if(plano(x[10])==='pendiente'&&x[2]&&['pago','prestamo','saca'].includes(plano(x[0])))
       exige(fecha(x[2].split('/').reverse().join('-'))>=enero,'Un vencimiento del ejercicio cerrado requiere su referencia en el traslado. Revisa la relación anterior');
     continue;
   }
   const anterior=porCodigo.get(x[7]);
   exige(anterior&&!cerradas.has(x[7])&&anterior[10]==='pendiente'&&x[10]==='pagado'&&
     x[0]===anterior[0]&&x[1]===anterior[1]&&x[4]===anterior[4]&&/^\d\d\/\d\d\/(?:2026|2027)$/.test(x[2])&&
     /^([01]\d|2[0-3]):[0-5]\d$/.test(x[3]),'Fila de apertura repetida o pago sin correspondencia');
   const hecho=instante(fecha(x[2].split('/').reverse().join('-'))+'T'+x[3]);
   exige(hecho>r.cerrado,'Pago ya incluido o anterior al corte. Conciliar el cierre original');
   exige(plano(x[14])&&plano(x[14])!=='cierre conciliado de ensayo','Falta la procedencia del pago posterior');
   cerradas.add(x[7]);firmas.add(sinCodigo(x));
 }
 verificarOperaciones(filas,r.cerrado);
}
export function ejercicioDe(lecturas){
 const docs=lecturas.filter(l=>l.tipo==='ejercicio');
 if(!docs.length)return null;
 const m=porUnico(docs);
 return cierreEjercicio(m);
}
function porUnico(docs){
 let dato;
 for(const d of docs){
   exige(d.datos?.formato==='estanco-ejercicio-1'&&d.datos.registros?.length===1,'Se esperaba un solo cierre por ejercicio');
   const e=d.datos.registros[0];if(dato)igualdad(dato,e,'Hay dos cierres distintos para el ejercicio');else dato=e;
 }
 return dato;
}
export function verificarTraspaso(lecturas,bytes){
 const documentos=lecturas.filter(x=>x.tipo==='ejercicio');
 if(!documentos.length){exige(!csv(bytes).some(esInicio),'Falta el documento de cierre que justifica la apertura');verificarOperaciones(csv(bytes).slice(0,-1));return}
 const r=ejercicioDe(lecturas);contrastarRegistro(r,bytes);
}
export async function prepararTraspaso(origen,previo=null){
 const e=structuredClone(origen);
 const resumen=cierreEjercicio(e);
 const original=canon({formato:'estanco-ejercicio-1',registros:[e]});
 const huella=await huellaCompleta(codificar(original));
 if(previo){
   exige(previo.huella===huella&&previo.original===original,'Ya existe otro cierre. Conciliar antes de modificarlo');
   contrastarRegistro(resumen,codificar(previo.registro));
   return {...previo,resumen,nuevo:false};
 }
 const filas=generar(resumen);
 const registro='\ufeff'+filas.map(f=>f.join(';')).join('\r\n')+'\r\nfin;'+(filas.length-1)+'\r\n';
 contrastarRegistro(resumen,codificar(registro));
 return {original,huella,registro,resumen,nuevo:true};
}
