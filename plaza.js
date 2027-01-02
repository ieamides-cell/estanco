// Pantalla de inicio. Solo transforma en vistas los resultados del mismo cálculo.
import { camino } from './camino.js';
import { fotoCiclo, compararCiclo } from './ciclo.js';
import { euros, dia, corta, sumarDias } from './dinero.js';
import { compararVentas } from './ritmo.js';

const $=id=>document.getElementById(id);
const el=(tag,cls='',t='')=>{const x=document.createElement(tag);if(cls)x.className=cls;if(t!==''&&t!=null)x.textContent=t;return x};
const svg=(tipo,attrs={})=>{const x=document.createElementNS('http://www.w3.org/2000/svg',tipo);for(const [k,v] of Object.entries(attrs)) x.setAttribute(k,v);return x};
const btn=(t,cls,f)=>{const a=el('button',cls,t);a.type='button';a.addEventListener('click',f);return a};
const hora=t=>t?.slice(11,16)||'';
const money=n=>Number.isSafeInteger(n)?euros(n):'Pendiente';
const fecha=(t,format={weekday:'long',day:'numeric',month:'long'})=>{if(!t)return '';const f=new Date(dia(t)+'T12:00Z');if(Number.isNaN(f.getTime()))return '';const s=new Intl.DateTimeFormat('es-ES',{timeZone:'UTC',...format}).format(f);return s[0].toUpperCase()+s.slice(1)};
const iconos={
 tienda:'M3 10v10h18V10M8 20v-6h5v6M2 9l2-6h16l2 6q-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0ZM8 3 7 9m5-6v6m4-6 1 6',
 maquinas:'M5 3h14v18H5zM8 6h8v6H8zM8 16h8M9 19h6M10 6v6m3-6v6',
 otros:'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
 caja:'M3 13h18v7H3zM6 13l1-6h10l1 6M10 4h6M13 4v3M10 16.5h4',
 stock:'m3 7 9-5 9 5-9 5zM3 7v10l9 5 9-5V7m-9 5v10M7.5 4.5l9 5v4',
 aviso:'M12 8v5m0 4h.01M10 4 2.5 18q-1 2 2 2h15q3 0 2-2L14 4q-2-3-4 0Z',
 flecha:'m9 6 6 6-6 6'
};
const icon=k=>{const a=svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});a.append(svg('path',{d:iconos[k]}));return a};
const num=n=>new Intl.NumberFormat('es-ES',{useGrouping:'always'}).format(n);
function fila(k,label,value,note=''){
  const row=el('div','filaDia'), badge=el('div','selloDia '+k),nombre=el('div','conceptoDia');
  badge.append(icon(k));nombre.append(el('span','',label));
  if(note)nombre.append(el('small','',note));
  row.append(badge,nombre,el('strong','privado',value));
  return row;
}
function detalle(n,txt){
 const p=el('div','detalleDia');p.append(el('span','',txt),el('strong','privado',money(n)));return p;
}
const instante=t=>t?[corta(t),hora(t)].filter(Boolean).join(' · '):'Sin fecha';
function inventario(j,d) {
 const s=j.stock,m=j.maquinas,c=j.residual;
 if(!s&&!m&&!c)return;
 const nota=t=>d.append(el('p','nota privado',t));
 d.append(el('h3','divisorStock','Lo que queda a precio de tienda'));
 nota('Mercancía a precio de venta. No se suma al disponible ni a la previsión de cobros.');
 if(s){
   d.append(detalle(s.valor,'Tienda · '+instante(s.fecha)));
   nota([s.uds!=null?num(s.uds)+' unidades':'',s.refs!=null?num(s.refs)+' referencias':''].filter(Boolean).join(' · '));
   d.append(detalle(s.tabaco,'De la tienda, tabaco'));
   if(Number.isSafeInteger(s.tabaco)&&Number.isSafeInteger(s.valor))d.append(detalle(s.valor-s.tabaco,'Otros artículos con precio'));
   if(s.sinPrecio?.length)nota('Sin precio de venta positivo · '+s.sinPrecio.map(x=>x.nombre+' ('+x.unidades+')').join(', ')+'. Solo se suma lo valorado.');
   for(const x of s.negativas??[])nota(x.nombre+' · '+x.unidades+' uds. Ya descontadas. Revisar la diferencia.');
 }
 if(m){
   d.append(detalle(m.valor,'Máquinas en servicio · '+instante(m.fecha)));
   for(const x of m.activas){
     d.append(detalle(x.valor,x.nombre+(x.uds!=null?' · '+num(x.uds)+' uds.':'')));
     if(x.diferencia)nota('Las referencias y el informe de valor de '+x.nombre+' no coinciden. Revisar sus horas.');
   }
   if(m.venta!=null)nota('Con los precios de los propios dispensadores serían '+money(m.venta)+'. Es la misma mercancía valorada con otra tarifa.');
   else nota('Falta cotejar el detalle por producto con la tarifa de tienda.');
   for(const x of m.paradas)if(x.valor!==0)nota(x.nombre+' · '+money(x.valor)+' fuera de la suma por estar parada.');
   for(const t of m.dudas)nota(t);
 }
 if(s&&m){
   const tot=detalle(j.tabaco,'Tabaco de tienda y máquinas');tot.classList.add('sumaStock');d.append(tot);
   if(j.distintoDia)nota('Las fotos son de días distintos. Se muestran por separado.');
 }
 if(c){
   d.append(el('h3','divisorStock','Tabaco al pagar la saca del '+corta(c.pagada)));
   d.append(detalle(c.tienda,'Tienda · '+instante(c.fechaTienda)),detalle(c.maquinas,'Máquinas · '+instante(c.fechaGM)));
   const tot=detalle(c.total,'Residual del corte cero');tot.classList.add('sumaStock');d.append(tot);
   if(c.prestados)nota('Unidades prestadas ya descontadas · '+num(c.prestados));
   if(c.total==null)nota('Falta confirmar alguna de las fotos del corte. El listado de la mañana de la saca ya puede incluir el pedido nuevo.');
 }
}
function resumen(j){
 const a=$('resumenDia'); const opened=a.querySelector('details')?.open;
 a.replaceChildren();a.hidden=!j;
 if(!j)return;
 const cab=el('div','cabTarjeta');
 cab.append(el('h2','',j.fecha?'Última jornada':'Existencias'),el('span','fechaDia',fecha(j.fecha||j.stock?.fecha,{day:'numeric',month:'short'})));
 a.append(cab);
 if(j.fecha){
  a.append(fila('tienda','Tienda',money(j.tienda),'Ventas propias'),fila('maquinas','Máquinas',money(j.gm),j.gm==null?'Sin informe':!j.gmCompleto?'Periodo por confirmar':j.operaciones!=null?j.operaciones+' ventas':'Jornada completa'),fila('otros','Terceros',money(j.terceros),'Incluye recargas'),fila('caja','Caja teórica',money(j.caja),j.estado));
 }
 if(j.stock)a.append(fila('stock','Stock de tienda',money(j.stock.valor),
   (j.stock.sinPrecio?.length?'PVP conocido':'PVP')+' · '+instante(j.stock.fecha)));
 if(j.maquinas)a.append(fila('maquinas','Stock de máquinas',money(j.maquinas.valor),
   'PVP tienda · '+instante(j.maquinas.fecha)));
 const d=el('details','verDia'),titulo=el('summary','',j.fecha?'Ver el desglose':'Ver existencias');titulo.append(icon('flecha'));d.append(titulo);d.open=!!opened;
 if(j.fecha){
  d.append(detalle(j.total,'Ventas con terceros'),detalle(j.tarjetas!=null?-j.tarjetas:null,'Tarjeta'),detalle(j.fondos,'Movimientos de fondos'),detalle(j.caja,'Caja teórica'));
  d.append(el('p','nota','Las máquinas se cuentan aparte. Los movimientos de fondos ya se incluyen en la caja teórica.'));
  if(j.ultimaZ)d.append(el('p','nota','Última Z del '+corta(j.ultimaZ)+' a las '+hora(j.ultimaZ)+'.'));
  if(j.controlTickets){
    const t=j.controlTickets;
    d.append(el('p','nota',t.ok?num(t.tickets)+' tickets comprobados con la Z · '+num(t.abandonados)+' abandonados fuera de las ventas · '+num(t.rectificaciones)+(t.rectificaciones===1?' rectificación identificada.':' rectificaciones identificadas.'):'Revisar el diario y la Z. El detalle de las transacciones no cuadra.'));
    if(t.cruce?.ok)d.append(el('p','nota',num(t.lineas)+' líneas de venta comprobadas con '+num(t.cruce.productos)+' productos en unidades e importe.'));
  }
  if(j.detalleFondos?.revisar)d.append(el('p','nota','Falta comprobar el detalle del diario con el cierre. Los conceptos quedan pendientes.'));
  if(j.detalleFondos?.filas?.length){
    d.append(el('h3','divisorStock','Qué entró y salió de caja'));
    for(const x of j.detalleFondos.filas)d.append(detalle(x.importe,hora(x.cuando)+' · '+(x.concepto||'Concepto por comprobar')));
    d.append(el('p','nota','Estos movimientos ya están incluidos en la caja teórica. Los traslados entre caja, banco y cambio van aparte de los gastos.'));
  }
 }
 if(j.avance){
   const av=j.avance;
   d.append(el('h3','divisorStock','Venta orientativa de tienda'));
   d.append(el('p','nota','Ventas propias estimadas antes de la saca del '+corta(av.pago)+'. Solo se muestran días completos comparables a partir de mañana. No se suman al disponible.'));
   for(const f of av.filas)d.append(detalle(f.normal,corta(f.dia)+' · si se vende poco '+money(f.poco)));
   d.append(el('p','nota',av.control.nombre+' sobre cuatro días comparables. Error medio de '+money(av.control.error)+' en '+av.control.prueba+' días de prueba.'));
 }
 inventario(j,d);
 const doc=j.documentos;
 if(doc){
   d.append(el('h3','divisorStock','Documentos contrastados'));
   const n=t=>d.append(el('p','nota',t));
   if(doc.fichas){
     n(doc.justificados+' justificantes del buzón · '+doc.coincidencias+' con un posible apunte bancario. Cada cargo se descuenta una sola vez.');
     if(doc.conflictos)n('Por revisar · '+doc.conflictos+' recibos con datos que se contradicen.');
     if(doc.pendientes.length){
       for(const x of doc.pendientes)d.append(detalle(x.importe,'Recibo · límite '+corta(x.limite)));
       n('Son las fechas de los documentos. Hay que cotejarlas con el extracto y la previsión. No se crean cargos al leerlas.');
     }
   }
   for(const e of doc.entregas){
     d.append(detalle(e.importe,e.bien?'Entrega del '+corta(e.dia)+' · suma cotejada':'Entrega por revisar'));
     n(e.estado?'Estado en Strator · '+e.estado+'.':'Sin constancia de validación en Strator.');
   }
   if(doc.entregas.length)n('El listado y el detalle se comparan entre sí. Para confirmar el coste y el pago hacen falta la factura y el justificante.');
   if(doc.ajustes)n('Hay movimientos de stock. Una corrección por sí sola no acredita una retirada para casa.');
   if(doc.parcial)n('GM · '+doc.parcial.operaciones+' ventas en el informe parcial del '+corta(doc.parcial.fecha)+'. Queda fuera de las jornadas completas.');
   if(doc.stock){
     const x=doc.stock;
     n(x.ok?'Existencias comprobadas una a una · '+num(x.referencias)+' referencias.':x.aviso||'Revisar el detalle de existencias.');
     if(x.control){
       const c=x.control;
       n('Partida '+num(c.inicio)+' uds. · vendidas antes del primer listado '+num(c.previas)+' · entregas '+num(c.entregas)+' · ajustes '+num(c.movimientos)+' · ventas del día '+num(c.ventas)+' · ventas del siguiente '+num(c.posteriores)+'.');
       if(x.antesDeAbrir)n('Se toma el último listado como anterior a la apertura, según el horario de tienda.');
     }
     if(x.diferencias?.length)for(const y of x.diferencias.slice(0,8))n(y.nombre+' · esperadas '+num(y.previstas)+' uds. y leídas '+num(y.actuales)+'.');
   }
 }
 a.append(d);
}
const elegir=(b,on)=>b.setAttribute('aria-pressed',String(on));
let k='normal',elegido=null;
function contrasteRitmo(a,est,abierto){
 if(!est)return;
 const box=el('details','verCiclo avancePropio privado'),sum=el('summary','','¿Y si vendemos como otros días?');
 box.id='pruebaRitmo';box.open=!!abierto;sum.append(icon('flecha'));box.append(sum);a.append(box);
 const nota=t=>box.append(el('p','nota',t));
 if(est.filas.length){
   const valor=est.margen[k];
   box.append(el('h3','','Con los datos de venta propios'));
   const total=el('div','detalleDia');
   total.append(el('span','',k==='normal'?'Venta normal':'Si se vende poco'),el('strong','',saldoCiclo(valor.saldo)));
   total.classList.add('sumaStock');box.append(total);
   nota((valor.variacion===0?'El margen quedaría igual.':'El margen cambiaría en '+conSigno(valor.variacion)+'.')+' Es una prueba. La previsión de arriba se mantiene.');
   for(const x of est.metodos){
     const nom=x.local==='tienda'?'Tienda':x.local;
     box.append(el('h3','',nom));
     for(const f of est.filas.filter(f=>f.local===x.local)){
       box.append(detalle(f[k],corta(f.dia)+' · antes '+money(f.anterior[k])));
       nota('Días comparados · '+f.dias.map(t=>corta(t.dia)).join(', ')+'.');
     }
     nota(x.nombre+' de los cuatro últimos días de la semana comparables. Error medio de '+money(x.error)+' en '+x.prueba+' días reservados para comprobarlo.');
     if(k==='poco')nota('Se toma el menor de los cuatro importes. Se vendió menos en '+x.porDebajo+' de los '+x.prueba+' días de prueba.');
   }
   nota('Solo se cambian días futuros completos. En máquinas se respeta la recogida prevista. Se mantienen los mismos pagos, reservas y dinero de hoy.');
 }else nota('Todavía no hay suficientes jornadas completas comparables para calcular otra previsión.');
 if(est.faltan.length){
   nota('Se conserva la previsión de estas fechas.');
   for(const x of est.faltan)nota(corta(x.dia)+' · '+(x.local==='tienda'?'Tienda':x.local)+' · '+x.motivo+'.');
 }
}
function curva(d,r,ir,analisis){
 const a=$('recorrido'), abierto=a.querySelector('#pruebaRitmo')?.open;a.replaceChildren();a.hidden=false;
 const head=el('div','cabTarjeta');
 const tit=el('h2','','Hasta la saca');
 a.append(head);head.append(tit);
 const datos=camino(d,r);
 if(!datos?.filas.length || r.incompleta?.length){
  tit.textContent='Pendiente de comprobar';
  const ul=el('ul','porRevisar privado');
  for(const t of new Set(r.incompleta||[]))ul.append(el('li','',t));
  if(!ul.children.length)ul.append(el('li','','Todavía falta una fecha de saca válida.'));
  a.append(ul,btn('Ver la cuenta','accionTexto',()=>ir('cuenta')));
  return;
 }
 const fila=datos.filas, total=r.total('pagar',k);
 const final=fila.at(-1);
 // Para comparar con el importe de la saca, mostramos el saldo inmediatamente anterior a pagarla.
 const valores=fila.map(f=>f.queda[k]+(f.saca?total:0));
 if(!Number.isSafeInteger(total) || valores.some(v=>!Number.isSafeInteger(v)) || final.queda[k]!==-r[k]){
  a.append(el('p','nota','No se puede conciliar el recorrido con la previsión. Revisa la cuenta.'));
  return;
 }
 const seg=el('div','segmentos');seg.setAttribute('role','group');seg.setAttribute('aria-label','Escenario de ventas');
 for(const [x,txt] of [['normal','Normal'],['poco','Si se vende poco']]){
  const b=btn(txt,'',()=>{k=x;curva(d,r,ir,analisis);a.querySelector('[aria-pressed=true]').focus({preventScroll:true})});
  elegir(b,x===k);seg.append(b);
 }
 head.append(seg);
 const meta=el('div','metaDia privado');
 const monto=el('strong'), etiqueta=el('span'),res=el('span');
 meta.append(monto,etiqueta,res);a.append(meta);
 const plot=el('div','plot privado');
 const svgGraf=svg('svg',{viewBox:'0 0 520 126',preserveAspectRatio:'none','aria-hidden':'true'});
 const min=Math.min(...valores,0),max=Math.max(...valores,1),N=valores.length;
 const X=i=>N===1?260:18+484*i/(N-1), Y=v=>104-90*(v-min)/(max-min);
 const path=valores.map((v,i)=>(i?'L':'M')+X(i)+' '+Y(v)).join(' ');
 const defs=svg('defs'),grad=svg('linearGradient',{id:'degrada',x1:0,x2:0,y1:0,y2:1});
 grad.append(svg('stop',{offset:'0%','stop-color':'currentColor','stop-opacity':'.25'}),svg('stop',{offset:'100%','stop-color':'currentColor','stop-opacity':'0'}));
 defs.append(grad);svgGraf.append(defs);
 for(const y of [14,44,74,104]) svgGraf.append(svg('path',{d:'M0 '+y+'H520',class:'guia'}));
 if(min<0)svgGraf.append(svg('path',{d:'M0 '+Y(0)+'H520',class:'cero'}));
 if(N>1)svgGraf.append(svg('path',{d:path+'V118H18Z',fill:'url(#degrada)'}),svg('path',{d:path,class:'trazo'}));
 const marcador=svg('path',{class:'marcaDia'});svgGraf.append(marcador);plot.append(svgGraf);
 const dias=el('div','diasGrafico privado'),puntos=[],botones=[];
 const leer=el('p','leyenda privado');leer.setAttribute('aria-live','polite');
 const cambio=(i)=>{
   elegido=fila[i].dia; const ultima=i===N-1, val=valores[i];
   monto.textContent=money(val);
   etiqueta.textContent=(ultima?'antes del pago':'al cierre')+' del '+corta(elegido);
   res.textContent=ultima?(r[k]>0?'Faltan ':r[k]<0?'Sobran ':'Justo ')+money(Math.abs(r[k])):'';
   res.classList.toggle('deficit',r[k]>0);
   marcador.setAttribute('d','M'+X(i)+' '+Y(valores[i])+'V116');
   puntos.forEach((p,j)=>p.classList.toggle('elegido',j===i));botones.forEach((b,j)=>elegir(b,j===i));
   const f=fila[i], salidas=f.tSale[k]-(ultima?total:0);
   leer.textContent=ultima?'Saca prevista de '+money(total)+' · '+(k==='normal'?'Venta normal':'Venta floja'):
    'Entradas '+money(f.tEntra[k])+' · Pagos y reservas '+money(salidas);
 };
 const paso=Math.max(1,Math.ceil(N/6));
 for(let i=0;i<N;i++){
   const pin=el('i','punto');pin.style.left=(X(i)/5.2)+'%';pin.style.top=(Y(valores[i])/1.26)+'%';puntos.push(pin);plot.append(pin);
   const b=btn(corta(fila[i].dia),'',()=>cambio(i));
   b.setAttribute('aria-label',fecha(fila[i].dia)+' · '+money(valores[i]));
   b.style.left=X(i)/5.2+'%';if((i%paso!==0&&i!==N-1)||(i!==N-1&&(N-1-i)<paso*.72))b.classList.add('intermedio');
   botones.push(b);dias.append(b);
 }
 plot.addEventListener('click',ev=>{const z=plot.getBoundingClientRect();const i=Math.round(((ev.clientX-z.left)/z.width*520-18)/484*(N-1));cambio(Math.min(N-1,Math.max(i,0)))});
 const nota=el('div','pieGrafico');nota.append(leer,btn('Día a día','accionTexto',()=>ir('camino')));
 a.append(plot,dias,nota);
 const i=fila.findIndex(f=>f.dia===elegido);cambio(i<0?N-1:i);
 contrasteRitmo(a,analisis,abierto);
}

let vistaCiclo='normal',verPrimera=false;
const conSigno=n=>(n<0?'−':n>0?'+':'')+money(Math.abs(n));
const saldoCiclo=(n,antes=false)=>(n===0?'Justo ':n<0?(antes?'Faltaban ':'Faltan '):(antes?'Sobraban ':'Sobran '))+money(Math.abs(n));
function cambiosCiclo(ciclo){
 const panel=$('balanceCiclo'), abierto=!!panel.querySelector('details[open]');
 const ambas=ciclo?.pedido && ciclo.pedido.cuando!==ciclo.inicio?.cuando;
 const ref=ambas&&!verPrimera?ciclo.pedido:ciclo?.inicio;
 const c=ciclo && compararCiclo(ref,ciclo.ahora,vistaCiclo);
 panel.hidden=!c;panel.replaceChildren();
 if(!c)return;
 const cab=el('div','cabTarjeta'), titulo=el('div','tituloCiclo');
 const cuando=c.origen==='pedido'?'Desde el pedido del ':c.origen==='diaPedido'?'Cálculo del día del pedido · ':'Desde el primer cálculo del ';
 titulo.append(el('h2','','En este ciclo'),el('span','fechaDia',cuando+corta(c.desde)+' · Saca del '+corta(c.saca)));
 const grupo=el('div','segmentos');grupo.setAttribute('role','group');grupo.setAttribute('aria-label','Comparar la previsión de este ciclo');
 for(const [id,nombre] of [['normal','Normal'],['poco','Si se vende poco']]){
    const b=btn(nombre,'',()=>{vistaCiclo=id;cambiosCiclo(ciclo);panel.querySelector('[aria-pressed=true]').focus({preventScroll:true})});
    elegir(b,id===vistaCiclo);grupo.append(b);
 }
 cab.append(titulo,grupo);panel.append(cab);
 const fichas=el('div','fichasCiclo privado');
 function ficha(t,txt,cls=''){
   const x=el('div','fichaCiclo '+cls);x.append(el('small','',t),el('strong','',txt));fichas.append(x);
 }
 ficha(c.origen==='pedido'?'Al hacer el pedido':c.origen==='diaPedido'?'El día del pedido':'Primera previsión',saldoCiclo(c.inicial.margen,true));
 ficha('Ahora · '+corta(c.hasta),saldoCiclo(c.final.margen));
 ficha('Cambio de margen',c.delta?money(Math.abs(c.delta))+(c.delta<0?' menos':' más'):'Sin cambio',c.delta<0?'baja':c.delta>0?'sube':'');
 panel.append(fichas);
 const visor=el('details','verCiclo privado'), abrir=el('summary','','¿En qué se ha ido el dinero?');
 abrir.append(icon('flecha'));visor.append(abrir);visor.open=abierto;
 const cambios=el('div','cambiosCiclo'), pagos=el('div','pagosCiclo');
 cambios.append(el('h3','','Qué cambia la previsión'));
 if(c.origen==='diaPedido')cambios.append(el('p','nota','Primer cálculo completo del '+instante(c.desde)+' con el pedido descargado. Su coste se mantiene separado del recibo de la saca.'));
 if(ambas){
   const alt=btn(verPrimera?'Comparar con el día del pedido':'Comparar desde el primer cálculo','accionTexto',()=>{
     verPrimera=!verPrimera;cambiosCiclo(ciclo);panel.querySelector('.origenAlterno')?.focus({preventScroll:true});
   });
   alt.classList.add('origenAlterno');cambios.append(alt);
 }
 const atencion=c.cambios.filter(x=>x.tipo!=='revisar');
 const ventas=atencion.filter(x=>['tienda','maquinas'].includes(x.tipo)).reduce((s,l)=>s+l.importe,0);
 const resto=c.delta-ventas-c.sinExplicar;
 const frase=(t,n)=>t+' '+conSigno(n);
 const titulares=[ventas&&frase('Ventas y previsión',ventas),resto&&frase('Pagos y reservas',resto),c.sinExplicar&&frase('Por conciliar',c.sinExplicar)].filter(Boolean);
 if(titulares.length)panel.append(el('p','resumenCiclo privado',titulares.join('   ·   ')));
 else panel.append(el('p','resumenCiclo privado',c.pagos.length?'Los pagos registrados ya estaban previstos o se compensan con otros cambios.':'Referencia del '+instante(c.desde)+'. Se comparará con las próximas lecturas.'));
 const ancho=Math.max(1,...c.cambios.map(x=>Math.abs(x.importe)));
 for(const x of c.cambios){
   const linea=el('div','efectoCiclo '+(x.tipo==='revisar'?'revisar':x.importe>0?'sube':'baja'));
   const cuerpo=el('div','detalleDia');
   cuerpo.append(el('span','',x.texto),el('strong','',conSigno(x.importe)));
   linea.append(cuerpo);
   if(x.nota)linea.append(el('small','',x.nota));
   else if(x.real!=null){
      const nota=x.dias.length?'Días completos '+money(x.real)+' · ':'';
      linea.append(el('small','',nota+'Cambio de previsión '+conSigno(x.resto)));
   }
   const barra=el('div','barraCiclo'), pintado=el('i');
   pintado.style.width=(100*Math.abs(x.importe)/ancho)+'%';barra.append(pintado);barra.setAttribute('aria-hidden','true');linea.append(barra);cambios.append(linea);
 }
 if(!c.cambios.length)cambios.append(el('p','nota','Sin diferencias en esta comparación.'));
 if(c.neutros.length){
    cambios.append(el('h3','','Ya estaban previstos'));
    for(const x of c.neutros)cambios.append(detalle(0,x.texto+' · '+money(x.importe)+' pagados'+(x.resta?' · quedan '+money(x.resta):'')));
    cambios.append(el('p','nota','Lo pagado reduce el dinero de hoy y también la deuda. El efecto adicional sobre la saca es cero.'));
 }
 if(c.sinExplicar || !c.seguras || c.sinVinculo)cambios.append(el('p','nota','Hay importes sin conciliar. No se asignan a un gasto por coincidencia de cantidad.'));
 const lista=c.periodo?.filas??c.pagos;
 pagos.append(el('h3','',c.periodo?'Pagos desde el corte del '+instante(c.periodo.desde):'Pagos desde el '+instante(c.desde)));
 for(const x of [...lista].sort((a,b)=>a.cuando.localeCompare(b.cuando)))pagos.append(detalle(x.importe,corta(x.cuando)+' · '+x.texto));
 if(lista.length)pagos.append(detalle(c.periodo?.total??c.pagado,'Pagos registrados'));
 else pagos.append(el('p','nota','Sin pagos identificados en el registro para este tramo.'));
 if(c.previos.length||c.modificados.length||c.faltan.length){
   pagos.append(el('h3','','Cambios de fechas anteriores'));
   for(const [xs,txt] of [[c.previos,'Comunicado después'],[c.modificados,'Dato rectificado'],[c.faltan,'Falta en la última lectura']])
     for(const x of xs)pagos.append(detalle(x.importe,txt+' · '+x.texto));
   pagos.append(el('p','nota','Se muestran para revisar. No se suman como pagos nuevos.'));
 }
 cambios.append(el('h3','','Cómo cambia el disponible'));
 cambios.append(detalle(c.inicial.saldo,'Disponible el '+instante(c.desde)));
 if(c.tienda.importe)cambios.append(detalle(c.tienda.importe,'Tienda · cobros de días completos'));
 if(c.maquinas.importe)cambios.append(detalle(c.maquinas.importe,'Máquinas · efectivo de días completos'));
 if(c.pagado)cambios.append(detalle(-c.pagado,'Pagado desde esa previsión'));
 if(c.sinExplicar)cambios.append(detalle(c.sinExplicar,'Variación por conciliar'));
 cambios.append(detalle(c.final.saldo,'Disponible de hoy'));
 if(c.huchas>0){
    cambios.append(detalle(c.final.saldo-c.huchas,'Sin recoger las huchas'));
    cambios.append(el('p','nota','El disponible incluye '+money(c.huchas)+' en las huchas. Al recogerlas el dinero cambia de sitio.'));
 }
 cambios.append(el('p','nota','Solo se compara el dinero entre las dos previsiones. Bajar el pendiente al pagarlo evita descontarlo dos veces.'));
 pagos.append(el('h3','','Por pagar antes de la saca'));
 for(const x of c.pendientes)pagos.append(detalle(x.importe,(x.reserva?'Reserva':x.dia?corta(x.dia):'Sin fecha')+' · '+x.texto));
 pagos.append(detalle(c.final.otros,'Pagos y reservas'),detalle(c.final.saca,'Saca del '+corta(c.saca)));
 pagos.append(el('p','nota','El disponible actual ya recoge los pagos realizados. Las reservas están pendientes. El stock se valora aparte.'));
 if(ciclo.gastos){
    const g=ciclo.gastos;
    pagos.append(el('h3','','Detalle de gastos desde el '+corta(c.periodo?.desde||c.desde)));
    if(g.confirmados.length)for(const x of g.confirmados)pagos.append(detalle(x.importe,(x.de==='casa'?'Casa':'Estanco')+' · '+x.texto+(x.genero?' · en especie':'')));
    else pagos.append(el('p','nota','Aún sin gastos clasificados para este periodo.'));
    if(g.sin.length){
      pagos.append(el('h3','','Salidas por identificar'));
      for(const x of g.sin)pagos.append(detalle(x.importe,corta(x.dia)+' · '+x.texto));
    }
    pagos.append(el('p','nota','Detalle para revisión. Los gastos pueden estar ya en los pagos o en la Z. El género para casa no mueve efectivo.'));
 }
 const cols=el('div','columnasCiclo');cols.append(cambios,pagos);visor.append(cols);
 panel.append(visor);
}
export function limpiarPlaza(){
 for(const id of ['recorrido','resumenDia','saldoPanel','balanceCiclo'])$(id).hidden=true;
 for(const id of ['recorrido','resumenDia','diaTitulo','importeHoy','balanceCiclo'])$(id).replaceChildren();
 vistaCiclo='normal';verPrimera=false;
 $('modoCopia').textContent='Datos del estanco';k='normal';elegido=null;
}
// Historial inventado para que el ejemplo recorra el mismo motor sin leer el aparato.
function ensayoVentas(d,r){
 const hoy=dia(d.ahora), series=new Map();
 for(const local of ['tienda',...(d.huchas??[]).map(h=>h.maquina)]){
   const xs=new Map();series.set(local,xs);
   for(let i=112;i>0;i--){
      const f=sumarDias(hoy,-i),s=new Date(f+'T12:00Z').getUTCDay();
      if(['12-06','12-08','12-24','12-25','12-31','01-01'].includes(f.slice(5)) || (local==='tienda'&&s===0))continue;
      const base=local==='tienda'?[0,120000,136000,112000,119000,129000,101000][s]:local==='Bar Uno'?8800:6500;
      xs.set(f,base+(i*29%17-8)*(local==='tienda'?400:85));
   }
 }
 return compararVentas({series,hoy,r});
}
export function pintarPlaza({d,r,jornada,ejemplo,ir,ciclo,analisis}){
 if(!d || !r){limpiarPlaza();return;}
 $('diaTitulo').textContent=fecha(d.ahora);
 $('modoCopia').textContent=ejemplo?'Ejemplo · Datos ficticios':'Datos del estanco';
 if(ejemplo && !r.incompleta.length){
   const saldo=$('saldoHoy');saldo.hidden=false;saldo.replaceChildren();
   const total=el('div','totalHoy');total.append(el('strong','',money(r.total('hay','normal'))));saldo.append(total);
   for(const l of r.lineas.filter(x=>x.grupo==='hay')){
     const f=el('div','lugarHoy');f.append(el('span','',l.texto),el('strong','',money(l.normal)));saldo.append(f);
   }
 }
 $('saldoPanel').hidden=$('saldoHoy').hidden;
 $('importeHoy').textContent=$('saldoHoy').querySelector('.totalHoy strong')?.textContent||'';
 if(ejemplo && jornada?.fecha && d.referenciaEjemplo){
   const ventas={tienda:{[jornada.fecha]:jornada.total},maquinas:{[jornada.fecha]:jornada.gm}};
   ciclo={inicio:d.referenciaEjemplo,ahora:fotoCiclo(d,r,ventas)};
 }
 resumen(jornada);curva(d,r,ir,ejemplo?ensayoVentas(d,r):analisis);cambiosCiclo(ciclo);
}
$('cambioLuz')?.addEventListener('click',()=>$('oscuro').click());
