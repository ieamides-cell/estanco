// Documentos justificativos. Nunca se convierten en pagos, saldos ni ventas.
import { dia } from './dinero.js';
import { apuntesDe, huecos } from './movimientos.js';
const entero=Number.isSafeInteger;
const suma=xs=>xs.reduce((a,b)=>a+b,0);
const limpia=t=>String(t??'').replace(/\s+/g,' ').trim();
const meses=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const pad=x=>String(x).padStart(2,'0');
function fecha(txt){
 const m=String(txt).match(/^(\d{1,2})[-/.]?([a-zA-Z]{3}|\d{1,2})[-/.]?(\d{4})$/);
 if(!m)return null;
 const n=Number(m[2])||meses.indexOf(m[2].toLowerCase())+1, f=m[3]+'-'+pad(n)+'-'+pad(m[1]);
 return Number.isFinite(Date.parse(f)) && new Date(f+'T00:00Z').toISOString().slice(0,10)===f?f:null;
}
function importe(s){
 const m=String(s??'').replace(/[\s€]/g,'').match(/^(-?)(\d+|\d{1,3}(?:\.\d{3})*),(\d{2})$/);
 if(!m)return null;
 const n=Number(m[1]+m[2].replaceAll('.','')+m[3]);return entero(n)?n:null;
}
const pendiente=t=>({aparte:'Por comprobar · '+t});
const seguro=s=>typeof s==='string' && /^\d{4}$/.test(s);
export function reciboPdf(filas){
 const r=filas.map(f=>limpia(f.join(' '))), compacto=filas.map(f=>f.join('').replace(/\s/g,''));
 const unidos=r.join('\n');
 let estado,ref,cuenta,operacion,limite=null,euros,clase='recibo';
 if(compacto.includes('Recibopendiente') && compacto.includes('CuentaImporteRetención')){
   estado='pendiente';
   const fechas=compacto.map(t=>t.match(/^(\d{1,2}[a-z]{3}\d{4})(\d{1,2}[a-z]{3}\d{4})/i)).filter(Boolean);
   const etiqueta=compacto.filter(t=>/^FechalímiteparapagarFechadeoperaciónConcepto/i.test(t));
   const dinero=compacto.map(t=>t.match(/^CUENTA[^\d€]*?(-?[\d.]+,\d\d)€([\d.]+,\d\d)€$/)).filter(Boolean);
   const ids=compacto.map(t=>t.match(/CARGO(\d{6,})$/)?.[1]).filter(Boolean);
   const ctas=compacto.filter(t=>/^ES\d{22}$/.test(t));
   if([etiqueta,fechas,dinero,ids,ctas].some(x=>x.length!==1))return pendiente('Faltan datos inequívocos del recibo pendiente.');
   cuenta=ctas[0].slice(-4);ref=ids[0];limite=fecha(fechas[0][1]);operacion=fecha(fechas[0][2]);euros=importe(dinero[0][1]);
   if(!limite || limite<operacion || importe(dinero[0][2])!==0)return pendiente('Revisar el límite o la retención del recibo.');
 }else if((r.includes('ORDEN DE TRANSFERENCIA')||/ADEUDO POR\s+DOMICILIACIONES SEPA/.test(unidos)) && /Adeudamos en su cuenta/i.test(unidos)){
   estado='adeudo';
   clase=r.includes('ORDEN DE TRANSFERENCIA')?'transferencia':'recibo';
   const cuentas=[...new Set(filas.filter(f=>f.length===5&&/^\*+$/.test(f[3])&&seguro(f[4])).map(f=>f[4]))];
   const totales=[...unidos.matchAll(/Total adeudado:\s*([0-9.]+,\d{2})\b/gi)];
   const fechas=[...unidos.matchAll(/Fecha Valor:\s*(\d{2}-\d{2}-\d{4})/gi)];
   const nums=clase==='recibo'?[...unidos.matchAll(/N[º°] RECIBO:\s*(\d{6,})/gi)]:[...unidos.matchAll(/^Referencia:\s*([\w./-]+)/gmi)];
   if([cuentas,totales,fechas,nums].some(x=>x.length!==1))return pendiente('Revisar los campos del justificante bancario.');
   cuenta=cuentas[0];ref=nums[0][1];operacion=fecha(fechas[0][1]);euros=importe(totales[0][1]);
 }else return null;
 if(!operacion || !seguro(cuenta) || !ref || !entero(euros) || euros<=0)return pendiente('El documento bancario no cuadra.');
 // Sin nombres, dirección, IBAN completo, datos de otras cuentas ni conceptos privados.
 const datos={cuenta,clase,ref,estado,operacion,limite,importe:euros};
 const clave=['soporte',cuenta,clase,ref,estado,operacion,limite,euros].join('|');
 return {tipo:'soporteBanco',clave,datos,texto:estado==='pendiente'?'Recibo con fecha límite, pendiente de pago':'Justificante del buzón, sin volver a restar dinero'};
}

export function cotejarRecibos(lecturas){
 const pruebas=new Map(),movs=apuntesDe(lecturas),ultima=new Map();
 for(const l of lecturas.filter(x=>x.tipo==='soporteBanco')){
   const p=l.datos, k=[p.cuenta,p.clase,p.ref].join('|');
   if(!pruebas.has(k))pruebas.set(k,new Map());
   if(l.cuando && l.cuando>(ultima.get(k)||''))ultima.set(k,l.cuando);
   pruebas.get(k).set(l.clave,p);
 }
 const fichas=[];
 for(const [k,grupo] of pruebas){
   const ps=[...grupo.values()], adeudos=ps.filter(p=>p.estado==='adeudo'), espera=ps.filter(p=>p.estado==='pendiente');
   const p=adeudos[0]??espera[0];
   const conflicto=adeudos.length>1 || espera.length>1 || ps.some(x=>x.importe!==p.importe) ||
     (espera.length && adeudos.length && p.operacion<espera[0].operacion);
   // La coincidencia con el extracto solo es una pista. No anular recibos por importe.
   const opciones=(movs.get(p.cuenta)??[]).filter(x=>x.importe===-p.importe && x.dia===p.operacion &&
      (x.clase===p.clase || (p.clase==='recibo'&&x.clase==='logista')));
   fichas.push({cuenta:p.cuenta,clase:p.clase,importe:p.importe,operacion:p.operacion,limite:espera[0]?.limite,descarga:ultima.get(k),
     estado:conflicto?'revisar':adeudos.length?'justificado':'pendiente',antesPendiente:!!espera.length,
     candidatos:opciones.map(x=>x.n),posible:!conflicto && opciones.length===1 ? opciones[0].n:null});
 }
 const cantidad=new Map();
 for(const x of fichas)if(x.posible) {
   const k=x.cuenta+'|'+x.posible;cantidad.set(k,(cantidad.get(k)??0)+1);
 }
 for(const x of fichas)if(x.posible && cantidad.get(x.cuenta+'|'+x.posible)>1)x.posible=null;
 return fichas;
}

// En la lista sin vencimiento, cerrar únicamente el recibo identificado en el
// justificante y en el saldo. No tocar pagos manuales ni inferir por importe.
export function recibosAcreditados(lista, lecturas, fotos, ahora) {
  const cerrados = new Set();
  if (!lista.length) return cerrados;
  const apuntes = apuntesDe(lecturas);
  const pruebas = cotejarRecibos(lecturas);
  const recibos = lecturas.filter(l => l.tipo === 'soporteBanco' && l.datos.clase === 'recibo');
  const referencias = r => Array.from(String(r.texto ?? '').matchAll(/\b(?:cargo|(?:n[º°.]?\s*)?recibo)\s*[:#-]?\s*(\d{6,})\b/gi),m=>m[1]);
  for (const [i,r] of lista.entries()) {
    const [ref,...otras] = referencias(r);
    if (!ref || otras.length || !r.dia || !entero(r.importe) || r.importe<=0 ||
        lista.some((q,j)=>i!==j && (referencias(q).includes(ref) || (r.dia===q.dia && r.importe===q.importe)))) continue;
    const docs = recibos.filter(l=>l.datos.ref===ref);
    if (new Set(docs.map(l=>l.datos.cuenta)).size!==1 || docs.some(l=>l.cuando>ahora)) continue;
    const cargo = docs.find(l=>l.datos.estado==='adeudo')?.datos;
    const previo = docs.find(l=>l.datos.estado==='pendiente')?.datos;
    if (!cargo || cargo.importe!==r.importe || (previo??cargo).operacion!==r.dia ||
        cargo.operacion>dia(ahora) || (previo && cargo.operacion>previo.limite)) continue;
    const cuenta=cargo.cuenta;
    const ficha=pruebas.filter(x=>x.cuenta===cuenta && x.clase==='recibo' && x.importe===r.importe && x.operacion===cargo.operacion);
    if (ficha.length!==1 || ficha[0].estado!=='justificado' || !ficha[0].posible) continue;
    const n=ficha[0].posible, xs=apuntes.get(cuenta)??[], tramo=xs.filter(x=>x.n>=n);
    const [foto,...mas]=fotos.filter(l=>l.tipo==='banco' && l.datos.cuenta===cuenta);
    const fin=tramo.at(-1);
    if (!foto || mas.length || !fin || !foto.cuando || foto.cuando>ahora || foto.apunteFinal!==fin.n ||
        foto.datos.importe!==fin.saldo || foto.datos.ultimo!==fin.dia || huecos(tramo).length ||
        tramo.some((x,j)=>!x.cuando || x.cuando>foto.cuando || (j && x.n!==tramo[j-1].n+1) ||
          (x.importe===r.importe && x.clase==='devuelto'))) continue;
    const porN=new Map(tramo.map(x=>[x.n,x]));
    if (lecturas.some(l=>l.tipo==='apuntes' && l.datos.cuenta===cuenta && l.datos.xs.some(([num,f,imp,saldo,clase])=>{
      const x=porN.get(num);
      return x && (x.dia!==f || x.importe!==imp || x.saldo!==saldo || x.clase!==clase);
    }))) continue;
    cerrados.add(i);
  }
  return cerrados;
}

export function entregaCsv(filas,nombre) {
 const [cab,...rs]=filas, col=(r,k)=>r[cab.indexOf(k)]?.trim(), tiene=(...xs)=>xs.every(k=>cab.includes(k));
 if(tiene('Ref. entrega','Fecha','Importe total')){
   const xs=rs.map(r=>[col(r,'Ref. entrega'),fecha(col(r,'Fecha')),importe(col(r,'Importe total')),col(r,'Estado')||null]);
   if(!xs.length || xs.some(([ref,f,n])=>!ref||!f||!entero(n)))return pendiente('Listado de entregas incompleto.');
   return {tipo:'indiceEntregas',foto:true,clave:'indiceEntregas',datos:{xs},texto:'Listado de entregas de Strator. No acredita una factura.'};
 }
 if(!tiene('Ref.','Descripción','Entregado','Ud. Facturadas','Total línea'))return null;
 const ref=nombre.match(/^Entrega\s+(\d+)\b/i)?.[1];
 const xs=rs.map(r=>{
   const uds=k=>/^-?\d+$/.test(col(r,k))?Number(col(r,k)):null;
   const n=uds('Entregado'),u=uds('Ud. Facturadas');
   return [col(r,'Ref.'),n,importe(col(r,'Total línea')),n===u,col(r,'Descripción')];
 });
 if(!ref || !xs.length || xs.some(x=>!entero(x[1]) || !entero(x[2]) || (!x[0]&&!x[4])))return pendiente('Datos incompletos de la entrega.');
 const total=suma(xs.map(x=>x[2])), coincide=xs.every(x=>x[3]);
 if(!entero(total))return pendiente('Total de entrega no verificable.');
 return {tipo:'detalleEntrega',datos:{ref,total,coincide,importes:xs.map(x=>x[2]),xs:xs.map(([r,n,,ok,nom])=>[r,n,r?'':nom])},texto:'Entrega para contrastar con el listado. Sin crear pago ni factura.'};
}

export function movimientosPdf(filas){
 if(!filas.some(f=>/^MOVIMIENTOS? DE STOCK\b/i.test(f[0])))return null;
 const xs=[];let bloque=null,signo=null;
 const error=()=>pendiente('No cuadran todas las líneas de movimientos de stock.');
 for(const f of filas){
  const texto=limpia(f.join(' ')), dir=texto.match(/^-\s*(SALIDA|ENTRADA)\s*-/i);
  if(dir){
    if(/CONTINUACI[ÓO]N/i.test(texto)){if(!bloque || signo!==(dir[1].toUpperCase()==='SALIDA'?-1:1))return error();continue;}
    if(bloque || signo)return error();
    signo=dir[1].toUpperCase()==='SALIDA'?-1:1;continue;
  }
  if(/^TIPO DE MOVIMIENTO/i.test(texto)){
    const dia=fecha(texto.match(/FECHA:\s*([\d/]+)/i)?.[1]);
    const n=Number(texto.match(/REFERENCIAS:\s*(\d+)/i)?.[1]);
    if(!dia||!signo||!entero(n)||bloque)return error();
    bloque={dia,n,unidades:0,precio:0,datos:[]};continue;
  }
  if(!bloque || /^(Página|Cant\.|Referencia|DESCRIPCIÓN|MOVIMIENTO)/i.test(texto))continue;
  const cantidad=t=>/^-?\d+(?:\.0+)?$/.test(t)?Number(t):null;
  if(f[0]==='TOTAL'){
    if(bloque.datos.length!==bloque.n||cantidad(f.at(-2))!==bloque.unidades||importe(f.at(-1))!==bloque.precio)return error();
    xs.push(...bloque.datos);bloque=null;signo=null;continue;
  }
  if(f.length<7 || !/€/.test(f.at(-1)))continue;
  const n=cantidad(f.at(-3)),p=importe(f.at(-1)),ref=f.length>=8 && /^\d+$/.test(f[0])?f[0]:'';
  if(!entero(n)||!entero(p)||n<0)return error();
  bloque.unidades+=n;bloque.precio+=p;
  bloque.datos.push([bloque.dia,ref,signo*n,ref?'':f[0],signo*p]);
 }
 if(bloque || signo || !xs.length)return error();
 return {tipo:'ajustesStock',datos:{xs},texto:'Movimientos de stock contrastados con sus totales. El destino se comprueba por separado.'};
}

// Documentos del ciclo. No pasar totales de estas listas al cálculo de la saca.
export function cotejarEntrega(todas){
 const indice=todas.find(l=>l.tipo==='indiceEntregas')?.datos.xs??[];
 const docs=todas.filter(l=>l.tipo==='detalleEntrega');
 return docs.map(l=>{
   const d=l.datos, filas=indice.filter(x=>x[0]===d.ref);
   const dia=filas.length===1?filas[0][1]:null;
   const bien=dia&&d.coincide && filas[0][2]===d.total && docs.filter(x=>x.datos.ref===d.ref).length===1;
   return {dia,ref:d.ref,importe:d.total,estado:filas.length===1?filas[0][3]??null:null,bien:!!bien,xs:d.xs};
 });
}
