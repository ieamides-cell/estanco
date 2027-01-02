// Consulta privada, sin entradas bancarias ni acciones sobre los originales.
import {euros,aCentimos,sumarDias} from './dinero.js';
const $=n=>document.getElementById(n);
function el(tag,txt='',cls=''){
 const e=document.createElement(tag);if(cls)e.className=cls;
 if(txt!==''&&txt!=null)e.textContent=String(txt);return e;
}
const dinero=n=>Number.isSafeInteger(n)?euros(n):'Sin dato';
const fecha=f=>f.slice(0,10).split('-').reverse().join('/');
const dia=f=>fecha(f).slice(0,5);
const local=s=>s==='tienda'?'Tienda':s;
function par(label,valor,resalta=false){
 const r=el('div','','r15par'+(resalta?' r15fuerte':''));
 r.append(el('span',label),el('strong',valor));return r;
}
function caja(titulo,sub){
 const nodo=el('details','','r15tarjeta'),resumen=el('summary');
 resumen.append(el('strong',titulo),el('small',sub));nodo.append(resumen);return nodo;
}
function elegir(destino,titulo,opciones,refrescar){
 const l=el('label',titulo,'r15filtro'),s=el('select');
 for(const [id,nombre] of opciones){const op=el('option',nombre);op.value=id;s.append(op)}
 s.addEventListener('change',()=>refrescar(s.value));l.append(s);destino.append(l);return s;
}
function limitar(zona,lista,dibuja){
 let i=0;
 const boton=el('button','Ver más','suave corto');boton.type='button';
 const sumar=()=>{
  boton.remove();const fin=Math.min(i+12,lista.length);
  for(;i<fin;i++)zona.append(dibuja(lista[i]));
  if(i<lista.length)zona.append(boton);
 };
 boton.addEventListener('click',sumar);
 if(!lista.length)zona.append(el('p','No hay movimientos con este filtro.','nota'));else sumar();
}
function asiento(a,diario){
 const esPago=a.tipo==='pago';
 const titulo=esPago?'Pago · '+a.movimiento:(a.rectifica?'Rectificación':'Factura')+' · '+a.serie+' '+a.numero;
 const z=caja(titulo,fecha(a.operacion)+' · '+dinero(a.total));
 z.append(par('Asiento',a.id),par('Operación',fecha(a.operacion)),par('Contabilización',fecha(a.fechaAsiento)));
 if(esPago){
  for(const x of a.aplicaciones)z.append(par('Aplicado a '+x.factura,dinero(x.importe)));
  z.append(el('p','El pago ya figura en el registro y no se vuelve a restar.','nota'));
 }else{
  z.append(par('Emisor',a.emisor),par('Expedición',fecha(a.expedicion)),par('Recepción',fecha(a.recepcion)),
    par('Periodo fiscal',a.periodo?.valor??'Por revisar',!a.periodo));
  if(a.periodo)z.append(par('Criterio',a.periodo.criterio));
  if(a.rectifica)z.append(par('Rectifica el asiento',a.rectifica));
  z.append(par('Base',dinero(a.base)),par('Cuota',dinero(a.cuota)),par('Recargo',dinero(a.recargo)),
    par(a.naturaleza==='mercancia'?'Coste de mercancía':'Gasto',dinero(a.total),true));
  for(const x of a.stock)z.append(par('Artículo '+x.articulo+' · '+x.documento+' / '+x.linea,String(x.unidades)+' ud.'));
  for(const ab of diario.asientos.filter(p=>p.tipo==='pago'))for(const x of ab.aplicaciones)
    if(x.factura===a.id)z.append(par('Pago '+ab.movimiento,dinero(x.importe)));
  for(const x of diario.asientos.filter(q=>q.rectifica===a.id))z.append(par('Rectificación '+x.id,dinero(x.total)));
  const saldo=diario.saldos.find(x=>x.factura===a.id);
  if(saldo)z.append(par(saldo.pendiente<0?'Abono por revisar':'Pendiente según el diario',dinero(Math.abs(saldo.pendiente)),true));
 }
 for(const l of a.lineas)z.append(par((l.debe?'Debe':'Haber')+' · '+l.cuenta,dinero(l.debe||l.haber)));
 z.append(par('Justificante','Línea '+a.justificante.linea));
 const sello=caja('Ver referencia del original',a.justificante.huella.slice(0,12)+'…');
 sello.append(el('code',a.justificante.huella));z.append(sello);
 return z;
}
function pintarFiscal(f){
 const zona=$('consultaFiscal'),c=$('estadoFiscal');zona.replaceChildren();
 const porVer=new Set(f.pendientes.map(x=>x.id));
 c.textContent=f.asientos.length+' asientos · '+(porVer.size?porVer.size+' por revisar':'Debe y haber cuadrados');
 zona.append(el('p','Diario auxiliar del estanco. Los pagos enlazados ya están incluidos en el disponible.','nota'));
 const sumas=el('div','','r15saldo');
 sumas.append(par('Debe',dinero(f.total.debe)),par('Haber',dinero(f.total.haber)));
 zona.append(sumas);
 if(f.sinEnlace?.length){
  const aparte=caja('Justificantes sin asiento',f.sinEnlace.length+' por enlazar');
  aparte.append(el('p','Se conservan para revisar. Todavía no afectan al diario.','nota'));
  for(const s of f.sinEnlace)aparte.append(par(fecha(s.operacion)+' · '+s.tipo,s.huella.slice(0,12)+'… / '+s.linea));
  zona.append(aparte);
 }
 for(const x of f.pendientes.filter(x=>x.motivo.includes('abono')))zona.append(el('p',x.id+' · '+x.motivo,'duda'));
 const lista=el('div'),op=[['todo','Todos los asientos'],['revision','Por revisar'],['pago','Pagos'],['rectificacion','Rectificaciones']];
 for(const p of new Set(f.asientos.map(a=>a.periodo?.valor).filter(Boolean)))op.push([p,'Periodo '+p]);
 const ver=tipo=>{
   lista.replaceChildren();
   const xs=f.asientos.filter(a=>tipo==='todo'||(tipo==='revision'?porVer.has(a.id):a.tipo===tipo||a.periodo?.valor===tipo));
   limitar(lista,[...xs].reverse(),a=>asiento(a,f));
 };
 elegir(zona,'Mostrar',op,ver);zona.append(lista);ver('todo');
}
function detalleEvidencia(z,e,nombre){
 if(!e)return;
 const dias=e.dias.length?e.dias.map(dia).join(' · '):'Sin jornadas comparables';
 z.append(par('Base '+nombre,e.n+(e.n===1?' jornada':' jornadas')+' · '+e.metodo),
          par('Días '+nombre,dias));
 if(e.errorPB!==null)z.append(par('Error histórico diciembre · '+nombre,(e.errorPB/100).toLocaleString('es-ES',{maximumFractionDigits:1})+' % (días completos, estimación de un día para otro)'));
 if(e.pocaFiabilidad)z.append(el('p','Poca fiabilidad: '+nombre+'. Usa el escenario bajo y revisa cuando llegue la venta real.','duda'));
}
function detallePlan(p){
 const z=caja(dia(p.dia)+' · '+local(p.local),p.cerrado&&p.real==null?'Cerrado':p.completa?'Venta real · '+dinero(p.real):'Normal · '+dinero(p.normal));
 z.append(par('Versión propia','v'+p.version+' · '+fecha(p.hecha)+' '+p.hecha.slice(11)),
  par('Calendario',p.calendario),par('Jornada',p.motivo),par('Venta normal',dinero(p.normal)),par('Si se vende poco',dinero(p.poco)));
 for(const t of p.turnos??[]){
   z.append(par('Turno '+t.turno+' · venta normal / baja',dinero(t.normal)+' / '+dinero(t.poco)));
   if(t.cajaNormal!==undefined)z.append(par('Efectivo previsto · normal / bajo',dinero(t.cajaNormal)+' / '+dinero(t.cajaPoco)));
   detalleEvidencia(z,t.evidencia,t.turno);
 }
 detalleEvidencia(z,p.evidencia,local(p.local));
 if(p.comparables.length&&!p.evidencia&&!p.turnos?.some(t=>t.evidencia))z.append(par('Días comparables',p.comparables.map(dia).join(' · ')));
 if(p.previa){
   z.append(par('Normal anterior · v'+p.previa.version,dinero(p.previa.normal)),
     par('Baja anterior · v'+p.previa.version,dinero(p.previa.poco)));
 }
 if(p.real!=null){
   z.append(par(p.completa?'Venta real':'Vendido hasta ahora',dinero(p.real),true),
     par('Resto con venta normal',dinero(p.restoNormal)),par('Resto con venta baja',dinero(p.restoPoco)));
   if(p.completa)z.append(el('p','La venta ha sustituido a la previsión de este día.','nota'));
 }
 return z;
}
function pintarPlanes(p){
 const zona=$('consultaPlanes'),estado=$('estadoPlanes');zona.replaceChildren();
 const xs=p.filas,h=p.historial,anteriores=p.motorHeredado;
 estado.textContent=h.length?(h.length===1?'Una versión propia':h.length+' versiones propias')+(anteriores.length?' · Motor aparte':''):'Heredadas del Motor';
 if(xs.length){
  zona.append(el('p','La cuenta usa una sola previsión por establecimiento y día. En máquinas se distingue lo vendido de lo que se podrá recoger antes de la saca.','nota'));
  const porLocal=[...new Set(xs.map(x=>x.local))],lista=el('div');
  const ver=n=>{
    lista.replaceChildren();
    limitar(lista,xs.filter(x=>n===''||x.local===n),detallePlan);
  };
  elegir(zona,'Establecimiento',[['','Todos'],...porLocal.map(x=>[x,local(x)])],ver);
  zona.append(lista);ver('');
 }
 if(h.length){
   const todas=caja('Versiones conservadas','Fecha, calendario y escenarios');
   for(const v of [...h].reverse()){
     const grupo=caja(v.serie+' · v'+v.version,fecha(v.hecha)+' '+v.hecha.slice(11)+' · '+v.calendario);
     const detalle=el('div');grupo.append(detalle);
     grupo.addEventListener('toggle',()=>{if(grupo.open&&!detalle.childElementCount)limitar(detalle,v.filas,detallePlan)});
     todas.append(grupo);
   }
   zona.append(todas);
 }
 if(anteriores.length){
  const guardadas=caja('Motor heredado','Referencia para comparar');
  guardadas.append(el('p','Solo se utiliza donde no hay una previsión propia para el día y establecimiento.','nota'));
  limitar(guardadas,anteriores,x=>par((x.dia?dia(x.dia):'Sin fecha')+' · '+local(x.local)+' · '+(x.escenario||'normal'),dinero(x.importe)));
  zona.append(guardadas);
 }
}
// Herramienta opcional en la copia. Una vista previa no escribe en el registro ni en la caja.
function editorPlan(d,edicion){
 const editor=caja('Preparar una previsión','Hasta la próxima saca');
 const hoy=d.ahora.slice(0,10),fin=sumarDias(d.saca.pago.slice(0,10),-1);
 const opciones=[['tienda','Tienda'],...[...new Set((d.huchas??[]).filter(h=>!h.junto).map(h=>h.maquina))].map(n=>[n,n])];
 let candidata=null,turno=0;
 const importes=el('div'),estado=el('p','','nota'),muestra=el('div');
 const probar=el('button','Ver antes de guardar','suave'),guardar=el('button','Guardar versión en la copia');
 probar.type=guardar.type='button';guardar.hidden=true;
 estado.setAttribute('role','status');
 function limpiar(){turno++;candidata=null;guardar.hidden=true;muestra.replaceChildren();estado.textContent=''}
 const donde=elegir(editor,'Establecimiento',opciones,limpiar);
 const metodo=elegir(editor,'Cómo calcular',[['comparables','Cuatro días comparables'],['patron','Importes por día abierto']],x=>{
   limpiar();importes.hidden=x!=='patron';
 });
 function campo(z,t,tipo,valor){
   const l=el('label',t),i=el('input');i.type=tipo;i.value=valor;
   if(tipo==='date'){i.min=hoy;i.max=fin}else{i.inputMode='decimal';i.autocomplete='off'}
   i.addEventListener('input',limpiar);l.append(i);z.append(l);return i;
 }
 const desde=campo(editor,'Desde','date',hoy),hasta=campo(editor,'Hasta','date',fin);
 const normal=campo(importes,'Venta normal por día (€)','text',''),poco=campo(importes,'Si se vende poco (€)','text','');
 importes.hidden=true;editor.append(importes,el('p','Se aplican los cierres del calendario. La vista previa no cambia la saca.','nota'),probar,estado,muestra,guardar);
 probar.addEventListener('click',async()=>{
   limpiar();const n=turno;
   probar.disabled=true;
   try{
    if(desde.value<hoy||hasta.value>fin||desde.value>hasta.value)throw Object.assign(Error('Revisa el intervalo antes de la saca.'),{corte:true});
    const p=await edicion.crear({local:donde.value,desde:desde.value,hasta:hasta.value,metodo:metodo.value,
      normal:aCentimos(normal.value),poco:aCentimos(poco.value)});
    if(turno!==n||!editor.isConnected)return;
    const g=p.datos.generadas[0];
    estado.textContent='Vista previa · v'+g.version+' · '+g.filas.length+(g.filas.length===1?' día':' días');
    limitar(muestra,g.filas,detallePlan);
    candidata=p;guardar.hidden=false;
   }catch(e){if(n===turno)estado.textContent=e.corte?e.message:'No se ha podido generar la hipótesis.'}
   finally{probar.disabled=false}
 });
 guardar.addEventListener('click',async()=>{
   if(!candidata)return;
   guardar.disabled=true;probar.disabled=true;
   try{
      await edicion.guardar(candidata);
      limpiar();estado.textContent='Versión guardada en la copia.';
   }catch(e){estado.textContent=e.corte?e.message:'No se ha guardado. Revisa el último corte y vuelve a probar.'}
   finally{guardar.disabled=false;probar.disabled=false}
 });
 return editor;
}
function pintarCierre(r){
 const z=$('consultaCierre');z.replaceChildren();
 $('estadoCierre').textContent='Ensayo · '+r.operaciones+' operaciones del '+fecha(r.fecha);
 z.append(el('p','Copia de ensayo. El ejercicio real sigue sin abrir.','nota'),
   par('Última venta',fecha(r.ultimaVenta)+' · '+r.ultimaVenta.slice(11)),
   par('Última Z',String(r.ultimaZ)),par('Cierre',fecha(r.cerrado)+' · '+r.cerrado.slice(11)),
   par('Incorporado',fecha(r.anotado)+' · '+r.anotado.slice(11)),
   par('Disponible al cierre',dinero(r.disponible),true));
 const efectivo=caja('Dinero por ubicación','Huchas incluidas una vez');
 for(const c of r.cuentas)efectivo.append(par(c.donde+' · '+c.cuando.slice(11)+(c.ultimo!=null?' · último apunte '+c.ultimo:''),dinero(c.importe)));
 efectivo.append(par('Total con el cambio de tienda',dinero(r.bruto)),par('Cambio protegido de la tienda',dinero(r.protegido)),
   par('Huchas ya incluidas',dinero(r.huchas)),
   el('p','Los tubos y el resto de la dotación de las máquinas se muestran aparte. El cambio utilizable pasa al disponible solo cuando se retira y se registra.','nota'));
 for(const m of r.maquinas)efectivo.append(par(m.nombre+' · tubos',dinero(m.tubos)),par(m.nombre+' · otro cambio',dinero(m.cambio)));
 efectivo.append(par('Dotación fija de las máquinas',dinero(r.cambioMaquinas.fijo)),par('Utilizable al retirar',dinero(r.cambioMaquinas.utilizable)));
 const stock=caja('Existencias al cierre','Por ubicación, a coste y a precio de venta en tienda');
 const nombre=k=>k==='TIENDA'?'Tienda':r.maquinas.find(m=>m.id===k)?.nombre;
 for(const f of r.porSitio){
   const u=caja(nombre(f.sitio),dinero(f.pvp)+' a PVP · '+f.unidades+' uds.');
   u.append(par('A coste',dinero(f.coste)),par('A PVP de tienda',dinero(f.pvp)));
   for(const x of r.stock.filter(x=>x.sitio===f.sitio))u.append(par(x.articulo+' · '+x.final+' uds.',dinero(x.final*x.pvp)));
   stock.append(u);
 }
 stock.append(el('p','El valor del género no forma parte del efectivo.','nota'),par('Retiradas para casa en especie',dinero(r.totales.paraCasa)));
 const pagos=caja('Obligaciones y reservas','Antes de la saca · '+dinero(r.antesSaca));
 for(const x of r.pendientes){
   if(['soporte','tarjeta'].includes(x.tipo))continue;
   const nota=x.vence?fecha(x.vence):x.momento==='antes'?'antes de la saca':'después de la saca';
   pagos.append(par(x.concepto+' · '+nota,dinero(x.importe)));
 }
 const verificar=caja('Pendiente de justificar o cobrar',r.porConfirmar.length+' referencias por revisar');
 for(const x of r.porConfirmar)verificar.append(par(x.concepto+' · '+(x.movimiento??x.venta),dinero(x.importe)));
 verificar.append(el('p','El cargo ya pagado no se descuenta otra vez. La tarjeta queda fuera del disponible hasta su abono bancario.','nota'));
 const movimientos=caja('Operaciones del 31',r.originales+' documentos de origen');
 const tipos={venta:'Venta',terceros:'Terceros',traslado:'Traslado',ingreso:'Ingreso',pago:'Pago',gasto:'Gasto',reposicion:'Reposición',casa:'Retirada para casa',entrega:'Entrega'};
 limitar(movimientos,r.movimientos,m=>par(m.cuando.slice(11)+' · '+tipos[m.tipo]+' · '+m.documento+' / '+m.linea,m.importe?dinero(m.importe):m.unidades+' uds.'));
 z.append(efectivo,stock,pagos,verificar,movimientos);
}
export function pintarExpediente(d,edicion=null){
 const permite=edicion&&d?.saca?.pago&&d.saca.pago.slice(0,10)>d.ahora.slice(0,10);
 const hayFiscal=!!(d?.fiscal?.asientos.length||d?.fiscal?.sinEnlace?.length),hayPlanes=!!(permite||d?.hipotesis?.historial.length||d?.hipotesis?.motorHeredado.length);
 for(const [id,hay,accion,sub,contenido] of [
   ['cierreEjercicio',!!d?.ejercicio,()=>pintarCierre(d.ejercicio),'estadoCierre','consultaCierre'],
   ['diarioFiscal',hayFiscal,()=>pintarFiscal(d.fiscal),'estadoFiscal','consultaFiscal'],
   ['planesPropios',hayPlanes,()=>{
      pintarPlanes(d.hipotesis);
      if(permite){
        if(!d.hipotesis.historial.length&&!d.hipotesis.motorHeredado.length)$('estadoPlanes').textContent='Preparar la primera versión';
        $('consultaPlanes').append(editorPlan(d,edicion));
      }
   },'estadoPlanes','consultaPlanes']]){
   const nodo=$(id);nodo.hidden=!hay;
   if(hay)accion();
   else{nodo.querySelector('details').open=false;$(sub).textContent='';$(contenido).replaceChildren()}
 }
}
