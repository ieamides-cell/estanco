// Lista cerrada de entradas de la aplicación. La misma política al abrir, copiar y recuperar.
const HOJAS=new Set(['banco','recibos_pendientes','huchas','recogidas','ventas_maquinas','perdidas_maquinas']);
// Se guardan y se comprueba su huella. No se interpretan ni entran en la cuenta.
const SOLO_GUARDADAS=new Set(['ajustes_maquinas','avisos_maquinas','cargas_maquinas','dinero_maquinas','estado_maquinas']);
export const NATIVAS=new Set(['asientos','hipotesis','ejercicio']);
export const esLibroAnterior=n=>/(?:^|[^a-z0-9])(?:(?:tesoreria|motor|fiscal|casa|gestion)(?=[^a-z0-9]|$).*\.xlsx|actuales(?:[\s._-].*)?\.csv)$/.test(String(n).normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase());
export const porClase=Object.freeze({
 banco:['banco'],recibos_pendientes:['pendientes'],huchas:['valor'],recogidas:['recogidas'],ventas_maquinas:['ventas'],perdidas_maquinas:['perdidas'],
 cierre:['cierre','caja0'],diario:['diario'],strator:['productos','listado','cierre','diario','detalleEntrega','indiceEntregas','ajustesStock'],
 ventas_producto:['productos'],existencias:['listado'],pedido:['pedido'],factura_logista:['factura'],existencias_maquina:['existencias'],
 entrega:['detalleEntrega'],listado_entregas:['indiceEntregas'],movimientos_stock:['ajustesStock'],
 recibo_pendiente_pdf:['soporteBanco'],justificante_banco:['soporteBanco']
});
export function admisible(f) {
 const [hash,ruta,nombre,clase,bajado,anotado]=f;
 const m=/^(\d{4}-(?:0[1-9]|1[0-2]))\/([^/\\:]+)$/.exec(ruta);
 if(!m||!/^[a-f0-9]{64}$/.test(hash)||!clase||!bajado||!anotado||!nombre||/[\/\\:]/.test(nombre))return false;
 const n=m[2];
 if([n,nombre].some(x=>esLibroAnterior(x)||/[\x00-\x1f]|[. ]$|^~\$/.test(x)))return false;
 const tipo=x=>x.toLowerCase().split('.').at(-1),ext=tipo(n);
 if(ext!==tipo(nombre))return false;
 if(ext==='xlsx')return HOJAS.has(clase)||SOLO_GUARDADAS.has(clase);
 if(['soporte_pago','soporte_fiscal'].includes(clase))return ext==='csv';
 if(NATIVAS.has(clase))return ext==='json';
 if(!Object.hasOwn(porClase,clase)||HOJAS.has(clase))return false;
 if(clase==='strator')return ['pdf','csv'].includes(ext);
 return ext=== (['cierre','diario','movimientos_stock','factura_logista','existencias_maquina','recibo_pendiente_pdf','justificante_banco'].includes(clase)?'pdf':'csv');
}
export function admitidoEnCopia(a){
 if(!a.indice)return ['LIBRO_2027.csv','CALENDARIO.csv'].includes(a.ruta);
 return admisible(a.indice)&&a.indice[0]===a.huella&&a.ruta==='DIARIO/'+a.indice[1];
}
export const huellaCompleta=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
export const firmaJSON=v=>huellaCompleta(new TextEncoder().encode(JSON.stringify(v)));
export const errorCorte=m=>{throw Object.assign(Error(m),{corte:true})};
export function validarContinuidad(lecturas,actual,hayCalendario){
 const actuales=new Set(actual);
 for(const l of lecturas.filter(l=>l.tipo==='controlR15')){
   if(l.datos.calendario&&!hayCalendario)errorCorte('Falta el calendario del corte anterior');
   if(l.datos.firmas.some(x=>!actuales.has(x)))errorCorte('Falta un original del corte anterior o se ha alterado su ficha en el índice');
 }
}
export async function controlDe(firmas,calendario){
 const datos={firmas:[...firmas].sort(),calendario:!!calendario};
 const origen=await firmaJSON(datos);
 return {clave:'controlR15',tipo:'controlR15',datos,origen,id:'control-'+origen,cuando:new Date().toISOString()};
}
