// Control en lectura. Cada fila es [clase, clave del original, ...valores].
// La clave se compara dentro de su documento. Una suma o un Set no conserva repeticiones.
const entero=Number.isSafeInteger;
const normal=t=>String(t??'').replace(/\s+/g,' ').trim();
const suma=xs=>xs.reduce((a,b)=>a+b,0);
const fallo=texto=>{throw Object.assign(new Error(texto),{cuadre:true})};
const exige=(ok,t)=>{if(!ok)fallo(t)};
export function cotejarFilas(esperadas,obtenidas){
 const r={faltan:[],sobran:[],cambios:[],repetidas:[],origenDudoso:[],ok:false};
 const grupo=(xs,destino)=>{
   if(!Array.isArray(xs))fallo('No se puede comprobar la lista de origen');
   const m=new Map();
   for(const f of xs){
     if(!Array.isArray(f)||f.length<3||!f[0]||!(entero(f[1])||typeof f[1]==='string'&&f[1].trim()))fallo('Falta el identificador de una operación');
     const k=JSON.stringify(f.slice(0,2));
     if(!m.has(k))m.set(k,[]);
     const a=m.get(k);if(a.length===1)destino.push(f.slice(0,2));
     a.push(JSON.stringify(f.slice(2)));
   }
   return m;
 };
 const a=grupo(esperadas,r.origenDudoso),b=grupo(obtenidas,r.repetidas);
 for(const k of new Set([...a.keys(),...b.keys()])){
   const xs=a.get(k)||[],ys=[...(b.get(k)||[])];
   let sin=0;
   for(const x of xs){const i=ys.indexOf(x);if(i<0)sin++;else ys.splice(i,1);}
   const clave=JSON.parse(k),c=Math.min(sin,ys.length);
   for(let i=0;i<c;i++)r.cambios.push(clave);
   for(let i=c;i<sin;i++)r.faltan.push(clave);
   for(let i=c;i<ys.length;i++)r.sobran.push(clave);
 }
 r.ok=![r.cambios,r.faltan,r.sobran,r.repetidas,r.origenDudoso].some(x=>x.length);
 return r;
}

// El número de la transacción aparece en venta y pago, y de nuevo al rectificar.
// La copia de «otras facturas» no es una segunda devolución. Nunca se conserva un
// teléfono, el nombre del cliente, el cajero o el texto libre de una operación.
export function detalleTickets(ts,centimos){
 const filas=[],vistos=new Set(),facturas=new Set();
 let op=null,serie='',otras=false,pagando=false,anterior='',serieR='',total=null,abandonados=null,emitidos=null;
 const entradas=ts.map(normal).filter(t=>t&&!/^(Página \d+\/|Diario de ventas)/i.test(t));
 const falta=()=>null;
 for(const t of entradas){
   let m=t.match(/^Número de tickets totalizados (\d+)$/i);if(m)total=+m[1];
   m=t.match(/^Número de tickets abandonados (\d+)$/i);if(m)abandonados=+m[1];
   m=t.match(/^Número total de tickets (\d+)$/i);if(m)emitidos=+m[1];
   m=t.match(/^(F[SC]R?) N[°º] (F[SC]R?-\d+-\d+)$/i);
   if(m){
     exige(!facturas.has(m[2]),'Hay un número de factura simplificada repetido en el diario');
     facturas.add(m[2]);
     if(m[1].endsWith('R')){
       if(op?op.rectifica:serieR||serie)return falta();
       if(op)op.rectifica=m[2];else serieR=m[2];
       otras=false;
     }else serie=m[2];
   }
   if(t==='PAGOS')pagando=true;
   if(t==='IMPORTE OTRAS FACTURAS')otras=true;
   m=t.match(/^Trans\. n[º°] (\d+) (\d+) (\d\d\/\d\d\/\d{4}) (\d\d:\d\d:\d\d)$/);
   if(m){
     const n=+m[1],fecha=m[3].split('/').reverse().join('-')+'T'+m[4];
     if(!op){
       exige(!vistos.has(n),'Hay una transacción de caja repetida en el diario');
       vistos.add(n);op={n,h:fecha,caja:m[2],serie,rectifica:serieR,original:'',xs:[],total:null,pagos:0,medios:new Map()};serie=serieR='';
     }else if(op.n!==n||op.h!==fecha||op.caja!==m[2])return falta();
     if(pagando)op.pagos++;
   }
   if(op){
     m=t.match(/^Factura Rectificativa de *: *(F[SC]-\d+-\d+|F)$/i);
     if(m){
       if(op.original&&op.original!==m[1])return falta();
       op.original=m[1];
     }
     m=t.match(/^([\d.]+,\d\d) X (-?\d+) (-?[\d.]+,\d\d)$/);
     if(m&&!otras){
       const precio=centimos(m[1]),unidades=+m[2],importe=centimos(m[3]);
       if(!anterior||/^(-|Tel ?:|Ref ?:|Caj\.|Concepto|Trans\.)/i.test(anterior)||anterior.length>120||
         ![precio,unidades,importe].every(entero)||precio*unidades!==importe)return falta();
       op.xs.push(['articulo',op.n+'|'+(op.xs.length+1),anterior,unidades,precio,importe,!!op.rectifica]);
     }
     m=t.match(/^Rebaja (-?[\d.]+,\d\d)$/i);
     if(m&&!otras&&!pagando){
       const x=op.xs.at(-1),n=centimos(m[1]);
       if(!x||x.length>7||!entero(n))return falta();
       x[5]+=n;x.push(n);
     }
     m=t.match(/^(EFECTIVO|TARJETA(?: DE (?:CRÉDITO|DÉBITO))?)\s*:?\s+(?:EUR )?(-?[\d. ]+,\d\d)\s*€?$/i);
     if(pagando&&op.total!==null&&/^A DEVOLVER\b/i.test(t))op.devuelve=true;
     if(pagando&&m&&!otras){
       const tipo=/^EFECTIVO$/i.test(m[1])?'efectivo':'tarjeta',n=centimos(m[2]);
       if(!entero(n))return falta();
       op.medios.set(tipo,(op.medios.get(tipo)??0)+(op.devuelve?-n:n));
     }
     m=t.match(/^TOTAL : EUR (-?[\d. ]+,\d\d)$/);
     if(m){
       if(!pagando||op.total!==null)return falta();
       op.total=centimos(m[1]);
     }
     m=t.match(/^Caj\..*? (-?\d+) Artículos?$/i);
     if(m){
       // Sin número de factura, la hora lo distingue. Una devolución así sale en la Z y se coteja con ella.
       if(!op.rectifica&&op.xs.some(x=>x[3]<0)){op.rectifica=op.original='sin número '+op.h;for(const x of op.xs)x[6]=x[3]<0;}
       if(!op.serie&&!op.rectifica)op.serie='sin número '+op.h;
       if(!op.xs.length||op.pagos!==1||!entero(op.total)||!!op.original!==!!op.rectifica||
          op.total!==suma(op.xs.map(x=>x[5]))||+m[1]!==suma(op.xs.map(x=>x[3])))return falta();
       filas.push(['ticket',op.n,op.caja,op.h,op.serie,op.rectifica,op.original,op.total,+m[1],
         ...(op.medios.size?[op.medios.get('efectivo')??0,op.medios.get('tarjeta')??0]:[])],...op.xs);
       op=null;pagando=false;otras=false;
     }
   }
   anterior=t;
 }
 if(op||serie||serieR||!filas.length||total!==null&&(vistos.size!==total||abandonados==null||emitidos!==total+abandonados))return falta();
 return {filas,total,abandonados,emitidos};
}

export function operacionesZ(fs,centimos){
 const filas=[];let clase='';
 for(const f of fs){
   const t=normal(f.join(' '));
   if(/^VENTAS CANCELADAS\b/i.test(t)){clase='cancelado';continue}
   if(/^DEVOLUCIONES\b/i.test(t)){clase='devuelto';continue}
   if(/^(APERTURA|ANÁLISIS VARIOS|VENTAS POR|SALDO CAJA|CANCELACIÓN DE LÍNEAS)/i.test(t)){clase='';continue}
   if(!clase)continue;
   const m=t.match(/^N *[º°] de entrad\w* (\d+) a (\d\d:\d\d:\d\d) IMPORTE (-?[\d. ]+,\d\d) ?€$/i);
   if(m)filas.push([clase,+m[1],m[2],centimos(m[3])]);
 }
 return filas;
}

// Strator imprime hasta 32 caracteres por nombre en el ticket. Los productos que quedan con el mismo
// nombre se suman. Lo que el informe trae de más ha de ser, al céntimo, lo de la caja 0 de ese día.
export function cruzarArticulos(art,lineas,fuera=0){
 if(!Array.isArray(art)||!Array.isArray(lineas)||!art.length||!lineas.length)return null;
 const grupos=new Map(),resumen=new Map();
 const nombre=s=>normal(s).normalize('NFC').toLocaleLowerCase('es-ES').replaceAll(' ','');
 const suma2=(m,k,u,c)=>{const g=m.get(k)??[0,0];m.set(k,[g[0]+u,g[1]+c]);};
 for(const [tipo,id,nom,uds,pvp,importe,,rebaja=0] of art){
   const k=nombre(nom);
   if(tipo!=='articulo'||!id||!k||![uds,pvp,importe,rebaja].every(entero)||pvp*uds+rebaja!==importe)return {ok:false};
   suma2(grupos,k,uds,importe);
 }
 for(const [t,,ref,nom,uds,importe] of lineas){
   const corto=nombre(Array.from(nom||'').slice(0,32).join('')),todo=nombre(nom);
   if(!corto||t!=='producto'||!entero(uds)||!entero(importe))return {ok:false,ambiguo:true};
   const largo=grupos.has(corto)?corto:[...grupos.keys()].filter(k=>k.length>=20&&todo.startsWith(k)).sort((a,b)=>b.length-a.length)[0];
   suma2(resumen,largo??corto,uds,importe);
 }
 let demas=0,bien=[...grupos.keys()].every(k=>resumen.has(k));
 for(const [k,[u,c]] of resumen){
   const [gu,gc]=grupos.get(k)??[0,0];
   if(u!==gu||c!==gc){if(!fuera||u<gu||c<gc)bien=false;demas+=c-gc;}
 }
 return {ok:bien&&demas===fuera,productos:resumen.size};
}

// Los huecos se justifican por número, no por valor. Una venta abandonada nunca suma.
export function cotejarTurno(d,z,totalVenta=null,productos=null){
 const tr=d?.tickets;
 if(!tr?.filas||!Array.isArray(z?.operaciones)||tr.total==null||tr.emitidos==null||!z.desde||d.desde!==z.desde)return null;
 const tickets=tr.filas.filter(x=>x[0]==='ticket'),art=tr.filas.filter(x=>x[0]==='articulo');
 const canc=z.operaciones.filter(x=>x[0]==='cancelado');
 // La Z escribe una línea por artículo devuelto: se suman las del mismo tique y hora antes de cotejar.
 const dev=[...Map.groupBy(z.operaciones.filter(x=>x[0]==='devuelto'),x=>x[1]+'|'+x[2]).values()].map(g=>[...g[0].slice(0,3),suma(g.map(x=>x[3]))]);
 const ids=new Set([...tickets,...canc].map(x=>x[1]));
 const t=suma(tickets.map(x=>x[7])),final=suma((z.otros||[]).map(x=>x.importe));
 const xs=new Map();
 for(const x of art){const k=+x[1].split('|')[0];if(!xs.has(k))xs.set(k,[]);xs.get(k).push(x);}
 const detalle=tickets.every(([,id,,h,serie,rect,origen,importe,uds])=>{
   const ys=xs.get(id);
   return !!(rect||serie)&&!!rect===!!origen&&entero(importe)&&entero(uds)&&
     typeof h==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(h)&&
     ys?.length&&h.slice(0,16)>=z.desde&&h.slice(0,16)<=z.hasta&&suma(ys.map(y=>y[5]))===importe&&
     suma(ys.map(y=>y[3]))===uds&&ys.every(y=>entero(y[3])&&entero(y[4])&&entero(y[5])&&y[3]*y[4]+(y[7]??0)===y[5]&&(y[3]>=0||y[6]))&&!!rect===ys.some(y=>y[6]);
 });
 const devT=tickets.filter(x=>x[5]).map(x=>['devuelto',x[1],x[3].slice(-8),suma((xs.get(x[1])||[]).filter(y=>y[6]).map(y=>y[5]))]);
 const cruce=cruzarArticulos(art,productos);
 const cajas=new Set(tickets.map(x=>+x[2]));
 const caja=cajas.size<=1&&(!z.caja||!d.caja||+z.caja===+d.caja)&&tickets.every(x=>(!z.caja||+x[2]===+z.caja)&&(!d.caja||+x[2]===+d.caja));
 const conDetalle=tickets.every(x=>entero(x[9])&&entero(x[10]));
 const medios=conDetalle?tickets.every(x=>x[9]+x[10]===x[7]&&(x[5]||x[9]>=0&&x[10]>=0))&&
   suma(tickets.map(x=>x[9]))+final===z.efectivo&&suma(tickets.map(x=>x[10]))===z.tarjeta:null;
 // Una lectura antigua solo permite verificar sumas. El control de jornada
 // no concede conformidad al cobro mientras falte el desglose de cada ticket.
 const canceladas=canc.every(x=>/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(x[2])&&
    x[2].slice(0,5)>=z.desde.slice(11)&&x[2].slice(0,5)<=z.hasta.slice(11)&&entero(x[3]));
  const ok=caja&&canceladas&&medios===true&&cruce?.ok!==false&&detalle&&xs.size===tickets.length&&tickets.length===tr.total&&canc.length===tr.abandonados&&
   tr.emitidos===tr.total+tr.abandonados&&ids.size===tr.emitidos&&[...ids].every(n=>entero(n)&&n>=1&&n<=tr.emitidos)&&
   cotejarFilas(tr.filas,tr.filas).ok&&cotejarFilas(devT,dev).ok&&t+final===z.efectivo+z.tarjeta&&(totalVenta==null||totalVenta===t);
 return {ok,cruce,medios,caja,tickets:tickets.length,lineas:art.length,abandonados:canc.length,rectificaciones:dev.length};
}

// Mostrar los conceptos del diario solo al cuadrar las entradas y salidas con la Z.
// El detalle explica la cifra de caja sin generar movimientos ni proponer pagos.
export function fondosDeJornada(cierres,todas){
 const resultado=[];
 if(!Array.isArray(cierres)||!Array.isArray(todas)||!cierres.length)return null;
 if(cierres.some(c=>!c?.desde||!c.hasta||c.hasta<c.desde))return {revisar:true};
 const turnos=[...cierres].sort((a,b)=>a.desde.localeCompare(b.desde));
 if(turnos.some((c,i)=>i&&(c.desde===turnos[i-1].desde||c.desde<turnos[i-1].hasta)))return {revisar:true};
 const sumaDe=(xs,signo)=>xs.filter(x=>Math.sign(x.importe)===signo).reduce((t,x)=>t+x.importe,0);
 for(const c of turnos){
   const ds=todas.filter(l=>l.tipo==='diario' && l.datos.desde===c.desde);
   const esperar=(c.otros??[]).filter(o=>o.texto!=='Fondo de caja');
   for(const o of (c.otros??[]).filter(o=>o.texto==='Fondo de caja')){
     if(!Number.isSafeInteger(o.importe))return {revisar:true};
     if(o.importe)resultado.push({cuando:c.desde,importe:o.importe,concepto:'Fondo inicial de caja'});
   }
   if(!esperar.length && !ds.length)continue;
   if(ds.length!==1)return {revisar:true};
   const ms=ds[0].datos.fondos;
   // Conciliar cada salida con su etiqueta de la Z cuando existe. No basta el
   // mismo total por signo si se repitió un pago en lugar de otro.
   const salidas=l=>l.filter(x=>x.importe<0).map(x=>JSON.stringify([normal(x.texto||x.etiqueta).normalize('NFC').toLowerCase(),x.importe])).sort();
   if(Array.isArray(ms)&&JSON.stringify(salidas(ms))!==JSON.stringify(salidas(esperar)))return {revisar:true};
   if(Array.isArray(ms)&&new Set(ms.map(x=>JSON.stringify([x.cuando,x.horaExacta??null,normal(x.etiqueta).toLowerCase(),x.importe]))).size!==ms.length)return {revisar:true};
    if(Array.isArray(ms)&&ms.some(x=>x.horaExacta&&(!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(x.horaExacta)||x.cuando?.slice(11)!==x.horaExacta.slice(0,5))))return {revisar:true};
   if(!Array.isArray(ms)||[...ms,...esperar].some(x=>!Number.isSafeInteger(x.importe)) ||
      ms.some(m=>!m.cuando||m.cuando<c.desde||m.cuando>c.hasta)||
      [-1,1].some(signo=>sumaDe(ms,signo)!==sumaDe(esperar,signo)))return {revisar:true};
   for(const m of ms)if(m.importe)resultado.push({cuando:m.cuando,importe:m.importe,concepto:typeof m.concepto==='string'?m.concepto.trim()||null:null});
 }
 return {filas:resultado.sort((a,b)=>a.cuando.localeCompare(b.cuando))};
}

// Las operaciones se numeran por caja y turno. La factura y la hora
// permiten detectar documentos duplicados entre dos períodos distintos.
export function cotejarJornada(cierres,todas,total=null,productos=null){
 if(!cierres.length)return null;
 const zs=[...cierres].sort((a,b)=>a.desde.localeCompare(b.desde));
 const articulos=[],folios=new Set(),turnos=[];
 let importe=0,ok=true;
 for(const [i,z] of zs.entries()){
   const ds=todas.filter(l=>l.tipo==='diario'&&l.datos.desde===z.desde);
   const d=ds.length===1?ds[0].datos:null,control=d&&cotejarTurno(d,z);
   const cuenta=control?.ok===true&&control.medios===true;
   turnos.push({desde:z.desde,hasta:z.hasta,...control,ok:cuenta});
   if(!cuenta||i&&zs[i-1].hasta>z.desde)ok=false;
   for(const f of d?.tickets?.filas??[]){
     if(f[0]==='articulo')articulos.push(f);
     if(f[0]!=='ticket')continue;
     const folio=f[5]||f[4];
     if(!folio||folios.has(folio))ok=false;
     folios.add(folio);importe+=f[7];
   }
 }
 const hoy=zs[0].desde.slice(0,10),fuera=suma(todas.filter(l=>l.tipo==='caja0'&&l.datos.desde.slice(0,10)===hoy).map(l=>l.datos.importe));
 const cruce=cruzarArticulos(articulos,productos,fuera);
 if(total!=null&&importe!==total||productos&&cruce?.ok!==true)ok=false;
 const sumaDe=k=>suma(turnos.map(x=>x[k]??0));
 return {ok,cruce,turnos,tickets:sumaDe('tickets'),lineas:sumaDe('lineas'),abandonados:sumaDe('abandonados'),rectificaciones:sumaDe('rectificaciones')};
}

