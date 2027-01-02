// Enlace conservador de partidas con el extracto y el ciclo que las acredita.
// Sin acceso a ficheros. No guarda nada ni depende de importes o nombres particulares.
import { apuntesDe, huecos } from './movimientos.js';
import { dia } from './dinero.js';

const limpio = s => (s || '').trim().replace(/\s+/g,' ');
const pagado = /^Extracto (\d+), apunte (\d+)\. Ya descontado del banco\.(?: Reparto ([A-Z][A-Z0-9-]{0,40})\.)?$/i;
const antes = /^Reserva anterior a la saca del (\d{2})\/(\d{2})(?:\/(\d{4}))?\. Sin día exacto\. No pagado\.$/i;
const despues = /^Resto posterior a la saca\. Sin día exacto\. No pagado\.$/i;
const esPago = f => ['pago','prestamo'].includes(f.clave);
const codigo = f => f.codigo ? '#'+f.codigo : null;

// Un día y un mes sin año solo identifican la próxima saca del documento.
// Evitar trasladar una nota antigua al ciclo de otro año.
function mismoCiclo(m, corte, pago) {
  if (!pago || pago.slice(5)!==m[2]+'-'+m[1]) return false;
  if (m[3]) return m[3]===pago.slice(0,4);
  const delta = (Date.parse(pago+'T00:00Z')-Date.parse((corte||'').slice(0,10)+'T00:00Z'))/86400000;
  return delta>=0 && delta<=62;
}
function enlazar(f,p,n,cuentas,fotos,bancos,lecturas,reparto) {
  if(!f.dia || !Number.isSafeInteger(n) || n<=0 || p.importe<=0 || !Number.isSafeInteger(p.importe)) return null;
  if(p.importe!==f.importe || !p.pagado || dia(p.pagado)!==f.dia || p.sale && p.sale!=='banco') return null;
  if(f.donde && !/^banco\b/i.test(f.donde)) return null;
  const indicada = (f.donde||'').match(/(\d{4})\s*$/)?.[1];
  const posibles=[];
  for(const [cuenta,xs] of cuentas) {
    if(indicada && String(cuenta)!==indicada) continue;
    const i=xs.findIndex(x=>x.n===n);
    if(i<0 || (reparto?xs[i].importe>=-p.importe:xs[i].importe!==-p.importe) || xs[i].dia!==f.dia) continue;
    posibles.push({cuenta,xs,i});
  }
  if(posibles.length!==1) return null;
  const {cuenta,xs,i}=posibles[0];
  const mira=fotos.filter(l=>l.tipo==='banco' && l.datos.cuenta===cuenta);
  if(mira.length!==1) return null;
  const l=mira[0],ultimo=xs.at(-1),tramo=xs.slice(i);
  if(l.apunteFinal!==ultimo.n || l.datos.ultimo!==ultimo.dia || l.datos.importe!==ultimo.saldo || huecos(tramo).length) return null;
  if(tramo.some(x=>x.cuando>l.cuando)) return null;
  const presentes=bancos.filter(b=>b.cuando===l.cuando && b.importe===ultimo.saldo &&
    String(b.texto).replace(/\D/g,'').endsWith(String(cuenta)));
  if(presentes.length!==1) return null;
  // El mismo número con versiones que discrepan requiere revisión.
  const porN=new Map(tramo.map(x=>[x.n,x]));
  for(const a of lecturas) if(a.tipo==='apuntes' && a.datos.cuenta===cuenta){
    for(const [num,fecha,imp,saldo] of a.datos.xs) {
      const t=porN.get(num);
      if(t && (fecha!==t.dia || imp!==t.importe || saldo!==t.saldo)) return null;
    }
  }
  return {cuenta,n,cuando:l.cuando,saldo:ultimo.saldo,dia:f.dia,importe:xs[i].importe,id:p.deExcel,...(reparto?{reparto:reparto.toUpperCase(),parte:p.importe}:{})};
}
export function conciliar(d, origen, lecturas, fotos) {
  // Volver a acreditar cada vínculo con el saldo vigente, incluso tras recuperar una copia.
  d={...d,pagos:(d.pagos||[]).map(({enSaldo,reserva,...p})=>p)};
  const candidatos=origen.filas.filter(f=>esPago(f) && codigo(f) && f.incluye);
  const porId=new Map();
  for(const f of origen.filas.filter(esPago)){
    const k=codigo(f);
    if(k) porId.set(k,[...(porId.get(k)||[]),f]);
  }
  const relevantes=new Set(candidatos.filter(f=>[pagado,antes,despues].some(re=>re.test(limpio(f.incluye)))).map(codigo));
  if(!relevantes.size) return d;
  const dudas=[...(d.dudas||[])], cuentas=apuntesDe(lecturas), vinculos=new Map(), grupos=new Map();
  const pagos=(d.pagos||[]).map(p=>{
    if(!relevantes.has(p.deExcel) || p.con==='aparte')return p;
    const [f,...otros]=porId.get(p.deExcel);
    const duda=()=>{dudas.push('Comprobar el justificante de '+p.texto);return p;};
    if(otros.length || p.variantes || f.importe!==p.importe) return duda();
    const t=limpio(f.incluye), m=t.match(pagado);
    if(m && f.estado==='pagado'){
      const x=enlazar(f,p,Number(m[2]),cuentas,fotos,d.bancos||[],lecturas,m[3]);
      if(!x) return duda();
      const id=x.cuenta+'|'+x.n;
      if(!vinculos.has(id))vinculos.set(id,[]);
      vinculos.get(id).push(x);
      if(x.reparto){
        if(!grupos.has(x.reparto))grupos.set(x.reparto,new Set());
        grupos.get(x.reparto).add(id);
      }
      return {...p,de:'banco',sale:'banco',enSaldo:x};
    }
    if(p.pagado || p.vence || f.dia || f.estado!=='pendiente') return p;
    const a=t.match(antes);
    if(a){
      if(!mismoCiclo(a, f.anotado||origen.actual,d.saca?.pago))return duda();
      return {...p,reserva:{ciclo:d.saca.pago,momento:'antes'}};
    }
    if(despues.test(t)) return {...p,reserva:{momento:'despues'}};
    return p;
  });
  const seguras=pagos.map((p,i)=>{
    const x=p.enSaldo;
    if(!x)return p;
    const partes=vinculos.get(x.cuenta+'|'+x.n);
    if(!x.reparto&&partes.length===1)return p;
    // Un importe que coincide con la suma de dos pagos no acredita el reparto.
    // Cada parte lleva el mismo grupo, su código de factura y el cargo completo.
    if(x.reparto&&partes.length>=2&&grupos.get(x.reparto).size===1&&
       partes.every(y=>y.reparto===x.reparto&&y.importe===x.importe&&y.dia===x.dia)&&
       new Set(partes.map(y=>y.id)).size===partes.length&&
       partes.reduce((s,y)=>s+y.parte,0)===-x.importe){
      return {...p,enSaldo:{...x,importe:-x.parte,cargo:x.importe}};
    }
    dudas.push(x.reparto?'Revisar el reparto del cargo entre las facturas':'Hay varios pagos asociados al mismo apunte bancario');
    return d.pagos[i];
  });
  return {...d,pagos:seguras,dudas:[...new Set(dudas)]};
}
export function reflejado(p,bancos) {
  const x=p.enSaldo;
  if(!x || p.de!=='banco' || p.sale!=='banco' || !p.pagado || !p.deExcel || p.deExcel!==x.id ||
     dia(p.pagado)!==x.dia || !Number.isSafeInteger(x.n) || x.n<=0 || !Number.isSafeInteger(p.importe) ||
     p.importe<=0 || x.importe!==-p.importe || !/^\d{4}$/.test(String(x.cuenta)))return false;
  return bancos.filter(b=>b.cuando===x.cuando && b.importe===x.saldo && String(b.texto).replace(/\D/g,'').endsWith(String(x.cuenta))).length===1;
}
export const reservar=(p,ciclo)=>!p.pagado && !p.vence && p.con!=='aparte' && !!ciclo && p.reserva?.momento==='antes' && p.reserva.ciclo===ciclo;
